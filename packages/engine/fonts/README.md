# Bundled fonts

The only faces a story can use: every family the story themes use (`packages/core/src/story/themes.ts` `FONTS`
and `BODY_FONTS`, at the weights a theme can ask for) and the faces the design directions draw with. Each is a
static WOFF2 from [Fontsource](https://fontsource.org) 5.3.1, which repackages the same Google Fonts releases
the Remotion stories loaded through `@remotion/google-fonts` before the switch (files from
`https://cdn.jsdelivr.net/fontsource/fonts/<family>@5.3.1/<subset>-<weight>-<style>.woff2`). Every family comes in
its Latin subset, and in its Greek subset where Google Fonts has one (Inter, JetBrains Mono, Press Start 2P,
Syne). The six fallback families (below) come in Latin, Latin Extended and Greek. Fonts ship with the app; nothing
is fetched from a font service at runtime.

Licences (Fontsource metadata, checked 2026-12-16): every family is under the SIL Open Font License 1.1 except
Luckiest Guy and Permanent Marker, which are under the Apache License 2.0. The licence texts are in
[`OFL.txt`](OFL.txt) and [`APACHE-2.0.txt`](APACHE-2.0.txt) and apply to each family below with its own
copyright line (read from the font files' name table).

| Family (slug) | Face ids | Subsets | Licence | Copyright |
|---|---|---|---|---|
| Anton (`anton`) | `anton-400` | Latin | OFL-1.1 | Copyright 2020 The Anton Project Authors |
| Archivo Black (`archivo-black`) | `archivo-black-400` | Latin | OFL-1.1 | Copyright 2017 The Archivo Black Project Authors |
| Archivo (`archivo`) | `archivo-500` `-700` `-900` | Latin | OFL-1.1 | Copyright 2020 The Archivo Project Authors |
| Bangers (`bangers`) | `bangers-400` | Latin | OFL-1.1 | Copyright 2010 The Bangers Project Authors |
| Barlow Condensed (`barlow-condensed`) | `barlow-condensed-500` `-700` `-800` | Latin | OFL-1.1 | Copyright 2017 The Barlow Project Authors |
| Bebas Neue (`bebas-neue`) | `bebas-neue-400` | Latin | OFL-1.1 | Copyright 2019 The Bebas Neue Project Authors |
| Bungee (`bungee`) | `bungee-400` | Latin | OFL-1.1 | Copyright 2023 The Bungee Project Authors |
| Caveat (`caveat`) | `caveat-500` `-700` | Latin | OFL-1.1 | Copyright 2014 The Caveat Project Authors |
| Chakra Petch (`chakra-petch`) | `chakra-petch-500` `-600` `-700` | Latin | OFL-1.1 | Copyright 2018 The Chakra Petch Project Authors |
| DM Serif Display (`dm-serif-display`) | `dm-serif-display-400` | Latin | OFL-1.1 | Copyright 2014 - 2017 Adobe Systems Incorporated, with Reserved Font Name 'Source'. Copyright 2019 Google LLC. |
| Fraunces (`fraunces`) | `fraunces-400` `-500` `-600` `-700` `-900` | Latin | OFL-1.1 | Copyright 2020 The Fraunces Project Authors |
| Fredoka (`fredoka`) | `fredoka-400` `-500` `-600` `-700` | Latin | OFL-1.1 | Copyright 2016 The Fredoka Project Authors |
| Instrument Serif (`instrument-serif`) | `instrument-serif-400` `instrument-serif-400-italic` | Latin | OFL-1.1 | Copyright 2022 The Instrument Serif Project Authors |
| Inter (`inter`) | `inter-400` `-600` | Latin, Greek | OFL-1.1 | Copyright 2016 The Inter Project Authors |
| JetBrains Mono (`jetbrains-mono`) | `jetbrains-mono-400` `-500` `-600` `-700` `-800` | Latin, Greek | OFL-1.1 | Copyright 2020 The JetBrains Mono Project Authors |
| Luckiest Guy (`luckiest-guy`) | `luckiest-guy-400` | Latin | Apache-2.0 | Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI). All rights reserved. Available under the Apache 2.0 licence. |
| Orbitron (`orbitron`) | `orbitron-500` `-700` `-900` | Latin | OFL-1.1 | Copyright 2018 The Orbitron Project Authors, with Reserved Font Name: "Orbitron". |
| Oswald (`oswald`) | `oswald-500` `-600` `-700` | Latin | OFL-1.1 | Copyright 2016 The Oswald Project Authors |
| Permanent Marker (`permanent-marker`) | `permanent-marker-400` | Latin | Apache-2.0 | Copyright (c) 2010 by Font Diner, Inc. All rights reserved. |
| Playfair Display (`playfair-display`) | `playfair-display-600` `-700` `-800` `-900` | Latin | OFL-1.1 | Copyright 2017 The Playfair Display Project Authors, with Reserved Font Name "Playfair Display". |
| Press Start 2P (`press-start-2p`) | `press-start-2p-400` | Latin, Greek | OFL-1.1 | Copyright 2012 The Press Start 2P Project Authors, with Reserved Font Name "Press Start 2P" |
| Rajdhani (`rajdhani`) | `rajdhani-500` `-700` | Latin | OFL-1.1 | Copyright (c) 2014 Indian Type Foundry |
| Righteous (`righteous`) | `righteous-400` | Latin | OFL-1.1 | Copyright (c) 2011 by Brian J. Bonislawsky DBA Astigmatic (AOETI), with Reserved Font Name "Righteous" |
| Rubik Mono One (`rubik-mono-one`) | `rubik-mono-one-400` | Latin | OFL-1.1 | Copyright (c) 2013, 2014, Hubert and Fischer, Philipp Hubert, Sebastian Fischer |
| Space Grotesk (`space-grotesk`) | `space-grotesk-400` `-500` `-600` `-700` | Latin | OFL-1.1 | Copyright 2020 The Space Grotesk Project Authors |
| Space Mono (`space-mono`) | `space-mono-400` `-700` | Latin | OFL-1.1 | Copyright 2016 The Space Mono Project Authors |
| Staatliches (`staatliches`) | `staatliches-400` | Latin | OFL-1.1 | Copyright 2018 The Staatliches Project Authors |
| Syne (`syne`) | `syne-500` `-700` `-800` | Latin, Greek | OFL-1.1 | Copyright 2019 The Syne Project Authors |
| Teko (`teko`) | `teko-500` `-600` `-700` | Latin | OFL-1.1 | Copyright 2023 The Teko Project Authors |
| Unbounded (`unbounded`) | `unbounded-500` `-700` `-800` `-900` | Latin | OFL-1.1 | Copyright 2022 The Unbounded Project Authors |
| Dela Gothic One (`dela-gothic-one`) | `dela-gothic-one-400` | Latin, Latin Ext., Greek (fallback) | OFL-1.1 | Copyright 2020 The Dela Gothic Project Authors (https://github.com/syakuzen/DelaGothic) |
| Geologica (`geologica`) | `geologica-400` `-500` `-600` `-700` `-800` `-900` | Latin, Latin Ext., Greek (fallback) | OFL-1.1 | Copyright 2020 The Geologica Project Authors (https://github.com/googlefonts/geologica) |
| M PLUS Rounded 1c (`m-plus-rounded-1c`) | `m-plus-rounded-1c-400` `-500` `-700` `-800` `-900` | Latin, Latin Ext., Greek (fallback) | OFL-1.1 | Copyright 2016 The Rounded M+ Project Authors. |
| Mansalva (`mansalva`) | `mansalva-400` | Latin, Latin Ext., Greek (fallback) | OFL-1.1 | Copyright 2022 The Mansalva Project Authors (https://github.com/carolinashort/mansalva) |
| Noto Serif (`noto-serif`) | `noto-serif-400` `-500` `-600` `-700` `-800` `-900` `noto-serif-400-italic` | Latin, Latin Ext., Greek (fallback) | OFL-1.1 | Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic) |
| Sofia Sans Extra Condensed (`sofia-sans-extra-condensed`) | `sofia-sans-extra-condensed-700` `-800` `-900` | Latin, Latin Ext., Greek (fallback) | OFL-1.1 | Copyright 2019 The Sofia Sans Project Authors (https://github.com/lettersoup/Sofia-Sans) |

For the variable families these are Fontsource's static instances, one file per weight. Archivo (not Archivo
Black) is used only by the design directions.

## How a face is used

A face id is `<slug>-<weight>` or `<slug>-<weight>-italic`. Its subsets load as one CSS family (`endou-<id>`),
each `FontFace` with its subset's `unicode-range`, and its metrics hold only the characters inside those ranges,
so the layout and the browser agree on which characters exist. A face's Latin file loads with the face; its other
files load only when a text on screen needs them (`src/fonts.ts`, the backend's `prepare`).

A character a face lacks is painted by the face's fallback (`src/fallbacks.ts`), scaled so its capitals stand as tall
as the face's own (the ratio of the two cap heights, kept within 0.75–1.4), on the same baseline. The layout cuts
a line into runs by the face that paints them and measures each with its own advances and kerning (`text.ts`
`glyphFace`, `faceRuns`); the line is still one text in one box, shrinking and then ending in an ellipsis as a
whole. A character no face in the chain has (an emoji, Cyrillic) is dropped before layout (`text.ts` `clean`) and
never painted in a system face. The same faces paint on every device.

## Fallback faces

Most theme families are Latin only, so without these a Greek activity title or place name would vanish. Each
theme family falls back on one family with Greek (and Latin Extended, which also paints the Polish, Czech or
Turkish letters no theme face has, and the Latin a few faces miss: Orbitron's middle dot and ØÐÞ, Rubik Mono's ß).
They were picked from the open-licence families with Greek on Google Fonts by setting a Greek title beside each
theme face (`Πρωινό τρέξιμο · ΑΘΗΝΑ`) and comparing proportions (average capital and lower-case width over cap
height) and stroke weight; the weight a face maps to follows how heavy it looks, not its number.

| Theme families | Fallback | Weights (theme → fallback) | Why |
|---|---|---|---|
| Anton, Bebas Neue, Oswald, Teko, Barlow Condensed, Staatliches, Bangers | Sofia Sans Extra Condensed | Anton 400→900, Bebas 400→700, Oswald and Teko 500/600/700→700/800/900, Barlow 500/700/800→700/800/900, Staatliches 400→800, Bangers 400→900 | The narrowest Greek on Google Fonts: its capitals are 0.57–0.69 cap heights wide, like Anton (0.56), Bebas (0.58) and Teko (0.67); straight-sided condensed grotesque like all of them. |
| Space Grotesk, Archivo Black, Archivo, Unbounded, Orbitron, Chakra Petch, Rajdhani; Inter, Syne, JetBrains Mono, Press Start 2P (Latin Extended only) | Geologica | same weight; Archivo Black 400→900, Press Start 2P 400→700 | A geometric grotesque from 100 to 900 with wide capitals (0.99–1.04): close to Space Grotesk and Chakra Petch at text weights, and heavy enough for Archivo Black and Unbounded at 900. Wide technical faces (Orbitron) have no Greek counterpart; Geologica is the nearest that stays readable. |
| Bungee, Rubik Mono One | Dela Gothic One | 400 | A blocky, ultra-heavy display face with wide capitals (1.27), like Rubik Mono One (1.21) and Bungee's heavy blocks. |
| Fredoka, Righteous, Luckiest Guy | M PLUS Rounded 1c | Fredoka 400/500/600/700→400/500/700/800, Righteous 400→700, Luckiest Guy 400→900 | Rounded terminals and soft geometric forms like Fredoka and Righteous, up to a 900 for Luckiest Guy's heavy cartoon letters. |
| Playfair Display, DM Serif Display, Instrument Serif (and its italic), Fraunces | Noto Serif | same weight; DM Serif Display 400→700 | A contrasted serif from 400 to 900 with an italic; Noto Serif Display's Greek capitals came out at text weight in the heavy styles, so the text cut is used. |
| Caveat, Permanent Marker | Mansalva | 400 | A brush-marker hand: the nearest Greek to Permanent Marker, and heavy enough beside Caveat's bold. |
| Space Mono | JetBrains Mono (already bundled) | 400→400, 700→700 | Monospaced, with Greek; its own fallback (Geologica) covers Latin Extended. |

Sizes: a Greek file is 5–16 kB (Sofia Sans Extra Condensed 6 kB, Geologica 6 kB, Dela Gothic One 5 kB, M PLUS
Rounded 1c 8 kB, Noto Serif 9–10 kB, Mansalva 16 kB), and a theme loads only the weights it maps to, only when a
text contains Greek. Each fallback face's metrics are their own file (2–10 kB gzipped, only the Greek kerned),
loaded with the theme's faces so layout stays synchronous.

## Adding a face

1. Check its licence in its Fontsource metadata (`https://api.fontsource.org/v1/fonts/<slug>`): OFL, or another
   licence that allows bundling (add its text next to `OFL.txt` if it is new).
2. Add the family and weights to `FAMILIES` in `scripts/fetch-fonts.mjs` (`greek: true` when Fontsource lists a
   Greek subset, `fallback: true` for a fallback family), then `node scripts/fetch-fonts.mjs` from
   `packages/engine`. A new theme family also needs its fallback in `src/fallbacks.ts` and the table above.
3. `pnpm --filter @endou/engine run metrics`. It writes `metrics/<slug>.json` (advances, kerning and line metrics
   per face, one file per family so a scene only downloads the families it uses, one per face for a fallback
   family) and `src/fontFiles.ts` (face
   ids, subset files and the metrics loaders). Never edit either by hand.
4. Add the family to the table above, with its copyright line (`tests/fonts.test.ts` checks every family is
   listed, that every theme's faces are bundled, and that each face covers letters, digits and the punctuation
   stories print).
