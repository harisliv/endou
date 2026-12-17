#!/usr/bin/env bash
# Firebase Test Lab: the bare WebView shell on the devices listed in $LIST (one "model=…,version=…" per line),
# as a game-loop test: the app starts once, runs every story in stories.txt, writes its results
# to a file and closes. One run per phone, whatever the number of stories.
# The free plan allows 5 real-phone and 10 virtual-device tests a day, one per device in a run, so every line counts.
set -u
OUT=out
mkdir -p "$OUT"
DIR="run-${GITHUB_RUN_ID:-manual}-${GITHUB_RUN_ATTEMPT:-1}"
DEVICES=()
while read -r line; do
  line="${line%%#*}"
  line="$(echo "$line" | xargs)"
  [ -n "$line" ] && DEVICES+=(--device "$line,locale=en,orientation=portrait")
done < "$LIST"
echo "devices: ${DEVICES[*]}"

gcloud firebase test android run --project "$PROJECT" --type game-loop --app "${APK:-lab.apk}" --scenario-numbers 1 \
  "${DEVICES[@]}" --timeout 45m --results-dir "$DIR" \
  --directories-to-pull "${PULL:-/sdcard/Android/data/app.endou.enginelab/files}" \
  --no-record-video --no-performance-metrics --format=json > "$OUT/testlab-run.json" 2> >(tee "$OUT/testlab-log.txt" >&2)
echo "gcloud exit: $?" | tee -a "$OUT/testlab-log.txt"
cat "$OUT/testlab-run.json"

BUCKET=$(grep -o 'test-lab-[a-z0-9-]*' "$OUT/testlab-log.txt" | head -1)
echo "results bucket: $BUCKET"
if [ -n "$BUCKET" ]; then
  gcloud storage ls -r "gs://$BUCKET/$DIR/" | tee "$OUT/testlab-files.txt" || true
  # Each device's folder holds the pulled file; keep the folder name so the device is known.
  gcloud storage cp -r "gs://$BUCKET/$DIR/*" "$OUT/" || gsutil -m cp -r "gs://$BUCKET/$DIR/*" "$OUT/" || true
fi
find "$OUT" -name 'device-results.jsonl' -exec ls -la {} \;
# Keep the artifact small: the device video and the copies of the app are not needed.
find "$OUT" \( -name '*.mp4' -o -name '*.apk' \) -delete
exit 0
