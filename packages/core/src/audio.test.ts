import { describe, expect, it } from 'vitest';
import { ClapDetector, computeRms, TransientDetector } from './audio';

// Synthetic RMS fixtures (one value per 10 ms window). They stand in
// for recorded audio: Stage D validates against real mic recordings.
function drive(detector: TransientDetector, levels: number[], stepMs = 10): number {
  let hits = 0;
  for (let i = 0; i < levels.length; i++) {
    if (detector.update(levels[i]!, i * stepMs)) hits++;
  }
  return hits;
}

const quiet = (n: number) => Array.from({ length: n }, () => 0.005);
const loud = (n: number) => Array.from({ length: n }, () => 0.4);

describe('computeRms', () => {
  it('returns 0 for silence and the level for a constant signal', () => {
    expect(computeRms(new Float32Array(100))).toBe(0);
    expect(computeRms(new Float32Array(100).fill(0.5))).toBeCloseTo(0.5, 6);
    expect(computeRms(new Float32Array(0))).toBe(0);
  });
});

describe('ClapDetector', () => {
  it('detects one clap: quiet -> spike -> quiet', () => {
    const d = new ClapDetector();
    expect(drive(d, [...quiet(10), ...loud(2), ...quiet(10)])).toBe(1);
  });

  it('ignores sustained loud sound (talking)', () => {
    const d = new ClapDetector();
    expect(drive(d, [...quiet(5), ...loud(30), ...quiet(10)])).toBe(0);
  });

  it('ignores a slow swell (music rising)', () => {
    const d = new ClapDetector();
    const ramp = Array.from({ length: 100 }, (_, i) => 0.005 + (i / 100) * 0.045);
    expect(drive(d, [...quiet(5), ...ramp, ...quiet(10)])).toBe(0);
  });

  it('ignores silence', () => {
    const d = new ClapDetector();
    expect(drive(d, quiet(100))).toBe(0);
  });

  it('detects two claps 400 ms apart', () => {
    const d = new ClapDetector();
    expect(
      drive(d, [...quiet(10), ...loud(2), ...quiet(40), ...loud(2), ...quiet(10)]),
    ).toBe(2);
  });

  it('debounces two claps 150 ms apart into one', () => {
    const d = new ClapDetector();
    expect(
      drive(d, [...quiet(10), ...loud(2), ...quiet(15), ...loud(2), ...quiet(10)]),
    ).toBe(1);
  });
});
