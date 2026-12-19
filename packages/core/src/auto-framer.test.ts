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
  it('converges on a single face', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    const out = run(f, [face(760, 340, 400, 400)], 0, 1);
    // Target: padded 560 square fitted to 16:9 -> ~995.6 x 560, centred (960, 540).
    expect(out.width).toBeCloseTo(995.56, 0);
    expect(out.height).toBeCloseTo(560, 0);
    expect(out.x).toBeCloseTo(960 - 995.56 / 2, 0);
    expect(out.y).toBeCloseTo(260, 0);
  });

  it('drops a NaN face and frames the valid one', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    const out = f.update([face(NaN, 340, 400, 400), face(760, 340, 400, 400)], 0);
    expect(Number.isFinite(out.x)).toBe(true);
    expect(out.width).toBeCloseTo(995.56, 0);
  });

  it('treats a frame of only NaN faces as lost face', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    f.update([face(760, 340, 400, 400)], 0);
    const out = f.update([face(NaN, NaN, NaN, NaN)], 1);
    // Lost-face grace holds the last rect (500 ms), so it is still framed.
    expect(out.width).toBeCloseTo(995.56, 0);
  });

  it('frames the union of two faces', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    const out = run(f, [face(200, 300, 200, 200), face(1200, 300, 200, 200)], 0, 1);
    // Union spans 200..1400 x 300..500; padded and fitted, it is much wider than one face.
    expect(out.width).toBeGreaterThan(1200);
    expect(out.x).toBeLessThan(200);
  });

  it('holds the last rect through the grace period, then eases to full frame', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    run(f, [face(760, 340, 400, 400)], 0, 1);
    const held = run(f, [], 1, 0.3);
    expect(held.width).toBeCloseTo(995.56, 0);
    const eased = run(f, [], 1.3, 2);
    expect(eased.width).toBeCloseTo(1920, 0);
    expect(eased.height).toBeCloseTo(1080, 0);
    expect(eased.x).toBeCloseTo(0, 0);
    expect(eased.y).toBeCloseTo(0, 0);
  });

  it('returns to the face when it reappears', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    run(f, [face(760, 340, 400, 400)], 0, 1);
    run(f, [], 1, 2);
    const back = run(f, [face(760, 340, 400, 400)], 3, 1);
    expect(back.width).toBeCloseTo(995.56, 0);
  });

  it('reset snaps to the full frame', () => {
    const f = new AutoFramer({ ...DEFAULT_AUTO_FRAMER, smoothing: 0 });
    run(f, [face(760, 340, 400, 400)], 0, 1);
    f.reset();
    const out = f.update([], 1);
    expect(out).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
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
