#!/usr/bin/env bash
# Renders stills of one design direction (packages/engine/src/stories/directions/<slug>.ts) through the
# engine in a headless Chromium, and prints where the PNGs are.
#
#   lab/matrix/stills.sh <slug> <out dir> <port> [frames]
#
#   slug      the direction's file name without .ts
#   out dir   where this run builds and writes: <out>/dist (the app), <out>/frames/<slug>/<slug>-still-NNN.png,
#             <out>/results.jsonl. Use your own folder: several runs at once must not share one.
#   port      a free port for the static server, different for each run at the same time (e.g. 8821, 8822, 8823)
#   frames    optional, e.g. 120,450,899; by default the module's MID_FRAME and 899
#
# HEADLESS_SHELL overrides the browser (default: Playwright's chrome-headless-shell; the full Chrome for
# Testing hangs headless on this Mac).
set -euo pipefail

if [ $# -lt 3 ]; then
  echo "usage: lab/matrix/stills.sh <slug> <out dir> <port> [frames]" >&2
  exit 2
fi
SLUG=$1
PORT=$3
FRAMES=${4:-}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$2"
OUT=$(cd "$2" && pwd)
HS=${HEADLESS_SHELL:-"$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell"}
[ -x "$HS" ] || { echo "No headless shell at $HS (set HEADLESS_SHELL)" >&2; exit 1; }
[ -f "$ROOT/packages/engine/src/stories/directions/$SLUG.ts" ] || { echo "No direction packages/engine/src/stories/directions/$SLUG.ts" >&2; exit 1; }

cd "$ROOT"
# A fresh build of this run's own copy, so a build elsewhere never changes what this run serves.
(cd apps/directions && pnpm exec vp build --outDir "$OUT/dist" --emptyOutDir --logLevel warn)

# run.mjs stops at the first "done" for the label, so earlier results must go.
rm -rf "$OUT/frames/$SLUG" "$OUT/results.jsonl"

node lab/matrix/server.mjs --root "$OUT/dist" --out "$OUT" --port "$PORT" > "$OUT/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do
  curl -sf -o /dev/null "http://localhost:$PORT/index.html" && break
  sleep 0.2
done

QUERY="dir=$SLUG"
[ -n "$FRAMES" ] && QUERY="$QUERY&frames=$FRAMES"
node lab/matrix/run.mjs --label "$SLUG" --out "$OUT" --port "$PORT" --timeout 120 --query "$QUERY" -- \
  "$HS" --user-data-dir="$OUT/browser-profile-$PORT" --remote-debugging-port=$((PORT + 10000)) --hide-scrollbars "{url}" \
  2>&1 | grep -E "^\[$SLUG\]" || true

kill $SERVER 2>/dev/null || true
wait $SERVER 2>/dev/null || true
trap - EXIT

# What the page reported, then the stills.
node -e '
const fs = require("fs");
const [file, slug] = process.argv.slice(1);
if (!fs.existsSync(file)) { console.log("No results: the page never reported (see " + file.replace(/results.jsonl$/, "server.log") + ")"); process.exit(1); }
const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
for (const m of lines.filter((m) => m.id === "page-error")) console.log("page error:", m.message, m.source ?? "");
const r = lines.find((m) => m.id === "result" && m.engine === slug);
if (!r) { console.log("No result message."); process.exit(1); }
if (r.error) { console.log("FAILED:", r.error); if (r.stack) console.log(r.stack); process.exit(1); }
console.log(r.ok ? "ok" : "PROBLEMS:\n  " + r.problems.join("\n  "));
console.log("faces (browser width vs ours):", Object.entries(r.faces).map(([id, f]) => `${id} ${f.loaded ? (f.widthError * 100).toFixed(2) + "%" : "NOT LOADED"}`).join(", "));
console.log(`text: ${r.overflows} overflows, ${r.unboxed} without a box; ${r.nonFinite} non-finite numbers; draw list ${r.drawListMs} ms a frame; scene built in ${r.buildMs} ms`);
for (const e of r.examples) console.log("  " + e);
if (!r.ok) process.exitCode = 1;
' "$OUT/results.jsonl" "$SLUG" || STATUS=$?
ls -1 "$OUT/frames/$SLUG/"*.png 2>/dev/null || echo "No stills were written."
exit ${STATUS:-0}
