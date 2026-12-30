/**
 * Offline-first sync rhythm ("90% offline, 10% online"):
 *
 * - Every edit is saved to this device instantly (board pending snapshot,
 *   dashboard outbox/cache) — that local copy is the working copy and
 *   survives app crashes.
 * - The server is the backup: it is synced on a daily cadence, plus brief
 *   catch-up syncs at natural online moments (app load with pending work,
 *   reconnect, app close/hide, manual Sync now). After a device crash the
 *   local pending work syncs on the next open; after a device loss the
 *   last daily sync is what the server still holds.
 *
 * The board (plain JS) mirrors the daily-due helpers in
 * public/storyboard-sync-state.js and shares the last-sync storage key.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const LAST_SYNC_KEY = "sticky_storyboard_last_sync_v1";
export const OUTBOX_KEY = "scylla_outbox_v1";
export const DASHBOARD_CACHE_KEY = "scylla_dashboard_cache_v1";
export const OUTBOX_LIMIT = 200;

export type SyncTrigger = "manual" | "load" | "reconnect" | "pagehide" | "timer";

interface SyncDecisionOpts {
  pendingCount: number;
  lastSyncMs: number | null;
  nowMs: number;
  online: boolean;
}

/** True when the last successful server sync was at least a day ago (or never). */
export function isDailySyncDue(lastSyncMs: number | null, nowMs: number): boolean {
  return lastSyncMs === null || nowMs - lastSyncMs >= DAY_MS;
}

/** When the next daily sync becomes due (null when never synced = due now). */
export function nextDailySyncAt(lastSyncMs: number | null): number | null {
  return lastSyncMs === null ? null : lastSyncMs + DAY_MS;
}

/** Whether a sync should run for this trigger right now. */
export function shouldSyncOnTrigger(trigger: SyncTrigger, opts: SyncDecisionOpts): boolean {
  if (!opts.online) return false;
  const due = isDailySyncDue(opts.lastSyncMs, opts.nowMs);
  const pending = opts.pendingCount > 0;
  switch (trigger) {
    case "manual":
      return true;
    case "load":
      return pending || due;
    case "reconnect":
      return pending;
    case "pagehide":
      return pending;
    case "timer":
      return due;
  }
}

/** True when the browser reports no connectivity (fetch will simply fail). */
export function isOfflineNow(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function browserStorage(): KeyValueStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Epoch ms of the last successful sync, or null when never/not readable. */
export function readLastSyncAt(storage: KeyValueStorage | null = browserStorage()): number | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LAST_SYNC_KEY);
    if (!raw) return null;
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) return asNum;
    const asDate = Date.parse(raw);
    return Number.isFinite(asDate) ? asDate : null;
  } catch {
    return null;
  }
}

export function markSyncedNow(nowMs: number = Date.now(), storage: KeyValueStorage | null = browserStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(LAST_SYNC_KEY, String(nowMs));
    return true;
  } catch {
    return false;
  }
}

export interface OutboxEntry {
  path: string;
  body: unknown;
  queuedAt: string;
}

export function parseOutbox(raw: string | null): OutboxEntry[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (e): e is OutboxEntry =>
      typeof e === "object" && e !== null && typeof Reflect.get(e, "path") === "string" && "body" in e,
  );
}

export function appendOutbox(entries: OutboxEntry[], entry: OutboxEntry): OutboxEntry[] {
  return [...entries, entry].slice(-OUTBOX_LIMIT);
}

export function readOutbox(storage: KeyValueStorage | null = browserStorage()): OutboxEntry[] {
  if (!storage) return [];
  try {
    return parseOutbox(storage.getItem(OUTBOX_KEY));
  } catch {
    return [];
  }
}

/** Queue a write for the next online moment. Returns false without storage. */
export function enqueueOutbox(path: string, body: unknown, storage: KeyValueStorage | null = browserStorage()): boolean {
  if (!storage) return false;
  try {
    const next = appendOutbox(readOutbox(storage), { path, body, queuedAt: new Date().toISOString() });
    storage.setItem(OUTBOX_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/**
 * Replay queued writes in order. Stops at the first failure (entries stay
 * queued for the next attempt). Returns how many entries were flushed.
 */
export async function flushOutbox(
  storage: KeyValueStorage | null = browserStorage(),
  fetchFn: typeof fetch = fetch,
): Promise<number> {
  if (!storage) return 0;
  const entries = readOutbox(storage);
  let flushed = 0;
  for (const entry of entries) {
    try {
      const response = await fetchFn(entry.path, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry.body),
      });
      if (!response.ok) break;
    } catch {
      break;
    }
    flushed++;
    markSyncedNow(Date.now(), storage);
  }
  if (flushed > 0) {
    try {
      storage.setItem(OUTBOX_KEY, JSON.stringify(entries.slice(flushed)));
    } catch {
      /* storage unavailable — entries replay next time */
    }
  }
  return flushed;
}

function outboxNoteKey(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return null;
  const key = Reflect.get(value, "client_key");
  return typeof key === "string" && key ? key : null;
}

/**
 * Apply queued storyboard writes over a note list (used to render the
 * offline working copy from the last synced cache + unsynced edits).
 * Operates on untyped records; callers validate with their note guard.
 */
export function applyOutboxToNotes(notes: unknown[], entries: OutboxEntry[]): unknown[] {
  let result = notes.slice();
  for (const entry of entries) {
    if (entry.path !== "/api/storyboard" || typeof entry.body !== "object" || entry.body === null) continue;
    const deletedRaw = Reflect.get(entry.body, "deleted");
    if (Array.isArray(deletedRaw)) {
      const gone = new Set(deletedRaw.filter((k): k is string => typeof k === "string"));
      result = result.filter((n) => {
        const key = outboxNoteKey(n);
        return key === null || !gone.has(key);
      });
    }
    const notesRaw = Reflect.get(entry.body, "notes");
    const incoming: unknown[] = Array.isArray(notesRaw) ? notesRaw : [];
    for (const raw of incoming) {
      const key = outboxNoteKey(raw);
      if (!key) continue;
      const idx = result.findIndex((n) => outboxNoteKey(n) === key);
      if (idx >= 0) result[idx] = raw;
      else result.push(raw);
    }
  }
  return result;
}

/** Last server snapshot of the dashboard notes, for offline viewing. */
export function saveDashboardCache(notes: unknown[], storage: KeyValueStorage | null = browserStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(DASHBOARD_CACHE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), notes }));
  } catch {
    /* cache is best-effort */
  }
}

export function readDashboardCache(storage: KeyValueStorage | null = browserStorage()): unknown[] | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DASHBOARD_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const notes = Reflect.get(parsed, "notes");
    return Array.isArray(notes) ? notes : null;
  } catch {
    return null;
  }
}

/** Queued storyboard body applied over a note list (optimistic local echo). */
export function applyQueuedStoryboardBody(notes: unknown[], body: unknown): unknown[] {
  return applyOutboxToNotes(notes, [{ path: "/api/storyboard", body, queuedAt: "" }]);
}

/** Offline working copy: last synced cache merged with queued local edits. */
export function offlineDashboardNotes(): unknown[] | null {
  const cached = readDashboardCache();
  return cached ? applyOutboxToNotes(cached, readOutbox()) : null;
}
