import { describe, expect, it, vi } from 'vitest';
import type { DetectRequest, HostMessage } from '@panoq/core';
import { TrackerWeb, type TrackerWebTransport } from './tracker-web';

function fakeTransport(): TrackerWebTransport & {
  posted: DetectRequest[];
  deliver: (msg: HostMessage) => void;
} {
  const listeners: Array<(msg: HostMessage) => void> = [];
  const posted: DetectRequest[] = [];
  return {
    posted,
    dispose: vi.fn(),
    postMessage: (msg: DetectRequest) => {
      posted.push(msg);
    },
    addListener: (fn: (msg: HostMessage) => void) => {
      listeners.push(fn);
    },
    deliver: (msg: HostMessage) => listeners.forEach((fn) => fn(msg)),
  };
}

const bitmap = () => ({}) as ImageBitmap;

describe('TrackerWeb', () => {
  it('has kind web and returns [] before init', async () => {
    const tracker = new TrackerWeb({ createTransport: () => fakeTransport() });
    expect(tracker.kind).toBe('web');
    expect(await tracker.detect(bitmap())).toEqual([]);
  });

  it('detects faces once the host is ready', async () => {
    const transport = fakeTransport();
    const tracker = new TrackerWeb({ createTransport: () => transport, timeoutMs: 100, readyTimeoutMs: 50 });
    const init = tracker.init();
    transport.deliver({ type: 'panoq-host-ready' });
    await init;
    const detecting = tracker.detect(bitmap());
    const req = transport.posted[0]!;
    expect(req.type).toBe('panoq-detect');
    transport.deliver({
      type: 'panoq-detect-result',
      id: req.id,
      boxes: [{ x: 10, y: 20, width: 30, height: 40, score: 0.9 }],
    });
    const detections = await detecting;
    expect(detections).toHaveLength(1);
    expect(detections[0]!.box).toEqual({ x: 10, y: 20, width: 30, height: 40, score: 0.9 });
    expect(detections[0]!.keypoints).toEqual([]);
    tracker.dispose();
  });

  it('init resolves even if the host never becomes ready', async () => {
    const tracker = new TrackerWeb({ createTransport: () => fakeTransport(), readyTimeoutMs: 10 });
    await tracker.init();
    expect(await tracker.detect(bitmap())).toEqual([]);
    tracker.dispose();
  });

  it('returns [] when detection errors or times out', async () => {
    const transport = fakeTransport();
    const tracker = new TrackerWeb({ createTransport: () => transport, timeoutMs: 10, readyTimeoutMs: 10 });
    await tracker.init();
    const detecting = tracker.detect(bitmap());
    const req = transport.posted[0]!;
    transport.deliver({ type: 'panoq-detect-error', id: req.id, message: 'worker failed' });
    expect(await detecting).toEqual([]);
    // Timeout path: a second detect with no reply at all.
    expect(await tracker.detect(bitmap())).toEqual([]);
    tracker.dispose();
  });

  it('dispose calls the transport dispose', async () => {
    const transport = fakeTransport();
    const tracker = new TrackerWeb({ createTransport: () => transport, readyTimeoutMs: 10 });
    await tracker.init();
    tracker.dispose();
    expect(transport.dispose).toHaveBeenCalledTimes(1);
    expect(await tracker.detect(bitmap())).toEqual([]);
  });
});
