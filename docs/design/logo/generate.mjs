// Five takeoff-mallard logo alternatives as 120×120 tile SVGs plus a preview page.
// Usage: node docs/design/logo/generate.mjs docs/design/logo
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];

const C = {
  night: '#0b0f17',
  green: '#3DBE7A',
  bottle: '#0f5a3a',
  bill: '#F2B33D',
  feet: '#F08A24',
  speculum: '#4A86E8',
  deep: '#1f3fae',
  chestnut: '#7a3a22',
  flank: '#d9dce1',
  wing: '#9a9184',
  sky: '#f4f7f9',
};

// The drake is drawn level in its own frame, then tipped up 26° for the jump.
const TIP = 'translate(6 -1) rotate(-26 60 62)';
const BODY =
  'M17 58 C26 50 46 46 64 48 C69 48.5 72.5 47.5 74 45.5 C73 38 76.5 29.5 84.5 28.5 C89.5 28 92.5 30.5 93.5 33.5 ' +
  'C95.5 35.5 100 37 105 38.4 C108 39.3 108 42.6 105 42.7 L94 42.4 C91.5 44.4 89 45.6 86.5 46.5 ' +
  'C85 49.5 85.5 53 85 57 C83.5 65 76 70.5 63 72 C48 73.5 33 70 23 63.5 C19 62 16.5 60 17 58Z';
const HEAD =
  'M72.5 47.6 C73.5 47 74 46.3 74 45.5 C73 38 76.5 29.5 84.5 28.5 C89.5 28 92.5 30.5 93.5 33.5 L94 42.4 ' +
  'C91.5 44.4 89 45.6 86.5 46.5 C85.6 48.5 85.4 50 85.3 51.5 C80.5 52.5 76.5 50.5 73.5 47.2Z';
const BILL = 'M93.5 33.5 C95.5 35.5 100 37 105 38.4 C108 39.3 108 42.6 105 42.7 L94 42.4 Z';
const COLLAR = 'M73.2 48.6 C77 52 81.5 53.4 85.3 53';
const BREAST =
  'M73.2 48.6 C77 52 81.5 53.4 85.3 53 C85.3 54.5 85.2 55.8 85 57 C84 62.5 80.5 66.5 75 69 C70 63 69 55 73.2 48.6Z';
const CURL = 'M27 52.6 C24.5 49 26.5 45.5 30 46.5 C31.5 47 31.8 48.8 30.6 49.6';
const EYE = [87, 34.8];

const NEAR_WING =
  'M63 56 C64 45 59 36 53 30 C46 22 36 14 22 8 L25.5 14.5 L19.5 15 L25 21 L19 22.5 L26 27.5 L21 30 ' +
  'L28.5 34 L25 37 C33 46 41 54 50 60 Z';
const FAR_WING =
  'M62.5 56 C67 44 68 28 64 6 L61 11.5 L58 7 L56.5 14 L53 11 L52.5 18 L49.5 17 L50 25 C51 37 54 47 57 57 Z';
const SPECULUM = 'M31 43 C36 49 42 54 49 57';
const LEGS = 'M48.5 76 L42.5 88.5 M54 77 L51.5 90.5';
const FEET = 'M42.5 88.5 L35.5 91.5 L43.5 92.5 Z M51.5 90.5 L45.5 94 L53.5 94.5Z';

