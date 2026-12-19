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
- **Auto-framing** — face tracking with smooth crop, pan and zoom. You move, the frame follows — never jumps. Detection runs 10 times a second; a One Euro filter eases every move, and the frame recentres when you come back.
- **Video enhancement** — 1080p capture downscaled to 720p, denoise, sharpen, auto exposure and white balance. Presets: Off, Auto, Low-light, Crisp.
- **Background blur, dim, replace** — the background behind you, blurred, dimmed, or replaced with near-black. The person mask is re-segmented twice a second.
- **Clap toggle** — clap twice within 600 ms to turn the camera off, clap again to come back. The camera is truly released (LED off) while you are away.
- **Snap vanish** — snap your fingers and dissolve out of frame in particles over the captured background plate, then reappear.
- **Wave to pan** — wave to re-centre the frame on you.
- **Thumbs-up** — hold a thumbs-up for 400 ms and a 👍 appears for 2.5 seconds.
- **Look-away mute** — turn away for 2 seconds and the camera pauses with a "Be right back" card.
- **Palm shield** — hold your palm up for 300 ms and the video hides behind a shield card.
- **Spotlight** — point at something and the frame centres on your fingertip, then eases back when you lower your hand.
- **Low-power mode** — face-only: hand gestures off, detection halved, output capped at 480p. For old laptops and long calls.
- **Panic key** — one keypress (default `P`), instantly raw camera. No processing, no trace.
- **100% on-device** — face tracking, enhancement and effects all run locally. Your video never leaves your machine.
<!-- END PANOQ DOCS:features -->

## Use cases

<!-- BEGIN PANOQ DOCS:use-cases -->
- **Job interviews** — stay centred and well-lit without a studio, on Meet, Zoom or Teams. The interviewer sees you, not your ceiling.
- **Online classes and teaching** — move around the whiteboard and the frame follows; point at something and spotlight centres on it.
- **Streaming and recording** — a framed, enhanced feed with reactions (👍) and a snap vanish for breaks, from any webcam.
- **Family and friends calls** — look your best on a laptop webcam in a dim room: low-light enhancement plus a clean background blur.
- **Remote standups** — clap to step away, look away to pause, and never fiddle with camera settings mid-call.
<!-- END PANOQ DOCS:use-cases -->

## FAQ

<!-- BEGIN PANOQ DOCS:faq -->
- **Does it work on Zoom and Teams?** Yes — Panoq wraps the browser's camera, so it works on any site where the webcam opens: Meet, Zoom, Teams, Messenger, WhatsApp Web, OmeTV, any site.
- **Is my video uploaded anywhere?** No. Everything runs on your device — no backend, no telemetry, no video leaving your machine, ever.
- **Which browsers?** Chrome, Brave, Edge and Firefox (128+). Safari is out of scope.
- **Why isn't it in the Chrome Web Store?** No stores, no money spent anywhere. You install it by hand from GitHub Releases — the guides are on this site.
- **Does it work on mobile?** Yes, an Android app (APK from GitHub Releases). No iOS.
- **What if it breaks a call?** It can't — any failure returns the raw camera stream, and the panic key (default `P`) turns it off instantly.
- **Does it work in low light?** The enhancement presets (Auto, Low-light, Crisp) lift a dim webcam, and the 1080p-to-720p downscale is free noise reduction.
<!-- END PANOQ DOCS:faq -->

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
