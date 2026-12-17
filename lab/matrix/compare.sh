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
#
# The browser must be the one the golden set was drawn in: Playwright's chrome-headless-shell 1255 (Chrome
# 159.0.8154.6, from playwright-core 1.65.1) on macOS on Apple silicon. Text antialiasing differs between browsers
# and between macOS and Linux, and large or dense text adds up to clusters of differing blocks, so another browser
# fails frames that are right. HEADLESS_SHELL overrides it (HEADLESS_FLAGS adds flags, split on spaces) for trying
# another browser, never for the check.
#
# Exit status 1 when any frame fails, a shell check fails or a step times out. Every step of a label runs under a
# time limit, so a step that hangs is killed, named in the log and counted as a failure, and the next label runs.
# <out>/failures.txt lists the failing labels and <out>/summary.md is the summary for a CI job; a failing label's
# full-size stills are copied next to its side-by-side images (<out>/compare/<label>/ours-NNN.png).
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
echo "Browser: $("$HS" --version 2>/dev/null || echo "$HS") on $(uname -sm)"

# limit <seconds> <command…>: the command, killed by SIGALRM (exit status 142) if it runs longer.
limit() {
  local secs=$1
  shift
  perl -e 'alarm shift @ARGV; exec @ARGV or die "exec $ARGV[0]: $!\n"' "$secs" "$@"
}
stamp() { date -u +%H:%M:%S; }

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
LABELS=0
FRAMES_ALL=0
FRAMES_FAILED=0
: > "$OUT/failures.txt"
# fail <label> <what>: the label failed; <out>/failures.txt says how.
fail() {
  STATUS=1
  printf '%s\t%s\n' "$1" "$2" >> "$OUT/failures.txt"
}
while read -r NAME LENGTHS QUERY; do
  case "$NAME" in '' | '#'*) continue ;; esac
  [ "$ONLY" != "  " ] && [[ "$ONLY" != *" $NAME "* ]] && continue
  for LENGTH in ${LENGTHS//,/ }; do
    LABEL="$NAME-${LENGTH}s"
    LABELS=$((LABELS + 1))
    echo "== $LABEL ($(stamp))"
    FRAMES=$(limit 30 node lab/matrix/golden.mjs frames "$LENGTH")
    rm -rf "$OUT/frames/$LABEL" "$OUT/compare/$LABEL"
    # run.mjs stops at the first "done" for the label, so earlier results for it must go.
    [ -f "$OUT/results.jsonl" ] && grep -v "\"label\":\"$LABEL\"" "$OUT/results.jsonl" > "$OUT/results.tmp" || true
    [ -f "$OUT/results.tmp" ] && mv "$OUT/results.tmp" "$OUT/results.jsonl"
    Q="engines=ours&tests=checks,stills&length=$LENGTH&frames=$FRAMES&tilejson=http://localhost:$PORT/tiles/planet&${QUERY// /%20}"
    # The browser writes to its own log, in its own process group that run.mjs kills whole when the label is done
    # (a helper process left over from one label once held the log pipe open and stalled the run), with a fresh
    # profile per label. run.mjs gives up on the page after 120 s; the limit is for run.mjs itself.
    rc=0
    limit 180 node lab/matrix/run.mjs --label "$LABEL" --out "$OUT" --port "$PORT" --timeout 120 --query "$Q" \
      --browser-log "$OUT/browser.log" -- \
      "$HS" ${HEADLESS_FLAGS:-} --user-data-dir="$OUT/browser-profile-$PORT/$LABEL" \
      --remote-debugging-port=$((PORT + 10000)) --hide-scrollbars --autoplay-policy=no-user-gesture-required \
      "{url}" < /dev/null || rc=$?
    rm -rf "$OUT/browser-profile-$PORT/$LABEL"
    if [ $rc -ne 0 ]; then
      echo "[$LABEL] run.mjs TIMED OUT or failed (exit $rc) at $(stamp)"
      fail "$LABEL" "the bench run did not end (exit $rc)"
    fi
    # What the page reported: errors and the shell checks.
    rc=0
    limit 30 node -e '
const fs = require("fs");
const [file, label] = process.argv.slice(1);
const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.label === label) : [];
for (const m of lines.filter((m) => m.id === "page-error")) console.log("page error:", m.message, m.source ?? "");
for (const m of lines.filter((m) => m.id === "result" && m.ok === false)) console.log(`${m.engine} ${m.test} FAILED:`, m.error ?? (m.problems ?? []).join("; "), ...(m.examples ?? []));
const c = lines.find((m) => m.id === "result" && m.test === "checks");
if (c) console.log(`shell checks: ${c.ok ? "ok" : "FAILED"}`);
else console.log("shell checks: FAILED (no result)");
if (!c || !c.ok) process.exit(1);
' "$OUT/results.jsonl" "$LABEL" || rc=$?
    if [ $rc -ne 0 ]; then fail "$LABEL" "shell checks failed or never reported (exit $rc)"; fi
    mkdir -p "$OUT/compare/$LABEL"
    rc=0
    CHECK=$(limit 60 node lab/matrix/golden.mjs check "$GOLDEN/$LABEL" "$OUT/frames/$LABEL" "$OUT/compare/$LABEL" \
      --json "$OUT/compare/$LABEL/compare.json") || rc=$?
    echo "$CHECK"
    FRAMES_ALL=$((FRAMES_ALL + $(grep -c '^frame' <<< "$CHECK" || true)))
    BAD=$(grep '^frame' <<< "$CHECK" | grep -v ': ok ' | sed -E 's/^frame +([0-9]+): .*/\1/' | tr '\n' ' ' || true)
    FRAMES_FAILED=$((FRAMES_FAILED + $(wc -w <<< "$BAD")))
    if [ $rc -ne 0 ]; then
      if [ -n "$BAD" ]; then
        N=$(wc -w <<< "$BAD" | tr -d ' ')
        fail "$LABEL" "$( [ "$N" -eq 1 ] && echo frame || echo frames) ${BAD% } $( [ "$N" -eq 1 ] && echo differs || echo differ) from the golden set"
      else
        fail "$LABEL" "the golden check did not end (exit $rc)"
      fi
      for f in "$OUT/frames/$LABEL"/ours-still-*.png; do
        [ -f "$f" ] && cp "$f" "$OUT/compare/$LABEL/ours-${f##*-}"
      done
    fi
  done
