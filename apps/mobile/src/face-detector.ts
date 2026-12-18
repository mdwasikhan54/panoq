// BlazeFace (short-range) face detection on the phone via fast-tflite.
// Model: blaze_face_short_range.tflite, input [1, 128, 128, 3] float32
// normalised to [-1, 1]; outputs regressors [1, 896, 16] and
// classificators [1, 896, 1]. Anchors: 896 = 16x16x2 (stride 8) +
// 8x8x6 (stride 16), fixed size, 1:1. Decode scales are 128 (front
// model). Boxes come back in the 128x128 input's pixel space; the
// caller scales them to the preview. Keypoints are decoded by the
// model but not returned in v1 — the framing rect only needs the box.
import { loadTensorflowModel, useTensorflowModel, type TensorflowModel } from 'react-native-fast-tflite';
import type { FaceBox } from '@panoq/core';
import MODEL_PATH from '../assets/models/blaze_face_short_range.tflite';

export const MODEL_INPUT_SIZE = 128;
export { MODEL_PATH };

const X_SCALE = 128;
const Y_SCALE = 128;
const W_SCALE = 128;
const H_SCALE = 128;

/** Anchor centres in normalised [0, 1] coords, in model order. */
export function generateAnchors(): { x: number; y: number }[] {
  const anchors: { x: number; y: number }[] = [];
  const layers = [
    { grid: 16, perCell: 2 },
    { grid: 8, perCell: 6 },
  ];
  for (const { grid, perCell } of layers) {
    for (let row = 0; row < grid; row++) {
      for (let col = 0; col < grid; col++) {
        for (let n = 0; n < perCell; n++) {
          anchors.push({ x: (col + 0.5) / grid, y: (row + 0.5) / grid });
        }
      }
    }
  }
  return anchors;
}

const ANCHORS = generateAnchors();

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function iou(a: FaceBox, b: FaceBox): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const union = a.width * a.height + b.width * b.height - inter;
  return union <= 0 ? 0 : inter / union;
}

/**
 * Decode raw model outputs into face boxes (128x128 pixel space).
 * `regressors` is [896 * 16] (cx, cy, w, h + 6 keypoint pairs, all
 * anchor-relative), `scores` is [896] raw logits. Plain NMS at
 * `nmsThreshold`; MediaPipe's full pipeline blends overlapping boxes
 * instead — the difference is sub-pixel at these scales.
 */
export function decodeDetections(
  regressors: Float32Array,
  scores: Float32Array,
  minScore = 0.5,
  nmsThreshold = 0.3,
): FaceBox[] {
  const candidates: FaceBox[] = [];
  for (let i = 0; i < 896; i++) {
    const score = sigmoid(scores[i] ?? 0);
    if (score < minScore) continue;
    const anchor = ANCHORS[i]!;
    const o = i * 16;
    const cx = anchor.x + (regressors[o] ?? 0) / X_SCALE;
    const cy = anchor.y + (regressors[o + 1] ?? 0) / Y_SCALE;
    const w = Math.exp((regressors[o + 2] ?? 0) / W_SCALE);
    const h = Math.exp((regressors[o + 3] ?? 0) / H_SCALE);
    const box: FaceBox = {
      x: (cx - w / 2) * MODEL_INPUT_SIZE,
      y: (cy - h / 2) * MODEL_INPUT_SIZE,
      width: w * MODEL_INPUT_SIZE,
      height: h * MODEL_INPUT_SIZE,
      score,
    };
    box.x = Math.min(Math.max(box.x, 0), MODEL_INPUT_SIZE);
    box.y = Math.min(Math.max(box.y, 0), MODEL_INPUT_SIZE);
    box.width = Math.min(box.width, MODEL_INPUT_SIZE - box.x);
    box.height = Math.min(box.height, MODEL_INPUT_SIZE - box.y);
    candidates.push(box);
  }
  candidates.sort((a, b) => b.score - a.score);
  const kept: FaceBox[] = [];
  for (const box of candidates) {
    if (kept.every((k) => iou(k, box) < nmsThreshold)) kept.push(box);
  }
  return kept;
}

/** RGB bytes (128x128x3, row-major) -> float32 normalised to [-1, 1]. */
export function normalizeRgbToModelInput(rgb: Uint8Array): Float32Array {
  const out = new Float32Array(MODEL_INPUT_SIZE * MODEL_INPUT_SIZE * 3);
  for (let i = 0; i < out.length; i++) {
    out[i] = (rgb[i] ?? 0) / 127.5 - 1;
  }
  return out;
}

/** Load the bundled model (Android GPU delegate, CPU fallback). */
export async function loadFaceModel(): Promise<TensorflowModel> {
  try {
    return await loadTensorflowModel(MODEL_PATH, 'android-gpu');
  } catch {
    return loadTensorflowModel(MODEL_PATH, 'default');
  }
}

/** Run one 128x128 frame through the model and decode the boxes. */
export function runFaceModel(model: TensorflowModel, input: Float32Array): FaceBox[] {
  const outputs = model.runSync([input]) as Float32Array[];
  const regressors = outputs[0];
  const scores = outputs[1];
  if (!regressors || !scores) return [];
  return decodeDetections(regressors, scores);
}

/** React hook: loads the model once, reports its status for the HUD. */
export function useFaceModel(): { status: 'loading' | 'ready' | 'error' } {
  const { model, state } = useTensorflowModel(MODEL_PATH, 'android-gpu');
  void model;
  if (state === 'loaded') return { status: 'ready' };
  if (state === 'error') return { status: 'error' };
  return { status: 'loading' };
}