const tile = (fill) => `<rect width="120" height="120" rx="27" fill="${fill}"/>`;
const svg = (title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">\n<title>${title}</title>\n${body}\n</svg>\n`;

const DESIGNS = [];

// Leap: one ink silhouette on a bill-yellow tile. Nothing but shape, so it holds at 16 px.
DESIGNS.push({
  slug: 'leap',
  name: 'Leap',
  note: 'One ink silhouette on a bill-yellow tile. No outlines and no inner detail, so it still reads at favicon size and prints in one colour.',
  bg: C.bill,
  svg: svg(
    'endou',
    [
      tile(C.bill),
      `<g transform="translate(0 4)">`,
      `<path d="${FAR_WING}" fill="${C.night}"/>`,
      `<g transform="${TIP}"><path d="${BODY}" fill="${C.night}"/><circle cx="${EYE[0]}" cy="${EYE[1]}" r="1.5" fill="${C.bill}"/></g>`,
      `<path d="${NEAR_WING}" fill="${C.night}" stroke="${C.bill}" stroke-width="2.4" stroke-linejoin="round"/>`,
      `<path d="${LEGS}" fill="none" stroke="${C.night}" stroke-width="2.6" stroke-linecap="round"/>`,
      `<path d="${FEET}" fill="${C.night}" stroke="${C.night}" stroke-width="1" stroke-linejoin="round"/>`,
      `</g>`,
      `<path d="M8 97 H33 M63 97 H112 M35.5 95 C34 91.5 32 89.5 28.5 88.5 M60.5 95 C61.5 91.5 63.5 89.5 67 88.5" fill="none" stroke="${C.night}" stroke-width="3" stroke-linecap="round"/>`,
      `<g fill="${C.night}"><circle cx="30.5" cy="83" r="1.7"/><circle cx="66.5" cy="82.5" r="1.7"/></g>`,
    ].join('\n'),
  ),
});

// One line: a single stroke that starts as the water, draws the duck and runs on as the water again.
const ONE_LINE =
  'M8 93 H19 C24.5 93 25 83 25.6 76.3 C29 68 40 62 50 60 C41 54 33 46 25 37 L29.5 33.5 L20 27.5 ' +
  'L25.5 25 L18.5 18 L24.5 16.5 L22 8 C36 14 46 22 53 30 C58 36 62 42 64 47 ' +
  'C68.2 44.9 70.9 42.5 71.3 40 C67.2 33.7 66.6 24.6 73.3 20.2 C77.6 17.5 81.4 18.4 83.6 20.7 ' +
  'C86.3 21.6 91 21 96.1 20.1 C99.2 19.6 100.6 22.5 98 23.9 L88 28.5 C86.6 31.4 84.9 33.5 83 35.5 ' +
  'C83 38.8 85 41.7 86.3 45.5 C88.4 53.4 84.1 61.6 73.1 68.7 C66 73 60 75.5 54 76.5 ' +
  'L48.5 88 C47.5 91 45.5 93 42 93 H112';
DESIGNS.push({
  slug: 'one-line',
  name: 'One line',
  note: 'The water rises into the tail, draws the whole drake without lifting, and runs on as the water. The same unbroken line the app draws for a route.',
  bg: C.bottle,
  svg: svg(
    'endou',
    [
      tile(C.bottle),
      `<g transform="translate(0 4)">`,
      `<path d="${ONE_LINE}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<circle cx="77.2" cy="24.9" r="2" fill="#fff"/>`,
      `</g>`,
    ].join('\n'),
  ),
});

// Surface: the tile is sky over water; the drake breaks up through the line and its feet are still under it.
const SKY = 'M0 91 V27 A27 27 0 0 1 27 0 H93 A27 27 0 0 1 120 27 V91 Z';
const drop = (x, y, r, a) =>
  `<path d="M0 ${-r * 2.4} C${r * 0.7} ${-r * 1.1} ${r} ${-r * 0.4} ${r} 0 A${r} ${r} 0 0 1 ${-r} 0 C${-r} ${-r * 0.4} ${-r * 0.7} ${-r * 1.1} 0 ${-r * 2.4}Z" transform="translate(${x} ${y}) rotate(${a})"/>`;
// `r` is the tile's corner radius (0 for the full-bleed app icons, which the OS rounds itself);
// `small` drops the underwater lines and the smallest drops for the favicon.
const surface = ({ sky, water, disc = '' }, { r = 27, small = false } = {}) => {
  const top = `M0 91 V${r} A${r} ${r} 0 0 1 ${r} 0 H${120 - r} A${r} ${r} 0 0 1 120 ${r} V91 Z`;
  const bottom = `M0 91 H120 V${120 - r} A${r} ${r} 0 0 1 ${120 - r} 120 H${r} A${r} ${r} 0 0 1 0 ${120 - r} Z`;
  const drops = small
    ? `${drop(21, 79, 2, -50)}${drop(79, 77, 2, 50)}`
    : `${drop(21, 79, 1.8, -50)}${drop(16, 86, 1.3, -70)}${drop(79, 77, 1.8, 50)}${drop(85, 85, 1.3, 70)}`;
  return svg(
    'endou',
    [
      `<rect id="tile" width="120" height="120" rx="${r}" fill="${water}"/>`,
      `<path id="sky" d="${top}" fill="${sky}"/>`,
      disc,
      `<g id="duck" transform="translate(0 4)">`,
      `<path id="far-wing" d="${FAR_WING}" fill="#7f776b"/>`,
      `<g id="body" transform="${TIP}">`,
      `<path id="flank" d="${BODY}" fill="${C.flank}"/>`,
      `<path id="breast" d="${BREAST}" fill="${C.chestnut}"/>`,
      `<path id="head" d="${HEAD}" fill="#17784a"/>`,
      `<path id="collar" d="${COLLAR}" fill="none" stroke="#fff" stroke-width="2.2"/>`,
      `<path id="bill" d="${BILL}" fill="${C.bill}"/>`,
      `<circle id="eye" cx="${EYE[0]}" cy="${EYE[1]}" r="1.4" fill="${C.night}"/>`,
      `</g>`,
      `<path id="near-wing" d="${NEAR_WING}" fill="#a39a8c" stroke="${sky}" stroke-width="2.2" stroke-linejoin="round"/>`,
      `<g id="legs" fill="${C.feet}" stroke="${C.feet}" stroke-linecap="round" stroke-linejoin="round">`,
      `<path d="M48.5 76 L44 92 M54 77 L53 94" fill="none" stroke-width="2.6"/>`,
      `<path d="M44 92 L37.5 97 L46 97.5 Z M53 94 L47 99.5 L55.5 99.5Z" stroke-width="1"/>`,
      `</g>`,
      `</g>`,
      `<path id="water" d="${bottom}" fill="${water}" fill-opacity=".75"/>`,
      small
        ? ''
        : `<path id="ripples" d="M14 101 H34 M64 101 H104 M30 109 H82" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-opacity=".3"/>`,
      `<g id="splash" fill="#fff">`,
      `<path d="M10 91 H110 M36 91 C34 86.5 31 84 27 83 M63 91 C65 86.5 68 84 72 83" fill="none" stroke="#fff" stroke-width="${small ? 2.8 : 2.2}" stroke-linecap="round"/>`,
      drops,
      `</g>`,
    ]
      .filter(Boolean)
      .join('\n'),
  );
};

// Outline: the Surface drawing as one-colour line art with no tile, so it sits on whatever is behind it.
// Lines that pass behind a wing or the body are masked away rather than painted over, which keeps the background
// see-through. The feet show under the waterline at half strength.
// `ink` is the line colour, or 'auto' for dark lines that turn white in dark mode (the favicon).
// `small` (favicon, top bar) crops to the drawing and uses heavier lines with fewer of them.
const outline = ({ ink = '#fff', small = false, bg = '' } = {}) => {
  const w = small ? 4.2 : 2.4;
  const col = ink === 'auto' ? 'currentColor' : ink;
  const fill = (d, t = '') => `<path d="${d}"${t ? ` transform="${t}"` : ''} fill="#000"/>`;
  const drops = small
    ? `${drop(21, 79, 2.6, -50)}${drop(79, 77, 2.6, 50)}`
    : `${drop(21, 79, 1.9, -50)}${drop(16, 86, 1.4, -70)}${drop(79, 77, 1.9, 50)}${drop(85, 85, 1.4, 70)}`;
  const box = small ? '4 2 112 112' : '0 0 120 120';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">\n<title>endou</title>\n` +
    [
      ink === 'auto' ? `<style>svg{color:${C.night}}@media (prefers-color-scheme:dark){svg{color:#fff}}</style>` : '',
      `<defs>`,
      `<mask id="no-wing" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160"><rect x="-20" y="-20" width="160" height="160" fill="#fff"/>${fill(NEAR_WING)}</mask>`,
      `<mask id="no-body" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160"><rect x="-20" y="-20" width="160" height="160" fill="#fff"/>${fill(NEAR_WING)}${fill(BODY, TIP)}</mask>`,
      `<mask id="no-duck" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160"><rect x="-20" y="-20" width="160" height="160" fill="#fff"/><g transform="translate(0 4)">${fill(NEAR_WING)}${fill(BODY, TIP)}</g></mask>`,
      `</defs>`,
      bg,
      `<g id="duck" transform="translate(0 4)" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">`,
      `<g mask="url(#no-body)">`,
      `<path id="far-wing" d="${FAR_WING}"/>`,
      `<path id="legs" d="M48.5 76 L45.4 87 M54 77 L53.4 87"/>`,
      small
        ? ''
        : `<g id="feet" opacity=".45"><path d="M45.4 87 L44 92 M53.4 87 L53 94"/><path d="M44 92 L37.5 97 L46 97.5 Z M53 94 L47 99.5 L55.5 99.5Z" stroke-width="${w * 0.8}"/></g>`,
      `</g>`,
      `<g id="body" mask="url(#no-wing)"><g transform="${TIP}">`,
      `<path id="flank" d="${BODY}"/>`,
      `<path id="bill" d="M94 42.4 C93.6 39.4 93.4 36.4 93.5 33.5"/>`,
      small ? '' : `<path id="neck" d="M86.5 46.5 C85.6 48.5 85.4 50 85.3 51.5 C80.5 52.5 76.5 50.5 73.5 47.2"/>`,
      `<path id="collar" d="${COLLAR}"/>`,
      small ? '' : `<path id="breast" d="M75 69 C70 63 69 55 73.2 48.6"/>`,
      `<circle id="eye" cx="${EYE[0]}" cy="${EYE[1]}" r="${small ? 2.2 : 1.6}" fill="${col}" stroke="none"/>`,
      `</g></g>`,
      `<path id="near-wing" d="${NEAR_WING}"/>`,
      `</g>`,
      `<g id="water" fill="${col}" stroke="${col}" stroke-width="${w}" stroke-linecap="round">`,
      `<path d="M10 91 H110 M36 91 C34 86.5 31 84 27 83 M63 91 C65 86.5 68 84 72 83" fill="none" mask="url(#no-duck)"/>`,
      small ? '' : `<path d="M14 101 H34 M64 101 H104 M30 109 H82" fill="none" stroke-width="1.6" opacity=".4"/>`,
      `<g stroke="none">${drops}</g>`,
      `</g>`,
    ]
      .filter(Boolean)
      .join('\n') +
    '\n</svg>\n'
  );
};
const OUTLINES = [
  {
    slug: 'outline',
    name: 'Outline',
    note: 'White lines, nothing behind them: for the top bar and anything dark.',
    ink: '#fff',
  },
  {
    slug: 'outline-dark',
    name: 'Outline, dark',
    note: 'The same lines in night ink, for light backgrounds.',
    ink: C.night,
  },
].map((v) => ({ ...v, svg: outline(v) }));

