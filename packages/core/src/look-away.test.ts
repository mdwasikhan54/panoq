import { describe, expect, it } from 'vitest';
import { LOOK_AWAY_CONFIG, LookAwayDetector } from './look-away';

describe('LOOK_AWAY_CONFIG', () => {
  it('needs 2 s away, 300 ms back', () => {
    expect(LOOK_AWAY_CONFIG.awayAfterMs).toBe(2000);
    expect(LOOK_AWAY_CONFIG.backAfterMs).toBe(300);
  });
});

describe('LookAwayDetector', () => {
  it('stays present while the face is seen', () => {
    const d = new LookAwayDetector();
    for (let t = 0; t <= 5000; t += 100) expect(d.update(true, t)).toBe('present');
  });

  it('goes away after 2 s of continuous absence', () => {
    const d = new LookAwayDetector();
    expect(d.update(true, 0)).toBe('present');
    expect(d.update(false, 100)).toBe('present');
    expect(d.update(false, 1500)).toBe('present');
    expect(d.update(false, 2099)).toBe('present');
    expect(d.update(false, 2100)).toBe('away');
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
    expect(d.update(false, 2100)).toBe('away');
    expect(d.update(true, 2200)).toBe('away');
    expect(d.update(true, 2499)).toBe('away');
    expect(d.update(true, 2500)).toBe('present');
  });

  it('ignores a flicker of presence while away', () => {
    const d = new LookAwayDetector();
    d.update(true, 0);
    d.update(false, 100);
    d.update(false, 2100);
    expect(d.current).toBe('away');
    d.update(true, 2200);
    d.update(false, 2300);
    expect(d.update(false, 3000)).toBe('away');
  });
});
