// AutoFramer: the per-frame brain. It takes the detections for one
// frame and returns the smoothed crop rect. Multi-face = union of all
// boxes. Lost face = hold the last rect through a short grace period,
// then ease back to the full frame (so a blink or a brief turn-away
// never makes the picture jump). Smoothing 0..0.95 maps to the One
// Euro min-cutoff: 0 is responsive (~2.2 Hz), 0.95 is very calm (~0.3 Hz).
import { clampRectToFrame, computeTargetRect, fitAspect, fitInsideFrame, unionBox, type FrameSize, type Rect } from './framing';
import { RectOneEuro } from './one-euro';
import type { Detection } from './types';

export interface AutoFramerOptions {
  frame: FrameSize;
  padding: number;
  zoom: number;
  outputAspect: number;
  smoothing: number;
  /** How long to hold the last rect after the face is lost (ms). */
  lostGraceMs: number;
  /** Frames per second the filter assumes. */
  freq: number;
}

export const DEFAULT_AUTO_FRAMER: AutoFramerOptions = {
  frame: { width: 1920, height: 1080 },
  padding: 0.4,
  zoom: 1,
  outputAspect: 1280 / 720,
  smoothing: 0.35,
  lostGraceMs: 500,
  freq: 30,
};

export class AutoFramer {
  private rectFilter: RectOneEuro;
  private lastTarget: Rect;
  private lostSince: number | null = null;

  constructor(private opts: AutoFramerOptions) {
    const minCutoff = 0.2 + (1 - opts.smoothing) * 2.0;
    this.rectFilter = new RectOneEuro(opts.freq, minCutoff, 0.02);
    this.lastTarget = { x: 0, y: 0, width: opts.frame.width, height: opts.frame.height };
  }

  /** The smoothed crop rect for this frame. `now` is seconds.
   *  Detections with non-finite values (or non-positive size) are
   *  dropped — one bad box from the tracker must never poison the
   *  crop. A frame with no valid face counts as lost face. */
  update(detections: Detection[], now: number): Rect {
    const valid = detections.filter((d) => {
      const b = d.box;
      return (
        Number.isFinite(b.x) &&
        Number.isFinite(b.y) &&
        Number.isFinite(b.width) &&
        Number.isFinite(b.height) &&
        Number.isFinite(b.score) &&
        b.width > 0 &&
        b.height > 0
      );
    });
    if (valid.length > 0) {
      this.lostSince = null;
      const union = unionBox(valid.map((d) => d.box));
      const target = computeTargetRect(this.opts.frame, union, {
        padding: this.opts.padding,
        zoom: this.opts.zoom,
        smoothing: this.opts.smoothing,
        outputAspect: this.opts.outputAspect,
      });
      this.lastTarget = target;
      // The filter smooths each component independently, so the
      // filtered rect's aspect drifts off the output aspect while it
      // moves — and the compositor stretches the crop to the full
      // output, so the picture would warp. Re-fit the aspect (and
      // shrink proportionally if it no longer fits), then re-clamp,
      // on every output.
      return clampRectToFrame(
        fitInsideFrame(fitAspect(this.rectFilter.filter(target, now), this.opts.outputAspect), this.opts.frame),
        this.opts.frame,
      );
    }
    if (this.lostSince === null) this.lostSince = now;
    const lostMs = (now - this.lostSince) * 1000;
    const target =
      lostMs < this.opts.lostGraceMs
        ? this.lastTarget
        : { x: 0, y: 0, width: this.opts.frame.width, height: this.opts.frame.height };
    return clampRectToFrame(
      fitInsideFrame(fitAspect(this.rectFilter.filter(target, now), this.opts.outputAspect), this.opts.frame),
      this.opts.frame,
    );
  }

  reset(): void {
    this.rectFilter.reset();
    this.lastTarget = { x: 0, y: 0, width: this.opts.frame.width, height: this.opts.frame.height };
    this.lostSince = null;
  }
}
