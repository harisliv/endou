#!/usr/bin/env bash
# The real Capacitor app (apps/mobile) on the Android emulator, next to the bare WebView shell in android.sh:
#   1. the app (cap-app.apk, a preview build of apps/web) opens on endou://<domain>/?demo;
#   2. /native-lab signs in, restores on a fresh launch, signs out and opens Connect Strava (custom scheme, then
#      the https App Link: unverified, then approved for the app by hand) against lab/capacitor/mock-oauth.mjs,
#      calls the RevenueCat plugin and shows the Premium sheet with the pretend store (?premium-test);
#   3. cap-bench.apk, the same shell around the engine bench, runs every story in lab/matrix/ci/stories.txt.
# Each emulator job does one part: "app" is 1 and 2, a story's name is 3 with that story alone.
#   capacitor-android.sh <api level> <app | story name>   (inside the emulator job, with the APKs here)
set -u
API="$1"
PART="$2"
[ "$PART" = app ] || export STORIES="$PART"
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
if [ "$PART" != app ]; then
  :
elif adb install -r cap-app.apk; then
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
[ "$PART" = app ] && exit 0

# ---------- 3: the engine bench in the same shell ----------
# cap-bench.apk carries every story in its run.json; this job's copy is re-signed with its own story alone.
BT="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
W="$(mktemp -d)"
mkdir -p "$W/assets/public"
unzip -p cap-bench.apk assets/public/run.json | node -e '
  const run = JSON.parse(require("fs").readFileSync(0, "utf8"));
  run.stories = run.stories.filter((s) => s.name === process.argv[1]);
  if (!run.stories.length) throw new Error("no story " + process.argv[1] + " in run.json");
  console.log(JSON.stringify(run));' "$PART" > "$W/assets/public/run.json"
cp cap-bench.apk "$W/story.apk"
(cd "$W" && zip -q story.apk assets/public/run.json)
"$BT/zipalign" -f 4 "$W/story.apk" "$W/aligned.apk"
keytool -genkeypair -keystore "$W/debug.keystore" -storepass android -keypass android -alias lab -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=endou lab" >/dev/null 2>&1
"$BT/apksigner" sign --ks "$W/debug.keystore" --ks-pass pass:android --key-pass pass:android --out cap-bench.apk "$W/aligned.apk"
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
