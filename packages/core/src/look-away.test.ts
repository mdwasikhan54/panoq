import { describe, expect, it } from 'vitest';
import { LOOK_AWAY_CONFIG, LookAwayDetector } from './look-away';

describe('LOOK_AWAY_CONFIG', () => {
  it('needs a 1 s debounce, then 2 s away, 300 ms back', () => {
    expect(LOOK_AWAY_CONFIG.debounceMs).toBe(1000);
    expect(LOOK_AWAY_CONFIG.awayAfterMs).toBe(2000);
    expect(LOOK_AWAY_CONFIG.backAfterMs).toBe(300);
  });
});

describe('LookAwayDetector', () => {
  it('stays present while the face is seen', () => {
    const d = new LookAwayDetector();
    for (let t = 0; t <= 5000; t += 100) expect(d.update(true, t)).toBe('present');
  });

  it('goes away after ~3 s of continuous absence (1 s debounce + 2 s away)', () => {
    const d = new LookAwayDetector();
    expect(d.update(true, 0)).toBe('present');
    expect(d.update(false, 100)).toBe('present');
    expect(d.update(false, 1500)).toBe('present');
    expect(d.update(false, 2099)).toBe('present');
    // The away timer starts at the first post-debounce feed (1500),
    // so away lands at 3500, not 3100.
    expect(d.update(false, 3499)).toBe('present');
    expect(d.update(false, 3500)).toBe('away');
  });

  it('ignores a detector miss shorter than the debounce', () => {
    const d = new LookAwayDetector();
    d.update(true, 0);
    // 900 ms of empties, then the face is back: the absence never
    // even started counting.
    d.update(false, 100);
    expect(d.update(false, 1000)).toBe('present');
    expect(d.update(true, 1100)).toBe('present');
    // Even 1.5 s of empties is not enough: 1 s debounce + 0.5 s of
    // away timer.
    d.update(false, 1200);
    expect(d.update(false, 2700)).toBe('present');
  });

  it('ignores flickering empties that never run 1 s straight', () => {
    const d = new LookAwayDetector();
    d.update(true, 0);
    // Empty for 800 ms, face for a frame, empty for 800 ms, face —
    // the debounce restarts every time the face shows.
    d.update(false, 100);
    d.update(false, 900);
    d.update(true, 1000);
    d.update(false, 1100);
    d.update(false, 1900);
    expect(d.update(true, 2000)).toBe('present');
    d.update(false, 2100);
    expect(d.update(false, 2900)).toBe('present');
  });

  it('does not trip on a brief absence', () => {
    const d = new LookAwayDetector();
    d.update(true, 0);
    d.update(false, 100);
    d.update(false, 1500);
    expect(d.update(true, 1600)).toBe('present');
    // The absence clock resets: another 1.5 s away is still not enough.
    d.update(false, 1700);
    expect(d.update(false, 3200)).toBe('present');
  });

  it('comes back 300 ms after the face returns', () => {
    const d = new LookAwayDetector();
    d.update(true, 0);
    d.update(false, 100);
    d.update(false, 1500);
    expect(d.update(false, 3500)).toBe('away');
    expect(d.update(true, 3600)).toBe('away');
    expect(d.update(true, 3899)).toBe('away');
    expect(d.update(true, 3900)).toBe('present');
  });

  it('ignores a flicker of presence while away', () => {
    const d = new LookAwayDetector();
    d.update(true, 0);
    d.update(false, 100);
    d.update(false, 1500);
    expect(d.update(false, 3500)).toBe('away');
    d.update(true, 3600);
    d.update(false, 3700);
    expect(d.update(false, 4400)).toBe('away');
  });
});
