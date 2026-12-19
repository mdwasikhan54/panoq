import { describe, expect, it } from 'vitest';
import { CARD_ACCENT, CARD_BG, CARD_SUBTITLE, CARD_TITLE, cardLayout } from './card-renderer';

describe('card colours', () => {
  it('uses the Panoq palette', () => {
    expect(CARD_BG).toBe('#0a0a0a');
    expect(CARD_ACCENT).toBe('#ff5a1f');
    expect(CARD_TITLE).toBe('#ffffff');
    expect(CARD_SUBTITLE).toBe('#a1a1aa');
  });
});

describe('cardLayout', () => {
  it('centres the bar and text on a 720p frame', () => {
    const layout = cardLayout(1280, 720);
    expect(layout.bar.x + layout.bar.width / 2).toBe(640);
    expect(layout.title.x).toBe(640);
    expect(layout.subtitle.x).toBe(640);
    expect(layout.title.y).toBeGreaterThan(layout.bar.y + layout.bar.height);
    expect(layout.subtitle.y).toBeGreaterThan(layout.title.y);
  });

  it('scales fonts with the frame and never goes below the minimum', () => {
    const big = cardLayout(1920, 1080);
    const small = cardLayout(320, 240);
    expect(big.titleFontPx).toBeGreaterThan(small.titleFontPx);
    expect(small.titleFontPx).toBeGreaterThanOrEqual(24);
    expect(small.subtitleFontPx).toBeGreaterThanOrEqual(13);
  });

  it('keeps the bar inside the frame on a portrait frame', () => {
    const layout = cardLayout(480, 854);
    expect(layout.bar.x).toBeGreaterThanOrEqual(0);
    expect(layout.bar.x + layout.bar.width).toBeLessThanOrEqual(480);
    expect(layout.subtitle.y).toBeLessThan(854);
  });
});
