#!/usr/bin/env bash
# Costruisce l'APK di debug (firmato con la chiave di debug: si installa subito sul telefono).
# Richiede: JDK 21, Android SDK (ANDROID_HOME) con platforms;android-35 e build-tools;35.0.0. Vedi docs/android.md.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Imposta ANDROID_HOME (vedi docs/android.md)}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
node scripts/build-www.mjs
npx cap sync android
echo "sdk.dir=$ANDROID_HOME" > android/local.properties
(cd android && ./gradlew --no-daemon assembleDebug)
mkdir -p dist-apk
cp android/app/build/outputs/apk/debug/app-debug.apk dist-apk/interactive-hanzi-debug.apk
ls -lh dist-apk/interactive-hanzi-debug.apk
