import { describe, expect, it } from 'vitest';
import {
  averageRgb,
  estimateNoise,
  exposureAdjustment,
  luminanceStats,
  noiseLevel,
  presetSettings,
  whiteBalanceGains,
} from './enhance';

describe('luminanceStats', () => {
  it('returns 0 for an empty frame and the level for a flat frame', () => {
    expect(luminanceStats(new Uint8Array(0))).toEqual({ mean: 0, std: 0 });
    expect(luminanceStats(new Uint8Array(100).fill(128))).toEqual({
      mean: expect.closeTo(128 / 255, 4),
      std: expect.closeTo(0, 10),
    });
  });

  it('measures spread on a half-black half-white frame', () => {
    const luma = new Uint8Array(100);
    luma.fill(255, 50);
    const s = luminanceStats(luma);
    expect(s.mean).toBeCloseTo(0.5, 4);
    expect(s.std).toBeCloseTo(0.5, 4);
  });
});

describe('exposureAdjustment', () => {
  it('leaves a balanced frame alone', () => {
    const a = exposureAdjustment(0.5);
    expect(a.gain).toBeCloseTo(1, 4);
    expect(a.gamma).toBeCloseTo(1, 4);
  });

  it('lifts a dark frame and tames a bright one', () => {
    const dark = exposureAdjustment(0.2);
    expect(dark.gain).toBeGreaterThan(1);
    expect(dark.gamma).toBeLessThan(1);
    const bright = exposureAdjustment(0.8);
    expect(bright.gain).toBeLessThan(1);
    expect(bright.gamma).toBeGreaterThan(1);
  });

  it('clamps to the 0.5..2 range', () => {
    expect(exposureAdjustment(0.01).gain).toBe(2);
    expect(exposureAdjustment(0.99).gain).toBeLessThanOrEqual(0.51);
    expect(exposureAdjustment(0.99).gain).toBeGreaterThanOrEqual(0.5);
  });
});

describe('averageRgb + whiteBalanceGains', () => {
  it('neutralises a warm cast', () => {
    const avg = averageRgb(new Uint8Array([200, 150, 100, 200, 150, 100]));
    expect(avg.r).toBeCloseTo(200 / 255, 4);
    const gains = whiteBalanceGains(avg);
    expect(gains.r).toBeLessThan(1); // warm: pull red down
    expect(gains.b).toBeGreaterThan(1); // pull blue up
    expect(gains.g).toBeCloseTo(1, 4); // green is the reference
  });

  it('returns 1s for black', () => {
    expect(whiteBalanceGains({ r: 0, g: 0, b: 0 })).toEqual({ r: 1, g: 1, b: 1 });
  });
});

describe('estimateNoise + noiseLevel', () => {
  it('is ~0 on a flat frame and high on alternating pixels', () => {
    const flat = new Uint8Array(100).fill(128);
    expect(estimateNoise(flat, 10)).toBeCloseTo(0, 6);
    expect(noiseLevel(estimateNoise(flat, 10))).toBe('low');
    const noisy = new Uint8Array(100);
    for (let i = 0; i < 100; i++) noisy[i] = i % 2 === 0 ? 0 : 255;
    const n = estimateNoise(noisy, 10);
    expect(n).toBeGreaterThan(0.1);
    expect(noiseLevel(n)).toBe('high');
  });
});

describe('presetSettings', () => {
  it('off disables everything, low-light denoises hardest, crisp sharpens hardest', () => {
    expect(presetSettings('off')).toEqual({ denoise: 0, sharpen: 0, autoExposure: false, autoWhiteBalance: false });
    expect(presetSettings('low-light').denoise).toBe(0.8);
    expect(presetSettings('crisp').sharpen).toBe(0.8);
    expect(presetSettings('auto').denoise).toBe(0.5);
  });
});
