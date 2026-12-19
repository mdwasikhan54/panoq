// Snap particles: the person dissolves into coloured specks that rise
// and fade. Pure math, no DOM — the extension renderer owns the canvas
// and the video sampling. Randomness is seeded so a snap is
// reproducible in tests and the effect never depends on Math.random.
export interface SnapParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  born: number;
  life: number;
}

export interface SnapParticleOptions {
  /** Hard cap on particles; the stride grows until the count fits. */
  maxParticles: number;
  /** How long one particle lives (ms). */
  lifeMs: number;
  /** Mask confidence above this counts as "person". */
  threshold: number;
  seed: number;
}

export const DEFAULT_SNAP_PARTICLE_OPTIONS: SnapParticleOptions = {
  maxParticles: 1500,
  lifeMs: 1200,
  threshold: 0.5,
  seed: 1,
};

/** mulberry32 — a tiny seeded PRNG, deterministic per seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build one particle per person cell of the mask. The mask is
 * maskWidth x maskHeight (model output, e.g. 256x256); particles land
 * in output coordinates (outWidth x outHeight). `colorAt` samples the
 * video colour at a mask cell. `now` is ms.
 */
export function buildSnapParticles(
  mask: Float32Array,
  maskWidth: number,
  maskHeight: number,
  outWidth: number,
  outHeight: number,
  colorAt: (mx: number, my: number) => [number, number, number],
  now: number,
  opts: Partial<SnapParticleOptions> = {},
): SnapParticle[] {
  const o = { ...DEFAULT_SNAP_PARTICLE_OPTIONS, ...opts };
  const rand = mulberry32(o.seed);
  // Pick the stride so the particle count fits the cap.
  let stride = 2;
  for (;;) {
    let count = 0;
    for (let y = 0; y < maskHeight; y += stride) {
      for (let x = 0; x < maskWidth; x += stride) {
        if ((mask[y * maskWidth + x] ?? 0) > o.threshold) count++;
      }
    }
    if (count <= o.maxParticles || stride >= 8) break;
    stride += 1;
  }
  const particles: SnapParticle[] = [];
  const scale = outWidth / 1280;
  for (let y = 0; y < maskHeight; y += stride) {
    for (let x = 0; x < maskWidth; x += stride) {
      if ((mask[y * maskWidth + x] ?? 0) <= o.threshold) continue;
      const [r, g, b] = colorAt(x, y);
      particles.push({
        x: (x / maskWidth) * outWidth,
        y: (y / maskHeight) * outHeight,
        vx: (rand() - 0.5) * 120,
        vy: -(40 + rand() * 80),
        size: Math.max(2, (2 + rand() * 3) * scale),
        color: `rgb(${r},${g},${b})`,
        born: now,
        life: o.lifeMs,
      });
    }
  }
  return particles;
}

/** 1 at birth, 0 when the particle's life is over. */
export function snapParticleAlpha(p: SnapParticle, now: number): number {
  const t = (now - p.born) / p.life;
  return t <= 0 ? 1 : t >= 1 ? 0 : 1 - t;
}

/** Advance one particle by dtMs. */
export function updateSnapParticle(p: SnapParticle, dtMs: number): void {
  const dt = dtMs / 1000;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}
