// AudioMonitor: listens to a cloned mic track and fires onDoubleClap
// when it hears two claps close together. The mic is CLONED — Meet's
// mute sets enabled=false on the original track, which would silence
// a monitor on the original. One RMS value per poll goes to the core
// ClapDetector; the double-clap window (two claps within 600 ms) keeps
// a single desk knock or a dropped book from toggling the camera.
import { ClapDetector } from '@panoq/core';

export const DOUBLE_CLAP_WINDOW_MS = 600;

/** RMS (0..1) of byte time-domain data (0..255, centre 128). */
export function rmsFromTimeDomain(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < bytes.length; i++) {
    const v = ((bytes[i] ?? 128) - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / bytes.length);
}

export interface AnalyserLike {
  fftSize: number;
  getByteTimeDomainData(array: Uint8Array): void;
}

export interface AudioMonitorDeps {
  analyser: AnalyserLike;
  onDoubleClap: () => void;
  /** Poll interval (ms). Default 10. */
  intervalMs?: number;
}

export class AudioMonitor {
  private detector = new ClapDetector();
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastClapAt = -Infinity;
  private running = false;

  constructor(private deps: AudioMonitorDeps) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    const buffer = new Uint8Array(this.deps.analyser.fftSize);
    this.timer = setInterval(() => {
      this.deps.analyser.getByteTimeDomainData(buffer);
      const now = Date.now();
      if (this.detector.update(rmsFromTimeDomain(buffer), now)) {
        if (now - this.lastClapAt <= DOUBLE_CLAP_WINDOW_MS) {
          this.lastClapAt = -Infinity;
          this.deps.onDoubleClap();
        } else {
          this.lastClapAt = now;
        }
      }
    }, this.deps.intervalMs ?? 10);
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.detector.reset();
    this.lastClapAt = -Infinity;
  }
}
