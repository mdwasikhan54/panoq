import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'Panoq',
    description: 'AI auto-framing for video calls - face tracking, smart crop & zoom. 100% on-device.',
    permissions: ['storage'],
    host_permissions: ['https://meet.google.com/*'],
  },
};
