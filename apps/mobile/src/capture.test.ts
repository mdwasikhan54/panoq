import { describe, expect, it } from 'vitest';
import { clipFilename, photoFilename, snapshotRects, uint8ToBase64 } from './capture';

const DATE = new Date(2026, 11, 19, 13, 5, 30);

describe('photoFilename / clipFilename', () => {
  it('matches the extension naming: panoq-YYYY-MM-DD-HHmmss', () => {
    expect(photoFilename(DATE)).toBe('panoq-2026-12-19-130530.png');
    expect(clipFilename(DATE)).toBe('panoq-2026-12-19-130530.mp4');
  });
});

describe('uint8ToBase64', () => {
  it('encodes known bytes', () => {
    expect(uint8ToBase64(new Uint8Array([72, 101, 108, 108, 111]))).toBe('SGVsbG8=');
    expect(uint8ToBase64(new Uint8Array([]))).toBe('');
    expect(uint8ToBase64(new Uint8Array([0xff, 0xff]))).toBe('//8=');
  });

  it('handles a megabyte without blowing the stack', () => {
    const bytes = new Uint8Array(1_000_000).fill(0x61);
    const b64 = uint8ToBase64(bytes);
    expect(b64.length).toBe(Math.ceil(1_000_000 / 3) * 4);
    expect(b64.slice(0, 4)).toBe('YWFh');
  });
});

describe('snapshotRects', () => {
  it('uses the whole frame when there is no target', () => {
    expect(snapshotRects(null, 720, 1280)).toEqual({
      src: { x: 0, y: 0, width: 720, height: 1280 },
      dst: { x: 0, y: 0, width: 720, height: 1280 },
    });
  });

  it('uses the target rect as the source', () => {
    const r = snapshotRects({ x: 0.25, y: 0, width: 0.5, height: 1 }, 720, 1280);
    expect(r.src).toEqual({ x: 180, y: 0, width: 360, height: 1280 });
    expect(r.dst).toEqual({ x: 0, y: 0, width: 720, height: 1280 });
  });
});
