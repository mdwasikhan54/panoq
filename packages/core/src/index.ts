// @panoq/core - shared pure-TypeScript core (no DOM, no network).
// Spike commit 1: scaffold only. Crop math, smoothing and gesture
// state machines land in Stage B (commits 6-12).
export const PANOQ_VERSION = '0.1.0';

/** Clamp a number into [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
