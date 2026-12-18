#!/usr/bin/env bash
# macOS runner: the web app check in Safari.
set -u
OUT=out
mkdir -p "$OUT"
sw_vers | tee "$OUT/macos-setup.txt"
defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString | tee -a "$OUT/macos-setup.txt"

node lab/app-check/server.mjs --root dist --out "$OUT" --spa &
SERVER=$!
sleep 2
node lab/app-check/run.mjs --out "$OUT" --timeout 180 --path __probe.html --label mac-safari --match 'Safari|com\.apple\.WebKit' -- open -a Safari "{url}"
osascript -e 'quit app "Safari"' 2>/dev/null || pkill -x Safari || true

kill $SERVER 2>/dev/null || true
node lab/app-check/summary.mjs "$OUT" mac-safari
