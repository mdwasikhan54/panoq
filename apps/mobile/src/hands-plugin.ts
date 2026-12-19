// The Kotlin hands plugin (commit 45): a VisionCamera frame processor
// plugin that runs MediaPipe's GestureRecognizer on-device. The native
// plugin only exists after `expo prebuild` — in Expo Go (or before
// prebuild) initFrameProcessorPlugin returns undefined and every call
// is a no-op, so the preview never breaks.
//
// Worklet rule: the plugin call runs inside the frame processor
// (worklet), but parsing runs on the JS thread — a worklet cannot call
// an imported plain function. So the worklet returns the raw result
// and the JS side parses it via parseGestureResults.
import { VisionCameraProxy, type Frame } from 'react-native-vision-camera';

export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface MobileGestureResult {
  category: string;
  score: number;
  handedness: string;
  landmarks: HandLandmark[];
}

const plugin = VisionCameraProxy.initFrameProcessorPlugin('panoqHands', {});

export function isHandsPluginAvailable(): boolean {
  return plugin != null;
}

/** Call from inside a Skia frame processor (worklet). Raw result, or null. */
export function callHandsPlugin(frame: Frame): unknown {
  'worklet';
  if (plugin == null) return null;
  try {
    return plugin.call(frame);
  } catch {
    return null;
  }
}

/** Validate one raw plugin result on the JS thread; malformed entries are dropped. */
export function parseGestureResults(raw: unknown): MobileGestureResult[] {
  if (!Array.isArray(raw)) return [];
  const out: MobileGestureResult[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const r = item as Record<string, unknown>;
    if (typeof r.category !== 'string' || typeof r.score !== 'number') continue;
    const landmarks: HandLandmark[] = [];
    if (Array.isArray(r.landmarks)) {
      for (const lm of r.landmarks) {
        if (Array.isArray(lm) && lm.length >= 2 && typeof lm[0] === 'number' && typeof lm[1] === 'number') {
          landmarks.push({ x: lm[0], y: lm[1], z: typeof lm[2] === 'number' ? lm[2] : 0 });
        }
      }
    }
    out.push({
      category: r.category,
      score: r.score,
      handedness: typeof r.handedness === 'string' ? r.handedness : 'Unknown',
      landmarks,
    });
  }
  return out;
}
