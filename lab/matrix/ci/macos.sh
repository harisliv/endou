#!/usr/bin/env bash
# macOS runner: Safari, Chrome and Firefox on the Mac, then the iOS simulator: Safari, and the bare
# WKWebView shell (lab/ios-shell) over http and over capacitor://, which is how Capacitor serves an app.
# Runs the stories named in STORIES (one shard of the matrix); unset runs all of stories.txt.
set -u
OUT=out
mkdir -p "$OUT" profiles
QUERY="tests=${TESTS:-encoders,startup,checks,export,playback,stills,preview,fonts}&preview=8"
. lab/matrix/ci/stories.sh
sw_vers | tee "$OUT/macos-setup.txt"
system_profiler SPDisplaysDataType 2>/dev/null | grep -E "Chipset|Metal|Vendor" | tee -a "$OUT/macos-setup.txt"

node lab/matrix/server.mjs --root dist --out "$OUT" &
SERVER=$!
sleep 2
# SQ is the story's own query (stories.sh), set by the loops below.
run() { node lab/matrix/run.mjs --out "$OUT" --timeout 480 --query "$SQ&$QUERY" "$@"; }

mkdir -p profiles/firefox
cp lab/matrix/ci/firefox-user.js profiles/firefox/user.js
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
FIREFOX="/Applications/Firefox.app/Contents/MacOS/firefox"
[ -x "$FIREFOX" ] || echo "Firefox is not installed on this runner" | tee -a "$OUT/macos-setup.txt"
for i in "${!STORY_NAMES[@]}"; do
S=${STORY_NAMES[$i]}
SQ=${STORY_QUERIES[$i]}
run --label "mac-safari~$S" --match 'Safari|com\.apple\.WebKit' -- open -a Safari "{url}"
osascript -e 'quit app "Safari"' 2>/dev/null || pkill -x Safari || true
sleep 2

run --label "mac-chrome~$S" --match 'Google Chrome' -- "$CHROME" "--user-data-dir=$PWD/profiles/chrome" --no-first-run --no-default-browser-check --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --enable-precise-memory-info "{url}"
pkill -f "Google Chrome" || true

if [ -x "$FIREFOX" ]; then
  run --label "mac-firefox~$S" --match 'firefox|plugin-container' -- "$FIREFOX" -no-remote -profile "$PWD/profiles/firefox" "{url}"
  pkill -f firefox || true
fi
done

# ----- iOS simulator -----
xcrun simctl list runtimes | tee -a "$OUT/macos-setup.txt"
UDID=$(xcrun simctl list devices available -j | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf8')).devices;
  const ios = Object.keys(d).filter((k) => /iOS-(\d+)/.test(k)).sort((a, b) => parseFloat(b.match(/iOS-([\d-]+)/)[1].replace('-', '.')) - parseFloat(a.match(/iOS-([\d-]+)/)[1].replace('-', '.')));
  for (const k of ios) {
    if (parseInt(k.match(/iOS-(\d+)/)[1], 10) < 26) continue;
    const phones = d[k].filter((x) => /^iPhone/.test(x.name));
    const pick = phones.find((x) => /^iPhone 17$/.test(x.name)) || phones.find((x) => /^iPhone 1[67]/.test(x.name)) || phones[0];
    if (pick) { console.error('simulator: ' + pick.name + ' on ' + k); console.log(pick.udid); break; }
  }" 2>>"$OUT/macos-setup.txt")
if [ -z "$UDID" ]; then
  echo "No iOS 26 simulator on this runner" | tee -a "$OUT/macos-setup.txt"
else
  # An export that stalls in the simulator stalls for good; one minute is enough to see it.
  QUERY="$QUERY&limit=60"
  xcrun simctl boot "$UDID"
  open -a Simulator
  xcrun simctl bootstatus "$UDID" -b | tail -1
  sleep 10

  for i in "${!STORY_NAMES[@]}"; do
    S=${STORY_NAMES[$i]}
    SQ=${STORY_QUERIES[$i]}
    run --label "ios-sim-safari~$S" --match 'MobileSafari|com\.apple\.WebKit' -- xcrun simctl openurl "$UDID" "{url}"
    xcrun simctl terminate "$UDID" com.apple.mobilesafari || true
  done

  APP="$PWD/build/Lab.app"
  mkdir -p "$APP/www"
  cp lab/ios-shell/Info.plist "$APP/"
  cp -R dist/. "$APP/www/"
  if xcrun -sdk iphonesimulator swiftc -parse-as-library -target arm64-apple-ios18.0-simulator -O lab/ios-shell/main.swift -o "$APP/Lab" && codesign -s - --force "$APP" && xcrun simctl install "$UDID" "$APP"; then
    for i in "${!STORY_NAMES[@]}"; do
      S=${STORY_NAMES[$i]}
      SQ=${STORY_QUERIES[$i]}
      run --label "ios-shell-http~$S" --match 'Lab$|com\.apple\.WebKit' -- xcrun simctl launch "$UDID" app.endou.enginelab "query=auto=1&label=ios-shell-http~$S&$SQ&$QUERY"
      xcrun simctl terminate "$UDID" app.endou.enginelab || true
      run --label "ios-shell-capacitor~$S" --match 'Lab$|com\.apple\.WebKit' -- xcrun simctl launch "$UDID" app.endou.enginelab scheme "query=auto=1&label=ios-shell-capacitor~$S&$SQ&$QUERY"
      xcrun simctl terminate "$UDID" app.endou.enginelab || true
    done
  else
    echo "The iOS shell did not build or install" | tee -a "$OUT/macos-setup.txt"
  fi
  xcrun simctl shutdown "$UDID" || true
fi

kill $SERVER 2>/dev/null || true
rm -rf "$OUT/videos"
exit 0
