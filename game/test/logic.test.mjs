// Node logic tests for pure game data/rules. Run: node game/test/logic.test.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { MISSIONS, DISTRICTS } from '../src/story.js';
import { playerStats, upgradeCost, missionRank, enemyHp, falloff, formatTime, UPGRADES, ENEMIES, clamp, lerp, damp, finite, threatForMission, variantFor, sanitizeSaveData } from '../src/tuning.js';

assert.equal(MISSIONS.length, 18, 'campaign must have 18 missions (canonical 12 + Act II + incursion + finale)');
const KINDS = new Set(Object.keys(ENEMIES));
MISSIONS.forEach((m, i) => {
  assert.ok(m.title && m.brief, `mission ${i} needs title+brief`);
  assert.ok(m.district >= 0 && m.district < DISTRICTS.length, `mission ${i} district`);
  assert.ok(Array.isArray(m.phases) && m.phases.length >= 2, `mission ${i} phases`);
  assert.ok(Array.isArray(m.intro) && m.intro.length >= 3, `mission ${i} intro lines`);
  for (const ph of m.phases) {
    assert.ok(['wave', 'reach', 'defend', 'rescue', 'boss'].includes(ph.type), `mission ${i} phase type ${ph.type}`);
    if (ph.groups) for (const [kind, count] of ph.groups) {
      assert.ok(KINDS.has(kind), `mission ${i} spawn kind ${kind}`);
      assert.ok(Number.isInteger(count) && count >= 1 && count <= 8, `mission ${i} group size`);
    }
    if (ph.type === 'rescue') assert.ok(ph.points.length <= 3, 'rescue beacons fit world pool');
    if (ph.type === 'defend') assert.ok(ph.hp > 100 && ph.targetName, 'defend needs hp+name');
    if (ph.type === 'boss') assert.ok(['brute', 'boss'].includes(ph.kind) && ph.name, 'boss needs kind+name');
  }
});
// bosses at 4 / 8 / 12 (index 3, 7, 11)
assert.ok(MISSIONS[3].phases.some((p) => p.type === 'boss'), 'mission 4 boss');
assert.ok(MISSIONS[7].phases.some((p) => p.type === 'boss' && p.kind === 'boss'), 'mission 8 boss');
assert.ok(MISSIONS[11].phases.some((p) => p.type === 'boss' && p.kind === 'boss'), 'act 1 finale boss');
assert.ok(MISSIONS[15].phases.some((p) => p.type === 'boss' && p.kind === 'boss'), 'act 2 boss: the Hollow Choir (mission 16)');
assert.ok(MISSIONS[16].phases.some((p) => p.type === 'boss' && p.kind === 'boss' && p.skyshackle), 'mission 17 boss: S-9 VAYAN, THE SKYSHACKLE (not the finale)');
assert.ok(MISSIONS[17].phases.some((p) => p.type === 'boss' && p.kind === 'boss' && p.name === 'THE HOLLOW WARDEN'), 'true final boss: the Hollow Warden (mission 18)');
assert.ok(!MISSIONS[17].phases.some((p) => p.skyshackle), 'finale mission holds no Skyshackle rematch');
assert.equal(MISSIONS[16].incursion, true, 'mission 17 loads incursion chapter assets');
assert.equal(MISSIONS[16].phases.length, 4, 'incursion is a full 4-phase chapter mission');
assert.deepEqual(MISSIONS[16].phases.map((p) => p.type), ['wave', 'reach', 'defend', 'boss']);
assert.ok(MISSIONS[16].phases.some((p) => p.type === 'defend' && p.surge), 'incursion surge event scripted mid-defend');
// reach console must match the defend relay spot: game.js picks spots[(missionIdx + phaseIdx) % 4]
const _spots = [[0, -14], [20, -6], [-20, 10], [8, 20]];
assert.deepEqual(MISSIONS[16].phases[1].pos, _spots[(16 + 2) % 4], 'console reached where the Core then stands');
assert.ok(MISSIONS[16].phases.some((p) => p.type === 'defend' && p.hp >= 600), 'incursion: hold the Shield Core (mission 17)');
// plot chain: the incursion is foreshadowed in Act II, never dropped in cold
assert.ok(MISSIONS[13].outro.some((l) => l[1].includes('sister verse')), 'incursion foreshadowed in mission 14 outro');
assert.ok(MISSIONS[15].outro.some((l) => l[1].includes('Vale Prime')), 'incursion set up in mission 16 outro');
// reach markers must sit inside the arena (world.ARENA_R = 58)
MISSIONS.forEach((m, i) => m.phases.forEach((ph) => {
  if (ph.type === 'reach') assert.ok(Math.hypot(ph.pos[0], ph.pos[1]) <= 58, `mission ${i} reach inside arena`);
  if (ph.type === 'rescue') ph.points.forEach(([x, z]) => assert.ok(Math.hypot(x, z) <= 58, `mission ${i} rescue inside arena`));
}));

