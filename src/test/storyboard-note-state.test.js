import { describe, expect, it } from 'vitest';
import { creationDate, duplicateFields, removeAttachment, setTextAlign, setTextPosition, textAlign, textPosition } from '../../public/storyboard-note-state.js';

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

describe('Text alignment and image layout', () => {
    it('keeps horizontal text alignment independent from side-by-side placement', () => {
        const note = { align: 'left', valign: 'top' };
        expect(setTextAlign(note, 'center')).toBe(true);
        expect(setTextPosition(note, 'right')).toBe(true);
        expect(textAlign(note)).toBe('center');
        expect(textPosition(note)).toBe('right');
        expect(note).toMatchObject({ align: 'center', valign: 'right' });
    });
    it('migrates a legacy side-by-side record without losing its position', () => {
        const note = { align: 'left', valign: 'middle' };
        expect(textAlign(note)).toBe('left');
        expect(setTextAlign(note, 'right')).toBe(true);
        expect(note).toMatchObject({ align: 'right', valign: 'left' });
        expect(textPosition(note)).toBe('left');
        expect(textAlign({ align: 'right', valign: 'middle' })).toBe('left');
    });
    it('does not change alignment or placement on a locked sticky', () => {
        const note = { locked: true, align: 'left', valign: 'top' };
        expect(setTextAlign(note, 'right')).toBe(false);
        expect(setTextPosition(note, 'below')).toBe(false);
        expect(note).toMatchObject({ align: 'left', valign: 'top' });
    });
});

describe('Duplicate sticky fields', () => {
    it('offsets the copy and keeps content, colour and media references', () => {
        const fields = duplicateFields({
            x: 100, y: 50, w: 300, align: 'right', valign: 'bottom', color: '#ffd6e7',
            text: 'Copy me', date: '2026-12-29', date_show: true, locked: true,
            image_media_id: 7, drawing_media_id: null, audio_media_id: 9,
            image_data: 'data:image/png;base64,old', audio_data: 'data:audio/webm;base64,old', audio_mime: 'audio/webm',
        });
        expect(fields).toMatchObject({
            x: 124, y: 74, w: 300, align: 'right', valign: 'bottom', color: '#ffd6e7',
            text: 'Copy me', date: '2026-12-29', date_show: true, locked: false,
            image_media_id: 7, audio_media_id: 9,
            // Already-uploaded attachments are shared by media id, not re-uploaded.
            image_data: null, audio_data: null, audio_mime: null,
        });
    });

    it('carries not-yet-uploaded attachments so the copy keeps them', () => {
        const fields = duplicateFields({
            x: 10, y: 20, image_media_id: null, image_data: 'data:image/png;base64,new',
        });
        expect(fields.image_data).toBe('data:image/png;base64,new');
        expect(fields.x).toBe(34);
        expect(fields.y).toBe(44);
    });
});
