import { describe, expect, it, vi } from 'vitest';
import { VisionClient, type FaceBox, type HostMessage, type VisionTransport } from './vision-protocol';

function fakeTransport() {
  const listeners: ((msg: HostMessage) => void)[] = [];
  const posted: unknown[] = [];
  const transport: VisionTransport = {
    postMessage: (msg, transfer) => {
      posted.push({ msg, transfer });
    },
    addListener: (fn) => {
      listeners.push(fn);
    },
  };
  return { transport, listeners, posted };
}

const fakeBitmap = { close: () => undefined } as unknown as ImageBitmap;

describe('VisionClient', () => {
  it('resolves face boxes on a matching result', async () => {
    const { transport, listeners, posted } = fakeTransport();
    const client = new VisionClient(transport, 1000);
    const boxes: FaceBox[] = [{ x: 10, y: 20, width: 100, height: 120, score: 0.9 }];
    const p = client.detect(fakeBitmap);
    expect(posted).toHaveLength(1);
    listeners[0]!({ type: 'panoq-detect-result', id: 1, boxes });
    await expect(p).resolves.toEqual(boxes);
  });

  it('resolves the person mask on a matching segment result', async () => {
    const { transport, listeners, posted } = fakeTransport();
    const client = new VisionClient(transport, 1000);
    const mask = new Float32Array([0, 0.5, 1, 0.25]);
    const p = client.segment(fakeBitmap);
    expect(posted).toHaveLength(1);
    expect((posted[0] as { msg: { type: string } }).msg.type).toBe('panoq-segment');
    listeners[0]!({ type: 'panoq-segment-result', id: 1, mask, width: 2, height: 2 });
    await expect(p).resolves.toEqual({ mask, width: 2, height: 2 });
  });

  it('resolves null on a segment error', async () => {
    const { transport, listeners } = fakeTransport();
    const client = new VisionClient(transport, 1000);
    const p = client.segment(fakeBitmap);
    listeners[0]!({ type: 'panoq-segment-error', id: 1, message: 'segmenter not ready' });
    await expect(p).resolves.toBeNull();
  });

  it('resolves null on a worker error', async () => {
    const { transport, listeners } = fakeTransport();
    const client = new VisionClient(transport, 1000);
    const p = client.detect(fakeBitmap);
    listeners[0]!({ type: 'panoq-detect-error', id: 1, message: 'detector not ready' });
    await expect(p).resolves.toBeNull();
  });

  it('resolves null on timeout and ignores the late reply', async () => {
    vi.useFakeTimers();
    const { transport, listeners } = fakeTransport();
    const client = new VisionClient(transport, 50);
    const p = client.detect(fakeBitmap);
    const assertion = expect(p).resolves.toBeNull();
    await vi.advanceTimersByTimeAsync(60);
    await assertion;
    // Late reply for the same id must not throw or resolve anything.
    listeners[0]!({ type: 'panoq-detect-result', id: 1, boxes: [] });
    vi.useRealTimers();
  });

  it('matches out-of-order replies to the right request', async () => {
    const { transport, listeners } = fakeTransport();
    const client = new VisionClient(transport, 1000);
    const p1 = client.detect(fakeBitmap);
    const p2 = client.detect(fakeBitmap);
    const boxes2: FaceBox[] = [{ x: 0, y: 0, width: 50, height: 50, score: 0.8 }];
    listeners[0]!({ type: 'panoq-detect-result', id: 2, boxes: boxes2 });
    listeners[0]!({ type: 'panoq-detect-result', id: 1, boxes: [] });
    await expect(p2).resolves.toEqual(boxes2);
    await expect(p1).resolves.toEqual([]);
  });

  it('ignores host-ready messages', async () => {
    const { transport, listeners } = fakeTransport();
    const client = new VisionClient(transport, 1000);
    const p = client.detect(fakeBitmap);
    listeners[0]!({ type: 'panoq-host-ready' });
    listeners[0]!({ type: 'panoq-detect-result', id: 1, boxes: [] });
    await expect(p).resolves.toEqual([]);
  });
});

describe('VisionClient gestures', () => {
  it('resolves recognised gestures', async () => {
    const { transport, listeners } = fakeTransport();
    const client = new VisionClient(transport, 1000);
    const gestures = [{ category: 'Thumb_Up', score: 0.9, handedness: 'Right' as const, landmarks: [] }];
    const p = client.detectGestures(fakeBitmap);
    listeners[0]!({ type: 'panoq-gesture-result', id: 1, gestures });
    await expect(p).resolves.toEqual(gestures);
  });

  it('resolves null on gesture error and on timeout', async () => {
    const { transport, listeners } = fakeTransport();
    const client = new VisionClient(transport, 50);
    const p1 = client.detectGestures(fakeBitmap);
    listeners[0]!({ type: 'panoq-gesture-error', id: 1, message: 'not ready' });
    await expect(p1).resolves.toBeNull();
    const p2 = client.detectGestures(fakeBitmap);
    await expect(p2).resolves.toBeNull();
  });

  it('keeps face and gesture requests independent', async () => {
    const { transport, listeners } = fakeTransport();
    const client = new VisionClient(transport, 1000);
    const face = client.detect(fakeBitmap);
    const gesture = client.detectGestures(fakeBitmap);
    listeners[0]!({ type: 'panoq-gesture-result', id: 2, gestures: [] });
    listeners[0]!({ type: 'panoq-detect-result', id: 1, boxes: [] });
    await expect(face).resolves.toEqual([]);
    await expect(gesture).resolves.toEqual([]);
  });
});