// Background alternatives for Surface; the drake stays the same on each.
const SURFACES = [
  {
    slug: 'surface',
    name: 'Deep blue',
    note: 'Today’s Surface: deep blue sky over darker water.',
    sky: C.deep,
    water: '#132a78',
  },
  {
    slug: 'surface-dusk',
    name: 'Dusk',
    note: 'Violet evening sky with the sun setting into the water; its lower half shows through the water.',
    sky: '#6a5cb4',
    water: '#241d57',
    disc: '<circle cx="101" cy="91" r="12" fill="#f6c46c"/>',
  },
  {
    slug: 'surface-night',
    name: 'Night',
    note: 'The app’s own night colour, with a full moon over the bill.',
    sky: C.night,
    water: '#16233a',
    disc: '<circle cx="104" cy="13" r="7.5" fill="#e6eaf0"/>',
  },
  {
    slug: 'surface-pond',
    name: 'Pond',
    note: 'Soft reed green over dark pond water, the colours of where mallards actually live.',
    sky: '#86b89c',
    water: '#164a3e',
  },
  {
    slug: 'surface-day',
    name: 'Clear day',
    note: 'Light midday sky over bright lake blue.',
    sky: '#55a9e2',
    water: '#1b4f99',
  },
  {
    slug: 'surface-lake',
    name: 'Lake',
    note: 'Teal sky over deep lake water, cooler and greener than the blues.',
    sky: '#2a8790',
    water: '#0e3d48',
  },
].map((v) => ({ ...v, svg: surface(v) }));

