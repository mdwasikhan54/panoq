import { describe, expect, it, vi } from 'vitest';

// react-native-vision-camera is native code — it cannot load in node.
// The plugin is absent in the test environment, which is exactly the
// fail-open path the preview relies on before prebuild.
vi.mock('react-native-vision-camera', () => ({
  VisionCameraProxy: { initFrameProcessorPlugin: () => undefined },
}));

import { isHandsPluginAvailable, parseGestureResults } from './hands-plugin';

describe('isHandsPluginAvailable', () => {
  it('is false when the native plugin is absent', () => {
    expect(isHandsPluginAvailable()).toBe(false);
  });
});

describe('parseGestureResults', () => {
  it('parses the Kotlin plugin return shape', () => {
    const raw = [
      {
        category: 'Thumb_Up',
        score: 0.92,
        handedness: 'Right',
        landmarks: [
          [0.5, 0.5, 0.1],
          [0.6, 0.4, 0.2],
        ],
      },
      { category: 'Open_Palm', score: 0.81, handedness: 'Left', landmarks: [] },
    ];
    expect(parseGestureResults(raw)).toEqual([
      {
        category: 'Thumb_Up',
        score: 0.92,
        handedness: 'Right',
        landmarks: [
          { x: 0.5, y: 0.5, z: 0.1 },
          { x: 0.6, y: 0.4, z: 0.2 },
        ],
      },
      { category: 'Open_Palm', score: 0.81, handedness: 'Left', landmarks: [] },
    ]);
  });

  it('drops malformed entries and fills defaults', () => {
    expect(
      parseGestureResults([
        { category: 'Thumb_Up', score: 0.9, landmarks: [[0.5, 0.5]] },
        { category: 'Broken' },
        'not-an-object',
        null,
      ]),
    ).toEqual([
      {
        category: 'Thumb_Up',
        score: 0.9,
        handedness: 'Unknown',
        landmarks: [{ x: 0.5, y: 0.5, z: 0 }],
      },
    ]);
  });

  it('drops NaN scores and NaN landmarks', () => {
    const raw = [
      { category: 'Open_Palm', score: NaN, handedness: 'Right', landmarks: [[0.5, 0.5]] },
      { category: 'Open_Palm', score: 0.9, handedness: 'Right', landmarks: [[NaN, 0.5], [0.5, 0.5]] },
    ];
    const out = parseGestureResults(raw);
    expect(out).toHaveLength(1);
    expect(out[0]!.landmarks).toHaveLength(1);
    expect(out[0]!.landmarks[0]).toEqual({ x: 0.5, y: 0.5, z: 0 });
  });

  it('returns [] for non-array input', () => {
    expect(parseGestureResults(null)).toEqual([]);
    expect(parseGestureResults('nope')).toEqual([]);
    expect(parseGestureResults({})).toEqual([]);
  });
});
