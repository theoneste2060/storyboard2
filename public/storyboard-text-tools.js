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
    (notes || []).filter(function (n) { return !isArchivedNote(n); }).forEach(function (n) {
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
/* ---------- recurring tasks: "every week", "every Mon/Wed/Fri" (mirrors src/lib/recurrence.ts) ---------- */
const RECURRENCE_WEEKDAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const RECURRENCE_WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function parseRecurrence(text) {
    const clean = stripMediaTextBlock(text || "");
    const every = /\bevery\s+([^#\n]*)/i.exec(clean);
    if (every) {
        const rest = (every[1] || "").trim();
        const interval = /^(\d+)?\s*(days?|weeks?|months?|years?)\b/i.exec(rest);
        if (interval) {
            const amount = Math.max(1, parseInt(interval[1] || "1", 10) || 1);
            return { kind: "interval", amount: amount, unit: (interval[2] || "day").toLowerCase().replace(/s$/, "") };
        }
        const weekdayList = /^((?:sun|mon|tue|wed|thu|fri|sat)(?:day)?(?:\s*(?:,|\/|and)\s*(?:sun|mon|tue|wed|thu|fri|sat)(?:day)?)*)/i.exec(rest);
        if (weekdayList) {
            const days = [...new Set((weekdayList[1] || "").toLowerCase().match(/sun|mon|tue|wed|thu|fri|sat/g).map(function (d) { return RECURRENCE_WEEKDAYS[d]; }).filter(function (d) { return typeof d === "number"; }))].toSorted(function (a, b) { return a - b; });
            if (days.length > 0)
                return { kind: "weekdays", days: days };
        }
        return null;
    }
    const word = /\b(daily|weekly|monthly|yearly)\b/i.exec(clean);
    if (word) {
        const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[word[1].toLowerCase()];
        if (unit)
            return { kind: "interval", amount: 1, unit: unit };
    }
    return null;
}
export function recurrenceLabel(recurrence) {
    if (!recurrence)
        return "";
    if (recurrence.kind === "weekdays")
        return recurrence.days.map(function (d) { return RECURRENCE_WEEKDAY_LABELS[d] || String(d); }).join("/");
    if (recurrence.amount === 1)
        return recurrence.unit === "day" ? "daily" : "every " + recurrence.unit;
    return "every " + recurrence.amount + " " + recurrence.unit + "s";
}
function recurrenceAddMonths(date, months) {
    const day = date.getUTCDate();
    const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(day, lastDay));
    return target;
}
function advanceRecurrence(date, recurrence) {
    if (recurrence.kind === "weekdays") {
        const next = new Date(date);
        do { next.setUTCDate(next.getUTCDate() + 1); } while (!recurrence.days.includes(next.getUTCDay()));
        return next;
    }
    const next = new Date(date);
    if (recurrence.unit === "day")
        next.setUTCDate(next.getUTCDate() + recurrence.amount);
    else if (recurrence.unit === "week")
        next.setUTCDate(next.getUTCDate() + recurrence.amount * 7);
    else if (recurrence.unit === "month")
        return recurrenceAddMonths(next, recurrence.amount);
    else
        return recurrenceAddMonths(next, recurrence.amount * 12);
    return next;
}
export function nextRecurrenceDate(dueISO, recurrence, todayISO) {
    let next = advanceRecurrence(new Date(dueISO + "T00:00:00Z"), recurrence);
    let guard = 0;
    while (next.toISOString().slice(0, 10) <= todayISO && guard < 1000) {
        next = advanceRecurrence(next, recurrence);
        guard += 1;
    }
    return next.toISOString().slice(0, 10);
}
export function recurrenceSpawnText(text, nextDue) {
    const parsed = parseTask({ text: text || "" });
    const reopened = parsed && parsed.done ? toggleTaskText(text || "") : (text || "");
    if (/📅\s*\d{4}-\d{2}-\d{2}/.test(reopened))
        return reopened.replace(/(📅\s*)\d{4}-\d{2}-\d{2}/, "$1" + nextDue);
    if (/due[:\s]*\d{4}-\d{2}-\d{2}/i.test(reopened))
        return reopened.replace(/(due[:\s]*)\d{4}-\d{2}-\d{2}/i, "$1" + nextDue);
    return reopened.trimEnd() + " 📅 " + nextDue;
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
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function parseIsoDate(anchor) {
    const iso = String(anchor || "").slice(0, 10);
    const d = iso.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T00:00:00Z") : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
}
function indexNotesByDate(notes) {
    const byDate = new Map();
    (notes || []).forEach(function (n) {
        if (!n.date)
            return;
        if (!byDate.has(n.date))
            byDate.set(n.date, []);
        byDate.get(n.date).push(n);
    });
    return byDate;
}
function shiftAnchor(anchor, years, months, days) {
    const d = parseIsoDate(anchor) || new Date();
    const day = d.getUTCDate();
    if (years || months) {
        d.setUTCDate(1);
        if (years)
            d.setUTCFullYear(d.getUTCFullYear() + years);
        if (months)
            d.setUTCMonth(d.getUTCMonth() + months);
        d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    }
    d.setUTCDate(d.getUTCDate() + (days || 0));
    return d.toISOString().slice(0, 10);
}
export function shiftDate(anchor, days) {
    return shiftAnchor(anchor, 0, 0, days || 0);
}
export function shiftYear(anchor, years) {
    return shiftAnchor(anchor, years || 0, 0, 0);
}
export function buildYearGrid(notes, anchor) {
    const year = (parseIsoDate(anchor) || new Date()).getUTCFullYear();
    const byDate = indexNotesByDate(notes);
    const months = [];
    for (let m = 0; m < 12; m++) {
        const monthKey = year + "-" + String(m + 1).padStart(2, "0");
        const grid = buildCalendarGrid(notes, monthKey + "-01");
        let count = 0;
        grid.weeks.flat().forEach(function (c) { count += c.notes.length; });
        months.push({ label: MONTH_SHORT[m], monthKey: monthKey, weeks: grid.weeks, count: count });
    }
    return { label: String(year), months: months, byDate: byDate };
}
function isoDayNumber(date) {
    return Number(date.slice(8, 10));
}
function isoMonthShort(date) {
    return MONTH_SHORT[Number(date.slice(5, 7)) - 1];
}
export function buildWeekGrid(notes, anchor) {
    const base = parseIsoDate(anchor) || new Date();
    const start = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() - base.getUTCDay()));
    const byDate = indexNotesByDate(notes);
    const days = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i));
        const iso = d.toISOString().slice(0, 10);
        days.push({ date: iso, weekday: WEEKDAY_SHORT[i], notes: byDate.get(iso) || [] });
    }
    const from = days[0], to = days[6];
    const sameMonth = from.date.slice(0, 7) === to.date.slice(0, 7);
    const sameYear = from.date.slice(0, 4) === to.date.slice(0, 4);
    const year = from.date.slice(0, 4);
    const toYear = to.date.slice(0, 4);
    const label = sameYear
        ? isoMonthShort(from.date) + " " + isoDayNumber(from.date) + (sameMonth ? " – " : ", ") + (sameMonth ? "" : isoMonthShort(to.date) + " ") + isoDayNumber(to.date) + ", " + year
        : isoMonthShort(from.date) + " " + isoDayNumber(from.date) + ", " + year + " – " + isoMonthShort(to.date) + " " + isoDayNumber(to.date) + ", " + toYear;
    return { label: label, days: days };
}
export function buildDayAgenda(notes, anchor) {
    const d = parseIsoDate(anchor) || new Date();
    const iso = d.toISOString().slice(0, 10);
    const notes2 = (indexNotesByDate(notes).get(iso) || []).slice();
    return { date: iso, label: WEEKDAY_LONG[d.getUTCDay()] + ", " + MONTH_NAMES[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + d.getUTCFullYear(), notes: notes2 };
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
    if (!value || typeof value !== "object") return { pages: pages, assignments: assignments };
    const seen = new Set([MAIN_PAGE_ID]);
    (Array.isArray(value.pages) ? value.pages : []).forEach(function (pg) {
        if (!pg || typeof pg.id !== "string" || !pg.id || seen.has(pg.id))
            return;
        const name = sanitizePageName(pg.name);
        if (!name) return;
        seen.add(pg.id);
        const folder = pg.id === MAIN_PAGE_ID ? "" : sanitizePageName(pg.folder);
        pages.push(folder ? { id: pg.id, name: name, folder: folder } : { id: pg.id, name: name });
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
    let updatedAt = null;
    let pushTimer = null;
    function serialize() {
        return JSON.stringify({ pages: state.pages, assignments: state.assignments, updatedAt: updatedAt });
    }
    function hasContent(value) {
        const s = value || state;
        return s.pages.length > 1 || Object.keys(s.assignments).length > 0;
    }
    function pushRemote() {
        fetch("/api/pages-store", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ store: serialize() }) }).catch(function () { /* offline — next load re-pushes */ });
    }
    function schedulePush() {
        if (pushTimer)
            clearTimeout(pushTimer);
        pushTimer = setTimeout(function () { pushTimer = null; pushRemote(); }, 600);
    }
    try {
        const raw = storage && storage.getItem(storageKey);
        if (raw) {
            const parsed = JSON.parse(raw);
            state = sanitizePagesState(parsed);
            if (typeof parsed.updatedAt === "string")
                updatedAt = parsed.updatedAt;
        }
    } catch { /* storage unavailable — pages still work in-memory */ }
    function save() {
        updatedAt = new Date().toISOString();
        try { if (storage) storage.setItem(storageKey, serialize()); } catch { /* ignore */ }
        schedulePush();
    }
    // Reconcile with the server copy (last-write-wins by updatedAt) so pages
    // created on another device appear here, and vice versa.
    fetch("/api/pages-store", { credentials: "include" })
        .then(function (response) { return response.ok ? response.json() : null; })
        .then(function (data) {
            const raw = data && typeof data.store === "string" ? data.store : null;
            if (!raw) {
                if (hasContent())
                    pushRemote();
                return;
            }
            let remoteState = null;
            let remoteUpdatedAt = null;
            try {
                const parsed = JSON.parse(raw);
                remoteState = sanitizePagesState(parsed);
                if (typeof parsed.updatedAt === "string")
                    remoteUpdatedAt = parsed.updatedAt;
            } catch { return; }
            const remoteNewer = remoteUpdatedAt && (!updatedAt || remoteUpdatedAt > updatedAt) && (hasContent(remoteState) || !hasContent());
            if (remoteNewer) {
                state = remoteState;
                updatedAt = remoteUpdatedAt;
                try { if (storage) storage.setItem(storageKey, serialize()); } catch { /* ignore */ }
                window.dispatchEvent(new Event("scylla:pages-synced"));
            } else if (hasContent() && (!hasContent(remoteState) || (updatedAt && (!remoteUpdatedAt || updatedAt > remoteUpdatedAt)))) {
                pushRemote();
            }
        })
        .catch(function () { /* offline — local store still works */ });
    function hasPage(id) { return state.pages.some(function (pg) { return pg.id === id; }); }
    return {
        getState: function () { return state; },
        replace: function (value) { state = sanitizePagesState(value); if (activeId && !hasPage(activeId)) activeId = ""; save(); try { window.dispatchEvent(new Event("scylla:pages-synced")); } catch { /* non-browser */ } return state; },
        getActiveId: function () { return activeId; },
        setActiveId: function (id) { activeId = id && hasPage(id) ? id : ""; return activeId; },
        hasPage: hasPage,
        notePageId: function (clientKey) { return state.assignments[clientKey] || MAIN_PAGE_ID; },
        pagesWithCounts: function (notes) {
            return state.pages.map(function (pg) {
                return { id: pg.id, name: pg.name, folder: pg.folder || "", count: (notes || []).filter(function (n) { return (state.assignments[n.client_key] || MAIN_PAGE_ID) === pg.id; }).length };
            });
        },
        assign: function (clientKey, pageId) {
            if (!clientKey || !hasPage(pageId)) return;
            if (pageId === MAIN_PAGE_ID) delete state.assignments[clientKey];
            else state.assignments[clientKey] = pageId;
            save();
        },
        assignNew: function (clientKey) {
            if (clientKey && activeId)
                this.assign(clientKey, activeId);
        },
        create: function (name, folder) {
            const clean = sanitizePageName(name);
            if (!clean) return null;
            const pg = { id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: clean };
            const cleanFolder = sanitizePageName(folder);
            if (cleanFolder) pg.folder = cleanFolder;
            state.pages.push(pg);
            save();
            return pg;
        },
        setFolder: function (id, folder) {
            if (id === MAIN_PAGE_ID) return false;
            const pg = state.pages.find(function (x) { return x.id === id; });
            if (!pg) return false;
            const clean = sanitizePageName(folder);
            if (clean) pg.folder = clean; else delete pg.folder;
            save();
            return true;
        },
        rename: function (id, name) {
            if (id === MAIN_PAGE_ID) return false;
            const clean = sanitizePageName(name);
            const pg = state.pages.find(function (x) { return x.id === id; });
            if (!pg || !clean) return false;
            pg.name = clean;
            save();
            return true;
        },
        remove: function (id) {
            if (id === MAIN_PAGE_ID || !hasPage(id)) return false;
            state.pages = state.pages.filter(function (pg) { return pg.id !== id; });
            Object.keys(state.assignments).forEach(function (key) {
                if (state.assignments[key] === id) delete state.assignments[key];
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
    } catch { throw new Error("That file is not valid JSON."); }
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.notes) ? data.notes : null);
    if (!list) throw new Error("No notes list found in that backup file.");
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
            title: typeof n.title === "string" ? n.title.slice(0, 200) : "",
            tags: Array.isArray(n.tags) ? n.tags.filter(function (t) { return typeof t === "string" && t.trim(); }).map(function (t) { return t.trim().slice(0, 40); }).slice(0, 20) : [],
            version: num(n.version, 0),
            z: num(n.z, i + 1),
        };
    });
}
export const BOARD_TEMPLATES = [
    { id: "meeting", label: "📝 Meeting notes", color: "#c9e7ff", text: "Meeting — \nAttendees: \nDecisions:\nNext steps:" },
    { id: "todo", label: "☐ To-do list", color: "#fff3a6", text: "☐ \n☐ \n☐ " },
    { id: "journal", label: "📔 Journal entry", color: "#e6d7ff", text: "Journal — \njournal:\nToday I noticed:\nGrateful for:" },
    { id: "verse", label: "📖 Verse", color: "#fff3a6", text: "📖 \n\n#BibleStudy" },
    { id: "idea", label: "💡 Idea", color: "#ffd6e7", text: "Idea: \nWhy it matters:\nFirst small step:" },
];

