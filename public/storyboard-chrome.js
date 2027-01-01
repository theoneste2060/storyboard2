// Board chrome from the owner's mockup: view tabs live over the same note
// records (Freeform/Grid/List, plus Kanban/Calendar/Timeline/Mind Map from
// text-convention tasks/dates/#hashtags), Ctrl+K search and filter pills over
// loaded notes, zoom + background controls, JSON export/import, templates,
// fullscreen, undo (delete + text edits) over real counts/dates.
import { initializeBoardPages, parseBackupBundle } from './storyboard-pages.js';
import { BOARD_TEMPLATES, buildMindMap, createPagesStore, createUndoTracker, extractHashtags, groupNotesByDate, kanbanColumns, parseTask, stripArchivedMarker, isArchivedNote, stripMediaTextBlock } from './storyboard-text-tools.js';
import { createCalendarView } from './storyboard-calendar.js';
import { createKanbanDrag } from './storyboard-kanban-dnd.js';
export { BOARD_TEMPLATES, buildCalendarGrid, buildDayAgenda, buildMindMap, buildWeekGrid, buildYearGrid, createPagesStore, createUndoTracker, diffTextEdits, extractHashtags, groupNotesByDate, kanbanColumns, MAIN_PAGE_ID, noteHashtags, parseBackupJson, parseDueDate, parseTask, sanitizePagesState, shiftDate, shiftMonth, shiftYear, textEditUndoEntry, nextRecurrenceDate, parseRecurrence, recurrenceLabel, recurrenceSpawnText, toggleTaskText, upcomingTasks, archiveNoteText, hasMediaText, isArchivedNote, journalEntryText, parseJournalNote, stripArchivedMarker, toggleArchivedText, unarchiveNoteText, parseMediaText, stripMediaTextBlock, withMediaText, recurrenceSpawnForCompletion } from './storyboard-text-tools.js';

function driveCategory(n, category) { return new RegExp("drive-file:\\d+:" + category + "(?::|\\s|$)", "i").test((n && n.text) || ""); }
export function noteHasImage(n) { return !!(n && (n.image_media_id || n.image_url || n.image_data || driveCategory(n, "image"))); }
export function noteHasDrawing(n) { return !!(n && (n.drawing_media_id || n.drawing_url || n.drawing_data || driveCategory(n, "drawing"))); }
export function noteHasAudio(n) {
    return !!(n && (n.audio_media_id || n.audio_url || n.audio_data || driveCategory(n, "audio")));
}
export function noteMatchesQuery(n, query) {
    const q = (query || "").trim().toLowerCase();
    if (!q)
        return true;
    return ((n && n.text) || "").toLowerCase().includes(q);
}
export function filterNotes(notes, { query = "", filter = "all" } = {}) {
    return (notes || []).filter(function (n) {
        const archived = isArchivedNote(n);
        if (filter === "archived" ? !archived : archived)
            return false;
        if (filter === "images" && !noteHasImage(n))
            return false;
        return noteMatchesQuery(n, query);
    });
}
export function computeBoardStats(notes) { const list = (notes || []).filter(function (n) { return !isArchivedNote(n); }); return { notes: list.length, images: list.filter(noteHasImage).length, drawings: list.filter(noteHasDrawing).length, audio: list.filter(noteHasAudio).length, locked: list.filter(function (n) { return !!n.locked; }).length }; }
export function noteTitle(n) { const lines = stripArchivedMarker(stripMediaTextBlock((n && n.text) || "")).split("\n").map(function (l) { return l.trim(); }).filter(Boolean); return lines.length ? lines[0] : "Untitled sticky"; }


const BG_KEY = "sticky_storyboard_bg_v1";
const BG_NAMES = ["bigogwe", "bigogwe-inyambo", "bigogwe-herder", "bigogwe-culture", "bigogwe-cow", "bigogwe-horns", "bigogwe-guides", "cork", "midnight", "ocean", "paper"];

