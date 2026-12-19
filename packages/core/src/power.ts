// Low-power mode: the face-only profile. Hand gestures are the most
// expensive part of the pipeline (the gesture model + its poll), so
// low-power turns them off entirely, halves face detection, segments
// the background half as often, and caps the output at 480p. The
// call itself is never at risk — framing keeps running, just cheaper.
// Pure functions, so the same profile drives the extension and the
// mobile preview.
export interface PowerProfile {
  /** Face detection cadence (ms). */
  detectIntervalMs: number;
  /** Hand-gesture poll cadence (ms). Unused when hands are off. */
  gestureIntervalMs: number;
  /** Background-effect segment cadence (ms). */
  backgroundSegmentMs: number;
  /** Tallest output (px). */
  maxOutputHeight: number;
  /** Whether the hand models run at all. */
  handsEnabled: boolean;
}

export const FULL_POWER: PowerProfile = {
  detectIntervalMs: 100,
  gestureIntervalMs: 200,
  backgroundSegmentMs: 500,
  maxOutputHeight: 720,
  handsEnabled: true,
};

export const LOW_POWER: PowerProfile = {
  detectIntervalMs: 200,
  gestureIntervalMs: 400,
  backgroundSegmentMs: 1000,
  maxOutputHeight: 480,
  handsEnabled: false,
};

export function powerProfile(lowPower: boolean): PowerProfile {
  return lowPower ? LOW_POWER : FULL_POWER;
}
