// Skia framed preview: the camera frame drawn through a Skia canvas,
// cropped to the AutoFramer target. Detection runs on the JS side —
// the worklet resizes every 3rd frame to 128x128 RGB and hands the
// bytes to JS (runOnJS), which normalises, runs BlazeFace, decodes and
// updates the shared target. The worklet itself only resizes and draws:
// it never calls imported functions, so the 5-line crop math is inline
// here (see crop-transform.ts, the tested twin of this math). Until the
// first detection lands the target is null and the raw frame renders.
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { runOnJS, useSharedValue } from 'react-native-reanimated';
import { Camera, useSkiaFrameProcessor, type CameraDevice } from 'react-native-vision-camera';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { useResizePlugin } from 'vision-camera-resize-plugin';
import { Skia } from '@shopify/react-native-skia';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { photoFilename, uint8ToBase64 } from './capture';
import { AutoFramer, DEFAULT_SETTINGS, toDetection, type FaceBox } from '@panoq/core';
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
  const framerRef = useRef<AutoFramer | null>(null);
  const frameSizeRef = useRef<{ width: number; height: number } | null>(null);
  const { model } = useTensorflowModel(MODEL_PATH, 'android-gpu');
  const { resize } = useResizePlugin();

  const onFrameBytes = useCallback(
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
      const detections = boxes.map((b: FaceBox) =>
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
      camera.stopRecording();
      return;
    }
    void (async () => {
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
    })();
  }, [recording, mediaPermission, requestMediaPermission]);

  const frameProcessor = useSkiaFrameProcessor(
    (frame) => {
      'worklet';
      frameCount.value += 1;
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
            const t = target.value;
            if (t) {
              const tw = Math.max(t.width * frame.width, 1);
              const th = Math.max(t.height * frame.height, 1);
              const scale = Math.max(frame.width / tw, frame.height / th);
              canvas.save();
              canvas.scale(scale, scale);
              canvas.translate(-t.x * frame.width, -t.y * frame.height);
              canvas.drawImage(image, 0, 0);
              canvas.restore();
            } else {
              canvas.drawImage(image, 0, 0);
            }
            const snapshot = surface.makeImageSnapshot();
            if (snapshot) {
              const bytes = snapshot.encodeToBytes();
              if (bytes) runOnJS(onPhoto)(bytes);
            }
          }
        }
      }
      if (frameCount.value % 3 === 0) {
        const resized = resize(frame, {
          scale: { width: MODEL_INPUT_SIZE, height: MODEL_INPUT_SIZE },
          pixelFormat: 'rgb',
          dataType: 'uint8',
        });
        runOnJS(onFrameBytes)(resized, frame.width, frame.height);
      }
      const t = target.value;
      if (t) {
        const tw = Math.max(t.width * frame.width, 1);
        const th = Math.max(t.height * frame.height, 1);
        const scale = Math.max(frame.width / tw, frame.height / th);
        frame.save();
        frame.scale(scale, scale);
        frame.translate(-t.x * frame.width, -t.y * frame.height);
        frame.render();
        frame.restore();
      } else {
        frame.render();
      }
    },
    [model, onFrameBytes, onPhoto, resize],
  );

  return (
    <View style={StyleSheet.absoluteFill}>
      <Camera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={true}
        photo={true}
        video={true}
        audio={false}
        frameProcessor={frameProcessor}
      />
      <View style={styles.captureBar}>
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  captureBar: {
    position: 'absolute',
    bottom: 32,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  captureButton: {
    backgroundColor: '#FF5A1F',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  captureButtonRecording: { backgroundColor: '#6b7280' },
  captureText: { color: '#FFFFFF', fontWeight: '600' },
});
