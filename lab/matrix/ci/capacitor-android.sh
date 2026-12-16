#!/usr/bin/env bash
# The real Capacitor app (apps/mobile) on the Android emulator, next to the bare WebView shell in android.sh:
#   1. the app (cap-app.apk, a preview build of apps/web) opens on endou://<domain>/?demo;
#   2. /native-lab signs in, restores on a fresh launch, signs out and opens Connect Strava (custom scheme, then
#      the https App Link: unverified, then approved for the app by hand) against lab/capacitor/mock-oauth.mjs,
#      calls the RevenueCat plugin and shows the Premium sheet with the pretend store (?premium-test);
#   3. cap-bench.apk, the same shell around the engine bench, runs every story in lab/matrix/ci/stories.txt.
#   capacitor-android.sh <api level>      (inside the emulator job, with cap-app.apk and cap-bench.apk here)
set -u
API="$1"
OUT=out
mkdir -p "$OUT"
DOMAIN="$(node -p "require('./apps/web/site.json').domain")"
. lab/matrix/ci/stories.sh
MOCK=http://localhost:8790
log() { echo "[capacitor-android] $*" | tee -a "$OUT/capacitor-android-$API.txt"; }
wait_for() { # file pattern seconds
  for _ in $(seq 1 "$3"); do grep -q "$2" "$1" 2>/dev/null && return 0; sleep 1; done
  return 1
}
clip() { # clip <name> <seconds>
  adb shell screenrecord --time-limit "$2" "/sdcard/$1.mp4" && adb pull "/sdcard/$1.mp4" "$OUT/$1.mp4" >/dev/null && adb shell rm "/sdcard/$1.mp4"
}
# The emulator images often raise "System UI isn't responding" over everything (#11); tap Wait when they do.
dismiss() {
  adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || return 0
  local ui
  ui="$(adb shell cat /sdcard/ui.xml 2>/dev/null)"
  case "$ui" in *"isn't responding"* | *"isn&apos;t responding"*) ;; *) return 0 ;; esac
  local b
  b="$(echo "$ui" | grep -o 'text="Wait"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | head -1)"
  [ -z "$b" ] && return 0
  set -- $(echo "$b" | tr -c '0-9' ' ')
  log "dismissed a System UI dialog"
  adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
}
open_link() { dismiss; adb shell am start -W -a android.intent.action.VIEW -d "'$1'" app.endou >/dev/null; }

adb reverse tcp:8790 tcp:8790
adb reverse tcp:8799 tcp:8799
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard || true
adb shell settings put global hide_error_dialogs 1
# Custom Tabs are Chrome's: skip its welcome screens, as android.sh does.
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome
adb shell dumpsys package com.android.chrome | grep -m1 versionName | tee -a "$OUT/capacitor-android-$API.txt"

node lab/capacitor/mock-oauth.mjs --out "$OUT" >"$OUT/mock-oauth-$API.log" 2>&1 &
MOCK_PID=$!
sleep 1

# ---------- 1 and 2: the app ----------
if adb install -r cap-app.apk; then
  open_link "endou://$DOMAIN/?demo"
  sleep 20
  dismiss
  sleep 2
  clip "android-$API-capacitor-demo" 5
  adb exec-out screencap -p >"$OUT/android-$API-capacitor-demo.png"

  lab() { # lab <step> <seconds> [tag]
    local tag="${3:-$1}"
    adb shell am force-stop app.endou
    open_link "endou://$DOMAIN/native-lab?step=$1&tag=$tag&mock=$MOCK"
    sleep 5
    dismiss
    if wait_for "$OUT/native-lab.jsonl" "\"tag\":\"$tag\"" "$2"; then log "native-lab $tag: reported"; else log "native-lab $tag: NO REPORT in $2 s"; fi
    sleep 2
    adb exec-out screencap -p >"$OUT/android-$API-capacitor-lab-$tag.png"
  }
  lab signin 90
  lab restore 30
  lab strava 90
  lab strava-https 45
  # What a verified App Link would do: approve the domain for the app by hand, then try again.
  adb shell pm set-app-links-user-selection --user cur --package app.endou true "$DOMAIN" 2>&1 | tee -a "$OUT/capacitor-android-$API.txt"
  adb shell pm get-app-links app.endou 2>&1 | tee -a "$OUT/capacitor-android-$API.txt"
  lab strava-https 45 strava-https-approved
  # Payments: the RevenueCat plugin answers over the bridge, and the Premium sheet with the pretend store.
  lab premium 60
  adb shell am force-stop app.endou
  open_link "endou://$DOMAIN/?demo&premium-test&premium-sheet"
  sleep 15
  dismiss
  sleep 2
  adb exec-out screencap -p >"$OUT/android-$API-capacitor-premium.png"
  grep -h '"test"' "$OUT/native-lab.jsonl" | tee -a "$OUT/capacitor-android-$API.txt"
  adb logcat -d -s Capacitor:V Capacitor/Console:V chromium:V AndroidRuntime:E 2>/dev/null | tail -300 >"$OUT/android-$API-capacitor-logcat.txt" || true
else
  log "cap-app.apk did not install"
fi
kill "$MOCK_PID" 2>/dev/null

# ---------- 3: the engine bench in the same shell ----------
node lab/matrix/server.mjs --root dist --out "$OUT" &
SERVER=$!
sleep 2
adb uninstall app.endou >/dev/null 2>&1
# The APK's run.json names each run android<version>-capacitor~<story> (one APK for every API level) and the
# app runs the stories one after another, so only the first is launched; the rest are waited for.
LABEL="android$(adb shell getprop ro.build.version.release | tr -d '\r')-capacitor"
if adb install -r cap-bench.apk; then
  dismiss
  (wait_for "$OUT/results.jsonl" "\"label\":\"$LABEL~${STORY_NAMES[0]}\".*\"test\":\"stills\"" 900 && clip "android-$API-capacitor-bench" 6) &
  CLIP=$!
  for i in "${!STORY_NAMES[@]}"; do
    LAUNCH=()
    [ "$i" = 0 ] && LAUNCH=(-- adb shell am start -n app.endou/.MainActivity)
    node lab/matrix/run.mjs --label "$LABEL~${STORY_NAMES[$i]}" --out "$OUT" --timeout 720 --adb-match 'app\.endou|webview' "${LAUNCH[@]}"
  done
  kill "$CLIP" 2>/dev/null
  adb exec-out screencap -p >"$OUT/android-$API-capacitor-bench.png" || true
else
  log "cap-bench.apk did not install"
fi
kill "$SERVER" 2>/dev/null
exit 0
