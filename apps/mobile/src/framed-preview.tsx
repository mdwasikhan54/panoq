// Skia framed preview: the camera frame drawn through a Skia canvas,
// cropped to the AutoFramer target. Detection runs on the JS side —
// the worklet resizes every 3rd frame to 128x128 RGB and hands the
// bytes to JS (runOnJS), which normalises, runs BlazeFace, decodes and
// updates the shared target. The worklet itself only resizes and draws:
// it never calls imported functions, so the 5-line crop math is inline
// here (see crop-transform.ts, the tested twin of this math). Until the
// first detection lands the target is null and the raw frame renders.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { runOnJS, useSharedValue } from 'react-native-reanimated';
import { Camera, useSkiaFrameProcessor, type CameraDevice } from 'react-native-vision-camera';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { useResizePlugin } from 'vision-camera-resize-plugin';
import { AlphaType, Canvas, ColorType, Picture, Skia, type SkImage, type SkPicture } from '@shopify/react-native-skia';
import { COLORS } from '@panoq/design-tokens';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { photoFilename, uint8ToBase64 } from './capture';
import { callHandsPlugin, parseGestureResults } from './hands-plugin';
import { MobileGestures, spotlightTarget } from './gestures';
import { SEGMENT_MASK_SIZE, callSegmentPlugin, parseSegmentMask } from './segment-plugin';
import { MobileSnap } from './snap';
import { MobileAudioMonitor, createExpoAvLevelSource } from './audio-monitor';
import { ENHANCEMENT_ORDER, enhancementMatrix, nextPreset, type ColorMatrix } from './enhancement';
import type { EnhancementPreset } from '@panoq/core';
import {
  AutoFramer,
  BRB_CARD,
  CAMERA_OFF_CARD,
  DEFAULT_SETTINGS,
  LookAwayDetector,
  SHIELD_CARD,
  buildSnapParticles,
  powerProfile,
  snapParticleAlpha,
  toDetection,
  updateSnapParticle,
  type FaceBox,
  type SnapParticle,
} from '@panoq/core';
import {
  MODEL_INPUT_SIZE,
  MODEL_PATH,
  normalizeRgbToModelInput,
  runFaceModel,
} from './face-detector';
import type { NormalizedRect } from './crop-transform';

