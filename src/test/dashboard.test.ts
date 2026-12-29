import { describe, expect, it } from "vitest";

import {
  contactGroups,
  contactNoteText,
  contactNotes,
  isImportantNote,
  parseContactNote,
  mediaFileNotes,
  parseAppView,
  watchNotes,

  buildQuickCaptureNote,
  extractHashtags,
  greetingForHour,
  localDateString,
  noteSnippet,
  noteTitle,
  pageNoteCounts,
  pagesStoreHasContent,
  parsePagesStoreWithMeta,
  serializePagesStoreWithMeta,
  shouldAdoptRemotePages,
  parseTaskDue,
  parseTaskNote,
  searchNotes,
  summarizeNotes,
  toggleImportantText,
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

describe("dashboard app views (dock)", () => {
  const fileNotes: BoardNoteLike[] = [
    { client_key: "img", text: "Chart #Forex 📅 2026-12-30", image_url: "https://x/img.png" },
    { client_key: "draw", text: "Sketch", drawing_url: "https://x/d.png" },
    { client_key: "voice", text: "Note", audio_url: "https://x/a.mp3" },
    { client_key: "plain", text: "Just text #ideas" },
  ];

  it("parses only the known app views from the URL", () => {
    expect(parseAppView("files")).toBe("files");
    expect(parseAppView("watch")).toBe("watch");
    expect(parseAppView("contacts")).toBe("contacts");
    expect(parseAppView("messages")).toBe("messages");
    expect(parseAppView("calendar")).toBeNull();
    expect(parseAppView("")).toBeNull();
    expect(parseAppView(null)).toBeNull();
    expect(parseAppView(undefined)).toBeNull();
  });

  it("mediaFileNotes keeps image/drawing/audio stickies in order", () => {
    expect(mediaFileNotes(fileNotes).map((n) => n.client_key)).toEqual(["img", "draw", "voice"]);
    expect(mediaFileNotes([])).toEqual([]);
  });

  it("watchNotes keeps image/audio stickies for the theater grid", () => {
    expect(watchNotes(fileNotes).map((n) => n.client_key)).toEqual(["img", "voice"]);
  });

  it("contactGroups derives contacts from hashtags with titles and counts", () => {
    const groups = contactGroups([
      { client_key: "1", text: "Call Ana #Family" },
      { client_key: "2", text: "Second #family note\nmore text" },
      { client_key: "3", text: "No tags here" },
      { client_key: "4", text: "Buy milk #Shopping #family" },
    ]);
    expect(groups).toEqual([
      { tag: "#Family", count: 3, titles: ["Call Ana #Family", "Second #family note", "Buy milk #Shopping #family"] },
      { tag: "#Shopping", count: 1, titles: ["Buy milk #Shopping #family"] },
    ]);
    expect(contactGroups([])).toEqual([]);
  });

  it("round-trips a saved contact through its sticky text", () => {
    const text = contactNoteText({
      name: "Ana Kigali",
      email: "ana@example.com",
      phone: "+250 700 000 000",
      notes: "Met at Bigogwe\n#family",
    });
    expect(text.split("\n")[1]).toBe("contact:");
    expect(parseContactNote({ client_key: "c1", text })).toEqual({
      key: "c1",
      name: "Ana Kigali",
      email: "ana@example.com",
      phone: "+250 700 000 000",
      notes: "Met at Bigogwe\n#family",
    });
  });

  it("contactNotes keeps only contact-marked stickies, sorted by name", () => {
    const saved = contactNotes([
      { client_key: "x", text: "Ordinary note" },
      { client_key: "b", text: contactNoteText({ name: "Bob", email: "", phone: "", notes: "" }) },
      { client_key: "a", text: contactNoteText({ name: "Ana", email: "ana@x.com", phone: "", notes: "" }) },
    ]);
    expect(saved.map((c) => c.name)).toEqual(["Ana", "Bob"]);
    expect(parseContactNote({ client_key: "x", text: "Ordinary note" })).toBeNull();
  });
});

describe("important stickies (star convention)", () => {
  it("detects the ★ prefix and toggles it on and off", () => {
    expect(isImportantNote({ client_key: "1", text: "★ Plan 2026" })).toBe(true);
    expect(isImportantNote({ client_key: "2", text: "Plan 2026" })).toBe(false);
    expect(isImportantNote({ client_key: "3", text: "  ★ star first" })).toBe(true);
    expect(toggleImportantText("Plan 2026")).toBe("★ Plan 2026");
    expect(toggleImportantText("★ Plan 2026")).toBe("Plan 2026");
    expect(toggleImportantText("★Plan")).toBe("Plan");
  });

  it("keeps the star out of display titles", () => {
    expect(noteTitle({ client_key: "1", text: "★ Plan 2026 visit Bigogwe" })).toBe("Plan 2026 visit Bigogwe");
  });
});

describe("sidebar page counts", () => {
  const store = {
    pages: [
      { id: "main", name: "Main" },
      { id: "pg-kilanja", name: "Kilanja" },
    ],
    assignments: { x: "pg-kilanja" },
  };
  const pageNotes: BoardNoteLike[] = [
    { client_key: "u", text: "Unassigned note" },
    { client_key: "x", text: "Assigned to Kilanja" },
    { client_key: "y", text: "Tagged #kilanja elsewhere" },
  ];

  it("counts assigned + hashtag-matched notes per page, Main for the rest", () => {
    const counts = pageNoteCounts(pageNotes, store);
    expect(counts["main"]).toBe(2); // u (unassigned) + y (tag match also lands on main)
    expect(counts["pg-kilanja"]).toBe(2); // x (assigned) + y (tag match)
  });

  it("starts every known page at zero", () => {
    const counts = pageNoteCounts([], store);
    expect(counts).toEqual({ main: 0, "pg-kilanja": 0 });
  });
});

describe("board pages cross-device sync metadata", () => {
  it("round-trips the embedded updatedAt timestamp", () => {
    const store = { pages: [{ id: "main", name: "Main" }, { id: "kilanja", name: "Kilanja" }], assignments: { s1: "kilanja" } };
    const raw = serializePagesStoreWithMeta(store, "2026-12-29T00:00:00.000Z");
    const parsed = parsePagesStoreWithMeta(raw);
    expect(parsed.updatedAt).toBe("2026-12-29T00:00:00.000Z");
    expect(parsed.store).toEqual(store);
  });

  it("parses legacy stores without a timestamp", () => {
    const parsed = parsePagesStoreWithMeta(JSON.stringify({ pages: [{ id: "main", name: "Main" }], assignments: {} }));
    expect(parsed.updatedAt).toBeNull();
    expect(parsed.store.pages).toHaveLength(1);
    expect(parsePagesStoreWithMeta(null).store.pages).toHaveLength(1);
    expect(parsePagesStoreWithMeta("not json").updatedAt).toBeNull();
  });

  it("detects user content beyond the default Main page", () => {
    expect(pagesStoreHasContent({ pages: [{ id: "main", name: "Main" }], assignments: {} })).toBe(false);
    expect(pagesStoreHasContent({ pages: [{ id: "main", name: "Main" }, { id: "kilanja", name: "Kilanja" }], assignments: {} })).toBe(true);
    expect(pagesStoreHasContent({ pages: [{ id: "main", name: "Main" }], assignments: { s1: "kilanja" } })).toBe(true);
  });

  it("adopts the remote copy only when it is newer", () => {
    expect(shouldAdoptRemotePages(null, "2026-01-01T00:00:00.000Z")).toBe(true);
    expect(shouldAdoptRemotePages("2026-01-02T00:00:00.000Z", "2026-01-01T00:00:00.000Z")).toBe(false);
    expect(shouldAdoptRemotePages("2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z")).toBe(false);
    expect(shouldAdoptRemotePages("2026-01-01T00:00:00.000Z", null)).toBe(false);
    expect(shouldAdoptRemotePages(null, null)).toBe(false);
  });
});
