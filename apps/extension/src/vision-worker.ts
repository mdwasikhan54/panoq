// Runs inside a dedicated Worker (no DOM, no chrome APIs).
// Loads tasks-vision from the bundled package; wasm + model come from the
// extension's own URLs (passed in the init message) so everything runs
// fully offline. Any failure is reported, never thrown — the host and the
// wrapper fail open to a full-frame view.
import { FaceDetector, FilesetResolver, GestureRecognizer, ImageSegmenter } from '@mediapipe/tasks-vision';

interface InitMsg {
  type: 'panoq-init';
  wasmBaseUrl: string;
  modelPath: string;
  gestureModelPath: string;
  segmentModelPath: string;
}

interface DetectMsg {
  type: 'panoq-detect';
  id: number;
  bitmap: ImageBitmap;
}

interface GestureMsg {
  type: 'panoq-gesture';
  id: number;
  bitmap: ImageBitmap;
}

interface SegmentMsg {
  type: 'panoq-segment';
  id: number;
  bitmap: ImageBitmap;
}

interface WorkerScope {
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
  onmessage: ((ev: MessageEvent<InitMsg | DetectMsg | GestureMsg | SegmentMsg>) => void) | null;
}

const scope = self as unknown as WorkerScope;
let detector: FaceDetector | null = null;
let vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
let gestureModelPath = '';
let recognizer: GestureRecognizer | null = null;
let recognizerLoading: Promise<GestureRecognizer | null> | null = null;
let segmentModelPath = '';
let segmenter: ImageSegmenter | null = null;
let segmenterLoading: Promise<ImageSegmenter | null> | null = null;

/** Lazily create the recognizer on first use — hand features are off
 *  by default for most users, so the 8 MB model never loads for them. */
async function getRecognizer(): Promise<GestureRecognizer | null> {
  if (recognizer) return recognizer;
  if (!recognizerLoading) {
    recognizerLoading = (async () => {
      try {
        if (!vision || !gestureModelPath) return null;
        recognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: { modelAssetPath: gestureModelPath, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        return recognizer;
      } catch {
        return null;
      }
    })();
  }
  return recognizerLoading;
}

/**
 * Lazily create the segmenter on first use — snap vanish is a fun
 * feature, so the 250 KB model never loads for users who never snap.
 */
async function getSegmenter(): Promise<ImageSegmenter | null> {
  if (segmenter) return segmenter;
  if (!segmenterLoading) {
    segmenterLoading = (async () => {
      try {
        if (!vision || !segmentModelPath) return null;
        segmenter = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: { modelAssetPath: segmentModelPath, delegate: 'GPU' },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
        return segmenter;
      } catch {
        return null;
      }
    })();
  }
  return segmenterLoading;
}

scope.onmessage = async (ev: MessageEvent<InitMsg | DetectMsg | GestureMsg | SegmentMsg>) => {
  const msg = ev.data;
  if (msg.type === 'panoq-init') {
    try {
      vision = await FilesetResolver.forVisionTasks(msg.wasmBaseUrl);
      gestureModelPath = msg.gestureModelPath;
      segmentModelPath = msg.segmentModelPath;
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
    return;
  }
  if (msg.type === 'panoq-gesture') {
    const rec = await getRecognizer();
    if (!rec) {
      scope.postMessage({ type: 'panoq-gesture-error', id: msg.id, message: 'recognizer not ready' });
      return;
    }
    try {
      const result = rec.recognizeForVideo(msg.bitmap, performance.now());
      const gestures = (result.gestures ?? []).map((hand, i) => {
        const top = hand[0];
        const handed = result.handedness?.[i]?.[0]?.categoryName ?? 'Unknown';
        const points = (result.landmarks?.[i] ?? []).map((p) => ({ x: p.x, y: p.y }));
        return {
          category: top?.categoryName ?? 'None',
          score: top?.score ?? 0,
          handedness: handed === 'Left' || handed === 'Right' ? handed : ('Unknown' as const),
          landmarks: points,
        };
      });
      scope.postMessage({ type: 'panoq-gesture-result', id: msg.id, gestures });
    } catch (err) {
      scope.postMessage({ type: 'panoq-gesture-error', id: msg.id, message: String(err) });
    }
    return;
  }
  if (msg.type === 'panoq-segment') {
    const seg = await getSegmenter();
    if (!seg) {
      scope.postMessage({ type: 'panoq-segment-error', id: msg.id, message: 'segmenter not ready' });
      return;
    }
    try {
      const result = seg.segmentForVideo(msg.bitmap, performance.now());
      const mask = result.confidenceMasks?.[0];
      if (!mask) {
        scope.postMessage({ type: 'panoq-segment-error', id: msg.id, message: 'no confidence mask' });
        return;
      }
      const data = mask.getAsFloat32Array();
      scope.postMessage(
        { type: 'panoq-segment-result', id: msg.id, mask: data, width: mask.width, height: mask.height },
        [data.buffer],
      );
    } catch (err) {
      scope.postMessage({ type: 'panoq-segment-error', id: msg.id, message: String(err) });
    }
  }
};
