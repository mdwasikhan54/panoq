import { describe, expect, it } from 'vitest';
import {
  bicubicWeights,
  computeOutputSize,
  computeUVRect,
  DEFAULT_COMPOSITOR,
  DEFAULT_ENHANCEMENT,
  FRAGMENT_SHADER,
  isWebGL2Supported,
  OVERLAY_QUAD,
} from './webgl-compositor';

describe('computeUVRect', () => {
  it('maps the full frame to the whole texture', () => {
    // v=0 is the source TOP row, so the full frame is v 1..0 (bottom..top).
    expect(computeUVRect({ x: 0, y: 0, width: 1920, height: 1080 }, 1920, 1080)).toEqual([0, 1, 1, 0]);
  });

  it('flips V for a crop rect', () => {
    // Crop: x 480..1440, y 270..810 in a 1920x1080 frame.
    // u: 0.25..0.75. v: bottom edge y=810 -> 810/1080=0.75; top edge y=270 -> 270/1080=0.25.
    expect(computeUVRect({ x: 480, y: 270, width: 960, height: 540 }, 1920, 1080)).toEqual([0.25, 0.75, 0.75, 0.25]);
  });
});

describe('OVERLAY_QUAD', () => {
  it('samples v=1 at the viewport bottom and v=0 at the top', () => {
    // (x, y, u, v) per corner. The source top row is v=0, so it must land
    // on the viewport top (y=1), never the bottom — otherwise every overlay
    // (cards, reactions, snap particles) renders upside down.
    expect(Array.from(OVERLAY_QUAD)).toEqual([
      -1, -1, 0, 1,
      1, -1, 1, 1,
      -1, 1, 0, 0,
      1, 1, 1, 0,
    ]);
  });
});

describe('computeOutputSize', () => {
  it('fits 1080p into 1280x720', () => {
    expect(computeOutputSize(1920, 1080)).toEqual({ width: 1280, height: 720 });
  });

  it('fits a portrait phone frame', () => {
    expect(computeOutputSize(1080, 1920)).toEqual({ width: 406, height: 720 });
  });

  it('keeps a square frame square', () => {
    expect(computeOutputSize(720, 720)).toEqual({ width: 720, height: 720 });
  });

  it('fits 4:3 and never upscales', () => {
    expect(computeOutputSize(1440, 1080)).toEqual({ width: 960, height: 720 });
    expect(computeOutputSize(640, 480)).toEqual({ width: 640, height: 480 });
  });

  it('fits inside a smaller box for the degradation ladder', () => {
    expect(computeOutputSize(1920, 1080, 854, 480)).toEqual({ width: 854, height: 480 });
    // Portrait: the long edge, not the width, is capped.
    expect(computeOutputSize(1080, 1920, 854, 480)).toEqual({ width: 270, height: 480 });
  });

  it('returns even dimensions', () => {
    const size = computeOutputSize(1000, 999);
    expect(size.width % 2).toBe(0);
    expect(size.height % 2).toBe(0);
  });
});

describe('bicubicWeights', () => {
  it('sums to 1 for any offset', () => {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const sum = bicubicWeights(t).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('is a gentle smooth at t=0 and symmetric at t=0.5', () => {
    // B-spline: t=0 -> [1/6, 4/6, 1/6, 0]; t=0.5 -> [1/48, 23/48, 23/48, 1/48].
    const zero = bicubicWeights(0);
    expect(zero[0]).toBeCloseTo(1 / 6, 10);
    expect(zero[1]).toBeCloseTo(4 / 6, 10);
    expect(zero[2]).toBeCloseTo(1 / 6, 10);
    expect(zero[3]).toBeCloseTo(0, 10);
    const half = bicubicWeights(0.5);
    expect(half[0]).toBeCloseTo(1 / 48, 10);
    expect(half[1]).toBeCloseTo(23 / 48, 10);
    expect(half[2]).toBeCloseTo(23 / 48, 10);
    expect(half[3]).toBeCloseTo(1 / 48, 10);
  });
});

describe('FRAGMENT_SHADER', () => {
  it('sharpen kernel keeps a flat region unchanged', () => {
    // The sharpen block subtracts the 8 neighbours (each * -1.0) from
    // the centre times its weight. For a flat region (all samples = c)
    // the result must be c, so the centre weight must be neighbours + 1.
    // A weight of 5 used to send flat areas to -3c, which clamped to
    // black — the posterised look Wasi caught live on Meet (v1.0.1).
    const sharpen = FRAGMENT_SHADER.split('if (uSharpen > 0.001)')[1]!.split('c = mix(c, sum, uSharpen)')[0]!;
    const centre = Number(sharpen.match(/vec4 sum = c \* ([0-9.]+)/)![1]);
    const neighbours = (sharpen.match(/\* -1\.0/g) ?? []).length;
    expect(neighbours).toBe(8);
    expect(centre).toBe(neighbours + 1);
  });

  it('samples bicubic and exposes every enhancement uniform', () => {
    expect(FRAGMENT_SHADER).toContain('textureBicubic');
    expect(FRAGMENT_SHADER).toContain('uniform float uGain');
    expect(FRAGMENT_SHADER).toContain('uniform float uGamma');
    expect(FRAGMENT_SHADER).toContain('uniform vec3 uWhiteBalance');
    expect(FRAGMENT_SHADER).toContain('uniform float uDenoise');
    expect(FRAGMENT_SHADER).toContain('uniform float uSharpen');
    expect(FRAGMENT_SHADER).toContain('uniform float uWipe');
    expect(FRAGMENT_SHADER).toContain('gl_FragCoord');
  });
});

describe('isWebGL2Supported', () => {
  it('returns false without a DOM', () => {
    expect(isWebGL2Supported()).toBe(false);
  });
});

describe('defaults', () => {
  it('outputs 720p', () => {
    expect(DEFAULT_COMPOSITOR).toEqual({ outputWidth: 1280, outputHeight: 720 });
  });

  it('enhancement defaults are neutral', () => {
    expect(DEFAULT_ENHANCEMENT).toEqual({ gain: 1, gamma: 1, whiteBalance: [1, 1, 1], denoise: 0, sharpen: 0 });
  });
});
