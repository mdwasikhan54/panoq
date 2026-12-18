import { describe, expect, it, vi } from 'vitest';
import { wrapGetUserMedia, type StreamLike, type TrackLike } from './camera-wrap';

function fakeTrack(kind: 'video' | 'audio', id: string): TrackLike {
  return { kind, id, stop: vi.fn() };
}

function fakeStream(tracks: TrackLike[]): StreamLike & { _tracks: TrackLike[] } {
  return {
    _tracks: tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
  };
}

describe('wrapGetUserMedia', () => {
  it('replaces the video track and keeps audio when enabled', async () => {
    const video = fakeTrack('video', 'v1');
    const audio = fakeTrack('audio', 'a1');
    const original = vi.fn(async () => fakeStream([video, audio]) as unknown as MediaStream);
    const processed = fakeTrack('video', 'p1');
    let outTracks: TrackLike[] = [];
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => processed,
      isEnabled: () => true,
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

  it('returns the original stream untouched when disabled', async () => {
    const video = fakeTrack('video', 'v1');
    const stream = fakeStream([video]) as unknown as MediaStream;
    const original = vi.fn(async () => stream);
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => fakeTrack('video', 'p1'),
      isEnabled: () => false,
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
      isEnabled: () => true,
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
      isEnabled: () => true,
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
    const wrapped = wrapGetUserMedia(original, {
      processVideoTrack: () => null,
      isEnabled: () => true,
      createStream: (tracks) => fakeStream(tracks) as unknown as MediaStream,
    });
    await expect(wrapped({ video: true })).rejects.toThrow('Permission denied');
  });
});
