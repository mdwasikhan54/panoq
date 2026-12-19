// Background logic (pure, tested): the background script is an event
// page in Firefox and a service worker in Chrome — either way it can
// be unloaded at any moment, so it keeps NO in-memory state. The
// action badge is derived from storage on every event, and install
// only writes defaults when nothing is stored yet.
import { DEFAULT_SETTINGS, type PanoqSettings } from '@panoq/core';

export const FIREFOX_ADDON_ID = 'panoq@mdwasikhan54.github.io';

/** Badge text: '!' when the extension has no host access (Firefox
 * before the user grants it), OFF while framing is paused, empty
 * while framing is on. */
export function badgeText(settings: PanoqSettings, hostAccess = true): string {
  if (!hostAccess) return '!';
  return settings.framing.enabled ? '' : 'OFF';
}

/** Badge background: Signal Orange while on or blocked, grey while paused.
 *  The grey is the token outline (#3A3A3E) — it used to be a Tailwind
 *  grey (#6b7280) that exists nowhere else in the palette. */
export function badgeBackgroundColor(settings: PanoqSettings, hostAccess = true): string {
  if (!hostAccess) return '#FF5A1F';
  return settings.framing.enabled ? '#FF5A1F' : '#3A3A3E';
}

/** True when no settings are stored yet, so install should write defaults. */
export function needsDefaults(stored: unknown): boolean {
  return stored === undefined || stored === null;
}

/** The settings install writes: the defaults, unchanged. */
export function installDefaults(): PanoqSettings {
  return { ...DEFAULT_SETTINGS };
}
