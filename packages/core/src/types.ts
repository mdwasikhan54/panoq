// Shared types: the vocabulary every Panoq platform speaks. The
// extension (web), the mobile app and the tests all import these —
// platforms only supply a Tracker adapter and read PanoqSettings.
import type { FaceBox, GestureResult, SegmentResult } from './vision-protocol';

export interface Keypoint {
  x: number;
  y: number;
}

/** One detected face: its box plus the 6 BlazeFace keypoints (may be empty). */
export interface Detection {
  box: FaceBox;
  keypoints: Keypoint[];
}

/** A face box with no keypoints is a valid Detection. */
export function toDetection(face: FaceBox): Detection {
  return { box: face, keypoints: [] };
}

/** Live health of a tracker: whether the inference host answered, the
 *  last worker error, and how many detects ran vs timed out. A dead
 *  host used to fail silently (detect just returned []); the popup
 *  diagnostics now surface this so a dead tracker is visible. */
export interface TrackerStatus {
  ready: boolean;
  lastError: string | null;
  detects: number;
  detectTimeouts: number;
}

/** A platform's face tracker. TFrame is the platform's frame type
 *  (ImageBitmap on the web, a native frame handle on mobile). */
export interface Tracker<TFrame> {
  readonly kind: string;
  init(): Promise<void>;
  /** Detect faces in one frame. `null` means UNKNOWN — the tracker
   *  failed, timed out, or never became ready. Callers must NOT
   *  treat null as "no face" (that is how a dead tracker used to
   *  put a "Be right back" card over a live call). */
  detect(frame: TFrame): Promise<Detection[] | null>;
  /** Optional: live health (extension only). */
  getStatus?(): TrackerStatus;
  /** Optional: hand-gesture recognition (extension only; mobile has its own). */
  detectGestures?(frame: TFrame): Promise<GestureResult[]>;
  /** Optional: person segmentation (extension only; the snap effect's mask). */
  segment?(frame: TFrame): Promise<SegmentResult | null>;
  dispose(): void;
}

export interface FramingSettings {
  enabled: boolean;
  /** How far the frame may follow you, as a fraction of the frame size
   *  per side (0.10 = up to 10% each way). 0 = the full frame, never moves. */
  panRange: number;
  /** 1 = the pan window as-is; >1 = a smaller window (user zoom). */
  zoom: number;
  /** 0 = snap instantly; 1 = never move. Applied per frame. */
  smoothing: number;
}

export type EnhancementPreset = 'off' | 'auto' | 'low-light' | 'crisp';

/** Background effect: blur, dim or replace the background behind the
 *  person, using the same segmenter mask as snap vanish. */
export type BackgroundEffect = 'off' | 'blur' | 'dim' | 'replace';

export interface FeatureFlags {
  clapToggle: boolean;
  snapVanish: boolean;
  wavePan: boolean;
  thumbsUp: boolean;
  lookAwayMute: boolean;
  palmShield: boolean;
  photoBooth: boolean;
  spotlight: boolean;
}

export interface PanoqSettings {
  framing: FramingSettings;
  enhancement: EnhancementPreset;
  backgroundEffect: BackgroundEffect;
  /** Low-power mode: the face-only profile (see power.ts). */
  lowPower: boolean;
  /** Reduce motion: no particle burst, no reaction animation, no
   *  wipe. The photosensitivity rule. */
  reduceMotion: boolean;
  features: FeatureFlags;
  /** KeyboardEvent.code for the panic key (instant OFF). */
  panicKey: string;
  /** Per-hostname framing override; a hostname missing here means on. */
  sites: Record<string, boolean>;
}

export const DEFAULT_SETTINGS: PanoqSettings = {
  framing: { enabled: true, panRange: 0.1, zoom: 1, smoothing: 0.35 },
  enhancement: 'auto',
  backgroundEffect: 'off',
  lowPower: false,
  reduceMotion: false,
  features: {
    clapToggle: true,
    snapVanish: true,
    wavePan: true,
    thumbsUp: true,
    lookAwayMute: true,
    palmShield: true,
    photoBooth: true,
    spotlight: true,
  },
  panicKey: 'KeyP',
  sites: {},
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Merge a partial settings object over the defaults, clamping every
 *  numeric range so a bad stored value can never break framing. */
export function validateSettings(partial: Partial<PanoqSettings> = {}): PanoqSettings {
  // A hostile caller (or a bad JSON parse) can hand null, an array,
  // or wrong-typed sections — partial.framing used to throw on null.
  if (partial === null || typeof partial !== 'object' || Array.isArray(partial)) {
    return {
      ...DEFAULT_SETTINGS,
      framing: { ...DEFAULT_SETTINGS.framing },
      features: { ...DEFAULT_SETTINGS.features },
      sites: {},
    };
  }
  const isPlain = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === 'object' && !Array.isArray(v);
  const rawFraming: Record<string, unknown> = isPlain(partial.framing) ? partial.framing : {};
  const rawFeatures: Record<string, unknown> = isPlain(partial.features) ? partial.features : {};
  // A non-boolean enabled / feature flag used to pass through verbatim
  // ('yes', 1) — coerce every flag to a real boolean.
  const framing = {
    ...DEFAULT_SETTINGS.framing,
    ...rawFraming,
    enabled: typeof rawFraming.enabled === 'boolean' ? rawFraming.enabled : DEFAULT_SETTINGS.framing.enabled,
  };
  const features: typeof DEFAULT_SETTINGS.features = {
    ...DEFAULT_SETTINGS.features,
    ...Object.fromEntries(
      Object.keys(DEFAULT_SETTINGS.features).map((k) => [
        k,
        typeof rawFeatures[k] === 'boolean'
          ? rawFeatures[k]
          : DEFAULT_SETTINGS.features[k as keyof typeof DEFAULT_SETTINGS.features],
      ]),
    ),
  };
  const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return {
    framing: {
      enabled: framing.enabled,
      panRange: clamp(num(framing.panRange, DEFAULT_SETTINGS.framing.panRange), 0, 0.2),
      zoom: clamp(num(framing.zoom, DEFAULT_SETTINGS.framing.zoom), 1, 3),
      smoothing: clamp(num(framing.smoothing, DEFAULT_SETTINGS.framing.smoothing), 0, 0.95),
    },
    enhancement: ['off', 'auto', 'low-light', 'crisp'].includes(partial.enhancement ?? '')
      ? (partial.enhancement as EnhancementPreset)
      : DEFAULT_SETTINGS.enhancement,
    backgroundEffect: ['off', 'blur', 'dim', 'replace'].includes(partial.backgroundEffect ?? '')
      ? (partial.backgroundEffect as BackgroundEffect)
      : DEFAULT_SETTINGS.backgroundEffect,
    lowPower:
      typeof partial.lowPower === 'boolean' ? partial.lowPower : DEFAULT_SETTINGS.lowPower,
    reduceMotion:
      typeof partial.reduceMotion === 'boolean' ? partial.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
    features,
    panicKey: typeof partial.panicKey === 'string' && partial.panicKey.length > 0 ? partial.panicKey : DEFAULT_SETTINGS.panicKey,
    sites:
      partial.sites !== null && typeof partial.sites === 'object' && !Array.isArray(partial.sites)
        ? Object.fromEntries(
            Object.entries(partial.sites).filter(
              ([k, v]) => typeof k === 'string' && typeof v === 'boolean',
            ),
          )
        : {},
  };
}
