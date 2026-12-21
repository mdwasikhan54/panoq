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
  it('returns the centred window with no face', () => {
    // Window is 80% of the frame (panRange 0.10 each side): 1536 x 864, centred.
    expect(computeTargetRect(frame, null, DEFAULT_FRAMING)).toEqual({
      x: 192,
      y: 108,
      width: 1536,
      height: 864,
    });
  });

  it('holds the centred window for a centred face', () => {
    const face: Rect = { x: 760, y: 340, width: 400, height: 400 };
    expect(computeTargetRect(frame, face, DEFAULT_FRAMING)).toEqual({
      x: 192,
      y: 108,
      width: 1536,
      height: 864,
    });
  });

  it('stays still inside the dead zone, pans past it, stops at the max range', () => {
    // Dead zone is half the pan range: 96 px each way. Face centre
    // 1050 = 90 px right of frame centre: inside it, no pan at all.
    const near: Rect = { x: 850, y: 340, width: 400, height: 400 };
    expect(computeTargetRect(frame, near, DEFAULT_FRAMING)).toEqual({
      x: 192,
      y: 108,
      width: 1536,
      height: 864,
    });
    // Face centre 1152 = 192 px right: 96 px past the dead zone, pans 96.
    const past: Rect = { x: 952, y: 340, width: 400, height: 400 };
    expect(computeTargetRect(frame, past, DEFAULT_FRAMING)).toEqual({
      x: 288,
      y: 108,
      width: 1536,
      height: 864,
    });
    // Face centre 1400 = 440 px right: clamped to the 192 px max pan.
    const far: Rect = { x: 1200, y: 340, width: 400, height: 400 };
    const capped = computeTargetRect(frame, far, DEFAULT_FRAMING);
    expect(capped).toEqual({ x: 384, y: 108, width: 1536, height: 864 });
    expect(capped.x + capped.width).toBeLessThanOrEqual(1920);
  });

  it('pans left and up the same way', () => {
    // Centre (700, 300): 260 left and 240 up — x pans 164 (dead 96),
    // y hits the 108 px cap.
    const face: Rect = { x: 500, y: 100, width: 400, height: 400 };
    expect(computeTargetRect(frame, face, DEFAULT_FRAMING)).toEqual({
      x: 28,
      y: 0,
      width: 1536,
      height: 864,
    });
  });

  it('zoom shrinks the window but the pan cap stays in frame units', () => {
    const face: Rect = { x: 760, y: 340, width: 400, height: 400 };
    const wide = computeTargetRect(frame, face, DEFAULT_FRAMING);
    const tight = computeTargetRect(frame, face, { ...DEFAULT_FRAMING, zoom: 2 });
    expect(tight.width).toBeLessThan(wide.width);
    expect(tight.width).toBeCloseTo(768, 0);
    expect(tight.height).toBeCloseTo(432, 0);
    expect(tight.x).toBeCloseTo(960 - 384, 0);
    expect(tight.y).toBeCloseTo(540 - 216, 0);
  });

  it('panRange 0 is the full frame and never moves', () => {
    const face: Rect = { x: 1500, y: 100, width: 400, height: 400 };
    expect(computeTargetRect(frame, face, { ...DEFAULT_FRAMING, panRange: 0 })).toEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    });
  });

  it('keeps 16:9 for a face at the frame edge', () => {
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
