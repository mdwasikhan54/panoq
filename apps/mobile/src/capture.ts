// Capture helpers (pure, tested): filenames matching the extension's
// photo booth, the offscreen snapshot rects, and bytes -> base64.
import type { NormalizedRect } from './crop-transform';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function stamp(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/** panoq-YYYY-MM-DD-HHmmss.png — same naming as the extension. */
export function photoFilename(date: Date): string {
  return `panoq-${stamp(date)}.png`;
}

/** panoq-YYYY-MM-DD-HHmmss.mp4 */
export function clipFilename(date: Date): string {
  return `panoq-${stamp(date)}.mp4`;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Uint8Array -> base64, in 24 KB chunks (a spread into fromCharCode
 * on a megabyte photo would blow the stack).
 */
export function uint8ToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    out += B64[b0 >> 2]!;
    out += B64[((b0 & 0x03) << 4) | (b1 >> 4)]!;
    out += i + 1 < bytes.length ? B64[((b1 & 0x0f) << 2) | (b2 >> 6)]! : '=';
    out += i + 2 < bytes.length ? B64[b2 & 0x3f]! : '=';
  }
  return out;
}

export interface SnapshotRects {
  /** The target rect in frame pixels (or the full frame when null). */
  src: { x: number; y: number; width: number; height: number };
  /** The full output frame. */
  dst: { x: number; y: number; width: number; height: number };
}

/**
 * The offscreen snapshot draws the target rect onto the full output.
 * When there is no target yet the whole frame is the snapshot.
 */
export function snapshotRects(
  target: NormalizedRect | null,
  frameWidth: number,
  frameHeight: number,
): SnapshotRects {
  return {
    src: target
      ? {
          x: target.x * frameWidth,
          y: target.y * frameHeight,
          width: target.width * frameWidth,
          height: target.height * frameHeight,
        }
      : { x: 0, y: 0, width: frameWidth, height: frameHeight },
    dst: { x: 0, y: 0, width: frameWidth, height: frameHeight },
  };
}
