# Orbital Frontier 3D — Asset Manifest

All game assets in this project. Everything is original to the repo: Blender-authored models, in-code procedural meshes/textures/animation, and live-synthesized audio — **no AI-generated images, no external asset packs**. Files below are mirrored in this export under `assets/…`; source-of-truth paths in the repo are listed for each.

_Last updated: 26 Dec 2026 (against `main@b40b029`). Total export size ≈ 8.0 MB._

## Screenshots & video — `assets/screenshots/` (repo: `docs/`)

| File | Size | Description |
|---|---|---|
| `home.png` | 311 KB | Title / home screen (legacy flight-game capture) |
| `dock.png` | 384 KB | Dock / hub scene (legacy flight-game capture) |
| `jora.png` | 230 KB | Jora — story character capture |
| `orbit.mp4` | 1.5 MB | Orbit flight video (legacy prototype) |

## 3D models — `assets/3d-models/` (repo: `web/`, `blender/`)

| File | Size | Description |
|---|---|---|
| `frontier.glb` | 3.4 MB | Raw Blender export — skyline, ships, gates, trees, moon (`tools/models.py`) |
| `frontier-opt.glb` | 846 KB | Meshoptimizer + quantized pack actually shipped/preferred by the loader (`tools/optimize-glb.mjs`) |
| `Frontier.blend` | 724 KB | Blender source scene |

Procedural 3D (generated in code, no files): hero & enemy rigs (`game/src/hero.js`, `enemies.js`), haulers (`buildHauler` in `world.js`), districts/terrain/set pieces (`world.js`), gate-cube, ringed planet, crystal falls. Optional v2 pack: `tools/models_v2.py` → `web/frontier-v2.glb` (run in Blender 4.x).

## Icons — `assets/icons/` (repo: `web/`, `mobile/app/src/main/res/`)

| File | Size | Used by |
|---|---|---|
| `favicon.png` | 1.3 KB | Web favicon |
| `Icon-192.png` | 24 KB | PWA |
| `Icon-512.png` | 129 KB | PWA |
| `Icon-maskable-192.png` | 24 KB | PWA maskable |
| `Icon-maskable-512.png` | 129 KB | PWA maskable |
| `manifest.json` | 914 B | PWA manifest |
| `mobile/ic_launcher-xxxhdpi.png` | 24 KB | Android launcher (also xxhdpi 15 KB, xhdpi 8.1 KB, hdpi/mdpi in repo) |

## Fonts — `assets/fonts/` (repo: `assets/`)

| File | Size | Licence |
|---|---|---|
| `barlow.ttf` | 107 KB | SIL OFL (`OFL.txt`) |
| `Roboto-Regular.ttf` | 168 KB | Apache-2.0 (`Roboto_LICENSE.txt`) |

## Data & licences — `assets/data/` (repo: `assets/`, `web/`)

| File | Size | Contents |
|---|---|---|
| `story.json` | 9.8 KB | Original 12-chapter screenplay data (missions 1–12 storyboard source) |
| `THREE-LICENSE.txt` | 1.1 KB | Three.js MIT licence |
| `OFL.txt` | 4.3 KB | Font licence |
| `Roboto_LICENSE.txt` | 12 KB | Font licence |

## Audio — no files

100% live-synthesized WebAudio (`game/src/audio.js`): firing-pulse wavetable engine, speed-tracked surface noise, modal impacts, rumble-bar axle pairs, mood-aware synth soundtrack (Night Shift recipes). Nothing to upload — documented here so the manifest is complete.

## Textures & animation — no files

Procedural canvas PBR (albedo/normal/roughness), trim-sheet atlas, raymarched clouds, particle VFX pools, pose-blended procedural animation — all generated at runtime (`world.js`, `effects.js`, `animation.js`, `noise.js`).

## Source code (in repo, not duplicated here)

`game/src/*.js` (13 modules), `game/test/logic.test.mjs`, `game/index.html`/`style.css`, `tools/*.mjs|py`, `mobile/` Android shell, legacy Flutter prototype (`lib/`, `scene/renderer.js`, `shaders/dust.frag`). Browse at https://github.com/rahulrex10/Orbital-Frontier-3D
