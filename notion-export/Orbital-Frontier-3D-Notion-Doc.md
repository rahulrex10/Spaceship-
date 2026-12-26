# Orbital Frontier 3D — Shattered Orbit

> **PS2-era (2009-style) third-person 3D action game** — run, jump, jetpack and dash behind scout pilot **Verrin** across the Sunstone terraces, the Nocturne archive and the Lumen Sky crystal platforms. Blaster in hand, through an **18-mission story campaign** with animated cutscenes, lock-on shooting, pulse-cannon strikes, boss Wardens, salvage credits and permanent upgrades.
>
> Chunky low-poly 3D, over-the-shoulder aiming, radar, combo counters, letterboxed dialogue — that whole generation, rebuilt as a modern web game. **Zero external/AI-generated assets:** every mesh, sound and texture is generated in code or comes from this repo's own Blender models. All characters, names and designs are original.

- **Repository:** https://github.com/rahulrex10/Orbital-Frontier-3D
- **Status (26 Dec 2026):** 18-mission campaign complete on `main` (PR #5 merged `6ce7973`, CI bring-up PR #7 merged `b40b029`). Web build + all logic tests pass. Android APK CI: one owner-side workflow edit pending (see *Build & CI* below); web artifact already builds green.
- **Assets in this Notion package:** screenshots + orbit video, 3D models (`.glb` ×2 + Blender `.blend`), all app/PWA icons, fonts, story data, licences — see `ASSETS-MANIFEST.md` and the `assets/` folder in this export.

## Screenshots

| File | What it shows |
|---|---|
| `assets/screenshots/home.png` | Title / home screen (legacy flight-game capture) |
| `assets/screenshots/dock.png` | Dock / hub scene |
| `assets/screenshots/jora.png` | Jora — story character |
| `assets/screenshots/orbit.mp4` | Orbit flight video (legacy prototype footage) |

## Play it

```sh
npm ci            # three.js + esbuild
npm run serve:game   # builds game/dist, serves http://127.0.0.1:8040
npm run build:game   # production bundle -> game/dist (self-contained, runs offline)
npm run test:game    # pure-logic tests: campaign, upgrades, ranks, hardening
```

Open the printed address in a WebGL2 browser. Progress (unlocked missions, credits, upgrades, ranks, settings) saves to `localStorage`.

## Controls

| Action | Keyboard + mouse | Gamepad | Touch |
|---|---|---|---|
| Move | WASD (camera-relative) | Left stick | Left virtual stick |
| Camera | Mouse (click to lock) / RMB-drag | Right stick | Drag right side |
| Fire blaster | LMB | RT | FIRE |
| Aim (shoulder cam) | RMB | LT | AIM (toggle) |
| Jump / jetpack boost | Space ×2 | A | JUMP |
| Dash (i-frames) | Shift | B | DASH |
| Lock-on | Q / Tab / middle-click | LB | LOCK |
| Melee strike | E | X | MELEE |
| Pulse cannon | Hold F, release | Hold Y | Hold PULSE |
| Pause | Esc / P | Start | ❚❚ button |

Combat tips: lock-on homes your shots; glowing cores take 2× damage; dash *through* enemy fire (untouchable mid-dash); red barrels chain-explode; smash crates for credits.

## The campaign — 18 missions, two acts + incursion + finale

12 operations adapted from the original *Hollow Gate* screenplay (`assets/story.json`, **unchanged storyboard**) + Act II + the Vale Prime incursion chapter + the true finale. Each mission: intro/outro animated cutscene, multi-objective phases (waves / reaches / relay & shelter defence / rescues / boss fights), radio chatter, rank C/B/A/S, salvage-credit rewards. Between missions, spend credits in the **Hangar** on six permanent upgrade tracks (blaster power, plating, jetpack cells, pulse cannon, servo legs, salvage magnet).

| # | Mission | District | Reward |
|---|---|---|---|
| 1 | The Last Order | Nocturne | 120 |
| 2 | The Paper Glider | Sunstone | 140 |
| 3 | Sunstone Pass | Sunstone | 160 |
| 4 | The New Map | Lumen | 200 |
| 5 | Broken Relay | Nocturne | 220 |
| 6 | The Unmarked Dead | Sunstone | 240 |
| 7 | The Hollow Gate | Lumen | 280 |
| 8 | The Price of Loyalty | Nocturne | 320 |
| 9 | Beyond the Known Sky | Lumen | 360 |
| 10 | A City on Loan | Sunstone | 400 |
| 11 | Three Roads | Lumen | 460 |
| 12 | The Open Horizon | Sunstone | 600 |
| 13 | Blank Spots on the Chart | Lumen | 650 |
| 14 | The Choir Below | Nocturne | 720 |
| 15 | Three Roads, Rebuilt | Sunstone | 800 |
| 16 | The Last Blank Spot | Lumen | 1000 |
| 17 | When the Sky Falls In (incursion — Vale Prime collapsing) | Lumen | 1200 |
| 18 | The Last Road (finale — The Hollow Warden) | Sunstone | 1500 |

**Story role of the magnetic boss:** **S-9 Vayan, the Skyshackle** — an original masked machine-priest (faceless mask, spinning halo rings) who chained Vale Prime's sky. It is the **Mission 17 penultimate boss, NOT the final boss**: breaking its shackles opens the Hollow Gate itself, leading to the true finale against **The Hollow Warden** in Mission 18.

**Enemies:** Patrol Drones (hover gun-eyes; Lumen rolls faster **Hunter** variants), Rift Walkers (quadruped gun-beasts; Nocturne rolls tanky **Siege** variants), Sentry Turrets, Warden brutes/bosses (slam shockwaves, baitable charge-telegraphs, cannon barrages, enrage at <25% HP). Difficulty scales per-mission (damage/speed/aggression/elites) via `threatForMission()`.

## Districts & environments (built from the production concept art)

- **Sunstone** — canyon terraces, launch gantry, **two-tier aqueduct** on the horizon, circling convoy of blocky haulers with blue engine bells (`buildHauler` in `world.js`).
- **Nocturne** — night archive, **ruined aqueduct ridge**, **crashed hauler** nose-down in reflective shallows with rubble + flickering beacon, archive slabs.
- **Lumen** — crystal spires, floating islets with translucent **crystal falls**, the **ringed giant planet** on the horizon.
- **Every district:** the **gate-cube** — cracked black artifact with glowing gold veins — hovering over the gate halo.
- Every mission gets a **seeded unique layout** (cover clusters/terraces) and rotating light mood — no two missions share an arena. Mission 17's incursion adds sky-collapse strikes, polarity shield mechanics and gyroscope boss rig.

## Graphics & tech (Three.js 0.180, real-time 3D)

- PBR + normal/roughness canvas textures, trim-sheet atlas, IBL env lighting, HDR-style bloom/afterimage, CRT/PS2 grade pass, raymarched clouds, planar Reflector water (PS2-mode toggle), volumetric light cones, GPU particles, motion blur (speed-reactive, damped correctly), PCFSoft shadows.
- Instanced scatter (850/420/1400), object pooling everywhere (bolts, particles, damage numbers), adaptive resolution, camera collision, meshoptimized GLB pack (846 KB vs 3.4 MB raw), `speedBlurDamp` curve, tiered hit-stop.
- **10-repo stack applied (web edition):** Wicked Engine (patterns) · Jolt-style debris physics (`physics.js`) · Effekseer-style pooled effects · FastNoise Lite (`noise.js`) terrain/PBR · GridNav A* (`nav.js`) · ozz-style `PoseBlender` (`animation.js`) · meshoptimizer GLB (`tools/optimize-glb.mjs`). No heavy native deps — everything runs in-browser.
- **Audio: 100% synthesized WebAudio, no audio files** — Night Shift recipes (firing-pulse wavetable engine, surface-noise bands, modal impacts, rumble-bar axle pairs), mood-aware synth soundtrack.
- Hardening: `finite()` math firewall, sanitized saves, NaN watchdog, safe-step frame guards, context-loss recovery, touch/gamepad capture guards, `runToken` race protection on all async mission timers.

## Settings

Pause → Settings: master/music volume, camera sensitivity, invert Y, screen shake, shadows, CRT scanlines, **PS2 MODE** (chunky pixel ratio + soft shadows). `M` mutes.

## Android APK

- `mobile/` is a thin WebView shell (secure local origin `appassets.androidplatform.net`, no network) serving the game from `game/dist`. Bundles the whole game (~4 MB), touch controls included.
- Build locally: `npm run build:game`, then JDK 17 + Android SDK 35: `cd mobile && ./gradlew assembleDebug`.
- **CI status:** *Build game + APK* workflow runs on `main` pushes/PRs. Web job green. APK job blocked on one owner-side edit to `.github/workflows/build-game.yml` (sandbox token lacks the `workflows` permission GitHub requires for workflow files): bump `android-actions/setup-android@v3` → `@v4` with `packages: platform-tools` (v3 defaults to the removed `tools` package → `sdkmanager` fails). Ready-to-apply patch (`APK-CI-FIX.patch`) + corrected template (`tools/ci/build-game.yml`, merged in PR #7) provided. After that edit, CI uploads the `orbital-frontier-3d-apk` artifact.

## Code map

| Path | What |
|---|---|
| `game/src/game.js` | Renderer, third-person camera, combat, AI, missions, HUD, saves |
| `game/src/hero.js` · `enemies.js` | Articulated low-poly models + procedural animation |
| `game/src/world.js` | Districts, sky/planet, PBR textures, terrain, colliders, set pieces |
| `game/src/effects.js` | Pooled particles, bolts, shockwaves, slash arcs, trails |
| `game/src/audio.js` | Synthesized SFX + soundtrack (Night Shift stems) |
| `game/src/story.js` · `tuning.js` | 18-mission campaign data + pure game math (logic-tested) |
| `game/src/input.js` | Keyboard/mouse, gamepad, touch — one poll API |
| `game/src/{noise,nav,physics,animation}.js` | FastNoiseLite PBR · A* nav · Jolt-style debris · pose blending |
| `tools/build-game.mjs` | esbuild → self-contained `game/dist/` |
| `tools/models.py` · `models_v2.py` | Blender generators (`web/frontier.glb`, optional v2 pack) |
| `mobile/` | Android WebView APK shell (AGP 8.7.3, Kotlin, compileSdk 35) |
| `lib/`, `scene/`, `web/` (legacy) | Original Flutter flight prototype, preserved for reference |

## Originality note

All characters, names and art are original to this project — PS2-era *style* inspired, not affiliated with any existing franchise. The magnetic-boss character was deliberately re-identified as **S-9 Vayan, the Skyshackle** (new name/designation/backstory) to keep it fully copyright-safe.

## Links

- Repository: https://github.com/rahulrex10/Orbital-Frontier-3D
- PR #5 (variance + Skyshackle/finale/environments): https://github.com/rahulrex10/Orbital-Frontier-3D/pull/5
- PR #6 (CI activation): https://github.com/rahulrex10/Orbital-Frontier-3D/pull/6
- PR #7 (CI fix: template + Gradle preBuild): https://github.com/rahulrex10/Orbital-Frontier-3D/pull/7
- Asset manifest: `ASSETS-MANIFEST.md` (in this export) — every image, model, icon, font and data file with sizes.
