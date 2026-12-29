import { describe, expect, it } from "vitest";

import {
  buildQuickCaptureNote,
  extractHashtags,
  greetingForHour,
  localDateString,
  noteSnippet,
  noteTitle,
  parseTaskDue,
  parseTaskNote,
  searchNotes,
  summarizeNotes,
  toggleTaskText,
  upcomingTaskNotes,
  type BoardNoteLike,
} from "../lib/dashboard";

const notes: BoardNoteLike[] = [
  {
    client_key: "a",
    text: "Invoice follow-up\nCall finance on Friday",
    color: "#fff3a6",
    date: "2026-12-28",
    image_url: "/api/media/1",
    z: 10,
  },
  { client_key: "b", text: "", drawing_media_id: 2, z: 30 },
  { client_key: "c", text: "   \n  Meeting ideas for the launch", audio_media_id: 3, z: 20 },
];

describe("dashboard helpers", () => {
  it("greets by time of day", () => {
    expect(greetingForHour(9)).toBe("Good morning");
    expect(greetingForHour(15)).toBe("Good afternoon");
    expect(greetingForHour(21)).toBe("Good evening");
  });

  it("formats the local calendar date", () => {
    expect(localDateString(new Date(2026, 11, 29, 23, 30))).toBe("2026-12-29");
  });

  it("derives titles from the first meaningful line", () => {
    expect(noteTitle(notes[0]!)).toBe("Invoice follow-up");
    expect(noteTitle(notes[2]!)).toBe("Meeting ideas for the launch");
  });

  it("falls back to attachment-aware titles and snippets", () => {
    expect(noteTitle(notes[1]!)).toBe("Drawing sticky");
    expect(noteSnippet(notes[1]!)).toBe("Drawing attachment");
    expect(noteTitle({ client_key: "x", text: "" })).toBe("Untitled sticky");
  });

  it("summarizes counts and recency from existing note fields only", () => {
    const summary = summarizeNotes(notes);
    expect(summary.total).toBe(3);
    expect(summary.withImage).toBe(1);
    expect(summary.withDrawing).toBe(1);
    expect(summary.withAudio).toBe(1);
    expect(summary.recent.map((n) => n.client_key)).toEqual(["b", "c", "a"]);
  });

  it("searches text case-insensitively, newest first, and ignores empty queries", () => {
    expect(searchNotes(notes, "INVOICE").map((n) => n.client_key)).toEqual(["a"]);
    expect(searchNotes(notes, "launch").map((n) => n.client_key)).toEqual(["c"]);
    expect(searchNotes(notes, "  ")).toEqual([]);
    expect(searchNotes(notes, "missing")).toEqual([]);
  });

  it("builds a quick-capture note matching the board's add placement", () => {
    const note = buildQuickCaptureNote({
      text: "Hello board",
      existingCount: 1,
      clientKey: "k-test",
      now: new Date(2026, 11, 29),
    });
    expect(note.client_key).toBe("k-test");
    expect(note.text).toBe("Hello board");
    expect(note.date).toBe("2026-12-29");
    expect(note.x).toBe(96);
    expect(note.y).toBe(114);
    expect(note.color).toBe("#ffd6e7");
    expect(note.locked).toBe(false);
  });
});

describe("text-convention tasks and hashtags", () => {
  const openTask: BoardNoteLike = { client_key: "t1", text: "☐ Call supplier 📅 2026-12-30 #work", date: "2026-12-29" };
  const doneTask: BoardNoteLike = { client_key: "t2", text: "☑ File taxes 📅 2026-12-01", date: "2026-12-20" };
  const datedTask: BoardNoteLike = { client_key: "t3", text: "[ ] Book flight due: 2027-01-05 #travel", date: "2026-12-29" };
  const plainNote: BoardNoteLike = { client_key: "n1", text: "Plain note #work", date: "2026-12-28" };
  const taskNotes: BoardNoteLike[] = [openTask, doneTask, datedTask, plainNote];

  it("parses tasks, toggles them, and reads due dates", () => {
    expect(parseTaskNote(openTask)?.done).toBe(false);
    expect(parseTaskNote(doneTask)?.done).toBe(true);
    expect(parseTaskNote(plainNote)).toBeNull();
    expect(toggleTaskText("☐ a")).toBe("☑ a");
    expect(toggleTaskText("[ ] a")).toBe("[x] a");
    expect(parseTaskDue(openTask)).toBe("2026-12-30");
    expect(parseTaskDue(datedTask)).toBe("2027-01-05");
  });

  it("lists upcoming open tasks and hashtag counts", () => {
    expect(upcomingTaskNotes(taskNotes, "2026-12-29").map((u) => u.note.client_key)).toEqual(["t1", "t3"]);
    expect(extractHashtags(taskNotes)).toEqual([
      { tag: "#work", count: 2 },
      { tag: "#travel", count: 1 },
    ]);
  });
});
