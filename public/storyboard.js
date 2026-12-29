import { creationDate, textPosition, setTextPosition, removeAttachment } from './storyboard-note-state.js';
import { initializeZoom } from './storyboard-zoom.js';
import { initializeMedia } from './storyboard-media.js';
import { initializeSelection } from './storyboard-selection.js';
import { initializePasswordReset } from './storyboard-password-reset.js';
initializePasswordReset();
const LS_USER = "sticky_storyboard_user_v1";
const PALETTE = ["#fff3a6", "#ffd6e7", "#c8f7dc", "#c9e7ff", "#ffe3b3", "#e6d7ff"];
const $ = function (id) { return document.getElementById(id); };
function uid() { return "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 9); }
const isServedSamesite = location.protocol === "http:" || location.protocol === "https:";
if (new URLSearchParams(location.search).has("embed"))
    document.body.classList.add("embed");
const settings = { server: "", token: "" };
let notes = [], deleted = [];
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
    // Edits stay in memory until saved to private Cloud storage.
}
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
const { pickImageFor, openLightbox, openDrawing, toggleVoice } = initializeMedia({ $, board, setStatus, addNote, render, scheduleSync, boardScale });
function noteImgSrc(n) { return n.image_data || n.image_url || ""; }
function drawImgSrc(n) { return n.drawing_data || n.drawing_url || ""; }
function audioSrc(n) { return n.audio_data || n.audio_url || ""; }
function render() {
    board.querySelectorAll(".note").forEach(function (el) { el.remove(); });
    notes.forEach(function (n) { board.appendChild(noteEl(n)); });
    selection.restore();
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
    head.innerHTML = '<span class="grip">⠿ drag</span>';
    const colorBtn = document.createElement("button");
    colorBtn.className = "iconbtn";
    colorBtn.title = "Change colour";
    colorBtn.setAttribute("aria-label", colorBtn.title);
    colorBtn.textContent = "🎨";
    colorBtn.addEventListener("click", function (ev) { ev.stopPropagation(); cycleColor(n); });
    const delBtn = document.createElement("button");
    delBtn.className = "iconbtn";
    delBtn.title = "Delete sticky";
    delBtn.setAttribute("aria-label", delBtn.title);
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", function (ev) { ev.stopPropagation(); deleteNote(n); });
    const lockBtn = document.createElement("button");
    lockBtn.className = "iconbtn";
    lockBtn.title = n.locked ? "Unlock sticky" : "Lock sticky (prevents accidental edit/delete)";
    lockBtn.setAttribute("aria-label", lockBtn.title);
    lockBtn.textContent = n.locked ? "🔒" : "🔓";
    lockBtn.addEventListener("click", function (ev) { ev.stopPropagation(); toggleLock(n); });
    head.appendChild(colorBtn);
    head.appendChild(lockBtn);
    head.appendChild(delBtn);
    el.appendChild(head);
    makeDraggable(el, head, n);
    const ta = document.createElement("textarea");
    ta.placeholder = "Write on this sticky…";
    ta.value = n.text || "";
    if (n.locked)
        ta.readOnly = true;
    ta.style.textAlign = "left";
    ta.addEventListener("input", function () { if (n.locked)
        return; n.text = ta.value; saveLocal(); scheduleSync(); });
    const body = document.createElement("div");
    body.className = "note-body position-" + textPosition(n);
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
    foot.innerHTML =
        '<button data-a="image">🖼️ Image</button>' +
            '<button data-a="draw">✏️ Draw</button>' +
            '<button data-a="voice">🎙️ Voice</button>' ;
    if (isrc || dsrc) {
        const choices = document.createElement("div");
        choices.className = "note-tools";
        choices.setAttribute("role", "group");
        choices.setAttribute("aria-label", "Text position");
        const label = document.createElement("span");
        label.textContent = "Text position";
        choices.appendChild(label);
        for (const [position, title] of [["left", "Left of image"], ["right", "Right of image"], ["above", "Above image"], ["below", "Below image"]]) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = title;
            button.setAttribute("aria-pressed", String(textPosition(n) === position));
            button.disabled = !!n.locked;
            button.addEventListener("click", function () {
                if (setTextPosition(n, position)) { render(); scheduleSync(); }
            });
            choices.appendChild(button);
        }
        foot.appendChild(choices);
    }
    foot.querySelectorAll("button[data-a]").forEach(function (b) {
        b.addEventListener("click", function () {
            if (b.dataset.a === "image")
                pickImageFor(n);
            else if (b.dataset.a === "draw")
                openDrawing(n);
            else
                toggleVoice(n, b);
        });
    });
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
    const button = document.createElement("button");
    button.type = "button";
    button.className = "remove-attachment";
    button.textContent = label;
    button.disabled = !!note.locked;
    button.addEventListener("click", function () {
        if (removeAttachment(note, kind)) { render(); scheduleSync(); }
    });
    preview.appendChild(button);
}
function toggleLock(n) {
    n.locked = !n.locked;
    render();
    scheduleSync();
    setStatus(n.locked ? "🔒 Sticky locked" : "🔓 Sticky unlocked");
}
function makeResizable(el, handle, n) {
    handle.addEventListener("pointerdown", function (ev) {
        if (n.locked)
            return;
        ev.preventDefault();
        ev.stopPropagation();
        const startX = ev.clientX, startW = n.w || 232;
        function mv(e2) { n.w = Math.max(160, Math.min(560, Math.round(startW + (e2.clientX - startX) / boardScale()))); el.style.width = n.w + "px"; }
        function up() { document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); saveLocal(); scheduleSync(); }
        document.addEventListener("pointermove", mv);
        document.addEventListener("pointerup", up);
    });
}
function addNote(extra) {
    const x = 60 + ((notes.length * 36) % 900), y = 70 + ((notes.length * 44) % 520);
    const n = Object.assign({ client_key: uid(), x: x, y: y, color: PALETTE[notes.length % PALETTE.length], text: "", w: 232, align: "center", valign: "top", date: creationDate(), date_show: true, locked: false,
        image_media_id: null, drawing_media_id: null, audio_media_id: null, image_url: null, drawing_url: null, audio_url: null,
        image_data: null, drawing_data: null, audio_data: null, audio_mime: null, z: notes.length + 2 }, extra || {});
    if (extra && extra.x != null) {
        n.x = extra.x;
        n.y = extra.y;
    }
    notes.push(n);
    render();
    scheduleSync();
    setTimeout(function () {
        const ta = document.querySelector('.note[data-key="' + n.client_key + '"] textarea');
        if (ta)
            ta.focus();
    }, 30);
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
let syncTimer = null, syncBusy = false, editRevision = 0;
function loadBoard() { return fetch(location.origin + "/api/storyboard", fetchOpts()).then(function (r) { if (!r.ok)
    throw new Error("Could not load your board"); return r.json(); }).then(function (j) { notes = j.notes || []; deleted = []; render(); setStatus("● Board loaded ✓"); return null; }).catch(function (e) { setStatus(e.message, true); }); }
function scheduleSync() { editRevision++; clearTimeout(syncTimer); syncTimer = setTimeout(function () { return syncNow(); }, 900); }
function absUrl(u) { if (!u)
    return u; return u.indexOf("http") == 0 ? u : (apiBase() + u); }
function dataUrlParts(d) {
    const m = /^data:([^,]+),([\s\S]*)$/.exec(d || "");
    if (!m)
        return null;
    const mime = m[1].split(";")[0] || "application/octet-stream";
    return { mime: mime, b64: m[2] };
}
function dataUrlToBlob(d) {
    const parts = dataUrlParts(d);
    if (!parts)
        return null;
    const bin = atob(parts.b64), len = bin.length, bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++)
        bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: parts.mime });
}
function uploadData(dataUrl, kind, filename) {
    const parts = dataUrlParts(dataUrl);
    if (!parts)
        return Promise.resolve(null);
    const blob = dataUrlToBlob(dataUrl);
    if (!blob)
        return Promise.resolve(null);
    return fetch(apiBase() + "/api/media/upload", fetchOpts({ kind: kind, filename: filename, mime: parts.mime, size: blob.size }))
        .then(function (r) { return safeJson(r); })
        .then(function (j) {
        if (!j || !j.media_id || !j.upload_url)
            return null;
        // Bytes go straight to Supabase Storage via the signed URL.
        return fetch(j.upload_url, { method: "PUT", headers: { "Content-Type": parts.mime }, body: blob })
            .then(function (u) { return u.ok ? (j.media_id || null) : null; })
            .catch(function () { return null; });
    });
}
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
                    image_media_id: n.image_media_id, drawing_media_id: n.drawing_media_id, audio_media_id: n.audio_media_id };
            }) };
        return fetch(base + "/api/storyboard", fetchOpts(payload));
    }).then(function (r) {
        if (!r.ok)
            throw new Error("HTTP " + r.status + " from " + base);
        return safeJson(r, base);
    }).then(function (j) {
        if (revision !== editRevision) return null;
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
        render();
        const d = new Date();
        setStatus("● Synced ✓ " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + ":" + ("0" + d.getSeconds()).slice(-2));
        return null;
    }).catch(function () {
        setStatus("● Sync failed — changes are not saved. Retry Sync now.", true);
    }).then(function () { syncBusy = false; if (revision !== editRevision) scheduleSync(); saveLocal(); return null; });
}
function connect() {
    settings.server = $("serverUrl").value.trim();
    const base = apiBase();
    if (!base) {
        alert("Enter the Server URL first (e.g. http://192.168.0.100:8000) — or open this page from the server itself.");
        return;
    }
    if (isMixedBlocked(base)) {
        alert("Browsers block HTTPS apps from calling http:// servers. Enter a public HTTPS address for your TrackGuard server (e.g. a Cloudflare Tunnel URL), or open this board from your server/desktop app on home Wi-Fi.");
        setStatus("● Server URL must be HTTPS for this hosted app - not connected", true);
        return;
    }
    const email = $("userEmail").value.trim(), pass = $("userPass").value;
    setStatus("● Connecting…");
    const sameOrigin = isServedSamesite && base === location.origin;
    fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: sameOrigin ? "include" : "omit",
        body: JSON.stringify({ email: email, pass: pass, want_token: true }) })
        .then(function (r) { return safeJson(r, base); })
        .then(function (j) {
        if (!(j.data === 1 || j.data === 2 || j.data === 5)) {
            setStatus("● Login failed (code " + j.data + ") — check user/password", true);
            return;
        }
        if (j.api_token) {
            settings.token = j.api_token;
        }
        saveLocal();
        refreshTokenInfo();
        setStatus("● Connected as " + email + " — syncing…");
        return syncNow();
    }).catch(function (e) { setStatus("● Cannot reach server at " + base + " (" + e.message + ")", true); });
}
function refreshTokenInfo() {
    $("tokenInfo").textContent = settings.token ? ("sync token: " + settings.token.slice(0, 8) + "… ✓") : "not connected";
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
        try {
            localStorage.setItem(LS_USER, uid);
        }
        catch { /* Browser storage may be unavailable. */ }
    }
}
function showLogin() { $("loginOverlay").classList.add("open"); $("logoutBtn").style.display = "none"; $("loginPass").value = ""; $("loginError").textContent = ""; setTimeout(function () { const e = $("loginPass"); if (e)
    e.focus(); }, 50); }
