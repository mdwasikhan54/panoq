// @ts-check
import { defineConfig } from 'astro/config';

// Static output — deployed to Cloudflare Pages (panoq.pages.dev) when
// the landing page ships. The `site` URL is set at deploy time.
export default defineConfig({
  output: 'static',
});
