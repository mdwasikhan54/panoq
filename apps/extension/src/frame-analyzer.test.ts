import { describe, expect, it } from 'vitest';
import { enhancementForFrame, smoothEnhancement, type FrameAnalysis } from './frame-analyzer';
import { DEFAULT_ENHANCEMENT } from './webgl-compositor';

const darkFrame: FrameAnalysis = { mean: 0.2, std: 0.1, rgb: { r: 0.2, g: 0.2, b: 0.2 }, noise: 0.005 };
const warmFrame: FrameAnalysis = { mean: 0.5, std: 0.15, rgb: { r: 0.7, g: 0.5, b: 0.3 }, noise: 0.04 };

describe('enhancementForFrame', () => {
  it('off stays neutral even on a dark frame', () => {
    const p = enhancementForFrame('off', darkFrame);
    expect(p.gain).toBe(1);
    expect(p.gamma).toBe(1);
    expect(p.whiteBalance).toEqual([1, 1, 1]);
    expect(p.denoise).toBe(0);
    expect(p.sharpen).toBe(0);
  });

  it('lifts a dark frame on auto', () => {
    const p = enhancementForFrame('auto', darkFrame);
    expect(p.gain).toBeGreaterThan(1);
    expect(p.gamma).toBeLessThan(1); // brightens shadows
  });

  it('corrects a warm cast on auto', () => {
    const p = enhancementForFrame('auto', warmFrame);
    // Warm frame: red too high, blue too low -> blue gain above red gain.
    expect(p.whiteBalance[2]).toBeGreaterThan(p.whiteBalance[0]);
    expect(p.whiteBalance[1]).toBeCloseTo(1, 1);
  });

  it('denoise follows measured noise on auto', () => {
    // Low noise -> light denoise; high noise -> strong denoise.
    expect(enhancementForFrame('auto', darkFrame).denoise).toBeLessThan(
      enhancementForFrame('auto', warmFrame).denoise,
    );
  });

  it('falls back to preset values with no analysis', () => {
    const p = enhancementForFrame('crisp', null);
    expect(p).toEqual({ gain: 1, gamma: 1, whiteBalance: [1, 1, 1], denoise: 0.3, sharpen: 0.8 });
  });
});

describe('smoothEnhancement', () => {
  it('moves a tenth of the way by default', () => {
    const next = { ...DEFAULT_ENHANCEMENT, gain: 2, denoise: 1 };
    const smoothed = smoothEnhancement(DEFAULT_ENHANCEMENT, next);
    expect(smoothed.gain).toBeCloseTo(1.1, 10);
    expect(smoothed.denoise).toBeCloseTo(0.1, 10);
    expect(smoothed.sharpen).toBe(0);
  });

  it('alpha 1 jumps straight to the new value', () => {
    const next = { ...DEFAULT_ENHANCEMENT, gain: 2 };
    expect(smoothEnhancement(DEFAULT_ENHANCEMENT, next, 1).gain).toBe(2);
  });
});
