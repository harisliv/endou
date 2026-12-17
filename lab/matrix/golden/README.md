# The golden set

What Remotion drew before the app switched to our engine, so the compare job can still check the engine against
it with Remotion gone. `lab/matrix/compare.sh` renders every case on our engine and compares frame by frame
(`lab/matrix/golden.mjs check`, the tolerance of `lab/matrix/compare.mjs`).

- `cases.txt`: the cases, `<name> <lengths> <bench query>`. One story per view at every length (track, treadmill,
  pool, indoor, the street map, the route pieces, the wireframe), then the other scenes and options of each family
  (classic and cartoon venues, effects, ride and swim, the route drawn whole, a workout's groups, no tiles, 3D) and
  Split by split, with and without tiles, at 30 s and 5 s. Frames per length are `GOLDEN_FRAMES` in `golden.mjs`.
- `<name>-<length>s/<frame>.png`: Remotion's still box-averaged in 4×4 blocks (270×480). The check averages it once
  more in 2×2, which gives the 8×8 blocks the live compare used to within one level of 255.
- `tiles/<z>/<x>/<y>.pbf`: the OpenFreeMap tiles the map stories drew, recorded with the frames. The compare replays
  them (`server.mjs --tiles`, the bench's `tilejson=`), so the streets never change under the check and it needs no
  network.

Size: 75 labels, 252 frames (9.6 MB) and 88 tiles (16 MB): 26 MB on disk. Rendered on 2026-12-16 in Playwright's
chrome-headless-shell 1255 (Chrome 159) on macOS from commit `5296159684` on `engine/switch`, the last commit with
Remotion. Against it, that commit's engine passed every frame with a largest cluster of 2 blocks (226 frames 0, 7
frames 1, 5 frames 2).

Drawn on our engine since (`GOLDEN_ENGINE=ours`, same headless shell), each after the owner approved the look:

- `piecesSwim` (30 s, 5 s), approved 2026-12-16: faded maps stopped laying their land down as a box
  (`landToAlpha` in `packages/engine/src/map/buildMap.ts`), so the open-water theme's waves show through the map.
  It was the only case that change moved; every other frame still matched Remotion's.
- `splitBySplit` and `splitBySplitNoMap` (30 s, 5 s), approved 2026-12-16: the Split by split run story, new on our
  engine. They added nine zoom-14 tiles of the Athens route to `tiles/`.

The check must run in that same browser on macOS on Apple silicon: Linux and other Chromes antialias text
differently, enough to fail the closing card of every label. CI's `compare` job (`.github/workflows/engine-matrix.yml`)
runs on `macos-26` with the headless shell from `npx playwright-core@1.65.1 install chromium-headless-shell`.

## Regenerating

Only a commit with Remotion can draw the golden frames: `5296159684` (or `70d181c` on `build/launch`, with the
four files below copied in).

```bash
git worktree add ../endou-golden 5296159684
cd ../endou-golden && pnpm install --frozen-lockfile
# Bring the current cases and scripts over if they changed since:
cp <repo>/lab/matrix/golden/cases.txt lab/matrix/golden/
cp <repo>/lab/matrix/{golden.sh,golden.mjs,server.mjs} lab/matrix/
rm -rf lab/matrix/golden/*-*s lab/matrix/golden/tiles   # or name the cases to redo after <port>
lab/matrix/golden.sh /tmp/golden-out 8851
cp -R lab/matrix/golden/. <repo>/lab/matrix/golden/
```

It needs the network (Remotion loads the themes' Google fonts, the tiles come from OpenFreeMap and are recorded).
A new case needs a bench query the old bench understands. Then run `lab/matrix/compare.sh /tmp/cmp 8852` in the
current tree and check every frame passes before committing.

## When a story's look changes on purpose

The golden set holds every story to the look it had under Remotion. After a look change the owner has approved,
re-render only the cases it touches on our engine, in the current tree, and commit them with the change:

```bash
GOLDEN_ENGINE=ours lab/matrix/golden.sh /tmp/golden-out 8851 pieces piecesBike
```

The tiles stay as recorded. A new story gets its cases the same way, once its look is approved.
