// LookAwayDetector: presence state with hysteresis. BlazeFace gives a
// box, not head pose, so "looking away" is read as the face leaving
// the frame — turned fully away, walked off, or the camera covered.
// A brief loss (a fast turn, a blink of the detector) must not mute
// the call, so away needs a sustained absence; coming back is fast,
// so the video returns the moment the face is seen again.
// Built on PresenceHold: "away" is the hold active while the face is
// ABSENT, so the arguments are inverted (present = face seen).
import { PresenceHold } from './presence-hold';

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
  private hold: PresenceHold;

  constructor(private config: LookAwayConfig = LOOK_AWAY_CONFIG) {
    // Away = hold active while the face is absent.
    this.hold = new PresenceHold({
      activateAfterMs: config.awayAfterMs,
      deactivateAfterMs: config.backAfterMs,
    });
  }

  get current(): PresenceState {
    return this.hold.isActive ? 'away' : 'present';
  }

  /** Feed one frame's face presence. `now` is ms. Returns the state. */
  update(facePresent: boolean, now: number): PresenceState {
    this.hold.update(!facePresent, now);
    return this.current;
  }

  reset(): void {
    this.hold.reset();
  }
}
