// WebGL2 compositor: draws a video frame cropped to the framing rect and
// downscaled to fit inside 1280x720 (1080p capture -> 720p output = free
// supersampling). Sampling is cubic B-spline bicubic, so a tight crop stays
// smooth instead of going blocky the way nearest does — and the 4-tap
// pairing trick it uses needs non-negative weights, which is why this is
// a B-spline (slightly soft, no ringing) rather than Catmull-Rom; the
// sharpen pass puts the crispness back. Enhancement runs in
// the same pass: denoise, sharpen, white balance, exposure gain + gamma —
// the values come from the core enhance controllers (Stage B, commit 10).
// Fail-open: no WebGL2, no shader compile or a draw error returns false
// and the caller falls back to the 2D canvas passthrough.
import type { Rect } from '@panoq/core';

export interface CompositorOptions {
  outputWidth: number;
  outputHeight: number;
}

export const DEFAULT_COMPOSITOR: CompositorOptions = {
  outputWidth: 1280,
  outputHeight: 720,
};

/** Per-frame enhancement values, from the core enhance controllers. */
export interface EnhancementParams {
  /** Exposure gain multiplier (1 = no change). */
  gain: number;
  /** Gamma correction (1 = no change). */
  gamma: number;
  /** Per-channel white-balance gains. */
  whiteBalance: [number, number, number];
  /** Spatial denoise mix, 0..1. */
  denoise: number;
  /** Sharpen strength, 0..1. */
  sharpen: number;
}

export const DEFAULT_ENHANCEMENT: EnhancementParams = {
  gain: 1,
  gamma: 1,
  whiteBalance: [1, 1, 1],
  denoise: 0,
  sharpen: 0,
};

/**
 * Output size for a frame: fit inside the max box (default 1280x720),
 * keep the aspect ratio, round to even dimensions (safer for
 * captureStream/encoders). Never upscales.
 */
export function computeOutputSize(
  frameWidth: number,
  frameHeight: number,
  maxWidth = 1280,
  maxHeight = 720,
): { width: number; height: number } {
  const scale = Math.min(maxWidth / frameWidth, maxHeight / frameHeight, 1);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(frameWidth * scale), height: even(frameHeight * scale) };
}

/**
 * Cubic B-spline weights for a fractional offset t — the same math
 * the fragment shader uses. Four weights, always summing to 1.
 * (B-spline, not Catmull-Rom: at t=0 the weights are [1/6, 4/6, 1/6, 0],
 * a gentle smooth, never a hard identity.)
 */
export function bicubicWeights(t: number): [number, number, number, number] {
  const n = [1 - t, 2 - t, 3 - t, 4 - t];
  const s = n.map((v) => v * v * v);
  const x = s[0]!;
  const y = s[1]! - 4 * x;
  const z = s[2]! - 4 * s[1]! + 6 * x;
  const w = 6 - x - y - z;
  return [x / 6, y / 6, z / 6, w / 6];
}

/**
 * UV rect for a crop. texImage2D uploads the source's first row (its TOP
 * row) to texture v=0, so v=0 is the source top and v=1 the source bottom.
 * The quad maps (-1,-1) to (u0, v0) and (-1,1) to (u0, v1), so the viewport
 * bottom must sample the crop's BOTTOM edge and the viewport top its TOP
 * edge: v0 = (crop.y + crop.height) / frameHeight, v1 = crop.y / frameHeight.
 * Returns [u0, v0, u1, v1]. (The old formula used 1 - y, which assumed v=0
 * was the bottom — it is not — and drew every frame upside down.)
 */
export function computeUVRect(crop: Rect, frameWidth: number, frameHeight: number): [number, number, number, number] {
  const u0 = crop.x / frameWidth;
  const u1 = (crop.x + crop.width) / frameWidth;
  const v0 = (crop.y + crop.height) / frameHeight;
  const v1 = crop.y / frameHeight;
  return [u0, v0, u1, v1];
}

