/**
 * Pure helpers for the Command Center (dashboard).
 *
 * These operate on the note shape already returned by `GET /api/storyboard`
 * (see `serializeNote` in `src/lib/storyboard.ts`) so the dashboard needs no
 * schema changes: titles are derived from note text until the Phase 1
 * `notes.title` column lands via the Lovable-managed migration.
 */

import { stripMediaTextBlock } from "./media-text";
import { driveFileText, parseDriveFileRef, type DriveFileCategory, type DriveFileRef } from "./dashboard-drive";

export { driveFileText, parseDriveFileRef, type DriveFileCategory, type DriveFileRef };

export {
  hasMediaText,
  mediaTextKindForNote,
  parseMediaText,
  stripMediaTextBlock,
  withMediaText,
  type MediaTextKind,
  type MediaTextNoteLike,
  type ParsedMediaText,
} from "./media-text";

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
  align?: "left" | "center" | "right" | null; valign?: "top" | "middle" | "bottom" | "left" | "right" | null;
  /** Explicit title / optimistic-concurrency version / proper tags (SQLite
   * fallback provides them; absent in Supabase mode until Phase 1 schema). */
  title?: string;
  version?: number;
  tags?: string[];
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
  const explicit = (note.title ?? "").trim();
  if (explicit) return explicit.length > 80 ? `${explicit.slice(0, 79)}…` : explicit;
  const line = firstTextLine(stripArchivedMarker(stripMediaTextBlock(note.text ?? ""))).replace(/^★\s*/, "");
  if (line) return line.length > 80 ? `${line.slice(0, 79)}…` : line;
  if (note.image_url || note.image_media_id) return "Image sticky";
  if (note.drawing_url || note.drawing_media_id) return "Drawing sticky";
  if (note.audio_url || note.audio_media_id) return "Voice sticky";
  return "Untitled sticky";
}

