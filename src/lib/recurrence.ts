import {
  isImportantNote,
  PAGES_STORE_CLIENT_KEY,
  parseTaskDue,
  parseTaskNote,
  toggleTaskText,
  type BoardNoteLike,
  type UpcomingTask,
} from "./dashboard";
import { stripMediaTextBlock } from "./media-text";

/** Open tasks whose due date is before `today`, soonest first. */
export function overdueTaskNotes(notes: BoardNoteLike[], today: string): UpcomingTask[] {
  return notes
    .flatMap((note) => {
      const task = parseTaskNote(note);
      const due = parseTaskDue(note);
      return task && !task.done && due && due < today ? [{ note, due }] : [];
    })
    .toSorted((a, b) => a.due.localeCompare(b.due));
}

/** Open tasks due exactly on `today`. */
export function dueTodayTaskNotes(notes: BoardNoteLike[], today: string): UpcomingTask[] {
  return notes
    .flatMap((note) => {
      const task = parseTaskNote(note);
      const due = parseTaskDue(note);
      return task && !task.done && due === today ? [{ note, due }] : [];
    })
    .toSorted((a, b) => a.due.localeCompare(b.due));
}

/** Stickies dated today (the calendar's "today" column). */
export function todayDatedNotes(notes: BoardNoteLike[], today: string): BoardNoteLike[] {
  return notes.filter((note) => note.date === today && note.client_key !== PAGES_STORE_CLIENT_KEY);
}

/** One random ★ important sticky (for the Today brief resurfacing slot). */
export function pickRandomImportant(notes: BoardNoteLike[], random: () => number = Math.random): BoardNoteLike | null {
  const candidates = notes.filter((note) => isImportantNote(note));
  if (candidates.length === 0) return null;
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[index] ?? null;
}

export type RecurrenceUnit = "day" | "week" | "month" | "year";

export type Recurrence =
  | { kind: "interval"; amount: number; unit: RecurrenceUnit }
  | { kind: "weekdays"; days: number[] };

const RECURRENCE_WEEKDAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const RECURRENCE_WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Recurrence written in a task sticky: `every week`, `every 2 weeks`,
 * `weekly`, or `every Mon, Wed, Fri`. Completing the task on the dashboard
 * spawns the next occurrence (see recurrenceSpawnText). Mirrored in
 * public/storyboard-text-tools.js for the board.
 */
export function parseRecurrence(text: string): Recurrence | null {
  const clean = stripMediaTextBlock(text);
  const every = /\bevery\s+([^#\n]*)/i.exec(clean);
  if (every) {
    const rest = (every[1] ?? "").trim();
    const interval = /^(\d+)?\s*(days?|weeks?|months?|years?)\b/i.exec(rest);
    if (interval) {
      const amount = Math.max(1, Number.parseInt(interval[1] ?? "1", 10) || 1);
      const unitWord = (interval[2] ?? "day").toLowerCase().replace(/s$/, "");
      const unit: RecurrenceUnit =
        unitWord === "week" || unitWord === "month" || unitWord === "year" ? unitWord : "day";
      return { kind: "interval", amount, unit };
    }
    const weekdayList =
      /^((?:sun|mon|tue|wed|thu|fri|sat)(?:day)?(?:\s*(?:,|\/|and)\s*(?:sun|mon|tue|wed|thu|fri|sat)(?:day)?)*)/i.exec(rest);
    if (weekdayList) {
      const days = [
        ...new Set(
          (weekdayList[1] ?? "")
            .toLowerCase()
            .match(/sun|mon|tue|wed|thu|fri|sat/g)
            ?.map((d) => RECURRENCE_WEEKDAYS[d] ?? -1)
            .filter((d) => d >= 0) ?? [],
        ),
      ].toSorted((a, b) => a - b);
      if (days.length > 0) return { kind: "weekdays", days };
    }
    return null;
  }
  const word = /\b(daily|weekly|monthly|yearly)\b/i.exec(clean);
  if (word) {
    const units: Record<string, Recurrence> = {
      daily: { kind: "interval", amount: 1, unit: "day" },
      weekly: { kind: "interval", amount: 1, unit: "week" },
      monthly: { kind: "interval", amount: 1, unit: "month" },
      yearly: { kind: "interval", amount: 1, unit: "year" },
    };
    return units[(word[1] ?? "").toLowerCase()] ?? null;
  }
  return null;
}

export function recurrenceLabel(recurrence: Recurrence): string {
  if (recurrence.kind === "weekdays")
    return recurrence.days.map((d) => RECURRENCE_WEEKDAY_LABELS[d] ?? String(d)).join("/");
  if (recurrence.amount === 1) return recurrence.unit === "day" ? "daily" : `every ${recurrence.unit}`;
  return `every ${recurrence.amount} ${recurrence.unit}s`;
}

function recurrenceAddMonths(date: Date, months: number): Date {
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target;
}

function advanceRecurrence(date: Date, recurrence: Recurrence): Date {
  if (recurrence.kind === "weekdays") {
    const next = new Date(date);
    do {
      next.setUTCDate(next.getUTCDate() + 1);
    } while (!recurrence.days.includes(next.getUTCDay()));
    return next;
  }
  const next = new Date(date);
  if (recurrence.unit === "day") next.setUTCDate(next.getUTCDate() + recurrence.amount);
  else if (recurrence.unit === "week") next.setUTCDate(next.getUTCDate() + recurrence.amount * 7);
  else if (recurrence.unit === "month") return recurrenceAddMonths(next, recurrence.amount);
  else return recurrenceAddMonths(next, recurrence.amount * 12);
  return next;
}

/**
 * Next occurrence after completing one due on `dueISO`, skipping occurrences
 * already past relative to `todayISO` (completing late jumps to the next
 * future occurrence instead of spawning a missed one).
 */
export function nextRecurrenceDate(dueISO: string, recurrence: Recurrence, todayISO: string): string {
  let next = advanceRecurrence(new Date(`${dueISO}T00:00:00Z`), recurrence);
  let guard = 0;
  while (next.toISOString().slice(0, 10) <= todayISO && guard < 1000) {
    next = advanceRecurrence(next, recurrence);
    guard += 1;
  }
  return next.toISOString().slice(0, 10);
}

/** The follow-up sticky text for a completed occurrence: reopened, due advanced. */
export function recurrenceSpawnText(text: string, nextDue: string): string {
  // Accept either the pre-toggle (☐) or post-toggle (☑) text: the spawn is
  // always an open task.
  const reopened = parseTaskNote({ client_key: "", text })?.done ? toggleTaskText(text) : text;
  if (/📅\s*\d{4}-\d{2}-\d{2}/.test(reopened))
    return reopened.replace(/(📅\s*)\d{4}-\d{2}-\d{2}/, `$1${nextDue}`);
  if (/due[:\s]*\d{4}-\d{2}-\d{2}/i.test(reopened))
    return reopened.replace(/(due[:\s]*)\d{4}-\d{2}-\d{2}/i, `$1${nextDue}`);
  return `${reopened.trimEnd()} 📅 ${nextDue}`;
}
