import { describe, expect, it } from 'vitest';
import { FULL_POWER, LOW_POWER, powerProfile } from './power';

describe('powerProfile', () => {
  it('is full power by default', () => {
    const p = powerProfile(false);
    expect(p).toEqual(FULL_POWER);
    expect(p.handsEnabled).toBe(true);
    expect(p.maxOutputHeight).toBe(720);
    expect(p.detectIntervalMs).toBe(100);
  });

  it('is the face-only profile in low power', () => {
    const p = powerProfile(true);
    expect(p).toEqual(LOW_POWER);
    expect(p.handsEnabled).toBe(false);
    expect(p.maxOutputHeight).toBe(480);
    expect(p.detectIntervalMs).toBe(200);
    expect(p.backgroundSegmentMs).toBe(1000);
  });
});
