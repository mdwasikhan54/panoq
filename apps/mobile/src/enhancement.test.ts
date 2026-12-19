import { describe, expect, it } from 'vitest';
import {
  ENHANCEMENT_ORDER,
  IDENTITY_MATRIX,
  enhancementMatrix,
  multiplyMatrices,
  nextPreset,
} from './enhancement';

describe('IDENTITY_MATRIX', () => {
  it('is 20 numbers with 1s on the diagonal', () => {
    expect(IDENTITY_MATRIX).toHaveLength(20);
    expect(IDENTITY_MATRIX[0]).toBe(1);
    expect(IDENTITY_MATRIX[6]).toBe(1);
    expect(IDENTITY_MATRIX[12]).toBe(1);
    expect(IDENTITY_MATRIX[18]).toBe(1);
    expect(IDENTITY_MATRIX[4]).toBe(0);
  });
});

describe('multiplyMatrices', () => {
  it('identity times identity is identity', () => {
    expect(multiplyMatrices(IDENTITY_MATRIX, IDENTITY_MATRIX)).toEqual(IDENTITY_MATRIX);
  });
});

describe('enhancementMatrix', () => {
  it('off is the identity', () => {
    expect(enhancementMatrix('off')).toEqual(IDENTITY_MATRIX);
  });

  it('every preset is 20 finite numbers with an untouched alpha row', () => {
    for (const preset of ENHANCEMENT_ORDER) {
      const m = enhancementMatrix(preset);
      expect(m).toHaveLength(20);
      expect(m.every(Number.isFinite)).toBe(true);
      expect(m.slice(15, 20)).toEqual([0, 0, 0, 1, 0]);
    }
  });

  it('low-light lifts the offsets (brightness) and scales (contrast)', () => {
    const m = enhancementMatrix('low-light');
    // Contrast-then-brightness offset: (1 - 1.15) * 0.5 + 1.15 * 0.12
    // = 0.063; saturation preserves the offset (its rows sum to 1).
    expect(m[4]).toBeCloseTo(0.063, 3);
    expect(m[0]).toBeGreaterThan(1);
  });

  it('saturation 0 would grey the image (matrix rows equal luma)', () => {
    // Indirect check: crisp (saturation 1.25) has a stronger red-row
    // green coefficient than auto (1.12).
    const auto = enhancementMatrix('auto');
    const crisp = enhancementMatrix('crisp');
    expect(crisp[1]).toBeLessThan(auto[1]);
  });
});

describe('nextPreset', () => {
  it('cycles off -> auto -> low-light -> crisp -> off', () => {
    expect(nextPreset('off')).toBe('auto');
    expect(nextPreset('auto')).toBe('low-light');
    expect(nextPreset('low-light')).toBe('crisp');
    expect(nextPreset('crisp')).toBe('off');
  });
});
