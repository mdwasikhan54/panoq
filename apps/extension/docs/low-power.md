# Low-power mode

One toggle, in the popup and on the options page: **Low-power mode**.
It is the face-only profile — framing keeps running, just cheaper.

| | Full power | Low power |
| --- | --- | --- |
| Face detection | every 100 ms | every 200 ms |
| Hand gestures (thumbs-up, wave, palm, spotlight, snap) | on | **off** |
| Background-effect segment | every 500 ms | every 1000 ms |
| Output cap | 720p | 480p |

Hand gestures are the most expensive part of the pipeline (the
gesture model plus its poll), so turning them off is what buys the
saving. The degradation ladder still applies on top: if the machine
cannot keep up even in low-power mode, detection slows further and
the last rung is the raw camera, so the call is never at risk.

Targets (from the plan): CPU under 10% of one core with face-only,
under 25% with hands. Low-power mode is the face-only column.

On mobile the same profile applies: the face model runs every 6th
frame instead of every 3rd, and the hands plugin is not polled.
There is no low-power toggle in the mobile UI yet — the preview
reads the shared default (off) until a settings screen exists.
