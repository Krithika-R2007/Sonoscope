# NOTICE

SONOSCOPE uses third-party software, fonts and data. This file lists them with their licenses.
The full license text of every software package is in
[`public/third-party-licenses.txt`](public/third-party-licenses.txt), which is also served with the website
at `/third-party-licenses.txt`. Regenerate it after changing dependencies with `npm run licenses`.

This is a good-faith summary, not legal advice.

---

## 1. Software included in the website

These packages are bundled into the built site (`dist/`).

| Component | Version | License | Copyright |
| --- | --- | --- | --- |
| [React](https://github.com/facebook/react), React DOM, scheduler | 19.3.1 | MIT | Meta Platforms, Inc. and affiliates |
| [React Router](https://github.com/remix-run/react-router) (`react-router`, `react-router-dom`) | 7.18.7 | MIT | React Training LLC 2015–2019, Remix Software |
| `cookie`, `set-cookie-parser` (used by React Router) | 1.1.1, 2.7.3 | MIT | Roman Shtylman; Nathan Friedly |
| [TensorFlow.js](https://github.com/tensorflow/tfjs) (`@tensorflow/tfjs` and its core, converter, layers, data, CPU and WebGL backends) | 4.22.0 | Apache-2.0 (tfjs-layers: Apache-2.0 and MIT) | Google LLC |
| [long.js](https://github.com/dcodeIO/long.js) (used by TensorFlow.js) | 4.0.0 | Apache-2.0 | Daniel Wirtz |
| [seedrandom](https://github.com/davidbau/seedrandom) (used by TensorFlow.js) | 3.0.5 | MIT | 2019 David Bau |
| [pdf-lib](https://github.com/Hopding/pdf-lib), `@pdf-lib/standard-fonts` | 1.17.1, 1.0.0 | MIT | 2019 Andrew Dillon |
| [@pdf-lib/fontkit](https://github.com/Hopding/fontkit) | 1.1.1 | MIT | Devon Govett and contributors (fontkit); fork by Andrew Dillon |
| `@pdf-lib/upng` | 1.0.1 | MIT | 2017 Photopea |
| [pako](https://github.com/nodeca/pako) (used by pdf-lib) | 1.0.11 | MIT and Zlib | Vitaly Puzrin and Andrei Tuputcyn |
| [supabase-js](https://github.com/supabase/supabase-js) and its auth, functions, postgrest, realtime and storage clients, `iceberg-js` | 2.109.0 | MIT | 2020–2025 Supabase |
| `@supabase/phoenix` | 0.4.4 | MIT | 2014 Chris McCord |
| `tslib` | 2.8.1 | 0BSD | Microsoft Corporation |
| [Workbox](https://github.com/GoogleChrome/workbox) runtime (core, precaching, routing, strategies), copied into the service worker | 7.4.1 | MIT | 2018 Google LLC |

The production dependency tree also contains packages used only when TensorFlow.js runs under Node.js
(for example `node-fetch`, `yargs`, `chalk`). They are listed with their licenses in
`public/third-party-licenses.txt` and are not needed in the browser.

## 2. Build tools (not distributed)

Used to build the site, not shipped in it (apart from the Workbox runtime above):
[Vite](https://github.com/vitejs/vite) (MIT), [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) (MIT),
[vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) (MIT), and Workbox's build tools (MIT).

## 3. Fonts

Both fonts are bundled as web fonts through [Fontsource](https://fontsource.org/) and licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org/). EB Garamond is also embedded, as a subset,
in the PDF reports, which the OFL permits.

| Font | Copyright |
| --- | --- |
| EB Garamond (`@fontsource/eb-garamond` 5.3.0) | Copyright 2017 The EB Garamond Project Authors (https://github.com/octaviopardo/EBGaramond12) |
| Caveat (`@fontsource/caveat` 5.3.0) | Copyright 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat) |

The OFL text is included in `public/third-party-licenses.txt`.

## 4. Data included in the repository

### Sound class names: `src/data/yamnet-labels.json`

The 521 class names YAMNet outputs, taken from `yamnet_class_map.csv` in
[tensorflow/models](https://github.com/tensorflow/models/tree/master/research/audioset/yamnet)
(Apache-2.0). The names come from Google's [AudioSet ontology](https://github.com/audioset/ontology),
which Google Inc. makes available under the
[Creative Commons Attribution-ShareAlike 4.0 International license (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/).

Attribution: AudioSet ontology © Google Inc., CC BY-SA 4.0. Gemmeke et al., "Audio Set: An ontology and
human-labeled dataset for audio events", ICASSP 2017. To respect the ShareAlike term, this file is
distributed under CC BY-SA 4.0, whatever license the rest of the project uses.

### Magma colormap: `src/lib/spectro.js`

The 256 colours of matplotlib's magma colormap, from [BIDS/colormap](https://github.com/BIDS/colormap),
by Nathaniel J. Smith and Stéfan van der Walt, released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain dedication). Credited with thanks.

## 5. Loaded at run time (not in the repository)

| Material | Source | License |
| --- | --- | --- |
| YAMNet model (TensorFlow.js), about 15 MB, downloaded once and cached in the browser | [Google, via TF Hub / Kaggle](https://www.kaggle.com/models/google/yamnet) | Apache-2.0 |
| “Au clair de la lune”, Édouard-Léon Scott de Martinville, 9 April 1860; reconstruction by First Sounds (2008), speed corrected 2009 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:1860-Scott-Au-Clair-de-la-Lune-05-09.ogg) | Public domain |
| Supabase (optional cloud sync, off unless configured) | [supabase.com](https://supabase.com/) | Service under Supabase's terms |

## 6. Methods and references (no third-party code)

These are implemented from published descriptions; no code was copied:
A-weighting (IEC 61672 formula); the acoustic indices ACI (Pieretti et al., 2011), ADI (Villanueva-Rivera
et al., 2011), NDSI (Kasten et al., 2012) and temporal entropy (Sueur et al., 2008); the radix-2 FFT and
Hann window. The FFT, DSP, painter and phonautogram renderer are original code.

## 7. Original material

- The phonautograph illustration is an original SVG drawing, made with reference to a photograph of a
  19th-century Koenig-pattern phonautograph. The photograph is not included.
- The portrait of Scott de Martinville and the tuning-fork sketch are original stylized drawings,
  not likenesses or scans.
- The History page text is original writing that paraphrases the sources it cites.

## 8. Project license

The project's own code does not yet have a license file. Until one is added, others have no permission to
reuse it. Add a `LICENSE` file (for example MIT) if you want to allow that. Whatever you choose, the
third-party terms above still apply, including CC BY-SA 4.0 for `src/data/yamnet-labels.json`.
