import { describe, expect, it } from 'vitest';
import { formatTranscript } from '../../public/storyboard-whisper.js';

describe('Whisper transcript formatting', () => {
    it('collapses whitespace and trims', () => {
        expect(formatTranscript('  Hello   there,\n this  is\ta test.  ')).toBe('Hello there, this is a test.');
    });

    it('returns null for empty or non-string output', () => {
        expect(formatTranscript('')).toBeNull();
        expect(formatTranscript('   \n\t  ')).toBeNull();
        expect(formatTranscript(null)).toBeNull();
        expect(formatTranscript(undefined)).toBeNull();
        expect(formatTranscript(42)).toBeNull();
    });

    it('caps very long transcripts at the note text limit', () => {
        const long = 'word '.repeat(6000);
        const cleaned = formatTranscript(long);
        expect(cleaned.length).toBe(20000);
        expect(cleaned.startsWith('word word')).toBe(true);
    });

    it('keeps normal speech intact', () => {
        expect(formatTranscript('Call the Kilanja office on Friday about the permits.'))
            .toBe('Call the Kilanja office on Friday about the permits.');
    });
});
