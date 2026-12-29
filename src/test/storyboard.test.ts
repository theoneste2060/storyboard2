import { describe, it, expect } from 'vitest';
import { normalizeNote } from '../lib/storyboard';
describe('Imported storyboard rules', () => {
  it('attaches only media owned by the caller', () => {
    const note = normalizeNote({ client_key: 'test', image_media_id: 12, audio_media_id: 34 }, 'owner', new Set([12]));
    expect(note?.image_media_id).toBe(12);
    expect(note?.audio_media_id).toBeNull();
    expect(note?.user_id).toBe('owner');
  });
  it('preserves imported lock and alignment settings', () => {
    const note = normalizeNote({ client_key: 'test', locked: true, align: 'right', valign: 'bottom' }, 'owner', new Set());
    expect(note?.locked).toBe(true);
    expect(note?.align).toBe('right');
    expect(note?.valign).toBe('bottom');
  });
  it('rejects an impossible calendar date', () => {
    expect(normalizeNote({ client_key: 'test', date: '2026-02-30' }, 'owner', new Set())?.date).toBeNull();
  });
  it('round-trips side-by-side placement without changing text alignment', () => {
    const note = normalizeNote({ client_key: 'test', align: 'center', valign: 'right' }, 'owner', new Set());
    expect(note?.align).toBe('center');
    expect(note?.valign).toBe('right');
  });
});
