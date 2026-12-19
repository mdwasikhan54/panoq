// Settings store: the popup and options page read and write the same
// chrome.storage.local key the bridge mirrors onto every page
// (panoq:settings). Everything goes through validateSettings, so a
// corrupt stored value can never break framing.
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, validateSettings, type PanoqSettings } from '@panoq/core';

export const SETTINGS_KEY = 'panoq:settings';

export async function loadSettings(): Promise<PanoqSettings> {
  const res = await chrome.storage.local.get(SETTINGS_KEY);
  return validateSettings(res[SETTINGS_KEY] as Partial<PanoqSettings> | undefined);
}

export async function saveSettings(settings: PanoqSettings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: validateSettings(settings) });
}

export async function updateSettings(patch: Partial<PanoqSettings>): Promise<PanoqSettings> {
  const current = await loadSettings();
  const next = validateSettings({ ...current, ...patch });
  await saveSettings(next);
  return next;
}

/** React hook: the settings, live-updated when another surface saves them. */
export function useSettings(): [PanoqSettings, (patch: Partial<PanoqSettings>) => Promise<void>] {
  const [settings, setSettings] = useState<PanoqSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    let alive = true;
    void loadSettings().then((s) => {
      if (alive) setSettings(s);
    });
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[SETTINGS_KEY]) {
        setSettings(validateSettings(changes[SETTINGS_KEY].newValue as Partial<PanoqSettings>));
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);
  const patch = useCallback(async (p: Partial<PanoqSettings>) => {
    setSettings(await updateSettings(p));
  }, []);
  return [settings, patch];
}
