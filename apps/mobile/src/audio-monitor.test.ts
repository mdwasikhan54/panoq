import { describe, expect, it, vi } from 'vitest';

// expo-av is native code — it cannot load in node, so the tests mock
// it. The double-clap logic under test never touches the mic; the
// expo-av source is only constructed, never started, here.
vi.mock('expo-av', () => ({
  Audio: {
    requestPermissionsAsync: vi.fn(),
    setAudioModeAsync: vi.fn(),
    Recording: { createAsync: vi.fn(), OptionsPresets: { LOW_QUALITY: {} } },
  },
}));

import { DOUBLE_CLAP_WINDOW_MS, MobileAudioMonitor, dbToLevel, type LevelSource } from './audio-monitor';

describe('dbToLevel', () => {
  it('maps silence to ~0 and 0 dB to 1', () => {
    expect(dbToLevel(-160)).toBeCloseTo(0, 6);
    expect(dbToLevel(0)).toBe(1);
    expect(dbToLevel(-20)).toBeCloseTo(0.1, 6);
    expect(dbToLevel(-6)).toBeCloseTo(0.5, 2);
  });

  it('clamps and fails closed on bad input', () => {
    expect(dbToLevel(10)).toBe(1);
    expect(dbToLevel(-300)).toBe(0);
    expect(dbToLevel(NaN)).toBe(0);
  });
});

describe('DOUBLE_CLAP_WINDOW_MS', () => {
  it('is 600 ms, the same as the extension', () => {
    expect(DOUBLE_CLAP_WINDOW_MS).toBe(600);
  });
});

function fakeSource(): { source: LevelSource; emit: (level: number, now: number) => void } {
  let listener: ((level: number, now: number) => void) | null = null;
  return {
    source: {
      start: async (onLevel) => {
        listener = onLevel;
      },
      stop: async () => {
        listener = null;
      },
    },
    emit: (level, now) => {
      listener?.(level, now);
    },
  };
}

describe('MobileAudioMonitor', () => {
  // A clap is a spike that falls back fast (the core detector only
  // fires on the fall), so each test clap is spike + quiet gap. The
  // gap must be near-silent (0.01): the detector's drop level sits at
  // floor * 2, and 0.05 would still count as loud.
  const clap = (emit: (level: number, now: number) => void, at: number) => {
    emit(0.9, at);
    emit(0.01, at + 50);
  };

  it('fires on two claps within the window', async () => {
    const { source, emit } = fakeSource();
    const onDoubleClap = vi.fn();
    const monitor = new MobileAudioMonitor(source, onDoubleClap);
    await monitor.start();
    clap(emit, 1000);
    expect(onDoubleClap).not.toHaveBeenCalled();
    clap(emit, 1400);
    expect(onDoubleClap).toHaveBeenCalledTimes(1);
    await monitor.stop();
  });

  it('does not fire on a single clap or on claps too far apart', async () => {
    const { source, emit } = fakeSource();
    const onDoubleClap = vi.fn();
    const monitor = new MobileAudioMonitor(source, onDoubleClap);
    await monitor.start();
    clap(emit, 1000);
    clap(emit, 2000);
    expect(onDoubleClap).not.toHaveBeenCalled();
    await monitor.stop();
  });

  it('ignores quiet levels', async () => {
    const { source, emit } = fakeSource();
    const onDoubleClap = vi.fn();
    const monitor = new MobileAudioMonitor(source, onDoubleClap);
    await monitor.start();
    emit(0.01, 1000);
    emit(0.01, 1200);
    expect(onDoubleClap).not.toHaveBeenCalled();
    await monitor.stop();
  });
});
