// Skia framed preview: the camera frame drawn through a Skia canvas,
// cropped to the AutoFramer target. Detection runs on the JS side —
// the worklet resizes every 3rd frame to 128x128 RGB and hands the
// bytes to JS (runOnJS), which normalises, runs BlazeFace, decodes and
// updates the shared target. The worklet itself only resizes and draws:
// it never calls imported functions, so the 5-line crop math is inline
// here (see crop-transform.ts, the tested twin of this math). Until the
// first detection lands the target is null and the raw frame renders.
import { useCallback, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { runOnJS, useSharedValue } from 'react-native-reanimated';
import { Camera, useSkiaFrameProcessor, type CameraDevice } from 'react-native-vision-camera';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { useResizePlugin } from 'vision-camera-resize-plugin';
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

  const frameProcessor = useSkiaFrameProcessor(
    (frame) => {
      'worklet';
      frameCount.value += 1;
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
    [model, onFrameBytes, resize],
  );

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={true}
      frameProcessor={frameProcessor}
    />
  );
}
