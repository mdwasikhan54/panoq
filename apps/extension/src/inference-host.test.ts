import { describe, expect, it, vi } from 'vitest';
import { createInferenceHost, type WorkerLike } from './inference-host';

function fakeWorker() {
  const posted: { msg: unknown; transfer?: Transferable[] }[] = [];
  const worker: WorkerLike = {
    postMessage: (msg, transfer) => {
      posted.push({ msg, transfer });
    },
    onmessage: null,
    terminate: vi.fn(),
  };
  return { worker, posted };
}

const fakeBitmap = { close: () => undefined } as unknown as ImageBitmap;

describe('createInferenceHost', () => {
  it('sends init to the worker and reports ready to the page', () => {
    const { worker, posted } = fakeWorker();
    const toPage: unknown[] = [];
    const host = createInferenceHost({
      workerFactory: () => worker,
      postToPage: (msg) => toPage.push(msg),
      wasmBaseUrl: 'chrome-extension://x/wasm/',
      modelPath: 'chrome-extension://x/models/face.tflite',
      gestureModelPath: 'chrome-extension://x/models/gesture_recognizer.task',
      segmentModelPath: 'chrome-extension://x/models/selfie_segmenter.tflite',
    });
    expect(posted[0]!.msg).toEqual({
      type: 'panoq-init',
      wasmBaseUrl: 'chrome-extension://x/wasm/',
      modelPath: 'chrome-extension://x/models/face.tflite',
      gestureModelPath: 'chrome-extension://x/models/gesture_recognizer.task',
      segmentModelPath: 'chrome-extension://x/models/selfie_segmenter.tflite',
    });
    expect(host.ready).toBe(false);
    worker.onmessage!(new MessageEvent('message', { data: { type: 'panoq-worker-ready' } }));
    expect(host.ready).toBe(true);
    expect(toPage).toEqual([{ type: 'panoq-host-ready' }]);
  });

  it('forwards detect requests with the bitmap transferred', () => {
    const { worker, posted } = fakeWorker();
    const host = createInferenceHost({
      workerFactory: () => worker,
      postToPage: () => undefined,
      wasmBaseUrl: 'w',
      modelPath: 'm',
      gestureModelPath: 'g',
      segmentModelPath: 's',
    });
    host.handlePageMessage({ type: 'panoq-detect', id: 7, bitmap: fakeBitmap });
    expect(posted[1]!.msg).toEqual({ type: 'panoq-detect', id: 7, bitmap: fakeBitmap });
    expect(posted[1]!.transfer).toEqual([fakeBitmap]);
  });

  it('relays worker results back to the page and ignores unknown messages', () => {
    const { worker, posted } = fakeWorker();
    const toPage: unknown[] = [];
    const host = createInferenceHost({
      workerFactory: () => worker,
      postToPage: (msg) => toPage.push(msg),
      wasmBaseUrl: 'w',
      modelPath: 'm',
      gestureModelPath: 'g',
      segmentModelPath: 's',
    });
    worker.onmessage!(new MessageEvent('message', { data: { type: 'panoq-detect-result', id: 3, boxes: [] } }));
    worker.onmessage!(new MessageEvent('message', { data: { type: 'something-else' } }));
    expect(toPage).toEqual([{ type: 'panoq-detect-result', id: 3, boxes: [] }]);
    expect(posted).toHaveLength(1); // only init; unknown page messages are dropped
    host.handlePageMessage({ type: 'something-else' });
    expect(posted).toHaveLength(1);
  });

  it('reports worker errors to the page', () => {
    const { worker } = fakeWorker();
    const toPage: unknown[] = [];
    createInferenceHost({
      workerFactory: () => worker,
      postToPage: (msg) => toPage.push(msg),
      wasmBaseUrl: 'w',
      modelPath: 'm',
      gestureModelPath: 'g',
      segmentModelPath: 's',
    });
    worker.onmessage!(new MessageEvent('message', { data: { type: 'panoq-worker-error', message: 'wasm failed' } }));
    expect(toPage).toEqual([{ type: 'panoq-host-error', message: 'wasm failed' }]);
  });
});

describe('gesture relay', () => {
  it('forwards gesture requests to the worker and results back to the page', () => {
    const { worker, posted } = fakeWorker();
    const toPage: unknown[] = [];
    const host = createInferenceHost({
      workerFactory: () => worker,
      postToPage: (msg) => toPage.push(msg),
      wasmBaseUrl: 'w',
      modelPath: 'm',
      gestureModelPath: 'g',
      segmentModelPath: 's',
    });
    host.handlePageMessage({ type: 'panoq-gesture', id: 9, bitmap: fakeBitmap });
    expect(posted[1]!.msg).toEqual({ type: 'panoq-gesture', id: 9, bitmap: fakeBitmap });
    expect(posted[1]!.transfer).toEqual([fakeBitmap]);
    worker.onmessage!(new MessageEvent('message', { data: { type: 'panoq-gesture-result', id: 9, gestures: [] } }));
    expect(toPage).toContainEqual({ type: 'panoq-gesture-result', id: 9, gestures: [] });
  });

  it('ignores a gesture request without a bitmap', () => {
    const { worker, posted } = fakeWorker();
    const host = createInferenceHost({
      workerFactory: () => worker,
      postToPage: () => undefined,
      wasmBaseUrl: 'w',
      modelPath: 'm',
      gestureModelPath: 'g',
      segmentModelPath: 's',
    });
    host.handlePageMessage({ type: 'panoq-gesture', id: 9 });
    expect(posted).toHaveLength(1); // only the init message
  });
});
