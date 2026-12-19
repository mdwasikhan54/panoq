// SnapDetector: a finger snap is a fast pinch — the thumb tip
// (landmark 4) and index tip (landmark 8) go from wide apart to
// touching in about a tenth of a second. The detector watches the
// normalised tip distance: a snap is a sample below the close
// threshold whose recent history (last 200 ms) was above the open
// threshold. A slow pinch does not fire; a held pinch fires once.
// Cooldown stops one snap from triggering twice.
export interface SnapDetectorConfig {
  /** Distance below this counts as touching. */
  closeThreshold: number;
  /** Distance above this counts as open. */
  openThreshold: number;
  /** How far back the open sample may be (ms). */
  windowMs: number;
  /** ms after a snap during which no new snap fires. */
  cooldownMs: number;
}

export const DEFAULT_SNAP_CONFIG: SnapDetectorConfig = {
  closeThreshold: 0.035,
  openThreshold: 0.08,
  windowMs: 200,
  cooldownMs: 2000,
};

export class SnapDetector {
  private history: Array<{ distance: number; now: number }> = [];
  private lastSnapAt = -Infinity;

  constructor(private config: SnapDetectorConfig = DEFAULT_SNAP_CONFIG) {}

  /**
   * Feed one thumb-index tip distance (normalised 0..1). `now` is ms.
   * Returns 'triggered' on a snap, 'idle' otherwise.
   */
  update(distance: number, now: number): 'triggered' | 'idle' {
    // A NaN distance fell through every comparison below (all false)
    // and fired a snap whenever the history held a real open sample.
    if (!Number.isFinite(distance)) return 'idle';
    this.history.push({ distance, now });
    while (this.history.length > 0 && now - this.history[0]!.now > this.config.windowMs) {
      this.history.shift();
    }
    if (distance >= this.config.closeThreshold) return 'idle';
    if (now - this.lastSnapAt < this.config.cooldownMs) return 'idle';
    const wasOpen = this.history.some((h) => h.distance >= this.config.openThreshold);
    if (!wasOpen) return 'idle';
    this.lastSnapAt = now;
    return 'triggered';
  }

  reset(): void {
    this.history = [];
    this.lastSnapAt = -Infinity;
  }
}

/** Euclidean distance between two normalised landmarks. */
export function tipDistance(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
