// Runs inside the inference-host iframe (an extension page). Loads
// MediaPipe Tasks Vision directly on this page's main thread and answers
// detect/gesture/segment requests from the wrapper page.
//
// Why the inference runs HERE and not in a Worker: MV3's default
// extension-pages CSP (script-src 'self') disables WebAssembly, so the
// MediaPipe wasm runtime cannot instantiate without 'wasm-unsafe-eval'
// in the manifest — and Chrome does not reliably propagate that keyword
// to Workers created by extension pages (Chromium bug #1173354), so the
// worker's wasm instantiation threw "Wasm code generation disallowed by
// embedder" and the tracker never became ready on ANY site. The iframe
// is already a separate document from the call page, so running inference
// on its own main thread cannot jank the call — and the page context
// definitely gets the manifest's wasm-unsafe-eval policy.
// The GPU delegate falls back to CPU when a machine cannot create it.
import { FaceDetector, FilesetResolver, GestureRecognizer, ImageSegmenter } from '@mediapipe/tasks-vision';

export interface HostDeps {
  postToPage: (msg: unknown, transfer?: Transferable[]) => void;
  wasmBaseUrl: string;
  modelPath: string;
  gestureModelPath: string;
  segmentModelPath: string;
  /** How long a failed lazy-model load waits before it may retry
   *  (default 5 s — a hot retry loop would burn CPU on every poll). */
  retryCooldownMs?: number;
}

export interface InferenceHost {
  ready: boolean;
  handlePageMessage: (msg: unknown) => void;
  dispose: () => void;
}

type Vision = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

async function createDetector(vision: Vision, modelPath: string): Promise<FaceDetector> {
  const opts = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: modelPath, delegate },
    runningMode: 'VIDEO' as const,
    minDetectionConfidence: 0.5,
  });
  try {
    return await FaceDetector.createFromOptions(vision, opts('GPU'));
  } catch {
    // Machines without a usable GPU delegate (software GL, blocked
    // context) still detect fine on CPU — slower, but working.
    return await FaceDetector.createFromOptions(vision, opts('CPU'));
  }
}

