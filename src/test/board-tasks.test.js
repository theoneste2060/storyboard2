import { describe, expect, it } from "vitest";

import {
  archiveNoteText,
  hasMediaText,
  isArchivedNote,
  toggleArchivedText,
  unarchiveNoteText,
  journalEntryText,
  parseJournalNote,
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
import { createKanbanDrag } from "../../public/storyboard-kanban-dnd.js";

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

function fakeEl() {
  const classes = new Set();
  const el = {
    listeners: {},
    draggable: false,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    addEventListener(type, fn) { (el.listeners[type] ||= []).push(fn); },
    contains(other) { return other === el; },
    fire(type, ev = {}) {
      const event = { preventDefault() {}, relatedTarget: null, ...ev };
      (el.listeners[type] || []).forEach((fn) => fn(event));
      return event;
    },
  };
  return el;
}

describe("kanban drag & drop", () => {
  const notes = [
    { client_key: "a", text: "\u2610 Open task" },
    { client_key: "b", text: "\u2611 Done task" },
    { client_key: "c", text: "plain note" },
    { client_key: "d", text: "\u2610 Locked task", locked: true },
  ];
  function setup() {
    const toggled = [];
    const drag = createKanbanDrag({
      getNotes: () => notes,
      parseTask: (n) => parseTask(n),
      onToggleTask: (k) => toggled.push(k),
    });
    return { drag, toggled };
  }

  it("makes only unlocked task cards draggable", () => {
    const { drag } = setup();
    const [a, b, c, d] = [fakeEl(), fakeEl(), fakeEl(), fakeEl()];
    drag.makeDraggable(a, notes[0]);
    drag.makeDraggable(b, notes[1]);
    drag.makeDraggable(c, notes[2]);
    drag.makeDraggable(d, notes[3]);
    expect(a.draggable).toBe(true);
    expect(b.draggable).toBe(true);
    expect(c.draggable).toBe(false);
    expect(d.draggable).toBe(false);
  });

  it("toggling happens only when the target column state differs", () => {
    const { drag, toggled } = setup();
    const cardA = fakeEl();
    const doneCol = fakeEl();
    const todoCol = fakeEl();
    drag.makeDraggable(cardA, notes[0]);
    drag.attachDropTarget(doneCol, { id: "done", label: "\u2611 Done" });
    drag.attachDropTarget(todoCol, { id: "todo", label: "\u2610 To do" });
    cardA.fire("dragstart", { dataTransfer: { setData() {} } });
    doneCol.fire("dragover");
    expect(doneCol.classList.contains("drop-target")).toBe(true);
    doneCol.fire("drop");
    expect(toggled).toEqual(["a"]);
    expect(doneCol.classList.contains("drop-target")).toBe(false);
    cardA.fire("dragstart", { dataTransfer: { setData() {} } });
    todoCol.fire("drop");
    expect(toggled).toEqual(["a"]);
  });

  it("notes column accepts no drops", () => {
    const { drag, toggled } = setup();
    const cardA = fakeEl();
    const notesCol = fakeEl();
    drag.makeDraggable(cardA, notes[0]);
    drag.attachDropTarget(notesCol, { id: "notes", label: "Notes" });
    cardA.fire("dragstart", { dataTransfer: { setData() {} } });
    notesCol.fire("dragover");
    notesCol.fire("drop");
    expect(notesCol.classList.contains("drop-target")).toBe(false);
    expect(toggled).toEqual([]);
  });
});

describe("board journal helpers (mirror)", () => {
  it("parses canonical and template entries like the dashboard", () => {
    expect(parseJournalNote({ client_key: "j", date: "2026-12-29", text: journalEntryText("zebras", "2026-12-29") })?.body).toBe("zebras");
    expect(parseJournalNote({ client_key: "t", date: "2026-12-28", text: "Journal \u2014 \njournal:\nToday I noticed:" })?.dateISO).toBe("2026-12-28");
    expect(parseJournalNote({ client_key: "x", date: "2026-01-01", text: "Trip notes" })).toBeNull();
  });
});

describe("board archived helpers (mirror)", () => {
  it("detects and toggles the archived marker like the dashboard", () => {
    expect(isArchivedNote({ text: "Trip notes\n\narchived:" })).toBe(true);
    expect(isArchivedNote({ text: "Trip notes" })).toBe(false);
    expect(archiveNoteText("Trip notes")).toBe("Trip notes\n\narchived:");
    expect(unarchiveNoteText("Trip notes\n\narchived:")).toBe("Trip notes");
    expect(toggleArchivedText("Trip notes")).toBe("Trip notes\n\narchived:");
    expect(toggleArchivedText("Trip notes\n\narchived:")).toBe("Trip notes");
  });
});
