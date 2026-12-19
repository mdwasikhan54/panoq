// Background blur / dim / replace: the plan's chosen extra from §2.
// The ImageSegmenter mask is already bundled for snap vanish — this
// reuses it. The person is cut out by the mask and drawn over a
// background that is blurred, dimmed, or replaced with near-black.
// The canvas factory is injected so the renderer is testable without
// a DOM. The mask is drawn scaled up with smoothing on, so its edges
// are soft instead of a hard cutout.
import type { BackgroundEffect } from '@panoq/core';

export interface BackgroundEffectRendererDeps {
  /** In production: document.createElement('canvas') with its size set. */
  createCanvas: (width: number, height: number) => HTMLCanvasElement;
}

export class BackgroundEffectRenderer {
  private effect: HTMLCanvasElement | null = null;
  private person: HTMLCanvasElement | null = null;
  private maskCanvas: HTMLCanvasElement | null = null;

  constructor(private deps: BackgroundEffectRendererDeps) {}

  /**
   * Composite one frame: the background (blurred / dimmed / solid)
   * with the person cut out by the mask on top. Returns the effect
   * canvas at source size, or null when it cannot be drawn.
   */
  render(
    video: HTMLVideoElement,
    mask: Float32Array,
    maskWidth: number,
    maskHeight: number,
    mode: BackgroundEffect,
    width: number,
    height: number,
  ): HTMLCanvasElement | null {
    if (mode === 'off') return null;
    const effect = this.sizedCanvas('effect', width, height);
    const ectx = effect?.getContext('2d');
    if (!effect || !ectx) return null;
    // 1. The background.
    if (mode === 'blur') {
      ectx.filter = 'blur(12px)';
      ectx.drawImage(video, 0, 0, width, height);
      ectx.filter = 'none';
    } else if (mode === 'dim') {
      ectx.drawImage(video, 0, 0, width, height);
      ectx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ectx.fillRect(0, 0, width, height);
    } else {
      ectx.fillStyle = '#0A0A0A';
      ectx.fillRect(0, 0, width, height);
    }
    // 2. The person, cut out by the mask.
    const person = this.sizedCanvas('person', width, height);
    const pctx = person?.getContext('2d');
    if (!person || !pctx) return null;
    pctx.globalCompositeOperation = 'source-over';
    pctx.drawImage(video, 0, 0, width, height);
    pctx.globalCompositeOperation = 'destination-in';
    pctx.drawImage(this.maskCanvasFor(mask, maskWidth, maskHeight), 0, 0, width, height);
    // 3. The person over the background.
    ectx.drawImage(person, 0, 0);
    return effect;
  }

  private sizedCanvas(
    which: 'effect' | 'person',
    width: number,
    height: number,
  ): HTMLCanvasElement | null {
    const current = which === 'effect' ? this.effect : this.person;
    if (current && current.width === width && current.height === height) return current;
    const created = this.deps.createCanvas(width, height);
    if (which === 'effect') this.effect = created;
    else this.person = created;
    return created;
  }

  /** The mask as a canvas: white where the person is, transparent
   *  elsewhere. Rebuilt per frame — it is only 128x128. */
  private maskCanvasFor(
    mask: Float32Array,
    maskWidth: number,
    maskHeight: number,
  ): HTMLCanvasElement {
    const canvas = this.deps.createCanvas(maskWidth, maskHeight);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const image = ctx.createImageData(maskWidth, maskHeight);
      for (let i = 0; i < maskWidth * maskHeight; i++) {
        const a = Math.round(Math.min(1, Math.max(0, mask[i] ?? 0)) * 255);
        image.data[i * 4] = 255;
        image.data[i * 4 + 1] = 255;
        image.data[i * 4 + 2] = 255;
        image.data[i * 4 + 3] = a;
      }
      ctx.putImageData(image, 0, 0);
    }
    return canvas;
  }
}
