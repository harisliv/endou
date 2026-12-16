#!/usr/bin/env bash
# Renders one ported story on our engine and on Remotion in a headless Chromium, frame by frame, and compares
# them: the diff numbers per frame and a side-by-side PNG of each (lab/matrix/compare.mjs has the tolerance).
#
#   lab/matrix/compare.sh <story> <out dir> <port> [bench query]
#
#   story        a key of apps/bench/src/stories.ts, e.g. lapTrack
#   out dir      where this run builds and writes: <out>/dist (the bench), <out>/frames/<label>/ (the stills),
#                <out>/compare/<label>/side-NNN.png and compare.json. Use your own folder per run.
#   port         a free port for the static server (several runs at once need different ports)
#   bench query  optional: theme=, demo=, effects=, weather=1, frames= (apps/bench/src/story.ts)
#
# LENGTHS=30,20,15,10,5 runs each length (default 30); each is labelled <story>-<length>s.
# THEMES=track-paper,track-stadium runs each length in each of these themes (theme= in the query), labelled
# <story>-<theme>-<length>s; THEMES=all runs every theme of the story's family. One build serves them all.
# SKIP_BUILD=1 reuses <out>/dist from an earlier run.
# HEADLESS_SHELL overrides the browser (default: Playwright's chrome-headless-shell, as stills.sh); HEADLESS_FLAGS
# adds flags to it (a full Chrome needs --headless=new, and --no-sandbox on CI), split on spaces, so a flag whose
# value has spaces (--host-resolver-rules) cannot go through it: call lab/matrix/run.mjs directly for that.
# Remotion's side loads the theme's Google fonts, so the machine needs the network.
set -euo pipefail

if [ $# -lt 3 ]; then
  echo "usage: lab/matrix/compare.sh <story> <out dir> <port> [bench query]" >&2
  exit 2
fi
STORY=$1
PORT=$3
EXTRA=${4:-}
LENGTHS=${LENGTHS:-30}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$2"
OUT=$(cd "$2" && pwd)
HS=${HEADLESS_SHELL:-"$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell"}
[ -x "$HS" ] || { echo "No headless shell at $HS (set HEADLESS_SHELL)" >&2; exit 1; }

cd "$ROOT"
[ -n "${SKIP_BUILD:-}" ] && [ -d "$OUT/dist" ] || (cd apps/bench && pnpm exec vp build --outDir "$OUT/dist" --emptyOutDir --logLevel warn)
if [ "${THEMES:-}" = all ]; then
  THEMES=$(node --experimental-strip-types --no-warnings -e '
const { STORIES } = await import(process.argv[1] + "/apps/bench/src/stories.ts");
const { THEMES } = await import(process.argv[1] + "/packages/core/src/story/themes.ts");
console.log(THEMES[STORIES[process.argv[2]].family].map((t) => t.id).join(","));' "$ROOT" "$STORY")
fi

node lab/matrix/server.mjs --root "$OUT/dist" --out "$OUT" --port "$PORT" > "$OUT/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do
  curl -sf -o /dev/null "http://localhost:$PORT/index.html" && break
  sleep 0.2
done

THEMES=${THEMES:-_}
STATUS=0
for THEME in ${THEMES//,/ }; do
for LENGTH in ${LENGTHS//,/ }; do
  LABEL="$STORY-${LENGTH}s"
  [ "$THEME" != _ ] && LABEL="$STORY-$THEME-${LENGTH}s"
  rm -rf "$OUT/frames/$LABEL" "$OUT/compare/$LABEL"
  # run.mjs stops at the first "done" for the label, so earlier results for it must go.
  [ -f "$OUT/results.jsonl" ] && grep -v "\"label\":\"$LABEL\"" "$OUT/results.jsonl" > "$OUT/results.tmp" || true
  [ -f "$OUT/results.tmp" ] && mv "$OUT/results.tmp" "$OUT/results.jsonl"
  QUERY="engines=ours,remotion&tests=checks,stills&story=$STORY&length=$LENGTH${EXTRA:+&$EXTRA}"
  [ "$THEME" != _ ] && QUERY="$QUERY&theme=$THEME"
  node lab/matrix/run.mjs --label "$LABEL" --out "$OUT" --port "$PORT" --timeout 300 --query "$QUERY" -- \
    "$HS" ${HEADLESS_FLAGS:-} --user-data-dir="$OUT/browser-profile-$PORT" --remote-debugging-port=$((PORT + 10000)) \
    --hide-scrollbars --autoplay-policy=no-user-gesture-required "{url}" 2>&1 | grep -E "^\[$LABEL\]" || true
  # What the page reported: errors and the shell checks.
  node -e '
const fs = require("fs");
const [file, label] = process.argv.slice(1);
const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.label === label) : [];
for (const m of lines.filter((m) => m.id === "page-error")) console.log("page error:", m.message, m.source ?? "");
for (const m of lines.filter((m) => m.id === "result" && m.ok === false)) console.log(`${m.engine} ${m.test} FAILED:`, m.error ?? (m.problems ?? []).join("; "), ...(m.examples ?? []));
const c = lines.find((m) => m.id === "result" && m.test === "checks");
if (c) console.log(`shell checks: ${c.ok ? "ok" : "FAILED"}`);
' "$OUT/results.jsonl" "$LABEL"
  echo "== $LABEL"
  node lab/matrix/compare.mjs "$OUT/frames/$LABEL" "$OUT/compare/$LABEL" --json "$OUT/compare/$LABEL/compare.json" || STATUS=1
done
done

kill $SERVER 2>/dev/null || true
wait $SERVER 2>/dev/null || true
trap - EXIT
echo "Side-by-side images: $OUT/compare/<label>/side-NNN.png (Remotion | ours | differences in red)"
exit $STATUS
