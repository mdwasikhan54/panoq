// Gesture state-machine framework. Every fun feature (clap, snap,
// wave, thumbs-up, look-away, point, pinch) is one machine with the
// same three protections against false triggers:
//   - hold: the signal must stay present for holdMs before it fires.
//   - hysteresis: it arms at enterScore but only aborts below the
//     lower exitScore, so a score wobbling at the boundary cannot
//     flicker the machine.
//   - cooldown: after firing, it cannot fire again for cooldownMs.
// Platforms feed one update per frame (or per audio window) and get
// back 'triggered' at most once per real gesture.
export type GestureKind = 'clap' | 'snap' | 'wave' | 'thumbs-up' | 'look-away' | 'point' | 'pinch';

export type GestureState = 'idle' | 'arming' | 'cooldown';

export interface GestureConfig {
  kind: GestureKind;
  /** How long the signal must hold before firing (ms). */
  holdMs: number;
  /** Quiet time after a trigger before it can fire again (ms). */
  cooldownMs: number;
  /** Score at or above which the machine starts arming. */
  enterScore: number;
  /** Score below which arming aborts. Must be < enterScore. */
  exitScore: number;
}

export const DEFAULT_GESTURE_CONFIGS: Record<GestureKind, Omit<GestureConfig, 'kind'>> = {
  clap: { holdMs: 0, cooldownMs: 800, enterScore: 0.7, exitScore: 0.5 },
  snap: { holdMs: 0, cooldownMs: 1000, enterScore: 0.7, exitScore: 0.5 },
  wave: { holdMs: 300, cooldownMs: 1500, enterScore: 0.7, exitScore: 0.5 },
  'thumbs-up': { holdMs: 400, cooldownMs: 3000, enterScore: 0.7, exitScore: 0.5 },
  'look-away': { holdMs: 800, cooldownMs: 2000, enterScore: 0.7, exitScore: 0.5 },
  point: { holdMs: 200, cooldownMs: 1000, enterScore: 0.7, exitScore: 0.5 },
  pinch: { holdMs: 150, cooldownMs: 1000, enterScore: 0.7, exitScore: 0.5 },
};

export class GestureMachine {
  private state: GestureState = 'idle';
  private armedSince: number | null = null;
  private cooldownUntil = 0;

  constructor(private config: GestureConfig) {}

  get kind(): GestureKind {
    return this.config.kind;
  }

  get currentState(): GestureState {
    return this.state;
  }

  /** Feed one observation. Returns 'triggered' at most once per gesture. `now` is ms. */
  update(present: boolean, score: number, now: number): 'triggered' | null {
    if (this.state === 'cooldown') {
      if (now >= this.cooldownUntil) {
        this.state = 'idle';
        this.armedSince = null;
      } else {
        return null;
      }
    }
    if (this.state === 'idle') {
      if (present && score >= this.config.enterScore) {
        this.state = 'arming';
        this.armedSince = now;
        if (this.config.holdMs <= 0) return this.fire(now);
      }
      return null;
    }
    // arming
    if (!present || score < this.config.exitScore) {
      this.state = 'idle';
      this.armedSince = null;
      return null;
    }
    if (this.armedSince !== null && now - this.armedSince >= this.config.holdMs) {
      return this.fire(now);
    }
    return null;
  }

  private fire(now: number): 'triggered' {
    this.state = 'cooldown';
    this.cooldownUntil = now + this.config.cooldownMs;
    this.armedSince = null;
    return 'triggered';
  }

  reset(): void {
    this.state = 'idle';
    this.armedSince = null;
    this.cooldownUntil = 0;
  }
}

/** Build one machine per kind from a partial config map. */
export function createGestureMachines(configs: Partial<Record<GestureKind, Partial<Omit<GestureConfig, 'kind'>>>>): Map<GestureKind, GestureMachine> {
  const machines = new Map<GestureKind, GestureMachine>();
  for (const [kind, override] of Object.entries(configs) as [GestureKind, Partial<Omit<GestureConfig, 'kind'>>][]) {
    machines.set(kind, new GestureMachine({ kind, ...DEFAULT_GESTURE_CONFIGS[kind], ...override }));
  }
  return machines;
}

/** Feed all machines one observation each; returns the kinds that fired. */
export function updateGestures(
  machines: Map<GestureKind, GestureMachine>,
  inputs: Partial<Record<GestureKind, { present: boolean; score: number }>>,
  now: number,
): GestureKind[] {
  const fired: GestureKind[] = [];
  for (const [kind, input] of Object.entries(inputs) as [GestureKind, { present: boolean; score: number }][]) {
    const machine = machines.get(kind);
    if (machine && machine.update(input.present, input.score, now) === 'triggered') {
      fired.push(kind);
    }
  }
  return fired;
}
