import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import {
    BOARD_TEMPLATES,
    buildCalendarGrid,
    buildDayAgenda,
    buildMindMap,
    buildWeekGrid,
    buildYearGrid,
    computeBoardStats,
    createUndoTracker,
    diffTextEdits,
    extractHashtags,
    filterNotes,
    groupNotesByDate,
    kanbanColumns,
    noteHasAudio,
    noteHasDrawing,
    noteHasImage,
    noteMatchesQuery,
    noteTitle,
    parseBackupJson,
    parseDueDate,
    parseTask,
    shiftDate,
    shiftMonth,
    shiftYear,
    textEditUndoEntry,
    toggleTaskText,
    upcomingTasks,
} from "../../public/storyboard-chrome.js";

const notes = [
    { client_key: "a", text: "Prepare SEO strategy\nKickoff notes", color: "#fff3a6", date: "2026-12-29", image_media_id: "m1", locked: false },
    { client_key: "b", text: "Router number\n0726139470", color: "#ffd6e7", date: "2026-12-27", image_url: "https://x/img.png", locked: true },
    { client_key: "c", text: "Home ideas", color: "#c8f7dc", date: "2026-12-20", drawing_data: "data:image/png;base64,AA", locked: false },
    { client_key: "d", text: "", color: "#cfe4ff", date: "2026-12-01", locked: false },
];

describe("board chrome helpers", () => {
    it("detects images from media id, signed url, or data url", () => {
        expect(noteHasImage(notes[0])).toBe(true);
        expect(noteHasImage(notes[1])).toBe(true);
        expect(noteHasImage(notes[2])).toBe(false);
        expect(noteHasImage(null)).toBe(false);
        expect(noteHasDrawing(notes[2])).toBe(true);
        const driveImg = { client_key: "x1", text: "shot.png\ndrive-file:5:image:image/png" };
        const driveVoice = { client_key: "x2", text: "memo.webm\ndrive-file:6:audio:audio/webm" };
        expect(noteHasImage(driveImg)).toBe(true);
        expect(noteHasDrawing(driveImg)).toBe(false);
        expect(noteHasAudio(driveVoice)).toBe(true);
        expect(noteHasAudio(driveImg)).toBe(false);
    });

    it("matches search queries case-insensitively, blank matches all", () => {
        expect(noteMatchesQuery(notes[0], "seo")).toBe(true);
        expect(noteMatchesQuery(notes[0], "  STRATEGY ")).toBe(true);
        expect(noteMatchesQuery(notes[0], "missing")).toBe(false);
        expect(noteMatchesQuery(notes[3], "")).toBe(true);
        expect(noteMatchesQuery(notes[3], "anything")).toBe(false);
    });

    it("filters by images and by query together", () => {
        expect(filterNotes(notes, {}).map((n) => n.client_key)).toEqual(["a", "b", "c", "d"]);
        expect(filterNotes(notes, { filter: "images" }).map((n) => n.client_key)).toEqual(["a", "b"]);
        expect(filterNotes(notes, { query: "router" }).map((n) => n.client_key)).toEqual(["b"]);
        expect(filterNotes(notes, { query: "strategy", filter: "images" }).map((n) => n.client_key)).toEqual(["a"]);
        expect(filterNotes(notes, { query: "home", filter: "images" })).toEqual([]);
        expect(filterNotes(null, {})).toEqual([]);
    });

    it("computes quick stats from real fields", () => {
        expect(computeBoardStats(notes)).toEqual({ notes: 4, images: 2, drawings: 1, audio: 0, locked: 1 });
        expect(computeBoardStats([])).toEqual({ notes: 0, images: 0, drawings: 0, audio: 0, locked: 0 });
        expect(computeBoardStats(undefined).notes).toBe(0);
    });

    it("derives a title from the first non-empty line", () => {
        expect(noteTitle(notes[0])).toBe("Prepare SEO strategy");
        expect(noteTitle({ text: "\n\n  Second line starts here" })).toBe("Second line starts here");
        expect(noteTitle(notes[3])).toBe("Untitled sticky");
        expect(noteTitle(null)).toBe("Untitled sticky");
    });
});