export function FramedPreview({ device }: { device: CameraDevice }) {
  const target = useSharedValue<NormalizedRect | null>(null);
  const frameCount = useSharedValue(0);
  const captureRequest = useSharedValue(false);
  const cameraRef = useRef<Camera>(null);
  const [recording, setRecording] = useState(false);
  const [photoState, setPhotoState] = useState<'idle' | 'saved'>('idle');
  const [mediaPermission, requestMediaPermission] = MediaLibrary.usePermissions();
  const [preset, setPreset] = useState<EnhancementPreset>(DEFAULT_SETTINGS.enhancement);
  const [previewOn, setPreviewOn] = useState(true);
  const [brb, setBrb] = useState(false);
  const [reaction, setReaction] = useState<string | null>(null);
  const [shield, setShield] = useState(false);
  const gesturesRef = useRef<MobileGestures | null>(null);
  const spotlightRef = useRef<NormalizedRect | null>(null);
  const snapRequest = useSharedValue(false);
  const lowPower = useSharedValue(DEFAULT_SETTINGS.lowPower);
  const plateRequest = useSharedValue(false);
  const snapRef = useRef<MobileSnap | null>(null);
  const [plateBase64, setPlateBase64] = useState<string | null>(null);
  const [dissolve, setDissolve] = useState<{ particles: SnapParticle[]; startedAt: number } | null>(null);
  const [snapPicture, setSnapPicture] = useState<SkPicture | null>(null);
  const [viewSize, setViewSize] = useState<{ width: number; height: number } | null>(null);
  const lookAwayRef = useRef<LookAwayDetector | null>(null);
  const monitorRef = useRef<MobileAudioMonitor | null>(null);
  const insets = useSafeAreaInsets();

  // Double-clap toggles the preview (VisionCamera releases the device
  // while inactive, so this is the true camera release on mobile).
  // Look-away shows the BRB card; both honour the feature flags.
  useEffect(() => {
    if (!DEFAULT_SETTINGS.features.clapToggle) return;
    const monitor = new MobileAudioMonitor(createExpoAvLevelSource(), () => {
      setPreviewOn((v) => !v);
    });
    monitorRef.current = monitor;
    void monitor.start();
    return () => {
      void monitor.stop();
      monitorRef.current = null;
    };
  }, []);
  const enhancement = useSharedValue<ColorMatrix>(enhancementMatrix(DEFAULT_SETTINGS.enhancement));
  const framerRef = useRef<AutoFramer | null>(null);
  const frameSizeRef = useRef<{ width: number; height: number } | null>(null);
  const { model } = useTensorflowModel(MODEL_PATH, 'android-gpu');
  const { resize } = useResizePlugin();

  /** The detection + framer step, guarded by onFrameBytes below. */
  const frameBytesInner = useCallback(
    (rgb: Uint8Array, frameWidth: number, frameHeight: number) => {
      if (!model) return;
      if (!frameSizeRef.current) {
        frameSizeRef.current = { width: frameWidth, height: frameHeight };
      }
      const size = frameSizeRef.current;
      const boxes = runFaceModel(model, normalizeRgbToModelInput(rgb));
      if (!framerRef.current) {
        framerRef.current = new AutoFramer({
          frame: size,
          padding: DEFAULT_SETTINGS.framing.padding,
          zoom: DEFAULT_SETTINGS.framing.zoom,
          outputAspect: size.width / size.height,
          smoothing: DEFAULT_SETTINGS.framing.smoothing,
          lostGraceMs: 500,
          freq: 30,
        });
      }
      // Boxes come back in 128x128 space; scale them to frame pixels.
      // Keypoints are decoded by the model but not returned in v1, so
      // toDetection fills them with [].
      if (DEFAULT_SETTINGS.features.lookAwayMute) {
        if (!lookAwayRef.current) lookAwayRef.current = new LookAwayDetector();
        setBrb(lookAwayRef.current.update(boxes.length > 0, Date.now()) === 'away');
      }
      if (DEFAULT_SETTINGS.features.snapVanish) {
        if (!snapRef.current) snapRef.current = new MobileSnap();
        if (snapRef.current.updatePresence(boxes.length > 0, Date.now())) {
          plateRequest.value = true;
        }
      }
      // Spotlight replaces the face detections, exactly like the
      // extension: the framer centres on the fingertip with its normal
      // smoothing, and eases back to the face when the finger lowers.
      const spotlight = spotlightRef.current;
      const detections =
        spotlight !== null
          ? [
              toDetection({
                x: spotlight.x * size.width,
                y: spotlight.y * size.height,
                width: spotlight.width * size.width,
                height: spotlight.height * size.height,
                score: 1,
              }),
            ]
          : boxes.map((b: FaceBox) =>
        toDetection({
          x: (b.x / MODEL_INPUT_SIZE) * size.width,
          y: (b.y / MODEL_INPUT_SIZE) * size.height,
          width: (b.width / MODEL_INPUT_SIZE) * size.width,
          height: (b.height / MODEL_INPUT_SIZE) * size.height,
          score: b.score,
        }),
      );
      const rect = framerRef.current.update(detections, Date.now() / 1000);
      target.value = {
        x: rect.x / size.width,
        y: rect.y / size.height,
        width: rect.width / size.width,
        height: rect.height / size.height,
      };
    },
    [model, target],
  );

  /** Guarded entry point the worklet calls: a bad frame (or a model
   * hiccup) must never take the preview down — log it and let the
   * next frame try. */
  const onFrameBytes = useCallback(
    (rgb: Uint8Array, frameWidth: number, frameHeight: number) => {
      try {
        frameBytesInner(rgb, frameWidth, frameHeight);
      } catch (e) {
        console.warn('[panoq] frame detection failed', e);
      }
    },
    [frameBytesInner],
  );

  /** Gesture results arrive from the worklet (raw plugin output). */
  const onGestures = useCallback((raw: unknown) => {
    const results = parseGestureResults(raw);
    if (!gesturesRef.current) gesturesRef.current = new MobileGestures();
    const events = gesturesRef.current.update(results, Date.now());
    if (DEFAULT_SETTINGS.features.snapVanish) {
      if (!snapRef.current) snapRef.current = new MobileSnap();
      if (snapRef.current.update(results, Date.now()) === 'triggered') {
        snapRequest.value = true;
      }
    }
    if (events.thumbsUp && DEFAULT_SETTINGS.features.thumbsUp) {
      setReaction('👍');
      setTimeout(() => setReaction(null), 2500);
    }
    if (events.wave && DEFAULT_SETTINGS.features.wavePan) {
      framerRef.current?.reset();
      setReaction('👋');
      setTimeout(() => setReaction(null), 1500);
    }
    setShield(DEFAULT_SETTINGS.features.palmShield && events.palmShield);
    const size = frameSizeRef.current;
    spotlightRef.current =
      DEFAULT_SETTINGS.features.spotlight && events.spotlight !== null && size !== null
        ? spotlightTarget(events.spotlight.x, events.spotlight.y, size.width, size.height)
        : null;
  }, []);

  /** The plate snapshot arrives from the worklet (PNG bytes). */
  const onPlate = useCallback((bytes: Uint8Array) => {
    setPlateBase64(uint8ToBase64(bytes));
  }, []);

  /** The snap data arrives from the worklet: the person mask + the
   * frame colours at mask resolution. Builds the particles and starts
   * the 1.2 s dissolve. */
  const onSnapData = useCallback((maskRaw: unknown, pixels: Uint8Array) => {
    const mask = parseSegmentMask(maskRaw);
    const size = frameSizeRef.current;
    if (mask === null || size === null) return;
    const now = Date.now();
    // Reduced motion: no particle burst — the plate alone shows, a
    // clean cut instead of a dissolve.
    const particles = DEFAULT_SETTINGS.reduceMotion
      ? []
      : buildSnapParticles(
      mask,
      SEGMENT_MASK_SIZE,
      SEGMENT_MASK_SIZE,
      size.width,
      size.height,
      (mx, my) => {
        const i = (my * SEGMENT_MASK_SIZE + mx) * 4;
        return [pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0];
      },
      now,
    );
    setDissolve({ particles, startedAt: now });
  }, []);

  /** Save one framed PNG to the gallery. Bytes arrive from the worklet. */
  const onPhoto = useCallback(
    async (bytes: Uint8Array) => {
      try {
        if (!mediaPermission?.granted) {
          const res = await requestMediaPermission();
          if (!res.granted) return;
        }
        const uri = (FileSystem.cacheDirectory ?? '') + photoFilename(new Date());
        await FileSystem.writeAsStringAsync(uri, uint8ToBase64(bytes), {
          encoding: FileSystem.EncodingType.Base64,
        });
        await MediaLibrary.createAssetAsync(uri);
        setPhotoState('saved');
        setTimeout(() => setPhotoState('idle'), 2000);
      } catch {
        // Fail silently: the preview keeps running.
      }
    },
    [mediaPermission, requestMediaPermission],
  );

  /** Clip: VisionCamera records the raw camera feed (not the Skia
   * crop — recording the cropped surface needs a native encoder,
   * which v1 does not ship; the framed photo above is the crop). */
  const toggleRecording = useCallback(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    if (recording) {
      try {
        camera.stopRecording();
      } catch {
        // The stop failed — drop the recording state instead of
        // leaving the button stuck on "Stop" forever.
        setRecording(false);
      }
      return;
    }
    void (async () => {
      try {
        if (!mediaPermission?.granted) {
          const res = await requestMediaPermission();
          if (!res.granted) return;
        }
        setRecording(true);
        await camera.startRecording({
          fileType: 'mp4',
          onRecordingFinished: (video) => {
            setRecording(false);
            void MediaLibrary.createAssetAsync(video.path).catch(() => {});
          },
          onRecordingError: () => setRecording(false),
        });
      } catch {
        // startRecording threw (camera busy, no permission at the
        // native level) — the state must not stick on "Stop".
        setRecording(false);
      }
    })();
  }, [recording, mediaPermission, requestMediaPermission]);

  const frameProcessor = useSkiaFrameProcessor(
    (frame) => {
      'worklet';
      try {
        frameCount.value += 1;
        // Gesture poll: every 6th frame (~200 ms at 30 fps, the same
        // cadence as the extension). The plugin returns null when it is
        // absent (before prebuild), so nothing reaches JS then.
        // Low power is the face-only profile: the hands plugin is not
        // polled at all.
        if (!lowPower.value && frameCount.value % 6 === 0) {
          const raw = callHandsPlugin(frame);
          if (raw != null) runOnJS(onGestures)(raw);
        }
        // Plate: the room is empty, so this frame IS the background.
        if (plateRequest.value) {
          plateRequest.value = false;
          const plateImage = frame.__skImage;
          if (plateImage) {
            const surface = Skia.Surface.MakeOffscreen(frame.width, frame.height);
            if (surface) {
              const canvas = surface.getCanvas();
              canvas.drawImage(plateImage, 0, 0);
              const snapshot = surface.makeImageSnapshot();
              if (snapshot) {
                const bytes = snapshot.encodeToBytes();
                snapshot.dispose();
                if (bytes) runOnJS(onPlate)(bytes);
              }
              surface.dispose();
            }
          }
        }
        // Snap: segment the person and sample the frame colours at mask
        // resolution, in one pass, then hand both to JS.
        if (snapRequest.value) {
          snapRequest.value = false;
          const maskRaw = callSegmentPlugin(frame);
          const snapImage = frame.__skImage;
          if (snapImage && maskRaw != null) {
            const surface = Skia.Surface.MakeOffscreen(SEGMENT_MASK_SIZE, SEGMENT_MASK_SIZE);
            if (surface) {
              const canvas = surface.getCanvas();
              const paint = Skia.Paint();
              const src = Skia.XYWHRect(0, 0, frame.width, frame.height);
              const dst = Skia.XYWHRect(0, 0, SEGMENT_MASK_SIZE, SEGMENT_MASK_SIZE);
              canvas.drawImageRect(snapImage, src, dst, paint);
              const snapshot = surface.makeImageSnapshot();
              if (snapshot) {
                const pixels = snapshot.readPixels(0, 0, {
                  width: SEGMENT_MASK_SIZE,
                  height: SEGMENT_MASK_SIZE,
                  colorType: ColorType.RGBA_8888,
                  alphaType: AlphaType.Unpremul,
                });
                snapshot.dispose();
                if (pixels instanceof Uint8Array) runOnJS(onSnapData)(maskRaw, pixels);
              }
              surface.dispose();
            }
          }
        }
        // Photo: render this frame (with the same crop as the preview)
        // to an offscreen surface, encode it as PNG and hand the bytes
        // to JS. __skImage is VisionCamera-internal — if it ever goes
        // away, capture silently does nothing and the preview is fine.
        if (captureRequest.value) {
          captureRequest.value = false;
          const image = frame.__skImage;
          if (image) {
            const surface = Skia.Surface.MakeOffscreen(frame.width, frame.height);
            if (surface) {
              const canvas = surface.getCanvas();
              const photoPaint = Skia.Paint();
              photoPaint.setColorFilter(Skia.ColorFilter.MakeMatrix(enhancement.value));
              const t = target.value;
              if (t) {
                const tw = Math.max(t.width * frame.width, 1);
                const th = Math.max(t.height * frame.height, 1);
                const scale = Math.max(frame.width / tw, frame.height / th);
                canvas.save();
                canvas.scale(scale, scale);
                canvas.translate(-t.x * frame.width, -t.y * frame.height);
                canvas.drawImage(image, 0, 0, photoPaint);
                canvas.restore();
              } else {
                canvas.drawImage(image, 0, 0, photoPaint);
              }
              const snapshot = surface.makeImageSnapshot();
              if (snapshot) {
                const bytes = snapshot.encodeToBytes();
                snapshot.dispose();
                if (bytes) runOnJS(onPhoto)(bytes);
              }
              surface.dispose();
            }
          }
        }
        // Face detection every 3rd frame, every 6th in low power.
        if (frameCount.value % (lowPower.value ? 6 : 3) === 0) {
          const resized = resize(frame, {
            scale: { width: MODEL_INPUT_SIZE, height: MODEL_INPUT_SIZE },
            pixelFormat: 'rgb',
            dataType: 'uint8',
          });
          runOnJS(onFrameBytes)(resized, frame.width, frame.height);
        }
        // Enhancement-lite: the preset's colour matrix as a paint on
        // the frame (and on the photo snapshot below). The paint is
        // built per frame — Skia paints are cheap, and the matrix only
        // changes when the user taps the preset button.
        const paint = Skia.Paint();
        paint.setColorFilter(Skia.ColorFilter.MakeMatrix(enhancement.value));
        const t = target.value;
        if (t) {
          const tw = Math.max(t.width * frame.width, 1);
          const th = Math.max(t.height * frame.height, 1);
          const scale = Math.max(frame.width / tw, frame.height / th);
          frame.save();
          frame.scale(scale, scale);
          frame.translate(-t.x * frame.width, -t.y * frame.height);
          frame.render(paint);
          frame.restore();
        } else {
          frame.render(paint);
        }
      } catch {
        // One bad frame must never kill the processor — skip it and let the next frame try.
      }
    },
    [model, onFrameBytes, onGestures, onPhoto, onPlate, onSnapData, resize],
  );

  // The dissolve: rebuild the Skia picture every frame for 1.2 s.
  const plateImage = useMemo(
    () =>
      plateBase64 ? Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(plateBase64)) : null,
    [plateBase64],
  );
  // The memoised plate image holds a GPU texture — release the
  // previous one when a new plate arrives (and on unmount).
  const prevPlateRef = useRef<SkImage | null>(null);
  useEffect(() => {
    const prev = prevPlateRef.current;
    prevPlateRef.current = plateImage;
    return () => {
      prev?.dispose();
    };
  }, [plateImage]);
  useEffect(() => {
    if (dissolve === null) {
      // Release the last dissolve picture instead of leaking it.
      setSnapPicture((prev) => {
        prev?.dispose();
        return null;
      });
      return;
    }
    const size = frameSizeRef.current;
    const view = viewSize;
    if (size === null || view === null) {
      setDissolve(null);
      return;
    }
    const { particles, startedAt } = dissolve;
    const timer = setInterval(() => {
      const now = Date.now();
      if (now - startedAt >= 1200) {
        clearInterval(timer);
        setDissolve(null);
        setSnapPicture((prev) => {
          prev?.dispose();
          return null;
        });
        return;
      }
      for (const p of particles) updateSnapParticle(p, 16);
      // A new picture is built every 16 ms — dispose the previous
      // one or ~75 pictures pile up on the GPU over the dissolve.
      setSnapPicture((prev) => {
        prev?.dispose();
        return buildDissolvePicture(particles, plateImage, size, view, now);
      });
    }, 16);
    return () => {
      clearInterval(timer);
      setSnapPicture((prev) => {
        prev?.dispose();
        return null;
      });
    };
  }, [dissolve, plateImage, viewSize]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setViewSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      <Camera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={previewOn}
        photo={true}
        video={true}
        audio={false}
        frameProcessor={frameProcessor}
      />
      {!previewOn && (
        <View style={styles.stateOverlay}>
          <Text style={styles.stateTitle}>{CAMERA_OFF_CARD.title}</Text>
          <Text style={styles.stateSubtitle}>{CAMERA_OFF_CARD.subtitle}</Text>
        </View>
      )}
      {brb && previewOn && (
        <View style={styles.stateOverlay}>
          <Text style={styles.stateTitle}>{BRB_CARD.title}</Text>
          <Text style={styles.stateSubtitle}>{BRB_CARD.subtitle}</Text>
        </View>
      )}
      {shield && previewOn && (
        <View style={[styles.shieldPill, { top: insets.top + 16 }]}>
          <Text style={styles.shieldText}>🛡️ {SHIELD_CARD.title}</Text>
        </View>
      )}
      {reaction !== null && previewOn && (
        <View style={styles.reaction}>
          <Text style={styles.reactionText}>{reaction}</Text>
        </View>
      )}
      {snapPicture !== null && (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Picture picture={snapPicture} />
        </Canvas>
      )}
      <View style={[styles.captureBar, { bottom: insets.bottom + 16 }]}>
        <TouchableOpacity
          style={styles.captureButton}
          onPress={() => {
            captureRequest.value = true;
          }}
        >
          <Text style={styles.captureText}>{photoState === 'saved' ? 'Saved ✓' : '📸 Photo'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.captureButton, recording && styles.captureButtonRecording]}
          onPress={() => toggleRecording()}
        >
          <Text style={styles.captureText}>{recording ? '■ Stop' : '● Clip'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.captureButton}
          onPress={() => {
            const next = nextPreset(preset);
            setPreset(next);
            enhancement.value = enhancementMatrix(next);
          }}
        >
          <Text style={styles.captureText}>✦ {preset}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/**
 * One frame of the dissolve: the plate (or near-black when there is
 * no plate yet) with the particles rising and fading over it. The
 * particles live in frame-pixel coordinates; the overlay maps them
 * onto the view with the same cover-fit as the preview.
 */
