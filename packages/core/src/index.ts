// @panoq/core — shared pure-TypeScript core: crop math, smoothing,
// gesture state machines and the vision message protocol. No DOM, no
// network, no platform APIs — the same code runs in the extension,
// the mobile app and tests.
export * from './audio';
export * from './cards';
export * from './look-away';
export * from './presence-hold';
export * from './auto-framer';
export * from './effects';
export * from './enhance';
export * from './framing';
export * from './gestures';
export * from './one-euro';
export * from './storage';
export * from './types';
export * from './vision-protocol';
export * from './wave';
export * from './snap-particles';
export * from './snap-detector';
export * from './background-plate';
export * from './power';

export const PANOQ_VERSION = '1.0.2';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
