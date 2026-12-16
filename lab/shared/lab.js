// Shared helpers for the engine lab: device facts, a results panel per test, saving runs.
// Runs save to the artifact's database when the page is opened on claude.ai, so Claude
// can read every device's results; elsewhere they stay on screen with a Copy button.

/** Everything about this device and browser that decides whether the engine can run. */
export async function deviceInfo() {
  const nav = navigator;
  const info = {
    userAgent: nav.userAgent,
    platform: nav.userAgentData?.platform ?? nav.platform ?? '',
    mobile: nav.userAgentData?.mobile ?? /Mobi|Android|iPhone|iPad/.test(nav.userAgent),
    cores: nav.hardwareConcurrency ?? null,
    memoryGB: nav.deviceMemory ?? null,
    dpr: devicePixelRatio,
    screen: `${screen.width}×${screen.height}`,
    inIframe: window.top !== window,
    features: {},
  };
  const f = info.features;
  f.videoEncoder = typeof VideoEncoder !== 'undefined';
  f.videoFrame = typeof VideoFrame !== 'undefined';
  f.offscreenCanvas = typeof OffscreenCanvas !== 'undefined';
  f.worker = typeof Worker !== 'undefined';
  f.fontFace = typeof FontFace !== 'undefined';
  f.webgpu = !!nav.gpu;
  try {
    const c = document.createElement('canvas');
    f.webgl2 = !!c.getContext('webgl2');
  } catch {
    f.webgl2 = false;
  }
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    f.canvasLetterSpacing = 'letterSpacing' in ctx;
    f.canvasFilterProperty = 'filter' in ctx;
  } catch {
    f.canvasLetterSpacing = false;
    f.canvasFilterProperty = false;
  }
  // The smallest valid wasm module. A page CSP without 'wasm-unsafe-eval' makes this throw.
  try {
    await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    f.wasm = true;
  } catch (e) {
    f.wasm = false;
    f.wasmError = String(e?.message ?? e);
  }
  f.share = typeof nav.share === 'function';
  // WebCodecs needs a secure context; a webview's custom scheme (capacitor://) may not be one.
  f.secureContext = window.isSecureContext;
  info.scheme = location.protocol;
  return info;
}

/** A short device name for lists: "iPhone · Safari 26", "Android · Chrome 142". */
export function deviceLabel(info) {
  const ua = info.userAgent;
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac OS X/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'Unknown';
  let browser = 'Browser';
  let m;
  if ((m = ua.match(/Firefox\/(\d+)/)) || (m = ua.match(/FxiOS\/(\d+)/))) browser = `Firefox ${m[1]}`;
  else if ((m = ua.match(/EdgA?\/(\d+)/))) browser = `Edge ${m[1]}`;
  else if ((m = ua.match(/CriOS\/(\d+)/))) browser = `Chrome ${m[1]}`;
  else if ((m = ua.match(/Chrome\/(\d+)/))) browser = `Chrome ${m[1]}`;
  else if ((m = ua.match(/Version\/(\d+(?:\.\d+)?).*Safari/))) browser = `Safari ${m[1]}`;
  else if (/AppleWebKit/.test(ua)) browser = 'WebKit view';
  if (/Claude/i.test(ua)) browser += ' (Claude app)';
  return `${os} · ${browser}`;
}

let dbPromise = null;
/** The artifact database, or null when the page isn't running on claude.ai. */
export function getDb() {
  if (!dbPromise) dbPromise = window.claude?.use ? window.claude.use('db').catch(() => null) : Promise.resolve(null);
  return dbPromise;
}

/**
 * Saves one test run. Returns 'saved' or 'local'.
 * @param {string} test test id, e.g. 'encode'
 * @param {object} device deviceInfo()
 * @param {object} results JSON-serializable results from the test
 */
export async function saveRun(test, device, results) {
  const doc = { test, at: Date.now(), device: deviceLabel(device), deviceInfo: device, results };
  const db = await getDb();
  if (!db) return 'local';
  try {
    await db.collection('runs').add(JSON.parse(JSON.stringify(doc)));
    return 'saved';
  } catch (e) {
    console.warn('save failed', e);
    return 'local';
  }
}

/** Small stats over a list of per-frame times. */
export function stats(ms) {
  if (!ms.length) return null;
  const s = [...ms].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    n: s.length,
    mean: +(sum / s.length).toFixed(2),
    p50: +q(0.5).toFixed(2),
    p95: +q(0.95).toFixed(2),
    max: +s[s.length - 1].toFixed(2),
  };
}

/** FNV-1a over RGBA bytes, sampled every 7th byte so it stays fast on 8 MB frames. Hex string. */
export function checksum(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 7) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * A small JPEG data URL of a canvas or RGBA frame, for saving with results (about 20 KB).
 * @param {CanvasImageSource | {data: Uint8ClampedArray, width: number, height: number}} src
 */
export function thumbnail(src, width = 270) {
  let source = src;
  if (src && src.data && !(src instanceof HTMLCanvasElement)) {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(src.data), src.width, src.height), 0, 0);
    source = c;
  }
  const w = source.width;
  const h = source.height;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = Math.round((h / w) * width);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

/** Lets the viewer save a file, through the artifact's downloads capability when present. */
export async function offerDownload(blob, filename) {
  try {
    const downloads = window.claude?.use ? await window.claude.use('downloads') : null;
    if (downloads) {
      await downloads.save({ filename, data: blob });
      return true;
    }
  } catch (e) {
    console.warn('download failed', e);
  }
  return false;
}

/**
 * The panel a test writes into. Tests call these, the hub page renders them.
 * @param {HTMLElement} root the test's card body
 */
export function createPanel(root) {
  root.replaceChildren();
  const statusEl = el('div', 'panel-status');
  const metricsEl = el('dl', 'panel-metrics');
  const stage = el('div', 'panel-stage');
  const logEl = el('pre', 'panel-log');
  root.append(statusEl, metricsEl, stage, logEl);
  const metrics = new Map();
  return {
    /** Free area for canvases, videos and images the test wants to show. */
    stage,
    status(text, state = 'running') {
      statusEl.textContent = text;
      statusEl.dataset.state = state;
    },
    metric(label, value, tone) {
      let row = metrics.get(label);
      if (!row) {
        const dt = el('dt', '', label);
        const dd = el('dd');
        metricsEl.append(dt, dd);
        row = dd;
        metrics.set(label, dd);
      }
      row.textContent = String(value);
      if (tone) row.dataset.tone = tone; // 'good' | 'warn' | 'bad'
    },
    log(...parts) {
      logEl.textContent += parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ') + '\n';
      logEl.scrollTop = logEl.scrollHeight;
    },
  };
}

function el(tag, className = '', text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

/** Waits a frame so the page can paint progress between heavy steps. */
export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
/**
 * Yields to the event loop without waiting for a paint (works in hidden tabs too).
 * A MessageChannel post, not setTimeout(0), which browsers clamp to about 4 ms.
 */
const yieldChannel = new MessageChannel();
const yieldQueue = [];
yieldChannel.port1.onmessage = () => yieldQueue.shift()?.();
export const yieldNow = () =>
  new Promise((r) => {
    yieldQueue.push(r);
    yieldChannel.port2.postMessage(0);
  });
