import { describe, expect, it, vi } from 'vitest';

// The real fast-tflite module is native code — it cannot load in node,
// so the tests mock it. The pure decode/normalise functions under test
// never touch the model. The .tflite asset is stubbed the same way.
vi.mock('react-native-fast-tflite', () => ({
  loadTensorflowModel: vi.fn(),
  useTensorflowModel: () => ({ model: null, state: 'loading' }),
}));
vi.mock('../assets/models/blaze_face_short_range.tflite', () => ({ default: 1 }));

import { decodeDetections, generateAnchors, MODEL_INPUT_SIZE, normalizeRgbToModelInput } from './face-detector';

describe('generateAnchors', () => {
  it('creates 896 anchors: 16x16x2 + 8x8x6', () => {
    const anchors = generateAnchors();
    expect(anchors).toHaveLength(896);
    expect(anchors[0]).toEqual({ x: 0.5 / 16, y: 0.5 / 16 });
    expect(anchors[511]).toEqual({ x: 15.5 / 16, y: 15.5 / 16 });
    expect(anchors[512]).toEqual({ x: 0.5 / 8, y: 0.5 / 8 });
    expect(anchors[895]).toEqual({ x: 7.5 / 8, y: 7.5 / 8 });
  });
});

describe('decodeDetections', () => {
  it('decodes a zero-regressor detection at its anchor', () => {
    const regressors = new Float32Array(896 * 16);
    const scores = new Float32Array(896).fill(-10);
    scores[0] = 10; // sigmoid(10) ~ 1
    const boxes = decodeDetections(regressors, scores);
    expect(boxes).toHaveLength(1);
    // Anchor 0 centre (0.03125, 0.03125), w=h=exp(0)=1 -> box covers the whole 128 frame, clamped.
    expect(boxes[0]).toEqual({ x: 0, y: 0, width: 128, height: 128, score: expect.closeTo(1, 4) });
  });

  it('drops scores below the threshold', () => {
    const regressors = new Float32Array(896 * 16);
    const scores = new Float32Array(896).fill(-10); // sigmoid ~ 0 everywhere
    expect(decodeDetections(regressors, scores)).toEqual([]);
  });

  it('NMS keeps the higher score of two overlapping boxes', () => {
    const regressors = new Float32Array(896 * 16);
    const scores = new Float32Array(896).fill(-10);
    // Anchors 0 and 1 share the same centre (same cell, 2 per cell) with
    // identical regressors -> identical boxes; only the higher score survives.
    scores[0] = 5;
    scores[1] = 8;
    const boxes = decodeDetections(regressors, scores);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.score).toBeCloseTo(1 / (1 + Math.exp(-8)), 6);
  });

  it('keeps two far-apart faces', () => {
    const regressors = new Float32Array(896 * 16);
    const scores = new Float32Array(896).fill(-10);
    // Shrink both boxes to 32px (w = exp(r/128) = 0.25 -> r = 128*ln(0.25))
    // so each sits at its own anchor instead of covering the whole frame.
    const shrink = 128 * Math.log(0.25);
    regressors[2] = shrink;
    regressors[3] = shrink;
    regressors[895 * 16 + 2] = shrink;
    regressors[895 * 16 + 3] = shrink;
    scores[0] = 5;
    scores[895] = 5;
    expect(decodeDetections(regressors, scores)).toHaveLength(2);
  });
});

describe('normalizeRgbToModelInput', () => {
  it('maps 0/127/255 to about -1/0/1', () => {
    const rgb = new Uint8Array(MODEL_INPUT_SIZE * MODEL_INPUT_SIZE * 3);
    rgb[0] = 0;
    rgb[1] = 127;
    rgb[2] = 255;
    const out = normalizeRgbToModelInput(rgb);
    expect(out[0]).toBeCloseTo(-1, 5);
    expect(out[1]).toBeCloseTo(127 / 127.5 - 1, 5);
    expect(out[2]).toBeCloseTo(1, 5);
    expect(out).toHaveLength(128 * 128 * 3);
  });
});
