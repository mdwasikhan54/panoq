import { describe, expect, it } from 'vitest';
import { OneEuroFilter, RectOneEuro } from './one-euro';

describe('OneEuroFilter', () => {
  it('passes a constant signal unchanged', () => {
    const f = new OneEuroFilter(30, 1, 0);
    for (let i = 0; i < 30; i++) {
      expect(f.filter(5, i / 30)).toBe(5);
    }
  });

  it('moves gradually toward a step, without overshoot', () => {
    const f = new OneEuroFilter(30, 1, 0);
    f.filter(0, 0);
    let prev = 0;
    let last = 0;
    for (let i = 1; i <= 30; i++) {
      last = f.filter(10, i / 30);
      expect(last).toBeGreaterThanOrEqual(prev);
      expect(last).toBeLessThanOrEqual(10);
      prev = last;
    }
    expect(last).toBeGreaterThan(9);
  });

  it('a higher beta tracks a fast ramp with less lag', () => {
    const slow = new OneEuroFilter(30, 1, 0);
    const fast = new OneEuroFilter(30, 1, 0.1);
    let slowLast = 0;
    let fastLast = 0;
    for (let i = 0; i < 60; i++) {
      const t = i / 30;
      const v = t * 100; // 100 units/second ramp
      slowLast = slow.filter(v, t);
      fastLast = fast.filter(v, t);
    }
    // Both lag the true value (200), but the beta filter lags less.
    expect(fastLast).toBeGreaterThan(slowLast);
    expect(fastLast).toBeLessThanOrEqual(200);
  });
});

describe('RectOneEuro', () => {
  it('filters each component', () => {
    const f = new RectOneEuro(30, 1, 0);
    const first = f.filter({ x: 10, y: 20, width: 100, height: 100 }, 0);
    expect(first).toEqual({ x: 10, y: 20, width: 100, height: 100 });
    const second = f.filter({ x: 20, y: 40, width: 200, height: 200 }, 1 / 30);
    expect(second.x).toBeGreaterThan(10);
    expect(second.x).toBeLessThan(20);
  });
});
