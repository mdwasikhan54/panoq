import { describe, expect, it } from 'vitest';
import { MobileSnap } from './snap';
import type { MobileGestureResult } from './hands-plugin';

function hand(tipDistance: number): MobileGestureResult {
  // Thumb tip (landmark 4) at the origin, index tip (landmark 8) at
  // the given distance along x.
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  landmarks[4] = { x: 0.5, y: 0.5, z: 0 };
  landmarks[8] = { x: 0.5 + tipDistance, y: 0.5, z: 0 };
  return { category: 'Open_Palm', score: 0.9, handedness: 'Right', landmarks };
}

describe('MobileSnap', () => {
  it('fires on a fast open-then-close pinch', () => {
    const s = new MobileSnap();
    expect(s.update([hand(0.12)], 1000)).toBe('idle');
    expect(s.update([hand(0.02)], 1100)).toBe('triggered');
  });

  it('does not fire on a slow pinch or a held pinch', () => {
    const s = new MobileSnap();
    expect(s.update([hand(0.12)], 1000)).toBe('idle');
    expect(s.update([hand(0.02)], 1500)).toBe('idle');
    expect(s.update([hand(0.02)], 1600)).toBe('idle');
  });

  it('asks for the plate after 1.5 s with no face, then every 2 s', () => {
    const s = new MobileSnap();
    expect(s.updatePresence(false, 1000)).toBe(false);
    expect(s.updatePresence(false, 2000)).toBe(false);
    expect(s.updatePresence(false, 2500)).toBe(true);
    expect(s.plateReady).toBe(true);
    expect(s.updatePresence(false, 3000)).toBe(false);
    expect(s.updatePresence(false, 4500)).toBe(true);
    expect(s.updatePresence(true, 5000)).toBe(false);
  });
});
