# Bundled fonts

The only faces a story can use: every family the story themes use (`packages/core/src/story/themes.ts` `FONTS`
and `BODY_FONTS`, at the weights a theme can ask for) and the faces the design directions draw with. Each is a
static WOFF2 from [Fontsource](https://fontsource.org) 5.3.1, which repackages the same Google Fonts releases
`@remotion/google-fonts` loads (files from
`https://cdn.jsdelivr.net/fontsource/fonts/<family>@5.3.1/<subset>-<weight>-<style>.woff2`). Every family comes in
its Latin subset, and in its Greek subset where Google Fonts has one (Inter, JetBrains Mono, Press Start 2P,
Syne). Fonts ship with the app; nothing is fetched from a font service at runtime.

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

For the variable families these are Fontsource's static instances, one file per weight. Archivo (not Archivo
Black) is used only by the design directions.

## How a face is used

A face id is `<slug>-<weight>` or `<slug>-<weight>-italic`. Its subsets load as one CSS family (`endou-<id>`),
each `FontFace` with its subset's `unicode-range`, and its metrics hold only the characters inside those ranges,
so the layout and the browser agree on which characters exist. A character no subset has (an emoji, Cyrillic,
Greek in a Latin-only face) is dropped before layout (`text.ts` `clean`) and never painted in a system face.

## Adding a face

1. Check its licence in its Fontsource metadata (`https://api.fontsource.org/v1/fonts/<slug>`): OFL, or another
   licence that allows bundling (add its text next to `OFL.txt` if it is new).
2. Add the family and weights to `FAMILIES` in `scripts/fetch-fonts.mjs` (`greek: true` when Fontsource lists a
   Greek subset), then `node scripts/fetch-fonts.mjs` from `packages/engine`.
3. `pnpm --filter @endou/engine run metrics`. It writes `metrics/<slug>.json` (advances, kerning and line metrics
   per face, one file per family so a scene only downloads the families it uses) and `src/fontFiles.ts` (face
   ids, subset files and the metrics loaders). Never edit either by hand.
4. Add the family to the table above, with its copyright line (`tests/fonts.test.ts` checks every family is
   listed, that every theme's faces are bundled, and that each face covers letters, digits and the punctuation
   stories print).
