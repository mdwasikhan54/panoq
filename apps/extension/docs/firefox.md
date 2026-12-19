# Panoq on Firefox

The same extension, built for Firefox (Manifest V3). No store, no
account, no money — the signed `.xpi` comes from GitHub Releases,
and the unsigned build can be loaded by hand.

## Requirements

- **Firefox 128 or newer.** The camera wrapper runs in the page's
  MAIN world, which Firefox only supports from 128. On older Firefox
  the extension installs but framing silently does nothing — the
  bridge logs a warning and sets `data-panoq-main-missing` on
  `<html>` so diagnostics can see it.
- The extension asks for access to **all sites** at runtime: Firefox
  does not grant host permissions at install the way Chrome does.
  Open the popup once and tap **Allow on all sites**. Until then the
  toolbar badge shows `!` and the camera passes through raw.

## Install (unsigned, for testing)

1. Build it: from the repo root, `node tools/smoke-firefox.mjs`
   (this also runs the smoke checks below), or in
   `apps/extension`: `./node_modules/.bin/wxt build -b firefox`.
2. In Firefox open `about:debugging#/runtime/this-firefox`.
3. **Load Temporary Add-on…** → pick
   `apps/extension/.output/firefox-mv3-dev/manifest.json`.
4. Open the popup, tap **Allow on all sites**, then open any video
   call (Meet, Zoom web, Teams web, Messenger, WhatsApp Web, OmeTV).
   Temporary add-ons disappear when Firefox closes — reload it the
   same way.

## Install (signed .xpi, for daily use)

Firefox refuses unsigned extensions outside developer builds, so
daily use needs the free **unlisted** signing from Mozilla (AMO).
No payment, no listing, no review queue — unlisted signing only
checks that the package is a valid extension.

1. Create a free account at https://addons.mozilla.org/ and, under
   **Manage API Keys**, generate a JWT issuer + secret.
2. `npx web-ext sign --channel=unlisted --api-key=<issuer> --api-secret=<secret>`
   from `apps/extension` (the zip is built by `wxt build -b firefox`).
3. Mozilla returns a signed `.xpi`. Publish it on the GitHub
   Releases page next to the Chrome ZIP; users install it by opening
   the file in Firefox.

## Smoke test

`node tools/smoke-firefox.mjs` (from the repo root) builds both
targets and checks: Firefox is MV3 with the gecko id, `128.0`
minimum, an empty data-collection declaration and no Chrome key;
Chrome is MV3 with the pinned key and no gecko settings; and both
builds contain the background script, the wrapper content scripts,
the inference host and both models.