/** One-line preview of a note's body (skips the title line when a body follows). */
export function noteSnippet(note: BoardNoteLike, maxLength = 140): string {
  const lines = stripArchivedMarker(stripMediaTextBlock(note.text ?? "")).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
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
  const live = notes.filter((n) => !isArchivedNote(n));
  const recent = live.toSorted((a, b) => (b.z ?? 0) - (a.z ?? 0)).slice(0, recentCount);
  return {
    total: live.length,
    withImage: live.filter((n) => n.image_url || n.image_media_id).length,
    withDrawing: live.filter((n) => n.drawing_url || n.drawing_media_id).length,
    withAudio: live.filter((n) => n.audio_url || n.audio_media_id).length,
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

/** Important stickies (text convention, no schema): text starting with ★. */
export function isImportantNote(note: BoardNoteLike): boolean {
  return (note.text ?? "").trimStart().startsWith("★");
}

export function toggleImportantText(text: string): string {
  const trimmed = text.trimStart();
  return trimmed.startsWith("★") ? trimmed.slice("★".length).trimStart() : `★ ${trimmed}`;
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
  const text = stripMediaTextBlock(note.text ?? "");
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
    if (isArchivedNote(note)) continue;
    const found = stripMediaTextBlock(note.text ?? "").match(/#[\p{L}\p{N}_][\p{L}\p{N}_-]*/gu) ?? [];
    for (const tag of new Set(found.map((t) => t.toLowerCase()))) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .toSorted((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Proper-tag counts (SQLite mode) from loaded notes' `tags` lists. */
export function tagCounts(notes: BoardNoteLike[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const note of notes) {
    if (isArchivedNote(note)) continue;
    for (const name of new Set(note.tags ?? [])) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()].map(([name, count]) => ({ name, count })).toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name));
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
    align: note.align === "center" || note.align === "right" ? note.align : "left",
    valign: note.valign === "middle" || note.valign === "bottom" || note.valign === "left" || note.valign === "right" ? note.valign : "top",
    color: note.color ?? "#fff3a6",
    text: note.text ?? "",
    date: note.date ?? localDateString(),
    date_show: true,
    locked: note.locked ?? false,
    image_media_id: note.image_media_id ?? null,
    drawing_media_id: note.drawing_media_id ?? null,
    audio_media_id: note.audio_media_id ?? null,
    // Carried so SQLite-mode title/version survive dashboard edits; the
    // Supabase normalizer ignores unknown fields until the Phase 1 schema.
    title: note.title ?? "",
    version: note.version ?? 0,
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

export function noteHasImage(note: BoardNoteLike): boolean { return !!(note.image_url || note.image_media_id); }

export function noteHasDrawing(note: BoardNoteLike): boolean {
  return !!(note.drawing_url || note.drawing_media_id);
}

export function noteHasAudio(note: BoardNoteLike): boolean {
  return !!(note.audio_url || note.audio_media_id);
}

export type DashboardAppView = "files" | "watch" | "contacts" | "messages" | "journal" | "flashcards" | "account" | "assistant";

export function parseAppView(value: unknown): DashboardAppView | null {
  return value === "files" || value === "watch" || value === "contacts" || value === "messages" || value === "journal" || value === "flashcards" || value === "account" || value === "assistant" ? value : null;
}

/** Notes carrying any media attachment (Drive-like file library). */
export function mediaFileNotes(notes: BoardNoteLike[]): BoardNoteLike[] {
  return notes.filter(
    (n) => noteHasImage(n) || noteHasDrawing(n) || noteHasAudio(n) || parseDriveFileRef(n.text) !== null,
  );
}

/** Notes playable/watchable in a theater grid (YouTube-like): images, voice,
 * uploaded videos and stickies that link a YouTube video. */
export function watchNotes(notes: BoardNoteLike[]): BoardNoteLike[] {
  return notes.filter(
    (n) =>
      noteHasImage(n) ||
      noteHasAudio(n) ||
      parseDriveFileRef(n.text)?.category === "video" ||
      youtubeIdFromText(n.text) !== null,
  );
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

/* ---------------- Archived stickies (declutter without deleting) ----------------
 * A sticky carrying an exact `archived:` line is archived: hidden from the
 * dashboard lists, search, counts, Today brief and every board view, but
 * kept intact (pages/tags/media) until restored or deleted from the
 * dashboard's Archived section. Same marker convention as journal:. */

export function isArchivedNote(note: BoardNoteLike): boolean {
  return (note.text ?? "").split(/\r?\n/).some((l) => l.trim().toLowerCase() === "archived:");
}

export function stripArchivedMarker(text: string): string {
  return text.split(/\r?\n/).filter((l) => l.trim().toLowerCase() !== "archived:").join("\n").trimEnd();
}

export function archiveNoteText(text: string): string {
  const visible = stripArchivedMarker(text);
  return visible ? `${visible}\n\narchived:` : "archived:";
}

export function unarchiveNoteText(text: string): string { return stripArchivedMarker(text); }

export function toggleArchivedText(text: string): string { return isArchivedNote({ client_key: "", text }) ? unarchiveNoteText(text) : archiveNoteText(text); }

/** Stickies not archived (the default everywhere). */
export function activeNotes(notes: BoardNoteLike[]): BoardNoteLike[] { return notes.filter((n) => !isArchivedNote(n)); }

/** Archived stickies only (the dashboard Archived section). */
export function archivedNotes(notes: BoardNoteLike[]): BoardNoteLike[] { return notes.filter((n) => isArchivedNote(n)); }

/* ---------------- Contacts saved from the Contacts form ----------------
 * A saved contact is a sticky whose text carries a `contact:` marker line
 * plus email:/phone:/notes: lines (same text-marker convention as
 * drive-file:<id>:<kind>). The Contacts page parses them back out, and the
 * stickies sync/show up on the board like everything else. */

export type ContactInput = { name: string; email: string; phone: string; notes: string };
export type ContactNote = ContactInput & { key: string };

export function contactNoteText(input: ContactInput): string {
  const lines = [`\u{1F464} ${input.name.trim()}`, "contact:"];
  if (input.email.trim()) lines.push(`email: ${input.email.trim()}`);
  if (input.phone.trim()) lines.push(`phone: ${input.phone.trim()}`);
  if (input.notes.trim()) lines.push(`notes: ${input.notes.trim()}`);
  return lines.join("\n");
}

export function parseContactNote(note: BoardNoteLike): ContactNote | null {
  const lines = (note.text ?? "").split("\n");
  if (!lines.some((l) => l.trim().toLowerCase() === "contact:")) return null;
  const nameLine = lines.find((l) => l.trim() && l.trim().toLowerCase() !== "contact:") ?? "";
  const name = nameLine.replace(/^\u{1F464}\s*/u, "").trim() || "Contact";
  let email = "";
  let phone = "";
  let notes = "";
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    const emailMatch = /^email:\s*(.*)$/i.exec(trimmed);
    const phoneMatch = /^phone:\s*(.*)$/i.exec(trimmed);
    const notesMatch = /^notes:\s*(.*)$/i.exec(trimmed);
    if (emailMatch) email = (emailMatch[1] ?? "").trim();
    else if (phoneMatch) phone = (phoneMatch[1] ?? "").trim();
    else if (notesMatch) notes = [(notesMatch[1] ?? "").trim(), ...lines.slice(i + 1)].join("\n").trim();
  });
  return { key: note.client_key, name, email, phone, notes };
}

export function contactNotes(notes: BoardNoteLike[]): ContactNote[] {
  return notes
    .map(parseContactNote)
    .filter((c): c is ContactNote => c !== null)
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/* ---------------- Journal entries (one dated diary sticky per day) ----------------
 * A journal entry is a sticky whose first line is a `📔 Journal — YYYY-MM-DD`
 * heading plus a `journal:` marker line (same text-marker convention as
 * contacts). Entries made from the board's 📔 Journal template (heading
 * only, no marker) are recognised too and dated by the sticky's own date.
 * The Journal page archives entries month by month. */

export type JournalEntry = { key: string; dateISO: string; body: string; note: BoardNoteLike };

const JOURNAL_HEADING = /^(?:📔\s*)?Journal\s*(?:[-—:]\s*(.*))?$/i;
const JOURNAL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const JOURNAL_MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const JOURNAL_WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const JOURNAL_TEMPLATE_BODY = "Today I noticed:\nGrateful for:";

export function parseJournalNote(note: BoardNoteLike): JournalEntry | null {
  const lines = (note.text ?? "").split(/\r?\n/);
  const headingIndex = lines.findIndex((l) => JOURNAL_HEADING.test(l.trim()));
  const markerIndex = lines.findIndex((l) => l.trim().toLowerCase() === "journal:");
  if (headingIndex < 0 && markerIndex < 0) return null;
  const headingLine = headingIndex >= 0 ? (lines[headingIndex] ?? "") : "";
  const headingDate = /\d{4}-\d{2}-\d{2}/.exec(headingLine)?.[0] ?? null;
  const dateISO = note.date && /^\d{4}-\d{2}-\d{2}$/.test(note.date) ? note.date : headingDate;
  if (!dateISO) return null;
  const start = markerIndex >= 0 ? markerIndex : headingIndex;
  return { key: note.client_key, dateISO, body: lines.slice(start + 1).join("\n").trim(), note };
}

export function journalEntryText(body: string, dateISO: string): string {
  const clean = body.trim();
  return clean ? `📔 Journal — ${dateISO}\njournal:\n${clean}` : `📔 Journal — ${dateISO}\njournal:`;
}

/** All journal entries, newest first. */
export function journalEntries(notes: BoardNoteLike[]): JournalEntry[] {
  return notes.flatMap((n) => { const entry = parseJournalNote(n); return entry ? [entry] : []; }).toSorted((a, b) => b.dateISO.localeCompare(a.dateISO));
}

export function journalForDate(entries: JournalEntry[], dateISO: string): JournalEntry | null {
  return entries.find((e) => e.dateISO === dateISO) ?? null;
}

export type JournalMonthGroup = { month: string; label: string; entries: JournalEntry[] };

/** Entries grouped by YYYY-MM for the memory archive, newest month first. */
export function journalByMonth(entries: JournalEntry[]): JournalMonthGroup[] {
  const groups = new Map<string, JournalEntry[]>();
  for (const entry of entries) {
    const month = entry.dateISO.slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), entry]);
  }
  return [...groups.entries()]
    .map(([month, list]) => ({
      month,
      label: `${JOURNAL_MONTHS[Number(month.slice(5, 7)) - 1] ?? month} ${month.slice(0, 4)}`,
      entries: list,
    }))
    .toSorted((a, b) => b.month.localeCompare(a.month));
}

/** Entries from the same month/day in earlier years ("on this day"). */
export function onThisDayEntries(entries: JournalEntry[], todayISO: string): JournalEntry[] {
  return entries.filter((e) => e.dateISO.slice(5) === todayISO.slice(5) && e.dateISO < todayISO);
}

export function formatJournalDate(dateISO: string): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateISO;
  return `${JOURNAL_WEEKDAYS_SHORT[d.getUTCDay()] ?? ""}, ${JOURNAL_MONTHS_SHORT[d.getUTCMonth()] ?? ""} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/* ---------------- Board pages (shared with the freeform board) ----------------
 * The board keeps pages + per-sticky assignments in localStorage under the
 * same key (see public/storyboard-text-tools.js createPagesStore). The
 * dashboard reads that same store so a page like Kilanja filters Drive,
 * YouTube, Messages and Contacts alike — a sticky belongs to a page when it
 * is assigned to it, or carries a #hashtag matching the page name. */

export const PAGE_STORE_KEY = "sticky_storyboard_pages_v1";
export const MAIN_DASHBOARD_PAGE_ID = "main";

/** A board page; `folder` optionally groups pages into sidebar folders. */
export type BoardPage = { id: string; name: string; folder?: string };
export type PagesStoreLike = { pages: BoardPage[]; assignments: Record<string, string> };

export function emptyPagesStore(): PagesStoreLike {
  return { pages: [{ id: MAIN_DASHBOARD_PAGE_ID, name: "Main" }], assignments: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parsePagesStore(raw: string | null | undefined): PagesStoreLike {
  if (!raw) return emptyPagesStore();
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return emptyPagesStore();
  }
  if (!isRecord(value)) return emptyPagesStore();
  const pages: BoardPage[] = [{ id: MAIN_DASHBOARD_PAGE_ID, name: "Main" }];
  const seen = new Set<string>([MAIN_DASHBOARD_PAGE_ID]);
  if (Array.isArray(value["pages"])) {
    value["pages"].forEach((pg) => {
      if (!isRecord(pg))
        return;
      const { id, name, folder } = pg;
      if (typeof id !== "string" || !id || seen.has(id) || typeof name !== "string" || !name.trim())
        return;
      seen.add(id);
      const cleanFolder = typeof folder === "string" ? folder.trim().slice(0, 40) : "";
      pages.push({ id, name: name.trim(), ...(cleanFolder ? { folder: cleanFolder } : {}) });
    });
  }
  const assignments: Record<string, string> = {};
  if (isRecord(value["assignments"])) {
    Object.entries(value["assignments"]).forEach(([key, pageId]) => {
      if (key && typeof pageId === "string" && pageId !== MAIN_DASHBOARD_PAGE_ID && seen.has(pageId))
        assignments[key] = pageId;
    });
  }
  return { pages, assignments };
}

export function serializePagesStore(store: PagesStoreLike): string {
  return JSON.stringify({ pages: store.pages, assignments: store.assignments });
}

/** client_key of the server-side pages-store row (synced via /api/pages-store). */
export const PAGES_STORE_CLIENT_KEY = "__scylla_pages_store__";

export type PagesStoreSnapshot = { store: PagesStoreLike; updatedAt: string | null };

/** Serialize with the sync timestamp embedded (legacy parsers ignore it). */
export function serializePagesStoreWithMeta(store: PagesStoreLike, updatedAt: string | null): string {
  return JSON.stringify({ pages: store.pages, assignments: store.assignments, updatedAt });
}

export function parsePagesStoreWithMeta(raw: string | null | undefined): PagesStoreSnapshot {
  const store = parsePagesStore(raw);
  let updatedAt: string | null = null;
  try {
    const value: unknown = JSON.parse(raw ?? "");
    if (value && typeof value === "object" && "updatedAt" in value && typeof value.updatedAt === "string") updatedAt = value.updatedAt;
  } catch {
    /* legacy or malformed — no timestamp */
  }
  return { store, updatedAt };
}

/** True when a store carries user content beyond the default Main page. */
export function pagesStoreHasContent(store: PagesStoreLike): boolean { return store.pages.length > 1 || Object.keys(store.assignments).length > 0; }

/** Last-write-wins by ISO timestamp: adopt the remote copy only when newer. */
export function shouldAdoptRemotePages(localUpdatedAt: string | null, remoteUpdatedAt: string | null): boolean { if (!remoteUpdatedAt) return false; return !localUpdatedAt || remoteUpdatedAt > localUpdatedAt; }

export function appendPage(store: PagesStoreLike, page: BoardPage): PagesStoreLike {
  if (store.pages.some((pg) => pg.id === page.id)) return store;
  return { ...store, pages: [...store.pages, page] };
}

/** Group pages for the sidebar: ungrouped (Main first) then each folder A–Z. */
export function groupPagesByFolder(pages: BoardPage[]): { folder: string | null; pages: BoardPage[] }[] {
  const groups = new Map<string | null, BoardPage[]>();
  for (const page of pages) {
    const key = page.id === MAIN_DASHBOARD_PAGE_ID ? null : page.folder?.trim() || null;
    groups.set(key, [...(groups.get(key) ?? []), page]);
  }
  const folderNames = [...groups.keys()].filter((k): k is string => k !== null).toSorted((a, b) => a.localeCompare(b));
  const ordered: { folder: string | null; pages: BoardPage[] }[] = [];
  const ungrouped = groups.get(null);
  if (ungrouped?.length) ordered.push({ folder: null, pages: ungrouped });
  for (const folder of folderNames) ordered.push({ folder, pages: groups.get(folder) ?? [] });
  return ordered;
}

/** Move a page into a folder (blank folder = ungrouped). Main stays put. */
export function withPageFolder(store: PagesStoreLike, pageId: string, folder: string): PagesStoreLike {
  if (pageId === MAIN_DASHBOARD_PAGE_ID || !store.pages.some((pg) => pg.id === pageId)) return store;
  const clean = folder.trim().slice(0, 40);
  return {
    ...store,
    pages: store.pages.map((pg) => (pg.id !== pageId ? pg : clean ? { ...pg, folder: clean } : { id: pg.id, name: pg.name })),
  };
}

export function withPageAssignment(store: PagesStoreLike, noteKey: string, pageId: string): PagesStoreLike {
  const assignments = { ...store.assignments };
  if (pageId !== MAIN_DASHBOARD_PAGE_ID && store.pages.some((pg) => pg.id === pageId))
    assignments[noteKey] = pageId;
  else delete assignments[noteKey];
  return { ...store, assignments };
}

export function newDashboardPageId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** "#Bible Study" and the page "Bible Study" both normalize to "biblestudy". */
export function normalizePageTag(name: string): string { return name.toLowerCase().replace(/^#/, "").replace(/[^a-z0-9]/g, ""); }

export function notePageIds(note: BoardNoteLike, store: PagesStoreLike): string[] {
  const ids = new Set<string>();
  const assigned = store.assignments[note.client_key];
  ids.add(assigned && store.pages.some((pg) => pg.id === assigned) ? assigned : MAIN_DASHBOARD_PAGE_ID);
  const tags = new Set(
    (note.text || "")
      .toLowerCase()
      .match(/#[a-z0-9_]+/g)
      ?.map((tag) => normalizePageTag(tag)) ?? [],
  );
  store.pages.forEach((pg) => {
    const normalized = normalizePageTag(pg.name);
    if (normalized && tags.has(normalized))
      ids.add(pg.id);
  });
  return [...ids];
}

export function noteMatchesPage(
  note: BoardNoteLike,
  pageId: string | null,
  store: PagesStoreLike,
): boolean {
  return !pageId || notePageIds(note, store).includes(pageId);
}

export function filterNotesByPage(
  notes: BoardNoteLike[],
  pageId: string | null,
  store: PagesStoreLike,
): BoardNoteLike[] {
  if (!pageId)
    return notes;
  return notes.filter((note) => noteMatchesPage(note, pageId, store));
}

/** How many notes land on each page (assigned or #tag-matched) — for sidebar counts. */
export function pageNoteCounts(
  notes: BoardNoteLike[],
  store: PagesStoreLike,
): Record<string, number> {
  const counts: Record<string, number> = {};
  store.pages.forEach((pg) => {
    counts[pg.id] = 0;
  });
  notes.forEach((note) => {
    notePageIds(note, store).forEach((id) => {
      counts[id] = (counts[id] ?? 0) + 1;
    });
  });
  return counts;
}

/* ---------------- YouTube links ---------------- */

export function youtubeIdFromText(text?: string | null): string | null {
  const match = (text ?? "").match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  return match?.[1] ?? null;
}

/** Title for a watch tile: first line that is not just the video URL. */
export function watchTitle(note: BoardNoteLike): string {
  const lines = (note.text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !youtubeIdFromText(line));
  return lines[0] || "YouTube video";
}

/* ---------------- Drive files (documents, archives, videos) ----------------
 * Images/audio use the notes' media columns. Other file types have no
 * column yet (Phase 1 schema), so a Drive sticky carries a machine-readable
 * reference line `drive-file:<mediaId>:<category>` under the file name;
 * `/api/media/<id>` serves the bytes. */


export type UploadClassification = {
  uploadKind: "photo" | "audio" | "video" | "file";
  category: DriveFileCategory;
};

const ARCHIVE_EXTENSIONS = new Set(["zip", "rar", "7z", "tar", "gz", "bz2"]);
const DOCUMENT_EXTENSIONS = new Set([
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "txt", "csv", "md", "json",
]);

export function classifyUpload(input: { name: string; type?: string }): UploadClassification {
  const mime = (input.type || "").toLowerCase();
  const ext = input.name.split(".").pop()?.toLowerCase() || "";
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif"].includes(ext))
    return { uploadKind: "photo", category: "image" };
  if (mime.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "aac"].includes(ext))
    return { uploadKind: "audio", category: "audio" };
  if (mime.startsWith("video/") || ["mp4", "webm", "mov", "avi", "mkv", "3gp", "mpeg", "mpg"].includes(ext))
    return { uploadKind: "video", category: "video" };
  if (ARCHIVE_EXTENSIONS.has(ext) || mime === "application/zip" || mime === "application/x-zip-compressed" || mime.includes("rar") || mime.includes("7z"))
    return { uploadKind: "file", category: "archive" };
  if (DOCUMENT_EXTENSIONS.has(ext) || mime === "application/pdf" || mime.startsWith("text/") || mime.includes("word") || mime.includes("sheet") || mime.includes("presentation") || mime.includes("opendocument"))
    return { uploadKind: "file", category: "document" };
  return { uploadKind: "file", category: "other" };
}

const EXTENSION_MIMES: Record<string, string> = {
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/markdown",
  json: "application/json",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Browsers leave `type` empty for .zip/.md etc.; fall back by extension. */
export function fallbackMimeForName(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return EXTENSION_MIMES[ext] || "application/octet-stream";
}

export function driveFileKind(note: BoardNoteLike): DriveFileCategory | "drawing" | null {
  if (noteHasImage(note))
    return "image";
  if (noteHasDrawing(note))
    return "drawing";
  if (noteHasAudio(note))
    return "audio";
  return parseDriveFileRef(note.text)?.category ?? null;
}
