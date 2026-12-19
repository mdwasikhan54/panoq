import { describe, expect, it } from 'vitest';
import {
  buildSnapParticles,
  DEFAULT_SNAP_PARTICLE_OPTIONS,
  mulberry32,
  snapParticleAlpha,
  updateSnapParticle,
  type SnapParticle,
} from './snap-particles';

const maskOf = (w: number, h: number, fill: (x: number, y: number) => number) => {
  const m = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = fill(x, y);
  return m;
};

describe('mulberry32', () => {
  it('is deterministic per seed and varies per call', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect(a()).toBe(b());
    expect(a()).toBe(b());
    expect(mulberry32(43)()).not.toBe(mulberry32(42)());
  });
});

describe('DEFAULT_SNAP_PARTICLE_OPTIONS', () => {
  it('caps at 1500 particles with a 1200 ms life', () => {
    expect(DEFAULT_SNAP_PARTICLE_OPTIONS.maxParticles).toBe(1500);
    expect(DEFAULT_SNAP_PARTICLE_OPTIONS.lifeMs).toBe(1200);
    expect(DEFAULT_SNAP_PARTICLE_OPTIONS.threshold).toBe(0.5);
  });
});

describe('buildSnapParticles', () => {
  it('spawns one particle per person cell, positioned in output coords', () => {
    const mask = maskOf(4, 4, (x, y) => (x < 2 && y < 2 ? 1 : 0));
    const ps = buildSnapParticles(mask, 4, 4, 1280, 720, () => [255, 0, 0], 1000, { seed: 7 });
    expect(ps.length).toBe(1);
    expect(ps[0]!.x).toBe(0);
    expect(ps[0]!.y).toBe(0);
    expect(ps[0]!.color).toBe('rgb(255,0,0)');
    expect(ps[0]!.born).toBe(1000);
    expect(ps[0]!.life).toBe(1200);
  });

  it('ignores cells below the threshold', () => {
    const mask = maskOf(4, 4, () => 0.4);
    expect(buildSnapParticles(mask, 4, 4, 1280, 720, () => [0, 0, 0], 0)).toHaveLength(0);
  });

  it('caps the count by growing the stride', () => {
    const mask = maskOf(256, 256, () => 1);
    const ps = buildSnapParticles(mask, 256, 256, 1280, 720, () => [0, 0, 0], 0);
    expect(ps.length).toBeLessThanOrEqual(1500);
    expect(ps.length).toBeGreaterThan(0);
  });

  it('is deterministic for the same seed', () => {
    const mask = maskOf(8, 8, () => 1);
    const a = buildSnapParticles(mask, 8, 8, 1280, 720, () => [10, 20, 30], 0, { seed: 5 });
    const b = buildSnapParticles(mask, 8, 8, 1280, 720, () => [10, 20, 30], 0, { seed: 5 });
    expect(a).toEqual(b);
  });

  it('particles rise (negative vy) and drift sideways', () => {
    const mask = maskOf(4, 4, () => 1);
    const ps = buildSnapParticles(mask, 4, 4, 1280, 720, () => [0, 0, 0], 0);
    for (const p of ps) {
      expect(p.vy).toBeLessThan(0);
      expect(Math.abs(p.vx)).toBeLessThanOrEqual(60);
    }
  });
});

describe('snapParticleAlpha', () => {
  const p: SnapParticle = { x: 0, y: 0, vx: 0, vy: 0, size: 3, color: 'rgb(0,0,0)', born: 1000, life: 1000 };
  it('is 1 at birth, 0.5 halfway, 0 at the end', () => {
    expect(snapParticleAlpha(p, 1000)).toBe(1);
    expect(snapParticleAlpha(p, 1500)).toBe(0.5);
    expect(snapParticleAlpha(p, 2000)).toBe(0);
    expect(snapParticleAlpha(p, 2500)).toBe(0);
  });
});

describe('updateSnapParticle', () => {
  it('moves by velocity times dt', () => {
    const p: SnapParticle = { x: 10, y: 20, vx: 100, vy: -50, size: 3, color: 'rgb(0,0,0)', born: 0, life: 1000 };
    updateSnapParticle(p, 500);
    expect(p.x).toBe(60);
    expect(p.y).toBe(-5);
  });
});
