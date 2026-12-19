import { describe, expect, it } from 'vitest';
import { PresenceHold } from './presence-hold';

describe('PresenceHold', () => {
  it('activates after sustained presence and deactivates after sustained absence', () => {
    const hold = new PresenceHold({ activateAfterMs: 300, deactivateAfterMs: 300 });
    expect(hold.update(true, 0)).toBe(false);
    expect(hold.update(true, 200)).toBe(false);
    expect(hold.update(true, 300)).toBe(true);
    expect(hold.update(false, 400)).toBe(true);
    expect(hold.update(false, 600)).toBe(true);
    expect(hold.update(false, 700)).toBe(false);
  });

  it('does not activate on a brief presence', () => {
    const hold = new PresenceHold({ activateAfterMs: 300, deactivateAfterMs: 300 });
    hold.update(true, 0);
    hold.update(true, 200);
    expect(hold.update(false, 250)).toBe(false);
    expect(hold.update(true, 300)).toBe(false);
  });

  it('does not deactivate on a brief absence while active', () => {
    const hold = new PresenceHold({ activateAfterMs: 100, deactivateAfterMs: 300 });
    hold.update(true, 0);
    expect(hold.update(true, 100)).toBe(true);
    hold.update(false, 150);
    expect(hold.update(true, 200)).toBe(true);
  });
});
