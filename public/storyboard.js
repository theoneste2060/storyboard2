import { creationDate, duplicateFields, textAlign, textPosition, removeAttachment } from './storyboard-note-state.js';
import { autoSizeTextarea, createNoteLayoutTools, iconButton } from './storyboard-note-ui.js';
import { createPendingPersistence, createMediaUploader, initializeOnlineStatus, mergePendingNotes, readLastSyncAt, saveLastSyncAt, shouldSyncOnTrigger } from './storyboard-sync-state.js';
import { initializeZoom } from './storyboard-zoom.js';
import { initializeBoardChrome, toggleArchivedText, toggleTaskText } from './storyboard-chrome.js';
import { createRecurrenceSpawner } from './storyboard-recurrence.js';
import { createNotePageSelect } from './storyboard-pages.js';
import { initializeMedia } from './storyboard-media.js';
import { initializeSelection } from './storyboard-selection.js';
import { initializePasswordReset } from './storyboard-password-reset.js';
import { initializeTrash } from './storyboard-trash.js';
import { initializeSettings } from './storyboard-settings.js';
initializePasswordReset();
const LS_USER = "sticky_storyboard_user_v1";
const PALETTE = ["#fff3a6", "#ffd6e7", "#c8f7dc", "#c9e7ff", "#ffe3b3", "#e6d7ff"];
const $ = function (id) { return document.getElementById(id); };
initializeTrash({ $, fetchOpts, loadBoard, isSignedIn: () => loggedIn || !!settings.token });
function uid() { return "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 9); }
const isServedSamesite = location.protocol === "http:" || location.protocol === "https:";
if (new URLSearchParams(location.search).has("embed"))
    document.body.classList.add("embed");
const settings = { server: "", token: "" };
let notes = [], deleted = [];
let pendingUserId = "";
const pendingStore = createPendingPersistence({
    getStorage: () => localStorage,
    getUserId: () => {
        if (pendingUserId) return pendingUserId;
        try { return localStorage.getItem(LS_USER) || ""; } catch { return ""; }
    },
    getSnapshot: () => ({ notes: notes, deleted: deleted, revision: editRevision, savedAt: new Date().toISOString() }),
    onError: () => setStatus("● Local save failed (browser storage unavailable) — changes may not survive a reload", true),
});
const { refreshTokenInfo } = initializeSettings({
    $, settings, apiBase, isMixedBlocked, safeJson, saveLocal, setStatus, syncNow, isServedSamesite,
    onLegacyConnect: (email) => {
        pendingUserId = email;
        pendingStore.setLoaded(true);
        pendingStore.setDirty(true);
    },
});
const uploadData = createMediaUploader({ fetchOpts, apiBase, safeJson });
initializeOnlineStatus({ isSignedIn: () => loggedIn || !!settings.token, readPending: readPendingForCurrentUser, onReconnect: () => { void syncNow(); }, setStatus });
function lastSyncMs() { try { return readLastSyncAt(localStorage); } catch { return null; } }
/* Offline-first rhythm: edits save locally at once; the server (backup) is
   synced on a daily cadence plus brief catch-ups at online moments --
   app load/reconnect with pending work, app close/hide, hourly due check. */
function catchUpSync(trigger) {
    if (!loggedIn || !shouldSyncOnTrigger(trigger, { pendingCount: pendingStore.dirty ? 1 : 0, lastSyncMs: lastSyncMs(), nowMs: Date.now(), online: navigator.onLine }))
        return;
    void syncNow();
}
setInterval(function () { catchUpSync("timer"); }, 60 * 60 * 1000);
document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") { saveLocal(); catchUpSync("pagehide"); } });
window.addEventListener("pagehide", function () { saveLocal(); catchUpSync("pagehide"); });
let detectedServerOrigin = "", serverMode = false, loggedIn = false;
function apiBase() {
    const b = location.origin;
    if (b)
        return b;
    return detectedServerOrigin || "";
}
function isMixedBlocked(b) {
    b = b || "";
    return location.protocol === "https:" && b.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(b);
}
function safeJson(r, base) {
    return r.text().then(function (t) {
        try {
            return JSON.parse(t);
        }
        catch (e) {
            throw new Error("Server at " + (base || apiBase() || location.origin) + " returned a web page instead of JSON - check the Server URL in Sync settings", { cause: e });
        }
    });
}
function detectServerOrigin() {
    if (!isServedSamesite)
        return Promise.resolve();
    const origin = location.origin.replace(/\/+$/, "");
    const configured = (settings.server || "").replace(/\/+$/, "");
    if (configured && configured !== origin)
        return Promise.resolve();
    return fetch(origin + "/api/me", { method: "GET", headers: { "Content-Type": "application/json" }, credentials: "include" })
        .then(function (r) {
        const ct = r.headers.get("content-type") || "";
        if (ct.indexOf("application/json") < 0) {
            if (configured === origin) {
                settings.server = "";
                saveLocal();
            }
            return;
        }
        detectedServerOrigin = origin;
        serverMode = true;
        return r.json().then(function (j) {
            if (r.ok && (j.data === 5 || j.data === 1 || j.data === 2) && j.user) {
                applySignedInUser(j.user);
                loggedIn = true;
                hideLogin();
            }
            else {
                showLogin();
            }
            return null;
        }).catch(function () { showLogin(); });
    })
        .catch(function () { });
}
function saveLocal() {
    // Persists a pending snapshot only when loaded && dirty (see
    // createPendingPersistence): the empty initial render can never clobber
    // a previous session's unsynced changes before loadBoard() merges them.
    pendingStore.save();
}
function readPendingForCurrentUser() { return pendingStore.read(); }
function setStatus(txt, err) { const el = $("syncStatus"); el.textContent = txt; el.className = err ? "err" : ""; }
function fetchOpts(body) {
    const o = { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, credentials: (apiBase() && apiBase() === location.origin) ? "include" : "omit" };
    if (settings.token)
        o.headers["X-Auth-Token"] = settings.token;
    if (body)
        o.body = JSON.stringify(body);
    return o;
}
/* ---------- rendering ---------- */
const board = $("boardInner");
const selection = initializeSelection(board);
const boardScale = initializeZoom(board, $("boardWrap"));
const { pickImageFor, cropImageFor, openLightbox, openDrawing, toggleVoice } = initializeMedia({ $, board, setStatus, addNote, render, scheduleSync, boardScale, getNote: (key) => notes.find((note) => note.client_key === key) });
function noteImgSrc(n) { return n.image_data || n.image_url || ""; }
const boardChrome = initializeBoardChrome({ $, getNotes: () => notes, board, boardWrap: $("boardWrap"), noteImgSrc, boardScale, setStatus, onImportBackup: (list) => { notes = list; deleted = []; render(); scheduleSync(); }, restoreNote: (n) => { notes.push(n); render(); scheduleSync(); }, restoreNoteText: (key, text) => { const n = notes.find(function (x) { return x.client_key === key; }); if (!n || n.locked) return false; n.text = text; render(); scheduleSync(); setTimeout(function () { const ta = document.querySelector('.note[data-key="' + key + '"] textarea'); if (ta) { ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch { /* ignore */ } } }, 0); return true; }, addTemplateNote: (tpl) => addNote(tpl), toggleTaskByKey: (key) => { const n = notes.find(function (x) { return x.client_key === key; }); if (!n || n.locked) return; const prevText = n.text || ""; n.text = toggleTaskText(prevText); render(); scheduleSync(); maybeSpawnRecurrenceOnBoard(n, prevText, n.text); }, onPagesChanged: () => render() });
const maybeSpawnRecurrenceOnBoard = createRecurrenceSpawner({ getNotes: () => notes, pushNote: (c) => notes.push(c), assignNotePage: (k, pg) => boardChrome.assignNotePage(k, pg), getNotePageId: (k) => boardChrome.getNotePageId(k), render: render, scheduleSync: scheduleSync, setStatus: setStatus, creationDate: creationDate, uid: uid });
function drawImgSrc(n) { return n.drawing_data || n.drawing_url || ""; }
function audioSrc(n) { return n.audio_data || n.audio_url || ""; }
function render() {
    board.querySelectorAll(".note").forEach(function (el) { el.remove(); });
    notes.forEach(function (n) { board.appendChild(noteEl(n)); });
    board.querySelectorAll('.note textarea').forEach(autoSizeTextarea);
    selection.restore();
    boardChrome.apply();
    saveLocal();
}
function noteEl(n) {
    const el = document.createElement("div");
    el.className = "note";
    el.dataset.key = n.client_key;
    el.style.left = n.x + "px";
    el.style.top = n.y + "px";
    el.style.width = (n.w || 232) + "px";
    el.style.background = n.color || PALETTE[0];
    el.style.zIndex = n.z || 1;
    if (n.locked)
        el.classList.add("locked");
    const head = document.createElement("div");
    head.className = "note-head";
    head.innerHTML = '<span class="grip" aria-hidden="true">⠿</span>';
    const colorBtn = iconButton("color", "Change colour", function (ev) { ev.stopPropagation(); cycleColor(n); });
    const delBtn = iconButton("trash", "Delete sticky", function (ev) { ev.stopPropagation(); if (boardChrome && boardChrome.trackChanges) boardChrome.trackChanges(); deleteNote(n); });
    const lockBtn = iconButton(n.locked ? "lock" : "unlock", n.locked ? "Unlock sticky" : "Lock sticky (prevents accidental edit/delete)", function (ev) { ev.stopPropagation(); toggleLock(n); });
    const dupBtn = iconButton("duplicate", "Duplicate sticky", function (ev) { ev.stopPropagation(); duplicateNote(n); });
    const archBtn = iconButton("archive", "Archive sticky (hide everywhere; restore from dashboard → Archived)", function (ev) { ev.stopPropagation(); if (boardChrome && boardChrome.trackChanges) boardChrome.trackChanges(); n.text = toggleArchivedText(n.text || ""); render(); scheduleSync(); setStatus("● Sticky archived — find it in the dashboard under Library → Archived"); });
    head.appendChild(colorBtn);
    head.appendChild(lockBtn);
    head.appendChild(dupBtn);
    head.appendChild(archBtn);
    head.appendChild(delBtn);
    el.appendChild(head);
    makeDraggable(el, head, n);
    const ta = document.createElement("textarea");
    ta.placeholder = "Write on this sticky…";
    ta.value = n.text || "";
    ta.dataset.noteKey = n.client_key;
    ta.setAttribute("aria-label", "Sticky text");
    if (n.locked)
        ta.readOnly = true;
    ta.style.textAlign = textAlign(n);
    ta.addEventListener("input", function () {
        if (n.locked)
            return;
        const prevText = n.text || "";
        n.text = ta.value;
        autoSizeTextarea(ta);
        saveLocal();
        scheduleSync();
        maybeSpawnRecurrenceOnBoard(n, prevText, n.text);
    });
    const body = document.createElement("div");
    body.className = "note-body position-" + textPosition(n) + " text-" + textAlign(n);
    const attachments = document.createElement("div");
    attachments.className = "note-attachments";
    body.appendChild(ta);
    el.appendChild(body);
    body.appendChild(attachments);
    const isrc = noteImgSrc(n);
    if (isrc) {
        const pv = document.createElement("div");
        pv.className = "preview";
        const im = document.createElement("img");
        im.src = isrc;
        im.alt = "sticky image";
        im.title = "Click to enlarge";
        im.addEventListener("click", function () { openLightbox(isrc); });
        pv.appendChild(im);
        pv.appendChild(iconButton("crop", "Crop image", function (ev) { ev.stopPropagation(); cropImageFor(n, "image"); }, { className: "preview-crop iconbtn" }));
        addRemoval(pv, n, "image", "Remove image");
        attachments.appendChild(pv);
    }
    const dsrc = drawImgSrc(n);
    if (dsrc) {
        const pv2 = document.createElement("div");
        pv2.className = "preview";
        const im2 = document.createElement("img");
        im2.src = dsrc;
        im2.alt = "drawing";
        im2.title = "Click to enlarge";
        im2.addEventListener("click", function () { openLightbox(dsrc); });
        pv2.appendChild(im2);
        pv2.appendChild(iconButton("crop", "Crop drawing", function (ev) { ev.stopPropagation(); cropImageFor(n, "drawing"); }, { className: "preview-crop iconbtn" }));
        addRemoval(pv2, n, "drawing", "Remove drawing");
        attachments.appendChild(pv2);
    }
    if (audioSrc(n)) {
        const pv3 = document.createElement("div");
        pv3.className = "preview";
        const au = document.createElement("audio");
        au.controls = true;
        au.src = audioSrc(n);
        pv3.appendChild(au);
        au.preload = "none";
        addRemoval(pv3, n, "audio", "Remove voice");
        el.appendChild(pv3);
    }
    const drow = document.createElement("div");
    drow.className = "note-date";
    drow.textContent = n.date ? "Created " + n.date : "Creation date unavailable";
    el.appendChild(drow);
    const foot = document.createElement("div");
    foot.className = "note-foot";
    const imageBtn = iconButton("image", "Add or replace image", function () { pickImageFor(n); });
    imageBtn.dataset.a = "image";
    const drawBtn = iconButton("draw", "Draw on sticky", function () { openDrawing(n); });
    drawBtn.dataset.a = "draw";
    const voiceBtn = iconButton("voice", "Record voice note", function () { toggleVoice(n, voiceBtn); });
    voiceBtn.dataset.a = "voice";
    foot.append(imageBtn, drawBtn, voiceBtn);
    foot.appendChild(createNoteLayoutTools(n, function () { render(); scheduleSync(); }, { withImage: Boolean(isrc || dsrc) }));
    if (boardChrome && boardChrome.getPagesState)
        foot.appendChild(createNotePageSelect(n, boardChrome.getPagesState(), function (pageId) { boardChrome.assignNotePage(n.client_key, pageId); }));
    if (n.locked)
        foot.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
    el.appendChild(foot);
    const rh = document.createElement("div");
    rh.className = "resize-handle";
    rh.textContent = "↘";
    rh.title = n.locked ? "Locked" : "Drag to resize width";
    makeResizable(el, rh, n);
    el.appendChild(rh);
    return el;
}
function cycleColor(n) {
    if (n.locked) {
        setStatus("🔒 Sticky is locked — unlock it to edit", true);
        return;
    }
    const i = PALETTE.indexOf(n.color);
    n.color = PALETTE[(i + 1) % PALETTE.length];
    render();
    scheduleSync();
}
function deleteNote(n) {
    if (n.locked) {
        setStatus("🔒 Sticky is locked — unlock it before deleting", true);
        return;
    }
    notes = notes.filter(function (x) { return x.client_key !== n.client_key; });
    deleted.push(n.client_key);
    render();
    scheduleSync();
}
function addRemoval(preview, note, kind, label) {
    const button = iconButton("close", label, function (ev) {
        ev.stopPropagation();
        if (removeAttachment(note, kind)) { render(); scheduleSync(); }
    }, { className: "remove-attachment iconbtn", disabled: !!note.locked });
    preview.appendChild(button);
}
function toggleLock(n) { n.locked = !n.locked; render(); scheduleSync(); setStatus(n.locked ? "🔒 Sticky locked" : "🔓 Sticky unlocked"); }
function duplicateNote(n) {
    const copy = addNote(duplicateFields(n));
    if (boardChrome && boardChrome.assignNotePage && boardChrome.getNotePageId) boardChrome.assignNotePage(copy.client_key, boardChrome.getNotePageId(n.client_key));
    setStatus("● Sticky duplicated — drag the copy into place");
    return copy;
}
function makeResizable(el, handle, n) {
    handle.addEventListener("pointerdown", function (ev) {
        if (n.locked)
            return;
        ev.preventDefault();
        ev.stopPropagation();
        const startX = ev.clientX, startW = n.w || 232;
        function mv(e2) { n.w = Math.max(160, Math.min(560, Math.round(startW + (e2.clientX - startX) / boardScale()))); el.style.width = n.w + "px"; autoSizeTextarea(el.querySelector("textarea")); }
        function up() { document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); saveLocal(); scheduleSync(); }
        document.addEventListener("pointermove", mv);
        document.addEventListener("pointerup", up);
    });
}
function addNote(extra) {
    const x = 60 + ((notes.length * 36) % 900), y = 70 + ((notes.length * 44) % 520);
    const n = Object.assign({ client_key: uid(), x: x, y: y, color: PALETTE[notes.length % PALETTE.length], text: "", w: 232, align: "left", valign: "top", date: creationDate(), date_show: true, locked: false,
        image_media_id: null, drawing_media_id: null, audio_media_id: null, image_url: null, drawing_url: null, audio_url: null,
        image_data: null, drawing_data: null, audio_data: null, audio_mime: null, z: notes.length + 2, title: "", version: 0, tags: [] }, extra || {});
    if (extra && extra.x != null) { n.x = extra.x; n.y = extra.y; }
    notes.push(n);
    if (boardChrome && boardChrome.assignNewNote) boardChrome.assignNewNote(n.client_key);
    render();
    scheduleSync();
    setTimeout(function () { const ta = document.querySelector('.note[data-key="' + n.client_key + '"] textarea'); if (ta) ta.focus(); }, 30);
    return n;
}
/* ---------- dragging ---------- */
function makeDraggable(el, handle, n) {
    handle.addEventListener("pointerdown", function (ev) {
        if (ev.target.closest("button"))
            return;
        if (n.locked)
            return;
        el.style.zIndex = 50;
        n.z = 50;
            const ox = ev.clientX - el.getBoundingClientRect().left;
        const oy = ev.clientY - el.getBoundingClientRect().top;
        function move(e2) {
            const r = board.getBoundingClientRect();
            n.x = Math.max(4, Math.round((e2.clientX - ox - r.left) / boardScale()));
            n.y = Math.max(4, Math.round((e2.clientY - oy - r.top) / boardScale()));
            el.style.left = n.x + "px";
            el.style.top = n.y + "px";
        }
        function up() {
            document.removeEventListener("pointermove", move);
            document.removeEventListener("pointerup", up);
            saveLocal();
            scheduleSync();
        }
        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", up);
    });
}
/* ---------- sync with the mobile/server app ---------- */
let syncBusy = false, editRevision = 0;
function loadBoard() {
    return fetch(location.origin + "/api/storyboard", fetchOpts()).then(function (r) { if (!r.ok)
    throw new Error("Could not load your board"); return r.json(); }).then(function (j) {
        const pending = readPendingForCurrentUser();
        const merged = mergePendingNotes(j.notes || [], pending);
        notes = merged.notes; deleted = merged.deleted;
        pendingStore.setLoaded(true);
        pendingStore.setDirty(!!(pending && (pending.notes.length || pending.deleted.length)));
        render();
        if (shouldSyncOnTrigger("load", { pendingCount: pendingStore.dirty ? 1 : 0, lastSyncMs: lastSyncMs(), nowMs: Date.now(), online: navigator.onLine })) { setStatus("● Syncing…"); void syncNow(); } else setStatus("● Board loaded ✓");
        return null;
    }).catch(function (e) {
        const pending = readPendingForCurrentUser();
        if (pending) {
            const merged = mergePendingNotes([], pending);
            notes = merged.notes; deleted = merged.deleted;
            pendingStore.setLoaded(true); pendingStore.setDirty(true); render();
            setStatus("● Offline copy restored — changes are saved on this device and will sync when the server is reachable", true);
        } else { pendingStore.setLoaded(true); pendingStore.setDirty(false); setStatus(e.message, true); }
        return null;
    });
}
function boardConflictNotice(count) {
    setStatus("● Conflict: " + count + " sticky changed elsewhere — the newer saved version was kept.", true);
}
function scheduleSync() { editRevision++; pendingStore.markDirty(); saveLocal(); setStatus("● Saved on this device ✓ — backs up daily/on reconnect (Sync now anytime)"); }
function absUrl(u) { if (!u)
    return u; return u.indexOf("http") == 0 ? u : (apiBase() + u); }
