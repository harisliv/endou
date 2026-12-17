# Why the Galaxy A15 5G can't encode 1080×1920, and what keeps one code path (2026-12-17)

Question: on Firebase Test Lab the Samsung Galaxy A15 5G (SM-A156U, MediaTek MT6835 / Dimensity 6100+,
Android 14) failed the startup check on every story with "This device has no H.264 encoder for 1080×1920 at
30 fps" ([run 49945237151](https://github.com/harisliv/endou/actions/runs/49945237151), artifact
`results-phones`). Why, and what fix keeps one export path on every device?

**Short answer.** On Android, Chrome's WebCodecs has no H.264 encoder of its own. It can only use MediaCodec,
and it decides support from one maximum width × height box per encoder that it builds from MediaCodec's caps.
1080×1920 fell outside every box on this phone, so `isConfigSupported` said no before an encoder was opened.
The level, the profile and the hardware preference are not the cause. The one portable fix is to **encode
1920×1080 frames with the picture drawn turned 90° and write a 90° rotation into the MP4**. That is how every
phone camera stores portrait video, and the Android CDD guarantees 1920×1080 at 30 fps. Run the probe on this
branch tomorrow before deciding (below).

## 1. The cause

What the run shows (A15 `device-results.jsonl` and `logcat`):

- WebView was **118.0.5993.80** (October 2023), so Test Lab's image is stale. The phones that passed had
  WebView 120 (Pixel 8a), 131 (S23) and 134 (S24).
- The startup check gave up in 6–139 ms on every story. The bench's own `encoders` probe got
  `supported: false` for Baseline, Main and High alike (`avc1.424028`, `4d0028`, `640028`, all at 1080×1920).
- During the check, logcat shows no MediaCodec being created for our app. The "no" came from Chrome's list of
  supported sizes, not from a codec that was tried and failed.

How Chrome on Android answers `isConfigSupported` for H.264:

1. **No software H.264 is bundled on Android.** `media_use_openh264 = false` when `is_android`
   ([media_options.gni L63–64 @118](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/media/media_options.gni)).
   So `no-preference` only adds MediaCodec's *software* encoders to the search (`MayHaveOSSoftwareEncoder`,
   [video_encoder.cc L560 @118](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/third_party/blink/renderer/modules/webcodecs/video_encoder.cc)).
   Our fallback from `prefer-hardware` to `no-preference` already did that, and it still failed.
2. **Each encoder becomes a box, and the box is landscape first.** `VideoAcceleratorUtil.getSupportedEncoderProfiles()`
   takes the widest supported width, then the heights MediaCodec allows at that width. It adds a swapped
   "portrait entry" only when `isSizeSupported(maxHeight, maxWidth)` holds
   ([VideoAcceleratorUtil.java L220–232 @118](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/media/base/android/java/src/org/chromium/media/VideoAcceleratorUtil.java)).
   `IsAcceleratedConfigurationSupported` then needs width ≤ box width **and** height ≤ box height
   ([video_encoder.cc L159–197 @118](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/third_party/blink/renderer/modules/webcodecs/video_encoder.cc)).
3. **Levels play no part.** "The supported profiles interface doesn't support levels"
   ([VideoAcceleratorUtil.java L234](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/media/base/android/java/src/org/chromium/media/VideoAcceleratorUtil.java)).
   WebCodecs uses the level only as a ceiling on area, and level 4.0 allows 8192 macroblocks while
   1080×1920 needs 8160 ([video_encoder.cc L462](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/third_party/blink/renderer/modules/webcodecs/video_encoder.cc)).
   A level of 4.1, 4.2 or 5.1 changes nothing on Android.
4. **No GPU blocklist is involved.** Neither `gpu_driver_bug_list.json` nor `software_rendering_list.json` has
   an Android video-encode entry, at 118 or on main.

Two ways a box can miss 1080×1920, and the evidence for each:

- **The codec itself declares landscape only.** Android swaps width and height only for codecs that declare
  `feature-can-swap-width-height`
  ([MediaCodecInfo.java L2657 @android14](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android14-release/media/java/android/media/MediaCodecInfo.java)).
  A vendor encoder declared as, say, `size max="1920x1088"` without that feature refuses 1080×1920 in
  MediaCodec itself. **Unverified for the MT6835**: no public `media_codecs` XML for it turned up. The probe
  reads it.
