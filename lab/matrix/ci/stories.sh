# Sourced by the platform scripts: reads stories.txt into STORY_NAMES and STORY_QUERIES (arrays, so the
# loops that use them leave stdin alone; adb and the browsers read it). STORIES_FILE overrides the list;
# STORIES="name name" keeps only those lines (a shard of the matrix).
STORY_NAMES=()
STORY_QUERIES=()
while read -r name query; do
  case "$name" in '' | '#'*) continue ;; esac
  if [ -n "${STORIES:-}" ]; then case " $STORIES " in *" $name "*) ;; *) continue ;; esac; fi
  STORY_NAMES+=("$name")
  STORY_QUERIES+=("$query")
done < "${STORIES_FILE:-lab/matrix/ci/stories.txt}"
