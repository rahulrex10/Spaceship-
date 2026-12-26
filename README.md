# Orbital Frontier 3D — Shattered Orbit (React)

A PS2-era style **third-person 3D action game** rewritten as a **React + Vite + TypeScript** web application powered by Three.js (`0.180.0`). Run, jump, jetpack, and dash behind scout pilot **Verrin** across Sunstone, Nocturne, and Lumen Sky through an **18-mission story campaign** with cutscenes, lock-on combat, pulse-cannon strikes, boss Wardens, salvage credits, and permanent hangar upgrades.

## Development & Build

```sh
npm install
npm run dev        # starts Vite dev server on http://0.0.0.0:3000
npm run lint       # TypeScript type-check (tsc --noEmit)
npm run build      # production bundle in dist/
npm run preview    # preview production build on port 3000
npm run test:game  # pure-logic tests for campaign data, upgrades, nav, physics, noise & ranks
```

Progress (unlocked missions, credits, upgrades, mission ranks, and settings) persists in `localStorage`.

## Controls

| Action | Keyboard + mouse | Gamepad | Touch |
|---|---|---|---|
| Move | WASD (camera-relative) | Left stick | Left virtual stick |
| Camera | Mouse (click canvas to lock) or drag | Right stick | Drag right side |
| Fire blaster | LMB | RT | FIRE |
| Aim (shoulder cam) | RMB | LT | AIM (toggle) |
| Jump / jetpack boost | Space, Space again mid-air | A | JUMP |
| Dash (i-frames) | Shift | B | DASH |
| Lock-on | Q / Tab / middle-click | LB | LOCK |
| Melee strike | E | X | MELEE |
| Pulse cannon | Hold F, release to fire | Hold Y | Hold PULSE |
| Pause | Esc / P | Start | ❚❚ button |

## Project Structure

- `src/App.tsx` — React application shell managing screens, save state, and the Three.js engine lifecycle.
- `src/components/` — React UI screens (`TitleScreen`, `MissionSelectScreen`, `BriefingScreen`, `ShopScreen`, `SettingsScreen`, `HelpScreen`, `PauseModal`, `DeadModal`, `ResultModal`, `CutsceneOverlay`, `LoadingScreen`, `GameHud`).
- `src/game/` — Three.js engine modules (`game.js`, `world.js`, `hero.js`, `enemies.js`, `effects.js`, `audio.js`, `input.js`, `story.js`, `tuning.js`, `nav.js`, `noise.js`, `physics.js`, `animation.js`) mounted via `mountGame(canvas, callbacks)`.
- `src/styles/game.css` — Preserved PS2-era launcher and HUD styling.
- `src/types/game.ts` — Shared TypeScript interfaces for screens, save data, settings, missions, and results.
- `public/` — Static assets (`frontier-opt.glb`, `frontier.glb`, `barlow.ttf`, icons, `manifest.json`, `favicon.png`, `THREE-LICENSE.txt`).
- `assets/`, `blender/`, `docs/` — Source fonts, story data, Blender project, and reference screenshots.

## Notes

- The legacy Flutter/Dart prototype (`lib/`, `test/`, `web/`, `pubspec.yaml`, `scene/`, `shaders/`) was removed after migrating to React + Vite + TypeScript.
- Optional Blender v2 asset pack (`frontier-v2.glb`) is not included; built-in procedural meshes are used automatically as fallback.
- Three.js license: `public/THREE-LICENSE.txt`. Fonts: `assets/` (Barlow, Roboto — OFL).