describe("tasks, hashtags, dates", () => {
    const notes = [
        { client_key: "t1", text: "☐ Call supplier 📅 2026-12-30 #work #urgent", date: "2026-12-29" },
        { client_key: "t2", text: "☑ File taxes 📅 2026-12-01 #admin", date: "2026-12-20" },
        { client_key: "t3", text: "[ ] Book flight due: 2027-01-05 #travel", date: "2026-12-29" },
        { client_key: "n1", text: "Plain note #work", date: "2026-12-28" },
        { client_key: "n2", text: "Undated thought", date: null },
    ];

    it("parses checkbox tasks and toggles them", () => {
        expect(parseTask(notes[0]).done).toBe(false);
        expect(parseTask(notes[0]).label).toContain("Call supplier");
        expect(parseTask(notes[1]).done).toBe(true);
        expect(parseTask(notes[2]).done).toBe(false);
        expect(parseTask(notes[3])).toBeNull();
        expect(toggleTaskText("☐ hello")).toBe("☑ hello");
        expect(toggleTaskText("☑ hello")).toBe("☐ hello");
        expect(toggleTaskText("[x] hello")).toBe("[ ] hello");
        expect(toggleTaskText("plain")).toBe("☐ plain");
    });

    it("parses due dates and lists upcoming open tasks", () => {
        expect(parseDueDate(notes[0])).toBe("2026-12-30");
        expect(parseDueDate(notes[2])).toBe("2027-01-05");
        expect(parseDueDate(notes[3])).toBeNull();
        const up = upcomingTasks(notes, "2026-12-29", 14);
        expect(up.map((u) => u.note.client_key)).toEqual(["t1", "t3"]);
    });

    it("extracts hashtag counts, groups by date, and builds kanban columns", () => {
        expect(extractHashtags(notes)).toEqual([
            { tag: "#work", count: 2 },
            { tag: "#admin", count: 1 },
            { tag: "#travel", count: 1 },
            { tag: "#urgent", count: 1 },
        ]);
        const grouped = groupNotesByDate(notes);
        expect(grouped[0].date).toBe("2026-12-29");
        expect(grouped.at(-1).date).toBe("undated");
        const cols = kanbanColumns(notes);
        expect(cols.map((c) => c.notes.map((n) => n.client_key))).toEqual([["t1", "t3"], ["t2"], ["n1", "n2"]]);
    });

    it("builds a hashtag mind map around the top tag", () => {
        const mm = buildMindMap(notes);
        expect(mm.center).toEqual({ tag: "#work", count: 2 });
        expect(mm.branches.map((b) => b.note.client_key)).toEqual(["t1", "n1"]);
        expect(mm.branches[0].tags).toEqual(["#urgent"]);
        expect(buildMindMap([{ text: "no tags" }]).center).toBeNull();
    });

    it("builds a calendar grid for the anchor month", () => {
        const cal = buildCalendarGrid(notes, "2026-12-15");
        expect(cal.label).toBe("December 2026");
        const flat = cal.weeks.flat();
        expect(flat).toHaveLength(42);
        expect(flat.find((c) => c.date === "2026-12-29").notes.map((n) => n.client_key)).toEqual(["t1", "t3"]);
        expect(shiftMonth("2026-12-15", 1)).toBe("2027-01-01");
        expect(shiftMonth("2026-12-15", -1)).toBe("2026-11-01");
    });

    it("builds a year grid with 12 mini months", () => {
        const year = buildYearGrid(notes, "2026-12-29");
        expect(year.label).toBe("2026");
        expect(year.months).toHaveLength(12);
        expect(year.months[0].monthKey).toBe("2026-01");
        expect(year.months[11].label).toBe("Dec");
        expect(year.months[11].count).toBe(4);
        year.months.forEach((m) => {
            expect(m.weeks).toHaveLength(6);
            m.weeks.forEach((w) => expect(w).toHaveLength(7));
        });
    });

    it("builds a week grid starting on Sunday across month boundaries", () => {
        const week = buildWeekGrid(notes, "2026-12-30");
        expect(week.days).toHaveLength(7);
        expect(week.days[0].date).toBe("2026-12-27");
        expect(week.days[6].date).toBe("2027-01-02");
        expect(week.days[0].weekday).toBe("Sun");
        expect(week.days[2].notes.map((n) => n.client_key)).toEqual(["t1", "t3"]);
        expect(week.label).toContain("Dec 27");
        expect(week.label).toContain("Jan 2");
        expect(buildWeekGrid(notes, "2027-01-01").label).toBe("Dec 27, 2026 – Jan 2, 2027");
    });

    it("builds a day agenda with every note of that day", () => {
        const day = buildDayAgenda(notes, "2026-12-29");
        expect(day.date).toBe("2026-12-29");
        expect(day.label).toBe("Tuesday, December 29, 2026");
        expect(day.notes.map((n) => n.client_key)).toEqual(["t1", "t3"]);
        expect(buildDayAgenda(notes, "2026-05-05").notes).toEqual([]);
    });

    it("shifts anchors by day and year", () => {
        expect(shiftDate("2026-12-30", 7)).toBe("2027-01-06");
        expect(shiftDate("2027-01-03", -7)).toBe("2026-12-27");
        expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
        expect(shiftYear("2026-05-10", 1)).toBe("2027-05-10");
        expect(shiftYear("2026-05-10", -1)).toBe("2025-05-10");
        expect(shiftYear("2024-02-29", 1)).toBe("2025-02-28");
    });
});

