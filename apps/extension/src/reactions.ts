// ReactionOverlay: the pop-in reaction (thumbs-up, wave, ...) shown
// on the video when a gesture fires. Pure timing math — scale-in,
// hold, fade-out — so it is unit-testable; the canvas is thin DOM glue.
export const REACTION_DURATION_MS = 2500;
const SCALE_IN_MS = 200;
const FADE_OUT_MS = 500;

export interface ReactionState {
  emoji: string;
  /** 0.6 -> 1 during the scale-in, then 1. */
  scale: number;
  /** 1, then 1 -> 0 over the last FADE_OUT_MS. */
  opacity: number;
}

export class ReactionOverlay {
  private shownAt = -Infinity;
  private emoji = '';

  show(emoji: string, now: number): void {
    this.emoji = emoji;
    this.shownAt = now;
  }

  /** Reduced motion: no scale-in, no fade-out — the reaction is
   *  static at full size and opacity for the whole duration. */
  current(now: number, reduceMotion = false): ReactionState | null {
    const t = now - this.shownAt;
    if (t < 0 || t >= REACTION_DURATION_MS) return null;
    if (reduceMotion) return { emoji: this.emoji, scale: 1, opacity: 1 };
    const scale = t < SCALE_IN_MS ? 0.6 + 0.4 * (t / SCALE_IN_MS) : 1;
    const opacity = t > REACTION_DURATION_MS - FADE_OUT_MS ? 1 - (t - (REACTION_DURATION_MS - FADE_OUT_MS)) / FADE_OUT_MS : 1;
    return { emoji: this.emoji, scale, opacity };
  }
}

/** Render the emoji onto a transparent square canvas for compositing. */
export function renderReaction(emoji: string, size = 200): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.font = `${Math.round(size * 0.72)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, size / 2, size / 2 + size * 0.02);
  return canvas;
}
