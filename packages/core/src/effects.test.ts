import { describe, expect, it } from 'vitest';
import {
  createCard,
  createDissolve,
  dissolveDone,
  dissolveProgress,
  stepDissolve,
} from './effects';

describe('createDissolve', () => {
  it('builds cols x rows particles inside the frame', () => {
    const s = createDissolve(8, 6, 1000, 42);
    expect(s.particles).toHaveLength(48);
    for (const p of s.particles) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(1);
      expect(p.alpha).toBe(1);
    }
  });

  it('is deterministic for the same seed', () => {
    const a = createDissolve(4, 4, 1000, 7);
    const b = createDissolve(4, 4, 1000, 7);
    expect(a.particles).toEqual(b.particles);
    const c = createDissolve(4, 4, 1000, 8);
    expect(c.particles[0]).not.toEqual(a.particles[0]);
  });
});

describe('stepDissolve', () => {
  it('progresses 0 -> 1 and finishes at the duration', () => {
    const s = createDissolve(4, 4, 1000, 1);
    expect(dissolveProgress(s)).toBe(0);
    expect(dissolveDone(s)).toBe(false);
    stepDissolve(s, 500);
    expect(dissolveProgress(s)).toBe(0.5);
    stepDissolve(s, 500);
    expect(dissolveProgress(s)).toBe(1);
    expect(dissolveDone(s)).toBe(true);
  });

  it('fades every particle to 0 by the end', () => {
    const s = createDissolve(4, 4, 1000, 1);
    stepDissolve(s, 1000);
    expect(s.particles.every((p) => p.alpha === 0)).toBe(true);
  });

  it('particles do not move before their delay', () => {
    const s = createDissolve(2, 2, 1000, 3);
    const before = s.particles.map((p) => ({ ...p }));
    stepDissolve(s, 10);
    const untouched = s.particles.filter((p, i) => p.delay > 10);
    expect(untouched.length).toBeGreaterThan(0);
    untouched.forEach((p, j) => {
      const i = s.particles.indexOf(p);
      expect(p.x).toBe(before[i]!.x);
      expect(p.y).toBe(before[i]!.y);
    });
  });
});

describe('createCard', () => {
  it('returns the right defaults per kind', () => {
    expect(createCard('brb').title).toBe('Be right back');
    expect(createCard('look-away').title).toBe('Stepped away');
    expect(createCard('paused').subtitle).toBe('Framing paused');
  });

  it('lets custom cards override the copy', () => {
    expect(createCard('custom', 'On a break', 'Back soon')).toEqual({
      kind: 'custom',
      title: 'On a break',
      subtitle: 'Back soon',
    });
    expect(createCard('brb', 'Back in a minute').title).toBe('Back in a minute');
  });
});
