// CanvasKit backend for the engine lab: draws a scene.js draw list with Skia compiled to
// WebAssembly, on a WebGL surface (or Skia's CPU rasterizer when WebGL is missing).
//
// Same interface as the Canvas 2D backend:
//   createBackend({ width, height, base, canvas? }) → { name, canvas, draw, readPixels, features, dispose }
// plus two extras the lab uses: finish() (waits for the GPU) and stats() (memory, caches).
//
// The library (lab/vendor/canvaskit.js + canvaskit.wasm, canvaskit-wasm 0.42.0, default build:
// Paragraph text shaping and WebGL, no Skottie) loads on the first createBackend() call, never
// at import, so the hub page stays light.
//
// Every CanvasKit object made here (Path, Paragraph, Shader, ImageFilter, Paint, Image) is either
// cached and deleted on eviction, or deleted right after use: wasm memory is never collected.

import { WIDTH, HEIGHT, FONT, IMAGE, makeTestImage } from './scene.js';

export const CANVASKIT_VERSION = '0.42.0';
export const WASM_RAW_BYTES = 7317345; // bin/canvaskit.wasm of the default build

const LAYOUT_WIDTH = 100000; // one line, never wraps
const PATH_CACHE = 600; // stress 3 has 270 static streets
const PARAGRAPH_CACHE = 160; // about 35 different texts per frame; the clock is new every frame
const SHADER_CACHE = 32;
/** Skia's GPU resource cache cap. Its default (256 MB) fills up with path masks; 32 MB costs no speed here. */
const GPU_CACHE_BYTES = 32 << 20;

// ---------- loading the library ----------

let libPromise = null;

function vendorDir(base) {
  const root = base ? new URL(base, location.href) : new URL('../', import.meta.url);
  return new URL('vendor/', root).href;
}

const errText = (e) => String(e?.message ?? e);

/** Watches CSP violations while the library loads, so a blocked script or wasm says why. */
function watchCsp() {
  const seen = [];
  const on = (e) => seen.push(`${e.violatedDirective || e.effectiveDirective} blocked ${e.blockedURI || 'inline'}`);
  document.addEventListener('securitypolicyviolation', on);
  return { seen, stop: () => document.removeEventListener('securitypolicyviolation', on) };
}

function loadScript(src) {
  if (typeof globalThis.CanvasKitInit === 'function') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Could not load ${src} (missing, or blocked by the page's script policy)`));
    document.head.append(s);
  });
}

/**
 * Wraps WebAssembly.instantiateStreaming for one init, to learn which path Emscripten took.
 * (Emscripten falls back to fetch + arrayBuffer + instantiate by itself when streaming fails.)
 */
function watchWasm() {
  const W = WebAssembly;
  const original = W.instantiateStreaming;
  const seen = { streaming: null, streamingError: null };
  if (typeof original === 'function') {
    W.instantiateStreaming = async (...args) => {
      try {
        const r = await original.apply(W, args);
        seen.streaming = true;
        return r;
      } catch (e) {
        seen.streaming = false;
        seen.streamingError = errText(e);
        throw e;
      }
    };
  }
  return {
    seen,
    restore: () => {
      if (typeof original === 'function') W.instantiateStreaming = original;
    },
  };
}

/**
 * The "wasm bytes" path: this build takes no wasmBinary option, so while it initializes, fetch()
 * of the wasm URL answers with bytes the lab already downloaded.
 */
async function withWasmBytes(wasmUrl, bytes, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input?.url;
    if (url && new URL(url, location.href).href === wasmUrl) {
      return Promise.resolve(
        new Response(bytes.slice(0), { status: 200, headers: { 'Content-Type': 'application/wasm' } }),
      );
    }
    return realFetch(input, init);
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = realFetch;
  }
}

