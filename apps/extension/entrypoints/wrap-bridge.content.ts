import { defineContentScript } from 'wxt/utils/define-content-script';
import { DEFAULT_SETTINGS, validateSettings } from '@panoq/core';
import { applySettingsToDocument } from '../src/camera-wrap';
import { PHOTO_EVENT } from '../src/photo-booth';

// ISOLATED world companion to wrap.content.ts: the MAIN-world wrapper
// cannot touch chrome.storage, so this script mirrors the full
// settings onto <html data-panoq-settings> (bumping the version), which
// the wrapper reads on every getUserMedia call. The legacy
// panoq:enabled flag is still honoured as a fallback.
export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  main() {
    // The MAIN-world wrapper cannot call chrome.runtime at all (it is
    // undefined in the page's world — the tracker died at its first
    // step calling chrome.runtime.getURL, Wasi's Meet tab v1.0.4:
    // "init failed: Cannot read properties of undefined (reading
    // 'getURL')"), so publish the inference-host URL on the DOM where
    // the wrapper can read it. The wrapper only needs it when a camera
    // opens, long after both scripts loaded, and if the attribute is
    // missing the tracker's init records that and its watchdog retries.
    document.documentElement.dataset.panoqInferenceHostUrl =
      chrome.runtime.getURL('inference-host.html');
    const apply = (settings: unknown) => {
      const validated = validateSettings(
        settings !== null && typeof settings === 'object'
          ? (settings as Parameters<typeof validateSettings>[0])
          : undefined,
      );
      applySettingsToDocument(document, validated, location.hostname);
      document.documentElement.dataset.panoqEnabled = validated.framing.enabled ? 'true' : 'false';
    };
    // MAIN-world check: if the wrapper never announced itself, the
    // browser has no MAIN world (Firefox < 128) and framing cannot run
    // on this page. Say so on the DOM + console instead of failing
    // silently — the popup diagnostics can read the attribute.
    setTimeout(() => {
      if (document.documentElement.dataset.panoqWrapped !== 'true') {
        document.documentElement.dataset.panoqMainMissing = 'true';
        console.warn(
          '[panoq] MAIN-world wrapper did not load — framing cannot run here. Firefox 128+ is required.',
        );
      }
    }, 2000);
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
    // Photo booth: the popup messages the tab; the MAIN-world wrapper
    // cannot hear chrome.runtime, so forward it as a DOM event.
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && typeof msg === 'object' && (msg as { type?: string }).type === 'panoq-photo') {
        window.dispatchEvent(new CustomEvent(PHOTO_EVENT));
        sendResponse({ ok: true });
      }
      // Diagnostics: the popup asks for the MAIN-world pipeline's
      // live health (published on <html data-panoq-diag>) plus the
      // wrapper markers, so a dead tracker is visible without DevTools.
      if (msg && typeof msg === 'object' && (msg as { type?: string }).type === 'panoq-diag') {
        sendResponse({
          diag: document.documentElement.dataset.panoqDiag ?? null,
          wrapped: document.documentElement.dataset.panoqWrapped ?? null,
          mainMissing: document.documentElement.dataset.panoqMainMissing ?? null,
        });
      }
      return false;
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
