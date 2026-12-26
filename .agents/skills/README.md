# Agent skills for this repo (vendored subset)

Source: [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)
at commit `2edd54a2af7234030770e862b155057df79988be`, Apache-2.0 (see `THIRD-PARTY-LICENSE.txt`).
Full install for your own agent: `npx skills add gamedev-skills/awesome-gamedev-agent-skills`

## Router for Orbital Frontier 3D

Engine detection: `package.json` depends on `three` (0.180) and `game/src/*.js` imports it,
so the engine is **three.js**. Per the upstream `router` skill: keep the pinned three.js
version, read the installed version before using APIs, and load the three.js trio first,
then one discipline for the task at hand.

| Task in this repo | Load first | Then add |
|---|---|---|
| Renderer, loop, resize, resolution budget | `threejs-scene-setup` | `performance-optimization` |
| Materials, lights, shadows, IBL, tone mapping | `threejs-materials-lighting` | `shader-programming` |
| GLB ships/districts, meshoptimizer packs, clip playback | `threejs-gltf-loading` | `create-game-assets` |
| Lookdev prompts: sky, atmosphere, volumetric light, grade | `game-visuals` | `shader-programming` / `threejs-materials-lighting` |
| Shooter structure (aim/fire/heat, enemy roles) | `fps-shooter` | `game-ai` / `camera-systems` |
| Third-person camera, collision push-in, shake hooks | `camera-systems` | `game-feel` |
| Juice: hit-stop tiers, squash, knockback, trauma shake | `game-feel` | `camera-systems` |
| Enemy steering/AI states | `game-ai` | `physics-tuning` |
| Keyboard/mouse/gamepad/touch | `input-systems` | — |
| Debris bodies, tunneling, landing feel | `physics-tuning` | `game-feel` |
| Terrain, scatter, seeded worlds, textures | `procedural-gen` | `shader-programming` |
| Sky/cloud/particle shaders | `shader-programming` | `threejs-materials-lighting` |
| Synthesized SFX/music sequencer | `audio-design` | — |
| Browser playtest of `game/dist` | `web-game-playtest` | `threejs-scene-setup` (debug probe: `?debug=1`) |

Where each skill lives in code: scene/loop `game/src/game.js`,
materials/lights `game/src/world.js` + `game/src/game.js` (`applyEnvironment`),
GLB loading `game/src/game.js` boot + `tools/optimize-glb.mjs`,
camera `updateCamera` in `game/src/game.js`, juice `triggerHitStop`/`shakeMag` in `game.js`,
nav `game/src/nav.js`, noise `game/src/noise.js`, debris `game/src/physics.js` + `effects.js`.
