#!/usr/bin/env bash
# The real Capacitor app (apps/mobile) on the iOS simulator, next to the bare shells in macos.sh:
#   1. the app, built from a preview build of apps/web, opens on endou://<domain>/?demo and plays the demo story;
#   2. /native-lab signs in, restores the session on a fresh launch, signs out, and opens Connect Strava (custom
#      scheme, then the https universal link) against lab/capacitor/mock-oauth.mjs, calls the RevenueCat plugin,
#      and shows the Premium sheet with the pretend store (?premium-test);
#   3. the same app shell with the engine bench (apps/bench/dist) in place of the web app runs the bench.
# STORIES="name name" runs only those in 3 (one shard of the matrix), and APP_CHECKS=0 skips 1 and 2.
# Needs `pnpm install`, apps/web/dist (VITE_VERCEL_ENV=preview) and apps/bench/dist. Locally: UDID=<device> OUT=out.
set -u
OUT="${OUT:-out}"
OUT="$(mkdir -p "$OUT" && cd "$OUT" && pwd)"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DD="${DD:-$ROOT/build/cap-ios}"
DOMAIN="$(node -p "require('$ROOT/apps/web/site.json').domain")"
STORIES_FILE="${STORIES_FILE:-$ROOT/lab/matrix/ci/stories.txt}" . "$ROOT/lab/matrix/ci/stories.sh"
MOCK=http://localhost:8790
TESTS="${TESTS:-encoders,startup,export,playback,stills,preview}"
log() { echo "[capacitor-ios] $*" | tee -a "$OUT/capacitor-ios.txt"; }