done < "$GOLDEN/cases.txt"

kill $SERVER 2>/dev/null || true
wait $SERVER 2>/dev/null || true
trap - EXIT
FAILED_LABELS=$(cut -f1 "$OUT/failures.txt" | sort -u | grep -c . || true)
{
  echo '### Ours against the golden set'
  echo
  echo "Browser: $("$HS" --version 2>/dev/null || echo "$HS") on $(uname -sm)"
  echo
  if [ "$STATUS" -eq 0 ]; then
    echo "**Every frame matches:** $FRAMES_ALL frames in $LABELS labels."
  else
    echo "**Failed:** $FRAMES_FAILED of $FRAMES_ALL frames differ; $FAILED_LABELS of $LABELS labels fail."
    echo
    echo '| label | what failed |'
    echo '| --- | --- |'
    awk -F '\t' '{ print "| " $1 " | " $2 " |" }' "$OUT/failures.txt"
    echo
    echo 'The side-by-side images (golden | ours | differences in red) and the failing labels'"'"' stills are in the `compare` artifact.'
  fi
} > "$OUT/summary.md"
echo "== $( [ "$STATUS" -eq 0 ] && echo "ok: every frame matches ($FRAMES_ALL frames, $LABELS labels)" || echo "FAILED: $FRAMES_FAILED of $FRAMES_ALL frames differ, $FAILED_LABELS of $LABELS labels fail")"
if [ -s "$OUT/failures.txt" ]; then sed 's/^/   /' "$OUT/failures.txt"; fi
echo "Side-by-side images: $OUT/compare/<label>/side-NNN.png (golden | ours | differences in red)"
exit $STATUS
