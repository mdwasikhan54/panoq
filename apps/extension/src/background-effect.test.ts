import { describe, expect, it } from 'vitest';
import { BackgroundEffectRenderer } from './background-effect';

type Call = { method: string; args: unknown[] };

class FakeCtx {
  calls: Call[] = [];
  filter = 'none';
  fillStyle = '';
  globalCompositeOperation = 'source-over';
  drawImage(...args: unknown[]) {
    this.calls.push({ method: 'drawImage', args });
  }
  fillRect(...args: unknown[]) {
    this.calls.push({ method: 'fillRect', args });
  }
  createImageData(w: number, h: number) {
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  }
  putImageData(image: { data: Uint8ClampedArray }, x: number, y: number) {
    this.calls.push({ method: 'putImageData', args: [image, x, y] });
  }
}

class FakeCanvas {
  width: number;
  height: number;
  ctx = new FakeCtx();
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    return this.ctx as unknown as CanvasRenderingContext2D;
  }
}

function renderer() {
  const canvases: FakeCanvas[] = [];
  const r = new BackgroundEffectRenderer({
    createCanvas: (w, h) => {
      const c = new FakeCanvas(w, h);
      canvases.push(c);
      return c as unknown as HTMLCanvasElement;
    },
  });
  return { r, canvases };
}

const video = {} as HTMLVideoElement;
const mask = new Float32Array([1, 0, 0.5, 1]);

describe('BackgroundEffectRenderer', () => {
  it('blurs the background and draws the person over it', () => {
    const { r, canvases } = renderer();
    const out = r.render(video, mask, 2, 2, 'blur', 64, 48);
    expect(out).not.toBeNull();
    const effect = canvases.find((c) => c.width === 64 && c.height === 48);
    const effectCtx = effect!.ctx;
    // Background: blurred video, filter reset afterwards.
    expect(effectCtx.filter).toBe('none');
    expect(effectCtx.calls.filter((c) => c.method === 'drawImage').length).toBe(2);
    // Person layer: video, then destination-in with the mask.
    const person = canvases.find((c) => c !== effect && c.width === 64);
    expect(person!.ctx.globalCompositeOperation).toBe('destination-in');
  });

  it('dims the background with a black overlay', () => {
    const { r, canvases } = renderer();
    r.render(video, mask, 2, 2, 'dim', 64, 48);
    const effect = canvases.find((c) => c.width === 64 && c.height === 48);
    expect(effect!.ctx.fillStyle).toBe('rgba(0, 0, 0, 0.6)');
    expect(effect!.ctx.calls.some((c) => c.method === 'fillRect')).toBe(true);
  });

  it('replaces the background with solid near-black, never drawing the video as background', () => {
    const { r, canvases } = renderer();
    r.render(video, mask, 2, 2, 'replace', 64, 48);
    const effect = canvases.find((c) => c.width === 64 && c.height === 48);
    expect(effect!.ctx.fillStyle).toBe('#0A0A0A');
    // The only drawImage on the effect canvas is the person layer.
    expect(effect!.ctx.calls.filter((c) => c.method === 'drawImage').length).toBe(1);
  });

  it('writes the mask as white with alpha from the mask values', () => {
    const { r, canvases } = renderer();
    r.render(video, mask, 2, 2, 'blur', 64, 48);
    const maskCanvas = canvases.find((c) => c.width === 2 && c.height === 2);
    const put = maskCanvas!.ctx.calls.find((c) => c.method === 'putImageData');
    const data = (put!.args[0] as { data: Uint8ClampedArray }).data;
    expect(data[3]).toBe(255); // mask 1
    expect(data[7]).toBe(0); // mask 0
    expect(data[11]).toBe(128); // mask 0.5 -> Math.round(0.5 * 255)
  });

  it('returns null when the mode is off', () => {
    const { r } = renderer();
    expect(r.render(video, mask, 2, 2, 'off', 64, 48)).toBeNull();
  });
});
