#!/usr/bin/env bash
# BrowserStack Automate: the bench on the real phones in lab/matrix/ci/browserstack.txt.
# The free plan is a fixed number of device minutes in total, so edit the list before every run.
#
# The phones reach this runner through a Cloudflare quick tunnel: a public https URL, so the page is a
# secure context and has WebCodecs. (BrowserStack Local would serve it to iPhones as http://bs-local.com,
# which is not a secure context, so VideoEncoder would not exist there.) If the tunnel does not come up,
# BrowserStack Local is the fallback, and only the Android phones (http://localhost) can export through it.
set -u
OUT=out
mkdir -p "$OUT/browserstack"
LIST="${LIST:-lab/matrix/ci/browserstack.txt}"

node lab/matrix/server.mjs --root dist --out "$OUT" > "$OUT/server.log" 2>&1 &
SERVER=$!
sleep 2
curl -fsS -o /dev/null http://localhost:8799/index.html || { echo "the bench server did not start"; cat "$OUT/server.log"; exit 1; }

curl -fsSL -o cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 && chmod +x cloudflared
./cloudflared tunnel --no-autoupdate --url http://localhost:8799 > "$OUT/cloudflared.log" 2>&1 &
TUNNEL=$!
BASE=""
for _ in $(seq 60); do
  BASE=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$OUT/cloudflared.log" | head -1)
  [ -n "$BASE" ] && break
  sleep 1
done
# Wait until the tunnel really serves the bench before a single device minute is spent.
REACHED=""
if [ -n "$BASE" ]; then
  for _ in $(seq 45); do
    if curl -fsS -o /dev/null "$BASE/index.html"; then REACHED=1; break; fi
    sleep 2
  done
fi

if [ -n "$REACHED" ]; then
  echo "tunnel: $BASE"
  # A POST through the tunnel, the way the bench sends its MP4.
  curl -fsS -X POST --data 'tunnel' "$BASE/upload?name=tunnel-check.txt" && echo "POST through the tunnel works" || echo "POST through the tunnel FAILED"
  node lab/matrix/browserstack.mjs --list "$LIST" --base "$BASE" --out "$OUT"
else
  echo "the Cloudflare tunnel did not come up; falling back to BrowserStack Local"
  cat "$OUT/cloudflared.log"
  curl -fsSL -o bsl.zip https://www.browserstack.com/browserstack-local/BrowserStackLocal-linux-x64.zip && unzip -o -q bsl.zip
  LOCAL_ID="endou-${GITHUB_RUN_ID:-manual}"
  ./BrowserStackLocal --key "$BROWSERSTACK_ACCESS_KEY" --local-identifier "$LOCAL_ID" --force-local --daemon start
  node lab/matrix/browserstack.mjs --list "$LIST" --local-id "$LOCAL_ID" --out "$OUT"
  ./BrowserStackLocal --key "$BROWSERSTACK_ACCESS_KEY" --local-identifier "$LOCAL_ID" --daemon stop || true
fi

kill $TUNNEL $SERVER 2>/dev/null || true

# ---------- the exported files, as ffprobe sees them ----------
{
  echo
  echo '| file | MB | codec | profile | size | frames | duration | verdict |'
  echo '|---|---|---|---|---|---|---|---|'
} > "$OUT/browserstack/ffprobe.md"
shopt -s nullglob
for f in "$OUT"/videos/*.mp4; do
  name=$(basename "$f")
  ffprobe -v error -select_streams v:0 -count_packets \
    -show_entries stream=codec_name,profile,width,height,nb_read_packets,duration,r_frame_rate,pix_fmt:format=duration \
    -of json "$f" > "$OUT/browserstack/${name%.mp4}-ffprobe.json" 2> "$OUT/browserstack/${name%.mp4}-ffprobe.err"
  # Decoding every frame catches a file that probes fine but does not play.
  ffmpeg -v error -i "$f" -f null - 2> "$OUT/browserstack/${name%.mp4}-decode.err"
  node -e '
    const [file, name, bytes, decodeErr] = process.argv.slice(1);
    const j = JSON.parse(require("fs").readFileSync(file, "utf8"));
    const s = j.streams?.[0] ?? {};
    const frames = Number(s.nb_read_packets);
    const dur = Number(j.format?.duration ?? s.duration);
    const decodeErrors = require("fs").readFileSync(decodeErr, "utf8").trim();
    const ok = s.codec_name === "h264" && s.width === 1080 && s.height === 1920 && frames === 900 && Math.abs(dur - 30) < 0.1 && !decodeErrors;
    console.log(`| ${name} | ${(Number(bytes) / 1e6).toFixed(2)} | ${s.codec_name} | ${s.profile} | ${s.width}×${s.height} | ${frames} | ${dur.toFixed(3)} s | ${ok ? "valid" : "INVALID" + (decodeErrors ? ": " + decodeErrors.split("\n")[0].slice(0, 120) : "")} |`);
  ' "$OUT/browserstack/${name%.mp4}-ffprobe.json" "$name" "$(stat -c %s "$f")" "$OUT/browserstack/${name%.mp4}-decode.err" >> "$OUT/browserstack/ffprobe.md"
done
cat "$OUT/browserstack/ffprobe.md"

# ---------- 5 s of each phone playing the preview, from its session video ----------
node lab/matrix/clips.mjs --out "$OUT" || echo "the clips could not be cut"
exit 0
