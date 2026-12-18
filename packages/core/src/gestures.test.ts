import { describe, expect, it } from 'vitest';
import {
  createGestureMachines,
  GestureMachine,
  updateGestures,
  type GestureConfig,
} from './gestures';

function config(over: Partial<GestureConfig> = {}): GestureConfig {
  return { kind: 'wave', holdMs: 300, cooldownMs: 1000, enterScore: 0.7, exitScore: 0.5, ...over };
}

describe('GestureMachine', () => {
  it('fires once after the hold, not before', () => {
    const m = new GestureMachine(config());
    expect(m.update(true, 0.9, 0)).toBeNull();
    expect(m.update(true, 0.9, 200)).toBeNull();
    expect(m.update(true, 0.9, 300)).toBe('triggered');
    expect(m.update(true, 0.9, 400)).toBeNull(); // cooldown
  });

  it('fires instantly when holdMs is 0', () => {
    const m = new GestureMachine(config({ kind: 'clap', holdMs: 0 }));
    expect(m.update(true, 0.9, 0)).toBe('triggered');
    expect(m.update(true, 0.9, 100)).toBeNull();
  });

  it('a short presence never fires', () => {
    const m = new GestureMachine(config());
    expect(m.update(true, 0.9, 0)).toBeNull();
    expect(m.update(false, 0, 200)).toBeNull();
    expect(m.update(true, 0.9, 250)).toBeNull();
    expect(m.update(true, 0.9, 400)).toBeNull(); // re-armed at 250, only 150ms held
  });

  it('hysteresis: a dip between exit and enter does not abort', () => {
    const m = new GestureMachine(config());
    m.update(true, 0.9, 0);
    expect(m.update(true, 0.6, 200)).toBeNull(); // below enter (0.7), above exit (0.5): still arming
    expect(m.update(true, 0.9, 300)).toBe('triggered');
  });

  it('dropping below exitScore aborts arming', () => {
    const m = new GestureMachine(config());
    m.update(true, 0.9, 0);
    expect(m.update(true, 0.4, 200)).toBeNull();
    expect(m.update(true, 0.9, 300)).toBeNull(); // re-armed at 300
    expect(m.update(true, 0.9, 600)).toBe('triggered');
  });

  it('can fire again after the cooldown', () => {
    const m = new GestureMachine(config());
    expect(m.update(true, 0.9, 0)).toBeNull();
    expect(m.update(true, 0.9, 300)).toBe('triggered');
    expect(m.update(true, 0.9, 1300)).toBeNull(); // cooldown ends at 1300, re-arms
    expect(m.update(true, 0.9, 1600)).toBe('triggered');
  });

  it('reset returns to idle', () => {
    const m = new GestureMachine(config());
    m.update(true, 0.9, 0);
    m.reset();
    expect(m.currentState).toBe('idle');
    expect(m.update(true, 0.9, 100)).toBeNull();
  });
});

describe('createGestureMachines + updateGestures', () => {
  it('fires only the kinds whose signal holds', () => {
    const machines = createGestureMachines({
      wave: { holdMs: 100 },
      'thumbs-up': { holdMs: 400 },
    });
    expect(updateGestures(machines, { wave: { present: true, score: 0.9 }, 'thumbs-up': { present: true, score: 0.9 } }, 0)).toEqual([]);
    expect(updateGestures(machines, { wave: { present: true, score: 0.9 }, 'thumbs-up': { present: true, score: 0.9 } }, 100)).toEqual(['wave']);
    expect(updateGestures(machines, { wave: { present: true, score: 0.9 }, 'thumbs-up': { present: true, score: 0.9 } }, 400)).toEqual(['thumbs-up']);
  });
});