- **Chrome's box loses a size that the codec supports by area.** Proven for Google's own software encoder
  `c2.android.avc.encoder`: size up to 2048×2048, at most 8192 macroblocks
  ([media_codecs_sw.xml L293–303 @android14](https://android.googlesource.com/platform/frameworks/av/+/refs/heads/android14-release/media/libstagefright/data/media_codecs_sw.xml)).
  MediaCodec accepts 1080×1920 (8160 macroblocks). Chrome ≤ 131 turns it into 2048×1024 plus 1024×2048, which
  rejects 1080×1920 **and** 1920×1080. Between 131 and 134 Chrome added `SUPPORTED_RESOLUTIONS`, which tests
  1920×1080 first ([main L68](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/media/base/android/java/src/org/chromium/media/VideoAcceleratorUtil.java);
  absent at 131.0.6778.0, present at 134.0.6998.0). That yields a 1080×1920 portrait entry for this encoder.
  So a current WebView on the A15 *might* pass through the software encoder. It would be slow, and it is
  unverified.

The Android CDD requires portrait in neither case. If a device reports 1080p H.264 encoding, it **MUST**
support **1920×1080, 30 fps, 10 Mbps** (CDD 14 §5.2.2 [C-2-1],
[android-14-cdd](https://source.android.com/docs/compatibility/14/android-14-cdd#522_h_264)), which is exactly
our config turned on its side.

## 2. Options

| Option | One path? | Verdict |
|---|---|---|
| **A. Encode 1920×1080 with a 90° rotation matrix** | Yes, every device | **Recommended**, once the probe and the upload tests pass |
| B. Another level or codec string | Yes | Useless on Android: levels are ignored (§1.3), and Main and High were refused too |
| C. A smaller portrait size (e.g. 1008×1792 or 720×1280) | Yes | The box is unknown, so it may still fail; softer than Instagram's 1080×1920; no |
| D. Require a newer WebView (Capacitor `android.minWebViewVersion`, e.g. 134) | Yes | Hygiene only: it doesn't help a codec that refuses portrait, it may land on a slow software encoder, and it does nothing for the website |
| E. Landscape only on devices that fail portrait | No | Breaks the project rule |

**A in detail.**
- *Why it should work:* 1920×1080 is the size the CDD guarantees and the size Chrome's box is built around
  (widest width first).
- *Mux:* Mediabunny 1.56.1 (our pin) writes the `tkhd` matrix from
  `addVideoTrack(source, { rotation: 90 })` (`src/isobmff/isobmff-boxes.ts` L499–502;
  [VideoTrackMetadata](https://mediabunny.dev/api/VideoTrackMetadata)).
- *Drawing:* the export paints each frame into a 1920×1080 canvas under a fixed rotate transform. The draw
  list, the preview and the still don't change. The startup check must move to the same path.
- *Precedent:* Android's camera pipeline stores portrait video this way. `MediaRecorder.setOrientationHint`
  "will not trigger the source video frame to rotate … but … add a composition matrix", with the warning that
  "some video players may choose to ignore the composition matrix"
  ([MediaRecorder](https://developer.android.com/reference/android/media/MediaRecorder#setOrientationHint(int))).
  So any app that takes phone-camera video must already honor the matrix.
- *Checked locally:* the probe's rotated trial, in Chrome 159 on macOS, plays back as 1080×1920 with the
  top edge up.
- *Unverified, and must be tested on real accounts before shipping:* whether Instagram Stories upload, WhatsApp
  (chat and status), the iOS share sheet and Photos, Google Photos and Samsung Gallery honor the matrix. Also
  whether Firefox's and Safari's `<video>` do; the bench's existing `playback` test checks width and height on
  every matrix target once the engine writes it. If any of these ignores the matrix, A is out.
- *Costs:* one engine change (export canvas, startup check, `ENGINE_VERSION` bump), and the golden or
  compare frames are unaffected (stills stay portrait). Bitrate and level don't change.

## 3. The probe (this branch) and how to run it tomorrow

The engine is untouched. The probe adds:

- `apps/bench/src/caps.ts`, the `caps` test, which runs only when named (`tests=caps`). It records:
  - `isConfigSupported` for 7 sizes (1080×1920, 1920×1080, 1088×1920, 1920×1088, 1008×1792, 720×1280,
    1280×720) × 6 codec strings (Constrained Baseline 4.0 / 4.2 / 5.1, `42e028`, Main 4.0, High 4.0) × 3
    hardware preferences;
  - real 60-frame encodes at 1080×1920 and 1920×1080 (`prefer-hardware` and `no-preference`);
  - the rotated-landscape trial (Mediabunny with `rotation: 90`, then this browser's `<video>`: size, and
    which edge is up).
- `lab/android-shell/.../Caps.java` (`AndroidCaps`): every AVC encoder's own MediaCodec caps. That covers name,
  hardware or software, widths and heights, heights at the widest width, `isSizeSupported` and
  `areSizeAndRateSupported(…, 30)` per size, profiles and levels, bitrate modes and performance points. From
  these both Chrome boxes (≤ 131 and ≥ 134) can be worked out for any WebView.
- `[phones-caps]` in `engine-matrix.yml`: builds `lab-caps.apk` (story list `lab/matrix/ci/stories-caps.txt`,
  the probe alone) and runs it on `lab/matrix/ci/phones-caps.txt` (A15 and the Pixel 8a as a control, **2 of
  the 5 daily real-phone runs**). Drop the Pixel line to spend one.

Tomorrow (the push must change a file under the workflow's `paths`, hence the `echo`):

```bash
git fetch origin
git switch -c ci/encoder-caps origin/research/encoder-caps
echo "# run $(date -u +%F)" >> lab/matrix/ci/phones-caps.txt
git commit -am "Encoder caps probe on Test Lab [phones-caps]"
git push -u origin ci/encoder-caps
```

The results are in artifact `results-phones`: each device's `device-results.jsonl`, the line with
`"test":"caps"`. The gate job may go red, because it doesn't know `caps`; ignore it for this run. Read it
like this:

- `mediaCodec[*].sizes["1080x1920"].size` is false on the MTK hardware encoder: the codec is landscape-only,
  and option A is the fix.
- `grid` says yes for `1920x1080` on `prefer-hardware`, and `rotated[0].upright` is true: A works on this
  phone.
- `heightsForMaxWidth` together with `sizes` gives the exact box Chrome built.

## Sources

- Run artifacts: `results-phones` of [run 49945237151](https://github.com/harisliv/endou/actions/runs/49945237151)
  (`a15x-34-en-portrait/…/device-results.jsonl`, `logcat`).
- Chromium 118.0.5993.80: [media_options.gni](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/media/media_options.gni),
  [VideoAcceleratorUtil.java](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/media/base/android/java/src/org/chromium/media/VideoAcceleratorUtil.java),
  [video_encoder.cc](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/third_party/blink/renderer/modules/webcodecs/video_encoder.cc),
  [ndk_video_encode_accelerator.cc](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/media/gpu/android/ndk_video_encode_accelerator.cc)
  (`FindMediaCodecFor`, the same box check at configure time),
  [gpu_driver_bug_list.json](https://chromium.googlesource.com/chromium/src/+/refs/tags/118.0.5993.80/gpu/config/gpu_driver_bug_list.json).
- Chromium main: [VideoAcceleratorUtil.java](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/media/base/android/java/src/org/chromium/media/VideoAcceleratorUtil.java).
- AOSP android14: [MediaCodecInfo.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android14-release/media/java/android/media/MediaCodecInfo.java),
  [media_codecs_sw.xml](https://android.googlesource.com/platform/frameworks/av/+/refs/heads/android14-release/media/libstagefright/data/media_codecs_sw.xml).
- [Android 14 CDD §5.2.2](https://source.android.com/docs/compatibility/14/android-14-cdd#522_h_264);
  [MediaRecorder.setOrientationHint](https://developer.android.com/reference/android/media/MediaRecorder#setOrientationHint(int)).
- Mediabunny 1.56.1 `src/isobmff/isobmff-boxes.ts`, `src/output.ts` (npm tarball);
  [VideoTrackMetadata](https://mediabunny.dev/api/VideoTrackMetadata).
- [Capacitor config: `android.minWebViewVersion`](https://capacitorjs.com/docs/config).