export function createInferenceHost(deps: HostDeps): InferenceHost {
  let ready = false;
  let detector: FaceDetector | null = null;
  let vision: Vision | null = null;
  let recognizer: GestureRecognizer | null = null;
  let recognizerLoading: Promise<GestureRecognizer | null> | null = null;
  let recognizerFailedAt = 0;
  let segmenter: ImageSegmenter | null = null;
  let segmenterLoading: Promise<ImageSegmenter | null> | null = null;
  let segmenterFailedAt = 0;

  const postError = (kind: 'detect' | 'gesture' | 'segment', id: number, message: string) =>
    deps.postToPage({ type: `panoq-${kind}-error`, id, message });

  async function getRecognizer(): Promise<GestureRecognizer | null> {
    if (recognizer) return recognizer;
    if (!recognizerLoading) {
      // A failed load used to cache its null forever, so gestures
      // stayed dead for the call. Clear the cache on failure (with a
      // short cooldown) so a later poll retries the load.
      if (Date.now() - recognizerFailedAt < (deps.retryCooldownMs ?? 5000)) return null;
      recognizerLoading = (async () => {
        try {
          if (!vision) return null;
          const opts = (delegate: 'GPU' | 'CPU') => ({
            baseOptions: { modelAssetPath: deps.gestureModelPath, delegate },
            runningMode: 'VIDEO' as const,
            numHands: 2,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
          try {
            recognizer = await GestureRecognizer.createFromOptions(vision, opts('GPU'));
          } catch {
            recognizer = await GestureRecognizer.createFromOptions(vision, opts('CPU'));
          }
          return recognizer;
        } catch {
          return null;
        }
      })();
      void recognizerLoading.then((r) => {
        if (r === null) {
          recognizerFailedAt = Date.now();
          recognizerLoading = null;
        }
      });
    }
    return recognizerLoading;
  }

  async function getSegmenter(): Promise<ImageSegmenter | null> {
    if (segmenter) return segmenter;
    if (!segmenterLoading) {
      // Same retry rule as the recognizer: a failed load must not
      // cache its null forever.
      if (Date.now() - segmenterFailedAt < (deps.retryCooldownMs ?? 5000)) return null;
      segmenterLoading = (async () => {
        try {
          if (!vision) return null;
          const opts = (delegate: 'GPU' | 'CPU') => ({
            baseOptions: { modelAssetPath: deps.segmentModelPath, delegate },
            runningMode: 'VIDEO' as const,
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
          try {
            segmenter = await ImageSegmenter.createFromOptions(vision, opts('GPU'));
          } catch {
            segmenter = await ImageSegmenter.createFromOptions(vision, opts('CPU'));
          }
          return segmenter;
        } catch {
          return null;
        }
      })();
      void segmenterLoading.then((r) => {
        if (r === null) {
          segmenterFailedAt = Date.now();
          segmenterLoading = null;
        }
      });
    }
    return segmenterLoading;
  }

  // Load the wasm runtime + face model up front; hand/segment models
  // stay lazy (they only load when a gesture or snap actually runs).
  void (async () => {
    try {
      vision = await FilesetResolver.forVisionTasks(deps.wasmBaseUrl);
      detector = await createDetector(vision, deps.modelPath);
      ready = true;
      deps.postToPage({ type: 'panoq-host-ready' });
    } catch (err) {
      deps.postToPage({ type: 'panoq-host-error', message: String(err) });
    }
  })();

  return {
    get ready() {
      return ready;
    },
    handlePageMessage(msg: unknown) {
      const m = msg as { type?: string; id?: number; bitmap?: ImageBitmap };
      if ((m.type !== 'panoq-detect' && m.type !== 'panoq-gesture' && m.type !== 'panoq-segment') || !m.bitmap) return;
      const id = m.id ?? 0;
      const bitmap = m.bitmap;
      if (m.type === 'panoq-detect') {
        if (!detector) {
          // The bitmap was transferred to this host — close the copy
          // here, or it leaks: the early return skips the finally
          // below that closes it on the normal path.
          bitmap.close();
          return postError('detect', id, 'detector not ready');
        }
        try {
          const result = detector.detectForVideo(bitmap, performance.now());
          const boxes = (result.detections ?? []).map((d) => ({
            x: d.boundingBox?.originX ?? 0,
            y: d.boundingBox?.originY ?? 0,
            width: d.boundingBox?.width ?? 0,
            height: d.boundingBox?.height ?? 0,
            score: d.categories?.[0]?.score ?? 0,
          }));
          deps.postToPage({ type: 'panoq-detect-result', id, boxes });
        } catch (err) {
          postError('detect', id, String(err));
        } finally {
          // B3: the bitmap was transferred to this host — it owns the
          // frame now, so release it instead of leaking GPU memory.
          bitmap.close();
        }
        return;
      }
      if (m.type === 'panoq-gesture') {
        void getRecognizer()
          .then((rec) => {
            if (!rec) return postError('gesture', id, 'recognizer not ready');
            try {
              const result = rec.recognizeForVideo(bitmap, performance.now());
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
              deps.postToPage({ type: 'panoq-gesture-result', id, gestures });
            } catch (err) {
              postError('gesture', id, String(err));
            }
          })
          .finally(() => bitmap.close());
        return;
      }
      void getSegmenter()
        .then((seg) => {
          if (!seg) return postError('segment', id, 'segmenter not ready');
          try {
            const result = seg.segmentForVideo(bitmap, performance.now());
            const mask = result.confidenceMasks?.[0];
            if (!mask) return postError('segment', id, 'no confidence mask');
            const width = mask.width;
            const height = mask.height;
            try {
              // Copy the data first: the mask holds GPU textures that
              // must be released explicitly (B3), and the copy is what
              // gets transferred to the page.
              const data = Float32Array.from(mask.getAsFloat32Array());
              deps.postToPage(
                { type: 'panoq-segment-result', id, mask: data, width, height },
                [data.buffer],
              );
            } finally {
              try {
                mask.close();
              } catch {
                /* already closed */
              }
            }
          } catch (err) {
            postError('segment', id, String(err));
          }
        })
        .finally(() => bitmap.close());
    },
    dispose() {
      try {
        detector?.close();
      } catch {
        /* already closed */
      }
      try {
        recognizer?.close();
      } catch {
        /* already closed */
      }
      try {
        segmenter?.close();
      } catch {
        /* already closed */
      }
      detector = null;
      recognizer = null;
      segmenter = null;
      ready = false;
    },
  };
}
