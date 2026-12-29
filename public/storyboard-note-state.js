export function creationDate(now = new Date()) {
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}

/** Horizontal text alignment is stored in the existing notes.align column. */
export function textAlign(note) {
    // Legacy side-by-side records always rendered their text on the left.
    if (note && note.valign === 'middle' && (note.align === 'left' || note.align === 'right')) return 'left';
    return note && ['left', 'center', 'right'].includes(note.align) ? note.align : 'left';
}

/**
 * Text/image relationship is stored in notes.valign. New side-by-side notes
 * use valign=left/right, leaving align free for independent text alignment.
 * The old valign=middle + align=left/right combination is still understood so
 * existing boards keep their layout until the owner changes a control.
 */
export function textPosition(note) {
    if (!note) return 'above';
    if (note.valign === 'left' || note.valign === 'right') return note.valign;
    if (note.valign === 'middle' && (note.align === 'left' || note.align === 'right')) return note.align;
    return note.valign === 'bottom' ? 'below' : 'above';
}

function migrateLegacySidePosition(note) {
    if (note.valign === 'middle' && (note.align === 'left' || note.align === 'right')) {
        note.valign = note.align;
        note.align = 'left';
    }
}

export function setTextPosition(note, position) {
    if (note.locked || !['left', 'right', 'above', 'below'].includes(position)) return false;
    migrateLegacySidePosition(note);
    note.valign = position === 'left' || position === 'right' ? position : position === 'below' ? 'bottom' : 'top';
    return true;
}

export function setTextAlign(note, alignment) {
    if (note.locked || !['left', 'center', 'right'].includes(alignment)) return false;
    // Convert an old side-by-side record before changing its text alignment;
    // otherwise align=center would accidentally make it an above-image note.
    migrateLegacySidePosition(note);
    note.align = alignment;
    return true;
}

export function removeAttachment(note, kind) {
    if (note.locked || !['image', 'drawing', 'audio'].includes(kind)) return false;
    note[kind + '_data'] = null;
    note[kind + '_url'] = null;
    note[kind + '_media_id'] = null;
    if (kind === 'audio') note.audio_mime = null;
    return true;
}

export function duplicateFields(note) {
    // Copy of a sticky's content for `addNote`. Attachments already uploaded
    // (media id present) are shared by reference; not-yet-uploaded data URLs
    // are copied so the duplicate uploads its own copy on sync. The copy is
    // never locked: locking the original must not block making a working copy.
    return {
        x: (Number(note.x) || 60) + 24,
        y: (Number(note.y) || 70) + 24,
        w: note.w || 232,
        align: textAlign(note),
        valign: note.valign || 'top',
        color: note.color || '#fff3a6',
        text: note.text || '',
        date: note.date || null,
        date_show: !!note.date_show,
        locked: false,
        image_media_id: note.image_media_id || null,
        drawing_media_id: note.drawing_media_id || null,
        audio_media_id: note.audio_media_id || null,
        image_data: note.image_media_id ? null : (note.image_data || null),
        drawing_data: note.drawing_media_id ? null : (note.drawing_data || null),
        audio_data: note.audio_media_id ? null : (note.audio_data || null),
        audio_mime: note.audio_media_id ? null : (note.audio_mime || null),
    };
}