DESIGNS.push({
  slug: 'surface',
  name: 'Surface',
  note: 'Sky over water, and the drake in his real colours breaking the line between them: green head, white collar, chestnut breast and grey flanks. Its feet are still under the surface, seen through the water.',
  bg: C.deep,
  svg: SURFACES[0].svg,
});

// Plumage: the drake's real colours as flat shapes with one ink outline, like an enamel pin.
// Feet and water follow Surface: the webbed feet are still under the waterline, seen through it.
const P_WATER = '#3d7fcf';
const WATER = 'M0 91 H120 V93 A27 27 0 0 1 93 120 H27 A27 27 0 0 1 0 93Z';
const P_LEGS = 'M48.5 76 L43 89 M54 77 L51.5 90.5';
const P_FEET =
  'M43 89 L34.5 93.5 Q36.8 94.6 36 97.2 Q38.4 97.6 39.6 99.4 Z ' +
  'M51.5 90.5 L43.6 95.8 Q46 96.6 45.6 99.2 Q48.2 99.4 49.6 101 Z';
const P_SPLASH =
  [
    'M44 87.5 C42 84.5 38 81 30 78.5 C26.5 77.5 23.5 78 22 79.5 C26 80 30 82 33 87.5 Z',
    'M55 87.5 C57 84.5 61 81 69 78.5 C72.5 77.5 75.5 78 77 79.5 C73 80 69 82 66 87.5 Z',
    'M43 87.5 C44.5 85 46.2 84.4 47.4 86 C48.6 84 50.6 84 51.8 86 C53 84.4 54.6 85 56 87.5 Z',
  ]
    .map((d) => `<path d="${d}"/>`)
    .join('') +
  [
    [19, 73, 1.5, 135],
    [25.5, 70.5, 1.1, 150],
    [14, 80, 1.2, 115],
    [80, 73, 1.5, -135],
    [73.5, 70.5, 1.1, -150],
    [85, 80, 1.2, -115],
  ]
    .map(([x, y, r, a]) => drop(x, y, r, a))
    .join('');
