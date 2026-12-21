import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type PanoqSettings } from '@panoq/core';
import {
  applySettingsToDocument,
  createSettingsMirror,
  wrapGetUserMedia,
  type DocumentLike,
  type StreamLike,
  type TrackLike,
} from './camera-wrap';

function fakeTrack(kind: 'video' | 'audio', id: string): TrackLike & { stop: ReturnType<typeof vi.fn> } {
  return { kind, id, readyState: 'live', onended: null, stop: vi.fn() };
}

function fakeStream(tracks: TrackLike[]): StreamLike & { _tracks: TrackLike[] } {
  return {
    _tracks: tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
  };
}

function fakeDocument(): DocumentLike & { attrs: Map<string, string> } {
  const attrs = new Map<string, string>();
  return {
    attrs,
    documentElement: {
      getAttribute: (n: string) => attrs.get(n) ?? null,
      setAttribute: (n: string, v: string) => {
        attrs.set(n, v);
      },
    },
  };
}

const enabledDeps = (overrides: Record<string, unknown> = {}) => ({
  processVideoTrack: () => fakeTrack('video', 'p1'),
  getSettings: () => ({ ...DEFAULT_SETTINGS }),
  createStream: (tracks: TrackLike[]) => fakeStream(tracks) as unknown as MediaStream,
  ...overrides,
});

