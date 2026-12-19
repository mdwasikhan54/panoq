import { describe, expect, it } from 'vitest';
import { MobileGestures, spotlightTarget } from './gestures';
import type { MobileGestureResult } from './hands-plugin';

function result(category: string, score: number, landmarks: Array<[number, number, number]> = []): MobileGestureResult {
  return {
    category,
    score,
    handedness: 'Right',
    landmarks: landmarks.map(([x, y, z]) => ({ x, y, z })),
  };
}

describe('spotlightTarget', () => {
  it('centres a 16%-of-width box on the fingertip', () => {
    const t = spotlightTarget(0.5, 0.5, 720, 1280);
    expect(t.width).toBeCloseTo(0.16, 6);
    expect(t.x).toBeCloseTo(0.42, 6);
    expect(t.y).toBeCloseTo(0.5 - (0.16 * 720) / 1280 / 2, 6);
  });

  it('clamps inside the frame', () => {
    const t = spotlightTarget(0.99, 0.99, 720, 1280);
    expect(t.x + t.width).toBeLessThanOrEqual(1);
    expect(t.y + t.height).toBeLessThanOrEqual(1);
  });
});

describe('MobileGestures', () => {
  it('fires thumbs-up after a 400 ms hold', () => {
    const g = new MobileGestures();
    expect(g.update([result('Thumb_Up', 0.9)], 1000).thumbsUp).toBe(false);
    expect(g.update([result('Thumb_Up', 0.9)], 1400).thumbsUp).toBe(true);
  });

  it('does not fire thumbs-up on a weak score', () => {
    const g = new MobileGestures();
    expect(g.update([result('Thumb_Up', 0.5)], 1000).thumbsUp).toBe(false);
    expect(g.update([result('Thumb_Up', 0.5)], 2000).thumbsUp).toBe(false);
  });

  it('fires wave on three wrist reversals', () => {
    const g = new MobileGestures();
    const wave = (x: number, now: number) =>
      g.update([result('Open_Palm', 0.9, [[x, 0.5, 0]])], now).wave;
    expect(wave(0.3, 1000)).toBe(false);
    expect(wave(0.6, 1100)).toBe(false);
    expect(wave(0.3, 1200)).toBe(false);
    expect(wave(0.6, 1300)).toBe(false);
    expect(wave(0.3, 1400)).toBe(true);
  });

  it('holds the palm shield while the palm is up, drops it after', () => {
    const g = new MobileGestures();
    expect(g.update([result('Open_Palm', 0.9)], 1000).palmShield).toBe(false);
    expect(g.update([result('Open_Palm', 0.9)], 1300).palmShield).toBe(true);
    expect(g.update([], 1400).palmShield).toBe(true);
    expect(g.update([], 1800).palmShield).toBe(false);
  });

  it('tracks the spotlight fingertip while pointing', () => {
    const g = new MobileGestures();
    const tip: Array<[number, number, number]> = Array.from({ length: 9 }, () => [0.5, 0.5, 0] as [number, number, number]);
    tip[8] = [0.7, 0.3, 0];
    expect(g.update([result('Pointing_Up', 0.9, tip)], 1000).spotlight).toBeNull();
    const held = g.update([result('Pointing_Up', 0.9, tip)], 1200);
    expect(held.spotlight).toEqual({ x: 0.7, y: 0.3 });
    expect(g.update([], 2000).spotlight).toBeNull();
  });
});
