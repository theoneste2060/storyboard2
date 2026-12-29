// Kanban drag & drop: drag a task card onto Done to check it off, onto
// To do to reopen it -- through the same toggle path (and recurring-task
// spawner) as the checkmark buttons. The Notes column deliberately accepts
// no drops: dropping a task there must never silently strip its task marker,
// and plain notes are not draggable onto task columns either.
function clearDragClasses() {
    document.querySelectorAll(".kb-col.drop-target").forEach(function (el) { el.classList.remove("drop-target"); });
    document.querySelectorAll(".kb-card.dragging").forEach(function (el) { el.classList.remove("dragging"); });
}

export function createKanbanDrag({ getNotes, parseTask, onToggleTask }) {
    let draggedKey = null;
    function makeDraggable(card, note) {
        const task = parseTask(note);
        if (!task || note.locked || typeof onToggleTask !== "function")
            return;
        card.draggable = true;
        card.addEventListener("dragstart", function (ev) {
            draggedKey = note.client_key;
            card.classList.add("dragging");
            if (ev.dataTransfer) { ev.dataTransfer.setData("text/plain", note.client_key); ev.dataTransfer.effectAllowed = "move"; }
        });
        card.addEventListener("dragend", function () { card.classList.remove("dragging"); draggedKey = null; clearDragClasses(); });
    }
    function attachDropTarget(section, col) {
        if (!col || col.id === "notes" || typeof onToggleTask !== "function")
            return;
        const wantDone = col.id === "done";
        section.addEventListener("dragover", function (ev) {
            if (!draggedKey)
                return;
            ev.preventDefault();
            section.classList.add("drop-target");
            if (ev.dataTransfer)
                ev.dataTransfer.dropEffect = "move";
        });
        section.addEventListener("dragleave", function (ev) {
            if (ev.relatedTarget && section.contains(ev.relatedTarget))
                return;
            section.classList.remove("drop-target");
        });
        section.addEventListener("drop", function (ev) {
            ev.preventDefault();
            const key = draggedKey;
            draggedKey = null;
            section.classList.remove("drop-target");
            clearDragClasses();
            if (!key)
                return;
            const note = (getNotes() || []).find(function (n) { return n.client_key === key; });
            const task = note ? parseTask(note) : null;
            if (task && task.done !== wantDone)
                onToggleTask(key);
        });
    }
    return { makeDraggable: makeDraggable, attachDropTarget: attachDropTarget };
}
