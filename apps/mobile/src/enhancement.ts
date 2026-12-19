// Enhancement-lite (mobile): the same four presets as the extension,
// applied as a Skia colour-matrix paint on the frame (and on the photo
// snapshot). A 4x5 matrix in 0..1 space, rows R/G/B/A, each row
// [r, g, b, a, offset]. Presets compose brightness, then contrast,
// then saturation — the same order the extension's compositor uses.
import type { EnhancementPreset } from '@panoq/core';

export type ColorMatrix = [
  number, number, number, number, number,
  number, number, number, number, number,
  number, number, number, number, number,
  number, number, number, number, number,
];

export const IDENTITY_MATRIX: ColorMatrix = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

function brightnessMatrix(b: number): ColorMatrix {
  return [1, 0, 0, 0, b, 0, 1, 0, 0, b, 0, 0, 1, 0, b, 0, 0, 0, 1, 0];
}

function contrastMatrix(c: number): ColorMatrix {
  const o = (1 - c) * 0.5;
  return [c, 0, 0, 0, o, 0, c, 0, 0, o, 0, 0, c, 0, o, 0, 0, 0, 1, 0];
}

function saturationMatrix(s: number): ColorMatrix {
  const lr = 0.2126;
  const lg = 0.7152;
  const lb = 0.0722;
  return [
    lr + (1 - lr) * s, lg * (1 - s), lb * (1 - s), 0, 0,
    lr * (1 - s), lg + (1 - lg) * s, lb * (1 - s), 0, 0,
    lr * (1 - s), lg * (1 - s), lb + (1 - lb) * s, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

/** Multiply two 4x5 colour matrices (a applied after b). */
export function multiplyMatrices(a: ColorMatrix, b: ColorMatrix): ColorMatrix {
  const out = new Array<number>(20).fill(0);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[row * 5 + k]! * b[k * 5 + col]!;
      out[row * 5 + col] = sum;
    }
    out[row * 5 + 4] =
      a[row * 5 + 0]! * b[0 * 5 + 4]! +
      a[row * 5 + 1]! * b[1 * 5 + 4]! +
      a[row * 5 + 2]! * b[2 * 5 + 4]! +
      a[row * 5 + 3]! * b[3 * 5 + 4]! +
      a[row * 5 + 4]!;
  }
  return out as unknown as ColorMatrix;
}

const PRESET_TUNING: Record<EnhancementPreset, { brightness: number; contrast: number; saturation: number }> = {
  off: { brightness: 0, contrast: 1, saturation: 1 },
  auto: { brightness: 0, contrast: 1.08, saturation: 1.12 },
  'low-light': { brightness: 0.12, contrast: 1.15, saturation: 1.05 },
  crisp: { brightness: 0, contrast: 1.18, saturation: 1.25 },
};

export const ENHANCEMENT_ORDER: EnhancementPreset[] = ['off', 'auto', 'low-light', 'crisp'];

/** The colour matrix for a preset (identity for off). */
export function enhancementMatrix(preset: EnhancementPreset): ColorMatrix {
  const t = PRESET_TUNING[preset];
  if (t.brightness === 0 && t.contrast === 1 && t.saturation === 1) return [...IDENTITY_MATRIX];
  const m = multiplyMatrices(
    saturationMatrix(t.saturation),
    multiplyMatrices(contrastMatrix(t.contrast), brightnessMatrix(t.brightness)),
  );
  return m;
}

/** Next preset in the cycle (the capture-bar button taps through them). */
export function nextPreset(preset: EnhancementPreset): EnhancementPreset {
  const i = ENHANCEMENT_ORDER.indexOf(preset);
  return ENHANCEMENT_ORDER[(i + 1) % ENHANCEMENT_ORDER.length]!;
}
