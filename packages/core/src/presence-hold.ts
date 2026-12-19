// PresenceHold: a sustained-presence state with hysteresis. A signal
// must stay present for activateAfterMs to turn on, and stay absent
// for deactivateAfterMs to turn off — so a flickering detector cannot
// flutter the state. Look-away and palm-shield are both this shape
// with different timings.
export interface PresenceHoldConfig {
  /** ms of continuous presence before the state turns on. */
  activateAfterMs: number;
  /** ms of continuous absence before the state turns off. */
  deactivateAfterMs: number;
}

export class PresenceHold {
  private active = false;
  private presentSince = -Infinity;
  private absentSince = -Infinity;

  constructor(private config: PresenceHoldConfig) {}

  get isActive(): boolean {
    return this.active;
  }

  /** Feed one observation. `now` is ms. Returns the state. */
  update(present: boolean, now: number): boolean {
    if (!this.active) {
      if (present) {
        if (this.presentSince === -Infinity) this.presentSince = now;
        if (now - this.presentSince >= this.config.activateAfterMs) {
          this.active = true;
          this.absentSince = -Infinity;
        }
      } else {
        this.presentSince = -Infinity;
      }
    } else {
      if (!present) {
        if (this.absentSince === -Infinity) this.absentSince = now;
        if (now - this.absentSince >= this.config.deactivateAfterMs) {
          this.active = false;
          this.presentSince = -Infinity;
        }
      } else {
        this.absentSince = -Infinity;
      }
    }
    return this.active;
  }

  reset(): void {
    this.active = false;
    this.presentSince = -Infinity;
    this.absentSince = -Infinity;
  }
}
