import { describe, expect, it } from 'vitest';
import { constrainCropRect } from '../../public/storyboard-crop.js';

describe('Image crop boundaries', () => {
    it('keeps a crop rectangle inside the source image', () => {
        expect(constrainCropRect({ x: -20, y: 30, w: 500, h: 200 }, 400, 300)).toEqual({
            x: 0,
            y: 30,
            w: 400,
            h: 200,
        });
    });
    it('preserves a usable minimum size on small images', () => {
        expect(constrainCropRect({ x: 0, y: 0, w: 0, h: 0 }, 20, 20, 24)).toEqual({
            x: 0,
            y: 0,
            w: 20,
            h: 20,
        });
    });
    it('clamps a moved rectangle to the bottom-right edge', () => {
        expect(constrainCropRect({ x: 350, y: 280, w: 100, h: 80 }, 400, 300)).toEqual({
            x: 300,
            y: 220,
            w: 100,
            h: 80,
        });
    });
});
