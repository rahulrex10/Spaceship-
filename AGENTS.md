# Orbital Frontier 3D — Shattered Orbit

Three.js (0.180, pinned in `package.json`) third-person action game. **Before game work,
open `.agents/skills/README.md`** — it routes tasks to vendored gamedev skills
(three.js scene/materials/GLTF, game-feel, camera, performance, …) and says which
skill covers which file.

- Game source: `game/src/` (entry `game.js`; world `world.js`, hero `hero.js`, enemies `enemies.js`)
- Build web version: `npm ci --ignore-scripts && npm run build:game` → `game/dist/`
- Logic tests: `npm run test:game`
- Serve locally: `npm run serve:game` (port 8040) or `python3 tools/play-game.py`
- GLB pipeline: Blender-v1 `web/frontier.glb`; `npm run optimize:glb` → `web/frontier-opt.glb` (meshoptimizer)
- Android APK: GitHub Actions template at `tools/ci/build-game.yml` (see README)
- Debug probe: append `?debug=1` to expose `window.renderer/scene/camera` for playtest skills
