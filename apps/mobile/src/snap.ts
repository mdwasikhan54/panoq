// Mobile snap vanish (JS side): the SnapDetector watches the hand
// landmarks for a snap, and the BackgroundPlate owns the timing for
// the plate capture. The mask, the colours and the particle drawing
// live in the preview — this class is only the state machines.
import { BackgroundPlate, SnapDetector, tipDistance } from '@panoq/core';
import type { MobileGestureResult } from './hands-plugin';

export class MobileSnap {
  private detector = new SnapDetector();
  private plate = new BackgroundPlate();

  /** Feed one gesture poll's results. Returns 'triggered' on a snap. */
  update(results: MobileGestureResult[], now: number): 'triggered' | 'idle' {
    for (const r of results) {
      const thumb = r.landmarks[4];
      const index = r.landmarks[8];
      if (!thumb || !index) continue;
      if (this.detector.update(tipDistance(thumb, index), now) === 'triggered') {
        return 'triggered';
      }
    }
    return 'idle';
  }

  /** Feed one frame's face presence. True when the plate should be captured. */
  updatePresence(facePresent: boolean, now: number): boolean {
    return this.plate.update(facePresent, now);
  }

  get plateReady(): boolean {
    return this.plate.ready;
  }
}
