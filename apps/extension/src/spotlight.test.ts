import { describe, expect, it } from 'vitest';
import { SPOTLIGHT_BOX_FRACTION, spotlightBox, spotlightDetection } from './spotlight';

describe('SPOTLIGHT_BOX_FRACTION', () => {
  it('is 8% of the frame width', () => {
    expect(SPOTLIGHT_BOX_FRACTION).toBe(0.08);
  });
});

describe('spotlightBox', () => {
  it('centres on the fingertip in the middle of the frame', () => {
    const box = spotlightBox(0.5, 0.5, 1280, 720);
    expect(box.x + box.width / 2).toBeCloseTo(640, 0);
    expect(box.y + box.height / 2).toBeCloseTo(360, 0);
  });

  it('clamps inside the frame at the corners', () => {
    const topLeft = spotlightBox(0, 0, 1280, 720);
    expect(topLeft.x).toBe(0);
    expect(topLeft.y).toBe(0);
    const bottomRight = spotlightBox(1, 1, 1280, 720);
    expect(bottomRight.x + bottomRight.width).toBeLessThanOrEqual(1280);
    expect(bottomRight.y + bottomRight.height).toBeLessThanOrEqual(720);
  });

  it('never makes a box smaller than 40 px', () => {
    const box = spotlightBox(0.5, 0.5, 200, 150);
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
  });
});

describe('spotlightDetection', () => {
  it('wraps the box as a detection with no keypoints', () => {
    const d = spotlightDetection(0.25, 0.75, 1280, 720);
    expect(d.keypoints).toEqual([]);
    expect(d.box.x + d.box.width / 2).toBeCloseTo(320, 0);
  });
});
