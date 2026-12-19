import { describe, expect, it } from 'vitest';
import {
  degradationFor,
  detectIntervalFor,
  SelfBenchmark,
  type BenchmarkSample,
} from './benchmark';

const good: BenchmarkSample = { detectMs: 40, drawMs: 4, fps: 30 };
const slowDetect: BenchmarkSample = { detectMs: 200, drawMs: 4, fps: 30 };
const slowFps: BenchmarkSample = { detectMs: 40, drawMs: 4, fps: 20 };
const struggling: BenchmarkSample = { detectMs: 350, drawMs: 20, fps: 14 };

describe('degradationFor', () => {
  it('stays at full quality on a good machine', () => {
    expect(degradationFor(good)).toBe(0);
  });

  it('steps down for slow detection', () => {
    expect(degradationFor(slowDetect)).toBe(2);
  });

  it('steps down for low fps', () => {
    expect(degradationFor(slowFps)).toBe(1);
  });

  it('goes to 480p when detection is very slow', () => {
    expect(degradationFor(struggling)).toBe(3);
  });

  it('passes through raw below 12 fps', () => {
    expect(degradationFor({ detectMs: 40, drawMs: 4, fps: 10 })).toBe(4);
  });

  it('does not punish an unmeasured fps of 0', () => {
    expect(degradationFor({ detectMs: 40, drawMs: 4, fps: 0 })).toBe(0);
  });
});

describe('detectIntervalFor', () => {
  it('slows detection as the ladder descends, and stops at rung 4', () => {
    expect(detectIntervalFor(0)).toBe(100);
    expect(detectIntervalFor(1)).toBe(200);
    expect(detectIntervalFor(2)).toBe(250);
    expect(detectIntervalFor(3)).toBe(400);
    expect(detectIntervalFor(4)).toBe(0);
  });
});

describe('SelfBenchmark', () => {
  it('averages detect and draw times', () => {
    const b = new SelfBenchmark();
    b.recordDetect(40);
    b.recordDetect(60);
    b.recordDraw(4);
    b.recordDraw(6);
    const snap = b.snapshot(30);
    expect(snap.detectMs).toBe(50);
    expect(snap.drawMs).toBe(5);
    expect(snap.fps).toBe(30);
  });

  it('reports 0 fps until a full second passes', () => {
    const b = new SelfBenchmark();
    expect(b.tick(1000)).toBe(0);
    b.recordDetect(40);
    expect(b.tick(1500)).toBe(0);
    expect(b.tick(2100)).toBeGreaterThan(0);
  });
});
