// Panoq mobile camera screen: live front-camera preview, framed by
// Skia to the AutoFramer target. Stage H commit 41: the Skia frame
// processor resizes every 3rd frame to 128x128 RGB, BlazeFace runs on
// the JS side, and the smoothed target drives the crop (see
// framed-preview.tsx).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCameraDevice, useCameraPermission } from 'react-native-vision-camera';
import { COLORS } from '@panoq/design-tokens';
import { useFaceModel } from './face-detector';
import { FramedPreview } from './framed-preview';

export function CameraScreen() {
  const device = useCameraDevice('front');
  const { hasPermission, requestPermission } = useCameraPermission();
  const model = useFaceModel();
  const insets = useSafeAreaInsets();

  React.useEffect(() => {
    if (!hasPermission) void requestPermission();
  }, [hasPermission]);

  if (!device) {
    return (
      <View style={styles.center}>
        <Text style={styles.messageText}>No camera device found</Text>
      </View>
    );
  }
  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <Text style={styles.messageText}>Camera permission needed</Text>
      </View>
    );
  }
  return (
    <View style={styles.container}>
      <FramedPreview device={device} />
      <View style={[styles.hud, { top: insets.top + 12 }]}>
        <Text style={styles.hudText}>Panoq · model {model.status}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.background },
  // The empty states sit on the near-black background — the text must
  // carry the token colour, or it renders near-invisible (1.06:1).
  messageText: { color: COLORS.onSurface, fontSize: 16, textAlign: 'center', paddingHorizontal: 32 },
  // The HUD sits below the notch/status bar via the safe-area inset,
  // not a hardcoded 48 px.
  hud: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  // Near-black on Signal Orange — the only on-orange text colour with
  // enough contrast (white on this orange is 3.12:1 and fails AA).
  hudText: { color: COLORS.onPrimary, backgroundColor: COLORS.primary, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, overflow: 'hidden' },
});
