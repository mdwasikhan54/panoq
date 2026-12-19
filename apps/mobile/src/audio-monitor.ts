// Mobile audio monitor: an expo-av recording with metering feeds mic
// levels to the core ClapDetector, which fires onDoubleClap for two
// claps within 600 ms. The expo-av part is injected as a level source
// so the double-clap logic is unit-testable without a mic. The
// recording is only a meter — its file is never saved — and it starts
// only after the user grants the mic permission.
import { ClapDetector } from '@panoq/core';
import { Audio } from 'expo-av';

export const DOUBLE_CLAP_WINDOW_MS = 600;

/** dB metering (-160 silent .. 0 loud) -> linear level 0..1. Anything
 * at or below -120 dB is the noise floor and reads as silence. */
export function dbToLevel(meteringDb: number): number {
  if (!Number.isFinite(meteringDb) || meteringDb <= -120) return 0;
  return Math.min(1, Math.max(0, Math.pow(10, meteringDb / 20)));
}

export interface LevelSource {
  start: (onLevel: (level: number, now: number) => void) => Promise<void>;
  stop: () => Promise<void>;
}

/** The real source: an expo-av recording that only listens. */
export function createExpoAvLevelSource(): LevelSource {
  let recording: Audio.Recording | null = null;
  return {
    start: async (onLevel) => {
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') return;
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const created = await Audio.Recording.createAsync(
        // The preset is a valid RecordingOptions at runtime; its type
        // leaves android/ios/web optional, so the cast closes the gap.
        {
          ...Audio.RecordingOptionsPresets.LOW_QUALITY,
          isMeteringEnabled: true,
        } as Audio.RecordingOptions,
        (recordingStatus) => {
          if (typeof recordingStatus.metering === 'number') {
            onLevel(dbToLevel(recordingStatus.metering), Date.now());
          }
        },
        100,
      );
      recording = created.recording;
    },
    stop: async () => {
      try {
        await recording?.stopAndUnloadAsync();
      } catch {
        // Already stopped — nothing to do.
      }
      recording = null;
    },
  };
}

export class MobileAudioMonitor {
  private detector = new ClapDetector();
  private lastClapAt = -Infinity;
  private running = false;

  constructor(
    private source: LevelSource,
    private onDoubleClap: () => void,
  ) {}

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    await this.source.start((level, now) => {
      if (!this.detector.update(level, now)) return;
      if (now - this.lastClapAt <= DOUBLE_CLAP_WINDOW_MS) {
        this.lastClapAt = -Infinity;
        this.onDoubleClap();
      } else {
        this.lastClapAt = now;
      }
    });
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    await this.source.stop();
  }
}
