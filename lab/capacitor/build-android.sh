#!/usr/bin/env bash
# Builds a debug APK of the real Capacitor app (apps/mobile) around one static build, for CI.
#   lab/capacitor/build-android.sh <web dir, relative to apps/mobile> <out.apk> [testlab]
# "testlab" adds Firebase Test Lab's game-loop intent to that APK only (the bench on real phones).
# Needs `pnpm install`, JDK 21 and ANDROID_HOME (GitHub's ubuntu runners have the SDK).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
MANIFEST="$ROOT/apps/mobile/android/app/src/main/AndroidManifest.xml"
cd "$ROOT/apps/mobile"
ENDOU_WEB_DIR="$1" ENDOU_CAP_TEST=1 pnpm exec cap sync android
if [ "${3:-}" = testlab ]; then
  cp "$MANIFEST" "$MANIFEST.orig"
  trap 'mv "$MANIFEST.orig" "$MANIFEST"' EXIT
  node -e "
    const fs = require('fs'); const f = process.argv[1];
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('</activity>', \`  <intent-filter>
                <action android:name=\"com.google.intent.action.TEST_LOOP\" />
                <category android:name=\"android.intent.category.DEFAULT\" />
                <data android:mimeType=\"application/javascript\" />
            </intent-filter>
        </activity>\`));" "$MANIFEST"
fi
(cd android && ./gradlew --no-daemon -q assembleDebug)
cp android/app/build/outputs/apk/debug/app-debug.apk "$OUT"
echo "built $OUT ($(du -h "$OUT" | cut -f1)) from $1"
