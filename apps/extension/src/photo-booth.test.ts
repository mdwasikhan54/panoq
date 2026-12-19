import { describe, expect, it } from 'vitest';
import { PHOTO_EVENT, photoFilename } from './photo-booth';

describe('PHOTO_EVENT', () => {
  it('is the panoq:photo custom event', () => {
    expect(PHOTO_EVENT).toBe('panoq:photo');
  });
});

describe('photoFilename', () => {
  it('formats the local date and time with a panoq prefix', () => {
    const d = new Date(2026, 11, 19, 12, 5, 30);
    expect(photoFilename(d)).toBe('panoq-2026-12-19-120530.png');
  });

  it('zero-pads single-digit months, days and times', () => {
    const d = new Date(2026, 0, 5, 9, 3, 7);
    expect(photoFilename(d)).toBe('panoq-2026-01-05-090307.png');
  });
});
