import { describe, expect, it } from 'vitest';
import { DEFAULT_SNAP_CONFIG, SnapDetector, tipDistance } from './snap-detector';

describe('DEFAULT_SNAP_CONFIG', () => {
  it('closes below 0.035, opens above 0.08, 200 ms window, 2 s cooldown', () => {
    expect(DEFAULT_SNAP_CONFIG.closeThreshold).toBe(0.035);
    expect(DEFAULT_SNAP_CONFIG.openThreshold).toBe(0.08);
    expect(DEFAULT_SNAP_CONFIG.windowMs).toBe(200);
    expect(DEFAULT_SNAP_CONFIG.cooldownMs).toBe(2000);
  });
});

describe('tipDistance', () => {
  it('measures the Euclidean distance between two landmarks', () => {
    expect(tipDistance({ x: 0, y: 0 }, { x: 0.3, y: 0.4 })).toBeCloseTo(0.5);
    expect(tipDistance({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 })).toBe(0);
  });
});

describe('SnapDetector', () => {
  it('triggers on a fast close after an open sample', () => {
    const d = new SnapDetector();
    expect(d.update(0.12, 0)).toBe('idle');
    expect(d.update(0.02, 100)).toBe('triggered');
  });

  it('never triggers on a NaN distance, even after an open sample', () => {
    const s = new SnapDetector();
    expect(s.update(0.12, 1000)).toBe('idle');
    expect(s.update(NaN, 1100)).toBe('idle');
    expect(s.update(0.02, 1150)).toBe('triggered');
  });

  it('does not trigger on a slow close outside the window', () => {
    const d = new SnapDetector();
    expect(d.update(0.12, 0)).toBe('idle');
    expect(d.update(0.02, 500)).toBe('idle');
  });

  it('does not trigger when the fingers were never open', () => {
    const d = new SnapDetector();
    expect(d.update(0.05, 0)).toBe('idle');
    expect(d.update(0.02, 100)).toBe('idle');
  });

  it('does not trigger on a held pinch, and respects the cooldown', () => {
    const d = new SnapDetector();
    d.update(0.12, 0);
    expect(d.update(0.02, 100)).toBe('triggered');
    expect(d.update(0.02, 200)).toBe('idle');
    d.update(0.12, 1500);
    expect(d.update(0.02, 1600)).toBe('idle');
    d.update(0.12, 2100);
    expect(d.update(0.02, 2200)).toBe('triggered');
  });

  it('resets to idle', () => {
    const d = new SnapDetector();
    d.update(0.12, 0);
    d.update(0.02, 100);
    d.reset();
    expect(d.update(0.02, 200)).toBe('idle');
  });
});
