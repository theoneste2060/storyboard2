// Text-convention tools for the board: ☐/☑ tasks with 📅 due dates, #hashtags,
// date grouping, calendar grids, kanban columns, hashtag mind maps, backup
// parse/validation, and starter templates. Split out of storyboard-chrome.js
// to respect the 600-line lint limit; chrome re-exports these names.
/* ---------- text-convention tasks, hashtags, dates (no schema needed) ---------- */

export function noteHashtags(note) {
    const text = (note && note.text) || "";
    const found = text.match(/#[\p{L}\p{N}_][\p{L}\p{N}_-]*/gu) || [];
    return [...new Set(found.map(function (t) { return t.toLowerCase(); }))];
}
export function extractHashtags(notes) {
    const counts = new Map();
    (notes || []).forEach(function (n) {
        noteHashtags(n).forEach(function (tag) { counts.set(tag, (counts.get(tag) || 0) + 1); });
    });
    return [...counts.entries()]
        .map(function ([tag, count]) { return { tag: tag, count: count }; })
        .toSorted(function (a, b) { return b.count - a.count || a.tag.localeCompare(b.tag); });
}
export function parseTask(note) {
    const text = ((note && note.text) || "").trim();
    const m = /^\[( |x|X)\]\s*/.exec(text) || /^([☐☑☒])\s*/u.exec(text);
    if (!m)
        return null;
    const done = m[1] !== " " && m[1] !== "☐";
    return { done: done, label: text.slice(m[0].length) };
}
export function toggleTaskText(text) {
    const raw = text || "";
    const trimmed = raw.trim();
    const bracket = /^\[( |x|X)\]/.exec(trimmed);
    if (bracket) {
        const done = bracket[1] !== " ";
        return raw.replace(bracket[0], done ? "[ ]" : "[x]");
    }
    if (trimmed.startsWith("☐"))
        return raw.replace("☐", "☑");
    if (trimmed.startsWith("☑") || trimmed.startsWith("☒"))
        return raw.replace(/[☑☒]/u, "☐");
    return "☐ " + raw;
}
export function parseDueDate(note) {
    const text = (note && note.text) || "";
    const m = /📅\s*(\d{4}-\d{2}-\d{2})/.exec(text) || /due[:\s]*(\d{4}-\d{2}-\d{2})/i.exec(text);
    return m ? m[1] : null;
}
export function upcomingTasks(notes, today, days = 14) {
    const end = new Date(today + "T00:00:00Z");
    end.setUTCDate(end.getUTCDate() + days);
    const endStr = end.toISOString().slice(0, 10);
    return (notes || [])
        .map(function (n) { return { note: n, due: parseDueDate(n), task: parseTask(n) }; })
        .filter(function (t) { return t.task && !t.task.done && t.due && t.due <= endStr; })
        .toSorted(function (a, b) { return a.due.localeCompare(b.due); });
}
export function groupNotesByDate(notes) {
    const byDate = new Map();
    (notes || []).forEach(function (n) {
        const key = n.date || "undated";
        if (!byDate.has(key))
            byDate.set(key, []);
        byDate.get(key).push(n);
    });
    return [...byDate.entries()]
        .map(function ([date, list]) { return { date: date, notes: list }; })
        .toSorted(function (a, b) {
            if (a.date === "undated")
                return 1;
            if (b.date === "undated")
                return -1;
            return b.date.localeCompare(a.date);
        });
}
export function kanbanColumns(notes) {
    const cols = [
        { id: "todo", label: "☐ To do", notes: [] },
        { id: "done", label: "☑ Done", notes: [] },
        { id: "notes", label: "Notes", notes: [] },
    ];
    (notes || []).forEach(function (n) {
        const task = parseTask(n);
        if (task && task.done)
            cols[1].notes.push(n);
        else if (task)
            cols[0].notes.push(n);
        else
            cols[2].notes.push(n);
    });
    return cols;
}
export function buildMindMap(notes) {
    const tags = extractHashtags(notes);
    if (!tags.length)
        return { center: null, branches: [] };
    const center = tags[0];
    const branches = (notes || [])
        .filter(function (n) { return noteHashtags(n).includes(center.tag); })
        .slice(0, 12)
        .map(function (n) {
            return { note: n, tags: noteHashtags(n).filter(function (t) { return t !== center.tag; }) };
        });
    return { center: center, branches: branches };
}
export function shiftMonth(anchor, delta) {
    const d = new Date(anchor + "T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + delta, 1);
    return d.toISOString().slice(0, 10);
}
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function buildCalendarGrid(notes, anchor) {
    const monthKey = (anchor || "").slice(0, 7);
    const byDate = new Map();
    (notes || []).forEach(function (n) {
        if (n.date && n.date.startsWith(monthKey)) {
            if (!byDate.has(n.date))
                byDate.set(n.date, []);
            byDate.get(n.date).push(n);
        }
    });
    const first = new Date(monthKey + "-01T00:00:00Z");
    const year = first.getUTCFullYear(), month = first.getUTCMonth();
    const lead = first.getUTCDay();
    const cells = [];
    for (let i = 0; i < 42; i++) {
        const d = new Date(Date.UTC(year, month, i - lead + 1));
        const iso = d.toISOString().slice(0, 10);
        cells.push({ date: iso, inMonth: d.getUTCMonth() === month, notes: byDate.get(iso) || [] });
    }
    return { label: MONTH_NAMES[month] + " " + year, weeks: [cells.slice(0, 7), cells.slice(7, 14), cells.slice(14, 21), cells.slice(21, 28), cells.slice(28, 35), cells.slice(35, 42)] };
}
/* ---------- undo tracking helpers ---------- */
export function textEditUndoEntry(clientKey, beforeText, afterText) {
    const before = beforeText || "";
    const after = afterText || "";
    if (!clientKey || before === after)
        return null;
    return { kind: "edit", client_key: clientKey, beforeText: before, afterText: after };
}
export function diffTextEdits(previousNotes, nextNotes) {
    const previous = new Map((previousNotes || []).filter(function (n) { return n && n.client_key; }).map(function (n) { return [n.client_key, n]; }));
    const entries = [];
    (nextNotes || []).forEach(function (n) {
        const prev = n && previous.get(n.client_key);
        if (!prev)
            return;
        const entry = textEditUndoEntry(n.client_key, prev.text || "", n.text || "");
        if (entry)
            entries.push(entry);
    });
    return entries;
}
export function createUndoTracker(limit = 25) {
    let previousByKey = null;
    let suppressed = null;
    const stack = [];
    function push(entry) {
        if (!entry)
            return;
        stack.push(entry);
        if (stack.length > limit)
            stack.shift();
    }
    return {
        peek: function () { return stack[stack.length - 1] || null; },
        pop: function () { return stack.pop() || null; },
        suppress: function (clientKey, text) { suppressed = { client_key: clientKey, text: text || "" }; },
        clearSuppressed: function () { suppressed = null; },
        track: function (currentNotes) {
            const current = currentNotes || [];
            const now = new Map(current.filter(function (n) { return n && n.client_key; }).map(function (n) { return [n.client_key, { ...n }]; }));
            if (previousByKey) {
                const suppress = suppressed;
                suppressed = null;
                diffTextEdits([...previousByKey.values()], current).forEach(function (entry) {
                    if (!suppress || entry.client_key !== suppress.client_key || entry.afterText !== suppress.text)
                        push(entry);
                });
                previousByKey.forEach(function (prevNote, key) {
                    if (!now.has(key))
                        push({ kind: "delete", note: { ...prevNote } });
                });
            }
            previousByKey = now;
        },
    };
}
/* ---------- board pages (separation of stickies; local assignments until
   the boards schema lands, then these map 1:1 onto board_id) ---------- */
export const PAGES_STORAGE_KEY = "sticky_storyboard_pages_v1";
export const MAIN_PAGE_ID = "main";
export function sanitizePageName(name) {
    return typeof name === "string" ? name.trim().slice(0, 40) : "";
}
export function sanitizePagesState(value) {
    const pages = [{ id: MAIN_PAGE_ID, name: "Main" }];
    const assignments = {};
    if (!value || typeof value !== "object")
        return { pages: pages, assignments: assignments };
    const seen = new Set([MAIN_PAGE_ID]);
    (Array.isArray(value.pages) ? value.pages : []).forEach(function (pg) {
        if (!pg || typeof pg.id !== "string" || !pg.id || seen.has(pg.id))
            return;
        const name = sanitizePageName(pg.name);
        if (!name)
            return;
        seen.add(pg.id);
        pages.push({ id: pg.id, name: name });
    });
    if (value.assignments && typeof value.assignments === "object") {
        Object.keys(value.assignments).forEach(function (key) {
            const pageId = value.assignments[key];
            if (key && seen.has(pageId) && pageId !== MAIN_PAGE_ID)
                assignments[key] = pageId;
        });
    }
    return { pages: pages, assignments: assignments };
}
export function createPagesStore(storage, storageKey = PAGES_STORAGE_KEY) {
    let state = sanitizePagesState(null);
    let activeId = "";
    try {
        const raw = storage && storage.getItem(storageKey);
        if (raw)
            state = sanitizePagesState(JSON.parse(raw));
    } catch { /* storage unavailable — pages still work in-memory */ }
    function save() {
        try { if (storage) storage.setItem(storageKey, JSON.stringify(state)); } catch { /* ignore */ }
    }
    function hasPage(id) { return state.pages.some(function (pg) { return pg.id === id; }); }
    return {
        getState: function () { return state; },
        getActiveId: function () { return activeId; },
        setActiveId: function (id) { activeId = id && hasPage(id) ? id : ""; return activeId; },
        hasPage: hasPage,
        notePageId: function (clientKey) { return state.assignments[clientKey] || MAIN_PAGE_ID; },
        pagesWithCounts: function (notes) {
            return state.pages.map(function (pg) {
                return { id: pg.id, name: pg.name, count: (notes || []).filter(function (n) { return (state.assignments[n.client_key] || MAIN_PAGE_ID) === pg.id; }).length };
            });
        },
        assign: function (clientKey, pageId) {
            if (!clientKey || !hasPage(pageId))
                return;
            if (pageId === MAIN_PAGE_ID)
                delete state.assignments[clientKey];
            else
                state.assignments[clientKey] = pageId;
            save();
        },
        assignNew: function (clientKey) {
            if (clientKey && activeId)
                this.assign(clientKey, activeId);
        },
        create: function (name) {
            const clean = sanitizePageName(name);
            if (!clean)
                return null;
            const pg = { id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: clean };
            state.pages.push(pg);
            save();
            return pg;
        },
        rename: function (id, name) {
            if (id === MAIN_PAGE_ID)
                return false;
            const clean = sanitizePageName(name);
            const pg = state.pages.find(function (x) { return x.id === id; });
            if (!pg || !clean)
                return false;
            pg.name = clean;
            save();
            return true;
        },
        remove: function (id) {
            if (id === MAIN_PAGE_ID || !hasPage(id))
                return false;
            state.pages = state.pages.filter(function (pg) { return pg.id !== id; });
            Object.keys(state.assignments).forEach(function (key) {
                if (state.assignments[key] === id)
                    delete state.assignments[key];
            });
            if (activeId === id)
                activeId = MAIN_PAGE_ID;
            save();
            return true;
        },
    };
}
function backupNum(v, fallback) { return typeof v === "number" && Number.isFinite(v) ? v : fallback; }
function backupStr(v) { return typeof v === "string" ? v : null; }
export function parseBackupJson(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error("That file is not valid JSON.");
    }
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.notes) ? data.notes : null);
    if (!list)
        throw new Error("No notes list found in that backup file.");
    const num = backupNum;
    const str = backupStr;
    return list.map(function (n, i) {
        if (!n || typeof n !== "object" || typeof n.client_key !== "string" || !n.client_key)
            throw new Error("Backup item " + (i + 1) + " has no client_key.");
        return {
            client_key: n.client_key,
            x: num(n.x, 60), y: num(n.y, 70), w: num(n.w, 232),
            align: typeof n.align === "string" ? n.align : "left",
            valign: typeof n.valign === "string" ? n.valign : "top",
            color: str(n.color) || "#fff3a6",
            text: typeof n.text === "string" ? n.text : "",
            date: str(n.date), date_show: n.date_show !== false, locked: n.locked === true,
            image_media_id: num(n.image_media_id, null), drawing_media_id: num(n.drawing_media_id, null), audio_media_id: num(n.audio_media_id, null),
            image_data: str(n.image_data), drawing_data: str(n.drawing_data), audio_data: str(n.audio_data), audio_mime: str(n.audio_mime),
            z: num(n.z, i + 1),
        };
    });
}
export const BOARD_TEMPLATES = [
    { id: "meeting", label: "📝 Meeting notes", color: "#c9e7ff", text: "Meeting — \nAttendees: \nDecisions:\nNext steps:" },
    { id: "todo", label: "☐ To-do list", color: "#fff3a6", text: "☐ \n☐ \n☐ " },
    { id: "journal", label: "📔 Journal entry", color: "#e6d7ff", text: "Journal — \nToday I noticed:\nGrateful for:" },
    { id: "idea", label: "💡 Idea", color: "#ffd6e7", text: "Idea: \nWhy it matters:\nFirst small step:" },
];
