// Mobile gesture wiring: the Kotlin plugin's results feed the core
// machines — the same thresholds as the extension (thumbs-up hold
// 400 ms / cooldown 3 s, wave 3 reversals, palm/point PresenceHold).
// The snap gesture is NOT wired here: it needs the person mask, which
// needs the segmenter plugin (next commit).
import {
  DEFAULT_GESTURE_CONFIGS,
  GestureMachine,
  PresenceHold,
  WaveDetector,
} from '@panoq/core';
import type { MobileGestureResult } from './hands-plugin';
import type { NormalizedRect } from './crop-transform';

export interface MobileGestureEvents {
  /** Show the thumbs-up reaction this poll. */
  thumbsUp: boolean;
  /** Recenter the frame (wave). */
  wave: boolean;
  /** The shield is active right now (palm held up). */
  palmShield: boolean;
  /** Fingertip position, normalised 0..1, while pointing. */
  spotlight: { x: number; y: number } | null;
}

/** Half-size of the synthetic spotlight box, as a fraction of frame width. */
export const SPOTLIGHT_BOX_FRACTION = 0.08;

/**
 * The synthetic target rect around a normalised fingertip position —
 * the extension's spotlightBox math, in normalised coordinates.
 */
export function spotlightTarget(
  fx: number,
  fy: number,
  frameWidth: number,
  frameHeight: number,
): NormalizedRect {
  const halfPx = Math.max(20, frameWidth * SPOTLIGHT_BOX_FRACTION);
  const halfW = halfPx / frameWidth;
  const halfH = halfPx / frameHeight;
  const x = Math.max(0, Math.min(1 - halfW * 2, fx - halfW));
  const y = Math.max(0, Math.min(1 - halfH * 2, fy - halfH));
  return { x, y, width: halfW * 2, height: halfH * 2 };
}

export class MobileGestures {
  private thumbsUp = new GestureMachine({
    kind: 'thumbs-up',
    ...DEFAULT_GESTURE_CONFIGS['thumbs-up'],
  });
  private wave = new WaveDetector();
  private palm = new PresenceHold({ activateAfterMs: 300, deactivateAfterMs: 300 });
  private point = new PresenceHold({ activateAfterMs: 200, deactivateAfterMs: 300 });
  private spotlight: { x: number; y: number } | null = null;

  update(results: MobileGestureResult[], now: number): MobileGestureEvents {
    const find = (category: string) => results.find((r) => r.category === category);
    const thumbs = find('Thumb_Up');
    const thumbsUp =
      this.thumbsUp.update(thumbs !== undefined, thumbs?.score ?? 0, now) === 'triggered';

    let wave = false;
    for (const r of results) {
      const wrist = r.landmarks[0];
      if (wrist && this.wave.update(wrist.x, now) === 'triggered') wave = true;
    }

    const palm = find('Open_Palm');
    const palmShield = this.palm.update(palm !== undefined && (palm.score ?? 0) >= 0.7, now);

    const point = find('Pointing_Up');
    const tip = point?.landmarks[8];
    const active = this.point.update(point !== undefined && (point.score ?? 0) >= 0.7, now);
    this.spotlight = active && tip ? { x: tip.x, y: tip.y } : null;

    return { thumbsUp, wave, palmShield, spotlight: this.spotlight };
  }
}
