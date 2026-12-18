[![Panoq — AI auto-framing for video calls](assets/panoq-card.webp)](https://github.com/mdwasikhan54/panoq)

# Panoq

**AI auto-framing for video calls — you stay in frame, always.**

Panoq watches your camera, tracks your face, and smoothly pans, crops and zooms so you stay perfectly framed — in Google Meet, Messenger, WhatsApp Web and any browser call. No hardware. No studio. Just your webcam.

> 🚧 **In active development.** Extension + mobile app are being built together from the start. Star this repo to follow along.

## How it works

1. **Capture** — your webcam feed via `getUserMedia`
2. **Track** — face detection & tracking with MediaPipe
3. **Frame** — smooth digital crop / pan / zoom on a Canvas, eased so it never jumps

## Features

<!-- BEGIN PANOQ DOCS:features -->
- **Auto-framing** — face tracking with smooth crop, pan and zoom. You move, the frame follows — never jumps.
- **Video enhancement** — 1080p capture downscaled to 720p, denoise, sharpen, auto exposure and white balance. Presets: Off, Auto, Low-light, Crisp.
- **Clap toggle** — clap once to turn the camera off, clap again to come back.
- **Snap vanish** — snap your fingers and dissolve out of frame in particles, then reappear.
- **Wave to pan** — wave to re-centre the frame on you.
- **Thumbs-up, look-away mute, spotlight** — react, step away, or point the frame where you want it.
- **Panic key** — one keypress, instantly raw camera. No processing, no trace.
- **100% on-device** — face tracking, enhancement and effects all run locally. Your video never leaves your machine.
<!-- END PANOQ DOCS:features -->

## Install

<!-- BEGIN PANOQ DOCS:install-chrome -->
### Chrome / Brave / Edge

1. Download `panoq-<version>-chrome.zip` from [GitHub Releases](https://github.com/mdwasikhan54/panoq/releases).
2. Unzip it anywhere (keep the folder — deleting it removes the extension).
3. Open `chrome://extensions` (Brave: `brave://extensions`, Edge: `edge://extensions`).
4. Turn on **Developer mode** (top right).
5. Click **Load unpacked** and pick the unzipped folder.
6. Pin Panoq in the toolbar. The pinned extension key keeps the same extension ID across reinstalls.

> On a managed (school/work) laptop, Developer mode is sometimes blocked by policy — the site says so upfront on the install page.
<!-- END PANOQ DOCS:install-chrome -->

<!-- BEGIN PANOQ DOCS:install-firefox -->
### Firefox

1. Download `panoq-<version>-firefox.zip` from [GitHub Releases](https://github.com/mdwasikhan54/panoq/releases).
2. Unzip it anywhere.
3. Open `about:debugging#/runtime/this-firefox`.
4. Click **Load Temporary Add-on** and pick any file inside the unzipped folder (e.g. `manifest.json`).

> Temporary add-ons vanish when Firefox restarts. Releases are signed for free (unlisted signing, no public listing), so the release build installs permanently — no Developer Edition needed.
<!-- END PANOQ DOCS:install-firefox -->

<!-- BEGIN PANOQ DOCS:install-android -->
### Android

1. Download the APK from [GitHub Releases](https://github.com/mdwasikhan54/panoq/releases) (from prerelease 4).
2. Open the APK on your phone and allow **Install unknown apps** for your browser/files app when asked.
3. Open Panoq, grant the camera permission, and frame away.

> Google's developer-verification rollout (late 2026) may change sideloading rules — check the release notes for the build you download.
<!-- END PANOQ DOCS:install-android -->

## What's planned

- [ ] Chrome + Firefox extension (Manifest V3)
- [ ] Mobile app (same tracking core)
- [ ] Smooth follow, face-centre lock, presenter modes
- [ ] Privacy-first: all tracking on-device, your video never leaves your machine

## Tech

TypeScript · MediaPipe · Canvas · WebExtensions (MV3) · React Native

## Contribute

Open-source from day one. See [CONTRIBUTING.md](CONTRIBUTING.md) — fork it, build it, send a PR.

## License

[MIT](LICENSE) — free to use, fork and build on.
