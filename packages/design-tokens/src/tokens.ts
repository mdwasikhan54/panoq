// Panoq design tokens — the single source of truth for colour, space,
// shape and type across the extension (ui-web) and the Android app
// (react-native-paper). Material 3 Expressive, dark only, near-black
// with one accent: Signal Orange #FF5A1F. No gradients, no second
// accent — the orange is the REC dot, the only colour that speaks.
export const COLORS = {
  background: '#0A0A0A',
  surface: '#121214',
  surfaceContainer: '#1B1B1E',
  surfaceContainerHigh: '#26262A',
  onSurface: '#F3ECEB',
  onSurfaceMuted: '#B8B2AD',
  primary: '#FF5A1F',
  onPrimary: '#0A0A0A',
  primaryContainer: '#5C1E08',
  onPrimaryContainer: '#FFD9C7',
  outline: '#3A3A3E',
  outlineVariant: '#26262A',
  error: '#FF6B6B',
  success: '#4ADE80',
  warning: '#FFD166',
} as const;

export type ColorName = keyof typeof COLORS;

/** 4-pt spacing scale (px). */
export const SPACE = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  huge: 64,
} as const;

/** Shape scale (px). Pill is the default control shape. */
export const RADII = {
  sm: 8,
  md: 16,
  lg: 24,
  pill: 999,
  full: 9999,
} as const;

/** Type. Headings are dot-matrix style (DotGothic16 is the open
 *  dot-matrix face; NDot is the reference); body is Inter. */
export const FONTS = {
  heading: '"DotGothic16", "NDot", monospace',
  body: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

export const TYPE_SCALE = {
  display: { size: 32, lineHeight: 36, weight: 700 },
  title: { size: 20, lineHeight: 26, weight: 700 },
  body: { size: 15, lineHeight: 22, weight: 400 },
  label: { size: 13, lineHeight: 18, weight: 600 },
  caption: { size: 12, lineHeight: 16, weight: 400 },
} as const;

/** WCAG relative luminance of a #rrggbb colour. */
export function luminance(hex: string): number {
  const rgb = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const sorted = [luminance(a), luminance(b)].sort((x, y) => y - x);
  const l1 = sorted[0] ?? 0;
  const l2 = sorted[1] ?? 0;
  return (l1 + 0.05) / (l2 + 0.05);
}
