# SIDiver — Third-Party Notices

SIDiver is distributed under the Apache License 2.0 (see `LICENSE`).

## Upstream foundation

- **Open Skydive** — Copyright Valen Team and contributors. Licensed under Apache-2.0.
  Source: https://github.com/Valen-Team/open-skydive (v0.6.5, commit 3f4dbd3)
  SIDiver is built on this codebase; original notices and license remain in effect.
- **MiniSkydive** — Copyright MiG, Nanjing University and contributors. Licensed under Apache-2.0.
  Source: https://github.com/MiG-NJU/MiniSkydive
  SIDiver's cross-session Computer Memory concept and full-duplex/fast-slow design were informed by MiniSkydive; no MiniSkydive binary or Python sidecar is bundled.
- **Freefall** — Copyright Walid Boulanouar and contributors. Licensed under the MIT License.
  Source: https://github.com/walidboulanouar/freefall
  SIDiver's Privacy Guard, no-typed-text persistence, credential exclusion and dry-run/guide-first principles were informed by Freefall; no Freefall code or binary is bundled.
- **@ybouane/liquidglass** — Copyright the liquidglass authors. Licensed under the MIT License.
  Source: https://github.com/ybouane/liquidglass (v1.0.3)
  SIDiver's Liquid Glass theme (`ui/liquid-glass.mjs`) adapts its rounded-SDF, biconvex refraction, chromatic aberration, Fresnel, Blinn-Phong specular highlight and drop-shadow WebGL shaders; it is re-implemented on a single shared WebGL context and no npm runtime dependency is bundled.
- **OpenSky** — Copyright (c) 2026 Saad Kamal and Opensky contributors. Licensed under the MIT License.
  Source: https://github.com/saadkamal/opensky (v0.9.14)
  SIDiver's 67-language exact quick phrases (`src/quick-phrases.mjs`) are adapted from OpenSky's `app/phrases.json` and `app/languages.js`; OpenSky's night-sky/alpine-ridge visual language and readable type scale informed the Liquid Glass theme (re-rendered in monochrome). No OpenSky binary is bundled.
- **ThinkFlowLab openSkydive** — Copyright ThinkFlowLab and contributors. Licensed under the Apache License 2.0.
  Source: https://github.com/thinkflowlab/openSkydive (v0.3.2)
  Design reference only: the "one glass material, two shapes" surface discipline, hairline 12px grid line icons and dark-glass vocabulary informed SIDiver's monochrome glass layer (`ui/mono.css`, `ui/icons.mjs`); no ThinkFlowLab code or binary is bundled.
- **UllrAI OpenSkydive** — Copyright UllrAI and contributors. Licensed under the Apache License 2.0.
  Source: https://github.com/UllrAI/OpenSkydive
  Design reference only: restrained translucency, thin edges, clear text-based state labels, pill tabs and type scale (`docs/design.md`, `docs/prototype.css`) informed SIDiver's monochrome design system; no UllrAI code or binary is bundled.

## Runtime and build dependencies

- **Electron** 45.7.0 — MIT License — https://github.com/electron/electron
- **React** 19 and **React DOM** 19 — MIT License — Copyright Meta Platforms, Inc. and affiliates — https://github.com/facebook/react (bundled into `ui/react-shell.js`, used to render the app chrome)
- **Koffi** 3.5.0 — MIT License — https://github.com/Koromix/koffi
- **sherpa-onnx-node** 2.0.4 and **sherpa-onnx** native runtimes — Apache-2.0 — https://github.com/k2-fsa/sherpa-onnx
- **ONNX Runtime** — MIT License — https://github.com/microsoft/onnxruntime
- Optional zh-en streaming Zipformer model — Apache-2.0 — k2-fsa/sherpa-onnx ASR models; see `NOTICE-x-asr-model.txt` when bundled.
- **NSIS** (build tool only) — zlib/libpng License — https://nsis.sourceforge.io

Full dependency license texts are included in the installed `resources/app` directory and in upstream `docs/licenses/` and `tools/licenses/`.

## Interaction design reference

- **DawnUI** — Copyright 2026 清晨方白晓 (Fang Baixiao in the morning). Licensed under the PolyForm Noncommercial License 1.0.0.
  Source: https://github.com/csuyincs-creator/dawnui
  `ui/dawn.css` and `ui/dawn.mjs` are an original, dependency-free implementation of interaction patterns selected from DawnUI (tapered elastic tab ink, elastic switches, magnetic tilt cards, prompt composer with slash commands and recall, monochrome voice-pulse orb, honest-thinking activity timeline, workflow command search, toast stack, and command palette). No DawnUI source file, runtime, or bundle is included. The license text and Required Notice are retained in `licenses/DawnUI-LICENSE.md`.