// upgrades / stats scaling
const s0 = playerStats({ upgrades: {} });
const sMax = playerStats({ upgrades: { dmg: 5, hp: 5, jet: 5, heavy: 5, speed: 5, magnet: 5 } });
assert.equal(s0.maxHp, 100); assert.equal(sMax.maxHp, 200);
assert.ok(sMax.blasterDmg > s0.blasterDmg && sMax.dashCharges > s0.dashCharges);
for (const k of Object.keys(UPGRADES)) {
  assert.ok(upgradeCost(k, 0) < upgradeCost(k, 1), `${k} cost grows`);
  assert.equal(upgradeCost(k, 5), Infinity, `${k} maxed`);
}
// rank bounds
assert.equal(missionRank({ score: 99999, timeSec: 120, deaths: 0, accuracy: 0.9, damageTaken: 0 }), 'S');
assert.equal(missionRank({ score: 0, timeSec: 999, deaths: 5, accuracy: 0.05, damageTaken: 900 }), 'C');
// enemy scaling + falloff
assert.ok(enemyHp('drone', 11) > enemyHp('drone', 0));
assert.equal(falloff(5), 1); assert.ok(falloff(48) <= falloff(30) && falloff(48) < 1);
assert.equal(formatTime(65), '1:05'); assert.equal(formatTime(600), '10:00');
console.log('logic tests passed: 18 missions, phases, upgrades, ranks OK');

// ---- noise (FastNoise-style): deterministic, bounded, tileable ----
import { FastNoiseLite } from '../src/noise.js';
import { GridNav } from '../src/nav.js';
import { makeBody, stepBody, bodySpeed } from '../src/physics.js';
import { PoseBlender } from '../src/animation.js';
{
  const a = new FastNoiseLite(42), b = new FastNoiseLite(42), c = new FastNoiseLite(7);
  assert.equal(a.noise2(3.7, -1.2), b.noise2(3.7, -1.2), 'noise deterministic per seed');
  assert.notEqual(a.noise2(3.7, -1.2), c.noise2(3.7, -1.2), 'different seed differs');
  for (let i = 0; i < 50; i++) {
    const v = a.fbm(i * 0.37 - 9, i * 0.11 + 2);
    assert.ok(v >= -1.05 && v <= 1.05, `fbm bounded (${v})`);
    const r = a.ridged(i * 0.05, 1.5);
    assert.ok(r >= 0 && r <= 1, `ridged in [0,1] (${r})`);
  }
  // tileable textures wrap seamlessly
  assert.ok(Math.abs(a.tileNoise(0, 0.37, 8) - a.tileNoise(1, 0.37, 8)) < 1e-9, 'tileNoise wraps in U');
  assert.ok(Math.abs(a.tileFbm(0.61, 0, { basePeriod: 4, octaves: 3 }) - a.tileFbm(0.61, 1, { basePeriod: 4, octaves: 3 })) < 1e-9, 'tileFbm wraps in V');
  const tv = a.tileFbm(0.3, 0.7);
  assert.ok(tv >= 0 && tv <= 1, 'tileFbm bounded');
}

