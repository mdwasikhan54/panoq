// Panoq extension background service worker.
// Spike commit 3: proper WXT entrypoint. The background owns the
// extension icon state and the offscreen-document fallback (Stage C).
import { defineBackground } from 'wxt/utils/define-background';

export default defineBackground(() => {
  console.log('[panoq] background loaded');
});
