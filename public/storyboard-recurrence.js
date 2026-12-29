// Completing a recurring task on the board spawns the next occurrence beside
// the completed sticky, on the same page -- the board twin of the dashboard's
// spawnNextOccurrence (src/lib/dashboard-create.ts). Freeform textarea edits
// are the board's completion path (Kanban/List cards jump to freeform), so
// storyboard.js calls this from its input handler; the spawn is deferred to
// a timeout so the in-progress edit never loses focus or caret.
import { recurrenceLabel, recurrenceSpawnForCompletion } from './storyboard-text-tools.js';

export function createRecurrenceSpawner(deps) {
    const { getNotes, pushNote, assignNotePage, getNotePageId, render, scheduleSync, setStatus, creationDate, uid } = deps;
    return function maybeSpawnRecurrenceOnBoard(source, prevText, newText) {
        const spawn = recurrenceSpawnForCompletion(prevText, newText, creationDate());
        if (!spawn)
            return;
        setTimeout(function () {
            const notes = getNotes();
            const current = notes.find(function (x) { return x.client_key === source.client_key; });
            if (!current || current.locked)
                return;
            const maxZ = notes.reduce(function (m, x) { return Math.max(m, x.z || 0); }, 0);
            const copy = Object.assign({}, current, { client_key: uid(), text: spawn.text, x: (current.x || 60) + (current.w || 232) + 24, y: (current.y || 70) + 24, z: maxZ + 2, date: creationDate(), image_media_id: null, drawing_media_id: null, audio_media_id: null, image_url: null, drawing_url: null, audio_url: null, image_data: null, drawing_data: null, audio_data: null, audio_mime: null });
            pushNote(copy);
            if (assignNotePage && getNotePageId)
                assignNotePage(copy.client_key, getNotePageId(current.client_key));
            render();
            scheduleSync();
            // Announce after the sync debounce settles (sync status would overwrite it).
            setTimeout(function () { setStatus("\u25cf Done \u2713 Next occurrence added for " + spawn.nextDue + " \u2014 repeats " + recurrenceLabel(spawn.recurrence) + " (same as dashboard)"); }, 1500);
            // The sync re-render replaces the note DOM ~1s later and drops focus;
            // refocus the completed sticky, retrying only while focus fell back to <body>.
            let attempts = 0;
            const tryFocus = function () {
                const ae = document.activeElement;
                if (!ae || ae.tagName === "BODY") {
                    const ta = document.querySelector('.note[data-key="' + current.client_key + '"] textarea');
                    if (ta) { ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch { /* ignore */ } }
                }
                attempts++;
                if (attempts < 25)
                    setTimeout(tryFocus, 120);
            };
            setTimeout(tryFocus, 0);
        }, 0);
    };
}
