import { describe, expect, it } from 'vitest';
import { AutoFramer, DEFAULT_AUTO_FRAMER } from './auto-framer';
import type { Detection } from './types';

function face(x: number, y: number, w: number, h: number): Detection {
  return { box: { x, y, width: w, height: h, score: 0.9 }, keypoints: [] };
}

function run(f: AutoFramer, detections: Detection[], from: number, seconds: number) {
  let out = { x: 0, y: 0, width: 0, height: 0 };
  const frames = Math.round(seconds * 30);
  for (let i = 0; i < frames; i++) {
    out = f.update(detections, from + i / 30);
  }
  return out;
}

describe('AutoFramer', () => {
  it('converges on the centred window for a centred face', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    const out = run(f, [face(760, 340, 400, 400)], 0, 1);
    // Window is 80% of the frame: 1536 x 864, centred (192, 108).
    expect(out.width).toBeCloseTo(1536, 0);
    expect(out.height).toBeCloseTo(864, 0);
    expect(out.x).toBeCloseTo(192, 0);
    expect(out.y).toBeCloseTo(108, 0);
  });

  it('drops a NaN face and frames the valid one', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    const out = f.update([face(NaN, 340, 400, 400), face(760, 340, 400, 400)], 0);
    expect(Number.isFinite(out.x)).toBe(true);
    expect(out.width).toBeCloseTo(1536, 0);
  });

  it('treats a frame of only NaN faces as lost face', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    f.update([face(760, 340, 400, 400)], 0);
    const out = f.update([face(NaN, NaN, NaN, NaN)], 1);
    // Lost-face grace holds the last rect (500 ms), so it is still framed.
    expect(out.width).toBeCloseTo(1536, 0);
  });

  it('pans toward the union of two faces, capped at the max range', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    const out = run(f, [face(200, 300, 200, 200), face(1200, 300, 200, 200)], 0, 1);
    // Union centre (800, 400): x pans 64 past the dead zone, y pans 86.
    expect(out.width).toBeCloseTo(1536, 0);
    expect(out.height).toBeCloseTo(864, 0);
    expect(out.x).toBeCloseTo(128, 0);
    expect(out.y).toBeCloseTo(22, 0);
  });

  it('holds the last rect while the face stays lost', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    // Off-centre face, so holding is visibly different from centring.
    const held = run(f, [face(1200, 340, 400, 400)], 0, 1);
    expect(held.x).toBeCloseTo(384, 0);
    const still = run(f, [], 1, 0.3);
    expect(still.x).toBeCloseTo(384, 0);
    // Three seconds later the frame still has not drifted home.
    const later = run(f, [], 1.3, 3);
    expect(later.x).toBeCloseTo(384, 0);
    expect(later.y).toBeCloseTo(108, 0);
    expect(later.width).toBeCloseTo(1536, 0);
  });

  it('returns to the face when it reappears', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    run(f, [face(760, 340, 400, 400)], 0, 1);
    run(f, [], 1, 2);
    const back = run(f, [face(760, 340, 400, 400)], 3, 1);
    expect(back.width).toBeCloseTo(1536, 0);
  });

  it('reset snaps to the centred window', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    run(f, [face(760, 340, 400, 400)], 0, 1);
    f.reset();
    const out = f.update([], 1);
    expect(out).toEqual({ x: 192, y: 108, width: 1536, height: 864 });
  });

  it('keeps the output aspect on every frame while the face moves', () => {
    // The filter smooths x/y/width/height independently, so without
    // the re-fit the crop aspect drifts off 16:9 mid-move and the
    // compositor would stretch the picture.
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0.35 });
    const aspect = DEFAULT_AUTO_FRAMER.outputAspect;
    for (let i = 0; i < 60; i++) {
      const out = f.update([face(400 + i * 10, 340, 400, 400)], i / 30);
      expect(out.width / out.height).toBeCloseTo(aspect, 9);
    }
  });
});
