// Compress a GLB with meshoptimizer (vertex quantization + EXT_meshopt_
// compression) via @gltf-transform/cli, fetched on demand with npx.
// Usage: node tools/optimize-glb.mjs [input.glb] [output.glb]
//        npm run optimize:glb
// Output for web/frontier.glb is web/frontier-opt.glb, which the game
// loads preferentially (see game/src/game.js boot + MeshoptDecoder).
import { spawnSync } from 'node:child_process';
import { statSync, existsSync } from 'node:fs';

const input = process.argv[2] || 'web/frontier.glb';
const output = process.argv[3] || (input === 'web/frontier.glb' ? 'web/frontier-opt.glb' : input.replace(/\.glb$/i, '-opt.glb'));
if (!existsSync(input)) { console.error('input not found:', input); process.exit(1); }
const before = statSync(input).size;
const r = spawnSync('npx', ['--yes', '@gltf-transform/cli', 'meshopt', input, output], { stdio: 'inherit' });
if (r.status !== 0) { console.error('meshopt failed with status', r.status); process.exit(r.status ?? 1); }
const after = statSync(output).size;
console.log(`meshoptimized ${input} -> ${output}: ${(before / 1048576).toFixed(2)} MB -> ${(after / 1048576).toFixed(2)} MB (${Math.round(100 * (1 - after / before))}% smaller)`);
