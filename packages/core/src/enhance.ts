// Enhancement controllers: pure-TS estimates and adjustments for the
// video quality pipeline. The WebGL2 compositor (extension) and the
// mobile renderer apply them; this module only computes the numbers,
// so it is unit-tested with exact values and shared by both platforms.
// Presets: Off (nothing), Auto (balanced), Low-light (strong denoise
// + exposure lift), Crisp (strong sharpen, light denoise).
import type { EnhancementPreset } from './types';

export interface LuminanceStats {
  mean: number; // 0..1
  std: number; // 0..1
}

/** Mean + standard deviation of a luma channel (0..255 bytes -> 0..1). */
export function luminanceStats(luma: Uint8Array): LuminanceStats {
  if (luma.length === 0) return { mean: 0, std: 0 };
  let sum = 0;
  for (let i = 0; i < luma.length; i++) sum += (luma[i] ?? 0) / 255;
  const mean = sum / luma.length;
  let variance = 0;
  for (let i = 0; i < luma.length; i++) {
    const d = (luma[i] ?? 0) / 255 - mean;
    variance += d * d;
  }
  return { mean, std: Math.sqrt(variance / luma.length) };
}

export interface ExposureAdjustment {
  /** Multiplicative gain, 0.5..2. */
  gain: number;
  /** Gamma, 0.5..2 (below 1 brightens shadows). */
  gamma: number;
}

/** Gain + gamma to pull the frame's mean luminance toward the target. */
export function exposureAdjustment(mean: number, target = 0.5): ExposureAdjustment {
  const m = Math.min(Math.max(mean, 0.01), 0.99);
  const gain = Math.min(Math.max(target / m, 0.5), 2);
  const gamma = Math.min(Math.max(Math.log(target) / Math.log(m), 0.5), 2);
  return { gain, gamma };
}

export interface RgbAverages {
  r: number;
  g: number;
  b: number;
}

/** Per-channel means of an RGB byte array (row-major, 3 bytes/pixel). */
export function averageRgb(rgb: Uint8Array): RgbAverages {
  const pixels = Math.floor(rgb.length / 3);
  if (pixels === 0) return { r: 0, g: 0, b: 0 };
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < pixels; i++) {
    r += rgb[i * 3] ?? 0;
    g += rgb[i * 3 + 1] ?? 0;
    b += rgb[i * 3 + 2] ?? 0;
  }
  return { r: r / pixels / 255, g: g / pixels / 255, b: b / pixels / 255 };
}

/** Gray-world white-balance gains: neutralise the cast, green stays 1. */
export function whiteBalanceGains(avg: RgbAverages): { r: number; g: number; b: number } {
  const gray = (avg.r + avg.g + avg.b) / 3;
  const clampGain = (v: number) => Math.min(Math.max(v, 0.5), 2);
  if (gray <= 0.001) return { r: 1, g: 1, b: 1 };
  return {
    r: clampGain(gray / Math.max(avg.r, 0.001)),
    g: clampGain(gray / Math.max(avg.g, 0.001)),
    b: clampGain(gray / Math.max(avg.b, 0.001)),
  };
}

/**
 * Rough noise estimate from a luma frame: the mean absolute difference
 * between horizontally adjacent pixels, halved. Flat areas give ~0;
 * sensor noise raises it. This is a cheap heuristic for choosing the
 * denoise strength, not a lab-grade measurement.
 */
export function estimateNoise(luma: Uint8Array, width: number): number {
  if (width < 2 || luma.length < 2) return 0;
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 1 < luma.length; i++) {
    if ((i + 1) % width === 0) continue; // row boundary
    sum += Math.abs((luma[i + 1] ?? 0) - (luma[i] ?? 0)) / 255;
    count++;
  }
  return count === 0 ? 0 : sum / count / 2;
}

export type NoiseLevel = 'low' | 'medium' | 'high';

export function noiseLevel(noise: number): NoiseLevel {
  if (noise < 0.01) return 'low';
  if (noise < 0.03) return 'medium';
  return 'high';
}

export interface EnhancementSettings {
  /** 0..1, temporal denoise strength. */
  denoise: number;
  /** 0..1, sharpen strength. */
  sharpen: number;
  /** Whether the exposure controller runs. */
  autoExposure: boolean;
  /** Whether white balance runs. */
  autoWhiteBalance: boolean;
}

export function presetSettings(preset: EnhancementPreset): EnhancementSettings {
  switch (preset) {
    case 'off':
      return { denoise: 0, sharpen: 0, autoExposure: false, autoWhiteBalance: false };
    case 'low-light':
      return { denoise: 0.8, sharpen: 0.2, autoExposure: true, autoWhiteBalance: true };
    case 'crisp':
      return { denoise: 0.3, sharpen: 0.8, autoExposure: true, autoWhiteBalance: true };
    case 'auto':
    default:
      return { denoise: 0.5, sharpen: 0.3, autoExposure: true, autoWhiteBalance: true };
  }
}
