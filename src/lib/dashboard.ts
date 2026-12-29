/**
 * Pure helpers for the Command Center (dashboard).
 *
 * These operate on the note shape already returned by `GET /api/storyboard`
 * (see `serializeNote` in `src/lib/storyboard.ts`) so the dashboard needs no
 * schema changes: titles are derived from note text until the Phase 1
 * `notes.title` column lands via the Lovable-managed migration.
 */

export type BoardNoteLike = {
  client_key: string;
  text?: string | null;
  color?: string | null;
  date?: string | null;
  image_url?: string | null;
  drawing_url?: string | null;
  audio_url?: string | null;
  image_media_id?: number | null;
  drawing_media_id?: number | null;
  audio_media_id?: number | null;
  locked?: boolean | null;
  /** Server id echoed by the API as recency order. */
  z?: number | null;
  /** Canvas geometry echoed by the API (lets the dashboard duplicate in place). */
  x?: number | null;
  y?: number | null;
  w?: number | null;
};

export type BoardSummary = {
  total: number;
  withImage: number;
  withDrawing: number;
  withAudio: number;
  recent: BoardNoteLike[];
};

/** Same palette the freeform board cycles through (public/storyboard.js). */
export const STICKY_PALETTE = [
  "#fff3a6",
  "#ffd6e7",
  "#c8f7dc",
  "#c9e7ff",
  "#ffe3b3",
  "#e6d7ff",
] as const;

export function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** Local YYYY-MM-DD (mirrors `creationDate` in public/storyboard-note-state.js). */
export function localDateString(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
}

