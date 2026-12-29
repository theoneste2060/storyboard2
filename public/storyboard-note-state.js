export function creationDate(now = new Date()) {
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}
export function textPosition(note) {
    if (note.valign === 'middle' && (note.align === 'left' || note.align === 'right')) return note.align;
    return note.valign === 'bottom' ? 'below' : 'above';
}
export function setTextPosition(note, position) {
    if (note.locked || !['left', 'right', 'above', 'below'].includes(position)) return false;
    note.align = position === 'left' || position === 'right' ? position : 'center';
    note.valign = position === 'left' || position === 'right' ? 'middle' : position === 'below' ? 'bottom' : 'top';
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
