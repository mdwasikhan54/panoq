import { describe, expect, it } from 'vitest';
import { BackgroundPlate, DEFAULT_PLATE_CONFIG } from './background-plate';

describe('DEFAULT_PLATE_CONFIG', () => {
  it('captures after 1.5 s of absence and refreshes every 2 s', () => {
    expect(DEFAULT_PLATE_CONFIG.captureAfterMs).toBe(1500);
    expect(DEFAULT_PLATE_CONFIG.refreshEveryMs).toBe(2000);
  });
});

describe('BackgroundPlate', () => {
  it('never captures while a face is present', () => {
    const p = new BackgroundPlate();
    expect(p.update(true, 0)).toBe(false);
    expect(p.update(true, 5000)).toBe(false);
    expect(p.ready).toBe(false);
  });

  it('captures after sustained absence, then refreshes on schedule', () => {
    const p = new BackgroundPlate();
    expect(p.update(false, 0)).toBe(false);
    expect(p.update(false, 1000)).toBe(false);
    expect(p.update(false, 1500)).toBe(true);
    expect(p.ready).toBe(true);
    expect(p.update(false, 2000)).toBe(false);
    expect(p.update(false, 3500)).toBe(true);
    expect(p.update(false, 4000)).toBe(false);
  });

  it('resets the absence timer when the face returns', () => {
    const p = new BackgroundPlate();
    p.update(false, 0);
    p.update(false, 1000);
    expect(p.update(true, 1200)).toBe(false);
    expect(p.update(false, 1300)).toBe(false);
    expect(p.update(false, 2800)).toBe(true);
  });

  it('does not capture before the absence threshold even with a plate', () => {
    const p = new BackgroundPlate();
    p.update(false, 0);
    p.update(false, 1500);
    p.update(true, 1600);
    p.update(false, 1700);
    expect(p.update(false, 2000)).toBe(false);
    // Absence threshold met at 3200, but the 2 s refresh has not
    // elapsed since the last capture at 1500 — so no capture yet.
    expect(p.update(false, 3200)).toBe(false);
    expect(p.update(false, 3500)).toBe(true);
  });
});
