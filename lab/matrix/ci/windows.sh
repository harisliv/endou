#!/usr/bin/env bash
# Windows runner: Chrome, Edge and Firefox, one after another. Git Bash.
# GitHub's Windows runners are Windows Server, the nearest free stand-in for Windows 11. Server leaves out
# Media Foundation (Windows 11 has it), which Edge and Firefox use for H.264, so it is added first.
set -u
OUT=out
mkdir -p "$OUT" profiles
HERE="$(pwd -W)"
# tests goes last so one browser can add to it.
QUERY="preview=8&tests=${TESTS:-encoders,startup,checks,export,playback,stills,preview,fonts}"
. lab/matrix/ci/stories.sh

powershell -NoProfile -Command "(Get-CimInstance Win32_OperatingSystem).Caption; (Get-CimInstance Win32_VideoController).Name; try { Install-WindowsFeature Server-Media-Foundation | Format-List Success,RestartNeeded,ExitCode } catch { 'Media Foundation: ' + \$_.Exception.Message }" 2>&1 | tee "$OUT/windows-setup.txt"
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge" //v HideFirstRunExperience //t REG_DWORD //d 1 //f >/dev/null 2>&1 || true

node lab/matrix/server.mjs --root dist --out "$OUT" &
SERVER=$!
sleep 2

CHROME="C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
EDGE="C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
FIREFOX="C:\\Program Files\\Mozilla Firefox\\firefox.exe"
FLAGS="--no-first-run --no-default-browser-check --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --enable-precise-memory-info --start-maximized"

for i in "${!STORY_NAMES[@]}"; do
  S=${STORY_NAMES[$i]}
  Q="${STORY_QUERIES[$i]}&$QUERY"
  node lab/matrix/run.mjs --label "win-chrome~$S" --out "$OUT" --timeout 600 --match '^chrome$' --query "$Q" -- "$CHROME" "--user-data-dir=$HERE\\profiles\\chrome" $FLAGS "{url}"
  taskkill //F //IM chrome.exe //T >/dev/null 2>&1 || true

  node lab/matrix/run.mjs --label "win-edge~$S" --out "$OUT" --timeout 600 --match '^msedge$' --query "$Q" -- "$EDGE" "--user-data-dir=$HERE\\profiles\\edge" $FLAGS "{url}"
  taskkill //F //IM msedge.exe //T >/dev/null 2>&1 || true

  mkdir -p profiles/firefox
  cp lab/matrix/ci/firefox-user.js profiles/firefox/user.js
  node lab/matrix/run.mjs --label "win-firefox~$S" --out "$OUT" --timeout 600 --match '^firefox$' --query "$Q,upload" -- "$FIREFOX" -no-remote -profile "$HERE\\profiles\\firefox" "{url}"
  taskkill //F //IM firefox.exe //T >/dev/null 2>&1 || true
done

kill $SERVER 2>/dev/null || true
exit 0
