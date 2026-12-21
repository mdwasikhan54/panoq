// Spotlight: point at the screen and the frame goes where you point.
// The fingertip (landmark 8, normalised) becomes a small synthetic
// face box, so the AutoFramer pans toward it (up to the max pan range)
// with its normal smoothing — no framer changes, and the frame eases
// back to the face when the finger lowers. The box is clamped inside
// the frame.
import type { Detection, Rect } from '@panoq/core';

/** Half-size of the synthetic box, as a fraction of the frame width. */
export const SPOTLIGHT_BOX_FRACTION = 0.08;

/** The synthetic detection box around a normalised fingertip position. */
export function spotlightBox(fx: number, fy: number, frameWidth: number, frameHeight: number): Rect {
  const half = Math.max(20, frameWidth * SPOTLIGHT_BOX_FRACTION);
  const cx = fx * frameWidth;
  const cy = fy * frameHeight;
  const x = Math.max(0, Math.min(frameWidth - half * 2, cx - half));
  const y = Math.max(0, Math.min(frameHeight - half * 2, cy - half));
  return { x, y, width: half * 2, height: half * 2 };
}

export function spotlightDetection(
  fx: number,
  fy: number,
  frameWidth: number,
  frameHeight: number,
): Detection {
  return { box: { ...spotlightBox(fx, fy, frameWidth, frameHeight), score: 1 }, keypoints: [] };
}
