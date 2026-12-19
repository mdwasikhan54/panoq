import { describe, expect, it, vi } from 'vitest';
import { SnapRenderer } from './snap-renderer';

function fakeCtx(pixel: [number, number, number] = [255, 0, 0]) {
  const w = 4;
  const h = 4;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = pixel[0];
    data[i * 4 + 1] = pixel[1];
    data[i * 4 + 2] = pixel[2];
    data[i * 4 + 3] = 255;
  }
  return {
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ data, width: w, height: h })),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    globalAlpha: 1,
    fillStyle: '',
  };
}

function fakeFactory() {
  const ctxs: ReturnType<typeof fakeCtx>[] = [];
  const createCanvas = (width: number, height: number): HTMLCanvasElement => {
    const ctx = fakeCtx();
    ctxs.push(ctx);
    return {
      width,
      height,
      getContext: () => ctx as unknown as CanvasRenderingContext2D,
    } as unknown as HTMLCanvasElement;
  };
  return { createCanvas, ctxs };
}

describe('SnapRenderer', () => {
  it('builds red particles from a full mask and paints them', () => {
    const { createCanvas, ctxs } = fakeFactory();
    const r = new SnapRenderer({ createCanvas });
    const mask = new Float32Array(16).fill(1);
    r.start(mask, 4, 4, {} as HTMLVideoElement, 1280, 720, 1000);
    expect(r.particleCount).toBeGreaterThan(0);
    const layer = r.draw(1100);
    expect(layer).not.toBeNull();
    // The layer ctx (second created) painted at least one particle.
    expect(ctxs[1]!.fillRect).toHaveBeenCalled();
    expect(ctxs[1]!.fillStyle).toBe('rgb(255,0,0)');
  });

  it('returns null and is done once every particle has faded', () => {
    const { createCanvas } = fakeFactory();
    const r = new SnapRenderer({ createCanvas });
    const mask = new Float32Array(16).fill(1);
    r.start(mask, 4, 4, {} as HTMLVideoElement, 1280, 720, 1000);
    expect(r.draw(1000 + 1200)).toBeNull();
    expect(r.done).toBe(true);
  });

  it('draws nothing for an empty mask', () => {
    const { createCanvas } = fakeFactory();
    const r = new SnapRenderer({ createCanvas });
    r.start(new Float32Array(16), 4, 4, {} as HTMLVideoElement, 1280, 720, 1000);
    expect(r.particleCount).toBe(0);
    expect(r.draw(1100)).toBeNull();
  });
});
