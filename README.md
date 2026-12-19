[![Panoq — AI auto-framing for video calls](assets/panoq-card.webp)](https://github.com/mdwasikhan54/panoq)

# Panoq

**AI auto-framing for video calls — you stay in frame, always.**

Panoq watches your camera, tracks your face, and smoothly pans, crops and zooms so you stay perfectly framed — in Google Meet, Messenger, WhatsApp Web and any browser call. No hardware. No studio. Just your webcam.

> **Latest release: v1.0.1** — the Chrome and Firefox ZIPs are in [GitHub Releases](https://github.com/mdwasikhan54/panoq/releases). The Android app is in progress — no APK released yet.

## How it works

1. **Capture** — your webcam feed via `getUserMedia`
2. **Track** — face detection & tracking with MediaPipe
3. **Frame** — smooth digital crop / pan / zoom on a Canvas, eased so it never jumps

## Features

<!-- BEGIN PANOQ DOCS:features -->
- **Auto-framing** — face tracking with smooth crop, pan and zoom. You move, the frame follows — never jumps. Detection runs up to 10 times a second (slower in low-power mode or on a loaded machine); a One Euro filter eases every move, and the frame recentres when you come back.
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
- **Does it work on mobile?** An Android app is in progress — no APK released yet. No iOS.
- **What if it breaks a call?** It fails safe — any failure returns the raw camera stream, and the panic key (default `P`) turns it off instantly.
- **Does it work in low light?** The enhancement presets (Auto, Low-light, Crisp) lift a dim webcam, and the 1080p-to-720p downscale is free noise reduction.
- **Why does it ask for access to every site?** Panoq wraps the camera at the browser level, so it needs host permission on any site where the webcam can open — Meet, Zoom, Teams, Messenger, any site at all. That is the whole point: it works everywhere, not just on a list of sites. Nothing about your browsing, video, or audio ever leaves your device — all processing is on-device.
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

> Temporary add-ons vanish when Firefox restarts — reload it each time you restart Firefox. A permanently installable (signed) Firefox build is planned; it is not set up yet, so there is no signed release build to install.
<!-- END PANOQ DOCS:install-firefox -->

<!-- BEGIN PANOQ DOCS:install-android -->
### Android

No APK is released yet — the app is built alongside the extension and the APK follows the first real Android build. When it lands, it will be in [GitHub Releases](https://github.com/mdwasikhan54/panoq/releases) and install by sideloading: open the APK on your phone and allow **Install unknown apps** for your browser/files app when asked, then open Panoq and grant the camera permission.

> Google's developer-verification rollout (late 2026) may change sideloading rules — check the release notes for the build you download.
<!-- END PANOQ DOCS:install-android -->

## What's next

- [x] Chrome + Firefox extension (Manifest V3)
- [ ] Android app (same tracking core)
- [x] Smooth follow — the frame eases after you, never jumps
- [ ] Presenter modes
- [x] Privacy-first: all tracking on-device, your video never leaves your machine

## Tech

TypeScript · MediaPipe · Canvas · WebExtensions (MV3) · React Native

## Contribute

Open-source from day one. See [CONTRIBUTING.md](CONTRIBUTING.md) — fork it, build it, send a PR.

## License

[MIT](LICENSE) — free to use, fork and build on.