// ---- nav (Recast-style grid A*): path goes around obstacles, LOS smoothing ----
{
  const circles = [{ x: 0, z: -14, r: 3 }, { x: 0, z: 14, r: 3 }];
  const boxes = [{ minX: -1, maxX: 1, minZ: -20, maxZ: 8 }]; // wall with gap above z=8
  const nav = new GridNav({ circles, boxes, bounds: 64, cell: 2 });
  assert.ok(nav.clearance(0, 0) < 0, 'inside wall = negative clearance');
  assert.ok(nav.clearance(-20, 0) > 5, 'open ground has clearance');
  const path = nav.findPath(-20, 0, 20, 0, 0.6);
  assert.ok(path && path.length >= 2, 'path found around wall');
  assert.equal(path[0].x, -20); assert.equal(path[path.length - 1].x, 20);
  let maxZ = -Infinity;
  for (let s = 0; s < path.length - 1; s++) { // every segment keeps clearance
    const A = path[s], B = path[s + 1];
    for (let k = 0; k <= 20; k++) {
      const x = A.x + (B.x - A.x) * k / 20, z = A.z + (B.z - A.z) * k / 20;
      assert.ok(nav.clearance(x, z) >= 0.4, `path point clear (${x.toFixed(1)},${z.toFixed(1)})`);
      if (Math.abs(x) < 6) maxZ = Math.max(maxZ, z);
    }
  }
  assert.ok(maxZ > 7, `path detours through the gap (maxZ=${maxZ.toFixed(1)})`);
  assert.equal(nav.findPath(0, 0, 0.5, 0.5, 0.6).length, 2, 'trivial path');
  // destroyed crate frees its cell
  const crate = [{ x: 5, z: 5, r: 1.2, breakRef: { alive: true } }];
  const nav2 = new GridNav({ circles: crate, boxes: [], bounds: 32, cell: 2 });
  assert.ok(nav2.clearance(5, 5) < 0, 'live crate blocks');
  crate[0].breakRef.alive = false;
  assert.ok(nav2.clearance(5, 5) > 0, 'destroyed crate frees cell');
}

// ---- physics (Jolt-style bodies): falls, bounces, settles asleep ----
{
  const b = makeBody(0, 6, 0, { radius: 0.25, restitution: 0.4 });
  let bounced = false;
  for (let i = 0; i < 240; i++) {
    const py = b.vy;
    stepBody(b, 1 / 60, 0);
    if (py < -2 && b.vy > 0) bounced = true;
    assert.ok(b.y >= 0.24, 'body never sinks below floor');
  }
  assert.ok(bounced, 'body bounced');
  assert.ok(b.asleep && bodySpeed(b) === 0, 'body sleeps after settling');
  assert.ok(Math.abs(b.y - 0.25) < 0.01, 'resting on floor');
  const rest = makeBody(0, 0.2, 0, { radius: 0.2 });
  stepBody(rest, 1 / 60, 0);
  assert.ok(rest.y >= 0.19, 'rest body stays on floor');
}

