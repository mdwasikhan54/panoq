// One Euro filter (Casiez et al.): an adaptive low-pass filter that
// smooths jittery signals without lagging behind real movement. The
// cutoff frequency rises with the signal's speed (beta), so slow
// drift is filtered hard while a real head-turn is tracked fast.
// Used to smooth the framing rect over time. Timestamps are seconds.
import type { Rect } from './framing';

class LowPass {
  private y: number | null = null;

  filter(x: number, alpha: number): number {
    this.y = this.y === null ? x : alpha * x + (1 - alpha) * this.y;
    return this.y;
  }

  reset(): void {
    this.y = null;
  }
}

export class OneEuroFilter {
  private xPrev: number | null = null;
  private tPrev: number | null = null;
  private xFilter = new LowPass();
  private dFilter = new LowPass();

  constructor(
    private freq: number,
    private minCutoff = 1,
    private beta = 0,
    private dCutoff = 1,
  ) {}

  private alpha(cutoff: number, te: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / te);
  }

  filter(x: number, t: number): number {
    if (this.tPrev === null || this.xPrev === null) {
      this.tPrev = t;
      this.xPrev = x;
      return this.xFilter.filter(x, 1);
    }
    const te = Math.max(t - this.tPrev, 1e-6);
    this.tPrev = t;
    const dx = (x - this.xPrev) / te;
    const dhat = this.dFilter.filter(dx, this.alpha(this.dCutoff, te));
    const cutoff = this.minCutoff + this.beta * Math.abs(dhat);
    const out = this.xFilter.filter(x, this.alpha(cutoff, te));
    this.xPrev = x;
    return out;
  }

  reset(): void {
    this.xPrev = null;
    this.tPrev = null;
    this.xFilter.reset();
    this.dFilter.reset();
  }
}

/** Four One Euro filters, one per rect component. */
export class RectOneEuro {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;
  private fw: OneEuroFilter;
  private fh: OneEuroFilter;

  constructor(freq: number, minCutoff = 1, beta = 0, dCutoff = 1) {
    this.fx = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.fw = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
    this.fh = new OneEuroFilter(freq, minCutoff, beta, dCutoff);
  }

  filter(rect: Rect, t: number): Rect {
    return {
      x: this.fx.filter(rect.x, t),
      y: this.fy.filter(rect.y, t),
      width: this.fw.filter(rect.width, t),
      height: this.fh.filter(rect.height, t),
    };
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.fw.reset();
    this.fh.reset();
  }
}
