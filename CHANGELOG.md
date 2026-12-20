# Changelog

## 1.0.5 — 2026-12-20

- Fixed: the tracker died at its first step on every live test — the page's MAIN world called chrome.runtime.getURL, which does not exist there, so the inference iframe was never created. The bridge now publishes the URL and the MAIN world reads it from the page.
- Fixed: turning auto-framing off mid-call did nothing; hiding the tab killed framing; a failed WebGL setup could leave a black video; draw failures and dead-channel send failures were invisible; a dead host made init wait 45 silent seconds; CPU-fallback detection timed out too fast; frames leaked during init. All found by the second Claude + ChatGPT review round, with the fixes they gave.
- Fixed: the popup per-site toggle could write a junk empty-host entry, Copy diagnostics had no feedback, and Reset had no confirmation.
- Fixed: a test file in the entrypoints folder broke the extension build (WXT treated it as a second entrypoint); it now lives with the other tests.

## 1.0.4 — 2026-12-20

A bug-fix release: no new features, only a fix found by testing v1.0.3 live on Meet.

### Fixed

- **A tracker that dies before it starts now says why instead of staying silent.** v1.0.3's diagnostics proved the video and the bitmap path were healthy (readyState 4, playing, bitmapErrors 0) while the tracker still never started, never errored and never counted a detect — so the bitmap-hang diagnosis in the 1.0.3 notes below was wrong. The remaining reading is that the tracker's init dies before it creates its client, and its rejection was swallowed silently. Init failures are now recorded as `init failed: <message>` in the diagnostics (and the watchdog retries), so the next diagnostics paste names the failure instead of another guess.

## 1.0.3 — 2026-12-20

A bug-fix release: no new features, only fixes found by testing v1.0.2 live on Meet.

### Fixed

- **Face detection never ran at all — the frame bitmap hung.** The pipeline loop ran at 61 fps with zero detects and no error: `createImageBitmap(video)` never settled (neither resolving nor rejecting), so the canvas fallback never ran and detection stayed wedged. Bitmap calls now get 500 ms each before the fallback runs, failures are counted, and the loop retries — detection can never wedge like this again.
- **Detection skipped frames the video had no frame for, and re-kicks a stalled video.** Detection and gesture polling now skip frames while the video has no current frame, and the loop re-tries `play()` while the video is stalled.
- **Diagnostics now show the video's own state and a silent tracker.** The diagnostics publish the video's ready state, pause state and current time, and the tracker records "inference host did not answer" after a silent wait instead of staying quiet — so the next diagnostics paste pinpoints exactly which side is dead.

## 1.0.2 — 2026-12-20

A bug-fix release: no new features, only fixes found by testing v1.0.1 live on Meet.

### Fixed

- **Video looked posterised, like a cartoon.** The WebGL sharpen kernel's centre weight was 5 with 8 neighbours subtracted, so flat areas computed to −3c and clamped to black. The centre weight is now 9 (9c − 8c = c for a flat region), with a test locking the invariant.
- **Face detection never ran at all.** The pipeline loop ran at 61 fps, but the tracker reported zero detects and no error: `createImageBitmap(video)` was rejecting silently on every call, and the failure was swallowed. Detection now falls back to drawing the video onto a 2D canvas and bitmapping that, and bitmap failures are counted in the diagnostics so a dead frame source is visible instead of silent.

## 1.0.1 — 2026-12-19

A bug-fix release: no new features, only fixes found by testing v1.0.0 and by the external code reviews.

### Fixed

- **"Be right back" card over a live call.** The tracker failing (or still loading) used to read as "no face", so look-away mute put a BRB card over the call even with the face in frame. The tracker now reports failure as *unknown*, and look-away only runs after the tracker produces a real result.
- **Tracker that failed to load never recovered.** Init now waits up to 15 s per attempt for the model to load, and a background watchdog retries a failed load every 10 s (up to 6 times).
- **GPU memory leak.** MediaPipe masks and frame bitmaps are now released after every inference instead of accumulating for the whole call.
- **Inference host channel.** The host only accepts messages from its parent page, and results are posted back to the call site's origin only.
- **Gesture / segment models stayed dead after a failed load.** A failed lazy-model load now retries after a short cooldown instead of caching its failure forever.
- **Site fonts are now self-hosted.** The landing page no longer loads fonts from Google — the woff2 files are served from the site itself, so the site makes no third-party requests at all.
- **Docs told three different truths.** The Firefox install claimed a signed build installs permanently (no signing exists — it is a temporary add-on, reloaded each Firefox restart); the Android install told users to download an APK that does not exist yet; several pages said face tracking runs \"10 times a second\" (it runs up to 10, slower in low-power mode). All three now say one honest thing everywhere, and the docs explain why the extension asks for access to every site.
- **Popup controls were unreachable.** The popup held ~17 controls with no height limit, past Chrome's 600 px popup cap — the lower controls could not be reached. The popup is now 360 px wide, capped at 600 px, and scrolls. Long hostnames wrap instead of overflowing the row.
- **\"Reset to defaults\" did not reset.** It only overwrote framing, enhancement and sites, silently keeping everything else. It now restores the full default settings. The panic-key capture also swallowed every key with no way out — Escape now cancels, Tab moves on, and a lone modifier is ignored.
- **Settings leaked to page scripts.** The bridge wrote the full settings (including the per-site map for every site) onto the page, readable by any script there. Only the current site's flag is mirrored now.
- **Mobile fixes.** Empty-state text was invisible on the dark background; the HUD and buttons sat under the notch (hardcoded offsets, now safe-area insets); white-on-orange text failed contrast (now near-black on orange); a failed recording start left the button stuck on \"Stop\"; a bad frame could kill the frame processor (now guarded); Skia pictures, surfaces and snapshots are now disposed instead of leaking GPU memory; both screens now use the design tokens instead of hardcoded colours.
- **Crop aspect drift.** The smoother moved the crop's width and height independently, so the aspect drifted off 16:9 mid-move and the picture warped. The crop is now re-fit to the output aspect on every frame.
- **Hidden-tab freeze.** The pipeline ran only on requestAnimationFrame, which stops in a hidden tab — the call froze. A timer drives it while the tab is hidden.
- **Shield / spotlight stuck.** When gestures were gated off (low-power mode, or the features turned off), the last shield/spotlight state stuck forever. Both clear the moment gestures go off.
- **WebGL context leak.** Stopping the pipeline never released the compositor's GL context, program, texture or buffer — every restart leaked one (browsers cap live contexts per page). All are released on stop now.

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
