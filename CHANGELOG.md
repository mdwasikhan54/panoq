# Changelog

## 1.0.1 — 2026-12-19

A bug-fix release: no new features, only fixes found by testing v1.0.0 and by the external code reviews.

### Fixed

- **"Be right back" card over a live call.** The tracker failing (or still loading) used to read as "no face", so look-away mute put a BRB card over the call even with the face in frame. The tracker now reports failure as *unknown*, and look-away only runs after the tracker produces a real result.
- **Tracker that failed to load never recovered.** Init now waits up to 15 s per attempt for the model to load, and a background watchdog retries a failed load every 10 s (up to 6 times).
- **GPU memory leak.** MediaPipe masks and frame bitmaps are now released after every inference instead of accumulating for the whole call.
- **Inference host channel.** The host only accepts messages from its parent page, and results are posted back to the call site's origin only.
- **Gesture / segment models stayed dead after a failed load.** A failed lazy-model load now retries after a short cooldown instead of caching its failure forever.
- **Site fonts are now self-hosted.** The landing page no longer loads fonts from Google — the woff2 files are served from the site itself, so the site makes no third-party requests at all.

## 1.0.0 — 2026-12-19

The first release. Everything in one version: the browser
extension, the Android app, the landing page and the docs.

### Auto-framing

- Face tracking (BlazeFace) with a One Euro smoothed crop rect,
  multi-face union framing, lost-face grace and a full-frame
  fallback. Works on every site where the webcam opens — Meet,
  Zoom, Teams, Messenger, WhatsApp Web, OmeTV — via a
  browser-level camera wrap. Extension off = raw passthrough;
  panic key = instant off.
- Per-site profiles (Meet, Zoom, Teams, Messenger, WhatsApp Web,
  OmeTV) capping the output at 720p, with smoke-test procedures.

### Fun features

- Clap twice to toggle the camera (true camera release).
- Snap to vanish into particles over the captured background plate.
- Wave to recenter, thumbs-up for a 👍 reaction, look-away mute
  with a "brb" card, palm shield, spotlight point, photo booth.
- Background blur / dim / replace (person segmentation).

### Video quality

- Capture 1080p, output 720p; enhancement presets (off / auto /
  low-light / crisp); a degradation ladder that sheds load
  (hands, segmentation, resolution) when frames slip.
- Low-power mode: face-only, no hand gestures, 480p.

### Firefox

- Manifest V3 with the gecko id, strict minimum 128.0 (MAIN world),
  host-permission flow behind the popup button, smoke test
  (18 checks), install guide. Free unlisted AMO signing documented.

### Android

- Expo / React Native / VisionCamera app: Skia framed preview,
  BlazeFace, photo + clip capture, enhancement presets, clap +
  look-away, Kotlin hand-gesture and segmentation plugins,
  snap vanish, APK build script + guide.

### Hardening

- Accessibility + reduced-motion pass (snap becomes a clean cut,
  reactions static, wipe off; skip link, focus-visible,
  prefers-reduced-motion; WCAG AA contrast tested).
- Soak + fault-injection runs (10,000-frame framer soak, 10,000
  random inputs per state machine, hostile settings, throwing
  tracks, NaN masks) — 6 real faults found and fixed, listed in
  `apps/extension/docs/soak.md`.
- Zero known open P0/P1, fail-open everywhere, fast fix.

### Known gaps (honest)

- The Kotlin plugins and the APK have not been compiled on a real
  Android build yet — the first on-phone run is the proof.
- No real-call smoke test on Meet / Zoom / Teams yet — the
  procedures are in `apps/extension/docs/site-compat.md`.