/* ---------- searchable media text: transcript: / text in image: (mirrors src/lib/media-text.ts) ---------- */
function mediaTextMarker(line) {
    const m = /^\s*(transcript|text in image):\s?(.*)$/i.exec(line || "");
    if (!m)
        return null;
    return { kind: (m[1] || "").toLowerCase() === "transcript" ? "transcript" : "image-text", rest: (m[2] || "").trim() };
}
export function stripMediaTextBlock(text) {
    const lines = (text || "").split("\n");
    const index = lines.findIndex(function (l) { return mediaTextMarker(l) !== null; });
    return index < 0 ? (text || "") : lines.slice(0, index).join("\n").trimEnd();
}
export function parseMediaText(note) {
    const lines = ((note && note.text) || "").split("\n");
    const index = lines.findIndex(function (l) { return mediaTextMarker(l) !== null; });
    if (index < 0)
        return null;
    const marker = mediaTextMarker(lines[index]);
    const parts = [marker.rest].concat(lines.slice(index + 1).map(function (l) { return l.trim(); })).filter(Boolean);
    return { kind: marker.kind, text: parts.join("\n").trim() };
}
export function withMediaText(text, kind, mediaText) {
    const visible = stripMediaTextBlock(text || "").trimEnd();
    const clean = (mediaText || "").trim();
    if (!clean)
        return visible;
    const marker = kind === "transcript" ? "transcript:" : "text in image:";
    return visible ? visible + "\n\n" + marker + "\n" + clean : marker + "\n" + clean;
}
export function hasMediaText(note) {
    const parsed = parseMediaText(note);
    return !!(parsed && parsed.text.trim());
}