function firstTextLine(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

/** Display title for a note: first meaningful line, else an attachment-aware fallback. */
export function noteTitle(note: BoardNoteLike): string {
  const line = firstTextLine(note.text ?? "");
  if (line) return line.length > 80 ? `${line.slice(0, 79)}…` : line;
  if (note.image_url || note.image_media_id) return "Image sticky";
  if (note.drawing_url || note.drawing_media_id) return "Drawing sticky";
  if (note.audio_url || note.audio_media_id) return "Voice sticky";
  return "Untitled sticky";
}

/** One-line preview of a note's body (skips the title line when a body follows). */
export function noteSnippet(note: BoardNoteLike, maxLength = 140): string {
  const lines = (note.text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const body = lines.length > 1 ? lines.slice(1).join(" ") : (lines[0] ?? "");
  const collapsed = body.replace(/\s+/g, " ").trim();
  if (!collapsed) {
    if (note.image_url || note.image_media_id) return "Image attachment";
    if (note.drawing_url || note.drawing_media_id) return "Drawing attachment";
    if (note.audio_url || note.audio_media_id) return "Voice recording";
    return "No text yet";
  }
  return collapsed.length > maxLength ? `${collapsed.slice(0, maxLength - 1)}…` : collapsed;
}

export function summarizeNotes(notes: BoardNoteLike[], recentCount = 6): BoardSummary {
  const recent = notes
    .toSorted((a, b) => (b.z ?? 0) - (a.z ?? 0))
    .slice(0, recentCount);
  return {
    total: notes.length,
    withImage: notes.filter((n) => n.image_url || n.image_media_id).length,
    withDrawing: notes.filter((n) => n.drawing_url || n.drawing_media_id).length,
    withAudio: notes.filter((n) => n.audio_url || n.audio_media_id).length,
    recent,
  };
}

/** Case-insensitive instant search over note text/titles. Empty query → no results. */
export function searchNotes(notes: BoardNoteLike[], query: string): BoardNoteLike[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return notes
    .filter(
      (n) =>
        n.text?.toLowerCase().includes(q) || noteTitle(n).toLowerCase().includes(q),
    )
    .toSorted((a, b) => (b.z ?? 0) - (a.z ?? 0));
}

export type QuickCaptureInput = {
  text: string;
  existingCount: number;
  clientKey: string;
  now?: Date;
};

/**
 * Builds the single-note payload for `POST /api/storyboard` (the endpoint upserts
 * the provided notes and returns the full board, so quick capture needs no new API).
 * Coordinates mirror `addNote` in public/storyboard.js.
 */
export function buildQuickCaptureNote({ text, existingCount, clientKey, now = new Date() }: QuickCaptureInput) {
  return {
    client_key: clientKey,
    x: 60 + ((existingCount * 36) % 900),
    y: 70 + ((existingCount * 44) % 520),
    w: 232,
    align: "left",
    valign: "top",
    color: STICKY_PALETTE[existingCount % STICKY_PALETTE.length] ?? STICKY_PALETTE[0],
    text,
    date: localDateString(now),
    date_show: true,
    locked: false,
    image_media_id: null,
    drawing_media_id: null,
    audio_media_id: null,
  };
}

/** Text-convention tasks: stickies starting with ☐/☑ or [ ]/[x] are tasks (no schema needed). */
export type TaskParse = { done: boolean; label: string };

export function parseTaskNote(note: BoardNoteLike): TaskParse | null {
  const text = (note.text ?? "").trim();
  const bracket = /^\[( |x|X)\]\s*/.exec(text);
  const box = /^([☐☑☒])\s*/u.exec(text);
  const m = bracket ?? box;
  if (!m) return null;
  const marker = m[1] ?? "";
  return { done: marker !== " " && marker !== "☐", label: text.slice(m[0].length) };
}

export function toggleTaskText(text: string): string {
  const trimmed = text.trim();
  const bracket = /^\[( |x|X)\]/.exec(trimmed);
  if (bracket) {
    const done = bracket[1] !== " ";
    return text.replace(bracket[0], done ? "[ ]" : "[x]");
  }
  if (trimmed.startsWith("☐")) return text.replace("☐", "☑");
  if (trimmed.startsWith("☑") || trimmed.startsWith("☒")) return text.replace(/[☑☒]/u, "☐");
  return `☐ ${text}`;
}

/** Due date written in a task sticky: `📅 YYYY-MM-DD` or `due: YYYY-MM-DD`. */
export function parseTaskDue(note: BoardNoteLike): string | null {
  const text = note.text ?? "";
  const m = /📅\s*(\d{4}-\d{2}-\d{2})/.exec(text) ?? /due[:\s]*(\d{4}-\d{2}-\d{2})/i.exec(text);
  return m ? (m[1] ?? null) : null;
}

export type UpcomingTask = { note: BoardNoteLike; due: string };

/** Open tasks due within `days` of `today` (ISO dates compare lexicographically). */
export function upcomingTaskNotes(notes: BoardNoteLike[], today: string, days = 14): UpcomingTask[] {
  const end = new Date(`${today}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days);
  const endStr = end.toISOString().slice(0, 10);
  return notes
    .flatMap((note) => {
      const task = parseTaskNote(note);
      const due = parseTaskDue(note);
      return task && !task.done && due && due <= endStr ? [{ note, due }] : [];
    })
    .toSorted((a, b) => a.due.localeCompare(b.due));
}

/** `#hashtags` written in sticky text, with counts (derived labels, no schema). */
export function extractHashtags(notes: BoardNoteLike[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const note of notes) {
    const found = (note.text ?? "").match(/#[\p{L}\p{N}_][\p{L}\p{N}_-]*/gu) ?? [];
    for (const tag of new Set(found.map((t) => t.toLowerCase()))) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .toSorted((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Reads a field off an unknown JSON body without unsafe type assertions. */
export function recordField(value: unknown, key: string): unknown {
  return value !== null && typeof value === "object" && key in value
    ? Reflect.get(value, key)
    : undefined;
}

export function isNoteArray(value: unknown): value is BoardNoteLike[] {
  return (
    Array.isArray(value) &&
    value.every((item) => item !== null && typeof item === "object" && "client_key" in item)
  );
}

/** Whitelisted POST payload for one note (duplicate / task-toggle reuse). */
export function noteToPayload(note: BoardNoteLike, clientKey: string) {
  return {
    client_key: clientKey,
    x: note.x ?? 60,
    y: note.y ?? 70,
    w: note.w ?? 232,
    align: "left",
    valign: "top",
    color: note.color ?? "#fff3a6",
    text: note.text ?? "",
    date: note.date ?? localDateString(),
    date_show: true,
    locked: note.locked ?? false,
    image_media_id: note.image_media_id ?? null,
    drawing_media_id: note.drawing_media_id ?? null,
    audio_media_id: note.audio_media_id ?? null,
  };
}

export type MediaFilter = "all" | "drawings" | "audio" | "locked" | "tasks";
export type SortMode = "newest" | "oldest" | "title";

export function isMediaFilter(value: string): value is MediaFilter {
  return value === "all" || value === "drawings" || value === "audio" || value === "locked" || value === "tasks";
}

export function isSortMode(value: string): value is SortMode {
  return value === "newest" || value === "oldest" || value === "title";
}

export function noteHasImage(note: BoardNoteLike): boolean {
  return !!(note.image_url || note.image_media_id);
}

export function noteHasDrawing(note: BoardNoteLike): boolean {
  return !!(note.drawing_url || note.drawing_media_id);
}

export function noteHasAudio(note: BoardNoteLike): boolean {
  return !!(note.audio_url || note.audio_media_id);
}

export type DashboardAppView = "files" | "watch" | "contacts";

export function parseAppView(value: unknown): DashboardAppView | null {
  return value === "files" || value === "watch" || value === "contacts" ? value : null;
}

/** Notes carrying any media attachment (Drive-like file library). */
export function mediaFileNotes(notes: BoardNoteLike[]): BoardNoteLike[] {
  return notes.filter((n) => noteHasImage(n) || noteHasDrawing(n) || noteHasAudio(n));
}

/** Notes playable/watchable in a theater grid (YouTube-like): images + voice. */
export function watchNotes(notes: BoardNoteLike[]): BoardNoteLike[] {
  return notes.filter((n) => noteHasImage(n) || noteHasAudio(n));
}


/** Contacts-like directory derived from #hashtag labels and their stickies. */
export function contactGroups(
  notes: BoardNoteLike[],
): { tag: string; count: number; titles: string[] }[] {
  const groups = new Map<string, { tag: string; count: number; titles: string[] }>();
  notes.forEach((note) => {
    const seen = new Set<string>();
    (note.text || "").match(/#[A-Za-z0-9_]+/g)?.forEach((raw) => {
      const key = raw.toLowerCase();
      if (seen.has(key))
        return;
      seen.add(key);
      let group = groups.get(key);
      if (!group) {
        group = { tag: raw, count: 0, titles: [] };
        groups.set(key, group);
      }
      group.count += 1;
      if (group.titles.length < 3)
        group.titles.push(noteTitle(note));
    });
  });
  return [...groups.values()].toSorted((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
