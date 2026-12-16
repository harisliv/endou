// Builds the Phosphor-based sport icon preview (icons.html) from @phosphor-icons/core (MIT).
// Usage: node docs/design/activity-icons/phosphor.mjs <path to @phosphor-icons/core/assets> docs/design/activity-icons/icons.html
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [ASSETS, OUT] = process.argv.slice(2);
const read = (weight, name) => {
  const file = join(ASSETS, weight, weight === 'regular' ? `${name}.svg` : `${name}-${weight}.svg`);
  return readFileSync(file, 'utf8').match(/ d="([^"]+)"/)[1];
};

// Stroke weight of each Phosphor weight on its 256 grid.
const W = { regular: 16, fill: 16, bold: 24 };

// The rider as centrelines, traced from person-simple-bike (regular and fill share them; bold has its own).
// The leg is hip → knee → foot, the foot on a crank around the bottom bracket, so it can pedal.
const RIDER = {
  regular: {
    hand: [192, 112],
    elbow: [152, 112],
    shoulder: [120, 80],
    hip: [88, 112],
    bb: [128, 176],
    crank: 24,
    head: [164, 52, 20],
    rear: [56, 176, 32],
    front: [200, 176, 32],
  },
  bold: {
    hand: [188, 116],
    elbow: [152, 116],
    shoulder: [120, 84],
    hip: [92, 116],
    bb: [128, 180],
    crank: 24,
    head: [168, 52, 20],
    rear: [54, 178, 30],
    front: [204, 180, 28],
  },
};
RIDER.fill = RIDER.regular;

const legLengths = (r) => {
  // In the drawn pose the foot is at the bottom of the crank and the knee sits on the 45° line from the hip.
  const foot = [r.bb[0], r.bb[1] + r.crank];
  const knee = [r.bb[0], r.hip[1] + (r.bb[0] - r.hip[0])];
  return {
    thigh: Math.hypot(knee[0] - r.hip[0], knee[1] - r.hip[1]),
    shin: Math.hypot(foot[0] - knee[0], foot[1] - knee[1]),
  };
};

// Today's glyphs, lifted from SportIcon.tsx and drawn the way the component draws them.
function todayIcons() {
  const src = readFileSync(new URL('../../../apps/web/src/app/SportIcon.tsx', import.meta.url), 'utf8');
  const body = src
    .slice(src.indexOf('const roadFrame'), src.indexOf('} satisfies Record'))
    .replace(/\((\w+): number(, (\w+): number)?\)/g, (_, a, __, b) => '(' + a + (b ? ', ' + b : '') + ')')
    .replace(/: Mark\[\]/g, '');
  const GLYPHS = new Function(body + '}; return GLYPHS;')();
  const paint = (s, sport) => 'var(--' + (s ?? sport) + ', currentColor)';
  const SP = { run: 'run', 'track-run': 'run', bike: 'bike', 'bike-indoor': 'bike', swim: 'swim', 'pool-swim': 'swim' };
  return Object.fromEntries(
    Object.entries(GLYPHS).map(([name, marks]) => {
      const inner = marks
        .map((m) => {
          const col = paint(m.sport, SP[name]);
          const line =
            ' stroke="' +
            col +
            '" stroke-width="' +
            (m.w ?? 1.25) +
            '"' +
            (m.w ? '' : ' vector-effect="non-scaling-stroke"') +
            (m.dash ? ' stroke-dasharray="' + m.dash + '"' : '') +
            (m.o ? ' opacity="' + m.o + '"' : '');
          if (m.fill) return '<path d="' + m.d + '" fill="' + col + '" stroke="' + col + '" stroke-width="0.3"/>';
          if (m.dot)
            return '<circle cx="' + m.dot[0] + '" cy="' + m.dot[1] + '" r="' + m.dot[2] + '" fill="' + col + '"/>';
          if (m.c) return '<circle cx="' + m.c[0] + '" cy="' + m.c[1] + '" r="' + m.c[2] + '"' + line + '/>';
          return '<path d="' + m.d + '"' + line + '/>';
        })
        .join('');
      return [
        name,
        '<svg viewBox="1 1 22 22" fill="none" stroke-linecap="round" stroke-linejoin="round" style="overflow:visible">' +
          inner +
          '</svg>',
      ];
    }),
  );
}

