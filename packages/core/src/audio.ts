// Audio detectors: claps (and other sharp transients) from a stream of
// per-window RMS levels. A clap is a fast spike above the noise floor
// that falls back quickly — sustained loud sound (talking, music) is
// not a clap, and a slow swell never trips the ratio. The noise floor
// is a slow EMA that only adapts while quiet, so a loud room does not
// desensitise the detector mid-clap. Debounce (refractory) stops one
// clap from firing twice. Platforms feed one RMS value per audio
// window (e.g. every 10 ms); the GestureMachine (commit 8) adds the
// hold/cooldown layer on top.
export interface TransientConfig {
  /** A spike must exceed floor * ratio to start an attack. */
  ratio: number;
  /** EMA alpha for the noise floor (slow adaptation, quiet only). */
  floorAlpha: number;
  /** Max ms a spike may last and still count as a transient. */
  maxDurationMs: number;
  /** Min ms between two emitted transients. */
  refractoryMs: number;
  /** Absolute RMS below which nothing can trigger, even on a quiet floor. */
  minLevel: number;
}

export const CLAP_CONFIG: TransientConfig = {
  ratio: 4,
  floorAlpha: 0.02,
  maxDurationMs: 150,
  refractoryMs: 250,
  minLevel: 0.02,
};

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

export class TransientDetector {
  private floor = 0.001;
  private state: 'quiet' | 'attack' = 'quiet';
  private attackStart = 0;
  private lastEmit = -Infinity;

  constructor(private config: TransientConfig) {}

  /** Feed one window's RMS level. Returns true once per transient. `now` is ms. */
  update(rms: number, now: number): boolean {
    if (this.state === 'quiet') {
      this.floor += this.config.floorAlpha * (rms - this.floor);
      if (rms > Math.max(this.floor * this.config.ratio, this.config.minLevel)) {
        this.state = 'attack';
        this.attackStart = now;
      }
      return false;
    }
    // attack: wait for the level to fall back, or time out as sustained sound.
    const dropLevel = Math.max(this.floor * this.config.ratio * 0.5, this.config.minLevel * 0.5);
    if (rms <= dropLevel) {
      const duration = now - this.attackStart;
      this.state = 'quiet';
      if (duration <= this.config.maxDurationMs && now - this.lastEmit >= this.config.refractoryMs) {
        this.lastEmit = now;
        return true;
      }
      return false;
    }
    if (now - this.attackStart > this.config.maxDurationMs) {
      this.state = 'quiet';
      this.floor = rms;
      return false;
    }
    return false;
  }

  reset(): void {
    this.floor = 0.001;
    this.state = 'quiet';
    this.attackStart = 0;
    this.lastEmit = -Infinity;
  }
}

/** A clap detector: the transient detector with clap-tuned thresholds. */
export class ClapDetector extends TransientDetector {
  constructor() {
    super(CLAP_CONFIG);
  }
}
