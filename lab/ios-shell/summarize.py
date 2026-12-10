# One line per test from a results JSONL written by server.py. Usage: python3 summarize.py <out.jsonl>
import json, sys
for l in open(sys.argv[1]):
    r = json.loads(l); res = r.get('results') or {}
    sh = r.get('shell', 'safari'); i = r['id']
    if i == 'start':
        d = r['device']; print(sh, 'scheme', d.get('scheme'), 'secure', d['features'].get('secureContext'), 'wasm', d['features'].get('wasm'), 'VideoEncoder', d['features'].get('videoEncoder'), 'filter', d['features'].get('canvasFilterProperty'))
    elif i == 'encode':
        p = res.get('playback', {}); hp = res.get('highProfile', {})
        print(sh, 'encode', res.get('supported'), res.get('config', {}).get('codec'), res.get('encodeMs'), 'ms', res.get('realtimeFactor'), 'x', 'play', p.get('ok'), p.get('frameAtSeek'), 'high', hp.get('ok'), hp.get('error', '')[:60], res.get('error', ''))
    elif i == 'canvas2d':
        print(sh, 'canvas2d draw p50/p95', res.get('drawMs', {}).get('p50'), res.get('drawMs', {}).get('p95'), 'rt', res.get('realtimeFactor'), 'blur', res.get('features', {}).get('blur'), 'preview', res.get('previewFps'), res.get('error', ''))
    elif i == 'canvaskit':
        f = res.get('features', {})
        print(sh, 'canvaskit', res.get('supported'), 'load', res.get('loadMs'), 'path', res.get('load', {}).get('path'), 'draw p50', res.get('drawMs', {}).get('p50'), 'rt', res.get('realtimeFactor'), 'msaa', f.get('msaaTrial', {}).get('picked'), res.get('error', '') or res.get('reason', ''))
    elif i == 'export':
        for k in ('canvas2d', 'canvaskit'):
            e = res.get(k, {}); print(sh, 'export', k, e.get('ok'), e.get('totalMs'), 'ms', e.get('realtimeFactor'), 'x', 'via2d', e.get('via2d'), 'play', (e.get('playback') or {}).get('ok'), e.get('error', ''))
    else:
        print(sh, i)