const VERTEX_SHADER = `#version 300 es
in vec2 aPosition;
in vec2 aTexCoord;
out vec2 vTexCoord;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
  vTexCoord = aTexCoord;
}`;

export const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
uniform sampler2D uTexture;
uniform vec2 uTexel;
uniform float uGain;
uniform float uGamma;
uniform vec3 uWhiteBalance;
uniform float uDenoise;
uniform float uSharpen;
uniform float uWipe;
uniform float uOutputWidth;
in vec2 vTexCoord;
out vec4 outColor;

vec4 cubic(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x;
  float y = s.y - 4.0 * s.x;
  float z = s.z - 4.0 * s.y + 6.0 * s.x;
  float w = 6.0 - x - y - z;
  return vec4(x, y, z, w) * (1.0 / 6.0);
}

vec4 textureBicubic(sampler2D tex, vec2 texCoord) {
  vec2 texSize = vec2(textureSize(tex, 0));
  vec2 invTexSize = 1.0 / texSize;
  texCoord = texCoord * texSize - 0.5;
  vec2 fxy = fract(texCoord);
  texCoord -= fxy;
  vec4 xcubic = cubic(fxy.x);
  vec4 ycubic = cubic(fxy.y);
  vec4 c = texCoord.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xcubic.xz + xcubic.yw, ycubic.xz + ycubic.yw);
  vec4 offset = c + vec4(xcubic.yw, ycubic.yw) / s;
  offset *= invTexSize.xxyy;
  vec4 sample0 = texture(tex, offset.xz);
  vec4 sample1 = texture(tex, offset.yz);
  vec4 sample2 = texture(tex, offset.xw);
  vec4 sample3 = texture(tex, offset.yw);
  float sx = s.x / (s.x + s.y);
  float sy = s.z / (s.z + s.w);
  return mix(mix(sample3, sample2, sx), mix(sample1, sample0, sx), sy);
}

