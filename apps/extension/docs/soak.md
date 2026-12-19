# Soak + fault injection — the bug bash

## What runs automatically

- **Core soak** (`packages/core/src/soak.test.ts`): the AutoFramer
  runs 10,000 frames of hostile input — jitter, teleports, two
  faces, lost-face gaps, NaN/negative/zero-size/huge/out-of-frame
  boxes — and must never produce a NaN or out-of-frame rect, and
  must recover to the face within 2 s. The state machines
  (SnapDetector, WaveDetector, LookAwayDetector, ClapDetector) get
  the same 10,000 random inputs: no throw, no false fire, and the
  snap cooldown is never violated.
- **Fault injection** (`apps/extension/src/fault-injection.test.ts`):
  hostile settings (null, arrays, wrong types everywhere), a
  `processVideoTrack` that throws on the second track only, and a
  NaN/Infinity segmentation mask into the background renderer.

## Faults found and fixed by this pass

- **A NaN tip distance fired a snap.** `SnapDetector.update(NaN)`
  fell through the close-threshold check (every comparison with
  NaN is false) and triggered whenever the history held a real open
  sample. Fixed: non-finite distances return `'idle'` at once.
- **A NaN wrist-x polluted the wave window.** It could not trigger
  by itself, but it poisoned the amplitude math. Fixed: non-finite
  samples are dropped before they are stored.
- **A NaN face box poisoned the framer.** `AutoFramer.update`
  trusted its input; one NaN box made the crop rect NaN. Fixed:
  detections with non-finite box values (or non-positive size) are
  dropped — a frame with no valid face is treated as lost face.
- **The framer overshot the frame edge by a few pixels.** The
  One Euro filter smooths each rect component independently, so
  when a huge face box arrived the x lagged while the width moved
  fast and x + width exceeded the frame. Fixed: `AutoFramer.update`
  re-clamps every filtered rect to the frame.
- **validateSettings(null) threw.** `partial.framing` was read
  before any null check, so a bad JSON parse (`JSON.parse('null')`)
  crashed the settings mirror. Fixed: null, arrays and non-object
  inputs return fresh defaults; wrong-typed framing/features
  sections are ignored. The same pass found two more holes in the
  same function: a non-boolean `enabled` or feature flag
  (`'yes'`, `1`) passed through verbatim — now coerced to real
  booleans — and a non-numeric `padding` made `clamp` return NaN,
  which would have poisoned the crop downstream — now falls back
  to the default.
- **A NaN landmark passed the mobile gesture parser.**
  `parseGestureResults` only checked `typeof === 'number'`, and
  NaN is a number. Fixed: score and landmark coordinates must be
  finite.

## Manual bug bash (only a human on a real call can check these)

1. A 30-minute Meet with the extension on: no freeze, no drift,
   the frame still follows at the end.
2. Unplug the camera mid-call, plug it back in: the call recovers,
   the wrap re-frames the new track.
3. Switch tabs for 5 minutes and come back: the pipeline resumes,
   no stale overlay.
4. Toggle the camera off and on 10 times in a row (Meet, Zoom,
   Teams): every re-acquisition frames.
5. Two people walk into frame: group framing holds both; one
   leaves and the frame recentres.
6. A dim room at night: low-light preset, no flicker, no pulsing.
7. Snap, wave, thumbs-up and palm in one minute: each fires once,
   none fires twice, none fires when it should not.
8. Low-power mode on a 2020 laptop: the call stays smooth, the
   output stays 480p.
