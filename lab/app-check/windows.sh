#!/usr/bin/env bash
# Windows runner (Git Bash): the web app check in Chrome, Edge and Firefox, one after another.
set -u
OUT=out
mkdir -p "$OUT" profiles
HERE="$(pwd -W)"
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge" //v HideFirstRunExperience //t REG_DWORD //d 1 //f >/dev/null 2>&1 || true

node lab/app-check/server.mjs --root dist --out "$OUT" --spa &
SERVER=$!
sleep 2
run() { node lab/app-check/run.mjs --out "$OUT" --timeout 180 --path __probe.html "$@"; }

FLAGS="--no-first-run --no-default-browser-check --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --start-maximized"
run --label win-chrome --match '^chrome$' -- "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" "--user-data-dir=$HERE\\profiles\\chrome" $FLAGS "{url}"
taskkill //F //IM chrome.exe //T >/dev/null 2>&1 || true
run --label win-edge --match '^msedge$' -- "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" "--user-data-dir=$HERE\\profiles\\edge" $FLAGS "{url}"
taskkill //F //IM msedge.exe //T >/dev/null 2>&1 || true
mkdir -p profiles/firefox
cp lab/app-check/firefox-user.js profiles/firefox/user.js
run --label win-firefox --match '^firefox$' -- "C:\\Program Files\\Mozilla Firefox\\firefox.exe" -no-remote -profile "$HERE\\profiles\\firefox" "{url}"
taskkill //F //IM firefox.exe //T >/dev/null 2>&1 || true

kill $SERVER 2>/dev/null || true
node lab/app-check/summary.mjs "$OUT" win-chrome win-edge win-firefox
