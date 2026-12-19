import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CameraScreen } from './src/camera-screen';

export default function App() {
  return (
    <SafeAreaProvider>
      <CameraScreen />
    </SafeAreaProvider>
  );
}
