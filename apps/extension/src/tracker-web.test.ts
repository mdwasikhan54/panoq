import { describe, expect, it, vi } from 'vitest';
import type { DetectRequest, GestureRequest, HostMessage, SegmentRequest } from '@panoq/core';
import { TrackerWeb, type TrackerWebTransport } from './tracker-web';

function fakeTransport(): TrackerWebTransport & {
  posted: Array<DetectRequest | GestureRequest | SegmentRequest>;
  deliver: (msg: HostMessage) => void;
} {
  const listeners: Array<(msg: HostMessage) => void> = [];
  const posted: Array<DetectRequest | GestureRequest | SegmentRequest> = [];
  return {
    posted,
    dispose: vi.fn(),
    postMessage: (msg: DetectRequest | GestureRequest | SegmentRequest) => {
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
  it('has kind web and returns null before init', async () => {
    const tracker = new TrackerWeb({ createTransport: () => fakeTransport() });
    expect(tracker.kind).toBe('web');
    expect(await tracker.detect(bitmap())).toBeNull();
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
    expect(detections).not.toBeNull();
    expect(detections).toHaveLength(1);
    expect(detections![0]!.box).toEqual({ x: 10, y: 20, width: 30, height: 40, score: 0.9 });
    expect(detections![0]!.keypoints).toEqual([]);
    tracker.dispose();
  });

  it('init resolves even if the host never becomes ready', async () => {
    const tracker = new TrackerWeb({ createTransport: () => fakeTransport(), readyTimeoutMs: 10 });
    await tracker.init();
    // Unknown, not "no face": the host never answered.
    expect(await tracker.detect(bitmap())).toBeNull();
    tracker.dispose();
  });

  it('returns null when detection errors or times out', async () => {
    const created: Array<ReturnType<typeof fakeTransport>> = [];
    const tracker = new TrackerWeb({
      createTransport: () => {
        const t = fakeTransport();
        created.push(t);
        return t;
      },
      timeoutMs: 10,
      readyTimeoutMs: 10,
    });
    await tracker.init();
    // init retried, so the live client sits on the last transport.
    const transport = created.at(-1)!;
    const detecting = tracker.detect(bitmap());
    const req = transport.posted[0]!;
    transport.deliver({ type: 'panoq-detect-error', id: req.id, message: 'worker failed' });
    expect(await detecting).toBeNull();
    // Timeout path: a second detect with no reply at all.
    expect(await tracker.detect(bitmap())).toBeNull();
    expect(tracker.getStatus().detects).toBe(2);
    // Both the error and the timeout resolve null, so both count.
    expect(tracker.getStatus().detectTimeouts).toBe(2);
    tracker.dispose();
  });

  it('records a host error in status', async () => {
    const transport = fakeTransport();
    const tracker = new TrackerWeb({ createTransport: () => transport, readyTimeoutMs: 10 });
    const init = tracker.init();
    transport.deliver({ type: 'panoq-host-error', message: 'wasm failed to load' });
    await init;
    expect(tracker.getStatus().ready).toBe(false);
    expect(tracker.getStatus().lastError).toBe('wasm failed to load');
    tracker.dispose();
  });

  it('records a timeout error when the host stays silent', async () => {
    const tracker = new TrackerWeb({ createTransport: () => fakeTransport(), readyTimeoutMs: 10 });
    await tracker.init();
    expect(tracker.getStatus().ready).toBe(false);
    expect(tracker.getStatus().lastError).toBe('inference host did not answer');
    tracker.dispose();
  });

  it('records an init failure instead of dying silently', async () => {
    const tracker = new TrackerWeb({
      createTransport: () => {
        throw new Error('no document yet');
      },
      readyTimeoutMs: 10,
    });
    await tracker.init();
    expect(tracker.getStatus().ready).toBe(false);
    expect(tracker.getStatus().lastError).toBe('init failed: no document yet');
    // No client exists, so detect stays unknown — but it must not throw.
    expect(await tracker.detect(bitmap())).toBeNull();
    expect(tracker.getStatus().detects).toBe(0);
    tracker.dispose();
  });

  it('fails fast when the host reports an error instead of waiting out the timeout', async () => {
    const transports = [fakeTransport(), fakeTransport(), fakeTransport()];
    let n = 0;
    const tracker = new TrackerWeb({
      createTransport: () => {
        const t = transports[n++]!;
        // Each attempt's host answers with an error as soon as its
        // listener is attached (the setTimeout fires after init's
        // synchronous setup, well before the 5 s wait elapses).
        setTimeout(() => t.deliver({ type: 'panoq-host-error', message: 'wasm failed' }), 0);
        return t;
      },
      timeoutMs: 100,
      readyTimeoutMs: 5000,
    });
    const start = Date.now();
    await tracker.init();
    // Without the drain, init would burn 3 x 5 s of silent waiting.
    expect(Date.now() - start).toBeLessThan(2000);
    expect(tracker.getStatus().ready).toBe(false);
    expect(tracker.getStatus().lastError).toBe('wasm failed');
    expect(n).toBe(3);
    tracker.dispose();
  });

  it('retries init with a fresh transport when the host never answers', async () => {
    let created = 0;
    const tracker = new TrackerWeb({
      createTransport: () => {
        created++;
        return fakeTransport();
      },
      readyTimeoutMs: 10,
    });
    await tracker.init();
    expect(created).toBe(3);
    expect(tracker.getStatus().ready).toBe(false);
    tracker.dispose();
  });

  it('init on the second attempt still becomes ready', async () => {
    const created: Array<ReturnType<typeof fakeTransport>> = [];
    const tracker = new TrackerWeb({
      createTransport: () => {
        const t = fakeTransport();
        created.push(t);
        return t;
      },
      readyTimeoutMs: 10,
    });
    const init = tracker.init();
    // First transport stays silent; the retry's transport answers
    // mid-wait (attempt 1 runs ~10–20 ms in).
    setTimeout(() => created.at(-1)?.deliver({ type: 'panoq-host-ready' }), 15);
    await init;
    expect(tracker.getStatus().ready).toBe(true);
    // The silent first attempt's timeout error is cleared on ready.
    expect(tracker.getStatus().lastError).toBeNull();
    tracker.dispose();
  });

  it('watchdog retries init in the background until the host answers', async () => {
    const created: Array<ReturnType<typeof fakeTransport>> = [];
    const tracker = new TrackerWeb({
      createTransport: () => {
        const t = fakeTransport();
        created.push(t);
        return t;
      },
      readyTimeoutMs: 10,
      watchdogDelayMs: 30,
    });
    await tracker.init();
    expect(tracker.getStatus().ready).toBe(false);
    expect(created).toHaveLength(3);
    // The watchdog's retry creates fresh transports in the background.
    await new Promise((r) => setTimeout(r, 120));
    expect(created.length).toBeGreaterThan(3);
    created.at(-1)?.deliver({ type: 'panoq-host-ready' });
    await new Promise((r) => setTimeout(r, 60));
    expect(tracker.getStatus().ready).toBe(true);
    const afterReady = created.length;
    await new Promise((r) => setTimeout(r, 100));
    expect(created.length).toBe(afterReady);
    tracker.dispose();
  });

  it('dispose calls the transport dispose', async () => {
    const created: Array<ReturnType<typeof fakeTransport>> = [];
    const tracker = new TrackerWeb({
      createTransport: () => {
        const t = fakeTransport();
        created.push(t);
        return t;
      },
      readyTimeoutMs: 10,
    });
    await tracker.init();
    tracker.dispose();
    // Three transports were created (two retries); each is disposed
    // exactly once — the superseded ones on retry, the live one here.
    expect(created).toHaveLength(3);
    created.forEach((t) => expect(t.dispose).toHaveBeenCalledTimes(1));
    expect(await tracker.detect(bitmap())).toBeNull();
  });
});

describe('TrackerWeb.segment', () => {
  it('returns the person mask once the host is ready', async () => {
    const transport = fakeTransport();
    const tracker = new TrackerWeb({ createTransport: () => transport, timeoutMs: 100, readyTimeoutMs: 10 });
    await tracker.init();
    transport.deliver({ type: 'panoq-host-ready' });
    const mask = new Float32Array([0, 1, 0.5]);
    const p = tracker.segment(bitmap());
    transport.deliver({ type: 'panoq-segment-result', id: 1, mask, width: 3, height: 1 });
    await expect(p).resolves.toEqual({ mask, width: 3, height: 1 });
  });

  it('returns null when the host never answers a segment', async () => {
    const transport = fakeTransport();
    const tracker = new TrackerWeb({ createTransport: () => transport, timeoutMs: 10, readyTimeoutMs: 10 });
    await tracker.init();
    transport.deliver({ type: 'panoq-host-ready' });
    await expect(tracker.segment(bitmap())).resolves.toBeNull();
  });
});

describe('TrackerWeb.detectGestures', () => {
  it('returns recognised gestures once the host is ready', async () => {
    const transport = fakeTransport();
    const tracker = new TrackerWeb({ createTransport: () => transport, timeoutMs: 100, readyTimeoutMs: 10 });
    await tracker.init();
    transport.deliver({ type: 'panoq-host-ready' });
    const gestures = [{ category: 'Thumb_Up', score: 0.9, handedness: 'Right' as const, landmarks: [] }];
    const p = tracker.detectGestures(bitmap());
    transport.deliver({ type: 'panoq-gesture-result', id: 1, gestures });
    await expect(p).resolves.toEqual(gestures);
  });

  it('returns [] when the host never answers', async () => {
    const transport = fakeTransport();
    const tracker = new TrackerWeb({ createTransport: () => transport, timeoutMs: 10, readyTimeoutMs: 10 });
    await tracker.init();
    transport.deliver({ type: 'panoq-host-ready' });
    await expect(tracker.detectGestures(bitmap())).resolves.toEqual([]);
  });
});
