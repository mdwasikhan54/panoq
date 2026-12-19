import { describe, expect, it } from 'vitest';
import { REACTION_DURATION_MS, ReactionOverlay } from './reactions';

describe('REACTION_DURATION_MS', () => {
  it('lasts 2.5 s', () => {
    expect(REACTION_DURATION_MS).toBe(2500);
  });
});

describe('ReactionOverlay', () => {
  it('is empty before any reaction', () => {
    expect(new ReactionOverlay().current(1000)).toBeNull();
  });

  it('scales in over the first 200 ms', () => {
    const r = new ReactionOverlay();
    r.show('👍', 1000);
    expect(r.current(1000)?.scale).toBeCloseTo(0.6, 2);
    expect(r.current(1100)?.scale).toBeCloseTo(0.8, 2);
    expect(r.current(1200)?.scale).toBe(1);
    expect(r.current(1200)?.opacity).toBe(1);
  });

  it('fades out over the last 500 ms and ends at 2.5 s', () => {
    const r = new ReactionOverlay();
    r.show('👍', 1000);
    expect(r.current(3000)?.opacity).toBeCloseTo(1, 2);
    expect(r.current(3250)?.opacity).toBeCloseTo(0.5, 2);
    expect(r.current(3499)?.opacity).toBeCloseTo(0, 2);
    expect(r.current(3500)).toBeNull();
  });

  it('is static at full size and opacity in reduced motion', () => {
    const r = new ReactionOverlay();
    r.show('👍', 1000);
    expect(r.current(1000, true)).toEqual({ emoji: '👍', scale: 1, opacity: 1 });
    expect(r.current(3250, true)).toEqual({ emoji: '👍', scale: 1, opacity: 1 });
    expect(r.current(3500, true)).toBeNull();
  });

  it('replaces the reaction when a new one fires', () => {
    const r = new ReactionOverlay();
    r.show('👍', 1000);
    r.show('👋', 1500);
    expect(r.current(1600)?.emoji).toBe('👋');
    expect(r.current(1600)?.scale).toBeCloseTo(0.8, 2);
  });
});
