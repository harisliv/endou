#!/usr/bin/env bash
# Builds the test shell without Gradle: aapt2, javac, d8, zipalign, apksigner from the Android SDK.
#   lab/android-shell/build.sh <bench dist dir> <out.apk>
# Needs ANDROID_HOME (GitHub's ubuntu runners have it) and a JDK.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WWW="$(cd "$1" && pwd)"
OUT="$2"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?set ANDROID_HOME}}"
BT="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"
PLATFORM="$(ls -d "$SDK"/platforms/android-* | sort -V | tail -1)/android.jar"
W="$(mktemp -d)"
mkdir -p "$W/assets/www" "$W/classes" "$W/dex"
cp -R "$WWW"/. "$W/assets/www/"
rm -rf "$W/assets/www/.vite"
# A Test Lab game loop gets no query, so the shell reads the stories to run from here.
# STORIES=<file> swaps the list (lab/matrix/ci/stories-caps.txt: the encoder-caps probe alone).
cp "${STORIES:-$HERE/../matrix/ci/stories.txt}" "$W/assets/stories.txt"
"$BT/aapt2" link -o "$W/base.apk" --manifest "$HERE/AndroidManifest.xml" -I "$PLATFORM" -A "$W/assets" --min-sdk-version 34 --target-sdk-version 35
javac -source 11 -target 11 -nowarn -classpath "$PLATFORM" -d "$W/classes" $(find "$HERE/src" -name '*.java')
"$BT/d8" --lib "$PLATFORM" --min-api 34 --output "$W/dex" $(find "$W/classes" -name '*.class')
(cd "$W/dex" && zip -q "$W/base.apk" classes.dex)
"$BT/zipalign" -f 4 "$W/base.apk" "$W/aligned.apk"
[ -f "$W/debug.keystore" ] || keytool -genkeypair -keystore "$W/debug.keystore" -storepass android -keypass android -alias lab -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=endou lab" >/dev/null 2>&1
"$BT/apksigner" sign --ks "$W/debug.keystore" --ks-pass pass:android --key-pass pass:android --out "$OUT" "$W/aligned.apk"
echo "built $OUT ($(du -h "$OUT" | cut -f1))"
