import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@panoq/core';
import {
  FIREFOX_ADDON_ID,
  badgeBackgroundColor,
  badgeText,
  installDefaults,
  needsDefaults,
} from './background-logic';

describe('FIREFOX_ADDON_ID', () => {
  it('is a stable email-style add-on id for unlisted signing', () => {
    expect(FIREFOX_ADDON_ID).toBe('panoq@mdwasikhan54.github.io');
  });
});

describe('badgeText', () => {
  it('is empty while framing is on', () => {
    expect(badgeText(DEFAULT_SETTINGS)).toBe('');
  });

  it("shows '!' when host access is missing, even while framing is on", () => {
    expect(badgeText(DEFAULT_SETTINGS, false)).toBe('!');
  });

  it('shows OFF while framing is paused', () => {
    expect(
      badgeText({ ...DEFAULT_SETTINGS, framing: { ...DEFAULT_SETTINGS.framing, enabled: false } }),
    ).toBe('OFF');
  });
});

describe('badgeBackgroundColor', () => {
  it("is Signal Orange when host access is missing", () => {
    expect(badgeBackgroundColor(DEFAULT_SETTINGS, false)).toBe('#FF5A1F');
  });

  it('is Signal Orange while on, grey while paused', () => {
    expect(badgeBackgroundColor(DEFAULT_SETTINGS)).toBe('#FF5A1F');
    expect(
      badgeBackgroundColor({
        ...DEFAULT_SETTINGS,
        framing: { ...DEFAULT_SETTINGS.framing, enabled: false },
      }),
    ).toBe('#3A3A3E');
  });
});

describe('needsDefaults', () => {
  it('is true only when nothing is stored', () => {
    expect(needsDefaults(undefined)).toBe(true);
    expect(needsDefaults(null)).toBe(true);
    expect(needsDefaults(DEFAULT_SETTINGS)).toBe(false);
    expect(needsDefaults({})).toBe(false);
  });
});

describe('installDefaults', () => {
  it('writes the defaults', () => {
    expect(installDefaults()).toEqual(DEFAULT_SETTINGS);
  });
});
