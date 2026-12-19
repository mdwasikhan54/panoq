// Background logic (pure, tested): the background script is an event
// page in Firefox and a service worker in Chrome — either way it can
// be unloaded at any moment, so it keeps NO in-memory state. The
// action badge is derived from storage on every event, and install
// only writes defaults when nothing is stored yet.
import { DEFAULT_SETTINGS, type PanoqSettings } from '@panoq/core';

export const FIREFOX_ADDON_ID = 'panoq@mdwasikhan54.github.io';

/** Badge text: empty while framing is on, OFF while it is paused. */
export function badgeText(settings: PanoqSettings): string {
  return settings.framing.enabled ? '' : 'OFF';
}

/** Badge background: Signal Orange while on, grey while paused. */
export function badgeBackgroundColor(settings: PanoqSettings): string {
  return settings.framing.enabled ? '#FF5A1F' : '#6b7280';
}

/** True when no settings are stored yet, so install should write defaults. */
export function needsDefaults(stored: unknown): boolean {
  return stored === undefined || stored === null;
}

/** The settings install writes: the defaults, unchanged. */
export function installDefaults(): PanoqSettings {
  return { ...DEFAULT_SETTINGS };
}
