import { describe, expect, it } from "vitest";

import {
  hasMediaText,
  parseTask,
  toggleTaskText,
  nextRecurrenceDate,
  parseMediaText,
  parseRecurrence,
  recurrenceLabel,
  recurrenceSpawnForCompletion,
  recurrenceSpawnText,
  stripMediaTextBlock,
  withMediaText,
} from "../../public/storyboard-text-tools.js";

describe("board recurring-task helpers (mirror of lib/dashboard)", () => {
  it("parses interval and weekday recurrences", () => {
    expect(parseRecurrence("☐ Bible study 📅 2026-12-29 every week")).toEqual({ kind: "interval", amount: 1, unit: "week" });
    expect(parseRecurrence("☐ every Mon/Wed/Fri")).toEqual({ kind: "weekdays", days: [1, 3, 5] });
    expect(parseRecurrence("☐ one-off")).toBeNull();
  });

  it("labels and advances like the dashboard", () => {
    expect(recurrenceLabel({ kind: "weekdays", days: [1, 3, 5] })).toBe("Mon/Wed/Fri");
    expect(nextRecurrenceDate("2026-12-29", { kind: "interval", amount: 1, unit: "week" }, "2026-12-29")).toBe("2027-01-05");
    expect(nextRecurrenceDate("2026-12-01", { kind: "interval", amount: 1, unit: "week" }, "2026-12-29")).toBe("2027-01-05");
  });

  it("rewrites spawn text", () => {
    expect(recurrenceSpawnText("☑ Bible study 📅 2026-12-29 every week", "2027-01-05"))
      .toBe("☐ Bible study 📅 2027-01-05 every week");
    expect(recurrenceSpawnText("☐ Gym 📅 2026-12-29 weekly", "2027-01-05"))
      .toBe("☐ Gym 📅 2027-01-05 weekly");
  });
});

describe("board searchable media text (mirror)", () => {
  it("parses, strips and rewrites transcript blocks like the dashboard", () => {
    const text = "Morning call\n\ntranscript:\nsecretword zebras";
    expect(parseMediaText({ text })).toEqual({ kind: "transcript", text: "secretword zebras" });
    expect(stripMediaTextBlock(text)).toBe("Morning call");
    expect(withMediaText(text, "image-text", "Invoice 1042")).toBe("Morning call\n\ntext in image:\nInvoice 1042");
    expect(withMediaText(text, "transcript", "")).toBe("Morning call");
    expect(hasMediaText({ text })).toBe(true);
    expect(hasMediaText({ text: "plain" })).toBe(false);
  });
});

describe("board recurrence spawn on completion", () => {
  it("spawns the next occurrence when an open recurring task is checked", () => {
    const spawn = recurrenceSpawnForCompletion(
      "\u2610 Bible study 📅 2026-12-29 every week",
      "\u2611 Bible study 📅 2026-12-29 every week",
      "2026-12-29",
    );
    expect(spawn?.nextDue).toBe("2027-01-05");
    expect(spawn?.text).toBe("\u2610 Bible study 📅 2027-01-05 every week");
    expect(spawn?.recurrence).toEqual({ kind: "interval", amount: 1, unit: "week" });
  });

  it("skips missed weekday occurrences when completing late", () => {
    const spawn = recurrenceSpawnForCompletion(
      "\u2610 Buy milk 📅 2026-12-25 every Mon/Wed/Fri",
      "\u2611 Buy milk 📅 2026-12-25 every Mon/Wed/Fri",
      "2026-12-28",
    );
    expect(spawn?.nextDue).toBe("2026-12-30");
  });

  it("does not spawn on reopen, no-op edits, or one-off tasks", () => {
    expect(recurrenceSpawnForCompletion("\u2611 Gym weekly", "\u2610 Gym weekly", "2026-12-29")).toBeNull();
    expect(recurrenceSpawnForCompletion("\u2610 Gym weekly", "\u2610 Gym weekly!", "2026-12-29")).toBeNull();
    expect(recurrenceSpawnForCompletion("\u2611 Gym weekly", "\u2611 Gym weekly!", "2026-12-29")).toBeNull();
    expect(recurrenceSpawnForCompletion("\u2610 One-off", "\u2611 One-off", "2026-12-29")).toBeNull();
    expect(recurrenceSpawnForCompletion("plain note", "\u2611 Gym weekly", "2026-12-29")).toBeNull();
  });

  it("ignores recurrence words spoken only in a transcript", () => {
    expect(recurrenceSpawnForCompletion(
      "\u2610 Voice task\n\ntranscript:\nevery week I said",
      "\u2611 Voice task\n\ntranscript:\nevery week I said",
      "2026-12-29",
    )).toBeNull();
  });
});

describe("board task toggle (Kanban/List buttons)", () => {
  it("round-trips open/done like the dashboard toggle", () => {
    expect(parseTask({ text: "\u2610 Gym" })?.done).toBe(false);
    expect(toggleTaskText("\u2610 Gym")).toBe("\u2611 Gym");
    expect(parseTask({ text: toggleTaskText("\u2610 Gym") })?.done).toBe(true);
    expect(toggleTaskText("\u2611 Gym")).toBe("\u2610 Gym");
    expect(parseTask({ text: "plain note" })).toBeNull();
  });
});
