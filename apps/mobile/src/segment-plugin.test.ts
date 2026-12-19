import { describe, expect, it, vi } from 'vitest';

// react-native-vision-camera is native code — it cannot load in node.
vi.mock('react-native-vision-camera', () => ({
  VisionCameraProxy: { initFrameProcessorPlugin: () => undefined },
}));

import { SEGMENT_MASK_SIZE, isSegmentPluginAvailable, parseSegmentMask } from './segment-plugin';

describe('SEGMENT_MASK_SIZE', () => {
  it('is 128', () => {
    expect(SEGMENT_MASK_SIZE).toBe(128);
  });
});

describe('isSegmentPluginAvailable', () => {
  it('is false when the native plugin is absent', () => {
    expect(isSegmentPluginAvailable()).toBe(false);
  });
});

describe('parseSegmentMask', () => {
  it('parses a valid 128x128 mask', () => {
    const raw = new Array(SEGMENT_MASK_SIZE * SEGMENT_MASK_SIZE).fill(0);
    raw[0] = 1;
    raw[100] = 0.7;
    const mask = parseSegmentMask(raw);
    expect(mask).not.toBeNull();
    expect(mask?.length).toBe(SEGMENT_MASK_SIZE * SEGMENT_MASK_SIZE);
    expect(mask?.[0]).toBe(1);
    expect(mask?.[100]).toBeCloseTo(0.7, 6);
  });

  it('rejects the wrong length, NaN and non-numbers', () => {
    expect(parseSegmentMask(new Array(100).fill(0))).toBeNull();
    const bad = new Array(SEGMENT_MASK_SIZE * SEGMENT_MASK_SIZE).fill(0);
    bad[5] = NaN;
    expect(parseSegmentMask(bad)).toBeNull();
    bad[5] = 'x';
    expect(parseSegmentMask(bad)).toBeNull();
    expect(parseSegmentMask(null)).toBeNull();
  });
});