function syncNow() {
    if (!loggedIn)
        return Promise.resolve();
    const base = apiBase();
    if (!base) {
        setStatus("● Local only — set Server URL in ⚙️ Sync settings", true);
        return Promise.resolve();
    }
    if (isMixedBlocked(base)) {
        setStatus("● HTTPS app cannot call http:// server at " + base + " - set an HTTPS server URL (tunnel) in Sync settings, or use the board from your server/desktop app. Changes are not yet saved.", true);
        return Promise.resolve();
    }
    if (syncBusy)
        return Promise.resolve();
    syncBusy = true;
    const revision = editRevision;
    setStatus("● Syncing…");
    let chain = Promise.resolve();
    function queueUpload(n, dataField, idField, urlField, kind, fname) {
        chain = chain.then(function () {
            const uploadedData = n[dataField];
            return uploadData(uploadedData, kind, fname).then(function (id) {
                if (id && n[dataField] === uploadedData) {
                    n[idField] = id;
                    n[dataField] = null;
                    n[urlField] = null;
                }
                return null;
            });
        });
    }
    notes.forEach(function (n) {
        if (n.image_data)
            queueUpload(n, "image_data", "image_media_id", "image_url", "photo", "sticky-image.png");
        if (n.drawing_data)
            queueUpload(n, "drawing_data", "drawing_media_id", "drawing_url", "photo", "sticky-drawing.png");
        if (n.audio_data)
            queueUpload(n, "audio_data", "audio_media_id", "audio_url", "audio", "voice-note.webm");
    });
    return chain.then(function () {
        const payload = { deleted: deleted.slice(), notes: notes.map(function (n) {
                return { client_key: n.client_key, x: n.x, y: n.y, color: n.color, text: n.text,
                    w: n.w || 232, align: n.align || "left", valign: n.valign || "top", date: n.date || null, date_show: !!n.date_show, locked: !!n.locked,
                    image_media_id: n.image_media_id, drawing_media_id: n.drawing_media_id, audio_media_id: n.audio_media_id,
                    title: n.title || "", version: n.version || 0 };
            }) };
        return fetch(base + "/api/storyboard", fetchOpts(payload));
    }).then(function (r) {
        if (!r.ok)
            throw new Error("HTTP " + r.status + " from " + base);
        return safeJson(r, base);
    }).then(function (j) {
        if (revision !== editRevision) return null;
        // Stale saves were skipped server-side (optimistic concurrency);
        // the response below carries the newer server versions, so the
        // board adopts them — the user sees the kept-newest content.
        if (j.conflicts && j.conflicts.length) boardConflictNotice(j.conflicts.length);
        const serverNotes = (j.notes || []).map(function (sn) {
            sn.image_url = absUrl(sn.image_url);
            sn.drawing_url = absUrl(sn.drawing_url);
            sn.audio_url = absUrl(sn.audio_url);
            let local = null;
            notes.forEach(function (ln) { if (ln.client_key === sn.client_key)
                local = ln; });
            sn.image_data = (local && local.image_data && !sn.image_media_id) ? local.image_data : null;
            sn.drawing_data = (local && local.drawing_data && !sn.drawing_media_id) ? local.drawing_data : null;
            sn.audio_data = (local && local.audio_data && !sn.audio_media_id) ? local.audio_data : null;
            if (local && local.audio_data && !sn.audio_media_id)
                sn.audio_mime = local.audio_mime;
            return sn;
        });
        // keep any note created locally while sync was in flight
        const serverKeys = {};
        serverNotes.forEach(function (sn) { serverKeys[sn.client_key] = 1; });
        const fresh = notes.filter(function (n) { return !serverKeys[n.client_key] && !deleted.includes(n.client_key); });
        notes = serverNotes.concat(fresh);
        deleted = [];
        pendingStore.setLoaded(true);
        pendingStore.clear();
        render();
        const d = new Date();
        setStatus("● Synced ✓ " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + ":" + ("0" + d.getSeconds()).slice(-2));
        try { saveLastSyncAt(localStorage, Date.now()); } catch { /* daily timer retries sooner */ }
        return null;
    }).catch(function () {
        setStatus("● Sync failed — changes are saved locally on this device. Retry Sync now.", true);
    }).then(function () { syncBusy = false; if (revision !== editRevision) scheduleSync(); saveLocal(); return null; });
}
function applySignedInUser(user) {
    const uid = (user && user.id) || "";
    let prev = "";
    try {
        prev = localStorage.getItem(LS_USER) || "";
    }
    catch { /* Browser storage may be unavailable. */ }
    // Cached notes belong to one account; drop them when a different user signs in.
    if (prev && uid && prev !== uid) {
        notes = [];
        deleted = [];
        render();
    }
    if (uid) {
        pendingUserId = uid;
        try {
            localStorage.setItem(LS_USER, uid);
        }
        catch { /* Browser storage may be unavailable. */ }
    }
}
function showLogin() { $("loginOverlay").classList.add("open"); $("logoutBtn").style.display = "none"; $("loginPass").value = ""; $("loginError").textContent = ""; updatePinDots(); setTimeout(function () { const e = $("loginPass"); if (e)
    e.focus(); }, 50); }
