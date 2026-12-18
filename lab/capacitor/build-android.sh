#!/usr/bin/env bash
# Builds a debug APK of the real Capacitor app (apps/mobile) around one static build, for CI.
#   lab/capacitor/build-android.sh <web dir, relative to apps/mobile> <out.apk>
# Needs `pnpm install`, JDK 21 and ANDROID_HOME (GitHub's ubuntu runners have the SDK).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
cd "$ROOT/apps/mobile"
ENDOU_WEB_DIR="$1" ENDOU_CAP_TEST=1 pnpm exec cap sync android
(cd android && ./gradlew --no-daemon -q assembleDebug)
cp android/app/build/outputs/apk/debug/app-debug.apk "$OUT"
echo "built $OUT ($(du -h "$OUT" | cut -f1)) from $1"
