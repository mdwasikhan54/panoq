// Effects: the particle dissolve simulation behind "snap vanish" and
// the card model behind the look-away / "brb" cards. Pure simulation
// and data only — the WebGL2 compositor (extension) and the mobile
// renderer draw them. The dissolve is deterministic: the same seed
// always builds the same particle field, so tests are exact.
export interface Particle {
  /** Position in the frame, 0..1. */
  x: number;
  y: number;
  /** Velocity in frame-units per second. */
  vx: number;
  vy: number;
  /** Size in frame-width units. */
  size: number;
  /** Opacity, 1..0. */
  alpha: number;
  /** ms before this particle starts falling. */
  delay: number;
}

export interface DissolveState {
  particles: Particle[];
  elapsed: number;
  duration: number;
}

/** Deterministic PRNG (mulberry32) so the same seed builds the same field. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build a cols x rows particle field over the frame. */
export function createDissolve(cols: number, rows: number, durationMs: number, seed = 1): DissolveState {
  const rand = mulberry32(seed);
  const particles: Particle[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      particles.push({
        x: (col + 0.5 + (rand() - 0.5) * 0.6) / cols,
        y: (row + 0.5 + (rand() - 0.5) * 0.6) / rows,
        vx: (rand() - 0.5) * 0.06,
        vy: 0.15 + rand() * 0.25,
        size: (2 + rand() * 4) / 1000,
        alpha: 1,
        delay: rand() * durationMs * 0.6,
      });
    }
  }
  return { particles, elapsed: 0, duration: durationMs };
}

/** Advance the simulation by dtMs. Particles fall and fade after their delay. */
export function stepDissolve(state: DissolveState, dtMs: number): void {
  state.elapsed += dtMs;
  const dt = dtMs / 1000;
  const fadeSpan = state.duration * 0.4;
  for (const p of state.particles) {
    if (state.elapsed <= p.delay) continue;
    const active = state.elapsed - p.delay;
    p.alpha = Math.max(0, 1 - active / fadeSpan);
    p.y += p.vy * dt;
    p.x += p.vx * dt;
  }
}

/** 0 at start, 1 when the dissolve has fully played out. */
export function dissolveProgress(state: DissolveState): number {
  return Math.min(1, Math.max(0, state.elapsed / state.duration));
}

export function dissolveDone(state: DissolveState): boolean {
  return state.elapsed >= state.duration;
}

export type CardKind = 'brb' | 'look-away' | 'paused' | 'custom';

export interface EffectCard {
  kind: CardKind;
  title: string;
  subtitle: string;
}

const CARD_DEFAULTS: Record<Exclude<CardKind, 'custom'>, { title: string; subtitle: string }> = {
  brb: { title: 'Be right back', subtitle: 'Panoq is holding your place' },
  'look-away': { title: 'Stepped away', subtitle: 'Camera paused while you look away' },
  paused: { title: 'Paused', subtitle: 'Framing paused' },
};

export function createCard(kind: CardKind, title?: string, subtitle?: string): EffectCard {
  if (kind === 'custom') {
    return { kind, title: title ?? 'Panoq', subtitle: subtitle ?? '' };
  }
  const defaults = CARD_DEFAULTS[kind];
  return { kind, title: title ?? defaults.title, subtitle: subtitle ?? defaults.subtitle };
}