/* ---------- board recurring-task completion: spawn the next occurrence ---------- */
export function recurrenceSpawnForCompletion(previousText, nextText, today) {
    const before = parseTask({ text: previousText || "" });
    const after = parseTask({ text: nextText || "" });
    if (!before || before.done || !after || !after.done)
        return null;
    const recurrence = parseRecurrence(nextText || "");
    if (!recurrence)
        return null;
    const due = parseDueDate({ text: nextText || "" }) || today;
    const nextDue = nextRecurrenceDate(due, recurrence, today);
    return { recurrence: recurrence, nextDue: nextDue, text: recurrenceSpawnText(nextText || "", nextDue) };
}

/* ---------- journal entries: 📔 Journal \u2014 YYYY-MM-DD + journal: marker (mirrors src/lib/dashboard.ts) ---------- */
const JOURNAL_HEADING_RE = /^(?:📔\s*)?\s*Journal\s*(?:[-\u2014:]\s*(.*))?$/i;
export function parseJournalNote(note) {
    const lines = ((note && note.text) || "").split("\n");
    const headingIndex = lines.findIndex(function (l) { return JOURNAL_HEADING_RE.test(l.trim()); }); const markerIndex = lines.findIndex(function (l) { return l.trim().toLowerCase() === "journal:"; });
    if (headingIndex < 0 && markerIndex < 0) return null;
    const headingLine = headingIndex >= 0 ? (lines[headingIndex] || "") : ""; const headingDate = (/\d{4}-\d{2}-\d{2}/.exec(headingLine) || [])[0] || null;
    const ownDate = note && note.date && /^\d{4}-\d{2}-\d{2}$/.test(note.date) ? note.date : null; const dateISO = ownDate || headingDate;
    if (!dateISO) return null;
    const start = markerIndex >= 0 ? markerIndex : headingIndex;
    return { key: note.client_key, dateISO: dateISO, body: lines.slice(start + 1).join("\n").trim(), note: note };
}
export function journalEntryText(body, dateISO) { const clean = (body || "").trim();
    return clean ? "📔 Journal \u2014 " + dateISO + "\njournal:\n" + clean : "📔 Journal \u2014 " + dateISO + "\njournal:";
}

/* ---------- archived stickies: exact `archived:` line (mirrors src/lib/dashboard.ts) ---------- */
export function isArchivedNote(note) { return ((note && note.text) || "").split("\n").some(function (l) { return l.trim().toLowerCase() === "archived:"; }); }
export function stripArchivedMarker(text) { return (text || "").split("\n").filter(function (l) { return l.trim().toLowerCase() !== "archived:"; }).join("\n").trimEnd(); }
export function archiveNoteText(text) { const visible = stripArchivedMarker(text || "");
    return visible ? visible + "\n\narchived:" : "archived:";
}
export function unarchiveNoteText(text) { return stripArchivedMarker(text || ""); }
export function toggleArchivedText(text) { return isArchivedNote({ text: text || "" }) ? unarchiveNoteText(text || "") : archiveNoteText(text || ""); }
