# Panoq for Android — build, install, test

No store, no money: the APK is built locally and installed by hand,
exactly like the extension ZIP. The whole app is in `apps/mobile`.

## Prerequisites

- Node 20 (the repo uses pnpm 9)
- JDK 17 (`java -version` must say 17 — Gradle 8 + AGP 8 need it)
- Android SDK: command-line tools + platform-tools + build-tools +
  `platforms;android-34`, with `ANDROID_HOME` set (e.g.
  `~/Android/Sdk` on Linux, `%LOCALAPPDATA%\Android\Sdk` on Windows)
- A phone with Android 8+ (the camera needs Camera2; Android 13+
  recommended for the photo picker permissions)

## One-time: the release keystore

The release APK is signed with a keystore. **Back it up like the
extension key — losing it means the app can never be updated under
the same identity again** (a new keystore = a new app to Android).

```sh
keytool -genkeypair -v \
  -keystore panoq-release.keystore -alias panoq \
  -keyalg RSA -keysize 2048 -validity 10000
```

Keep the file OUT of the repo (it is gitignored). Note the two
passwords you choose; the build reads them from the environment:

```sh
export PANOQ_KEYSTORE_PATH="$PWD/panoq-release.keystore"
export PANOQ_KEYSTORE_PASSWORD="<store password>"
export PANOQ_KEY_ALIAS="panoq"
export PANOQ_KEY_PASSWORD="<key password>"
```

## Build

```sh
cd apps/mobile
pnpm install
pnpm build:apk            # signed release APK -> dist/panoq-0.1.0.apk
# or, for a quick unsigned test build:
pnpm build:apk -- --unsigned
```

`build:apk` runs `expo prebuild --clean` first, which regenerates
`android/` and applies the config plugins: the Kotlin hands plugin
(`panoqHands`), the Kotlin segment plugin (`panoqSegment`), the two
MediaPipe model assets, and the `tasks-vision` Gradle dependency.
`android/` itself is generated and not committed.

## Install on the phone

- `adb install dist/panoq-0.1.0.apk`, or copy the APK to the phone
  and tap it (allow "Install unknown apps" for the file manager).
- On first launch, grant **Camera** and **Microphone** (the mic is
  only the double-clap listener; clips record video without audio).

## First-run checklist

- The preview frames the face (auto-framing, Signal Orange UI).
- 📸 Photo saves a framed PNG to the gallery.
- ● Clip records and saves an mp4 (note: the clip is the raw camera
  feed — recording the cropped output needs a native encoder, not
  shipped in v1).
- ✦ cycles the enhancement presets (Off / Auto / Low-light / Crisp).
- Double-clap turns the camera off and on again.
- Looking away shows "Be right back".
- Thumbs-up shows 👍, waving recentres 👋, palm up shields 🛡️,
  pointing spotlights the fingertip, snapping dissolves the person
  into particles over the background plate.

## Known gaps (v1)

- The Kotlin plugins compile on the first real Android build — they
  have never been compiled yet (no Android SDK on the build machine).
  If the build fails in `PanoqHandsPlugin.kt` or
  `PanoqSegmentPlugin.kt`, that is the first thing to fix.
- The clip is raw video (see above); the framed-photo path is the
  cropped one.
- EAS Build (cloud) is an alternative if no local SDK is available:
  `eas build -p android --profile preview` — it needs a free Expo
  account, nothing paid.
