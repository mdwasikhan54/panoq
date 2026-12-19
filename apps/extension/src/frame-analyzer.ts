// Frame analyzer: measures the live frame so the enhancement passes can
// adapt. A tiny 64x36 readback (not the full frame) feeds the core
// controllers — luminance, RGB averages, noise — and the result is
// smoothed with an EMA so the picture never flickers when the light
// changes. The analysis itself needs a DOM canvas, so it is not
// unit-tested; enhancementForFrame (pure) is.
import {
  averageRgb,
  estimateNoise,
  exposureAdjustment,
  luminanceStats,
  noiseLevel,
  presetSettings,
  whiteBalanceGains,
  type EnhancementPreset,
} from '@panoq/core';
import type { EnhancementParams } from './webgl-compositor';

export interface FrameAnalysis {
  mean: number;
  std: number;
  rgb: { r: number; g: number; b: number };
  noise: number;
}

let readbackCanvas: HTMLCanvasElement | null = null;

/** Measure a video frame from a 64x36 readback. Returns null if unreadable. */
export function analyzeFrame(video: HTMLVideoElement): FrameAnalysis | null {
  try {
    if (!readbackCanvas) readbackCanvas = document.createElement('canvas');
    readbackCanvas.width = 64;
    readbackCanvas.height = 36;
    const ctx = readbackCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, 64, 36);
    const data = ctx.getImageData(0, 0, 64, 36).data;
    const pixels = data.length / 4;
    const luma = new Uint8Array(pixels);
    const rgb = new Uint8Array(pixels * 3);
    for (let i = 0; i < pixels; i++) {
      const r = data[i * 4] ?? 0;
      const g = data[i * 4 + 1] ?? 0;
      const b = data[i * 4 + 2] ?? 0;
      luma[i] = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      rgb[i * 3] = r;
      rgb[i * 3 + 1] = g;
      rgb[i * 3 + 2] = b;
    }
    const { mean, std } = luminanceStats(luma);
    return { mean, std, rgb: averageRgb(rgb), noise: estimateNoise(luma, 64) };
  } catch {
    return null;
  }
}

/** Preset + measured frame -> full shader values. */
export function enhancementForFrame(preset: EnhancementPreset, analysis: FrameAnalysis | null): EnhancementParams {
  const s = presetSettings(preset);
  if (!analysis) {
    return { gain: 1, gamma: 1, whiteBalance: [1, 1, 1], denoise: s.denoise, sharpen: s.sharpen };
  }
  const exposure = s.autoExposure ? exposureAdjustment(analysis.mean) : { gain: 1, gamma: 1 };
  const wb = s.autoWhiteBalance ? whiteBalanceGains(analysis.rgb) : { r: 1, g: 1, b: 1 };
  // Denoise follows the measured noise, capped by the preset's ceiling,
  // with a floor of half the preset so the picture never goes raw.
  const measured = noiseLevel(analysis.noise) === 'high' ? 0.8 : noiseLevel(analysis.noise) === 'medium' ? 0.5 : 0.2;
  return {
    gain: exposure.gain,
    gamma: exposure.gamma,
    whiteBalance: [wb.r, wb.g, wb.b],
    denoise: Math.max(s.denoise * 0.5, Math.min(s.denoise, measured)),
    sharpen: s.sharpen,
  };
}

/** EMA smoothing for enhancement values, so a passing shadow does not
 *  make the picture breathe. Alpha 0.1 = slow, 1 = instant. */
export function smoothEnhancement(prev: EnhancementParams, next: EnhancementParams, alpha = 0.1): EnhancementParams {
  const mix = (a: number, b: number) => a + (b - a) * alpha;
  return {
    gain: mix(prev.gain, next.gain),
    gamma: mix(prev.gamma, next.gamma),
    whiteBalance: [
      mix(prev.whiteBalance[0], next.whiteBalance[0]),
      mix(prev.whiteBalance[1], next.whiteBalance[1]),
      mix(prev.whiteBalance[2], next.whiteBalance[2]),
    ],
    denoise: mix(prev.denoise, next.denoise),
    sharpen: mix(prev.sharpen, next.sharpen),
  };
}
