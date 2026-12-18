// Runs inside a dedicated Worker (no DOM, no chrome APIs).
// Loads tasks-vision from the bundled package; wasm + model come from the
// extension's own URLs (passed in the init message) so everything runs
// fully offline. Any failure is reported, never thrown — the host and the
// wrapper fail open to a full-frame view.
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

interface InitMsg {
  type: 'panoq-init';
  wasmBaseUrl: string;
  modelPath: string;
}

interface DetectMsg {
  type: 'panoq-detect';
  id: number;
  bitmap: ImageBitmap;
}

interface WorkerScope {
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
  onmessage: ((ev: MessageEvent<InitMsg | DetectMsg>) => void) | null;
}

const scope = self as unknown as WorkerScope;
let detector: FaceDetector | null = null;

scope.onmessage = async (ev: MessageEvent<InitMsg | DetectMsg>) => {
  const msg = ev.data;
  if (msg.type === 'panoq-init') {
    try {
      const vision = await FilesetResolver.forVisionTasks(msg.wasmBaseUrl);
      detector = await FaceDetector.createFromOptions(vision, {
        baseOptions: { modelAssetPath: msg.modelPath, delegate: 'GPU' },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.5,
      });
      scope.postMessage({ type: 'panoq-worker-ready' });
    } catch (err) {
      scope.postMessage({ type: 'panoq-worker-error', message: String(err) });
    }
    return;
  }
  if (msg.type === 'panoq-detect') {
    if (!detector) {
      scope.postMessage({ type: 'panoq-detect-error', id: msg.id, message: 'detector not ready' });
      return;
    }
    try {
      const result = detector.detectForVideo(msg.bitmap, performance.now());
      const boxes = (result.detections ?? []).map((d) => ({
        x: d.boundingBox?.originX ?? 0,
        y: d.boundingBox?.originY ?? 0,
        width: d.boundingBox?.width ?? 0,
        height: d.boundingBox?.height ?? 0,
        score: d.categories?.[0]?.score ?? 0,
      }));
      scope.postMessage({ type: 'panoq-detect-result', id: msg.id, boxes });
    } catch (err) {
      scope.postMessage({ type: 'panoq-detect-error', id: msg.id, message: String(err) });
    }
  }
};
