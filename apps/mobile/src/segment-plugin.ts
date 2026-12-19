// The Kotlin segment plugin (commit 47): a VisionCamera frame
// processor plugin that runs MediaPipe's ImageSegmenter on ONE frame
// and returns the person mask. Like the hands plugin it only exists
// after `expo prebuild` — before that every call is a no-op.
import { VisionCameraProxy, type Frame } from 'react-native-vision-camera';

/** The mask resolution the plugin returns (and the particle grid). */
export const SEGMENT_MASK_SIZE = 128;

const plugin = VisionCameraProxy.initFrameProcessorPlugin('panoqSegment', {});

export function isSegmentPluginAvailable(): boolean {
  return plugin != null;
}

/** Call from inside a Skia frame processor (worklet), only on a snap. Raw result, or null. */
export function callSegmentPlugin(frame: Frame): unknown {
  'worklet';
  if (plugin == null) return null;
  try {
    return plugin.call(frame, { run: true });
  } catch {
    return null;
  }
}

/** Validate the raw mask on the JS thread: 128x128 numbers in [0,1]. */
export function parseSegmentMask(raw: unknown): Float32Array | null {
  const size = SEGMENT_MASK_SIZE * SEGMENT_MASK_SIZE;
  if (!Array.isArray(raw) || raw.length !== size) return null;
  const mask = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const v = raw[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    mask[i] = Math.min(1, Math.max(0, v));
  }
  return mask;
}
