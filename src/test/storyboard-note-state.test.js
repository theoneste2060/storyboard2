import { describe, expect, it } from 'vitest';
import { creationDate, removeAttachment, setTextPosition, textPosition } from '../../public/storyboard-note-state.js';

describe('Note controls', () => {
    it('defaults to the local creation day', () => {
        expect(creationDate(new Date(2026, 11, 26, 23, 30))).toBe('2026-12-26');
    });
    for (const position of ['left', 'right', 'above', 'below']) {
        it('persists text position ' + position + ' through existing note fields', () => {
            const note = {};
            expect(setTextPosition(note, position)).toBe(true);
            expect(textPosition(JSON.parse(JSON.stringify(note)))).toBe(position);
        });
    }
    for (const kind of ['image', 'drawing', 'audio']) {
        it('removes all references for ' + kind + ' without deleting other attachments', () => {
            const note = { text: 'Keep my text', image_media_id: 1, drawing_media_id: 2, audio_media_id: 3,
                [kind + '_data']: 'pending upload', [kind + '_url']: '/media', audio_mime: 'audio/webm' };
            expect(removeAttachment(note, kind)).toBe(true);
            expect(note[kind + '_data']).toBeNull();
            expect(note[kind + '_url']).toBeNull();
            expect(note[kind + '_media_id']).toBeNull();
            expect(note.text).toBe('Keep my text');
            if (kind !== 'image') expect(note.image_media_id).toBe(1);
            if (kind === 'audio') expect(note.audio_mime).toBeNull();
        });
    }
    it('prevents layout changes and attachment removal on locked notes', () => {
        const note = { locked: true, align: 'left', valign: 'middle', image_media_id: 12 };
        expect(setTextPosition(note, 'below')).toBe(false);
        expect(textPosition(note)).toBe('left');
        expect(removeAttachment(note, 'image')).toBe(false);
        expect(note.image_media_id).toBe(12);
    });
});