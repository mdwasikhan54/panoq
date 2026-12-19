import { describe, expect, it } from 'vitest';
import {
  clampRectToFrame,
  computeTargetRect,
  DEFAULT_FRAMING,
  expandRect,
  fitAspect,
  smoothRect,
  unionBox,
  type Rect,
} from './framing';

const frame = { width: 1920, height: 1080 };

describe('unionBox', () => {
  it('returns null with no faces', () => {
    expect(unionBox([])).toBeNull();
  });

  it('unions two boxes', () => {
    const u = unionBox([
      { x: 100, y: 100, width: 200, height: 200, score: 0.9 },
      { x: 400, y: 150, width: 100, height: 100, score: 0.8 },
    ]);
    expect(u).toEqual({ x: 100, y: 100, width: 400, height: 200 });
  });
});

describe('expandRect / fitAspect / clampRectToFrame', () => {
  it('expands around the centre', () => {
    expect(expandRect({ x: 100, y: 100, width: 200, height: 100 }, 2)).toEqual({
      x: 0,
      y: 50,
      width: 400,
      height: 200,
    });
  });

  it('fits a tall rect to 16:9 by widening', () => {
    expect(fitAspect({ x: 100, y: 100, width: 100, height: 200 }, 16 / 9)).toEqual({
      x: 100 - (200 * (16 / 9) - 100) / 2,
      y: 100,
      width: 200 * (16 / 9),
      height: 200,
    });
  });

  it('clamps a rect overflowing the frame', () => {
    expect(clampRectToFrame({ x: -50, y: 900, width: 2000, height: 400 }, frame)).toEqual({
      x: 0,
      y: 680,
      width: 1920,
      height: 400,
    });
  });
});

describe('computeTargetRect', () => {
  it('returns the whole frame with no face', () => {
    expect(computeTargetRect(frame, null, DEFAULT_FRAMING)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  });

  it('pads the face, fits 16:9 and stays in frame', () => {
    const face: Rect = { x: 760, y: 340, width: 400, height: 400 };
    const r = computeTargetRect(frame, face, DEFAULT_FRAMING);
    // Padded 400 -> 560 square; fitted to 16:9 -> 995.5 x 560; centred on the face centre (960, 540).
    expect(r.width).toBeCloseTo(995.56, 1);
    expect(r.height).toBeCloseTo(560, 1);
    expect(r.x).toBeCloseTo(960 - 995.56 / 2, 1);
    expect(r.y).toBeCloseTo(540 - 280, 1);
  });

  it('zoom tightens the crop', () => {
    const face: Rect = { x: 760, y: 340, width: 400, height: 400 };
    const wide = computeTargetRect(frame, face, DEFAULT_FRAMING);
    const tight = computeTargetRect(frame, face, { ...DEFAULT_FRAMING, zoom: 2 });
    expect(tight.width).toBeLessThan(wide.width);
    expect(tight.height).toBeLessThan(wide.height);
  });

  it('keeps 16:9 for a face at the frame edge', () => {
    // The padded + fitted rect overflows the right edge; shrinking
    // must preserve the aspect, not squash the width.
    const face: Rect = { x: 1700, y: 340, width: 200, height: 400 };
    const r = computeTargetRect(frame, face, DEFAULT_FRAMING);
    expect(r.width / r.height).toBeCloseTo(16 / 9, 9);
    expect(r.x + r.width).toBeLessThanOrEqual(1920);
  });
});

describe('smoothRect', () => {
  it('snaps with smoothing 0 and freezes with smoothing 1', () => {
    const prev: Rect = { x: 0, y: 0, width: 1920, height: 1080 };
    const target: Rect = { x: 100, y: 100, width: 500, height: 500 };
    expect(smoothRect(prev, target, 0)).toEqual(target);
    expect(smoothRect(prev, target, 1)).toEqual(prev);
  });

  it('moves halfway with smoothing 0.5', () => {
    const prev: Rect = { x: 0, y: 0, width: 100, height: 100 };
    const target: Rect = { x: 100, y: 100, width: 200, height: 200 };
    expect(smoothRect(prev, target, 0.5)).toEqual({ x: 50, y: 50, width: 150, height: 150 });
  });
});
