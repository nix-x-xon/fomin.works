# Third-party notices

The site includes, loads or was built with the third-party materials listed below. Each remains under its own licence, and their authors keep their rights. The notice at the end of the [README](README.md) covers the owner's own code, text and graphics. Those are not offered under any of these licences.

Paths refer to this repository. Everything under `dist/` is published at the same path below the site root. For example, `dist/assets/vendor/` is served as `/assets/vendor/`.

## Software

### Buzz 1.0.19

The images in `dist/factory/buzz/` show conversations staged in a local [Buzz](https://github.com/block/buzz) workspace. The screenshots come from the [Buzz web client](https://github.com/block/buzz-app/tree/v1.0.19). Its [Bitties plugin](https://github.com/block/buzz-app/tree/v1.0.19/src/bundled/bitties) generated the four agent avatars. The Fomin mark and example dialogue belong to this portfolio.

Buzz is a project of Block, Inc. and contributors. See the [Apache 2.0 licence](https://github.com/block/buzz-app/blob/v1.0.19/LICENSE) and [upstream credits](https://github.com/block/buzz-app/blob/v1.0.19/NOTICE.md).

### Three.js r169 (0.169.0)

- Files: `dist/assets/vendor/three.module.min.js`, `GLTFLoader.js`, `BufferGeometryUtils.js`, `RGBELoader.js`. The import paths in the addon files point to the local Three.js module.
- Source: <https://github.com/mrdoob/three.js/tree/r169>
- Licence: MIT. The full text ships beside the code in [`dist/assets/vendor/THREE-LICENSE.txt`](dist/assets/vendor/THREE-LICENSE.txt).

```
Copyright © 2010-2024 three.js authors
```

### Papercraft: paper flap sound

- File: `dist/assets/paper-sound.js`, copied from the papercraft agent skill.
- Source: <https://github.com/xikhar/papercraft>. The licence below was checked against the upstream `LICENSE` file on 3 December 2026.
- Licence: MIT. A copy of this text is also published with the site in [`dist/assets/vendor/PAPERCRAFT-LICENSE.txt`](dist/assets/vendor/PAPERCRAFT-LICENSE.txt).

```
MIT License

Copyright (c) 2026 Shikhar

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Lobe Icons: AI assistant logos

- File: `dist/assets/chat-logos.svg`. It holds the ChatGPT, Claude, Gemini and Grok symbols, taken from `@lobehub/icons-static-svg` 1.107.0. The licence text is also kept inside the SVG file.
- Source: <https://github.com/lobehub/lobe-icons>
- Licence: MIT

```
MIT License

Copyright (c) 2023 LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

ChatGPT, Claude, Gemini and Grok are trademarks of their respective owners. The logos only label links that open those assistants. They do not imply endorsement.

## Fonts

The fonts are served from this site. The Host Grotesk and Atkinson Hyperlegible Mono files in `dist/assets/fonts/` are the variable Latin and Latin Extended subsets that Google Fonts serves for these families, downloaded unmodified from Google Fonts on 4 December 2026, with each family's licence beside them (`host-grotesk-OFL.txt`, `atkinson-hyperlegible-mono-OFL.txt`). The generated CV PDF (`dist/media/mykyta-fomin-cv.pdf`) and sharing image embed or render subsets of these fonts, which the licence allows.

| Font | Designers | Licence |
| --- | --- | --- |
| [Host Grotesk](https://github.com/Element-Type/HostGrotesk) | Element Type, Doğukan Karapınar, İbrahim Kaçtıoğlu. Copyright 2023 The Host Grotesk Project Authors. | [SIL Open Font License 1.1](https://openfontlicense.org/) |
| [Atkinson Hyperlegible Mono](https://github.com/googlefonts/atkinson-hyperlegible-next-mono) | Braille Institute, Applied Design Works, Elliott Scott, Megan Eiswerth, Letters From Sweden. Copyright 2020-2024 The Atkinson Hyperlegible Mono Project Authors. | [SIL Open Font License 1.1](https://openfontlicense.org/) |

The page also serves local Inter and Newsreader variable subsets from the Fontsource packages. Their SIL Open Font License texts are included in `dist/assets/fonts/LICENSE-inter.txt` and `dist/assets/fonts/LICENSE-newsreader.txt`.

## Studio lighting (CC0)

The studio HDR was downloaded from Poly Haven on 16 November 2026 and is served locally under [CC0](https://polyhaven.com/license).

| Asset | Authors | Local files |
| --- | --- | --- |
| [Studio Small 09](https://polyhaven.com/a/studio_small_09), 1K HDR | Sergej Majboroda | `dist/assets/textures/studio_small_09_1k.hdr` |

## Atelier paintings

The Atelier displays two public-domain paintings by Vincent van Gogh on its easels. Both reproductions were downloaded on 11 December 2026 and encoded as 480-pixel-wide WebP textures served from this site.

- [Sunflowers](https://commons.wikimedia.org/wiki/File:Vincent_van_Gogh_-_Zonnebloemen_-_Google_Art_Project.jpg), 1889. Van Gogh Museum, Amsterdam (Vincent van Gogh Foundation), s0031V1962. Google Art Project via Wikimedia Commons. `dist/assets/textures/atelier-sunflowers.webp`
- [Self-Portrait](https://www.nga.gov/artworks/106382-self-portrait), 1889. National Gallery of Art, Washington, Collection of Mr. and Mrs. John Hay Whitney, 1998.74.5. [Open Access image](https://api.nga.gov/iiif/54ee6643-e0f9-4b92-a1d2-441e5108724d/full/!800,800/0/default.jpg). `dist/assets/textures/atelier-self-portrait.webp`

## Data services

The city's weather scenery uses current conditions from [Open-Meteo](https://open-meteo.com/). That data is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and the page credits it visibly whenever live weather is shown. Open-Meteo returns weather data only. No media or code from Open-Meteo is included here.

## Original work

The 3D landmark models in `dist/assets/models/` are produced by the author's model generators. Façade grain, paving, rain, signs, figures and other scene details are written in code. Except for the items listed above, the site's text, graphics, video loop and poster, sharing image, icons and CV are the owner's work. They are covered by the rights notice in the README.
