import { defineContentScript } from 'wxt/utils/define-content-script';

// ISOLATED world companion to wrap.content.ts: the MAIN-world wrapper
// cannot touch chrome.storage, so this script reads the enabled flag
// and mirrors it onto <html data-panoq-enabled>, which the wrapper
// reads on every getUserMedia call.
export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  main() {
    const apply = (enabled: boolean) => {
      document.documentElement.dataset.panoqEnabled = enabled ? 'true' : 'false';
    };
    chrome.storage.local.get('panoq:enabled').then((res) => {
      apply(res['panoq:enabled'] !== false);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes['panoq:enabled']) {
        apply(changes['panoq:enabled'].newValue !== false);
      }
    });
  },
});
