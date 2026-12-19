// Panoq mobile camera screen: live front-camera preview, framed by
// Skia to the AutoFramer target. Stage H commit 41: the Skia frame
// processor resizes every 3rd frame to 128x128 RGB, BlazeFace runs on
// the JS side, and the smoothed target drives the crop (see
// framed-preview.tsx).
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useCameraDevice, useCameraPermission } from 'react-native-vision-camera';
import { useFaceModel } from './face-detector';
import { FramedPreview } from './framed-preview';

export function CameraScreen() {
  const device = useCameraDevice('front');
  const { hasPermission, requestPermission } = useCameraPermission();
  const model = useFaceModel();

  useEffect(() => {
    if (!hasPermission) void requestPermission();
  }, [hasPermission]);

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
      <FramedPreview device={device} />
      <View style={styles.hud}>
        <Text style={styles.hudText}>Panoq · model {model.status}</Text>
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
