// Panoq mobile camera screen: live front-camera preview with a frame
// processor. The spike proves the camera + processor pipeline runs;
// Stage H wires the frame -> tensor bridge and calls the BlazeFace
// model on live frames (see face-detector.ts — model loading, decode
// and NMS are ready and unit-tested).
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { Camera, useCameraDevice, useCameraPermission, useFrameProcessor } from 'react-native-vision-camera';
import { useFaceModel } from './face-detector';

export function CameraScreen() {
  const device = useCameraDevice('front');
  const { hasPermission, requestPermission } = useCameraPermission();
  const frames = useSharedValue(0);
  const [frameCount, setFrameCount] = useState(0);
  const model = useFaceModel();

  const frameProcessor = useFrameProcessor((frame) => {
    'worklet';
    void frame;
    frames.value += 1;
  }, []);

  useEffect(() => {
    if (!hasPermission) void requestPermission();
  }, [hasPermission]);

  useEffect(() => {
    const id = setInterval(() => {
      setFrameCount(frames.value);
    }, 500);
    return () => clearInterval(id);
  }, [frames]);

  if (!device) {
    return (
      <View style={styles.center}>
        <Text>No camera device found</Text>
      </View>
    );
  }
  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <Text>Camera permission needed</Text>
      </View>
    );
  }
  return (
    <View style={styles.container}>
      <Camera style={StyleSheet.absoluteFill} device={device} isActive={true} frameProcessor={frameProcessor} />
      <View style={styles.hud}>
        <Text style={styles.hudText}>
          Panoq · {frameCount} frames · model {model.status}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0A0A0A' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0A0A0A' },
  hud: { position: 'absolute', top: 48, left: 16, right: 16, alignItems: 'center' },
  hudText: { color: '#FFFFFF', backgroundColor: '#FF5A1F', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, overflow: 'hidden' },
});
