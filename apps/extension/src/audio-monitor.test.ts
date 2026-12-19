import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioMonitor, DOUBLE_CLAP_WINDOW_MS, rmsFromTimeDomain } from './audio-monitor';

/** A fake analyser that plays a scripted RMS sequence, one poll per call. */
function scriptedAnalyser(levels: number[]) {
  let i = 0;
  return {
    fftSize: 512,
    getByteTimeDomainData(arr: Uint8Array) {
      const level = levels[Math.min(i++, levels.length - 1)] ?? 0;
      // A constant offset from centre 128 gives RMS == level.
      arr.fill(128 + Math.round(level * 127));
    },
  };
}

describe('rmsFromTimeDomain', () => {
  it('is 0 for silence and ~1 for full-scale', () => {
    expect(rmsFromTimeDomain(new Uint8Array(512).fill(128))).toBe(0);
    expect(rmsFromTimeDomain(new Uint8Array(512).fill(255))).toBeCloseTo(127 / 128, 2);
  });
});

describe('DOUBLE_CLAP_WINDOW_MS', () => {
  it('is 600 ms', () => {
    expect(DOUBLE_CLAP_WINDOW_MS).toBe(600);
  });
});

describe('AudioMonitor', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires on two claps within the window', () => {
    const onDoubleClap = vi.fn();
    // Quiet, clap, 300 ms of quiet, clap — each level is one 10 ms poll.
    // The 300 ms gap clears the detector's 250 ms refractory but stays
    // inside the 600 ms double-clap window.
    const levels = [0, 0, 0.9, ...Array(30).fill(0), 0.9, 0, 0];
    const monitor = new AudioMonitor({ analyser: scriptedAnalyser(levels), onDoubleClap });
    monitor.start();
    vi.advanceTimersByTime(360);
    expect(onDoubleClap).toHaveBeenCalledTimes(1);
    monitor.stop();
  });

  it('does not fire on a single clap', () => {
    const onDoubleClap = vi.fn();
    const levels = [0, 0, 0.9, 0, 0, 0, 0, 0, 0];
    const monitor = new AudioMonitor({ analyser: scriptedAnalyser(levels), onDoubleClap });
    monitor.start();
    vi.advanceTimersByTime(90);
    expect(onDoubleClap).not.toHaveBeenCalled();
    monitor.stop();
  });

  it('does not fire when the two claps are too far apart', () => {
    const onDoubleClap = vi.fn();
    // Clap at poll 2, then 70 quiet polls (700 ms), then a second clap.
    const levels = [0, 0, 0.9, ...Array(70).fill(0), 0.9, 0, 0];
    const monitor = new AudioMonitor({ analyser: scriptedAnalyser(levels), onDoubleClap });
    monitor.start();
    vi.advanceTimersByTime(760);
    expect(onDoubleClap).not.toHaveBeenCalled();
    monitor.stop();
  });

  it('does not fire on sustained loud sound', () => {
    const onDoubleClap = vi.fn();
    const levels = Array(30).fill(0.9);
    const monitor = new AudioMonitor({ analyser: scriptedAnalyser(levels), onDoubleClap });
    monitor.start();
    vi.advanceTimersByTime(300);
    expect(onDoubleClap).not.toHaveBeenCalled();
    monitor.stop();
  });
});
