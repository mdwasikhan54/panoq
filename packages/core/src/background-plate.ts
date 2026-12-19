// BackgroundPlate: when the camera sees no person for a while, the
// frame IS the background — that is the moment to snapshot it as the
// plate the snap effect dissolves onto. The class owns only the
// timing: the caller captures when it says so, and keeps refreshing
// the plate while the room stays empty, so a moved lamp or a changed
// light does not leave a stale backdrop behind.
export interface BackgroundPlateConfig {
  /** ms of continuous absence before the first capture. */
  captureAfterMs: number;
  /** ms between refreshes while the room stays empty. */
  refreshEveryMs: number;
}

export const DEFAULT_PLATE_CONFIG: BackgroundPlateConfig = {
  captureAfterMs: 1500,
  refreshEveryMs: 2000,
};

export class BackgroundPlate {
  private absentSince = -Infinity;
  private lastCaptureAt = -Infinity;
  private hasPlate = false;

  constructor(private config: BackgroundPlateConfig = DEFAULT_PLATE_CONFIG) {}

  get ready(): boolean {
    return this.hasPlate;
  }

  /**
   * Feed one frame's face presence. `now` is ms. Returns true when
   * the caller should capture the current frame as the plate.
   */
  update(facePresent: boolean, now: number): boolean {
    if (facePresent) {
      this.absentSince = -Infinity;
      return false;
    }
    if (this.absentSince === -Infinity) this.absentSince = now;
    if (now - this.absentSince < this.config.captureAfterMs) return false;
    if (!this.hasPlate || now - this.lastCaptureAt >= this.config.refreshEveryMs) {
      this.hasPlate = true;
      this.lastCaptureAt = now;
      return true;
    }
    return false;
  }

  reset(): void {
    this.absentSince = -Infinity;
    this.lastCaptureAt = -Infinity;
    this.hasPlate = false;
  }
}
