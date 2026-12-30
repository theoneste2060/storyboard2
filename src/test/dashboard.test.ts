import { describe, expect, it } from "vitest";

import {
  contactGroups,
  activeNotes,
  archiveNoteText,
  archivedNotes,
  formatJournalDate,
  isArchivedNote,
  journalByMonth,
  journalEntries,
  journalEntryText,
  journalForDate,
  onThisDayEntries,
  parseJournalNote,
  stripArchivedMarker,
  toggleArchivedText,
  unarchiveNoteText,
  contactNoteText,
  contactNotes,
  noteHasAudio,
  noteHasDrawing,
  noteHasImage,
  isImportantNote,
  parseContactNote,
  mediaFileNotes,
  parseAppView,
  watchNotes,

  buildQuickCaptureNote,
  extractHashtags,
  driveFileText,
  parseDriveFileRef,
  tagCounts,
  greetingForHour,
  localDateString,
  noteSnippet,
  noteTitle,
  noteToPayload,
  pageNoteCounts,
  pagesStoreHasContent,
  parsePagesStoreWithMeta,
  groupPagesByFolder,
  withPageFolder,
  withPageRenamed,
  withoutPage,
  withFolderRenamed,
  withoutFolder,
  renamedDriveFileText,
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
import {
  dueTodayTaskNotes,
  nextRecurrenceDate,
  overdueTaskNotes,
  parseRecurrence,
  pickRandomImportant,
  recurrenceLabel,
  recurrenceSpawnText,
  todayDatedNotes,
  type Recurrence,
} from "../lib/recurrence";
import {
  hasMediaText,
  mediaTextKindForNote,
  parseMediaText,
  stripMediaTextBlock,
  withMediaText,
} from "../lib/media-text";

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

describe("recurring tasks", () => {
  it("parses interval recurrences", () => {
    expect(parseRecurrence("☐ Bible study 📅 2026-12-29 every week")).toEqual({ kind: "interval", amount: 1, unit: "week" });
    expect(parseRecurrence("☐ every 2 weeks")).toEqual({ kind: "interval", amount: 2, unit: "week" });
    expect(parseRecurrence("☐ every 3 days")).toEqual({ kind: "interval", amount: 3, unit: "day" });
    expect(parseRecurrence("☐ Every Month")).toEqual({ kind: "interval", amount: 1, unit: "month" });
    expect(parseRecurrence("☐ weekly sync")).toEqual({ kind: "interval", amount: 1, unit: "week" });
    expect(parseRecurrence("☐ daily verses")).toEqual({ kind: "interval", amount: 1, unit: "day" });
  });

  it("parses weekday recurrences", () => {
    expect(parseRecurrence("☐ Buy milk every Mon/Wed/Fri")).toEqual({ kind: "weekdays", days: [1, 3, 5] });
    expect(parseRecurrence("☐ every Monday")).toEqual({ kind: "weekdays", days: [1] });
    expect(parseRecurrence("☐ every sat, sun")).toEqual({ kind: "weekdays", days: [0, 6] });
  });

  it("returns null without a recurrence", () => {
    expect(parseRecurrence("☐ One-off thing 📅 2026-12-29")).toBeNull();
    expect(parseRecurrence("☐ everyday things")).toBeNull();
    expect(parseRecurrence("Plain note")).toBeNull();
  });

  it("labels recurrences readably", () => {
    expect(recurrenceLabel({ kind: "interval", amount: 1, unit: "week" })).toBe("every week");
    expect(recurrenceLabel({ kind: "interval", amount: 1, unit: "day" })).toBe("daily");
    expect(recurrenceLabel({ kind: "interval", amount: 2, unit: "month" })).toBe("every 2 months");
    expect(recurrenceLabel({ kind: "weekdays", days: [1, 3, 5] })).toBe("Mon/Wed/Fri");
  });

  it("advances intervals from the due date", () => {
    const weekly: Recurrence = { kind: "interval", amount: 1, unit: "week" };
    expect(nextRecurrenceDate("2026-12-29", weekly, "2026-12-29")).toBe("2027-01-05");
    expect(nextRecurrenceDate("2026-12-29", { kind: "interval", amount: 3, unit: "day" }, "2026-12-29")).toBe("2027-01-01");
  });

  it("skips missed occurrences when completing late", () => {
    const weekly: Recurrence = { kind: "interval", amount: 1, unit: "week" };
    expect(nextRecurrenceDate("2026-12-01", weekly, "2026-12-29")).toBe("2027-01-05");
  });

  it("clamps month-end advances", () => {
    expect(nextRecurrenceDate("2026-01-31", { kind: "interval", amount: 1, unit: "month" }, "2026-01-31")).toBe("2026-02-28");
    expect(nextRecurrenceDate("2024-02-29", { kind: "interval", amount: 1, unit: "year" }, "2024-02-29")).toBe("2025-02-28");
  });

  it("finds the next matching weekday", () => {
    const mwf: Recurrence = { kind: "weekdays", days: [1, 3, 5] };
    // 2026-12-29 is a Tuesday -> next is Wednesday 2026-12-30.
    expect(nextRecurrenceDate("2026-12-29", mwf, "2026-12-29")).toBe("2026-12-30");
    // Completing the Friday one late (on Monday) skips to the next future slot: Wednesday.
    expect(nextRecurrenceDate("2026-12-25", mwf, "2026-12-28")).toBe("2026-12-30");
  });

  it("rewrites the spawn text: reopened, due advanced", () => {
    expect(recurrenceSpawnText("☑ Bible study 📅 2026-12-29 every week", "2027-01-05"))
      .toBe("☐ Bible study 📅 2027-01-05 every week");
    expect(recurrenceSpawnText("☑ Gym due: 2026-12-29 weekly", "2027-01-05"))
      .toBe("☐ Gym due: 2027-01-05 weekly");
    expect(recurrenceSpawnText("[x] Call weekly", "2027-01-05"))
      .toBe("[ ] Call weekly 📅 2027-01-05");
    // Pre-toggle (still ☐) text also spawns an open occurrence, never a checked one.
    expect(recurrenceSpawnText("☐ Gym 📅 2026-12-29 weekly", "2027-01-05"))
      .toBe("☐ Gym 📅 2027-01-05 weekly");
  });
});

const mk = (client_key: string, text: string, date: string | null = null): BoardNoteLike => ({ client_key, text, date });
const mkJ = (client_key: string, text: string, date: string | null = null): BoardNoteLike => ({ client_key, text, date });

describe("today brief buckets", () => {

  it("splits open tasks into overdue vs due today", () => {
    const list = [
      mk("a", "☐ Old 📅 2026-12-20"),
      mk("b", "☐ Today 📅 2026-12-29"),
      mk("c", "☐ Future 📅 2027-01-10"),
      mk("d", "☑ Done old 📅 2026-12-20"),
      mk("e", "Plain 📅 2026-12-20"),
    ];
    expect(overdueTaskNotes(list, "2026-12-29").map((t) => t.note.client_key)).toEqual(["a"]);
    expect(dueTodayTaskNotes(list, "2026-12-29").map((t) => t.note.client_key)).toEqual(["b"]);
  });

  it("finds stickies dated today", () => {
    const list = [mk("a", "dated today", "2026-12-29"), mk("b", "dated later", "2027-01-01"), mk("c", "undated")];
    expect(todayDatedNotes(list, "2026-12-29").map((n) => n.client_key)).toEqual(["a"]);
  });

  it("picks a random important sticky with the injected rng", () => {
    const list = [mk("a", "★ One"), mk("b", "Two"), mk("c", "★ Three")];
    expect(pickRandomImportant(list, () => 0)?.client_key).toBe("a");
    expect(pickRandomImportant(list, () => 0.99)?.client_key).toBe("c");
    expect(pickRandomImportant([mk("b", "Two")])).toBeNull();
  });
});

describe("searchable media text", () => {
  it("parses transcript and text-in-image blocks", () => {
    expect(parseMediaText({ text: "Voice note\n\ntranscript:\ncall the kilanja office" }))
      .toEqual({ kind: "transcript", text: "call the kilanja office" });
    expect(parseMediaText({ text: "Shot\ntext in image: Invoice 1042 due 2027-01-15" }))
      .toEqual({ kind: "image-text", text: "Invoice 1042 due 2027-01-15" });
    expect(parseMediaText({ text: "plain sticky" })).toBeNull();
  });

  it("strips the block from visible text and replacements round-trip", () => {
    const text = "Morning call\n\ntranscript:\nsecretword zebras";
    expect(stripMediaTextBlock(text)).toBe("Morning call");
    expect(withMediaText(text, "transcript", "new words")).toBe("Morning call\n\ntranscript:\nnew words");
    expect(withMediaText(text, "transcript", "  ")).toBe("Morning call");
    expect(hasMediaText({ text })).toBe(true);
    expect(hasMediaText({ text: "plain" })).toBe(false);
  });

  it("keeps transcript words out of titles/snippets but searchable", () => {
    const voice: BoardNoteLike = {
      client_key: "v1",
      text: "Voice memo\n\ntranscript:\nthe zebras arrive at dawn",
      audio_url: "https://x/voice.mp3",
    };
    expect(noteTitle(voice)).toBe("Voice memo");
    expect(noteSnippet(voice)).not.toContain("zebras");
    expect(searchNotes([voice], "zebras")).toEqual([voice]);
    expect(mediaTextKindForNote(voice)).toBe("transcript");
    const shot: BoardNoteLike = {
      client_key: "s1",
      text: "Receipt shot\n\ntext in image:\nInvoice 1042 total 45000",
      image_url: "https://x/shot.png",
    };
    expect(searchNotes([shot], "1042")).toEqual([shot]);
    expect(mediaTextKindForNote(shot)).toBe("image-text");
  });

  it("ignores recurrence words spoken only in a transcript", () => {
    expect(parseRecurrence("\u2610 Gym 📅 2026-12-29\n\ntranscript:\nevery week I said")).toBeNull();
  });
});

describe("journal entries", () => {

  it("parses canonical entries and round-trips the builder", () => {
    const text = journalEntryText("Saw zebras at dawn\nGrateful for rain", "2026-12-29");
    expect(text).toBe("📔 Journal \u2014 2026-12-29\njournal:\nSaw zebras at dawn\nGrateful for rain");
    expect(parseJournalNote(mkJ("j1", text, "2026-12-29"))).toMatchObject({ key: "j1", dateISO: "2026-12-29", body: "Saw zebras at dawn\nGrateful for rain" });
  });

  it("recognises board-template entries dated by the sticky date", () => {
    const entry = parseJournalNote(mkJ("j2", "Journal \u2014 \nToday I noticed:\nSaw zebras", "2026-12-28"));
    expect(entry?.dateISO).toBe("2026-12-28");
    expect(entry?.body).toBe("Today I noticed:\nSaw zebras");
  });

  it("falls back to the heading date and rejects lookalikes", () => {
    expect(parseJournalNote(mkJ("j3", "📔 Journal \u2014 2025-12-29\njournal:\nlast year"))?.dateISO).toBe("2025-12-29");
    expect(parseJournalNote(mkJ("x", "Journal of my travels\nlots of text", "2026-01-01"))).toBeNull();
    expect(parseJournalNote(mkJ("y", "\u2610 Journal tasks today", "2026-01-01"))).toBeNull();
  });

  it("groups the archive by month, newest first, with today + on-this-day helpers", () => {
    const list = journalEntries([
      mkJ("a", journalEntryText("nov", "2026-11-15"), "2026-11-15"),
      mkJ("b", journalEntryText("dec", "2026-12-01"), "2026-12-01"),
      mkJ("c", journalEntryText("last dec", "2025-12-29"), "2025-12-29"),
      mkJ("x", "not a journal", "2026-12-01"),
    ]);
    expect(list.map((e) => e.key)).toEqual(["b", "a", "c"]);
    expect(journalForDate(list, "2026-12-01")?.key).toBe("b");
    expect(journalForDate(list, "2026-12-29")).toBeNull();
    expect(journalByMonth(list).map((g) => g.label)).toEqual(["December 2026", "November 2026", "December 2025"]);
    expect(onThisDayEntries(list, "2026-12-29").map((e) => e.key)).toEqual(["c"]);
    expect(formatJournalDate("2026-12-29")).toBe("Tue, Dec 29, 2026");
  });
});

describe("archived stickies", () => {
  it("detects the marker and round-trips archive/unarchive", () => {
    const text = "Trip notes\n\narchived:";
    expect(isArchivedNote({ client_key: "a", text })).toBe(true);
    expect(isArchivedNote({ client_key: "a", text: "Trip notes" })).toBe(false);
    expect(unarchiveNoteText(text)).toBe("Trip notes");
    expect(archiveNoteText("Trip notes")).toBe("Trip notes\n\narchived:");
    expect(archiveNoteText(archiveNoteText("Trip notes"))).toBe("Trip notes\n\narchived:");
    expect(toggleArchivedText("Trip notes")).toBe("Trip notes\n\narchived:");
    expect(toggleArchivedText(text)).toBe("Trip notes");
    expect(stripArchivedMarker("archived:")).toBe("");
  });

  it("keeps transcript blocks intact when archiving", () => {
    const withTranscript = "Voice memo\n\ntranscript:\nhello zebras\n\narchived:";
    expect(stripArchivedMarker(withTranscript)).toBe("Voice memo\n\ntranscript:\nhello zebras");
    expect(isArchivedNote({ client_key: "v", text: withTranscript })).toBe(true);
  });

  it("keeps the marker out of titles and snippets", () => {
    const note: BoardNoteLike = { client_key: "n", text: "Trip notes\nPack bags\n\narchived:" };
    expect(noteTitle(note)).toBe("Trip notes");
    expect(noteSnippet(note)).not.toContain("archived");
  });

  it("partitions active vs archived and excludes archived from summaries", () => {
    const list: BoardNoteLike[] = [
      { client_key: "a", text: "Active one" },
      { client_key: "b", text: "Old one\n\narchived:" },
      { client_key: "c", text: "Active two", image_url: "https://x/i.png" },
    ];
    expect(activeNotes(list).map((n) => n.client_key)).toEqual(["a", "c"]);
    expect(archivedNotes(list).map((n) => n.client_key)).toEqual(["b"]);
    expect(summarizeNotes(list).total).toBe(2);
    expect(summarizeNotes(list).withImage).toBe(1);
  });
});

describe("explicit titles, proper tags and PDF drive markers", () => {
  it("prefers an explicit title over the first text line", () => {
    const note: BoardNoteLike = { client_key: "n", title: "  Budget 2026  ", text: "first line\nsecond" };
    expect(noteTitle(note)).toBe("Budget 2026");
    const blank: BoardNoteLike = { client_key: "n", title: "   ", text: "first line\nsecond" };
    expect(noteTitle(blank)).toBe("first line");
  });

  it("counts proper tags across active notes only", () => {
    const list: BoardNoteLike[] = [
      { client_key: "a", text: "one", tags: ["Finance", "Work"] },
      { client_key: "b", text: "two", tags: ["Finance"] },
      { client_key: "c", text: "three\n\narchived:", tags: ["Finance"] },
    ];
    expect(tagCounts(list)).toEqual([
      { name: "Finance", count: 2 },
      { name: "Work", count: 1 },
    ]);
  });

  it("round-trips the PDF mime through the drive marker", () => {
    const text = driveFileText("report.pdf", 42, "document", "application/pdf");
    expect(text).toBe("report.pdf\ndrive-file:42:document:application/pdf");
    expect(parseDriveFileRef(text)).toEqual({
      id: 42,
      category: "document",
      url: "/api/media/42",
      mime: "application/pdf",
    });
    // Legacy markers without a mime still parse (no mime key).
    expect(parseDriveFileRef("old.txt\ndrive-file:7:document")).toEqual({
      id: 7,
      category: "document",
      url: "/api/media/7",
    });
    // Mimes are sanitized: parameters and junk never reach the marker.
    expect(driveFileText("a.pdf", 1, "document", "application/pdf; charset=binary")).toContain(
      "drive-file:1:document:application/pdf",
    );
    expect(driveFileText("a.pdf", 1, "document", "not a mime!!")).toBe("a.pdf\ndrive-file:1:document");
  });
});

describe("board page folders", () => {
  it("preserves folders through pages-store parse/serialize (legacy stores tolerated)", () => {
    const raw = JSON.stringify({
      pages: [
        { id: "main", name: "Main", folder: "Ignored" },
        { id: "p1", name: "Kilanja", folder: "  Trips  " },
        { id: "p2", name: "Forex" },
      ],
      assignments: { a: "p1" },
    });
    const store = parsePagesStoreWithMeta(raw).store;
    expect(store.pages.find((pg) => pg.id === "p1")?.folder).toBe("Trips");
    expect(store.pages.find((pg) => pg.id === "p2")?.folder).toBeUndefined();
    expect(store.pages[0]?.folder).toBeUndefined();
    const roundTripped = parsePagesStoreWithMeta(serializePagesStoreWithMeta(store, "2026-01-01T00:00:00.000Z")).store;
    expect(roundTripped.pages.find((pg) => pg.id === "p1")?.folder).toBe("Trips");
  });

  it("groups pages with ungrouped first (Main leading) then folders A-Z", () => {
    const groups = groupPagesByFolder([
      { id: "main", name: "Main" },
      { id: "p1", name: "B one", folder: "Beta" },
      { id: "p2", name: "Loose" },
      { id: "p3", name: "A one", folder: "Alpha" },
      { id: "p4", name: "B two", folder: "Beta" },
    ]);
    expect(groups.map((g) => g.folder)).toEqual([null, "Alpha", "Beta"]);
    expect(groups[0]?.pages.map((pg) => pg.id)).toEqual(["main", "p2"]);
    expect(groups[2]?.pages.map((pg) => pg.id)).toEqual(["p1", "p4"]);
  });

  it("moves pages between folders and never moves Main", () => {
    const store = parsePagesStoreWithMeta(JSON.stringify({
      pages: [{ id: "main", name: "Main" }, { id: "p1", name: "Kilanja" }],
      assignments: {},
    })).store;
    const moved = withPageFolder(store, "p1", " Trips ");
    expect(moved.pages.find((pg) => pg.id === "p1")?.folder).toBe("Trips");
    const cleared = withPageFolder(moved, "p1", "  ");
    expect(cleared.pages.find((pg) => pg.id === "p1")?.folder).toBeUndefined();
    expect(withPageFolder(store, "main", "Trips")).toBe(store);
    expect(withPageFolder(store, "missing", "Trips")).toBe(store);
  });

  it("renames and deletes pages and folders (Main always protected)", () => {
    const store = parsePagesStoreWithMeta(JSON.stringify({
      pages: [
        { id: "main", name: "Main" },
        { id: "p1", name: "Kilanja", folder: "Travel" },
        { id: "p2", name: "Forex", folder: "Travel" },
      ],
      assignments: { n1: "p1", n2: "p2" },
    })).store;
    const renamed = withPageRenamed(store, "p1", " Kilanja 2 ");
    expect(renamed.pages.find((pg) => pg.id === "p1")?.name).toBe("Kilanja 2");
    expect(withPageRenamed(store, "main", "Home")).toBe(store);
    expect(withPageRenamed(store, "p1", "  ")).toBe(store);
    const deleted = withoutPage(store, "p1");
    expect(deleted.pages.map((pg) => pg.id)).toEqual(["main", "p2"]);
    expect(deleted.assignments).toEqual({ n2: "p2" });
    expect(withoutPage(store, "main")).toBe(store);
    const folderRenamed = withFolderRenamed(store, "Travel", "Trips 2026");
    expect(folderRenamed.pages.filter((pg) => pg.folder === "Trips 2026")).toHaveLength(2);
    const folderDeleted = withoutFolder(store, "Travel");
    expect(folderDeleted.pages.every((pg) => pg.folder === undefined)).toBe(true);
    expect(folderDeleted.pages).toHaveLength(3);
  });

  it("renames a Drive file sticky without touching its drive-file marker", () => {
    const text = driveFileText("old-name.txt", 42, "document", "text/plain");
    expect(renamedDriveFileText(text, "new name.pdf")).toBe("new name.pdf\ndrive-file:42:document:text/plain");
    expect(renamedDriveFileText(text, "  ")).toBe(text);
    expect(renamedDriveFileText("drive-file:7:image", "photo.png")).toBe("photo.png\ndrive-file:7:image");
  });

  it("classifies Drive uploads under Images / Drawings / Voice (Library filters + counts)", () => {
    const img = { client_key: "i1", text: driveFileText("shot.png", 11, "image", "image/png") };
    const draw = { client_key: "d1", text: "sketch", drawing_media_id: 55 };
    const voice = { client_key: "a1", text: driveFileText("memo.webm", 13, "audio", "audio/webm") };
    const doc = { client_key: "f1", text: driveFileText("book.pdf", 14, "document", "application/pdf") };
    const boardImg = { client_key: "i2", text: "photo", image_media_id: 99 };
    expect(noteHasImage(img)).toBe(true);
    expect(noteHasImage(boardImg)).toBe(true);
    expect(noteHasImage(draw)).toBe(false);
    expect(noteHasDrawing(draw)).toBe(true);
    expect(noteHasAudio(voice)).toBe(true);
    expect(noteHasAudio(img)).toBe(false);
    expect(noteHasImage(doc)).toBe(false);
    const summary = summarizeNotes([img, draw, voice, doc, boardImg]);
    expect({ image: summary.withImage, drawing: summary.withDrawing, audio: summary.withAudio }).toEqual({ image: 2, drawing: 1, audio: 1 });
  });

  it("preserves sticky text and image layout through dashboard note payloads", () => {
    const payload = noteToPayload({ client_key: "n1", align: "center", valign: "right" }, "n2");
    expect(payload).toMatchObject({ client_key: "n2", align: "center", valign: "right" });
  });
});
