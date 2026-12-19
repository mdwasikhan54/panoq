import { describe, expect, it, vi } from 'vitest';
import { validateSettings } from '@panoq/core';
import { wrapGetUserMedia } from './camera-wrap';
import { BackgroundEffectRenderer } from './background-effect';
import type { TrackLike } from './camera-wrap';

function track(id: string, kind = 'video'): TrackLike {
  return { kind, id, readyState: 'live', stop: () => {} };
}

describe('fault injection: hostile settings', () => {
  it('survives null, arrays and wrong types everywhere', () => {
    const bad = [
      null,
      undefined,
      [],
      { framing: 'yes' },
      { framing: { enabled: 'yes', padding: 'wide', zoom: -5, smoothing: 99 } },
      { features: [1, 2, 3] },
      { features: { clapToggle: 1 } },
      { sites: 'meet.google.com' },
      { panicKey: 80 },
      { enhancement: ['auto'] },
      { backgroundEffect: { mode: 'blur' } },
    ];
    for (const partial of bad) {
      expect(() => validateSettings(partial as never)).not.toThrow();
      const s = validateSettings(partial as never);
      expect(s.framing.enabled).toBe(true);
      expect(s.backgroundEffect).toBe('off');
      expect(typeof s.lowPower).toBe('boolean');
    }
  });
});

describe('fault injection: the wrap', () => {
  it('a throwing track fails the whole call open to the original stream', async () => {
    const processed = track('out-1');
    const original = async () => ({
      getVideoTracks: () => [track('src-1'), track('src-2')],
      getAudioTracks: () => [],
    });
    const wrapped = wrapGetUserMedia(original as never, {
      processVideoTrack: (t) => {
        if (t.id === 'src-2') throw new Error('boom');
        return processed as never;
      },
      getSettings: () => ({ ...validateSettings(), framing: { ...validateSettings().framing, enabled: true } }),
      createStream: (tracks) => ({ getVideoTracks: () => tracks }) as never,
    });
    const stream = await wrapped({ video: true });
    // The wrap's contract is whole-call fail-open: one throwing track
    // returns the original stream untouched, and the call still resolves.
    expect(stream.getVideoTracks().map((t) => t.id)).toEqual(['src-1', 'src-2']);
  });
});

describe('fault injection: background effect with a NaN mask', () => {
  it('renders without throwing', () => {
    const canvases: { width: number; height: number; getContext: () => unknown }[] = [];
    const r = new BackgroundEffectRenderer({
      createCanvas: (w, h) => {
        const c = {
          width: w,
          height: h,
          getContext: () => ({
            drawImage: () => {},
            fillRect: () => {},
            createImageData: (cw: number, ch: number) => ({
              width: cw,
              height: ch,
              data: new Uint8ClampedArray(cw * ch * 4),
            }),
            putImageData: () => {},
          }),
        };
        canvases.push(c as never);
        return c as never;
      },
    });
    const mask = new Float32Array([NaN, Infinity, -Infinity, 0.5]);
    expect(() =>
      r.render({} as HTMLVideoElement, mask, 2, 2, 'blur', 64, 48),
    ).not.toThrow();
  });
});