const html = String.raw;
const data = {
  W,
  RIDER,
  LEGS: Object.fromEntries(Object.entries(RIDER).map(([k, r]) => [k, legLengths(r)])),
  PATHS: Object.fromEntries(
    ['regular', 'fill', 'bold'].map((w) => [
      w,
      { run: read(w, 'person-simple-run'), bike: read(w, 'person-simple-bike'), swim: read(w, 'person-simple-swim') },
    ]),
  ),
};

writeFileSync(
  OUT,
  html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>Sport icons</title>
        <style>
          :root {
            --bg: #0b0f17;
            --fg: #e8ecf3;
            --muted: #8a93a6;
            --card: #131a26;
            --line: rgba(255, 255, 255, 0.1);
            --run: #a78bfa;
            --bike: #fbbf24;
            --swim: #38bdf8;
          }
          * {
            box-sizing: border-box;
          }
          body {
            margin: 0;
            background: var(--bg);
            color: var(--fg);
            font:
              15px/1.5 system-ui,
              -apple-system,
              sans-serif;
            padding: 28px 16px 72px;
          }
          main {
            max-width: 960px;
            margin: 0 auto;
          }
          h1 {
            font-size: 24px;
            margin: 0;
            letter-spacing: -0.01em;
          }
          h2 {
            font-size: 17px;
            margin: 0;
          }
          p {
            color: var(--muted);
            margin: 6px 0 0;
            max-width: 70ch;
          }
          section {
            margin-top: 36px;
          }
          .set {
            display: grid;
            grid-template-columns: repeat(8, minmax(0, 1fr));
            gap: 8px;
            margin-top: 14px;
          }
          .set figure {
            margin: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 6px;
          }
          .set figcaption {
            font-size: 12px;
            color: var(--muted);
            text-align: center;
          }
          .set svg {
            width: 100%;
            max-width: 88px;
            aspect-ratio: 1;
          }
          .small {
            display: flex;
            flex-wrap: wrap;
            gap: 14px;
            margin-top: 12px;
            align-items: center;
          }
          .small svg {
            width: 44px;
            height: 44px;
          }
          .small span {
            font-size: 12px;
            color: var(--muted);
            width: 64px;
          }
          .tabs {
            display: flex;
            gap: 6px;
            margin-top: 14px;
            flex-wrap: wrap;
          }
          .tabs button {
            background: transparent;
            color: var(--fg);
            border: 1px solid var(--line);
            border-radius: 99px;
            padding: 6px 14px;
            font: inherit;
            font-size: 14px;
            cursor: pointer;
          }
          .tabs button[aria-pressed='true'] {
            background: var(--fg);
            color: var(--bg);
          }
          .tabs button:focus-visible {
            outline: 2px solid var(--swim);
            outline-offset: 2px;
          }
          .duo {
            display: grid;
            grid-template-columns: minmax(0, 390px) minmax(0, 1fr);
            gap: 24px;
            margin-top: 14px;
            align-items: start;
          }
          .phone {
            border-radius: 24px;
            padding: 14px 12px;
            background: radial-gradient(120% 80% at 20% 0%, #2c2350, #0e1a2c 60%, #1d1a10);
          }
          .day {
            font-size: 13px;
            color: var(--muted);
            margin: 12px 6px 6px;
          }
          .day:first-child {
            margin-top: 0;
          }
          .group {
            background: rgba(14, 18, 27, 0.62);
            border: 1px solid var(--line);
            border-radius: 14px;
            overflow: hidden;
          }
          .item {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 9px 12px;
          }
          .item + .item {
            border-top: 1px solid var(--line);
          }
          .item svg {
            width: 44px;
            height: 44px;
            flex: none;
          }
          .item b {
            display: block;
            font-weight: 600;
            font-size: 15px;
          }
          .item small {
            color: var(--muted);
            font-size: 13px;
          }
          .stage {
            border-radius: 20px;
            aspect-ratio: 9 / 16;
            max-height: 560px;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .stage svg {
            width: 78%;
          }
          .stages {
            display: flex;
            gap: 12px;
            flex-wrap: wrap;
          }
          .stages > div {
            flex: 1 1 200px;
          }
          @media (max-width: 720px) {
            .set {
              grid-template-columns: repeat(4, minmax(0, 1fr));
              row-gap: 16px;
            }
            .duo {
              grid-template-columns: 1fr;
            }
          }
          @media (prefers-reduced-motion: reduce) {
            .stage {
              animation: none;
            }
          }
        </style>
      </head>
      <body>
        <main>
          <h1>Sport icons</h1>
          <p>
            One family for every sport: Phosphor's figures (MIT), with the same strokes, round ends and grid. Each
            indoor or venue icon is the outdoor figure plus one mark drawn to the same rules: a track, a trainer, a lane
            rope.
          </p>

          <div class="tabs" id="weights" role="group" aria-label="Weight"></div>

          <section>
            <h2>The set</h2>
            <div class="set" id="set"></div>
            <div class="small" id="small"></div>
          </section>

          <section>
            <h2>In the activity list</h2>
            <div class="duo">
              <div class="phone" id="phone"></div>
              <div>
                <p>Compare with today's icons:</p>
                <div class="tabs" id="compare" role="group" aria-label="Compare"></div>
              </div>
            </div>
          </section>

          <section>
            <h2>The indoor ride animation</h2>
            <p>
              The indoor-ride icon at story size, drawn from the same centrelines. Only the crank turns; the knee
              follows it. On the left it uses the app's colours, on the right a story theme's ink and accent.
            </p>
            <div class="stages">
              <div class="stage" style="background:#0e1422"><svg id="anim1" viewBox="0 0 256 256"></svg></div>
              <div class="stage" style="background:#1f3cff"><svg id="anim2" viewBox="0 0 256 256"></svg></div>
            </div>
          </section>
        </main>
        <script>
          const DATA = ${JSON.stringify(data)};
          const fmt = (n) => +n.toFixed(2);

          // ---- Rider geometry ----
          function joint(a, b, l1, l2) {
            const dx = b[0] - a[0],
              dy = b[1] - a[1];
            const d = Math.min(Math.hypot(dx, dy), (l1 + l2) * 0.995);
            const base = Math.atan2(dy, dx);
            const bend = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
            return [a[0] + l1 * Math.cos(base - bend), a[1] + l1 * Math.sin(base - bend)];
          }
          /** The rider as stroke paths; angle is the crank angle (π/2 = the icon's pose, foot at the bottom). */
          function rider(weight, angle = Math.PI / 2) {
            const r = DATA.RIDER[weight],
              L = DATA.LEGS[weight];
            const foot = [r.bb[0] + r.crank * Math.cos(angle), r.bb[1] + r.crank * Math.sin(angle)];
            const knee = joint(r.hip, foot, L.thigh, L.shin);
            const pts = [r.hand, r.elbow, r.shoulder, r.hip, knee, foot];
            const head =
              weight === 'fill'
                ? { c: [r.head[0], r.head[1], r.head[2] + DATA.W[weight] / 2], solid: true }
                : { c: r.head };
            return {
              lines: ['M' + pts.map((p) => fmt(p[0]) + ' ' + fmt(p[1])).join('L')],
              rings: [r.rear, r.front, ...(head.solid ? [] : [head.c])],
              dots: head.solid ? [head.c] : [],
            };
          }

          // ---- Venue marks, in each base glyph's own coordinates ----
          // The trainer, as in the story: a post from the rear hub down to a foot, and a block under the front wheel.
          const floorOf = (weight) => {
            const r = DATA.RIDER[weight];
            return r.rear[1] + r.rear[2] + DATA.W[weight] / 2 + 32;
          };
          function trainer(weight) {
            const r = DATA.RIDER[weight],
              w = DATA.W[weight],
              F = floorOf(weight);
            const [fx, fy, fr] = r.front;
            const top = fy + fr + w;
            return [
              'M' + r.rear[0] + ' ' + r.rear[1] + 'V' + F + 'M' + (r.rear[0] - 28) + ' ' + F + 'H' + (r.rear[0] + 28),
              'M' + (fx - 22) + ' ' + F + 'V' + top + 'H' + (fx + 22) + 'V' + F + 'Z',
            ];
          }
          const TRACK = 'M56 264H200A20 20 0 0 1 200 304H56A20 20 0 0 1 56 264Z';
          const ROPE = 'M44 244H212';

          // ---- Rendering ----
          const SPORT = {
            run: 'run',
            'track-run': 'run',
            bike: 'bike',
            'bike-indoor': 'bike',
            swim: 'swim',
            'pool-swim': 'swim',
          };
          const NAMES = ['run', 'track-run', 'bike', 'bike-indoor', 'swim', 'pool-swim', 'duathlon', 'triathlon'];
          const LABEL = {
            run: 'Run',
            'track-run': 'Track or treadmill',
            bike: 'Ride',
            'bike-indoor': 'Indoor ride',
            swim: 'Open water',
            'pool-swim': 'Pool',
            duathlon: 'Duathlon',
            triathlon: 'Triathlon',
          };

          /**
           * One icon on the 256 grid. A venue icon shrinks its figure to make room; strokes are widened by the
           * same factor so every icon keeps the weight's stroke. Phosphor's outlines are widened by stroking
           * them in their own colour.
           */
          function icon(name, weight, color) {
            const w = DATA.W[weight];
            const c = color ?? (SPORT[name] ? 'var(--' + SPORT[name] + ')' : 'currentColor');
            const line = (d, sw, extra = '') =>
              '<path d="' +
              d +
              '" fill="none" stroke="' +
              c +
              '" stroke-width="' +
              fmt(sw) +
              '" stroke-linecap="round" stroke-linejoin="round"' +
              extra +
              '/>';
            const ring = (x, y, r, sw, col = c) =>
              '<circle cx="' +
              x +
              '" cy="' +
              y +
              '" r="' +
              r +
              '" fill="none" stroke="' +
              col +
              '" stroke-width="' +
              fmt(sw) +
              '"/>';
            // Place content with local bbox [x0, y0, x1, y1] into the 16..240 live area.
            const place = (box, inner) => {
              const s = Math.min(1, 224 / Math.max(box[2] - box[0], box[3] - box[1]));
              const tx = 128 - ((box[0] + box[2]) / 2) * s,
                ty = 128 - ((box[1] + box[3]) / 2) * s;
              return { s, open: '<g transform="translate(' + fmt(tx) + ' ' + fmt(ty) + ') scale(' + fmt(s) + ')">' };
            };
            const outline = (d, s) =>
              '<path d="' +
              d +
              '" fill="' +
              c +
              '"' +
              (s < 1 ? ' stroke="' + c + '" stroke-width="' + fmt(w / s - w) + '" stroke-linejoin="round"' : '') +
              '/>';
            const P = DATA.PATHS[weight];
            let body = '';
            if (name === 'run' || name === 'swim' || name === 'bike') {
              body = '<path d="' + P[name] + '" fill="' + c + '"/>';
            } else if (name === 'track-run') {
              const { s, open } = place([24, 24, 232, 312]);
              body = open + outline(P.run, s) + line(TRACK, w / s) + '</g>';
            } else if (name === 'pool-swim') {
              const { s, open } = place([32, 40, 224, 252]);
              body =
                open + outline(P.swim, s) + line(ROPE, w / s, ' stroke-dasharray="0 ' + fmt(168 / 5) + '"') + '</g>';
            } else if (name === 'bike-indoor') {
              const r = DATA.RIDER[weight];
              const floor = floorOf(weight);
              const { s, open } = place([
                r.rear[0] - r.rear[2] - w / 2,
                r.head[1] - r.head[2] - w / 2,
                r.front[0] + r.front[2] + w / 2,
                floor + w / 2,
              ]);
              const fig = rider(weight);
              body =
                open +
                trainer(weight)
                  .map((d, i) => (i ? line(d, w / s).replace('fill="none"', 'fill="' + c + '"') : line(d, w / s)))
                  .join('') +
                fig.lines.map((d) => line(d, w / s)).join('') +
                fig.rings.map((q) => ring(q[0], q[1], q[2], w / s)).join('') +
                fig.dots
                  .map((q) => '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="' + fmt(q[2]) + '" fill="' + c + '"/>')
                  .join('') +
                '</g>';
            } else if (name === 'duathlon') {
              body = ring(98, 128, 66, w, 'var(--run)') + ring(158, 128, 66, w, 'var(--bike)');
            } else if (name === 'triathlon') {
              body =
                ring(128, 90, 54, w, 'var(--swim)') +
                ring(93, 150, 54, w, 'var(--bike)') +
                ring(163, 150, 54, w, 'var(--run)');
            }
            return '<svg viewBox="0 0 256 256" role="img" aria-label="' + LABEL[name] + '">' + body + '</svg>';
          }

          // ---- Today's glyphs (apps/web/src/app/SportIcon.tsx), for comparison ----
          const TODAY = ${JSON.stringify(JSON.stringify(todayIcons()))};

          // ---- Page ----
          const state = { weight: 'fill', compare: 'new' };
          const FEED = [
            [
              'Today',
              [
                ['bike-indoor', 'Tempo intervals', '1:02:10 · 31.4 km'],
                ['run', 'Morning run', '52:08 · 10.2 km'],
              ],
            ],
            [
              'Yesterday',
              [
                ['pool-swim', 'Pool swim', '41:30 · 2,400 m'],
                ['track-run', '6 × 800 m', '48:12 · 9.1 km'],
              ],
            ],
            [
              'Sunday',
              [
                ['triathlon', 'Sprint triathlon', '1:18:44 · 3 legs'],
                ['bike', 'Long ride', '3:41:05 · 104 km'],
                ['swim', 'Lake swim', '32:10 · 1.6 km'],
              ],
            ],
          ];
          const today = JSON.parse(TODAY);

          function render() {
            const wt = state.weight;
            document.getElementById('set').innerHTML = NAMES.map(
              (n) => '<figure>' + icon(n, wt) + '<figcaption>' + LABEL[n] + '</figcaption></figure>',
            ).join('');
            document.getElementById('small').innerHTML =
              '<span>At 44 px</span>' + NAMES.map((n) => icon(n, wt)).join('');
            const glyph = (n) => (state.compare === 'today' ? today[n] : icon(n, wt));
            document.getElementById('phone').innerHTML = FEED.map(
              ([day, rows]) =>
                '<div class="day">' +
                day +
                '</div><div class="group">' +
                rows
                  .map(
                    ([n, t, s]) =>
                      '<div class="item">' + glyph(n) + '<div><b>' + t + '</b><small>' + s + '</small></div></div>',
                  )
                  .join('') +
                '</div>',
            ).join('');
            for (const b of document.querySelectorAll('.tabs button'))
              b.setAttribute('aria-pressed', String(state[b.dataset.k] === b.dataset.v));
          }
          function tabs(id, k, opts) {
            const el = document.getElementById(id);
            el.innerHTML = opts
              .map(([v, l]) => '<button data-k="' + k + '" data-v="' + v + '">' + l + '</button>')
              .join('');
            el.addEventListener('click', (e) => {
              const b = e.target.closest('button');
              if (b) {
                state[k] = b.dataset.v;
                render();
              }
            });
          }
          tabs('weights', 'weight', [
            ['fill', 'Fill'],
            ['regular', 'Regular'],
            ['bold', 'Bold'],
          ]);
          tabs('compare', 'compare', [
            ['new', 'New'],
            ['today', 'Today'],
          ]);
          render();

          // ---- Animation: the indoor-ride icon, pedalling ----
          const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
          function frame(t) {
            const wt = state.weight,
              w = DATA.W[wt];
            const a = Math.PI / 2 + (reduce ? 0 : (t / 1000) * Math.PI * 2 * 1.4);
            for (const [id, ink] of [
              ['anim1', 'var(--bike)'],
              ['anim2', '#ffffff'],
            ]) {
              const svg = document.getElementById(id);
              // Same drawing as the icon, with the crank angle changed.
              const r = DATA.RIDER[wt];
              const fig = rider(wt, a);
              const floor = floorOf(wt);
              const box = [
                r.rear[0] - r.rear[2] - w / 2,
                r.head[1] - r.head[2] - w / 2,
                r.front[0] + r.front[2] + w / 2,
                floor + w / 2,
              ];
              const s = Math.min(1, 224 / Math.max(box[2] - box[0], box[3] - box[1]));
              const tx = 128 - ((box[0] + box[2]) / 2) * s,
                ty = 128 - ((box[1] + box[3]) / 2) * s;
              const acc = id === 'anim2' ? '#ffe14d' : ink;
              const ln = (d, col) =>
                '<path d="' +
                d +
                '" fill="none" stroke="' +
                col +
                '" stroke-width="' +
                fmt(w / s) +
                '" stroke-linecap="round" stroke-linejoin="round"/>';
              svg.innerHTML =
                '<g transform="translate(' +
                fmt(tx) +
                ' ' +
                fmt(ty) +
                ') scale(' +
                fmt(s) +
                ')">' +
                trainer(wt)
                  .map((d, i) => (i ? ln(d, ink).replace('fill="none"', 'fill="' + ink + '"') : ln(d, ink)))
                  .join('') +
                fig.lines.map((d) => ln(d, ink)).join('') +
                fig.rings
                  .map(
                    (q, i) =>
                      '<circle cx="' +
                      q[0] +
                      '" cy="' +
                      q[1] +
                      '" r="' +
                      q[2] +
                      '" fill="none" stroke="' +
                      (i < 2 ? acc : ink) +
                      '" stroke-width="' +
                      fmt(w / s) +
                      '"/>',
                  )
                  .join('') +
                fig.dots
                  .map((q) => '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="' + fmt(q[2]) + '" fill="' + ink + '"/>')
                  .join('') +
                '</g>';
            }
            if (!reduce) requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        </script>
      </body>
    </html> `,
);
console.log('wrote', OUT);