const ink = `stroke="${C.night}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
DESIGNS.push({
  slug: 'plumage',
  name: 'Plumage',
  note: 'The drake in his real colours: bottle-green head, white collar, chestnut breast and the curled tail feather. Flat shapes in one ink outline, like an enamel pin, with the webbed feet still under the water as it splashes up.',
  bg: '#e6eff2',
  svg: svg(
    'endou',
    [
      tile('#e6eff2'),
      `<g transform="translate(0 4)">`,
      `<path d="${FAR_WING}" fill="#7f776b" ${ink}/>`,
      `<path d="${P_LEGS}" fill="none" stroke="${C.night}" stroke-width="5" stroke-linecap="round"/>`,
      `<path d="${P_LEGS}" fill="none" stroke="${C.feet}" stroke-width="2.2" stroke-linecap="round"/>`,
      `<path d="${P_FEET}" fill="${C.feet}" ${ink}/>`,
      `<g transform="${TIP}">`,
      `<path d="${BODY}" fill="${C.flank}" ${ink}/>`,
      `<path d="${CURL}" fill="none" stroke="${C.night}" stroke-width="2" stroke-linecap="round"/>`,
      `<path d="${BREAST}" fill="${C.chestnut}"/>`,
      `<path d="${HEAD}" fill="${C.bottle}"/>`,
      `<path d="${COLLAR}" fill="none" stroke="#fff" stroke-width="2.4"/>`,
      `<path d="${BILL}" fill="${C.bill}" ${ink}/>`,
      `<path d="${BODY}" fill="none" ${ink}/>`,
      `<circle cx="${EYE[0]}" cy="${EYE[1]}" r="1.4" fill="${C.night}"/>`,
      `</g>`,
      `<path d="${NEAR_WING}" fill="#a39a8c" ${ink}/>`,
      `</g>`,
      `<path d="${WATER}" fill="${P_WATER}" fill-opacity=".72"/>`,
      `<path d="M16 102 H36 M62 102 H102 M30 110 H84" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-opacity=".45"/>`,
      `<path d="M1 91 H119" fill="none" ${ink}/>`,
      `<g transform="translate(0 4)" fill="#6c9ed9" ${ink.replace('stroke-width="2"', 'stroke-width="1.6"')}>${P_SPLASH}</g>`,
    ].join('\n'),
  ),
});

// Ripples: today's line drawing in the jump pose, with rings spreading out from where it pushed off.
const line = (color, w = 2.6, fill = 'none') =>
  `fill="${fill}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
