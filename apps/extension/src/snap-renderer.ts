// SnapRenderer: draws the dissolve. The particle math lives in core;
// this owns the canvases — one offscreen canvas sampling the video's
// colours at mask resolution, and one transparent canvas the pipeline
// composites over the background plate. The canvas factory is injected
// so the renderer is testable without a DOM.
import { buildSnapParticles, snapParticleAlpha, updateSnapParticle, type SnapParticle } from '@panoq/core';

export interface CanvasLike {
  width: number;
  height: number;
  getContext: (kind: '2d') => CanvasRenderingContext2D | null;
}

export interface SnapRendererDeps {
  /** In production: document.createElement('canvas') with its size set. */
  createCanvas: (width: number, height: number) => HTMLCanvasElement;
}

export class SnapRenderer {
  private particles: SnapParticle[] = [];
  private layer: HTMLCanvasElement | null = null;
  private lastDraw = 0;

  constructor(private deps: SnapRendererDeps) {}

  get particleCount(): number {
    return this.particles.length;
  }

  /**
   * Start a dissolve from a person mask. The video is sampled at mask
   * resolution for the particles' colours; particles land in output
   * coordinates. `now` is ms.
   */
  start(
    mask: Float32Array,
    maskWidth: number,
    maskHeight: number,
    video: HTMLVideoElement,
    outWidth: number,
    outHeight: number,
    now: number,
  ): void {
    const sample = this.deps.createCanvas(maskWidth, maskHeight);
    const sctx = sample.getContext('2d');
    if (!sctx) return;
    sctx.drawImage(video, 0, 0, maskWidth, maskHeight);
    const data = sctx.getImageData(0, 0, maskWidth, maskHeight).data;
    const colorAt = (mx: number, my: number): [number, number, number] => {
      const i = (my * maskWidth + mx) * 4;
      return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    };
    this.particles = buildSnapParticles(mask, maskWidth, maskHeight, outWidth, outHeight, colorAt, now, {
      seed: Math.floor(now),
    });
    this.layer = this.deps.createCanvas(outWidth, outHeight);
    this.lastDraw = now;
  }

  /**
   * Advance the particles and paint them onto the transparent layer.
   * Returns the layer canvas for the pipeline to composite, or null
   * when the dissolve is finished.
   */
  draw(now: number): HTMLCanvasElement | null {
    if (this.particles.length === 0 || !this.layer) return null;
    const dt = Math.max(0, now - this.lastDraw);
    this.lastDraw = now;
    const ctx = this.layer.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, this.layer.width, this.layer.height);
    this.particles = this.particles.filter((p) => snapParticleAlpha(p, now) > 0);
    for (const p of this.particles) {
      updateSnapParticle(p, dt);
      ctx.globalAlpha = snapParticleAlpha(p, now);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    return this.particles.length > 0 ? this.layer : null;
  }

  get done(): boolean {
    return this.particles.length === 0;
  }
}
