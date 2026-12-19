// Runs inside the inference-host iframe. Spawns the vision worker and
// relays detect requests from the page to the worker and results back.
// The worker factory and the page channel are injectable for tests.
export interface WorkerLike {
  postMessage: (msg: unknown, transfer: Transferable[]) => void;
  onmessage: ((ev: MessageEvent) => void) | null;
  terminate: () => void;
}

export interface HostDeps {
  workerFactory: () => WorkerLike;
  postToPage: (msg: unknown) => void;
  wasmBaseUrl: string;
  modelPath: string;
  gestureModelPath: string;
  segmentModelPath: string;
}

export interface InferenceHost {
  ready: boolean;
  handlePageMessage: (msg: unknown) => void;
  dispose: () => void;
}

export function createInferenceHost(deps: HostDeps): InferenceHost {
  const worker = deps.workerFactory();
  let ready = false;

  worker.onmessage = (ev: MessageEvent) => {
    const msg = ev.data as { type?: string };
    if (msg.type === 'panoq-worker-ready') {
      ready = true;
      deps.postToPage({ type: 'panoq-host-ready' });
      return;
    }
    if (msg.type === 'panoq-worker-error') {
      deps.postToPage({ type: 'panoq-host-error', message: (msg as { message?: string }).message ?? 'worker failed' });
      return;
    }
    if (
      msg.type === 'panoq-detect-result' ||
      msg.type === 'panoq-detect-error' ||
      msg.type === 'panoq-gesture-result' ||
      msg.type === 'panoq-gesture-error' ||
      msg.type === 'panoq-segment-result' ||
      msg.type === 'panoq-segment-error'
    ) {
      deps.postToPage(msg);
    }
  };

  worker.postMessage(
    {
      type: 'panoq-init',
      wasmBaseUrl: deps.wasmBaseUrl,
      modelPath: deps.modelPath,
      gestureModelPath: deps.gestureModelPath,
      segmentModelPath: deps.segmentModelPath,
    },
    [],
  );

  return {
    get ready() {
      return ready;
    },
    handlePageMessage(msg: unknown) {
      const m = msg as { type?: string; bitmap?: ImageBitmap };
      if ((m.type !== 'panoq-detect' && m.type !== 'panoq-gesture' && m.type !== 'panoq-segment') || !m.bitmap) return;
      worker.postMessage(msg, [m.bitmap]);
    },
    dispose() {
      worker.terminate();
    },
  };
}