function todayLocal() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export function initializeBoardChrome({ $, getNotes, board, boardWrap, noteImgSrc, boardScale, setStatus, onImportBackup, restoreNote, restoreNoteText, addTemplateNote, onPagesChanged, toggleTaskByKey }) {
    const altView = $("altView");
    const searchInput = $("boardSearch");
    const viewSelect = $("viewSelect");
    const zoomLabel = $("zoomLabel");
    const initialParams = new URLSearchParams(location.search);
    const initialView = ["freeform", "kanban", "grid", "list", "calendar", "timeline", "mindmap"].includes(initialParams.get("view") || "") ? initialParams.get("view") : "freeform";
    const state = { view: initialView, filter: "all", query: "" };
    let tagSignature = null;
    const undoTracker = createUndoTracker();
    const pagesStore = createPagesStore((function () { try { return localStorage; } catch { return null; } })());
    const pagesUI = initializeBoardPages({ $, pagesStore: pagesStore, getNotes: getNotes, apply: apply, setStatus: setStatus, initialPageId: initialParams.get("page") || "", onStructureChange: function () { if (onPagesChanged) onPagesChanged(); else apply(); } });
    const calendarView = createCalendarView({ altView: altView, noteTitle: noteTitle, jumpToFreeform: jumpToFreeform, todayLocal: todayLocal, addDatedNote: addCalendarNote, renderAltView: function () { renderAltView(); } });
    let tplMenu = null;

    function matches(n) {
        const activePage = pagesStore.getActiveId();
        if (activePage && pagesStore.notePageId(n.client_key) !== activePage)
            return false;
        return filterNotes([n], state).length > 0;
    }
    function applyFreeformFilter() {
        const byKey = new Map((getNotes() || []).map(function (n) { return [n.client_key, n]; }));
        board.querySelectorAll(".note").forEach(function (el) {
            const n = byKey.get(el.dataset.key);
            el.style.display = n && matches(n) ? "" : "none";
        });
    }
    function addCalendarNote(date) {
        if (!addTemplateNote)
            return;
        const n = addTemplateNote({ text: "", date: date });
        if (n) {
            jumpToFreeform(n);
            // The board re-renders when the sync lands (~1s later), which
            // replaces the note DOM and drops focus — keep re-focusing while
            // focus fell back to <body>, but stop if the user clicked away.
            let tries = 0;
            let focusedOnce = false;
            const timer = setInterval(function () {
                const ta = board.querySelector('.note[data-key="' + n.client_key + '"] textarea');
                if (ta && document.activeElement !== ta) {
                    if (focusedOnce && document.activeElement !== document.body) {
                        clearInterval(timer);
                        return;
                    }
                    ta.focus();
                }
                if (ta && document.activeElement === ta)
                    focusedOnce = true;
                tries += 1;
                if (tries > 30)
                    clearInterval(timer);
            }, 100);
        }
    }
    function focusCreatedNote(n) {
        let tries = 0;
        let focusedOnce = false;
        const timer = setInterval(function () {
            const ta = board.querySelector('.note[data-key="' + n.client_key + '"] textarea');
            if (ta && document.activeElement !== ta) {
                if (focusedOnce && document.activeElement !== document.body) {
                    clearInterval(timer);
                    return;
                }
                ta.focus();
            }
            if (ta && document.activeElement === ta)
                focusedOnce = true;
            tries += 1;
            if (tries > 30)
                clearInterval(timer);
        }, 100);
    }
    // Quick capture card (React; press N / Alt+N on any page) posts here.
    window.addEventListener("scylla:quick-add", function (event) {
        if (!addTemplateNote)
            return;
        const detail = (event && event.detail) || {};
        const text = String(detail.text || "").trim();
        if (!text)
            return;
        const n = addTemplateNote({ text: text, date: detail.date || undefined });
        if (n) {
            jumpToFreeform(n);
            focusCreatedNote(n);
        }
    });
    function jumpToFreeform(n) {
        setView("freeform");
        const scale = boardScale ? boardScale() : 1;
        boardWrap.scrollLeft = Math.max(0, (n.x || 0) * scale - 60);
        boardWrap.scrollTop = Math.max(0, (n.y || 0) * scale - 60);
        let el = null;
        board.querySelectorAll(".note").forEach(function (candidate) {
            if (candidate.dataset.key === n.client_key)
                el = candidate;
        });
        if (el) {
            el.classList.add("flash");
            setTimeout(function () { el.classList.remove("flash"); }, 1600);
        }
    }

    function trackChanges(current) {
        undoTracker.track(current === undefined ? getNotes() : current);
    }
    function updateTagSelect() {
        const sel = $("tagSelect");
        if (!sel)
            return;
        const tags = extractHashtags(getNotes());
        const sig = tags.map(function (x) { return x.tag + ":" + x.count; }).join(",");
        if (sig === tagSignature)
            return;
        tagSignature = sig;
        const current = sel.value;
        sel.innerHTML = "";
        const all = document.createElement("option");
        all.value = "";
        all.textContent = "All tags";
        sel.appendChild(all);
        tags.forEach(function (x) { const opt = document.createElement("option"); opt.value = x.tag; opt.textContent = x.tag + " (" + x.count + ")"; sel.appendChild(opt); });
        sel.value = tags.some(function (x) { return x.tag === current; }) ? current : "";
    }
    const kanbanDrag = createKanbanDrag({ getNotes: getNotes, parseTask: parseTask, onToggleTask: function (key) { trackChanges(); toggleTaskByKey(key); } });
    function makeJumpable(el, note) {
        el.setAttribute("role", "button");
        el.tabIndex = 0;
        el.addEventListener("click", function () { jumpToFreeform(note); });
        el.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); jumpToFreeform(note); } });
        return el;
    }
    /** \u2713 done/reopen button for task cards/rows (recurring spawns via the board spawner). */
    function taskToggleButton(note) {
        const task = parseTask(note);
        if (!task || note.locked || typeof toggleTaskByKey !== "function")
            return null;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "task-toggle" + (task.done ? " done" : ""); btn.dataset.taskToggle = note.client_key;
        btn.textContent = "\u2713";
        const label = task.done ? "Reopen task" : "Mark done";
        btn.title = label; btn.setAttribute("aria-label", label + " " + noteTitle(note));
        btn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            trackChanges();
            toggleTaskByKey(note.client_key);
            setTimeout(function () { const again = document.querySelector('[data-task-toggle="' + note.client_key + '"]'); if (again) again.focus(); }, 0);
        });
        return btn;
    }
    function miniCard(note) {
        const card = document.createElement("div");
        card.className = "kb-card";
        makeJumpable(card, note);
        card.style.background = note.color || "#fff3a6";
        const text = document.createElement("div");
        text.className = "alt-card-text";
        text.textContent = note.text || "";
        card.appendChild(text);
        const foot = document.createElement("div");
        foot.className = "alt-card-foot";
        foot.textContent = (note.locked ? "🔒 " : "") + (note.date || "");
        card.appendChild(foot);
        const toggle = taskToggleButton(note);
        if (toggle)
            card.appendChild(toggle);
        kanbanDrag.makeDraggable(card, note);
        return card;
    }
    function renderKanban(list) {
        const wrap = document.createElement("div");
        wrap.className = "kb-wrap";
        kanbanColumns(list).forEach(function (col) {
            const section = document.createElement("div");
            section.className = "kb-col";
            const h = document.createElement("h3");
            h.textContent = col.label + " · " + col.notes.length;
            section.appendChild(h);
            kanbanDrag.attachDropTarget(section, col);
            col.notes.forEach(function (n) { section.appendChild(miniCard(n)); });
            wrap.appendChild(section);
        });
        altView.appendChild(wrap);
    }
    function renderTimeline(list) {
        groupNotesByDate(list).forEach(function (group) {
            const h = document.createElement("h3");
            h.className = "tl-date";
            h.textContent = (group.date === "undated" ? "Undated" : group.date) + " · " + group.notes.length;
            altView.appendChild(h);
            const rows = document.createElement("div");
            rows.className = "alt-list";
            group.notes.forEach(function (n) {
                const row = document.createElement("div");
                row.className = "alt-row";
                makeJumpable(row, n);
                row.style.background = n.color || "#fff3a6";
                const main = document.createElement("span");
                main.className = "alt-row-main";
                const title = document.createElement("strong");
                title.textContent = noteTitle(n);
                const snippet = document.createElement("span");
                snippet.textContent = (n.text || "").split("\n").slice(1).join(" ").trim() || "—";
                main.append(title, snippet);
                row.appendChild(main);
                const toggle = taskToggleButton(n);
                if (toggle)
                    row.appendChild(toggle);
                rows.appendChild(row);
            });
            altView.appendChild(rows);
        });
    }
    function renderMindMap(list) {
        const mm = buildMindMap(list);
        if (!mm.center) {
            const p = document.createElement("p");
            p.className = "alt-empty";
            p.textContent = "Add #hashtags to your stickies (e.g. #work) and the mind map draws itself around the most-used tag.";
            altView.appendChild(p);
            return;
        }
        const wrap = document.createElement("div");
        wrap.className = "mindmap-wrap";
        const NS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 1200 640");
        const cx = 600, cy = 320;
        mm.branches.forEach(function (branch, i) {
            const angle = (i / Math.max(1, mm.branches.length)) * Math.PI * 2 - Math.PI / 2;
            const x = cx + Math.cos(angle) * 420, y = cy + Math.sin(angle) * 205;
            const line = document.createElementNS(NS, "line");
            line.setAttribute("x1", String(cx)); line.setAttribute("y1", String(cy));
            line.setAttribute("x2", String(x)); line.setAttribute("y2", String(y));
            line.setAttribute("stroke", "rgba(95,99,104,.45)"); line.setAttribute("stroke-width", "2");
            svg.appendChild(line);
            const g = document.createElementNS(NS, "g");
            g.style.cursor = "pointer";
            const rect = document.createElementNS(NS, "rect");
            rect.setAttribute("x", String(x - 95)); rect.setAttribute("y", String(y - 22));
            rect.setAttribute("width", "190"); rect.setAttribute("height", "44"); rect.setAttribute("rx", "10");
            rect.setAttribute("fill", branch.note.color || "#fff3a6");
            const text = document.createElementNS(NS, "text");
            text.setAttribute("x", String(x)); text.setAttribute("y", String(y + 5));
            text.setAttribute("text-anchor", "middle"); text.setAttribute("font-size", "14"); text.setAttribute("fill", "#202124");
            const label = noteTitle(branch.note);
            text.textContent = label.length > 24 ? label.slice(0, 23) + "…" : label;
            g.append(rect, text);
            g.addEventListener("click", function () { jumpToFreeform(branch.note); });
            svg.appendChild(g);
        });
        const center = document.createElementNS(NS, "circle");
        center.setAttribute("cx", String(cx)); center.setAttribute("cy", String(cy)); center.setAttribute("r", "52");
        center.setAttribute("fill", "#1a73e8");
        const centerText = document.createElementNS(NS, "text");
        centerText.setAttribute("x", String(cx)); centerText.setAttribute("y", String(cy + 6));
        centerText.setAttribute("text-anchor", "middle"); centerText.setAttribute("font-size", "19"); centerText.setAttribute("font-weight", "700"); centerText.setAttribute("fill", "#fff");
        centerText.textContent = mm.center.tag;
        svg.append(center, centerText);
        wrap.appendChild(svg);
        altView.appendChild(wrap);
    }
    function renderAltView() {
        const list = filterNotes(getNotes(), state);
        altView.innerHTML = "";
        if (!list.length) {
            const empty = document.createElement("p");
            empty.className = "alt-empty";
            empty.textContent = state.query || state.filter !== "all"
                ? "No stickies match. Clear the search or pick the All filter."
                : "No stickies yet — add one from the board."; 
            altView.appendChild(empty);
            return;
        }
        if (state.view === "kanban")
            return renderKanban(list);
        if (state.view === "calendar")
            return calendarView.render(list);
        if (state.view === "timeline")
            return renderTimeline(list);
        if (state.view === "mindmap")
            return renderMindMap(list);
        if (state.view === "list") {
            const rows = document.createElement("div");
            rows.className = "alt-list";
            list.forEach(function (n) {
                const row = document.createElement("div");
                row.className = "alt-row";
                makeJumpable(row, n);
                row.style.background = n.color || "#fff3a6";
                const icons = [];
                if (noteHasImage(n)) icons.push("🖼 image");
                if (noteHasDrawing(n)) icons.push("🎨 drawing");
                if (noteHasAudio(n)) icons.push("🎤 voice");
                if (n.locked) icons.push("🔒 locked");
                const main = document.createElement("span");
                main.className = "alt-row-main";
                const title = document.createElement("strong");
                title.textContent = noteTitle(n);
                const snippet = document.createElement("span");
                snippet.textContent = ((n.text || "").split("\n").slice(1).join(" ").trim()) || "—";
                main.append(title, snippet);
                const meta = document.createElement("span");
                meta.className = "alt-row-meta";
                meta.textContent = [n.date || "", icons.join(" · ")].filter(Boolean).join("  ·  ");
                row.append(main, meta);
                const toggle = taskToggleButton(n);
                if (toggle)
                    row.appendChild(toggle);
                rows.appendChild(row);
            });
            altView.appendChild(rows);
            return;
        }
        const grid = document.createElement("div");
        grid.className = "alt-grid";
        list.forEach(function (n) {
            const card = document.createElement("div");
            card.className = "alt-card";
            makeJumpable(card, n);
            card.style.background = n.color || "#fff3a6";
            const src = noteImgSrc ? noteImgSrc(n) : "";
            if (src) {
                const img = document.createElement("img");
                img.src = src;
                img.alt = "";
                card.appendChild(img);
            }
            const text = document.createElement("div");
            text.className = "alt-card-text";
            text.textContent = n.text || "";
            card.appendChild(text);
            const foot = document.createElement("div");
            foot.className = "alt-card-foot";
            foot.textContent = (n.locked ? "🔒 " : "") + (n.date || "");
            card.appendChild(foot);
            const toggle = taskToggleButton(n);
            if (toggle)
                card.appendChild(toggle);
            grid.appendChild(card);
        });
        altView.appendChild(grid);
    }
    function apply() {
        trackChanges(getNotes());
        updateTagSelect();
        pagesUI.updatePageSelect();
        if (state.view === "freeform")
            applyFreeformFilter();
        else
            renderAltView();
    }
    function setView(view) {
        state.view = view;
        document.querySelectorAll(".view-tab").forEach(function (tab) {
            tab.classList.toggle("on", tab.dataset.view === view);
        });
        if (viewSelect)
            viewSelect.value = view;
        const alt = view !== "freeform";
        altView.hidden = !alt;
        boardWrap.style.display = alt ? "none" : "";
        if (alt)
            renderAltView();
        else
            applyFreeformFilter();
    }
    function setBackground(name) {
        const bg = BG_NAMES.includes(name) ? name : "bigogwe";
        [boardWrap, board].forEach(function (el) {
            BG_NAMES.forEach(function (b) { el.classList.remove("bg-" + b); });
            el.classList.add("bg-" + bg);
        });
        document.querySelectorAll(".bg-swatch").forEach(function (btn) {
            btn.classList.toggle("on", btn.dataset.bg === bg);
        });
        try { localStorage.setItem(BG_KEY, bg); } catch { /* private mode */ }
    }
    function updateZoomLabel() {
        if (zoomLabel && boardScale)
            zoomLabel.textContent = Math.round(boardScale() * 100) + "%";
    }
    function exportJson() {
        const notes = getNotes() || [];
        const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), notes: notes, pagesStore: pagesStore.getState() }, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "scylla-export.json";
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
        if (setStatus)
            setStatus("● Exported " + notes.length + " stickie" + (notes.length === 1 ? "" : "s") + (pagesStore.getState().pages.length > 1 ? " + " + pagesStore.getState().pages.length + " pages" : "") + " as JSON ✓");
    }

    document.querySelectorAll(".view-tab").forEach(function (tab) {
        tab.addEventListener("click", function () { if (!tab.disabled) setView(tab.dataset.view); });
    });
    if (viewSelect)
        viewSelect.addEventListener("change", function () { setView(viewSelect.value); });
    if (searchInput)
        searchInput.addEventListener("input", function () { state.query = searchInput.value; apply(); });
    document.querySelectorAll(".filter-pill").forEach(function (pill) {
        pill.addEventListener("click", function () {
            if (pill.disabled)
                return;
            state.filter = pill.dataset.filter || "all";
            document.querySelectorAll(".filter-pill").forEach(function (p) { p.classList.toggle("on", p === pill); });
            apply();
        });
    });
    document.addEventListener("keydown", function (ev) {
        if ((ev.ctrlKey || ev.metaKey) && (ev.key === "k" || ev.key === "K")) {
            ev.preventDefault();
            if (searchInput)
                searchInput.focus();
        }
    });
    const fullscreenBtn = $("fullscreenBtn");
    if (fullscreenBtn)
        fullscreenBtn.addEventListener("click", function () {
            if (document.fullscreenElement)
                void document.exitFullscreen();
            else
                document.documentElement.requestFullscreen().catch(function () { /* denied */ });
        });
    const exportBtn = $("exportBtn");
    if (exportBtn)
        exportBtn.addEventListener("click", exportJson);
    const zoomIn = $("zoomInBtn"), zoomOut = $("zoomOutBtn");
    if (zoomIn)
        zoomIn.addEventListener("click", function () { if (boardScale && boardScale.zoomTo) { boardScale.zoomTo(boardScale() * 1.2); updateZoomLabel(); } });
    if (zoomOut)
        zoomOut.addEventListener("click", function () { if (boardScale && boardScale.zoomTo) { boardScale.zoomTo(boardScale() / 1.2); updateZoomLabel(); } });
    document.querySelectorAll(".bg-swatch").forEach(function (btn) {
        btn.addEventListener("click", function () { setBackground(btn.dataset.bg); });
    });


    const tagSelect = $("tagSelect");
    if (tagSelect)
        tagSelect.addEventListener("change", function () {
            if (searchInput)
                searchInput.value = tagSelect.value;
            state.query = tagSelect.value;
            apply();
        });
    const addTaskBtn = $("addTaskBtn");
    if (addTaskBtn && addTemplateNote) {
        addTaskBtn.disabled = false;
        addTaskBtn.title = "Add a ☐ task sticky — add 📅 YYYY-MM-DD in the text for a due date";
        addTaskBtn.addEventListener("click", function () { addTemplateNote({ text: "☐ " }); });
    }
    const importBtn = $("importBtn"), backupInput = $("backupInput");
    if (importBtn && backupInput)
        importBtn.addEventListener("click", function () { backupInput.click(); });
    if (backupInput)
        backupInput.addEventListener("change", async function () {
            const file = backupInput.files && backupInput.files[0];
            backupInput.value = "";
            if (!file || !onImportBackup)
                return;
            try {
                const bundle = parseBackupBundle(await file.text());
                const parsed = bundle.notes;
                if (confirm("Replace the current board with " + parsed.length + " stickies from this backup?" + (bundle.pagesStore ? " Its pages will be restored too." : ""))) {
                    onImportBackup(parsed);
                    if (bundle.pagesStore) { pagesStore.replace(bundle.pagesStore); if (onPagesChanged) onPagesChanged(); }
                    if (setStatus)
                        setStatus("● Imported " + parsed.length + " stickies" + (bundle.pagesStore ? " + " + bundle.pagesStore.pages.length + " pages" : "") + " ✓");
                }
            } catch (e) {
                if (setStatus)
                    setStatus("● Import failed — " + ((e && e.message) || e), true);
            }
        });
    const templatesBtn = $("templatesBtn");
    function closeTemplates() {
        if (tplMenu) {
            tplMenu.remove();
            tplMenu = null;
        }
    }
    if (templatesBtn)
        templatesBtn.addEventListener("click", function () {
            if (tplMenu) {
                closeTemplates();
                return;
            }
            tplMenu = document.createElement("div");
            tplMenu.className = "tpl-menu";
            BOARD_TEMPLATES.forEach(function (tpl) {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.textContent = tpl.label;
                btn.addEventListener("click", function () {
                    closeTemplates();
                    if (addTemplateNote) {
                        addTemplateNote({ text: tpl.text, color: tpl.color });
                        if (setStatus)
                            setStatus("● Template added — make it yours ✓");
                    }
                });
                tplMenu.appendChild(btn);
            });
            const rect = templatesBtn.getBoundingClientRect();
            tplMenu.style.left = Math.min(rect.left, window.innerWidth - 235) + "px";
            tplMenu.style.top = (rect.bottom + 6) + "px";
            document.body.appendChild(tplMenu);
        });
    document.addEventListener("click", function (ev) {
        if (tplMenu && !tplMenu.contains(ev.target) && ev.target !== templatesBtn)
            closeTemplates();
    });
    document.addEventListener("keydown", function (ev) {
        if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.key.toLowerCase() !== "z")
            return;
        trackChanges();
        const entry = undoTracker.peek();
        if (!entry)
            return;
        const target = ev.target;
        const inField = !!(target && target.closest && target.closest("input,textarea,select,[contenteditable]"));
        if (entry.kind === "edit") {
            const hostNote = target && target.closest ? target.closest(".note") : null;
            if (inField && (!hostNote || hostNote.dataset.key !== entry.client_key))
                return;
            if (!restoreNoteText)
                return;
            ev.preventDefault();
            undoTracker.suppress(entry.client_key, entry.beforeText);
            if (!restoreNoteText(entry.client_key, entry.beforeText)) {
                undoTracker.clearSuppressed();
                if (setStatus)
                    setStatus("● Undo failed — sticky may be locked or missing", true);
                return;
            }
            undoTracker.pop();
            if (setStatus)
                setStatus("● Undo — text edit reverted ✓");
            return;
        }
        if (inField || !restoreNote)
            return;
        ev.preventDefault();
        undoTracker.pop();
        restoreNote(entry.note);
        if (setStatus)
            setStatus("● Undo — sticky restored ✓");
    });
    try {
        if ("serviceWorker" in navigator) {
            const hadSW = !!navigator.serviceWorker.controller;
            let swReloaded = false;
            navigator.serviceWorker.addEventListener("controllerchange", function () { if (!hadSW || swReloaded) return; swReloaded = true; location.reload(); });
            navigator.serviceWorker.register("/sw.js").catch(function () { /* offline cache is progressive enhancement */ });
        }
    } catch { /* unsupported */ }

    let savedBg = "bigogwe";
    try { savedBg = localStorage.getItem(BG_KEY) || "bigogwe"; } catch { /* ignore */ }
    setBackground(savedBg);
    updateZoomLabel();
    if (state.view !== "freeform")
        setView(state.view);
    apply();
    return { apply, setView, trackChanges,
        assignNotePage: function (key, pageId) { pagesStore.assign(key, pageId); pagesUI.invalidate(); pagesUI.updatePageSelect(); apply(); },
        assignNewNote: function (key) { pagesStore.assignNew(key); },
        getNotePageId: function (key) { return pagesStore.notePageId(key); },
        getPagesState: function () { return pagesStore.getState(); } };
}
