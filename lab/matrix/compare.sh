#!/usr/bin/env bash
# Checks our engine against the golden set: every case in lab/matrix/golden/cases.txt rendered on our engine in a
# headless Chromium, frame by frame, against the frames Remotion drew before the switch (lab/matrix/golden/), with
# the diff numbers per frame and a side-by-side PNG of each (lab/matrix/golden.mjs has the check, compare.mjs the
# tolerance).
#
#   lab/matrix/compare.sh <out dir> <port> [name…]
#
#   out dir      where this run builds and writes: <out>/dist (the bench), <out>/frames/<label>/ (our stills),
#                <out>/compare/<label>/side-NNN.png (golden | ours | differences in red) and compare.json.
#   port         a free port for the static server (several runs at once need different ports)
#   name…        only these cases (the first word of a line in cases.txt); default every case
#
# Labels are <name>-<length>s. The map stories replay the tiles recorded with the golden set (server.mjs --tiles),
# so nothing here needs the network. SKIP_BUILD=1 reuses <out>/dist from an earlier run.
# HEADLESS_SHELL overrides the browser (default: Playwright's chrome-headless-shell); HEADLESS_FLAGS adds flags to
# it (a full Chrome needs --headless=new, and --no-sandbox on CI), split on spaces.
set -euo pipefail

if [ $# -lt 2 ]; then
  echo "usage: lab/matrix/compare.sh <out dir> <port> [name…]" >&2
  exit 2
fi
mkdir -p "$1"
OUT=$(cd "$1" && pwd)
PORT=$2
shift 2
ONLY=" $* "
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
GOLDEN="$ROOT/lab/matrix/golden"
HS=${HEADLESS_SHELL:-"$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell"}
[ -x "$HS" ] || { echo "No headless shell at $HS (set HEADLESS_SHELL)" >&2; exit 1; }

cd "$ROOT"
[ -n "${SKIP_BUILD:-}" ] && [ -d "$OUT/dist" ] || (cd apps/bench && pnpm exec vp build --outDir "$OUT/dist" --emptyOutDir --logLevel warn)

node lab/matrix/server.mjs --root "$OUT/dist" --out "$OUT" --port "$PORT" --tiles "$GOLDEN/tiles" > "$OUT/server.log" 2>&1 &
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
    echo "== $LABEL"
    FRAMES=$(node lab/matrix/golden.mjs frames "$LENGTH")
    rm -rf "$OUT/frames/$LABEL" "$OUT/compare/$LABEL"
    # run.mjs stops at the first "done" for the label, so earlier results for it must go.
    [ -f "$OUT/results.jsonl" ] && grep -v "\"label\":\"$LABEL\"" "$OUT/results.jsonl" > "$OUT/results.tmp" || true
    [ -f "$OUT/results.tmp" ] && mv "$OUT/results.tmp" "$OUT/results.jsonl"
    Q="engines=ours&tests=checks,stills&length=$LENGTH&frames=$FRAMES&tilejson=http://localhost:$PORT/tiles/planet&${QUERY// /%20}"
    node lab/matrix/run.mjs --label "$LABEL" --out "$OUT" --port "$PORT" --timeout 300 --query "$Q" -- \
      "$HS" ${HEADLESS_FLAGS:-} --user-data-dir="$OUT/browser-profile-$PORT" --remote-debugging-port=$((PORT + 10000)) \
      --hide-scrollbars --autoplay-policy=no-user-gesture-required "{url}" < /dev/null 2>&1 | grep -E "^\[$LABEL\]" || true
    # What the page reported: errors and the shell checks.
    node -e '
const fs = require("fs");
const [file, label] = process.argv.slice(1);
const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.label === label) : [];
for (const m of lines.filter((m) => m.id === "page-error")) console.log("page error:", m.message, m.source ?? "");
for (const m of lines.filter((m) => m.id === "result" && m.ok === false)) console.log(`${m.engine} ${m.test} FAILED:`, m.error ?? (m.problems ?? []).join("; "), ...(m.examples ?? []));
const c = lines.find((m) => m.id === "result" && m.test === "checks");
if (c) console.log(`shell checks: ${c.ok ? "ok" : "FAILED"}`);
else console.log("shell checks: FAILED (no result)");
if (!c || !c.ok) process.exit(1);
' "$OUT/results.jsonl" "$LABEL" || STATUS=1
    mkdir -p "$OUT/compare/$LABEL"
    node lab/matrix/golden.mjs check "$GOLDEN/$LABEL" "$OUT/frames/$LABEL" "$OUT/compare/$LABEL" \
      --json "$OUT/compare/$LABEL/compare.json" || STATUS=1
  done
done < "$GOLDEN/cases.txt"

kill $SERVER 2>/dev/null || true
wait $SERVER 2>/dev/null || true
trap - EXIT
echo "Side-by-side images: $OUT/compare/<label>/side-NNN.png (golden | ours | differences in red)"
exit $STATUS
