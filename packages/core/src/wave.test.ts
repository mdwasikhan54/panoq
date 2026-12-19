import { describe, expect, it } from 'vitest';
import { WAVE_CONFIG, WaveDetector } from './wave';

describe('WAVE_CONFIG', () => {
  it('needs 3 reversals in 1.5 s', () => {
    expect(WAVE_CONFIG.reversals).toBe(3);
    expect(WAVE_CONFIG.windowMs).toBe(1500);
  });
});

function waveSamples(detector: WaveDetector, xs: number[], startMs = 0, stepMs = 200): ('triggered' | null)[] {
  return xs.map((x, i) => detector.update(x, startMs + i * stepMs));
}

describe('WaveDetector', () => {
  it('drops NaN samples instead of storing them', () => {
    const w = new WaveDetector();
    expect(w.update(NaN, 1000)).toBeNull();
    expect(w.update(0.5, 1100)).toBeNull();
  });

  it('fires on a side-to-side wave', () => {
    const d = new WaveDetector();
    // Wrist swings left-right-left-right, 200 ms apart.
    const results = waveSamples(d, [0.5, 0.62, 0.4, 0.62, 0.4, 0.62, 0.4]);
    expect(results).toContain('triggered');
  });

  it('does not fire on a single sweep', () => {
    const d = new WaveDetector();
    const results = waveSamples(d, [0.2, 0.35, 0.5, 0.65, 0.8]);
    expect(results).not.toContain('triggered');
  });

  it('does not fire on a slow drift', () => {
    const d = new WaveDetector();
    const results = waveSamples(d, [0.5, 0.51, 0.52, 0.51, 0.52, 0.51, 0.52]);
    expect(results).not.toContain('triggered');
  });

  it('does not fire on tiny wiggles', () => {
    const d = new WaveDetector();
    const results = waveSamples(d, [0.5, 0.53, 0.48, 0.53, 0.48, 0.53, 0.48]);
    expect(results).not.toContain('triggered');
  });

  it('fires at most once per wave (cooldown)', () => {
    const d = new WaveDetector();
    const results = waveSamples(d, [0.5, 0.62, 0.4, 0.62, 0.4, 0.62, 0.4, 0.62, 0.4, 0.62, 0.4], 0, 200);
    expect(results.filter((r) => r === 'triggered')).toHaveLength(1);
  });
});