describe('wrapGetUserMedia', () => {
  it('replaces the video track and keeps audio when enabled', async () => {
    const video = fakeTrack('video', 'v1');
    const audio = fakeTrack('audio', 'a1');
    const original = vi.fn(async () => fakeStream([video, audio]) as unknown as MediaStream);
    const processed = fakeTrack('video', 'p1');
    let outTracks: TrackLike[] = [];
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => processed,
      getSettings: () => ({ ...DEFAULT_SETTINGS }),
      createStream: (tracks) => {
        outTracks = tracks;
        return fakeStream(tracks) as unknown as MediaStream;
      },
    });
    await wrapped({ video: true, audio: true });
    expect(outTracks[0]).toBe(processed);
    expect(outTracks).toContain(audio);
    expect(outTracks).not.toContain(video);
  });

  it('returns the original stream untouched when framing is disabled', async () => {
    const video = fakeTrack('video', 'v1');
    const stream = fakeStream([video]) as unknown as MediaStream;
    const original = vi.fn(async () => stream);
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => fakeTrack('video', 'p1'),
      getSettings: () => ({ ...DEFAULT_SETTINGS, framing: { ...DEFAULT_SETTINGS.framing, enabled: false } }),
      createStream: () => {
        throw new Error('must not be called');
      },
    });
    const out = await wrapped({ video: true });
    expect(out).toBe(stream);
  });

  it('fails open to the original stream when processing throws', async () => {
    const video = fakeTrack('video', 'v1');
    const stream = fakeStream([video]) as unknown as MediaStream;
    const original = vi.fn(async () => stream);
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => {
        throw new Error('canvas exploded');
      },
      getSettings: () => ({ ...DEFAULT_SETTINGS }),
      createStream: (tracks) => fakeStream(tracks) as unknown as MediaStream,
    });
    const out = await wrapped({ video: true });
    expect(out).toBe(stream);
  });

  it('passes through a stream with no video track', async () => {
    const audio = fakeTrack('audio', 'a1');
    const stream = fakeStream([audio]) as unknown as MediaStream;
    const original = vi.fn(async () => stream);
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => fakeTrack('video', 'p1'),
      getSettings: () => ({ ...DEFAULT_SETTINGS }),
      createStream: () => {
        throw new Error('must not be called');
      },
    });
    const out = await wrapped({ audio: true });
    expect(out).toBe(stream);
  });

  it('lets a getUserMedia rejection propagate', async () => {
    const original = vi.fn(async () => {
      throw new DOMException('Permission denied', 'NotAllowedError');
    });
    const wrapped = wrapGetUserMedia(original, enabledDeps());
    await expect(wrapped({ video: true })).rejects.toThrow('Permission denied');
  });

  it('processes every video track', async () => {
    const v1 = fakeTrack('video', 'v1');
    const v2 = fakeTrack('video', 'v2');
    const original = vi.fn(async () => fakeStream([v1, v2]) as unknown as MediaStream);
    let outTracks: TrackLike[] = [];
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: (t) => fakeTrack('video', `p-${t.id}`),
      getSettings: () => ({ ...DEFAULT_SETTINGS }),
      createStream: (tracks) => {
        outTracks = tracks;
        return fakeStream(tracks) as unknown as MediaStream;
      },
    });
    await wrapped({ video: true });
    expect(outTracks).toHaveLength(2);
    expect(outTracks.map((t) => t.id)).toEqual(['p-v1', 'p-v2']);
  });

  it('passes a track through when its processing returns null', async () => {
    const v1 = fakeTrack('video', 'v1');
    const v2 = fakeTrack('video', 'v2');
    const original = vi.fn(async () => fakeStream([v1, v2]) as unknown as MediaStream);
    let outTracks: TrackLike[] = [];
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: (t) => (t.id === 'v1' ? null : fakeTrack('video', 'p-v2')),
      getSettings: () => ({ ...DEFAULT_SETTINGS }),
      createStream: (tracks) => {
        outTracks = tracks;
        return fakeStream(tracks) as unknown as MediaStream;
      },
    });
    await wrapped({ video: true });
    expect(outTracks).toContain(v1);
    expect(outTracks.map((t) => t.id)).toContain('p-v2');
  });

  it('passes an ended track through unprocessed', async () => {
    const video = fakeTrack('video', 'v1');
    video.readyState = 'ended';
    const original = vi.fn(async () => fakeStream([video]) as unknown as MediaStream);
    let outTracks: TrackLike[] = [];
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => fakeTrack('video', 'p1'),
      getSettings: () => ({ ...DEFAULT_SETTINGS }),
      createStream: (tracks) => {
        outTracks = tracks;
        return fakeStream(tracks) as unknown as MediaStream;
      },
    });
    await wrapped({ video: true });
    expect(outTracks).toEqual([video]);
  });

  it('stopping the outgoing track stops the source and releases once', async () => {
    const video = fakeTrack('video', 'v1');
    const processed = fakeTrack('video', 'p1');
    const originalStop = processed.stop; // the wrapper replaces stop with release
    const onRelease = vi.fn();
    const original = vi.fn(async () => fakeStream([video]) as unknown as MediaStream);
    let outTracks: TrackLike[] = [];
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => processed,
      getSettings: () => ({ ...DEFAULT_SETTINGS }),
      createStream: (tracks) => {
        outTracks = tracks;
        return fakeStream(tracks) as unknown as MediaStream;
      },
      onRelease,
    });
    await wrapped({ video: true });
    const out = outTracks[0]!;
    out.stop();
    out.stop(); // second stop is a no-op
    expect(video.stop).toHaveBeenCalledTimes(1);
    expect(originalStop).toHaveBeenCalledTimes(1); // the original stop, via release
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(onRelease).toHaveBeenCalledWith(video);
  });

  it('a source that ends stops the processed track', async () => {
    const video = fakeTrack('video', 'v1');
    const processed = fakeTrack('video', 'p1');
    const originalStop = processed.stop; // the wrapper replaces stop with release
    const original = vi.fn(async () => fakeStream([video]) as unknown as MediaStream);
    let outTracks: TrackLike[] = [];
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => processed,
      getSettings: () => ({ ...DEFAULT_SETTINGS }),
      createStream: (tracks) => {
        outTracks = tracks;
        return fakeStream(tracks) as unknown as MediaStream;
      },
    });
    await wrapped({ video: true });
    expect(outTracks[0]).toBe(processed);
    video.onended?.(new Event('ended'));
    expect(originalStop).toHaveBeenCalledTimes(1);
    expect(video.stop).toHaveBeenCalledTimes(1);
  });
});

