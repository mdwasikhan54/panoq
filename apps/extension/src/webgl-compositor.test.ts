import { describe, expect, it } from 'vitest';
import { computeUVRect, DEFAULT_COMPOSITOR, isWebGL2Supported } from './webgl-compositor';

describe('computeUVRect', () => {
  it('maps the full frame to the whole texture', () => {
    expect(computeUVRect({ x: 0, y: 0, width: 1920, height: 1080 }, 1920, 1080)).toEqual([0, 0, 1, 1]);
  });

  it('flips V for a crop rect', () => {
    // Crop: x 480..1440, y 270..810 in a 1920x1080 frame.
    // u: 0.25..0.75. v: bottom edge y=810 -> 1-810/1080=0.25; top edge y=270 -> 1-270/1080=0.75.
    expect(computeUVRect({ x: 480, y: 270, width: 960, height: 540 }, 1920, 1080)).toEqual([0.25, 0.25, 0.75, 0.75]);
  });
});

describe('isWebGL2Supported', () => {
  it('returns false without a DOM', () => {
    expect(isWebGL2Supported()).toBe(false);
  });
});

describe('DEFAULT_COMPOSITOR', () => {
  it('outputs 720p with sharpen off', () => {
    expect(DEFAULT_COMPOSITOR).toEqual({ outputWidth: 1280, outputHeight: 720, sharpen: false });
  });
});
