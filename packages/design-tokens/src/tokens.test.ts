import { describe, expect, it } from 'vitest';
import { COLORS, RADII, SPACE, contrastRatio, paperTheme } from './index';

describe('contrast', () => {
  it('meets WCAG AA (4.5:1) on the pairs that carry text', () => {
    // Signal Orange on near-black: the accent pair (6.35:1 by hand calc).
    expect(contrastRatio(COLORS.primary, COLORS.background)).toBeGreaterThanOrEqual(4.5);
    // Near-black text on the orange button.
    expect(contrastRatio(COLORS.onPrimary, COLORS.primary)).toBeGreaterThanOrEqual(4.5);
    // Body text on the background.
    expect(contrastRatio(COLORS.onSurface, COLORS.background)).toBeGreaterThanOrEqual(4.5);
    // Muted text on the background.
    expect(contrastRatio(COLORS.onSurfaceMuted, COLORS.background)).toBeGreaterThanOrEqual(4.5);
    // Orange text on a surface card.
    expect(contrastRatio(COLORS.primary, COLORS.surface)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('token shape', () => {
  it('has valid hex colours', () => {
    for (const v of Object.values(COLORS)) {
      expect(v).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it('spacing ascends and the pill radius is the default control shape', () => {
    const values = Object.values(SPACE);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(RADII.pill).toBe(999);
  });
});

describe('paperTheme', () => {
  it('is a dark theme built from the same tokens', () => {
    expect(paperTheme.dark).toBe(true);
    expect(paperTheme.colors.primary).toBe(COLORS.primary);
    expect(paperTheme.colors.background).toBe(COLORS.background);
    expect(paperTheme.colors.onSurface).toBe(COLORS.onSurface);
  });
});
