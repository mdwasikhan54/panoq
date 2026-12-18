// WebGL2 compositor: draws a video frame cropped to the framing rect and
// downscaled to the output size (1080p capture -> 720p output = free
// supersampling). An optional 3x3 sharpen pass is the seed of the
// enhancement pipeline (Stage C adds denoise + exposure). Fail-open:
// no WebGL2, no shader compile or a draw error returns false and the
// caller falls back to the 2D canvas passthrough.
import type { Rect } from '@panoq/core';

export interface CompositorOptions {
  outputWidth: number;
  outputHeight: number;
  sharpen: boolean;
}

export const DEFAULT_COMPOSITOR: CompositorOptions = {
  outputWidth: 1280,
  outputHeight: 720,
  sharpen: false,
};

/**
 * UV rect for a crop. GL texture V is flipped vs video Y (video origin is
 * top-left, GL origin is bottom-left), so v0 maps the crop's bottom edge.
 * Returns [u0, v0, u1, v1].
 */
export function computeUVRect(crop: Rect, frameWidth: number, frameHeight: number): [number, number, number, number] {
  const u0 = crop.x / frameWidth;
  const u1 = (crop.x + crop.width) / frameWidth;
  const v0 = 1 - (crop.y + crop.height) / frameHeight;
  const v1 = 1 - crop.y / frameHeight;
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

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
uniform sampler2D uTexture;
uniform vec2 uTexel;
uniform float uSharpen;
in vec2 vTexCoord;
out vec4 outColor;
void main() {
  vec4 c = texture(uTexture, vTexCoord);
  if (uSharpen < 0.5) { outColor = c; return; }
  vec4 sum = vec4(0.0);
  sum += texture(uTexture, vTexCoord + vec2(-uTexel.x, -uTexel.y)) * -1.0;
  sum += texture(uTexture, vTexCoord + vec2( 0.0,      -uTexel.y)) * -1.0;
  sum += texture(uTexture, vTexCoord + vec2( uTexel.x, -uTexel.y)) * -1.0;
  sum += texture(uTexture, vTexCoord + vec2(-uTexel.x,  0.0))     * -1.0;
  sum += c * 5.0;
  sum += texture(uTexture, vTexCoord + vec2( uTexel.x,  0.0))     * -1.0;
  sum += texture(uTexture, vTexCoord + vec2(-uTexel.x,  uTexel.y)) * -1.0;
  sum += texture(uTexture, vTexCoord + vec2( 0.0,       uTexel.y)) * -1.0;
  sum += texture(uTexture, vTexCoord + vec2( uTexel.x,  uTexel.y)) * -1.0;
  outColor = sum;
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

export class WebGLCompositor {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private texture: WebGLTexture;
  private texelLoc: WebGLUniformLocation | null;
  private sharpenLoc: WebGLUniformLocation | null;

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

    const quad = new Float32Array([-1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, 1, 1, 1, 1]);
    const buffer = gl.createBuffer();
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
    this.sharpenLoc = gl.getUniformLocation(program, 'uSharpen');
  }

  /** Draw one frame cropped to `crop`. Returns false on any GL error. */
  draw(source: HTMLVideoElement | ImageBitmap, crop: Rect, frameWidth: number, frameHeight: number): boolean {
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
      gl.uniform1f(this.sharpenLoc, this.opts.sharpen ? 1 : 0);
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
