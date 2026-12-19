import { defineContentScript } from 'wxt/utils/define-content-script';
import { DEFAULT_SETTINGS, validateSettings } from '@panoq/core';
import { applySettingsToDocument } from '../src/camera-wrap';

// ISOLATED world companion to wrap.content.ts: the MAIN-world wrapper
// cannot touch chrome.storage, so this script mirrors the full
// settings onto <html data-panoq-settings> (bumping the version), which
// the wrapper reads on every getUserMedia call. The legacy
// panoq:enabled flag is still honoured as a fallback.
export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  main() {
    const apply = (settings: unknown) => {
      const validated = validateSettings(
        settings !== null && typeof settings === 'object'
          ? (settings as Parameters<typeof validateSettings>[0])
          : undefined,
      );
      applySettingsToDocument(document, validated);
      document.documentElement.dataset.panoqEnabled = validated.framing.enabled ? 'true' : 'false';
    };
    chrome.storage.local.get(['panoq:settings', 'panoq:enabled']).then((res) => {
      if (res['panoq:settings'] !== undefined) {
        apply(res['panoq:settings']);
      } else {
        apply({
          ...DEFAULT_SETTINGS,
          framing: { ...DEFAULT_SETTINGS.framing, enabled: res['panoq:enabled'] !== false },
        });
      }
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes['panoq:settings']) {
        apply(changes['panoq:settings'].newValue);
      } else if (changes['panoq:enabled']) {
        apply({
          ...DEFAULT_SETTINGS,
          framing: { ...DEFAULT_SETTINGS.framing, enabled: changes['panoq:enabled'].newValue !== false },
        });
      }
    });
  },
});
