package app.endou.enginelab;

import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.util.Range;
import android.webkit.JavascriptInterface;

/**
 * The encoder-caps probe's native half (docs/research/2026-12-android-encoder-caps.md): what every AVC
 * encoder on the device declares through MediaCodecList, the same calls Chromium's VideoAcceleratorUtil
 * makes to build the sizes WebCodecs will accept. Read-only; exposed to the bench as AndroidCaps.
 */
final class Caps {
  private static final int[][] SIZES = {
    {1080, 1920}, {1920, 1080}, {1088, 1920}, {1920, 1088}, {1008, 1792}, {720, 1280}, {1280, 720},
  };

  @JavascriptInterface
  public String avcEncoders() {
    StringBuilder out = new StringBuilder("[");
    try {
      boolean first = true;
      for (MediaCodecInfo info : new MediaCodecList(MediaCodecList.ALL_CODECS).getCodecInfos()) {
        if (!info.isEncoder()) continue;
        MediaCodecInfo.CodecCapabilities caps;
        try {
          caps = info.getCapabilitiesForType("video/avc");
        } catch (IllegalArgumentException e) {
          continue;
        }
        if (!first) out.append(',');
        first = false;
        out.append(encoder(info, caps));
      }
    } catch (Throwable e) {
      return "{\"error\":" + q(String.valueOf(e)) + "}";
    }
    return out.append(']').toString();
  }

  private static String encoder(MediaCodecInfo info, MediaCodecInfo.CodecCapabilities caps) {
    StringBuilder s = new StringBuilder("{");
    s.append("\"name\":").append(q(info.getName()));
    s.append(",\"canonical\":").append(q(info.getCanonicalName()));
    s.append(",\"alias\":").append(info.isAlias());
    s.append(",\"hardware\":").append(info.isHardwareAccelerated());
    s.append(",\"softwareOnly\":").append(info.isSoftwareOnly());
    s.append(",\"vendor\":").append(info.isVendor());
    s.append(",\"maxInstances\":").append(caps.getMaxSupportedInstances());
    boolean nv12 = false;
    for (int f : caps.colorFormats) nv12 |= f == MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar;
    s.append(",\"nv12\":").append(nv12);
    s.append(",\"profileLevels\":[");
    for (int i = 0; i < caps.profileLevels.length; i++) {
      if (i > 0) s.append(',');
      s.append('[').append(caps.profileLevels[i].profile).append(',').append(caps.profileLevels[i].level).append(']');
    }
    s.append(']');
    MediaCodecInfo.EncoderCapabilities enc = caps.getEncoderCapabilities();
    if (enc != null) {
      s.append(",\"vbr\":").append(enc.isBitrateModeSupported(MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_VBR));
      s.append(",\"cbr\":").append(enc.isBitrateModeSupported(MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR));
    }
    MediaCodecInfo.VideoCapabilities v = caps.getVideoCapabilities();
    if (v != null) {
      Range<Integer> widths = v.getSupportedWidths();
      s.append(",\"widths\":").append(range(widths));
      s.append(",\"heights\":").append(range(v.getSupportedHeights()));
      s.append(",\"align\":\"").append(v.getWidthAlignment()).append('x').append(v.getHeightAlignment()).append('"');
      s.append(",\"bitrates\":").append(range(v.getBitrateRange()));
      s.append(",\"frameRates\":").append(range(v.getSupportedFrameRates()));
      // Chromium's landscape box: the widest width, then the heights that width allows.
      try {
        s.append(",\"heightsForMaxWidth\":").append(range(v.getSupportedHeightsFor(widths.getUpper())));
      } catch (IllegalArgumentException e) {
        s.append(",\"heightsForMaxWidth\":null");
      }
      for (int w : new int[] {1080, 1920}) {
        try {
          s.append(",\"heightsFor").append(w).append("\":").append(range(v.getSupportedHeightsFor(w)));
        } catch (IllegalArgumentException e) {
          s.append(",\"heightsFor").append(w).append("\":null");
        }
      }
      s.append(",\"sizes\":{");
      for (int i = 0; i < SIZES.length; i++) {
        int w = SIZES[i][0], h = SIZES[i][1];
        if (i > 0) s.append(',');
        s.append('"').append(w).append('x').append(h).append("\":{\"size\":").append(v.isSizeSupported(w, h));
        s.append(",\"at30\":").append(v.areSizeAndRateSupported(w, h, 30));
        try {
          s.append(",\"maxFps\":").append(v.getSupportedFrameRatesFor(w, h).getUpper());
        } catch (IllegalArgumentException e) {
          s.append(",\"maxFps\":null");
        }
        s.append('}');
      }
      s.append('}');
      s.append(",\"performancePoints\":").append(q(String.valueOf(v.getSupportedPerformancePoints())));
    }
    return s.append('}').toString();
  }

  private static String range(Range<? extends Number> r) {
    return r == null ? "null" : "[" + r.getLower() + "," + r.getUpper() + "]";
  }

  private static String q(String s) {
    return "\"" + (s == null ? "" : s.replace("\\", "\\\\").replace("\"", "\\\"")) + "\"";
  }
}
