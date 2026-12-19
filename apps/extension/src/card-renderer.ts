// CardRenderer: draws a feature card ("Camera off", "Be right back")
// onto an offscreen 2D canvas, which the pipeline then puts on the
// output — through the WebGL compositor (canvas as a texture) or
// plain drawImage on the 2D path. Dark card, Signal Orange accent,
// white title. Layout is a pure function so it is unit-testable;
// the canvas part is thin DOM glue.
import type { CardContent } from '@panoq/core';

// Card palette — these literals mirror @panoq/design-tokens (the
// extension does not depend on the tokens package; the values must
// stay in sync with COLORS there). The title used to be pure white
// and the subtitle a third muted grey; both are now the tokens.
export const CARD_BG = '#0a0a0a';
export const CARD_ACCENT = '#ff5a1f';
export const CARD_TITLE = '#F3ECEB';
export const CARD_SUBTITLE = '#B8B2AD';

export interface CardLayout {
  titleFontPx: number;
  subtitleFontPx: number;
  bar: { x: number; y: number; width: number; height: number };
  title: { x: number; y: number };
  subtitle: { x: number; y: number };
}

/** Deterministic layout for a card of the given output size. */
export function cardLayout(width: number, height: number): CardLayout {
  const titleFontPx = Math.max(24, Math.round(height * 0.055));
  const subtitleFontPx = Math.max(13, Math.round(height * 0.028));
  const barWidth = Math.round(width * 0.12);
  const barHeight = Math.max(6, Math.round(height * 0.012));
  const barX = Math.round((width - barWidth) / 2);
  const barY = Math.round(height * 0.36);
  const titleY = barY + barHeight + Math.round(titleFontPx * 1.6);
  const subtitleY = titleY + Math.round(subtitleFontPx * 2.1);
  return {
    titleFontPx,
    subtitleFontPx,
    bar: { x: barX, y: barY, width: barWidth, height: barHeight },
    title: { x: Math.round(width / 2), y: titleY },
    subtitle: { x: Math.round(width / 2), y: subtitleY },
  };
}

export function renderCard(card: CardContent, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const layout = cardLayout(canvas.width, canvas.height);
  ctx.fillStyle = CARD_BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = CARD_ACCENT;
  const { bar } = layout;
  ctx.beginPath();
  ctx.roundRect(bar.x, bar.y, bar.width, bar.height, bar.height / 2);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = CARD_TITLE;
  ctx.font = `600 ${layout.titleFontPx}px system-ui, sans-serif`;
  ctx.fillText(card.title, layout.title.x, layout.title.y);
  ctx.fillStyle = CARD_SUBTITLE;
  ctx.font = `400 ${layout.subtitleFontPx}px system-ui, sans-serif`;
  ctx.fillText(card.subtitle, layout.subtitle.x, layout.subtitle.y);
  return canvas;
}