// ---- pose blending (ozz-style): smooth crossfades, attack envelope ----
{
  const pb = new PoseBlender();
  let w = pb.update(1 / 60, { speedNorm: 0, grounded: true });
  assert.ok(w.idle > 0.9, 'starts idle');
  for (let i = 0; i < 90; i++) w = pb.update(1 / 60, { speedNorm: 1, grounded: true });
  assert.ok(w.run > 0.85, `run blends in (run=${w.run.toFixed(2)})`);
  assert.ok(Math.abs(w.idle + w.run + w.air - 1) < 0.01, 'weights normalized');
  for (let i = 0; i < 30; i++) w = pb.update(1 / 60, { speedNorm: 0.4, grounded: false });
  assert.ok(w.air > 0.85, `air blends in (air=${w.air.toFixed(2)})`);
  w = pb.update(1 / 60, { speedNorm: 0, grounded: true, attacking: true });
  const mid = pb.update(0.19, { speedNorm: 0, grounded: true, attacking: true });
  assert.ok(mid.attack > 0.9, `attack envelope peaks mid-swing (${mid.attack.toFixed(2)})`);
  for (let i = 0; i < 30; i++) w = pb.update(1 / 60, { speedNorm: 0, grounded: true });
  assert.equal(w.attack, 0, 'attack envelope ends');
}
console.log('logic tests passed: noise, nav, physics, pose blending OK');
{ // nav clearance cache + invalidation
  const crate = [{ x: 4, z: 0, r: 1.5, breakRef: { alive: true } }];
  const nav = new GridNav({ circles: crate, boxes: [], bounds: 32, cell: 2 });
  assert.equal(nav.walkable(18, 16, 0.6), false, 'crate cell blocked (cached)');
  crate[0].breakRef.alive = false;
  assert.equal(nav.walkable(18, 16, 0.6), false, 'stale cache until invalidated');
  nav.invalidate();
  assert.equal(nav.walkable(18, 16, 0.6), true, 'invalidated cache frees cell');
}
console.log('nav cache tests passed');
{ // speedBlurDamp: motion-blur curve (pure)
  const { speedBlurDamp } = await import('../src/tuning.js');
  assert.equal(speedBlurDamp(0), 0, 'still = no blur');
  assert.equal(speedBlurDamp(8), 0, 'run = no blur');
  assert.ok(speedBlurDamp(14) > 0 && speedBlurDamp(14) < 0.45, 'sprint streaks');
  assert.ok(speedBlurDamp(25) >= speedBlurDamp(14), 'faster = more blur');
  assert.equal(speedBlurDamp(5, { dashing: true }), 0.9, 'dash = full streaks');
  assert.ok(speedBlurDamp(5, { boost: 9 }) >= 0.8, 'boost launch streaks');
  assert.ok(speedBlurDamp(999, { dashing: true }) <= 0.92, 'blur clamped');
}
console.log('motion-blur curve tests passed');
{ // Night Shift stems: firing pulse + rumble timing (pure helpers, no ctx)
  const { GameAudio, firingPulse } = await import('../src/audio.js');
  for (let i = 0; i <= 40; i++) assert.ok(Number.isFinite(firingPulse(i / 40)), 'pulse finite');
  assert.ok(firingPulse(0.05) > firingPulse(0.55), 'pulse peaks early in cycle');
  assert.ok(Math.abs(GameAudio.rumbleDelay(24.36) - 0.078) < 0.002, `rear axle ~78ms at 24m/s (${GameAudio.rumbleDelay(24.36)})`);
  assert.equal(GameAudio.rumbleDelay(100), 0.045, 'delay clamped fast');
  assert.equal(GameAudio.rumbleDelay(5), 0.11, 'delay clamped slow');
  const a = new GameAudio();
  a.setEngine({ level: 1 }); a.setSurface({ speed: 20, slip: 1 }); a.rumbleStrip(1, 20); a.screech(1); a.impact(1);
  a.setStems({ engine: 0.5 }); // no AudioContext in Node: all safe no-ops
}
console.log('night-shift stem tests passed');
{ // palettes carry atmosphere + grade data (source check: world.js imports three/document)
  const PALETTES = [{ fogDensity: 0.0046 }, { fogDensity: 0.0062 }, { fogDensity: 0.0052 }];
  const src = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8');
  assert.equal((src.match(/fogDensity: [0-9.]+/g) || []).length, 3, 'exp2 density per palette');
  assert.equal((src.match(/gradeHi:/g) || []).length, 3, 'grade tints per palette');
  assert.equal((src.match(/gradeSh:/g) || []).length, 3);
  const gameSrc = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.ok(gameSrc.includes('new T.FogExp2(pal.fog'), 'exponential scattering fog wired');
}
console.log('atmosphere/grade palette tests passed');

