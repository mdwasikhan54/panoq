import { describe, expect, it } from 'vitest';
import { cropTransform } from './crop-transform';

describe('cropTransform', () => {
  it('is the identity for a full-frame target', () => {
    expect(cropTransform({ x: 0, y: 0, width: 1, height: 1 }, 720, 1280)).toEqual({
      scale: 1,
      translateX: 0,
      translateY: 0,
    });
  });

  it('zooms 2x into a centred half-width target', () => {
    const t = cropTransform({ x: 0.25, y: 0, width: 0.5, height: 1 }, 720, 1280);
    expect(t.scale).toBe(2);
    expect(t.translateX).toBe(180);
    expect(t.translateY).toBe(0);
  });

  it('zooms by the tighter dimension (cover-fit)', () => {
    // Target is half the width but full height: width limits, scale 2.
    const wide = cropTransform({ x: 0, y: 0, width: 0.5, height: 1 }, 720, 1280);
    expect(wide.scale).toBe(2);
    // Target is full width but half the height: height limits, scale 2.
    const tall = cropTransform({ x: 0, y: 0.25, width: 1, height: 0.5 }, 720, 1280);
    expect(tall.scale).toBe(2);
    expect(tall.translateY).toBe(320);
  });

  it('never divides by zero on a degenerate target', () => {
    const t = cropTransform({ x: 0, y: 0, width: 0, height: 0 }, 720, 1280);
    expect(Number.isFinite(t.scale)).toBe(true);
    expect(t.scale).toBeGreaterThan(0);
  });
});