DESIGNS.push({
  slug: 'ripples',
  name: 'Ripples',
  note: 'The current line drawing, redrawn in the jump pose. Rings spread out from where the drake pushed off, one colour each, like the splits of a story.',
  bg: C.night,
  svg: svg(
    'endou',
    [
      tile(C.night),
      `<ellipse cx="45" cy="97" rx="38" ry="6.4" ${line(C.speculum, 1.8)} stroke-opacity=".55"/>`,
      `<ellipse cx="45" cy="96.5" rx="25" ry="4.2" ${line(C.bill, 1.8)} stroke-opacity=".8"/>`,
      `<ellipse cx="45" cy="96" rx="12" ry="2" ${line(C.green, 1.8)}/>`,
      `<g transform="translate(0 2)">`,
      `<path d="${FAR_WING}" ${line('#fff', 2.6, C.night)}/>`,
      `<g transform="${TIP}"><path d="${BODY}" ${line('#fff', 2.6, C.night)}/><path d="${HEAD}" ${line(C.green)}/><path d="${BILL}" ${line(C.bill, 2.6, C.night)}/><circle cx="${EYE[0]}" cy="${EYE[1]}" r="1.7" fill="#fff"/></g>`,
      `<path d="${NEAR_WING}" ${line('#fff', 2.6, C.night)}/>`,
      `<path d="M30 37.5 C36.5 45 43 50.5 52 55" ${line(C.speculum)}/>`,
      `<path d="M48.5 76 L42.5 88.5 L36 91 M54 77 L51.5 90.5 L46 93.5" ${line('#fff')}/>`,
      `</g>`,
    ].join('\n'),
  ),
});

writeOut();

function writeOut() {
  mkdirSync(join(OUT, 'chosen'), { recursive: true });
  for (const d of [...DESIGNS, ...SURFACES, ...OUTLINES]) writeFileSync(join(OUT, `${d.slug}.svg`), d.svg);
  writeFileSync(join(OUT, 'index.html'), page());
  // The chosen logo, Surface on Pond: brand master, favicon, and the full-bleed square the app icons are rendered from.
  const pond = SURFACES.find((v) => v.slug === 'surface-pond');
  writeFileSync(
    join(OUT, 'chosen/endou-logo.svg'),
    surface(pond).replace('viewBox="0 0 120 120"', 'viewBox="0 0 120 120" width="1024" height="1024"'),
  );
  writeFileSync(join(OUT, 'chosen/favicon.svg'), surface(pond, { small: true }));
  writeFileSync(join(OUT, 'chosen/icon-square.svg'), surface(pond, { r: 0 }));
  // Its one-colour outline, which the app uses: brand master, adaptive favicon, top-bar mark,
  // and the square the app icons are rendered from (on the night colour, since home screens need an opaque icon).
  writeFileSync(
    join(OUT, 'chosen/endou-logo-outline.svg'),
    outline({ ink: C.night }).replace('viewBox="0 0 120 120"', 'viewBox="0 0 120 120" width="1024" height="1024"'),
  );
  writeFileSync(join(OUT, 'chosen/favicon-outline.svg'), outline({ ink: 'auto', small: true }));
  writeFileSync(join(OUT, 'chosen/logo-outline.svg'), outline({ small: true }));
  writeFileSync(
    join(OUT, 'chosen/icon-square-outline.svg'),
    outline({ bg: `<rect width="120" height="120" fill="${C.night}"/>` }),
  );
}