describe("text-edit undo helpers", () => {
    it("creates an edit entry only when text actually changes", () => {
        expect(textEditUndoEntry("a", "old", "new")).toEqual({ kind: "edit", client_key: "a", beforeText: "old", afterText: "new" });
        expect(textEditUndoEntry("a", "same", "same")).toBeNull();
        expect(textEditUndoEntry("", "old", "new")).toBeNull();
    });

    it("diffs snapshot text without inventing entries for new or deleted notes", () => {
        const edits = diffTextEdits(
            [{ client_key: "a", text: "old" }, { client_key: "b", text: "deleted" }],
            [{ client_key: "a", text: "new" }, { client_key: "c", text: "brand new" }],
        );
        expect(edits).toEqual([{ kind: "edit", client_key: "a", beforeText: "old", afterText: "new" }]);
        expect(diffTextEdits(null, null)).toEqual([]);
    });
});

describe("undo tracker", () => {
    it("tracks text edits and deletes from snapshots, newest first", () => {
        const tracker = createUndoTracker();
        const original = { client_key: "a", text: "old" };
        tracker.track([original]);
        original.text = "new";
        tracker.track([original]);
        expect(tracker.peek()).toEqual({ kind: "edit", client_key: "a", beforeText: "old", afterText: "new" });
        tracker.track([]);
        expect(tracker.peek()).toEqual({ kind: "delete", note: { client_key: "a", text: "new" } });
        expect(tracker.pop()).toEqual({ kind: "delete", note: { client_key: "a", text: "new" } });
        expect(tracker.pop()).toEqual({ kind: "edit", client_key: "a", beforeText: "old", afterText: "new" });
        expect(tracker.pop()).toBeNull();
    });

    it("suppresses the diff produced by applying an edit undo", () => {
        const tracker = createUndoTracker();
        const note = { client_key: "a", text: "old" };
        tracker.track([note]);
        note.text = "new";
        tracker.track([note]);
        tracker.suppress("a", "old");
        note.text = "old";
        tracker.track([note]);
        expect(tracker.peek()).toEqual({ kind: "edit", client_key: "a", beforeText: "old", afterText: "new" });
    });
});

