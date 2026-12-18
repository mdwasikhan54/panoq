[![FrameKeep — AI auto-framing for video calls](assets/framekeep-card.webp)](https://github.com/mdwasikhan54/framekeep)
# FrameKeep
**AI auto-framing for video calls — you stay in frame, always.**
FrameKeep watches your camera, tracks your face, and smoothly pans, crops and zooms so you stay perfectly framed — in Google Meet, Messenger, WhatsApp Web and any browser call. No hardware. No studio. Just your webcam.
> 🚧 **In active development.** Extension + mobile app are being built together from the start. Star this repo to follow along.
## How it works
1. **Capture** — your webcam feed via `getUserMedia`
2. **Track** — face detection & tracking with MediaPipe
3. **Frame** — smooth digital crop / pan / zoom on a Canvas, eased so it never jumps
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
