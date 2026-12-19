// WaveDetector: a wave is the wrist moving side-to-side, not a static
// pose — the recognizer alone cannot see it. Feed the wrist x (landmark
// 0, normalised 0..1) once per gesture poll and get back 'triggered'
// at most once per real wave. Three direction reversals with enough
// amplitude inside a 1.5 s window count; a slow drift or a single
// sweep does not. A cooldown stops one wave from firing twice.
export interface WaveConfig {
  /** Minimum wrist-x swing (normalised) that counts as a reversal. */
  minAmplitude: number;
  /** Reversals needed inside the window. */
  reversals: number;
  /** Window (ms) the reversals must fit in. */
  windowMs: number;
  /** Quiet time after a trigger (ms). */
  cooldownMs: number;
}

export const WAVE_CONFIG: WaveConfig = {
  minAmplitude: 0.08,
  reversals: 3,
  windowMs: 1500,
  cooldownMs: 2000,
};

export class WaveDetector {
  private samples: Array<{ x: number; now: number }> = [];
  private lastDirection: 1 | -1 | 0 = 0;
  private reversalTimes: number[] = [];
  private cooldownUntil = 0;

  constructor(private config: WaveConfig = WAVE_CONFIG) {}

  /** Feed one wrist-x sample. Returns 'triggered' at most once per wave. `now` is ms. */
  update(x: number, now: number): 'triggered' | null {
    // A NaN sample cannot trigger by itself, but it poisons the
    // amplitude math for the whole window. Drop it before storing.
    if (!Number.isFinite(x)) return null;
    this.samples.push({ x, now });
    const cutoff = now - this.config.windowMs;
    while (this.samples.length > 0 && (this.samples[0]?.now ?? 0) < cutoff) this.samples.shift();
    this.reversalTimes = this.reversalTimes.filter((t) => t >= cutoff);
    if (this.samples.length < 2) return null;
    const prev = this.samples[this.samples.length - 2]!;
    const dx = x - prev.x;
    const direction: 1 | -1 | 0 = dx > 0.005 ? 1 : dx < -0.005 ? -1 : 0;
    if (direction !== 0 && this.lastDirection !== 0 && direction !== this.lastDirection) {
      // A reversal only counts if the swing since the last turn was wide enough.
      const since = this.reversalTimes.length > 0 ? this.reversalTimes[this.reversalTimes.length - 1]! : cutoff;
      const window = this.samples.filter((s) => s.now >= since);
      const xs = window.map((s) => s.x);
      const amplitude = Math.max(...xs) - Math.min(...xs);
      if (amplitude >= this.config.minAmplitude) {
        this.reversalTimes.push(now);
        if (this.reversalTimes.length >= this.config.reversals && now >= this.cooldownUntil) {
          this.cooldownUntil = now + this.config.cooldownMs;
          this.reversalTimes = [];
          this.lastDirection = direction;
          return 'triggered';
        }
      }
    }
    if (direction !== 0) this.lastDirection = direction;
    return null;
  }

  reset(): void {
    this.samples = [];
    this.lastDirection = 0;
    this.reversalTimes = [];
    this.cooldownUntil = 0;
  }
}
