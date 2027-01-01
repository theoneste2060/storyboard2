// Board pages UI: the page picker in the toolbar (All/Main/custom pages with
// counts, create/rename/delete) and the per-sticky "Page" select in each
// note footer. State itself lives in createPagesStore (storyboard-text-tools.js);
// this module only owns DOM wiring, split out to respect the 600-line lint.
import { MAIN_PAGE_ID, parseBackupJson, sanitizePagesState } from "./storyboard-text-tools.js";

export function createNotePageSelect(note, pagesState, onAssign) {
    const wrap = document.createElement("div");
    wrap.className = "note-tools note-page";
    const label = document.createElement("span");
    label.textContent = "Page";
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "Sticky page");
    sel.title = "Move this sticky to a page";
    const pages = (pagesState && pagesState.pages) || [{ id: MAIN_PAGE_ID, name: "Main" }];
    pages.forEach(function (pg) {
        const opt = document.createElement("option");
        opt.value = pg.id;
        opt.textContent = pg.folder ? pg.folder + " / " + pg.name : pg.name;
        sel.appendChild(opt);
    });
    const current = (pagesState && pagesState.assignments && pagesState.assignments[note.client_key]) || MAIN_PAGE_ID;
    sel.value = pages.some(function (pg) { return pg.id === current; }) ? current : MAIN_PAGE_ID;
    sel.disabled = !!note.locked;
    sel.addEventListener("change", function () { onAssign(sel.value); });
    wrap.append(label, sel);
    return wrap;
}

export function initializeBoardPages({ $, pagesStore, getNotes, apply, setStatus, initialPageId, onStructureChange }) {
    let signature = null;
    const structureRefresh = onStructureChange || apply;
    pagesStore.setActiveId(initialPageId || "");
    // Server copy adopted (cross-device sync) — refresh picker + board.
    window.addEventListener("scylla:pages-synced", function () {
        signature = null;
        updatePageSelect();
        structureRefresh();
    });

    function updatePageSelect() {
        const sel = $("pageSelect");
        if (!sel)
            return;
        const pages = pagesStore.pagesWithCounts(getNotes());
        const sig = pages.map(function (pg) { return pg.id + ":" + pg.name + ":" + (pg.folder || "") + ":" + pg.count; }).join(",") + "|" + pagesStore.getActiveId();
        if (sig === signature)
            return;
        signature = sig;
        sel.innerHTML = "";
        const all = document.createElement("option");
        all.value = "";
        all.textContent = "All pages";
        sel.appendChild(all);
        pages.forEach(function (pg) {
            const opt = document.createElement("option");
            opt.value = pg.id;
            opt.textContent = (pg.folder ? pg.folder + " / " : "") + pg.name + " (" + pg.count + ")";
            sel.appendChild(opt);
        });
        sel.value = pagesStore.getActiveId();
    }

    const pageSelect = $("pageSelect");
    if (pageSelect)
        pageSelect.addEventListener("change", function () {
            pagesStore.setActiveId(pageSelect.value);
            apply();
            if (setStatus)
                setStatus("● Page: " + (pageSelect.selectedOptions[0] ? pageSelect.selectedOptions[0].textContent : "All pages") + " ✓");
        });
    const newPageBtn = $("newPageBtn");
    if (newPageBtn)
        newPageBtn.addEventListener("click", function () {
            const name = prompt("New page name — e.g. Forex, Kilanja, Geotesta, Bible Study:");
            if (!name)
                return;
            const folder = prompt("Folder for this page (leave blank for no folder):") || "";
            const pg = pagesStore.create(name, folder.trim());
            if (!pg)
                return;
            pagesStore.setActiveId(pg.id);
            signature = null;
            updatePageSelect();
            structureRefresh();
            if (setStatus)
                setStatus("● Page created: " + pg.name + " ✓");
        });
    const renamePageBtn = $("renamePageBtn");
    if (renamePageBtn)
        renamePageBtn.addEventListener("click", function () {
            const id = pagesStore.getActiveId();
            const pg = pagesStore.getState().pages.find(function (x) { return x.id === id; });
            if (!pg) {
                if (setStatus)
                    setStatus("● Pick a page first, then rename it", true);
                return;
            }
            const name = prompt("Rename page:", pg.name);
            if (!name)
                return;
            const folder = prompt("Folder for this page (leave blank for no folder):", pg.folder || "");
            if (folder === null)
                return;
            if (pagesStore.rename(id, name))
                pagesStore.setFolder(id, folder.trim());
            signature = null;
            updatePageSelect();
            structureRefresh();
        });
    const deletePageBtn = $("deletePageBtn");
    if (deletePageBtn)
        deletePageBtn.addEventListener("click", function () {
            const id = pagesStore.getActiveId();
            const pg = pagesStore.getState().pages.find(function (x) { return x.id === id; });
            if (!pg || id === MAIN_PAGE_ID) {
                if (setStatus)
                    setStatus("● Pick a page to delete (Main cannot be deleted)", true);
                return;
            }
            if (confirm("Delete page \"" + pg.name + "\"? Its stickies move to Main.")) {
                pagesStore.remove(id);
                signature = null;
                updatePageSelect();
                structureRefresh();
                if (setStatus)
                    setStatus("● Page deleted — stickies moved to Main ✓");
            }
        });

    updatePageSelect();
    return {
        updatePageSelect: updatePageSelect,
        invalidate: function () { signature = null; },
    };
}

/** Full backup bundle: notes plus the optional embedded pages store written
 * by Export, so Import can restore pages too. Null for notes-only backups. */
export function parseBackupBundle(text) {
    const notes = parseBackupJson(text);
    let pagesStore = null;
    try {
        const data = JSON.parse(text);
        const raw = data && !Array.isArray(data) ? (data.pagesStore || data.pages_store || (Array.isArray(data.pages) && data.assignments && typeof data.assignments === "object" ? { pages: data.pages, assignments: data.assignments } : null)) : null;
        if (raw) {
            pagesStore = sanitizePagesState(raw);
            const keys = new Set(notes.map(function (n) { return n.client_key; }));
            Object.keys(pagesStore.assignments).forEach(function (key) { if (!keys.has(key)) delete pagesStore.assignments[key]; });
        }
    } catch { /* notes-only backup */ }
    return { notes: notes, pagesStore: pagesStore };
}
