import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  forVisionTasks: vi.fn(),
  createDetector: vi.fn(),
  createRecognizer: vi.fn(),
  createSegmenter: vi.fn(),
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: mocks.forVisionTasks },
  FaceDetector: { createFromOptions: mocks.createDetector },
  GestureRecognizer: { createFromOptions: mocks.createRecognizer },
  ImageSegmenter: { createFromOptions: mocks.createSegmenter },
}));

import { createInferenceHost } from './inference-host';

const fakeBitmap = { close: vi.fn() } as unknown as ImageBitmap;

function fakeDetector() {
  return {
    detectForVideo: vi.fn(() => ({
      detections: [
        {
          boundingBox: { originX: 10, originY: 20, width: 30, height: 40 },
          categories: [{ score: 0.9 }],
        },
      ],
    })),
    close: vi.fn(),
  };
}

function fakeRecognizer() {
  return {
    recognizeForVideo: vi.fn(() => ({
      gestures: [[{ categoryName: 'Pointing_Up', score: 0.8 }]],
      handedness: [[{ categoryName: 'Right' }]],
      landmarks: [[{ x: 0.5, y: 0.5 }]],
    })),
    close: vi.fn(),
  };
}

function fakeSegmenter() {
  const masks: Array<{ close: ReturnType<typeof vi.fn> }> = [];
  return {
    segmentForVideo: vi.fn(() => {
      const mask = {
        getAsFloat32Array: () => new Float32Array([0.1, 0.9]),
        width: 2,
        height: 1,
        close: vi.fn(),
      };
      masks.push(mask);
      return { confidenceMasks: [mask] };
    }),
    close: vi.fn(),
    masks,
  };
}

