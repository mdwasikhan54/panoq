import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'Panoq',
    description: 'AI auto-framing for video calls - face tracking, smart crop & zoom. 100% on-device.',
    permissions: ['storage'],
    // All webcam sites: Meet, Zoom, Teams, Messenger, WhatsApp Web, OmeTV, any site using getUserMedia.
    host_permissions: ['*://*/*'],
    // The inference-host iframe + its wasm and model files must be
    // reachable from any page the wrapper runs on.
    web_accessible_resources: [
      {
        resources: ['inference-host.html', 'wasm/*', 'models/*'],
        matches: ['<all_urls>'],
      },
    ],
  },
});
