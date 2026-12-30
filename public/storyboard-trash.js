// Trash / restore UI for soft-deleted stickies (Phase 1).
// Extracted from storyboard.js to keep that file under the 600-line limit
// (see AGENTS.md) following the same initialize* pattern as the media and
// password-reset modules. All board state is reached through deps.

export function trashTitle(n) {
    const first = (n.text || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean)[0];
    if (first)
        return first.length > 80 ? first.slice(0, 79) + "…" : first;
    if (n.image_media_id)
        return "Image sticky";
    if (n.drawing_media_id)
        return "Drawing sticky";
    if (n.audio_media_id)
        return "Voice sticky";
    return "Untitled sticky";
}

export function initializeTrash({ $, fetchOpts, loadBoard, isSignedIn }) {
    function restoreTrashNote(n, statusEl) {
        const payload = { client_key: n.client_key, x: n.x, y: n.y, color: n.color, text: n.text, w: n.w || 232, align: n.align || "left", valign: n.valign || "top", date: n.date || null, date_show: !!n.date_show, locked: !!n.locked, image_media_id: n.image_media_id || null, drawing_media_id: n.drawing_media_id || null, audio_media_id: n.audio_media_id || null, title: n.title || "" };
        return fetch(location.origin + "/api/storyboard", fetchOpts({ notes: [payload], deleted: [] }))
            .then(function (r) { if (!r.ok)
    throw new Error("HTTP " + r.status); return r.json(); })
            .then(function () {
            // Proper tags live outside the note row — re-assign them so a
            // restore brings the sticky back exactly as it was (best effort).
            const tags = Array.isArray(n.tags) ? n.tags : [];
            return Promise.all(tags.map(function (tag) {
                return fetch(location.origin + "/api/note-tags", fetchOpts({ client_key: n.client_key, tag: tag })).catch(function () { return null; });
            }));
        })
            .then(function () {
            statusEl.textContent = "Restored ✓ — it is back on your board.";
            return loadBoard();
        })
            .then(function () { loadTrash(); return null; })
            .catch(function () { statusEl.textContent = "Could not restore. Try again from the board."; });
    }
    function deleteForever(clientKeys, empty, statusEl) {
        return fetch(location.origin + "/api/trash/delete", fetchOpts({ client_keys: clientKeys, all: !!empty }))
            .then(function (r) { if (!r.ok)
    throw new Error("HTTP " + r.status); return r.json(); })
            .then(function () {
            statusEl.textContent = empty ? "Trash emptied ✓" : "Deleted forever ✓";
            loadTrash();
            return null;
        })
            .catch(function () { statusEl.textContent = "Could not delete forever. Try again."; });
    }
    function loadTrash() {
        const list = $("trashList"), statusEl = $("trashStatus");
        if (!isSignedIn()) {
            statusEl.textContent = "Sign in to view deleted stickies.";
            list.innerHTML = "";
            return;
        }
        statusEl.textContent = "Loading trash…";
        fetch(location.origin + "/api/trash", fetchOpts())
            .then(function (r) { if (!r.ok)
    throw new Error("HTTP " + r.status); return r.json(); })
            .then(function (j) {
            const items = j.notes || [];
            list.innerHTML = "";
            if (!items.length) {
                statusEl.textContent = "Trash is empty — deleted stickies land here and can be restored.";
                return null;
            }
            statusEl.textContent = items.length + " deleted stickie(s) — restore brings a sticky back to your board.";
            items.forEach(function (n) {
                const li = document.createElement("li");
                const info = document.createElement("span");
                info.className = "trash-title";
                const strong = document.createElement("strong");
                strong.textContent = trashTitle(n);
                const sub = document.createElement("span");
                sub.textContent = n.date ? "Deleted • created " + n.date : "Deleted sticky";
                info.appendChild(strong);
                info.appendChild(sub);
                const btn = document.createElement("button");
                btn.textContent = "Restore";
                btn.addEventListener("click", function () { void restoreTrashNote(n, statusEl); });
                const delBtn = document.createElement("button");
                delBtn.textContent = "Delete forever";
                delBtn.addEventListener("click", function () {
                    if (confirm("Delete \"" + trashTitle(n) + "\" forever? This cannot be undone — its files go too."))
                        void deleteForever([n.client_key], false, statusEl);
                });
                li.appendChild(info);
                li.appendChild(btn);
                li.appendChild(delBtn);
                list.appendChild(li);
            });
            return null;
        })
            .catch(function () { statusEl.textContent = "Could not load trash. Check your connection and try again."; });
    }
    const emptyBtn = $("trashEmptyBtn");
    if (emptyBtn)
        emptyBtn.addEventListener("click", function () {
            if (confirm("Empty the trash? Every deleted sticky is deleted forever — this cannot be undone."))
                void deleteForever([], true, $("trashStatus"));
        });
    $("trashBtn").addEventListener("click", function () { $("trashOverlay").classList.add("open"); loadTrash(); });
    // Sidebar Trash links here (/board#trash) — open straight into the trash.
    // Deferred past module init: initializeTrash runs before the board's
    // `loggedIn`/`settings` declarations finish evaluating, so even reading
    // isSignedIn() synchronously here throws a TDZ ReferenceError and aborts
    // board init. Poll (from a timer) until signed in, then load.
    const trashOverlay = $("trashOverlay");
    if (trashOverlay && location.hash === "#trash") {
        trashOverlay.classList.add("open");
        const openWhenReady = function (attempts) {
            if (isSignedIn()) {
                loadTrash();
                return;
            }
            if (attempts > 0)
                setTimeout(function () { openWhenReady(attempts - 1); }, 400);
        };
        setTimeout(function () { openWhenReady(25); }, 0);
    }
    $("trashCloseBtn").addEventListener("click", function () { $("trashOverlay").classList.remove("open"); });
    $("trashOverlay").addEventListener("click", function (ev) { if (ev.target === $("trashOverlay"))
    $("trashOverlay").classList.remove("open"); });
}