if [ -z "${UDID:-}" ]; then
  UDID=$(xcrun simctl list devices available -j | node -e "
    const d = JSON.parse(require('fs').readFileSync(0, 'utf8')).devices;
    const ios = Object.keys(d).filter((k) => /iOS-(\d+)/.test(k)).sort((a, b) => parseFloat(b.match(/iOS-([\d-]+)/)[1].replace('-', '.')) - parseFloat(a.match(/iOS-([\d-]+)/)[1].replace('-', '.')));
    for (const k of ios) {
      if (parseInt(k.match(/iOS-(\d+)/)[1], 10) < 26) continue;
      const phones = d[k].filter((x) => /^iPhone/.test(x.name));
      const pick = phones.find((x) => /^iPhone 17$/.test(x.name)) || phones.find((x) => /^iPhone 1[67]/.test(x.name)) || phones[0];
      if (pick) { console.error('simulator: ' + pick.name + ' on ' + k); console.log(pick.udid); break; }
    }" 2>>"$OUT/capacitor-ios.txt")
fi
[ -z "$UDID" ] && { log "no iOS 26+ simulator"; exit 0; }
xcrun simctl boot "$UDID" 2>/dev/null
open -a Simulator 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b | tail -1

# Builds the app shell around one static build; the .app lands in $DD.
build() {
  (cd "$ROOT/apps/mobile" && ENDOU_WEB_DIR="$1" ENDOU_CAP_TEST=1 pnpm exec cap sync ios) >>"$OUT/capacitor-ios-build.txt" 2>&1 &&
    xcodebuild -project "$ROOT/apps/mobile/ios/App/App.xcodeproj" -scheme App -configuration Debug \
      -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DD" build -quiet \
      >>"$OUT/capacitor-ios-build.txt" 2>&1
}
APP="$DD/Build/Products/Debug-iphonesimulator/App.app"
launch() { xcrun simctl terminate "$UDID" app.endou 2>/dev/null; SIMCTL_CHILD_ENDOU_LINK="$1" xcrun simctl launch "$UDID" app.endou; }
# Waits up to $3 seconds for a line matching $2 in file $1.
wait_for() {
  for _ in $(seq 1 "$3"); do grep -q "$2" "$1" 2>/dev/null && return 0; sleep 1; done
  return 1
}
record() { # record <file> <seconds>
  xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$1" >/dev/null 2>&1 &
  local pid=$!
  sleep "$2"
  kill -INT "$pid" 2>/dev/null
  # recordVideo does not always stop on SIGINT, and a bare wait would hang the job.
  for _ in $(seq 15); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  kill -9 "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
}

node "$ROOT/lab/capacitor/mock-oauth.mjs" --out "$OUT" >"$OUT/mock-oauth.log" 2>&1 &
MOCK_PID=$!

# ---------- 1 and 2: the app ----------
if [ "${APP_CHECKS:-1}" = 0 ]; then
  log "the app's own checks run in another shard"
elif build ../web/dist && xcrun simctl install "$UDID" "$APP"; then
  log "app built and installed ($(du -sh "$APP" | cut -f1))"
  launch "endou://$DOMAIN/?demo"
  sleep 20
  record "$OUT/ios-capacitor-demo.mp4" 5
  xcrun simctl io "$UDID" screenshot "$OUT/ios-capacitor-demo.png" >/dev/null 2>&1

  lab() { # lab <step> <seconds>
    launch "endou://$DOMAIN/native-lab?step=$1&mock=$MOCK"
    if wait_for "$OUT/native-lab.jsonl" "\"step\":\"$1\"" "$2"; then log "native-lab $1: reported"; else log "native-lab $1: NO REPORT in $2 s"; fi
    sleep 2
    xcrun simctl io "$UDID" screenshot "$OUT/ios-capacitor-lab-$1.png" >/dev/null 2>&1
  }
  lab signin 60
  lab restore 30
  lab strava 60
  lab strava-https 45
  # Payments: the RevenueCat plugin answers over the bridge, and the Premium sheet with the pretend store.
  lab premium 45
  launch "endou://$DOMAIN/?demo&premium-test&premium-sheet"
  sleep 15
  xcrun simctl io "$UDID" screenshot "$OUT/ios-capacitor-premium.png" >/dev/null 2>&1
  grep -h '"test"' "$OUT/native-lab.jsonl" | tee -a "$OUT/capacitor-ios.txt"
else
  log "the app did not build or install (capacitor-ios-build.txt)"
fi

# ---------- 3: the engine bench in the same shell ----------
# Each story runs as ios-capacitor~<story>, one after another (lab/capacitor/run-json.mjs).
(cd "$ROOT" && node lab/capacitor/run-json.mjs "auto=1&label=ios-capacitor&server=http://localhost:8799&tests=$TESTS&preview=8&limit=60") >"$ROOT/apps/bench/dist/run.json"
node "$ROOT/lab/matrix/server.mjs" --root "$ROOT/apps/bench/dist" --out "$OUT" &
SERVER=$!
sleep 2
xcrun simctl uninstall "$UDID" app.endou 2>/dev/null
if build ../bench/dist && xcrun simctl install "$UDID" "$APP"; then
  log "bench shell built and installed"
  # A clip of the bench's live preview, which starts after the stills.
  (wait_for "$OUT/results.jsonl" "\"label\":\"ios-capacitor~${STORY_NAMES[0]}\".*\"test\":\"stills\"" 900 && record "$OUT/ios-capacitor-bench.mp4" 6) &
  CLIP=$!
  for i in "${!STORY_NAMES[@]}"; do
    LAUNCH=()
    [ "$i" = 0 ] && LAUNCH=(-- xcrun simctl launch "$UDID" app.endou)
    node "$ROOT/lab/matrix/run.mjs" --label "ios-capacitor~${STORY_NAMES[$i]}" --out "$OUT" --timeout 600 --match 'App$|com\.apple\.WebKit' ${LAUNCH[@]+"${LAUNCH[@]}"} # macOS bash 3.2: an empty array is unbound under set -u
  done
  kill "$CLIP" 2>/dev/null
  xcrun simctl io "$UDID" screenshot "$OUT/ios-capacitor-bench.png" >/dev/null 2>&1
else
  log "the bench shell did not build or install (capacitor-ios-build.txt)"
fi
rm -f "$ROOT/apps/bench/dist/run.json"
xcrun simctl terminate "$UDID" app.endou 2>/dev/null
kill "$SERVER" "$MOCK_PID" 2>/dev/null
exit 0