function hideLogin() { $("loginOverlay").classList.remove("open"); if (serverMode)
    $("logoutBtn").style.display = ""; }
$("loginForm").querySelectorAll("[data-digit]").forEach(function (button) {
    button.addEventListener("click", function () {
        $("loginPass").value += button.dataset.digit;
        $("loginError").textContent = "";
    });
});
$("keypadDelete").addEventListener("click", function () {
    $("loginPass").value = $("loginPass").value.slice(0, -1);
    $("loginError").textContent = "";
});
$("passwordToggle").addEventListener("click", function () {
    const visible = $("loginPass").type === "password";
    $("loginPass").type = visible ? "text" : "password";
    $("passwordToggle").setAttribute("aria-pressed", String(visible));
    $("passwordToggle").setAttribute("aria-label", visible ? "Hide password" : "Show password");
});
$("loginForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    const em = "theonestedev@gmail.com", pw = $("loginPass").value, errEl = $("loginError");
    errEl.className = "err";
    if ($("loginSubmit").disabled) return;
    $("loginSubmit").disabled = true;
    errEl.textContent = "Unlocking…";
    fetch(location.origin + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ email: em, pass: pw }) })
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
            setStatus("● Signed in as " + em + " — loading…");
            return loadBoard();
        }
        else if (j.data === 2) {
            errEl.className = "err info";
            errEl.textContent = j.message || "Check your email for the confirmation link, then sign in.";
        }
        else {
            errEl.textContent = j.error || "Could not unlock. Try again.";
        }
        return null;
    }).catch(function (e) { errEl.textContent = "Could not reach the server (" + e.message + ")."; }).finally(function () { $("loginSubmit").disabled = false; });
});
$("logoutBtn").addEventListener("click", function () {
    fetch(location.origin + "/api/auth/logout", { method: "POST", credentials: "include" }).catch(function () { }).then(function () {
        loggedIn = false;
        settings.token = "";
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
    }).catch(function () { setStatus("Could not log out. Retry.", true); });
});
$("connectBtn").addEventListener("click", connect);
$("disconnectBtn").addEventListener("click", function () { settings.token = ""; saveLocal(); refreshTokenInfo(); setStatus("● Local only — disconnected"); });
$("syncBtn").addEventListener("click", function () { settings.server = $("serverUrl").value.trim(); saveLocal(); syncNow().catch(function () { setStatus("Could not sync", true); }); });
$("settingsBtn").addEventListener("click", function () { $("settingsPanel").classList.toggle("open"); });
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