function buildDissolvePicture(
  particles: SnapParticle[],
  plateImage: SkImage | null,
  frameSize: { width: number; height: number },
  viewSize: { width: number; height: number },
  now: number,
): SkPicture {
  const scale = Math.max(viewSize.width / frameSize.width, viewSize.height / frameSize.height);
  const ox = (viewSize.width - frameSize.width * scale) / 2;
  const oy = (viewSize.height - frameSize.height * scale) / 2;
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, viewSize.width, viewSize.height));
  if (plateImage !== null) {
    const src = Skia.XYWHRect(0, 0, plateImage.width(), plateImage.height());
    const dst = Skia.XYWHRect(ox, oy, frameSize.width * scale, frameSize.height * scale);
    canvas.drawImageRect(plateImage, src, dst, Skia.Paint());
  } else {
    const bg = Skia.Paint();
    bg.setColor(Skia.Color(COLORS.background));
    canvas.drawRect(Skia.XYWHRect(0, 0, viewSize.width, viewSize.height), bg);
  }
  const paint = Skia.Paint();
  for (const p of particles) {
    const alpha = snapParticleAlpha(p, now);
    if (alpha <= 0) continue;
    paint.setColor(Skia.Color(p.color));
    paint.setAlphaf(alpha);
    canvas.drawCircle(ox + p.x * scale, oy + p.y * scale, Math.max(1, p.size * scale), paint);
  }
  return recorder.finishRecordingAsPicture();
}

const styles = StyleSheet.create({
  captureBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  captureButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  captureButtonRecording: { backgroundColor: COLORS.surfaceContainerHigh },
  stateOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10, 10, 10, 0.85)',
  },
  stateTitle: { color: COLORS.onSurface, fontSize: 22, fontWeight: '700' },
  stateSubtitle: { color: COLORS.onSurfaceMuted, marginTop: 8, textAlign: 'center', paddingHorizontal: 32 },
  shieldPill: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: COLORS.background,
    borderColor: COLORS.primary,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  shieldText: { color: COLORS.onSurface, fontWeight: '600' },
  reaction: { position: 'absolute', right: 24, bottom: 120 },
  reactionText: { fontSize: 56 },
  captureText: { color: COLORS.onPrimary, fontWeight: '600' },
});
