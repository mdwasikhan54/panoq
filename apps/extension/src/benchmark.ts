// Self-benchmark: the pipeline measures itself — detect latency, draw
// time and frame rate — and the degradation ladder steps down when the
// machine cannot keep up. Everything here is local measurement; no
// data leaves the device. The ladder never breaks the call: the last
// rung is the raw camera, which is exactly what the user had without
// Panoq.
export interface BenchmarkSample {
  /** Tracker round-trip for one frame (ms). */
  detectMs: number;
  /** Compositor draw time for one frame (ms). */
  drawMs: number;
  /** Frames per second over the sample window. */
  fps: number;
}

export interface Benchmark {
  detectMs: number;
  drawMs: number;
  fps: number;
  samples: number;
}

export class SelfBenchmark {
  private detectTotal = 0;
  private detectCount = 0;
  private drawTotal = 0;
  private drawCount = 0;
  private tickFrames = 0;
  private windowStart = 0;

  recordDetect(ms: number): void {
    this.detectTotal += ms;
    this.detectCount++;
  }

  recordDraw(ms: number): void {
    this.drawTotal += ms;
    this.drawCount++;
  }

  /** Frames per second over the last window; call once per frame. */
  tick(now: number): number {
    this.tickFrames++;
    if (this.windowStart === 0) this.windowStart = now;
    const elapsed = now - this.windowStart;
    if (elapsed < 1000) return 0;
    const fps = (this.tickFrames / elapsed) * 1000;
    this.windowStart = now;
    this.tickFrames = 0;
    return fps;
  }

  snapshot(fps: number): Benchmark {
    const n = Math.max(1, this.detectCount);
    return {
      detectMs: this.detectTotal / n,
      drawMs: this.drawTotal / Math.max(1, this.drawCount),
      fps,
      samples: n,
    };
  }

  reset(): void {
    this.detectTotal = 0;
    this.detectCount = 0;
    this.drawTotal = 0;
    this.drawCount = 0;
    this.tickFrames = 0;
    this.windowStart = 0;
  }
}

export type DegradationLevel = 0 | 1 | 2 | 3 | 4;

/** Which rung of the ladder a machine is on.
 *  0 full quality · 1 slower detection · 2 enhancement off ·
 *  3 480p output · 4 raw passthrough (framing off, call intact). */
export function degradationFor(sample: BenchmarkSample): DegradationLevel {
  if (sample.fps > 0 && sample.fps < 12) return 4;
  if (sample.detectMs > 300) return 3;
  if (sample.fps > 0 && sample.fps < 18) return 3;
  if (sample.detectMs > 150) return 2;
  if (sample.fps > 0 && sample.fps < 24) return 1;
  if (sample.drawMs > 16) return 2;
  return 0;
}

/** Detection interval (ms) for a ladder rung. */
export function detectIntervalFor(level: DegradationLevel): number {
  switch (level) {
    case 0:
      return 100;
    case 1:
      return 200;
    case 2:
      return 250;
    case 3:
      return 400;
    case 4:
      return 0; // no detection at all
  }
}