describe("backup import + templates", () => {
    it("parses a Scylla JSON export and sanitizes fields", () => {
        const parsed = parseBackupJson(JSON.stringify({
            exported_at: "2026-12-29T00:00:00Z",
            notes: [
                { client_key: "a", text: "hi", color: "#fff3a6", x: 10, y: 20, w: 232, z: 3, locked: true, evil: "<script>" },
                { client_key: "b" },
            ],
        }));
        expect(parsed).toHaveLength(2);
        expect(parsed[0].text).toBe("hi");
        expect(parsed[0].locked).toBe(true);
        expect(parsed[0].evil).toBeUndefined();
        expect(parsed[1].text).toBe("");
        expect(parsed[1].color).toBe("#fff3a6");
    });

    it("preserves title, tags and version from newer exports", () => {
        const parsed = parseBackupJson(JSON.stringify({
            notes: [{ client_key: "a", text: "hi", title: "Budget", tags: ["Finance", "", 3, "Work"], version: 4 }],
        }));
        expect(parsed[0].title).toBe("Budget");
        expect(parsed[0].tags).toEqual(["Finance", "Work"]);
        expect(parsed[0].version).toBe(4);
        const legacy = parseBackupJson('[{"client_key":"x"}]');
        expect(legacy[0].title).toBe("");
        expect(legacy[0].tags).toEqual([]);
        expect(legacy[0].version).toBe(0);
    });

    it("accepts a bare array and rejects garbage", () => {
        expect(parseBackupJson('[{"client_key":"x"}]')).toHaveLength(1);
        expect(() => parseBackupJson("not json")).toThrow(/not valid JSON/);
        expect(() => parseBackupJson('{"nope":1}')).toThrow(/No notes list/);
        expect(() => parseBackupJson('[{"text":"no key"}]')).toThrow(/no client_key/);
    });

    it("ships usable starter templates", () => {
        expect(BOARD_TEMPLATES.length).toBeGreaterThanOrEqual(3);
        expect(BOARD_TEMPLATES.map((t) => t.id)).toContain("todo");
        for (const t of BOARD_TEMPLATES) {
            expect(t.text.length).toBeGreaterThan(0);
            expect(t.color.startsWith("#")).toBe(true);
        }
    });
});

describe("Scylla pages bar + branding contract", () => {
    it("board markup exposes the pages controls and Scylla header", () => {
        const markup = fs.readFileSync(path.join(process.cwd(), "src/lib/storyboard-markup.html"), "utf8");
        expect(markup).toContain('id="pageSelect"');
        expect(markup).toContain('id="newPageBtn"');
        expect(markup).toContain('id="renamePageBtn"');
        expect(markup).toContain('id="deletePageBtn"');
        expect(markup).toContain("Scylla");
        expect(markup).not.toMatch(/Story-Board|Story Board/);
    });

    it("dashboard shell dock uses the Google-app launchers", () => {
        const shell = fs.readFileSync(path.join(process.cwd(), "src/components/layout/app-shell.tsx"), "utf8");
        expect(shell).toContain("/dashboard?view=files");
        expect(shell).toContain("/dashboard?view=contacts");
        expect(shell).toContain("/board?view=calendar");
        expect(shell).toContain("Google Drive");
        expect(shell).toContain("Google Messages");
        expect(shell).toContain("YouTube");
        expect(shell).toContain("Google Calendar");
        expect(shell).not.toContain("onRandomSticky");
    });

    it("PWA manifest is branded Scylla and starts at the dashboard", () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "public/manifest.webmanifest"), "utf8"));
        expect(manifest.name).toBe("Scylla");
        expect(manifest.short_name).toBe("Scylla");
        expect(manifest.start_url).toBe("/dashboard");
    });

    it("pages store is re-exported from board chrome", async () => {
        const chrome = await import("../../public/storyboard-chrome.js");
        expect(typeof chrome.createPagesStore).toBe("function");
        expect(chrome.MAIN_PAGE_ID).toBe("main");
    });
});
