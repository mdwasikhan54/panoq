#!/usr/bin/env bash
# Panoq Android APK build — local, free, no cloud account.
# Prerequisites: Node 20, JDK 17, Android SDK with ANDROID_HOME set
# (see docs/android.md). Signing reads the keystore from env vars;
# pass --unsigned for a debug APK instead.
set -euo pipefail
cd "$(dirname "$0")/.."

# 1. Prebuild regenerates android/ with the config plugins (the Kotlin
# hands + segment plugins, the model assets, the Gradle dep).
npx expo prebuild --platform android --clean

# 2. Build.
if [ "${1:-}" = "--unsigned" ]; then
  (cd android && ./gradlew assembleDebug)
  APK="android/app/build/outputs/apk/debug/app-debug.apk"
else
  : "${PANOQ_KEYSTORE_PATH:?Set PANOQ_KEYSTORE_PATH (see docs/android.md)}"
  : "${PANOQ_KEYSTORE_PASSWORD:?Set PANOQ_KEYSTORE_PASSWORD}"
  : "${PANOQ_KEY_ALIAS:=panoq}"
  : "${PANOQ_KEY_PASSWORD:?Set PANOQ_KEY_PASSWORD}"
  (cd android && ./gradlew assembleRelease \
    -Pandroid.injected.signing.store.file="$PANOQ_KEYSTORE_PATH" \
    -Pandroid.injected.signing.store.password="$PANOQ_KEYSTORE_PASSWORD" \
    -Pandroid.injected.signing.key.alias="$PANOQ_KEY_ALIAS" \
    -Pandroid.injected.signing.key.password="$PANOQ_KEY_PASSWORD")
  APK="android/app/build/outputs/apk/release/app-release.apk"
fi

mkdir -p dist
VERSION="$(node -p "require('./app.json').expo.version")"
cp "$APK" "dist/panoq-$VERSION.apk"
echo "APK: dist/panoq-$VERSION.apk"
