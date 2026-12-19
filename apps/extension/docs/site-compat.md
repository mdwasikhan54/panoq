# Site compatibility — Zoom, Teams and every other call site

The extension wraps `navigator.mediaDevices.getUserMedia` in the
page's MAIN world, so it works on **any** site that opens the webcam
— there is no per-site code path in the wrap itself. What differs
per site is what the site requests, what it caps at, and how it
re-acquires the camera. Those live in `src/site-compat.ts`.

## What the wrap already handles (all sites)

- The site's exact constraints pass through untouched (`deviceId:
  { exact }`, `facingMode`, `ideal` width/height) — the wrap never
  changes what the site asked for.
- Audio tracks pass through untouched; only video is processed.
- Every `getUserMedia` call is wrapped, so a site that stops and
  re-acquires the camera (video toggle, mute/unmute, device switch)
  gets a freshly framed track each time.
- Fail-open: any failure returns the raw camera stream, so a call
  can never break because of Panoq.

## Per-site smoke tests

### Google Meet (meet.google.com) — the reference site

1. Join a Meet. The framed preview follows the face.
2. Toggle the camera off and on — the re-acquired track re-frames.
3. Panic key (default `P`) stops all pipelines; the camera passes
   through raw.

### Zoom web (zoom.us) — `zoom.us/test` for a solo check

1. Join the test meeting. Framing follows the face.
2. Toggle video off and on — Zoom stops and re-acquires the camera;
   the wrap must re-frame the new track.
3. Open Settings → Video while in the meeting: the preview opens a
   second acquisition on the same camera. Both streams stay live;
   the preview and the call both show the framed video.

### Microsoft Teams web (teams.microsoft.com)

1. The pre-join preview shows the framed video.
2. Join, then mute and unmute: Teams re-acquires the camera on
   mute/unmute — the wrap must re-frame without breaking the call.
3. Switch the camera device in settings: the new device is wrapped.

### Messenger / WhatsApp Web / OmeTV

Start a video call (OmeTV: connect). The camera opens and framing
follows the face. No site-specific steps.

## Known behaviour

- Zoom and Teams both cap their video at 720p, so the pipeline's
  output is capped at 720p on those sites (`maxOutputHeight` in the
  site profile). A taller output would only be downscaled again by
  the site.
- A second acquisition on the same camera (Zoom's settings preview)
  runs a second pipeline on the same device — two inference hosts,
  twice the CPU. The degradation ladder sheds load if the frame time
  rises; the call itself is never at risk.