void main() {
  vec4 c = textureBicubic(uTexture, vTexCoord);
  if (uDenoise > 0.001) {
    vec4 avg = vec4(0.0);
    avg += texture(uTexture, vTexCoord + vec2(-uTexel.x, -uTexel.y));
    avg += texture(uTexture, vTexCoord + vec2( 0.0,      -uTexel.y));
    avg += texture(uTexture, vTexCoord + vec2( uTexel.x, -uTexel.y));
    avg += texture(uTexture, vTexCoord + vec2(-uTexel.x,  0.0));
    avg += c;
    avg += texture(uTexture, vTexCoord + vec2( uTexel.x,  0.0));
    avg += texture(uTexture, vTexCoord + vec2(-uTexel.x,  uTexel.y));
    avg += texture(uTexture, vTexCoord + vec2( 0.0,       uTexel.y));
    avg += texture(uTexture, vTexCoord + vec2( uTexel.x,  uTexel.y));
    c = mix(c, avg / 9.0, uDenoise);
  }
  if (uSharpen > 0.001) {
    // 3x3 Laplacian sharpen: the centre weight must be neighbours + 1
    // (9 for the 8 neighbours) so a flat region stays unchanged
    // (9c - 8c = c). The old weight 5 sent flat areas to -3c, which
    // clamped to black — the posterised, cartoon look on a live call.
    vec4 sum = c * 9.0;
    sum += texture(uTexture, vTexCoord + vec2(-uTexel.x, -uTexel.y)) * -1.0;
    sum += texture(uTexture, vTexCoord + vec2( 0.0,      -uTexel.y)) * -1.0;
    sum += texture(uTexture, vTexCoord + vec2( uTexel.x, -uTexel.y)) * -1.0;
    sum += texture(uTexture, vTexCoord + vec2(-uTexel.x,  0.0))     * -1.0;
    sum += texture(uTexture, vTexCoord + vec2( uTexel.x,  0.0))     * -1.0;
    sum += texture(uTexture, vTexCoord + vec2(-uTexel.x,  uTexel.y)) * -1.0;
    sum += texture(uTexture, vTexCoord + vec2( 0.0,       uTexel.y)) * -1.0;
    sum += texture(uTexture, vTexCoord + vec2( uTexel.x,  uTexel.y)) * -1.0;
    c = mix(c, sum, uSharpen);
  }
  c.rgb *= uWhiteBalance;
  c.rgb *= uGain;
  c.rgb = pow(max(c.rgb, vec3(0.0)), vec3(uGamma));
  // A/B wipe: right of the wipe line (0..1 across the output) shows the
  // raw bilinear crop, so the user can compare processed vs unprocessed.
  // uWipe < 0 disables the wipe.
  if (uWipe >= 0.0 && gl_FragCoord.x / uOutputWidth > uWipe) {
    outColor = texture(uTexture, vTexCoord);
    return;
  }
  outColor = c;
}`;

export function isWebGL2Supported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return !!canvas.getContext('webgl2');
  } catch {
    return false;
  }
}

/**
 * Full-viewport quad for drawOverlay: (x, y, u, v) per corner.
 * Same V convention as computeUVRect — the source's top row is at v=0, so
 * the viewport BOTTOM (y=-1) samples v=1 and the viewport TOP (y=1) v=0.
 * The naive 0,0 -> 1,1 mapping draws every overlay upside down.
 */
export const OVERLAY_QUAD = new Float32Array([-1, -1, 0, 1, 1, -1, 1, 1, -1, 1, 0, 0, 1, 1, 1, 0]);

export class WebGLCompositor {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private texture: WebGLTexture;
  private buffer: WebGLBuffer | null = null;
  private texelLoc: WebGLUniformLocation | null;
  private gainLoc: WebGLUniformLocation | null;
  private gammaLoc: WebGLUniformLocation | null;
  private wbLoc: WebGLUniformLocation | null;
  private denoiseLoc: WebGLUniformLocation | null;
  private sharpenLoc: WebGLUniformLocation | null;
  private wipeLoc: WebGLUniformLocation | null;
  private outputWidthLoc: WebGLUniformLocation | null;

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: CompositorOptions,
  ) {
    const gl = canvas.getContext('webgl2');
    if (!gl) throw new Error('WebGL2 not available');
    this.gl = gl;
    canvas.width = opts.outputWidth;
    canvas.height = opts.outputHeight;

    const compile = (type: number, source: string): WebGLShader => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('shader creation failed');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`shader compile failed: ${gl.getShaderInfoLog(shader)}`);
      }
      return shader;
    };
    const program = gl.createProgram();
    if (!program) throw new Error('program creation failed');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`program link failed: ${gl.getProgramInfoLog(program)}`);
    }
    this.program = program;
    gl.useProgram(program);
    // Overlays (reactions) have transparent pixels; blend them.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const quad = new Float32Array([-1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, 1, 1, 1, 1]);
    const buffer = gl.createBuffer();
    this.buffer = buffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(program, 'aPosition');
    const texLoc = gl.getAttribLocation(program, 'aTexCoord');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(texLoc);
    gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 16, 8);

    const texture = gl.createTexture();
    if (!texture) throw new Error('texture creation failed');
    this.texture = texture;
    this.texelLoc = gl.getUniformLocation(program, 'uTexel');
    this.gainLoc = gl.getUniformLocation(program, 'uGain');
    this.gammaLoc = gl.getUniformLocation(program, 'uGamma');
    this.wbLoc = gl.getUniformLocation(program, 'uWhiteBalance');
    this.denoiseLoc = gl.getUniformLocation(program, 'uDenoise');
    this.sharpenLoc = gl.getUniformLocation(program, 'uSharpen');
    this.wipeLoc = gl.getUniformLocation(program, 'uWipe');
    this.outputWidthLoc = gl.getUniformLocation(program, 'uOutputWidth');
  }

  /** Release the program, texture and buffer and lose the context.
   *  Call this when the pipeline stops — otherwise every restart
   *  leaks a live WebGL context, and browsers cap those per page
   *  (past the cap, new compositors silently fall back to 2D). */
  dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.texture);
    gl.deleteProgram(this.program);
    if (this.buffer) gl.deleteBuffer(this.buffer);
    this.buffer = null;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** Clear the output to black (camera-off placeholder until the card renderer lands). */
  clear(): void {
    const gl = this.gl;
    gl.viewport(0, 0, this.opts.outputWidth, this.opts.outputHeight);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * Draw a small overlay canvas (reaction emoji) at the given rect.
   * Coordinates are top-left, like the 2D canvas. The viewport is
   * restored by the next full draw.
   */
  drawOverlay(source: HTMLCanvasElement, x: number, y: number, w: number, h: number): boolean {
    try {
      const gl = this.gl;
      const glY = this.opts.outputHeight - y - h;
      gl.viewport(x, glY, w, h);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform2f(this.texelLoc, 1 / source.width, 1 / source.height);
      gl.uniform1f(this.gainLoc, 1);
      gl.uniform1f(this.gammaLoc, 1);
      gl.uniform3f(this.wbLoc, 1, 1, 1);
      gl.uniform1f(this.denoiseLoc, 0);
      gl.uniform1f(this.sharpenLoc, 0);
      gl.uniform1f(this.wipeLoc, -1);
      gl.uniform1f(this.outputWidthLoc, w);
      gl.bufferData(gl.ARRAY_BUFFER, OVERLAY_QUAD, gl.STATIC_DRAW);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return gl.getError() === gl.NO_ERROR;
    } catch {
      return false;
    }
  }

  /** Resize the output canvas (e.g. portrait frames). Re-applies the program. */
  setOutputSize(width: number, height: number): void {
    this.opts = { outputWidth: width, outputHeight: height };
    this.canvas.width = width;
    this.canvas.height = height;
    this.gl.useProgram(this.program);
  }

  /** Draw one frame cropped to `crop`, enhanced per `enhancement`.
   *  `wipe` is the A/B split position across the output (0..1); -1 disables it.
   *  Returns false on any GL error. */
  draw(
    source: HTMLVideoElement | ImageBitmap | HTMLCanvasElement,
    crop: Rect,
    frameWidth: number,
    frameHeight: number,
    enhancement: EnhancementParams = DEFAULT_ENHANCEMENT,
    wipe = -1,
  ): boolean {
    try {
      const gl = this.gl;
      const [u0, v0, u1, v1] = computeUVRect(crop, frameWidth, frameHeight);
      gl.viewport(0, 0, this.opts.outputWidth, this.opts.outputHeight);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform2f(this.texelLoc, 1 / frameWidth, 1 / frameHeight);
      gl.uniform1f(this.gainLoc, enhancement.gain);
      gl.uniform1f(this.gammaLoc, enhancement.gamma);
      gl.uniform3f(this.wbLoc, enhancement.whiteBalance[0], enhancement.whiteBalance[1], enhancement.whiteBalance[2]);
      gl.uniform1f(this.denoiseLoc, enhancement.denoise);
      gl.uniform1f(this.sharpenLoc, enhancement.sharpen);
      gl.uniform1f(this.wipeLoc, wipe);
      gl.uniform1f(this.outputWidthLoc, this.opts.outputWidth);
      // Rebuild the quad with the crop's UV rect.
      const quad = new Float32Array([-1, -1, u0, v0, 1, -1, u1, v0, -1, 1, u0, v1, 1, 1, u1, v1]);
      gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return gl.getError() === gl.NO_ERROR;
    } catch {
      return false;
    }
  }

  get outputSize(): { width: number; height: number } {
    return { width: this.opts.outputWidth, height: this.opts.outputHeight };
  }
}