function page() {
  const current = readFileSync(new URL('../../brand/endou-logo.svg', import.meta.url), 'utf8')
    .replace(/<\?xml[^>]*>/, '')
    .replace(/ width="1024" height="1024"/, '');
  const untitled = (art) => art.replace(/<title>[^<]*<\/title>\n?/, '');
  const ladder = (art, tiny = art) =>
    [64, 32, 16].map((s) => `<span class="sz" style="--s:${s}px">${s < 64 ? tiny : art}</span>`).join('');
  const row = (name, note, art, tiny = art) => `
<section>
  <div class="big">${art}</div>
  <div class="meta">
    <h2>${name}</h2>
    <p>${note}</p>
    <div class="ladder">${ladder(art, tiny)}</div>
    <div class="bar"><span class="sz" style="--s:32px">${tiny}</span><b>endou</b></div>
  </div>
</section>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>endou logo options</title>
<style>
:root{--bg:#eef0f3;--fg:#15181e;--muted:#5d6472;--rule:#d5d9df}
@media (prefers-color-scheme:dark){:root{--bg:#15181e;--fg:#eef0f3;--muted:#9aa1ad;--rule:#2a2f38}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:32px 16px 72px}
main{max-width:860px;margin:0 auto}
h1{font-size:28px;line-height:1.2;font-weight:650;letter-spacing:-.01em;margin:0 0 8px}
.lead{color:var(--muted);margin:0 0 32px;max-width:60ch}
section{display:grid;grid-template-columns:240px 1fr;gap:28px;align-items:center;padding:28px 0;border-top:1px solid var(--rule)}
.big svg,.sz svg{display:block;width:100%;height:100%}
.big{width:240px;height:240px}
h2{font-size:20px;font-weight:650;margin:0 0 6px}
.meta p{margin:0 0 18px;color:var(--muted);max-width:52ch}
.ladder{display:flex;align-items:flex-end;gap:16px;margin-bottom:16px}
.sz{display:inline-block;width:var(--s);height:var(--s);flex:none}
.bar{display:inline-flex;align-items:center;gap:10px;padding:10px 16px 10px 10px;border-radius:14px;background:#0b0f17;color:#fff}
.bar b{font-weight:650;font-size:17px;letter-spacing:-.01em}
.current .big{width:120px;height:120px}
.current{grid-template-columns:120px 1fr}
h2.group{font-size:22px;margin:40px 0 4px}
@media (max-width:640px){section,.current{grid-template-columns:1fr}.big{width:min(240px,100%);height:auto;aspect-ratio:1}}
</style></head><body><main>
<h1>A mallard taking off from the water</h1>
<p class="lead">Surface on six backgrounds, then the five original directions. Each one is shown large, then at app-icon, top-bar and favicon size, and in the top bar next to the name.</p>
<h2 class="group">Outline</h2>
${OUTLINES.map((d) => row(d.name, d.note, untitled(d.svg), untitled(outline({ ...d, small: true })))).join('')}
<h2 class="group">Surface backgrounds</h2>
${SURFACES.map((d) => row(d.name, d.note, untitled(d.svg))).join('')}
<h2 class="group">All five directions</h2>
${DESIGNS.map((d) => row(d.name, d.note, untitled(d.svg))).join('')}
<section class="current">
  <div class="big">${current}</div>
  <div class="meta"><h2>Today’s logo</h2><p>The colour Pond, for comparison.</p><div class="ladder">${ladder(current)}</div></div>
</section>
</main></body></html>
`;
}
