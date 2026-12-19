import { describe, expect, it } from 'vitest';
import { ANALYZE_INTERVAL_MS, DETECT_INTERVAL_MS } from './framing-pipeline';

describe('pipeline intervals', () => {
  it('detects at most 10 times a second', () => {
    expect(DETECT_INTERVAL_MS).toBe(100);
  });

  it('re-measures the frame twice a second', () => {
    expect(ANALYZE_INTERVAL_MS).toBe(500);
  });
});