function makeHost(
  toPage: (msg: unknown, transfer?: Transferable[]) => void = () => undefined,
  retryCooldownMs?: number,
) {
  return createInferenceHost({
    postToPage: toPage,
    wasmBaseUrl: 'chrome-extension://x/wasm/',
    modelPath: 'chrome-extension://x/models/face.tflite',
    gestureModelPath: 'chrome-extension://x/models/gesture_recognizer.task',
    segmentModelPath: 'chrome-extension://x/models/selfie_segmenter.tflite',
    retryCooldownMs,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.forVisionTasks.mockResolvedValue({ fakeVision: true });
  mocks.createDetector.mockResolvedValue(fakeDetector());
  mocks.createRecognizer.mockResolvedValue(fakeRecognizer());
  mocks.createSegmenter.mockResolvedValue(fakeSegmenter());
});

describe('createInferenceHost', () => {
  it('loads wasm + detector and reports ready to the page', async () => {
    const toPage: unknown[] = [];
    const host = makeHost((msg) => toPage.push(msg));
    expect(host.ready).toBe(false);
    await vi.waitFor(() => expect(host.ready).toBe(true));
    expect(mocks.forVisionTasks).toHaveBeenCalledWith('chrome-extension://x/wasm/');
    expect(mocks.createDetector).toHaveBeenCalledTimes(1);
    expect(toPage).toEqual([{ type: 'panoq-host-ready' }]);
  });

  it('reports init failure to the page', async () => {
    mocks.forVisionTasks.mockRejectedValueOnce(new Error('Wasm code generation disallowed by embedder'));
    const toPage: unknown[] = [];
    makeHost((msg) => toPage.push(msg));
    await vi.waitFor(() => expect(toPage).toHaveLength(1));
    expect(toPage).toEqual([
      { type: 'panoq-host-error', message: 'Error: Wasm code generation disallowed by embedder' },
    ]);
  });

  it('falls back to the CPU delegate when GPU creation throws', async () => {
    const detector = fakeDetector();
    mocks.createDetector
      .mockRejectedValueOnce(new Error('no GL context'))
      .mockResolvedValueOnce(detector);
    const host = makeHost();
    await vi.waitFor(() => expect(host.ready).toBe(true));
    expect(mocks.createDetector).toHaveBeenCalledTimes(2);
    expect(mocks.createDetector.mock.calls[0]![1]).toMatchObject({
      baseOptions: { delegate: 'GPU' },
    });
    expect(mocks.createDetector.mock.calls[1]![1]).toMatchObject({
      baseOptions: { delegate: 'CPU' },
    });
  });

  it('answers detect with mapped boxes', async () => {
    const toPage: unknown[] = [];
    const host = makeHost((msg) => toPage.push(msg));
    await vi.waitFor(() => expect(host.ready).toBe(true));
    host.handlePageMessage({ type: 'panoq-detect', id: 7, bitmap: fakeBitmap });
    expect(toPage).toContainEqual({
      type: 'panoq-detect-result',
      id: 7,
      boxes: [{ x: 10, y: 20, width: 30, height: 40, score: 0.9 }],
    });
  });

  it('answers detect-error before the detector is ready', () => {
    const toPage: unknown[] = [];
    const host = makeHost((msg) => toPage.push(msg));
    host.handlePageMessage({ type: 'panoq-detect', id: 7, bitmap: fakeBitmap });
    expect(toPage).toEqual([{ type: 'panoq-detect-error', id: 7, message: 'detector not ready' }]);
    expect(host.ready).toBe(false);
    // The transferred bitmap is the host's copy — the early error
    // must still close it, or every frame during init leaks.
    expect(fakeBitmap.close).toHaveBeenCalled();
  });

  it('ignores unknown messages and messages without a bitmap', async () => {
    const toPage: unknown[] = [];
    const host = makeHost((msg) => toPage.push(msg));
    await vi.waitFor(() => expect(host.ready).toBe(true));
    toPage.length = 0;
    host.handlePageMessage({ type: 'something-else' });
    host.handlePageMessage({ type: 'panoq-detect', id: 1 });
    host.handlePageMessage({ type: 'panoq-gesture', id: 9 });
    expect(toPage).toEqual([]);
  });
});

describe('gesture + segment', () => {
  it('lazily loads the recognizer and forwards gesture results', async () => {
    const toPage: unknown[] = [];
    const host = makeHost((msg) => toPage.push(msg));
    await vi.waitFor(() => expect(host.ready).toBe(true));
    expect(mocks.createRecognizer).not.toHaveBeenCalled();
    host.handlePageMessage({ type: 'panoq-gesture', id: 9, bitmap: fakeBitmap });
    await vi.waitFor(() =>
      expect(toPage).toContainEqual({
        type: 'panoq-gesture-result',
        id: 9,
        gestures: [
          {
            category: 'Pointing_Up',
            score: 0.8,
            handedness: 'Right',
            landmarks: [{ x: 0.5, y: 0.5 }],
          },
        ],
      }),
    );
    expect(mocks.createRecognizer).toHaveBeenCalledTimes(1);
  });

  it('forwards segment masks with the buffer transferred', async () => {
    const posted: { msg: unknown; transfer?: Transferable[] }[] = [];
    const host = makeHost((msg, transfer) => posted.push({ msg, transfer }));
    await vi.waitFor(() => expect(host.ready).toBe(true));
    host.handlePageMessage({ type: 'panoq-segment', id: 4, bitmap: fakeBitmap });
    await vi.waitFor(() => expect(posted.length).toBeGreaterThan(1));
    const seg = posted.find((p) => (p.msg as { type?: string }).type === 'panoq-segment-result');
    expect(seg).toBeDefined();
    expect((seg!.msg as { mask: Float32Array; width: number; height: number }).width).toBe(2);
    expect(seg!.transfer).toHaveLength(1);
    // B3: the mask's GPU textures and the frame bitmap are released
    // after the data is copied out and posted.
    const segmenter = await mocks.createSegmenter.mock.results[0]!.value;
    expect(segmenter.masks).toHaveLength(1);
    expect(segmenter.masks[0]!.close).toHaveBeenCalledTimes(1);
    expect(fakeBitmap.close).toHaveBeenCalled();
  });

  it('retries the segmenter after a failed load', async () => {
    // Both the GPU and CPU attempts fail on the first load.
    mocks.createSegmenter.mockRejectedValue(new Error('load failed'));
    const posted: { msg: unknown; transfer?: Transferable[] }[] = [];
    const host = makeHost((msg, transfer) => posted.push({ msg, transfer }), 10);
    await vi.waitFor(() => expect(host.ready).toBe(true));
    host.handlePageMessage({ type: 'panoq-segment', id: 4, bitmap: fakeBitmap });
    await vi.waitFor(() =>
      expect(posted.some((p) => (p.msg as { type?: string }).type === 'panoq-segment-error')).toBe(true),
    );
    expect(mocks.createSegmenter).toHaveBeenCalledTimes(2);
    // The load now succeeds — after the short cooldown, the next
    // segment request retries it instead of staying dead forever.
    mocks.createSegmenter.mockResolvedValue(fakeSegmenter());
    await new Promise((r) => setTimeout(r, 30));
    host.handlePageMessage({ type: 'panoq-segment', id: 5, bitmap: fakeBitmap });
    await vi.waitFor(() =>
      expect(posted.some((p) => (p.msg as { type?: string }).type === 'panoq-segment-result')).toBe(true),
    );
    expect(mocks.createSegmenter).toHaveBeenCalledTimes(3);
  });
});
