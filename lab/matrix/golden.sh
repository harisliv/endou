#!/usr/bin/env bash
# Renders the golden set: Remotion's stills for every case in lab/matrix/golden/cases.txt, packed into
# lab/matrix/golden/<name>-<length>s/<frame>.png, with the map tiles they used in lab/matrix/golden/tiles.
#
#   lab/matrix/golden.sh <out dir> <port> [name…]
#   GOLDEN_ENGINE=ours lab/matrix/golden.sh <out dir> <port> <name…>
#
# Remotion runs only where it still is: on a commit before the switch to our engine (lab/matrix/golden/README.md
# names it and says what to copy over). GOLDEN_ENGINE=ours renders the named cases on our engine instead, on the
# current tree: only for a look change the owner has approved, since the new frames become what every later check
# holds the story to. Remotion loads the themes' Google fonts and the tiles come from OpenFreeMap, so it
# needs the network; the tiles are recorded as they arrive (server.mjs --tiles --record-tiles) and replayed from then
# on, so the golden frames and every later check draw the same streets. With names, only those cases are rendered.
# It writes into lab/matrix/golden in the repository.
set -euo pipefail

if [ $# -lt 2 ]; then
  echo "usage: lab/matrix/golden.sh <out dir> <port> [name…]" >&2
  exit 2
fi
mkdir -p "$1"
OUT=$(cd "$1" && pwd)
PORT=$2
shift 2
ONLY=" $* "
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
GOLDEN="$ROOT/lab/matrix/golden"
ENGINE=${GOLDEN_ENGINE:-remotion}
HS=${HEADLESS_SHELL:-"$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell"}
[ -x "$HS" ] || { echo "No headless shell at $HS (set HEADLESS_SHELL)" >&2; exit 1; }

cd "$ROOT"
[ -n "${SKIP_BUILD:-}" ] && [ -d "$OUT/dist" ] || (cd apps/bench && pnpm exec vp build --outDir "$OUT/dist" --emptyOutDir --logLevel warn)

node lab/matrix/server.mjs --root "$OUT/dist" --out "$OUT" --port "$PORT" --tiles "$GOLDEN/tiles" --record-tiles > "$OUT/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do
  curl -sf -o /dev/null "http://localhost:$PORT/index.html" && break
  sleep 0.2
done

STATUS=0
while read -r NAME LENGTHS QUERY; do
  case "$NAME" in '' | '#'*) continue ;; esac
  [ "$ONLY" != "  " ] && [[ "$ONLY" != *" $NAME "* ]] && continue
  for LENGTH in ${LENGTHS//,/ }; do
    LABEL="$NAME-${LENGTH}s"
    FRAMES=$(node lab/matrix/golden.mjs frames "$LENGTH")
    rm -rf "$OUT/frames/$LABEL" "$GOLDEN/$LABEL"
    [ -f "$OUT/results.jsonl" ] && grep -v "\"label\":\"$LABEL\"" "$OUT/results.jsonl" > "$OUT/results.tmp" || true
    [ -f "$OUT/results.tmp" ] && mv "$OUT/results.tmp" "$OUT/results.jsonl"
    Q="engines=$ENGINE&tests=stills&length=$LENGTH&frames=$FRAMES&tilejson=http://localhost:$PORT/tiles/planet&${QUERY// /%20}"
    node lab/matrix/run.mjs --label "$LABEL" --out "$OUT" --port "$PORT" --timeout 300 --query "$Q" -- \
      "$HS" ${HEADLESS_FLAGS:-} --user-data-dir="$OUT/browser-profile-$PORT" --remote-debugging-port=$((PORT + 10000)) \
      --hide-scrollbars --autoplay-policy=no-user-gesture-required "{url}" < /dev/null 2>&1 | grep -E "^\[$LABEL\]" || true
    node -e '
const fs = require("fs");
const [file, label] = process.argv.slice(1);
const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.label === label) : [];
for (const m of lines.filter((m) => m.id === "page-error")) console.log("page error:", m.message, m.source ?? "");
for (const m of lines.filter((m) => m.id === "result" && m.ok === false)) console.log(`${m.engine} ${m.test} FAILED:`, m.error ?? "");
' "$OUT/results.jsonl" "$LABEL"
    echo "== $LABEL"
    node lab/matrix/golden.mjs pack "$OUT/frames/$LABEL" "$GOLDEN/$LABEL" "$ENGINE" || STATUS=1
  done
done < "$GOLDEN/cases.txt"

kill $SERVER 2>/dev/null || true
wait $SERVER 2>/dev/null || true
trap - EXIT
du -sh "$GOLDEN"
exit $STATUS
