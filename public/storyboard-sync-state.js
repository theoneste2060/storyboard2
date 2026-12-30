// Durable local pending state for the storyboard sync (Phase 1 sync hardening).
//
// Until now `saveLocal()` in storyboard.js was a no-op: edits lived only in
// memory until the debounced cloud sync fired, so a reload inside that window
// (or while offline) silently lost work. This module is the pure, testable
// core of the fix: snapshot shape, (de)serialization, and merging a pending
// snapshot over freshly loaded server notes. DOM/storage access stays in
// storyboard.js so these helpers can be unit-tested directly.

export const PENDING_KEY = "sticky_storyboard_pending_v1";

export function createPendingSnapshot({ userId, notes, deleted, revision, savedAt }) {
    return {
        v: 1,
        userId: userId || "",
        notes: Array.isArray(notes) ? notes : [],
        deleted: Array.isArray(deleted) ? deleted.filter((k) => typeof k === "string") : [],
        revision: Number.isFinite(revision) ? revision : 0,
        savedAt: typeof savedAt === "string" ? savedAt : "",
    };
}

export function serializePending(snapshot) {
    try {
        return JSON.stringify(snapshot);
    } catch {
        return null;
    }
}

export function parsePending(json) {
    if (typeof json !== "string" || !json) return null;
    let raw;
    try {
        raw = JSON.parse(json);
    } catch {
        return null;
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (raw.v !== 1 || !Array.isArray(raw.notes) || !Array.isArray(raw.deleted)) return null;
    const notes = raw.notes.filter(
        (n) => n !== null && typeof n === "object" && typeof n.client_key === "string" && n.client_key,
    );
    if (notes.length !== raw.notes.length) return null;
    return createPendingSnapshot({
        userId: typeof raw.userId === "string" ? raw.userId : "",
        notes,
        deleted: raw.deleted,
        revision: raw.revision,
        savedAt: raw.savedAt,
    });
}

/**
 * A pending snapshot belongs to one account. An empty userId on either side
 * (legacy token-connect mode, where no signed-in uid is known) is treated as
 * a match so local-only setups still restore; two different known ids never mix.
 */
export function isPendingForUser(pending, userId) {
    if (!pending) return false;
    if (!pending.userId || !userId) return true;
    return pending.userId === userId;
}

/**
 * Merges locally pending edits over the server's board.
 * Pending notes win per client_key (they are the newer local edits), pending
 * deletions remove server notes, and brand-new local notes are appended in
 * their local order. Server notes with no pending counterpart are kept as-is.
 */
export function mergePendingNotes(serverNotes, pending) {
    const server = Array.isArray(serverNotes) ? serverNotes : [];
    if (!pending) return { notes: server.slice(), deleted: [] };

    const deletedKeys = new Set(pending.deleted);
    const pendingByKey = new Map(pending.notes.map((n) => [n.client_key, n]));

    const notes = [];
    for (const serverNote of server) {
        if (deletedKeys.has(serverNote.client_key)) continue;
        notes.push(pendingByKey.get(serverNote.client_key) ?? serverNote);
    }
    const serverKeys = new Set(server.map((n) => n.client_key));
    for (const pendingNote of pending.notes) {
        if (!serverKeys.has(pendingNote.client_key) && !deletedKeys.has(pendingNote.client_key)) {
            notes.push(pendingNote);
        }
    }
    return { notes, deleted: pending.deleted.slice() };
}

/** True when a completed sync at `syncedRevision` covers the pending snapshot. */
export function pendingClearedBySync(pendingRevision, syncedRevision) {
    return Number.isFinite(pendingRevision) && pendingRevision <= syncedRevision;
}

/**
 * Stateful wrapper used by storyboard.js: guards writes with loaded/dirty
 * flags and scopes reads to the current account. Storage is injected via
 * getStorage so merely creating the store never touches localStorage
 * (access itself can throw in locked-down browsers).
 */
export function createPendingPersistence({ getStorage, getUserId, getSnapshot, onError }) {
    let loaded = false;
    let dirty = false;
    return {
        get loaded() { return loaded; },
        get dirty() { return dirty; },
        setLoaded(v) { loaded = !!v; },
        setDirty(v) { dirty = !!v; },
        markDirty() { dirty = true; },
        save() {
            if (!loaded || !dirty) return;
            try {
                const storage = getStorage();
                if (!storage) return;
                const snapshot = createPendingSnapshot({ ...getSnapshot(), userId: getUserId() });
                const text = serializePending(snapshot);
                if (text) storage.setItem(PENDING_KEY, text);
            } catch {
                if (onError) onError();
            }
        },
        read() {
            let raw = null;
            try {
                raw = getStorage()?.getItem(PENDING_KEY) ?? null;
            } catch {
                return null;
            }
            const pending = parsePending(raw);
            if (!pending) return null;
            return isPendingForUser(pending, getUserId()) ? pending : null;
        },
        clear() {
            try {
                getStorage()?.removeItem(PENDING_KEY);
            } catch { /* storage unavailable; next save overwrites anyway */ }
            dirty = false;
        },
    };
}

/** Media upload pipeline: request a signed URL, then PUT bytes to storage. */
function dataUrlParts(d) {
    const m = /^data:([^,]+),([\s\S]*)$/.exec(d || "");
    if (!m)
        return null;
    const mime = m[1].split(";")[0] || "application/octet-stream";
    return { mime: mime, b64: m[2] };
}
function dataUrlToBlob(d) {
    const parts = dataUrlParts(d);
    if (!parts)
        return null;
    const bin = atob(parts.b64), len = bin.length, bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++)
        bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: parts.mime });
}

