// LookAwayDetector: presence state with hysteresis. BlazeFace gives a
// box, not head pose, so "looking away" is read as the face leaving
// the frame — turned fully away, walked off, or the camera covered.
// A brief loss (a fast turn, a blink of the detector) must not mute
// the call, so absence is debounced first and away needs a sustained
// absence after that; coming back is fast, so the video returns the
// moment the face is seen again.
// Built on PresenceHold: "away" is the hold active while the face is
// ABSENT, so the arguments are inverted (present = face seen).
import { PresenceHold } from './presence-hold';

export interface LookAwayConfig {
  /** ms of continuous absence before the absence even starts counting
   *  (a brief detector miss is ignored entirely). */
  debounceMs: number;
  /** ms of continuous absence (after the debounce) before the user counts as away. */
  awayAfterMs: number;
  /** ms of continuous presence before the user counts as back. */
  backAfterMs: number;
}

export const LOOK_AWAY_CONFIG: LookAwayConfig = {
  debounceMs: 1000,
  awayAfterMs: 2000,
  backAfterMs: 300,
};

export type PresenceState = 'present' | 'away';

export class LookAwayDetector {
  private hold: PresenceHold;
  private absentSince: number | null = null;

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
    if (this.hold.isActive) {
      // Already away: a brief face flicker must not clear BRB, so the
      // return path uses the raw signal — no debounce here.
      this.absentSince = null;
      this.hold.update(!facePresent, now);
      return this.current;
    }
    if (facePresent) {
      this.absentSince = null;
    } else if (this.absentSince === null) {
      this.absentSince = now;
    }
    // Debounce: a brief detector miss (motion blur, a turn, the
    // pointing arm) does not count as absence at all — the away timer
    // only starts after `debounceMs` of continuous real empties, so a
    // flicker (empty, face, empty) never accumulates and BRB needs
    // ~3 s of genuinely no face instead of 2 s.
    const absent =
      !facePresent && this.absentSince !== null && now - this.absentSince >= this.config.debounceMs;
    this.hold.update(absent, now);
    return this.current;
  }

  reset(): void {
    this.hold.reset();
    this.absentSince = null;
  }
}
