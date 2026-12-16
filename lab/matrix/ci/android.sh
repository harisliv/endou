#!/usr/bin/env bash
# Inside one Android emulator job: Chrome, then the bare WebView shell (lab/android-shell), for the stories
# named in STORIES (the workflow gives each job one; unset runs all of stories.txt).
#   android.sh <api level>
set -u
API="$1"
OUT=out
mkdir -p "$OUT"
QUERY="tests=${TESTS:-encoders,startup,checks,export,playback,stills,preview,fonts}&preview=8"
. lab/matrix/ci/stories.sh
{
  adb shell getprop ro.build.version.release
  adb shell getprop ro.product.model
  adb shell dumpsys package com.android.chrome | grep -m1 versionName
  adb shell dumpsys package com.google.android.webview | grep -m1 versionName
  adb shell dumpsys webviewupdate | grep -i "current webview" 
} 2>&1 | tee "$OUT/android-$API-setup.txt"

node lab/matrix/server.mjs --root dist --out "$OUT" &
SERVER=$!
sleep 2
# The page has to be on localhost to count as a secure context (WebCodecs needs one), so the emulator's
# own localhost:8799 is sent back to this machine.
adb reverse tcp:8799 tcp:8799
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard || true

if adb shell pm list packages | grep -q com.android.chrome; then
  # Skip Chrome's welcome screens.
  adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
  adb shell am set-debug-app --persistent com.android.chrome
  # Chrome's first launch on a fresh emulator loads the page and then hangs, whatever the story. That launch
  # is spent here, before anything is measured, and what it reported is thrown away.
  node lab/matrix/run.mjs --label warmup --out "$OUT" --timeout 90 --query 'engines=ours&tests=startup' -- adb shell "am start -n com.android.chrome/com.google.android.apps.chrome.Main -a android.intent.action.VIEW -d '{url}'"
  adb shell am force-stop com.android.chrome
  rm -rf "$OUT/results.jsonl" "$OUT/frames/warmup"
  for i in "${!STORY_NAMES[@]}"; do
    S=${STORY_NAMES[$i]}
    node lab/matrix/run.mjs --label "android-$API-chrome~$S" --out "$OUT" --timeout 720 --adb-match 'chrome' --query "${STORY_QUERIES[$i]}&$QUERY" -- adb shell "am start -n com.android.chrome/com.google.android.apps.chrome.Main -a android.intent.action.VIEW -d '{url}'"
    adb exec-out screencap -p > "$OUT/android-$API-chrome~$S.png" || true
    adb shell am force-stop com.android.chrome
    # Chrome that never opened the page would time out on every story and the job with it: skip the rest, and
    # say so. The gate fails the stories that are missing.
    if ! grep -qF "\"label\":\"android-$API-chrome~$S\"" "$OUT/results.jsonl" 2>/dev/null; then
      echo "Chrome never reported from the bench page (android-$API-chrome~$S): its other stories are skipped" | tee -a "$OUT/android-$API-setup.txt"
      break
    fi
  done
else
  echo "Chrome is not in this emulator image" | tee -a "$OUT/android-$API-setup.txt"
fi

adb install -r lab.apk
for i in "${!STORY_NAMES[@]}"; do
  S=${STORY_NAMES[$i]}
  L="android-$API-webview~$S"
  node lab/matrix/run.mjs --label "$L" --out "$OUT" --timeout 720 --adb-match 'enginelab|webview' -- adb shell "am start -S -n app.endou.enginelab/.MainActivity --es label '$L' --es server http://10.0.2.2:8799 --es query '${STORY_QUERIES[$i]}&$QUERY'"
  adb exec-out screencap -p > "$OUT/$L.png" || true
  adb shell am force-stop app.endou.enginelab
done
# The file Firebase Test Lab will pull from a real phone: check it is where the phones job expects it.
adb shell ls -la /sdcard/Android/data/app.endou.enginelab/files/ 2>&1 | tee -a "$OUT/android-$API-setup.txt"
adb logcat -d -s endou-lab:V chromium:V AndroidRuntime:E 2>/dev/null | tail -400 > "$OUT/android-$API-logcat.txt" || true

kill $SERVER 2>/dev/null || true
rm -rf "$OUT/videos"
exit 0