async function load(dir) {
  const info = { version: CANVASKIT_VERSION, build: 'default (bin/canvaskit.wasm)', path: null, attempts: [] };
  const csp = watchCsp();
  const t0 = performance.now();
  try {
    if (typeof WebAssembly !== 'object') throw new Error('WebAssembly is not available in this browser');
    await loadScript(dir + 'canvaskit.js');
    info.scriptMs = Math.round(performance.now() - t0);
    const init = globalThis.CanvasKitInit;
    if (typeof init !== 'function') throw new Error('canvaskit.js loaded but did not define CanvasKitInit');
    const wasmUrl = new URL('canvaskit.wasm', dir).href;
    const locateFile = (file) => dir + file;

    let CK = null;
    // 1. The normal path: Emscripten fetches the wasm next to the script and compiles it streaming.
    const watch = watchWasm();
    try {
      CK = await init({ locateFile });
      info.path =
        watch.seen.streaming === true
          ? 'instantiateStreaming'
          : watch.seen.streaming === false
            ? `ArrayBuffer fallback (streaming failed: ${watch.seen.streamingError})`
            : 'ArrayBuffer (no instantiateStreaming)';
    } catch (e) {
      info.attempts.push({ path: 'streaming', error: errText(e), streamingError: watch.seen.streamingError });
    } finally {
      watch.restore();
    }
    // 2. Bytes we fetch ourselves, in case the first path failed on the fetch or the MIME type.
    if (!CK) {
      try {
        const t = performance.now();
        const res = await fetch(wasmUrl, { credentials: 'same-origin' });
        if (!res.ok) throw new Error(`HTTP ${res.status} for canvaskit.wasm`);
        const bytes = await res.arrayBuffer();
        info.bytesFetchMs = Math.round(performance.now() - t);
        CK = await withWasmBytes(wasmUrl, bytes, () => init({ locateFile }));
        info.path = 'wasm bytes fetched by the lab';
      } catch (e) {
        info.attempts.push({ path: 'bytes', error: errText(e) });
      }
    }
    if (!CK) {
      const reasons = info.attempts.map((a) => `${a.path}: ${a.error}`);
      if (csp.seen.length) reasons.push(`CSP: ${csp.seen.join('; ')}`);
      throw new Error(reasons.join(' | '));
    }
    info.loadMs = Math.round(performance.now() - t0);
    const entry = performance.getEntriesByName?.(wasmUrl)?.[0];
    if (entry) {
      info.wasmFetchMs = Math.round(entry.responseEnd - entry.startTime);
      info.wasmTransferBytes = entry.transferSize || null; // 0 when cached or cross-origin
      info.wasmEncodedBytes = entry.encodedBodySize || null;
      info.wasmDecodedBytes = entry.decodedBodySize || null;
    }
    info.heapBytesAfterLoad = CK.HEAPU8?.buffer.byteLength ?? null;
    return { CK, info };
  } catch (e) {
    const err = new Error(errText(e));
    err.loadInfo = { ...info, csp: csp.seen, ms: Math.round(performance.now() - t0) };
    throw err;
  } finally {
    csp.stop();
  }
}

/** Loads CanvasKit once per page. Rejects with the real error (and `err.loadInfo`). */
export function loadCanvasKit(base) {
  if (!libPromise)
    libPromise = load(vendorDir(base)).catch((e) => {
      libPromise = null;
      throw e;
    });
  return libPromise;
}