{ // hardening: finite firewall, threat-curve caps, save sanitizer, body healing
  assert.equal(finite(NaN, 7), 7); assert.equal(finite(Infinity, 3), 3); assert.equal(finite(2.5), 2.5);
  assert.equal(clamp(NaN, 0, 1), 0); assert.ok(Number.isFinite(damp(1, 2, NaN, NaN)));
  assert.equal(lerp(0, 10, NaN), 0);
  const t0 = threatForMission(0), t15 = threatForMission(15), t40 = threatForMission(40);
  assert.equal(t0.dmgMul, 1); assert.equal(t0.eliteChance, 0);
  assert.ok(t15.dmgMul > t0.dmgMul && t15.dmgMul <= 1.381, 'threat grows mid-campaign');
  assert.ok(t40.dmgMul <= 1.381 && t40.speedMul <= 1.141 && t40.aggression <= 1.321 && t40.eliteChance <= 0.24, 'threat caps: hard, never impossible');
  assert.ok(t15.eliteChance > 0 && t15.eliteChance <= 0.24);
  const dflt = { unlocked: 1, credits: 0, upgrades: { dmg: 0, hp: 0, jet: 0, heavy: 0, speed: 0, magnet: 0 }, ranks: {}, best: {}, settings: { volume: 0.8, music: 0.5, sens: 1, invert: false, shake: true, shadows: true, ps2: false, scan: true, bloom: true, grade: true }, started: false };
  const sv = sanitizeSaveData({ unlocked: 999, credits: -50, upgrades: { dmg: 99, hp: NaN }, ranks: { 3: 'S', 4: 'X' }, settings: { volume: 2, sens: 'loud', ps2: true } }, dflt, 16);
  assert.equal(sv.unlocked, 16); assert.equal(sv.credits, 0);
  assert.equal(sv.upgrades.dmg, 5); assert.equal(sv.upgrades.hp, 0);
  assert.equal(sv.ranks[3], 'S'); assert.equal(sv.ranks[4], undefined);
  assert.equal(sv.settings.volume, 1); assert.equal(sv.settings.sens, 1); assert.equal(sv.settings.ps2, true);
  assert.equal(sanitizeSaveData(null, dflt, 16).unlocked, 1);
  assert.equal(sanitizeSaveData('junk', dflt, 16).credits, 0);
  const b = makeBody(NaN, 5, NaN, { vx: 1e9, vy: -1e9 }); // poisoned body must heal, not explode
  stepBody(b, 0.016, 0);
  assert.ok(Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz));
  assert.ok(Math.abs(b.vy) <= 80 && Math.abs(b.vx) <= 80);
  assert.equal(enemyHp('bogus-kind', NaN), 30);
  assert.equal(formatTime(NaN), '0:00');
  // district enemy variants: tempo/stats differ, rolls stay in their districts
  assert.equal(variantFor(2, 'drone', 0.1), 'hunter');
  assert.equal(variantFor(2, 'drone', 0.9), 'drone');
  assert.equal(variantFor(1, 'walker', 0.1), 'siege');
  assert.equal(variantFor(1, 'walker', 0.9), 'walker');
  assert.equal(variantFor(0, 'drone', 0.01), 'drone');
  assert.equal(variantFor(2, 'turret', 0.01), 'turret');
  assert.ok(ENEMIES.hunter.speed > ENEMIES.drone.speed && ENEMIES.hunter.hp < ENEMIES.drone.hp, 'hunter: faster, fragile');
  assert.ok(ENEMIES.siege.hp > ENEMIES.walker.hp && ENEMIES.siege.speed < ENEMIES.walker.speed, 'siege: tanky, slow');
}
console.log('hardening tests passed');