export function createMediaUploader({ fetchOpts, apiBase, safeJson }) {
    return function uploadData(dataUrl, kind, filename) {
        const parts = dataUrlParts(dataUrl);
        if (!parts)
            return Promise.resolve(null);
        const blob = dataUrlToBlob(dataUrl);
        if (!blob)
            return Promise.resolve(null);
        return fetch(apiBase() + "/api/media/upload", fetchOpts({ kind: kind, filename: filename, mime: parts.mime, size: blob.size }))
            .then(function (r) { return safeJson(r); })
            .then(function (j) {
            if (!j || !j.media_id || !j.upload_url)
                return null;
            // Bytes go straight to Supabase Storage via the signed URL.
            return fetch(j.upload_url, { method: "PUT", headers: { "Content-Type": parts.mime }, body: blob })
                .then(function (u) { return u.ok ? (j.media_id || null) : null; })
                .catch(function () { return null; });
        });
    };
}

export const LAST_SYNC_KEY = "sticky_storyboard_last_sync_v1";
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Daily-cadence helpers (mirrored in src/lib/offline-sync.ts). */
export function isDailySyncDue(lastSyncMs, nowMs) {
    return lastSyncMs === null || nowMs - lastSyncMs >= DAY_MS;
}

export function shouldSyncOnTrigger(trigger, { pendingCount, lastSyncMs, nowMs, online }) {
    if (!online)
        return false;
    const due = isDailySyncDue(lastSyncMs, nowMs);
    const pending = pendingCount > 0;
    switch (trigger) {
        case "manual": return true;
        case "load": return pending || due;
        case "reconnect": return pending;
        case "pagehide": return pending;
        case "timer": return due;
        default: return false;
    }
}

export function readLastSyncAt(storage) {
    if (!storage)
        return null;
    try {
        const raw = storage.getItem(LAST_SYNC_KEY);
        const value = raw ? Number(raw) : NaN;
        return Number.isFinite(value) && value > 0 ? value : null;
    } catch {
        return null;
    }
}

export function saveLastSyncAt(storage, nowMs) {
    if (!storage)
        return;
    try {
        storage.setItem(LAST_SYNC_KEY, String(nowMs));
    } catch { /* storage unavailable — the daily timer simply retries sooner */ }
}

/** Connectivity status + catch-up sync of pending changes when back online. */
export function initializeOnlineStatus({ isSignedIn, readPending, onReconnect, setStatus }) {
    window.addEventListener("offline", function () {
        if (isSignedIn())
            setStatus("● Offline — changes are saved on this device and will sync when you reconnect", true);
    });
    window.addEventListener("online", function () {
        if (!isSignedIn())
            return;
        const pending = readPending();
        if (pending && (pending.notes.length || pending.deleted.length)) {
            setStatus("● Back online — syncing…");
            onReconnect();
        }
        else
            setStatus("● Back online — connected");
    });
}
