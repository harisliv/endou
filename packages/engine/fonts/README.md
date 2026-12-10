# Bundled fonts

The only faces a story can use. Each is a static, latin-subset WOFF2 from [Fontsource](https://fontsource.org)
(files from `https://cdn.jsdelivr.net/fontsource/fonts/<family>@5.3.1/latin-<weight>-<style>.woff2`, Fontsource
5.3.1, which repackages Google Fonts). Every family is under the SIL Open Font License 1.1 (Fontsource metadata
`license: OFL-1.1`, checked 2026-12-10); the licence text is in [`OFL.txt`](OFL.txt) and applies to each family
below with its own copyright line. Fonts ship with the app; nothing is fetched from a font service at runtime.

| Family (slug) | Face ids | Licence | Upstream | Copyright |
|---|---|---|---|---|
| Space Grotesk (`space-grotesk`) | `space-grotesk-400` `-500` `-600` `-700` | OFL-1.1 | github.com/floriankarsten/space-grotesk | Copyright 2020 The Space Grotesk Project Authors |
| Anton (`anton`) | `anton-400` | OFL-1.1 | github.com/googlefonts/AntonFont | Copyright 2020 The Anton Project Authors |
| Bebas Neue (`bebas-neue`) | `bebas-neue-400` | OFL-1.1 | github.com/dharmatype/Bebas-Neue | Copyright 2019 The Bebas Neue Project Authors |
| Archivo (`archivo`) | `archivo-500` `-700` `-900` | OFL-1.1 | github.com/Omnibus-Type/Archivo | Copyright 2020 The Archivo Project Authors |
| Barlow Condensed (`barlow-condensed`) | `barlow-condensed-500` `-700` | OFL-1.1 | github.com/jpt/barlow | Copyright 2017 The Barlow Project Authors |
| Oswald (`oswald`) | `oswald-500` `-700` | OFL-1.1 | github.com/googlefonts/OswaldFont | Copyright 2016 The Oswald Project Authors |
| Unbounded (`unbounded`) | `unbounded-500` `-800` | OFL-1.1 | github.com/googlefonts/unbounded | Copyright 2022 The Unbounded Project Authors |
| Syne (`syne`) | `syne-700` `-800` | OFL-1.1 | gitlab.com/bonjour-monde/fonderie/syne-typeface | Copyright 2019 The Syne Project Authors |
| Fraunces (`fraunces`) | `fraunces-400` `-700` | OFL-1.1 | github.com/undercasetype/Fraunces | Copyright 2020 The Fraunces Project Authors |
| Instrument Serif (`instrument-serif`) | `instrument-serif-400` `instrument-serif-400-italic` | OFL-1.1 | github.com/Instrument/instrument-serif | Copyright 2022 The Instrument Serif Project Authors |
| DM Serif Display (`dm-serif-display`) | `dm-serif-display-400` | OFL-1.1 | github.com/google/fonts (ofl/dmserifdisplay) | Copyright 2014-2017 Adobe Systems Incorporated, with Reserved Font Name 'Source'. Copyright 2019 Google LLC |
| Playfair Display (`playfair-display`) | `playfair-display-700` `-900` | OFL-1.1 | github.com/clauseggers/Playfair-Display | Copyright 2017 The Playfair Display Project Authors, with Reserved Font Name "Playfair Display" |
| JetBrains Mono (`jetbrains-mono`) | `jetbrains-mono-400` `-700` | OFL-1.1 | github.com/JetBrains/JetBrainsMono | Copyright 2020 The JetBrains Mono Project Authors |
| Space Mono (`space-mono`) | `space-mono-400` `-700` | OFL-1.1 | github.com/googlefonts/spacemono | Copyright 2016 The Space Mono Project Authors |

For the variable families (Space Grotesk, Archivo, Oswald, Unbounded, Syne, Fraunces, Playfair Display,
JetBrains Mono) these are Fontsource's static instances, one file per weight.

## Adding a face

1. Check its licence is OFL (or another licence that allows bundling) in its Fontsource metadata
   (`https://api.fontsource.org/v1/fonts/<slug>`), then download the static latin file into this folder as
   `<slug>-latin-<weight>.woff2`, or `<slug>-latin-<weight>-italic.woff2`. The face id is the name without
   `latin-`: `<slug>-<weight>` or `<slug>-<weight>-italic`.
2. `pnpm --filter @endou/engine run metrics`. It writes `metrics/<slug>.json` (advances, kerning and line
   metrics, one file per family so a scene only downloads the families it uses) and `src/fontFiles.ts`
   (face ids, file URLs and the metrics loaders). Never edit either by hand.
3. Add the family to the table above, with its copyright line (`tests/fonts.test.ts` checks every family is
   listed and covers letters, digits and the punctuation stories print).
