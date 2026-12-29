/**
 * Verse flashcards with simple Leitner spaced repetition, stored locally.
 *
 * A verse sticky is recognised by a 📖 heading, a verse reference
 * ("John 3:16") on its first line, a #BibleStudy/#Bible/#Verse hashtag, or an
 * explicit front/back split (`---` or `back:` line — generic flashcards).
 * Front is the reference line, back is the verse text. Progress (box, due
 * date, reps) lives in localStorage; no schema needed. Archived stickies are
 * never cards.
 */
import { isArchivedNote, stripArchivedMarker, type BoardNoteLike } from "@/lib/dashboard";
import { stripMediaTextBlock } from "@/lib/media-text";

export type FlashcardEntry = { key: string; front: string; back: string; note: BoardNoteLike };

const VERSE_REF = /\b(?:[123]\s*)?[A-Za-z]{2,}\.?\s+\d+:\d+(?:\s*[-–]\d+)?\b/;
const VERSE_TAGS = new Set(["biblestudy", "bible", "verse", "verses"]);

export function parseFlashcardNote(note: BoardNoteLike): FlashcardEntry | null {
  if (isArchivedNote(note)) return null;
  const clean = stripArchivedMarker(stripMediaTextBlock(note.text ?? ""));
  const lines = clean.split(/\r?\n/);
  const firstIndex = lines.findIndex((l) => l.trim());
  if (firstIndex < 0) return null;
  const first = (lines[firstIndex] ?? "").trim();
  const tags = (clean.match(/#[\p{L}\p{N}_-]+/gu) ?? []).map((t) => t.toLowerCase().replace(/^#/, ""));
  const splitIndex = lines.findIndex((l) => ["---", "back:"].includes(l.trim().toLowerCase()));
  const looksLikeVerse = first.startsWith("📖") || VERSE_REF.test(first) || tags.some((t) => VERSE_TAGS.has(t));
  if (!looksLikeVerse && splitIndex < 0) return null;
  const frontRaw = splitIndex >= 0 ? lines.slice(0, splitIndex).join("\n").trim() : first;
  const backLines = splitIndex >= 0 ? lines.slice(splitIndex + 1) : lines.slice(firstIndex + 1);
  const back = backLines
    .filter((l) => !/^#[\p{L}\p{N}_-]+(\s+#[\p{L}\p{N}_-]+)*$/u.test(l.trim()))
    .join("\n")
    .trim();
  if (!back) return null;
  const front = frontRaw.replace(/^📖\s*/u, "").replace(/^★\s*/, "").trim() || "Verse";
  return { key: note.client_key, front, back, note };
}

export function verseNotes(notes: BoardNoteLike[]): FlashcardEntry[] {
  return notes.flatMap((n) => {
    const entry = parseFlashcardNote(n);
    return entry ? [entry] : [];
  });
}

export type VerseInput = { reference: string; text: string };

export function verseNoteText(input: VerseInput): string {
  const reference = input.reference.trim() || "Verse";
  const body = input.text.trim();
  return body ? `📖 ${reference}\n${body}\n#BibleStudy` : `📖 ${reference}\n#BibleStudy`;
}

export type FlashcardProgress = { box: number; due: string; reps: number; last: string };
export type FlashcardProgressMap = Record<string, FlashcardProgress>;

export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Leitner grading: Know climbs boxes with growing gaps (3d, 7d, then 14d); Still learning resets to tomorrow. */
export function gradeFlashcard(current: FlashcardProgress | undefined, know: boolean, todayISO: string): FlashcardProgress {
  const reps = (current?.reps ?? 0) + 1;
  if (!know) return { box: 1, due: addDaysISO(todayISO, 1), reps, last: todayISO };
  const box = Math.min((current?.box ?? 1) + 1, 3);
  const waitDays = box === 2 ? 3 : (current?.box ?? 1) >= 3 ? 14 : 7;
  return { box, due: addDaysISO(todayISO, waitDays), reps, last: todayISO };
}

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Tolerant localStorage parse: malformed entries are dropped, boxes clamped to 1–3. */
export function parseFlashcardProgress(raw: string | null | undefined): FlashcardProgressMap {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecordValue(value)) return {};
    const out: FlashcardProgressMap = {};
    for (const [key, v] of Object.entries(value)) {
      if (!isRecordValue(v)) continue;
      const box = v["box"];
      const due = v["due"];
      const reps = v["reps"];
      const last = v["last"];
      if (typeof box !== "number" || typeof due !== "string") continue;
      out[key] = {
        box: Math.min(3, Math.max(1, Math.round(box))),
        due,
        reps: typeof reps === "number" ? reps : 0,
        last: typeof last === "string" ? last : "",
      };
    }
    return out;
  } catch {
    return {};
  }
}

export type DueFlashcard = { entry: FlashcardEntry; progress: FlashcardProgress | null };

/** Cards due on/before today (unseen cards count as due today), soonest first. */
export function dueFlashcards(entries: FlashcardEntry[], progress: FlashcardProgressMap, todayISO: string): DueFlashcard[] {
  return entries
    .map((entry) => ({ entry, progress: progress[entry.key] ?? null }))
    .filter(({ progress: p }) => !p || p.due <= todayISO)
    .toSorted((a, b) => {
      const da = a.progress?.due ?? todayISO;
      const db = b.progress?.due ?? todayISO;
      return da.localeCompare(db) || (a.progress?.box ?? 1) - (b.progress?.box ?? 1) || a.entry.front.localeCompare(b.entry.front);
    });
}

/** Cards at the top Leitner box (mastered this cycle). */
export function masteredCount(entries: FlashcardEntry[], progress: FlashcardProgressMap): number {
  return entries.filter((e) => (progress[e.key]?.box ?? 0) >= 3).length;
}