let fontPromise = null;
function loadFontBytes(base) {
  if (!fontPromise) {
    const root = base ? new URL(base, location.href) : new URL('../', import.meta.url);
    fontPromise = Promise.all(
      [400, 700].map(async (w) => {
        const res = await fetch(new URL(FONT.files[w], root).href);
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${FONT.files[w]}`);
        return res.arrayBuffer();
      }),
    ).catch((e) => {
      fontPromise = null;
      throw e;
    });
  }
  return fontPromise;
}

// ---------- small helpers ----------

/** A Map that keeps the most recently used `limit` entries and hands evicted values to `onEvict`. */
function lru(limit, onEvict) {
  const map = new Map();
  return {
    get(key) {
      const v = map.get(key);
      if (v !== undefined) {
        map.delete(key);
        map.set(key, v);
      }
      return v;
    },
    set(key, v) {
      map.set(key, v);
      if (map.size > limit) {
        const [oldKey, oldV] = map.entries().next().value;
        map.delete(oldKey);
        onEvict(oldV);
      }
    },
    clear() {
      for (const v of map.values()) onEvict(v);
      map.clear();
    },
    get size() {
      return map.size;
    },
  };
}

function parseHex(hex) {
  const h = hex.charAt(0) === '#' ? hex.slice(1) : hex;
  const n = (i) => parseInt(h.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) : 1];
}

// ---------- the backend ----------

/**
 * @param {{ width?: number, height?: number, base?: string, canvas?: HTMLCanvasElement,
 *   surface?: 'gpu' | 'cpu', preserveDrawingBuffer?: boolean, msaa?: boolean, gpuCacheBytes?: number }} opts
 *   surface 'cpu' forces Skia's software rasterizer into a 2D canvas.
 *   msaa (default on) asks WebGL for a 4x multisampled canvas, so Skia tessellates paths on the
 *   GPU instead of rasterizing coverage masks on the CPU: 1.5-3x faster on the busy frames in
 *   Chrome and Firefox, with the same-looking edges, but about 2x slower in WebKit (Mac), so the
 *   test tries both. preserveDrawingBuffer (default on) keeps the frame readable after
 *   the browser presents it, so `new VideoFrame(canvas)` is never blank in a later task.
 *   gpuCacheBytes caps Skia's GPU resource cache (default here 32 MB; Skia's own default is
 *   256 MB, which this scene fills with path masks within a few hundred frames).
 */
export async function createBackend(opts = {}) {
  const {
    width = WIDTH,
    height = HEIGHT,
    base,
    surface: wantSurface = 'gpu',
    preserveDrawingBuffer = true,
    msaa = true,
    gpuCacheBytes = GPU_CACHE_BYTES,
  } = opts;
  const { CK, info: loadInfo } = await loadCanvasKit(base);
  const t0 = performance.now();
  const features = {
    library: `canvaskit-wasm ${CANVASKIT_VERSION}, ${loadInfo.build}`,
    wasmPath: loadInfo.path,
    gpuCompiledIn: !!CK.gpu,
    text: 'SkParagraph (FontCollection + TypefaceFontProvider, fonts shaped and rasterized in wasm)',
    gradients: 'Skia gradient shaders, unpremultiplied interpolation',
    blur: 'saveLayer with ImageFilter.MakeBlur(σ = blur / 2, Decal)',
  };
  const created = { path: 0, paragraph: 0, shader: 0, filter: 0 };
  const deleted = { path: 0, paragraph: 0, shader: 0, filter: 0 };

  // Fonts: both faces under one family; SkParagraph picks the face by weight.
  const tFonts = performance.now();
  const fontBytes = await loadFontBytes(base);
  const provider = CK.TypefaceFontProvider.Make();
  for (const bytes of fontBytes) provider.registerFont(bytes, FONT.family);
  const fontCollection = CK.FontCollection.Make();
  fontCollection.setDefaultFontManager(provider);
  features.fontsMs = Math.round(performance.now() - tFonts);

  // Surface: WebGL first, then Skia's CPU rasterizer drawing into a 2D canvas.
  const tSurface = performance.now();
  let canvas = opts.canvas ?? document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  let surface = null;
  let grContext = null;
  let glHandle = 0;
  let gl = null;
  if (wantSurface === 'gpu') {
    try {
      glHandle = CK.GetWebGLContext(canvas, {
        preserveDrawingBuffer: preserveDrawingBuffer ? 1 : 0,
        antialias: msaa ? 1 : 0,
      });
      if (!glHandle || glHandle < 0) throw new Error('WebGL context could not be created');
      grContext = CK.MakeWebGLContext(glHandle);
      if (!grContext) throw new Error('Skia could not create a GrDirectContext on WebGL');
      if (gpuCacheBytes) grContext.setResourceCacheLimitBytes(gpuCacheBytes);
      features.gpuCacheLimitBytes = grContext._getResourceCacheLimitBytes?.() ?? gpuCacheBytes;
      surface = CK.MakeOnScreenGLSurface(grContext, width, height, CK.ColorSpace.SRGB);
      if (!surface) throw new Error('Skia could not create a WebGL surface');
      gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      features.surface = 'gpu';
      features.webgl =
        typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 'WebGL 2' : 'WebGL 1';
      try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        features.renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
        features.vendor = String(gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR));
      } catch {
        /* renderer string is optional */
      }
      features.sampleCount = surface.sampleCnt();
      features.msaa = msaa;
      features.preserveDrawingBuffer = preserveDrawingBuffer;
    } catch (e) {
      features.gpuError = errText(e);
      surface?.delete();
      surface = null;
      grContext?.delete();
      grContext = null;
      if (glHandle > 0) CK.deleteContext(glHandle);
      glHandle = 0;
      gl = null;
      // A canvas that has a WebGL context can never give a 2D one.
      canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      features.canvasReplaced = !!opts.canvas;
    }
  }
  if (!surface) {
    surface = CK.MakeSWCanvasSurface(canvas);
    if (!surface)
      throw new Error(`CanvasKit could not make a surface (${features.gpuError ?? 'software surface failed'})`);
    features.surface = 'cpu';
    features.webgl = 'none';
  }
  const sk = surface.getCanvas();
  features.surfaceMs = Math.round(performance.now() - tSurface);

  // The test photo, uploaded once.
  const photo = CK.MakeImage(
    {
      width: IMAGE.width,
      height: IMAGE.height,
      colorType: CK.ColorType.RGBA_8888,
      alphaType: CK.AlphaType.Unpremul,
      colorSpace: CK.ColorSpace.SRGB,
    },
    makeTestImage(IMAGE.width, IMAGE.height),
    IMAGE.width * 4,
  );
  const photoSrc = CK.XYWHRect(0, 0, IMAGE.width, IMAGE.height);

  // Reused paints: draw calls copy what they need, so one of each is enough.
  const fill = new CK.Paint();
  fill.setAntiAlias(true);
  fill.setStyle(CK.PaintStyle.Fill);
  const stroke = new CK.Paint();
  stroke.setAntiAlias(true);
  stroke.setStyle(CK.PaintStyle.Stroke);
  stroke.setStrokeMiter(10); // Canvas 2D's default miter limit
  const layer = new CK.Paint();
  const plain = new CK.Paint();
  plain.setAntiAlias(true);
  const textBg = new CK.Paint();
  textBg.setColor(CK.TRANSPARENT);

  const colors = new Map();
  const color = (hex) => {
    let c = colors.get(hex);
    if (!c) {
      const [r, g, b, a] = parseHex(hex);
      c = CK.Color4f(r, g, b, a);
      colors.set(hex, c);
    }
    return c;
  };

  const shaders = lru(SHADER_CACHE, (s) => {
    s.delete();
    deleted.shader++;
  });
  function shaderFor(spec) {
    const key = JSON.stringify(spec);
    let s = shaders.get(key);
    if (!s) {
      const stopColors = spec.stops.map(([, c]) => color(c));
      const positions = spec.stops.map(([o]) => o);
      s = spec.linear
        ? CK.Shader.MakeLinearGradient(
            [spec.linear[0], spec.linear[1]],
            [spec.linear[2], spec.linear[3]],
            stopColors,
            positions,
            CK.TileMode.Clamp,
          )
        : CK.Shader.MakeRadialGradient(
            [spec.radial[0], spec.radial[1]],
            spec.radial[2],
            stopColors,
            positions,
            CK.TileMode.Clamp,
          );
      created.shader++;
      shaders.set(key, s);
    }
    return s;
  }

  function setPaint(paint, spec) {
    if (typeof spec === 'string') {
      paint.setShader(null);
      paint.setColor(color(spec));
    } else {
      paint.setColor(CK.BLACK);
      paint.setShader(shaderFor(spec));
    }
  }

  const paths = lru(PATH_CACHE, (p) => {
    p.delete();
    deleted.path++;
  });
  function pathFor(d) {
    let p = paths.get(d);
    if (!p) {
      p = CK.Path.MakeFromSVGString(d);
      if (!p) return null;
      created.path++;
      paths.set(d, p);
    }
    return p;
  }

  const blurs = new Map();
  function blurFor(sigma) {
    let f = blurs.get(sigma);
    if (!f) {
      f = CK.ImageFilter.MakeBlur(sigma, sigma, CK.TileMode.Decal, null);
      created.filter++;
      blurs.set(sigma, f);
    }
    return f;
  }

  const paragraphs = lru(PARAGRAPH_CACHE, (e) => {
    e.p.delete();
    deleted.paragraph++;
  });
  let paragraphsBuilt = 0;
  function paragraphFor(node) {
    const { text, size, weight = 400, fill: paint, tracking = 0 } = node;
    const solid = typeof paint === 'string';
    // A gradient fill is placed in scene coordinates, so it depends on where the text sits.
    const key = `${weight}|${size}|${tracking}|${solid ? paint : JSON.stringify(paint) + node.x + ',' + node.y + node.align}|${text}`;
    let e = paragraphs.get(key);
    if (!e) {
      const textStyle = {
        fontFamilies: [FONT.family],
        fontSize: size,
        fontStyle: { weight: weight >= 600 ? CK.FontWeight.Bold : CK.FontWeight.Normal },
        letterSpacing: tracking * size,
        color: solid ? color(paint) : CK.BLACK,
      };
      const style = new CK.ParagraphStyle({ textStyle, textAlign: CK.TextAlign.Left, applyRoundingHack: false });
      const builder = CK.ParagraphBuilder.MakeFromFontCollection(style, fontCollection);
      if (!solid) {
        const fg = new CK.Paint();
        fg.setAntiAlias(true);
        setPaint(fg, paint);
        builder.pushPaintStyle(textStyle, fg, textBg);
        fg.delete();
      }
      builder.addText(text);
      const p = builder.build();
      builder.delete();
      p.layout(LAYOUT_WIDTH);
      e = { p, width: p.getLongestLine(), baseline: p.getAlphabeticBaseline() };
      created.paragraph++;
      paragraphsBuilt++;
      paragraphs.set(key, e);
    }
    return e;
  }

  const BLEND = { screen: CK.BlendMode.Screen, multiply: CK.BlendMode.Multiply, plus: CK.BlendMode.Plus };

  function drawNode(n) {
    switch (n.type) {
      case 'group':
        return drawGroup(n);
      case 'rect':
        return drawRect(n);
      case 'path':
        return drawPath(n);
      case 'text':
        return drawText(n);
      case 'image':
        return drawImage(n);
    }
  }

  function drawGroup(g) {
    const opacity = g.opacity ?? 1;
    if (opacity <= 0 || g.scale === 0 || !g.children?.length) return;
    const count = sk.save();
    if (g.x || g.y) sk.translate(g.x || 0, g.y || 0);
    if (g.rotate) sk.rotate(g.rotate, 0, 0);
    if (g.scale != null && g.scale !== 1) sk.scale(g.scale, g.scale);
    if (g.clip) {
      if (g.clip.rect) {
        const [x, y, w, h, r = 0] = g.clip.rect;
        const rect = CK.XYWHRect(x, y, w, h);
        if (r > 0) sk.clipRRect(CK.RRectXY(rect, r, r), CK.ClipOp.Intersect, true);
        else sk.clipRect(rect, CK.ClipOp.Intersect, true);
      } else if (g.clip.d) {
        const p = pathFor(g.clip.d);
        if (p) sk.clipPath(p, CK.ClipOp.Intersect, true);
      }
    }
    const blend = g.blend && g.blend !== 'normal' ? BLEND[g.blend] : null;
    if (opacity < 1 || blend || g.blur) {
      layer.setAlphaf(Math.min(1, opacity));
      layer.setBlendMode(blend ?? CK.BlendMode.SrcOver);
      layer.setImageFilter(g.blur ? blurFor(g.blur / 2) : null);
      sk.saveLayer(layer);
    }
    for (const c of g.children) drawNode(c);
    sk.restoreToCount(count);
  }

  function drawRect(n) {
    setPaint(fill, n.fill);
    const rect = CK.XYWHRect(n.x, n.y, n.w, n.h);
    if (n.r > 0) sk.drawRRect(CK.RRectXY(rect, n.r, n.r), fill);
    else sk.drawRect(rect, fill);
  }

  const CAP = { butt: CK.StrokeCap.Butt, round: CK.StrokeCap.Round, square: CK.StrokeCap.Square };
  const JOIN = { miter: CK.StrokeJoin.Miter, round: CK.StrokeJoin.Round, bevel: CK.StrokeJoin.Bevel };

  function drawPath(n) {
    const p = pathFor(n.d);
    if (!p) return;
    if (n.fill) {
      setPaint(fill, n.fill);
      sk.drawPath(p, fill);
    }
    if (n.stroke) {
      setPaint(stroke, n.stroke);
      stroke.setStrokeWidth(n.width ?? 1);
      stroke.setStrokeCap(CAP[n.cap] ?? CK.StrokeCap.Butt);
      stroke.setStrokeJoin(JOIN[n.join] ?? CK.StrokeJoin.Miter);
      sk.drawPath(p, stroke);
    }
  }

  function drawText(n) {
    if (!n.text) return;
    const e = paragraphFor(n);
    let x = n.x;
    if (n.align === 'center') x -= e.width / 2;
    else if (n.align === 'right') x -= e.width;
    sk.drawParagraph(e.p, x, n.y - e.baseline);
  }

  function drawImage(n) {
    if (n.id !== IMAGE.id) return;
    sk.drawImageRectOptions(
      photo,
      photoSrc,
      CK.XYWHRect(n.x, n.y, n.w, n.h),
      CK.FilterMode.Linear,
      CK.MipmapMode.None,
      plain,
    );
  }

  const rgba = (w, h) => ({
    width: w,
    height: h,
    colorType: CK.ColorType.RGBA_8888,
    alphaType: CK.AlphaType.Unpremul,
    colorSpace: CK.ColorSpace.SRGB,
  });
  const onePixel = rgba(1, 1);
  const fullFrame = rgba(width, height);
  let disposed = false;

  features.initMs = Math.round(performance.now() - t0);

  return {
    name: 'canvaskit',
    canvas,
    features,

    /** Draws one frame's draw list and flushes it to the canvas (GPU work may still be running). */
    draw(nodes) {
      sk.clear(CK.TRANSPARENT);
      for (const n of nodes) drawNode(n);
      surface.flush();
    },

    /** Blocks until the GPU has finished the frame (a 1-pixel read), like an export has to. */
    finish() {
      sk.readPixels(0, 0, onePixel);
    },

    /** RGBA, unpremultiplied, top row first. */
    readPixels() {
      const px = sk.readPixels(0, 0, fullFrame);
      if (!px) throw new Error('CanvasKit readPixels failed');
      return new Uint8ClampedArray(px.buffer, px.byteOffset, px.byteLength);
    },

    /** Memory and cache numbers, for leak checks. */
    stats() {
      let gpuCacheBytes = null;
      try {
        if (grContext) gpuCacheBytes = grContext._getResourceCacheUsageBytes();
      } catch {
        /* not exposed in every build */
      }
      return {
        heapBytes: CK.HEAPU8.buffer.byteLength,
        gpuCacheBytes,
        cached: { paths: paths.size, paragraphs: paragraphs.size, shaders: shaders.size, filters: blurs.size },
        created: { ...created },
        deleted: { ...deleted },
        paragraphsBuilt,
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      paths.clear();
      paragraphs.clear();
      shaders.clear();
      for (const f of blurs.values()) f.delete();
      blurs.clear();
      for (const p of [fill, stroke, layer, plain, textBg]) p.delete();
      photo.delete();
      fontCollection.delete();
      provider.delete();
      // dispose() also frees the pixel buffer of a software surface.
      surface.dispose();
      if (grContext) grContext.delete();
      if (glHandle > 0) CK.deleteContext(glHandle);
      // Give the GPU memory back now rather than at garbage collection (matters on phones).
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
