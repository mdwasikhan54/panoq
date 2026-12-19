// Panoq extension background.
// Event-page safe (Firefox) and service-worker safe (Chrome): the
// script can be unloaded at any moment, so it keeps no in-memory
// state — the action badge is derived from storage on every event.
import { defineBackground } from 'wxt/utils/define-background';
import { validateSettings } from '@panoq/core';
import {
  badgeBackgroundColor,
  badgeText,
  installDefaults,
  needsDefaults,
} from '../src/background-logic';
import { SETTINGS_KEY } from '../src/settings-store';
import { hasHostAccess } from '../src/permissions';

async function syncBadge(): Promise<void> {
  const res = await chrome.storage.local.get(SETTINGS_KEY);
  const settings = validateSettings(res[SETTINGS_KEY]);
  const hostAccess = await hasHostAccess();
  await chrome.action.setBadgeText({ text: badgeText(settings, hostAccess) });
  await chrome.action.setBadgeBackgroundColor({ color: badgeBackgroundColor(settings, hostAccess) });
}

export default defineBackground(() => {
  console.log('[panoq] background loaded');
  // Install: seed the defaults once, never overwrite the user's.
  chrome.runtime.onInstalled.addListener(async () => {
    const res = await chrome.storage.local.get(SETTINGS_KEY);
    if (needsDefaults(res[SETTINGS_KEY])) {
      await chrome.storage.local.set({ [SETTINGS_KEY]: installDefaults() });
    }
    await syncBadge();
  });
  // Any settings change (popup, options page, panic key) re-derives
  // the badge — this is what keeps it right after an unload/reload.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[SETTINGS_KEY]) void syncBadge();
  });
  void syncBadge();
});