describe('settings mirror', () => {
  it('reads settings from the document and caches by version', () => {
    const doc = fakeDocument();
    const mirror = createSettingsMirror(doc);
    expect(mirror.getSettings()).toEqual(DEFAULT_SETTINGS);
    const custom = { ...DEFAULT_SETTINGS, framing: { ...DEFAULT_SETTINGS.framing, zoom: 2 } };
    applySettingsToDocument(doc, custom, 'example.com');
    expect(mirror.getSettings().framing.zoom).toBe(2);
    const again = mirror.getSettings();
    expect(again).toBe(mirror.getSettings()); // cached: same object
    applySettingsToDocument(doc, { ...DEFAULT_SETTINGS, framing: { ...DEFAULT_SETTINGS.framing, zoom: 1.5 } }, 'example.com');
    expect(mirror.getSettings().framing.zoom).toBe(1.5);
  });

  it('writes only the current site flag, not the whole sites map', () => {
    const doc = fakeDocument();
    const settings = { ...DEFAULT_SETTINGS, sites: { 'a.com': false, 'b.com': false } };
    applySettingsToDocument(doc, settings, 'a.com');
    const written = JSON.parse(doc.attrs.get('data-panoq-settings')!) as PanoqSettings;
    expect(written.sites).toEqual({ 'a.com': false });
    // The mirror still reads the current site's flag correctly.
    const mirror = createSettingsMirror(doc);
    expect(mirror.getSettings().sites).toEqual({ 'a.com': false });
  });

  it('falls back to defaults on bad JSON and clamps bad values', () => {
    const doc = fakeDocument();
    doc.documentElement.setAttribute('data-panoq-settings', '{not json');
    doc.documentElement.setAttribute('data-panoq-settings-version', '1');
    const mirror = createSettingsMirror(doc);
    expect(mirror.getSettings()).toEqual(DEFAULT_SETTINGS);
    doc.documentElement.setAttribute(
      'data-panoq-settings',
      JSON.stringify({ version: 1, framing: { zoom: 9, panRange: -1 } }),
    );
    doc.documentElement.setAttribute('data-panoq-settings-version', '2');
    const settings = mirror.getSettings();
    expect(settings.framing.zoom).toBe(3);
    expect(settings.framing.panRange).toBe(0);
  });

  it('applySettingsToDocument bumps the version', () => {
    const doc = fakeDocument();
    applySettingsToDocument(doc, DEFAULT_SETTINGS, 'example.com');
    expect(doc.attrs.get('data-panoq-settings-version')).toBe('1');
    applySettingsToDocument(doc, DEFAULT_SETTINGS, 'example.com');
    expect(doc.attrs.get('data-panoq-settings-version')).toBe('2');
  });
});

describe('onVideoConstraints', () => {
  it('reports the video constraints of each wrapped call', async () => {
    const seen: Array<MediaTrackConstraints | boolean> = [];
    const wrapped = wrapGetUserMedia(fakeGum([fakeTrack('video', 'v1')]), {
      processVideoTrack: () => null,
      getSettings: () => DEFAULT_SETTINGS,
      createStream: (tracks) => ({ getVideoTracks: () => tracks }) as unknown as MediaStream,
      onVideoConstraints: (v) => seen.push(v),
    });
    await wrapped({ video: { deviceId: 'cam1' }, audio: false });
    await wrapped({ video: true, audio: false });
    expect(seen).toEqual([{ deviceId: 'cam1' }, true]);
  });

  it('does not report when there are no video constraints', async () => {
    const seen: Array<MediaTrackConstraints | boolean> = [];
    const wrapped = wrapGetUserMedia(fakeGum([fakeTrack('video', 'v1')]), {
      processVideoTrack: () => null,
      getSettings: () => DEFAULT_SETTINGS,
      createStream: (tracks) => ({ getVideoTracks: () => tracks }) as unknown as MediaStream,
      onVideoConstraints: (v) => seen.push(v),
    });
    await wrapped({ audio: true });
    expect(seen).toEqual([]);
  });
});

describe('isReleaseSuppressed', () => {
  it('does not release the pipeline when the source ends while suppressed', async () => {
    const released: unknown[] = [];
    let suppressed = true;
    const source = fakeTrack('video', 'v1');
    const processed = fakeTrack('video', 'p1');
    const wrapped = wrapGetUserMedia(fakeGum([source]), {
      processVideoTrack: () => processed,
      getSettings: () => DEFAULT_SETTINGS,
      createStream: (tracks) => ({ getVideoTracks: () => tracks }) as unknown as MediaStream,
      onRelease: (s) => released.push(s),
      isReleaseSuppressed: () => suppressed,
    });
    await wrapped({ video: true, audio: false });
    // Source ends while suppressed (clap-off): no release.
    source.onended?.({} as Event);
    expect(released).toEqual([]);
    // Unsuppress and end again: release runs exactly once.
    suppressed = false;
    source.onended?.({} as Event);
    expect(released).toHaveLength(1);
    source.onended?.({} as Event);
    expect(released).toHaveLength(1);
  });

  it('still releases when the processed track is stopped while suppressed', async () => {
    const released: unknown[] = [];
    const processed = fakeTrack('video', 'p1');
    const source = fakeTrack('video', 'v1');
    const wrapped = wrapGetUserMedia(fakeGum([source]), {
      processVideoTrack: () => processed,
      getSettings: () => DEFAULT_SETTINGS,
      createStream: (tracks) => ({ getVideoTracks: () => tracks }) as unknown as MediaStream,
      onRelease: (s) => released.push(s),
      isReleaseSuppressed: () => true,
    });
    const stream = await wrapped({ video: true, audio: false });
    const out = stream.getVideoTracks()[0]!;
    out.stop();
    expect(released).toHaveLength(1);
  });
});

function fakeGum(tracks: TrackLike[]) {
  return async () => fakeStream(tracks) as unknown as MediaStream;
}
