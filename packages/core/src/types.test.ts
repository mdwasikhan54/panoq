import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  toDetection,
  validateSettings,
  type Detection,
  type Tracker,
} from './types';

describe('DEFAULT_SETTINGS', () => {
  it('has framing on, auto enhancement, all fun features on', () => {
    expect(DEFAULT_SETTINGS.framing.enabled).toBe(true);
    expect(DEFAULT_SETTINGS.enhancement).toBe('auto');
    expect(Object.values(DEFAULT_SETTINGS.features).every(Boolean)).toBe(true);
    expect(DEFAULT_SETTINGS.panicKey).toBe('KeyP');
  });
});

describe('validateSettings', () => {
  it('returns defaults for an empty object', () => {
    expect(validateSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(validateSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps a boolean reduceMotion and resets a non-boolean to off', () => {
    expect(validateSettings({ reduceMotion: true }).reduceMotion).toBe(true);
    expect(validateSettings({ reduceMotion: 1 as never }).reduceMotion).toBe(false);
  });

  it('keeps a boolean lowPower and resets a non-boolean to off', () => {
    expect(validateSettings({ lowPower: true }).lowPower).toBe(true);
    expect(validateSettings({ lowPower: 'yes' as never }).lowPower).toBe(false);
  });

  it('keeps a valid backgroundEffect and resets a bad one to off', () => {
    expect(validateSettings({ backgroundEffect: 'blur' }).backgroundEffect).toBe('blur');
    expect(validateSettings({ backgroundEffect: 'sparkle' as never }).backgroundEffect).toBe('off');
  });

  it('clamps out-of-range numbers', () => {
    const s = validateSettings({
      framing: { enabled: true, panRange: -1, zoom: 9, smoothing: 2 },
    });
    expect(s.framing.panRange).toBe(0);
    expect(s.framing.zoom).toBe(3);
    expect(s.framing.smoothing).toBe(0.95);
  });

  it('rejects an unknown enhancement preset and an empty panic key', () => {
    const s = validateSettings({ enhancement: 'ultra' as never, panicKey: '' });
    expect(s.enhancement).toBe('auto');
    expect(s.panicKey).toBe('KeyP');
  });

  it('keeps valid overrides', () => {
    const s = validateSettings({ enhancement: 'crisp', framing: { enabled: false, panRange: 0.15, zoom: 1.5, smoothing: 0.1 } });
    expect(s.enhancement).toBe('crisp');
    expect(s.framing.enabled).toBe(false);
    expect(s.framing.zoom).toBe(1.5);
  });
});

describe('toDetection', () => {
  it('wraps a face box with empty keypoints', () => {
    const d = toDetection({ x: 10, y: 20, width: 100, height: 100, score: 0.9 });
    expect(d.box.score).toBe(0.9);
    expect(d.keypoints).toEqual([]);
  });
});

describe('Tracker', () => {
  it('a fake tracker satisfies the interface', async () => {
    const fake: Tracker<string> = {
      kind: 'fake',
      init: async () => {},
      detect: async (frame) => {
        expect(frame).toBe('frame-1');
        const d: Detection = { box: { x: 0, y: 0, width: 10, height: 10, score: 1 }, keypoints: [] };
        return [d];
      },
      dispose: () => {},
    };
    await fake.init();
    const out = await fake.detect('frame-1');
    expect(out).toHaveLength(1);
    fake.dispose();
  });
});

describe('validateSettings sites', () => {
  it('defaults to an empty site map', () => {
    expect(validateSettings().sites).toEqual({});
    expect(DEFAULT_SETTINGS.sites).toEqual({});
  });

  it('keeps boolean overrides and drops anything else', () => {
    const out = validateSettings({ sites: { 'meet.google.com': false, 'zoom.us': true, bad: 'yes' as unknown as boolean } });
    expect(out.sites).toEqual({ 'meet.google.com': false, 'zoom.us': true });
  });

  it('falls back to an empty map for a non-object', () => {
    expect(validateSettings({ sites: 'nope' as unknown as Record<string, boolean> }).sites).toEqual({});
  });
});
