// LookAwayDetector: presence state with hysteresis. BlazeFace gives a
// box, not head pose, so "looking away" is read as the face leaving
// the frame — turned fully away, walked off, or the camera covered.
// A brief loss (a fast turn, a blink of the detector) must not mute
// the call, so away needs a sustained absence; coming back is fast,
// so the video returns the moment the face is seen again.
export interface LookAwayConfig {
  /** ms of continuous absence before the user counts as away. */
  awayAfterMs: number;
  /** ms of continuous presence before the user counts as back. */
  backAfterMs: number;
}

export const LOOK_AWAY_CONFIG: LookAwayConfig = {
  awayAfterMs: 2000,
  backAfterMs: 300,
};

export type PresenceState = 'present' | 'away';

export class LookAwayDetector {
  private state: PresenceState = 'present';
  private absentSince = -Infinity;
  private presentSince = -Infinity;

  constructor(private config: LookAwayConfig = LOOK_AWAY_CONFIG) {}

  get current(): PresenceState {
    return this.state;
  }

  /** Feed one frame's face presence. `now` is ms. Returns the state. */
  update(facePresent: boolean, now: number): PresenceState {
    if (this.state === 'present') {
      if (facePresent) {
        this.absentSince = -Infinity;
      } else {
        if (this.absentSince === -Infinity) this.absentSince = now;
        if (now - this.absentSince >= this.config.awayAfterMs) {
          this.state = 'away';
          this.presentSince = -Infinity;
        }
      }
    } else {
      if (!facePresent) {
        this.presentSince = -Infinity;
      } else {
        if (this.presentSince === -Infinity) this.presentSince = now;
        if (now - this.presentSince >= this.config.backAfterMs) {
          this.state = 'present';
          this.absentSince = -Infinity;
        }
      }
    }
    return this.state;
  }

  reset(): void {
    this.state = 'present';
    this.absentSince = -Infinity;
    this.presentSince = -Infinity;
  }
}
