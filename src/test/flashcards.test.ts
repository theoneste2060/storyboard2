import { describe, expect, it } from "vitest";

import type { BoardNoteLike } from "../lib/dashboard";
import {
  addDaysISO,
  dueFlashcards,
  gradeFlashcard,
  masteredCount,
  parseFlashcardNote,
  parseFlashcardProgress,
  verseNoteText,
  verseNotes,
} from "../lib/flashcards";

const mk = (client_key: string, text: string, date: string | null = "2026-12-29"): BoardNoteLike => ({
  client_key,
  text,
  date,
});

describe("verse flashcard parsing", () => {
  it("parses a 📖 heading verse and strips the hashtag line from the back", () => {
    const entry = parseFlashcardNote(mk("a", "📖 John 3:16\nFor God so loved the world\n#BibleStudy"));
    expect(entry?.front).toBe("John 3:16");
    expect(entry?.back).toBe("For God so loved the world");
  });

  it("parses a reference-first-line verse with a tag", () => {
    const entry = parseFlashcardNote(mk("b", "Psalm 23:1\nThe LORD is my shepherd\n#biblestudy"));
    expect(entry?.front).toBe("Psalm 23:1");
    expect(entry?.back).toBe("The LORD is my shepherd");
  });

  it("supports generic front/back splits without verse signals", () => {
    const entry = parseFlashcardNote(mk("c", "Capital of Rwanda?\n---\nKigali"));
    expect(entry?.front).toBe("Capital of Rwanda?");
    expect(entry?.back).toBe("Kigali");
    expect(parseFlashcardNote(mk("d", "Front\nback:\nthe answer"))?.back).toBe("the answer");
  });

  it("rejects plain notes, archived verses, and reference-only stickies", () => {
    expect(parseFlashcardNote(mk("e", "Trip notes\nmore lines here"))).toBeNull();
    expect(parseFlashcardNote(mk("f", "📖 John 3:16\nFor God so loved\n\narchived:"))).toBeNull();
    expect(parseFlashcardNote(mk("g", "📖 John 3:16"))).toBeNull();
  });

  it("collects verse notes and round-trips the verse builder", () => {
    const built = verseNoteText({ reference: "Micah 6:8", text: "uniquezebraword verse" });
    expect(built).toBe("📖 Micah 6:8\nuniquezebraword verse\n#BibleStudy");
    const cards = verseNotes([mk("a", built), mk("b", "plain"), mk("c", "📖 Romans 8:28\nAll things work together")]);
    expect(cards.map((c) => c.key)).toEqual(["a", "c"]);
    expect(cards[0]?.back).toBe("uniquezebraword verse");
  });
});

describe("leitner grading", () => {
  const today = "2026-12-29";

  it("advances boxes with growing gaps", () => {
    expect(gradeFlashcard(undefined, true, today)).toEqual({ box: 2, due: "2027-01-01", reps: 1, last: today });
    expect(gradeFlashcard({ box: 2, due: today, reps: 3, last: today }, true, today)).toEqual({
      box: 3,
      due: addDaysISO(today, 7),
      reps: 4,
      last: today,
    });
    expect(gradeFlashcard({ box: 3, due: today, reps: 9, last: today }, true, today).due).toBe(addDaysISO(today, 14));
  });

  it("resets to box 1 due tomorrow on Still learning", () => {
    expect(gradeFlashcard({ box: 3, due: today, reps: 9, last: today }, false, today)).toEqual({
      box: 1,
      due: "2026-12-30",
      reps: 10,
      last: today,
    });
  });

  it("orders the due queue soonest-first and excludes future cards", () => {
    const entries = verseNotes([
      mk("new", "📖 John 3:16\ntext"),
      mk("over", "📖 Isaiah 41:10\ntext"),
      mk("future", "📖 Romans 8:28\ntext"),
    ]);
    const progress = parseFlashcardProgress(
      JSON.stringify({
        over: { box: 2, due: "2026-12-27", reps: 2, last: "2026-12-24" },
        future: { box: 3, due: "2027-01-10", reps: 5, last: "2026-12-27" },
      }),
    );
    const due = dueFlashcards(entries, progress, today);
    expect(due.map((d) => d.entry.key)).toEqual(["over", "new"]);
    expect(due[0]?.progress?.box).toBe(2);
    expect(masteredCount(entries, progress)).toBe(1);
  });

  it("tolerates malformed stored progress", () => {
    expect(parseFlashcardProgress(null)).toEqual({});
    expect(parseFlashcardProgress("not json")).toEqual({});
    expect(parseFlashcardProgress(JSON.stringify({ a: { box: 99, due: "2027-01-01" }, b: { box: "x" }, c: 3 }))).toEqual({
      a: { box: 3, due: "2027-01-01", reps: 0, last: "" },
    });
  });
});