function hideLogin() { $("loginOverlay").classList.remove("open"); if (serverMode)
    $("logoutBtn").style.display = ""; }
function updatePinDots() { const dots = $("pinDots"); if (!dots) return; const n = $("loginPass").value.length; const shown = Math.min(n, 24); let html = ""; for (let i = 0; i < shown; i++) html += "<span></span>"; if (n > 24) html += "<b>+" + (n - 24) + "</b>"; dots.innerHTML = html; }
function shakeLoginCard() { const card = $("loginForm"); if (!card) return; card.classList.remove("shake"); setTimeout(function () { card.classList.add("shake"); setTimeout(function () { card.classList.remove("shake"); }, 450); }, 20); }
$("loginPass").addEventListener("input", updatePinDots);
updatePinDots();
$("loginForm").querySelectorAll("[data-digit]").forEach(function (button) {
    button.addEventListener("click", function () {
        $("loginPass").value += button.dataset.digit;
        $("loginError").textContent = "";
        updatePinDots();
    });
});
$("keypadDelete").addEventListener("click", function () {
    $("loginPass").value = $("loginPass").value.slice(0, -1);
    $("loginError").textContent = "";
    updatePinDots();
});
$("passwordToggle").addEventListener("click", function () {
    const visible = $("loginPass").type === "password";
    $("loginPass").type = visible ? "text" : "password";
    $("passwordToggle").setAttribute("aria-pressed", String(visible));
    $("passwordToggle").setAttribute("aria-label", visible ? "Hide password" : "Show password");
});
$("loginForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    const pw = $("loginPass").value, errEl = $("loginError");
    errEl.className = "err";
    if ($("loginSubmit").disabled) return;
    $("loginSubmit").disabled = true;
    errEl.textContent = "Unlocking…";
    fetch(location.origin + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ pass: pw }) })
        .then(function (r) { return safeJson(r, location.origin); })
        .then(function (j) {
        if (j.data === 5) {
            applySignedInUser(j.user);
            serverMode = true;
            loggedIn = true;
            settings.token = "";
            saveLocal();
            hideLogin();
            $("loginPass").value = "";
            updatePinDots();
            setStatus("● Signed in as " + ((j.user && j.user.email) || "you") + " — loading…");
            return loadBoard();
        }
        else if (j.data === 2) {
            errEl.className = "err info";
            errEl.textContent = j.message || "Check your email for the confirmation link, then sign in.";
        }
        else {
            shakeLoginCard();
            errEl.textContent = j.error || "Could not unlock. Try again.";
        }
        return null;
    }).catch(function (e) { shakeLoginCard(); errEl.textContent = "Could not reach the server (" + e.message + ")."; }).finally(function () { $("loginSubmit").disabled = false; });
});
$("logoutBtn").addEventListener("click", function () {
    fetch(location.origin + "/api/auth/logout", { method: "POST", credentials: "include" }).catch(function () { }).then(function () {
        loggedIn = false;
        settings.token = "";
        pendingStore.setLoaded(false);
        pendingStore.setDirty(false);
        pendingUserId = "";
        notes = [];
        deleted = [];
        try {
            localStorage.removeItem(LS_USER);
        }
        catch { /* Browser storage may be unavailable. */ }
        render();
        saveLocal();
        showLogin();
        return null;
    }).catch(function () { setStatus("Could not sign out. Retry.", true); });
});
$("addBtn").addEventListener("click", function () { addNote(); });
/* ---------- init ---------- */
$("serverUrl").value = settings.server || "";
refreshTokenInfo();
render();
if (new URLSearchParams(location.search).get("auth") === "error") {
    setTimeout(function () { $("loginError").textContent = "That confirmation link is invalid or expired. Try signing in, or create a new account."; }, 400);
}
detectServerOrigin().then(function () {
    if (!settings.server && detectedServerOrigin)
        $("serverUrl").value = detectedServerOrigin;
    if (serverMode) {
        if (loggedIn) {
            return loadBoard();
        }
    }
    else if (settings.token || detectedServerOrigin)
        return syncNow();
    return null;
}).catch(function () { showLogin(); });
