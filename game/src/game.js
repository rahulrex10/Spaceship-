// Orbital Frontier 3D — Shattered Orbit: PS2-style third-person action game.
// Boot, renderer, camera, combat, enemies, missions, UI. See README.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { buildWorld, buildFighter, ARENA_R, PALETTES, makeBlobShadow } from './world.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { buildHero } from './hero.js';
import { buildDrone, buildWalker, buildTurret, buildBrute } from './enemies.js';
import { Effects } from './effects.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { MISSIONS, DISTRICTS } from './story.js';
import { clamp, lerp, damp, angleLerp, TAU, finite, playerStats, UPGRADES, upgradeCost, missionRank, RANK_BONUS, ENEMIES, enemyHp, threatForMission, variantFor, sanitizeSaveData, falloff, formatTime, speedBlurDamp } from './tuning.js';

const $ = (id) => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const _v1 = new T.Vector3(), _v2 = new T.Vector3(), _v3 = new T.Vector3(), _v4 = new T.Vector3();
const SAVE_KEY = 'orbital-frontier-shattered-orbit-v1';
const RANK_ORDER = { C: 0, B: 1, A: 2, S: 3 };

// ---------------- save ----------------
function defaultSave() {
  return {
    unlocked: 1, credits: 0,
    upgrades: { dmg: 0, hp: 0, jet: 0, heavy: 0, speed: 0, magnet: 0 },
    ranks: {}, best: {},
    settings: { volume: 0.8, music: 0.5, sens: 1, invert: false, shake: true, shadows: true, ps2: false, scan: true, bloom: true, grade: true },
    started: false,
  };
}
let save = defaultSave();
try { const raw = localStorage.getItem(SAVE_KEY); if (raw) save = sanitizeSaveData(JSON.parse(raw), defaultSave(), MISSIONS.length); } catch (_) { /* fresh/corrupt save: defaults */ }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (_) { /* private mode */ } }

// ---------------- DOM helpers ----------------
function show(el, on = true) { if (el) el.classList.toggle('hidden', !on); }
function toast(msg, dur = 2400) {
  const t = $('toast'); if (!t) return; t.textContent = msg; show(t, true);
  clearTimeout(toast._t); toast._t = setTimeout(() => show(t, false), dur);
}
let bannerTimer = null;
function banner(title, sub = '', dur = 2300) {
  const b = $('banner'); if (!b) return; $('bannerTitle').textContent = title; $('bannerSub').textContent = sub;
  show(b, true);
  const el = $('bannerTitle'); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => show(b, false), dur);
}

// ---------------- audio / input (created after DOM) ----------------
const audio = new GameAudio();
const canvas = $('world');
const input = new Input(canvas);
input.sensitivity = save.settings.sens; input.invertY = save.settings.invert;
window.addEventListener('pointerdown', () => { audio.init(); }, { once: false });

// ---------------- three setup ----------------
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.shadowMap.enabled = save.settings.shadows;
renderer.shadowMap.type = T.PCFSoftShadowMap; // soft shadow edges (r180)
const scene = new T.Scene();
scene.background = new T.Color(0x1a2450);
scene.fog = new T.FogExp2(0xc47a55, 0.0046);
const camera = new T.PerspectiveCamera(62, 16 / 9, 0.1, 900);
camera.rotation.order = 'YXZ';
const hemi = new T.HemisphereLight(0xbdd7ff, 0x8a5a3a, 0.85); scene.add(hemi);
const sun = new T.DirectionalLight(0xffd9a0, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -44; sun.shadow.camera.right = 44; sun.shadow.camera.top = 44; sun.shadow.camera.bottom = -44;
sun.shadow.camera.near = 10; sun.shadow.camera.far = 240; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target);
const sunDirV = new T.Vector3(-0.5, 0.75, 0.35).normalize(); // follows the player (threejs-materials-lighting)
const rim = new T.DirectionalLight(0x7fd8ff, 0.9); rim.position.set(-40, 30, -50); scene.add(rim);
const effects = new Effects(scene);
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { renderer, scene, camera }); // playtest probe

// HDR post stack: bloom for emissives/lanterns + afterimage speed-blur on boosts.
const composer = new EffectComposer(renderer, new T.WebGLRenderTarget(window.innerWidth, window.innerHeight, { samples: 4, type: T.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new T.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.65, 0.82);
composer.addPass(bloomPass);
// Filmic color grade: split-tone (per-district), contrast, lifted blacks,
// vignette, animated grain, and speed-scaled chromatic aberration.
const gradePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uCA: { value: 0 },
    uShadowTint: { value: new T.Vector3(0.9, 1.04, 1.15) },
    uHiTint: { value: new T.Vector3(1.1, 1.0, 0.88) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uCA; uniform vec3 uShadowTint, uHiTint; varying vec2 vUv;
    float hashg(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * uCA * (0.4 + r2 * 2.2);
      vec3 c;
      c.r = texture2D(tDiffuse, vUv + off).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - off).b;
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      c *= mix(uShadowTint, uHiTint, smoothstep(0.18, 0.82, lum));
      c = mix(vec3(lum), c, 1.12);
      c = clamp((c - 0.5) * 1.13 + 0.5, 0.0, 4.0);
      c += vec3(0.010, 0.014, 0.020) * (1.0 - clamp(lum, 0.0, 1.0));
      float vig = smoothstep(0.92, 0.38, length(d) * 1.42);
      c *= mix(0.82, 1.0, vig);
      c += (hashg(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 7.13) - 0.5) * 0.03;
      gl_FragColor = vec4(c, 1.0);
    }`,
});
composer.addPass(gradePass);
const afterimagePass = new AfterimagePass(0);
composer.addPass(afterimagePass);
composer.addPass(new OutputPass());
let bloomOn = true;
// Image-based lighting: PMREM environment generated from each district sky.
const pmrem = new T.PMREMGenerator(renderer);
let _envRT = null;
function applyEnvironment(pal) {
  const envScene = new T.Scene();
  const gradC = document.createElement('canvas'); gradC.width = 64; gradC.height = 256;
  const gtx = gradC.getContext('2d');
  const grad = gtx.createLinearGradient(0, 0, 0, 256);
  const cTop = '#' + new T.Color(pal.skyTop).getHexString(), cMid = '#' + new T.Color(pal.skyMid).getHexString(), cHor = '#' + new T.Color(pal.horizon).getHexString();
  grad.addColorStop(0, cTop); grad.addColorStop(0.45, cMid); grad.addColorStop(0.62, cHor); grad.addColorStop(0.72, cMid); grad.addColorStop(1, '#0a0c18');
  gtx.fillStyle = grad; gtx.fillRect(0, 0, 64, 256);
  const skyTex = new T.CanvasTexture(gradC); skyTex.colorSpace = T.SRGBColorSpace;
  const dome = new T.Mesh(new T.SphereGeometry(50, 16, 12), new T.MeshBasicMaterial({ map: skyTex, side: T.BackSide }));
  envScene.add(dome);
  const sunCol = new T.Color(pal.sun);
  const sunMat = new T.MeshBasicMaterial();
  sunMat.color.setRGB(sunCol.r * 6, sunCol.g * 6, sunCol.b * 6);
  const sunBall = new T.Mesh(new T.SphereGeometry(5, 10, 8), sunMat);
  sunBall.position.set(pal.sunDir[0] * 0.8, pal.sunDir[1] * 0.8, pal.sunDir[2] * 0.8);
  envScene.add(sunBall);
  const groundDisc = new T.Mesh(new T.CircleGeometry(45, 16), new T.MeshBasicMaterial({ color: new T.Color(pal.hemiGnd) }));
  groundDisc.rotation.x = -Math.PI / 2; groundDisc.position.y = -6;
  envScene.add(groundDisc);
  const rt = pmrem.fromScene(envScene, 0.04);
  if (_envRT) _envRT.dispose();
  _envRT = rt;
  scene.environment = rt.texture;
  rim.color.setHex(pal.horizon);
  rim.intensity = 0.55 + pal.sunI * 0.22;
  gradePass.uniforms.uShadowTint.value.set(pal.gradeSh[0], pal.gradeSh[1], pal.gradeSh[2]);
  gradePass.uniforms.uHiTint.value.set(pal.gradeHi[0], pal.gradeHi[1], pal.gradeHi[2]);
  rim.position.set(-pal.sunDir[0] * 1.6, pal.sunDir[1] * 0.9 + 18, -pal.sunDir[2] * 1.6);
  scene.environmentIntensity = 0.42;
}

let perfScale = 1, perfAccT = 0, perfAccN = 0, perfWarmT = 0, perfEvalT = 3;
function applyPixelRatio() {
  const ps2 = save.settings.ps2;
  const pr = ps2 ? 0.55 : Math.min(window.devicePixelRatio || 1, 1.75) * perfScale;
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  sun.shadow.mapSize.set(ps2 ? 512 : 2048, ps2 ? 512 : 2048);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!(w > 0) || !(h > 0)) return; // mobile chrome can report 0x0 mid-rotate
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
// A lost WebGL context (GPU reset / too many contexts) must not leave a black
// screen — tell the player and recover with a reload.
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  toast('⚠ GRAPHICS CONTEXT LOST — RELOADING…', 4000);
  setTimeout(() => location.reload(), 1600);
}, false);

// ---------------- hero ----------------
const heroModel = buildHero();
scene.add(heroModel.group);
const hero = {
  model: heroModel, pos: V(0, 0, 16), vel: V(), yaw: Math.PI, grounded: true,
  hp: 100, energy: 100, heat: 0, overheated: false, lastFireT: -9,
  fireCd: 0, meleeT: -1, meleeCd: 0, meleeHitDone: true,
  dashT: 0, dashDir: V(), charges: 1, chargeT: 0, iframesT: 0, hurtT: 0,
  jumps: 0, coyoteT: 0, airDashUsed: false, jetT: 0, jumpCutDone: false, landT: 0, jumpBufferT: 0,
  charge: 0, deadT: -1, stats: playerStats(save),
};
const SPAWN = V(0, 0, 20);
const heroBlob = makeBlobShadow(2.7, 0.55);
scene.add(heroBlob);

// objective marker (gold diamond + light pillar)
const marker = new T.Group();
{
  const dia = new T.Mesh(new T.OctahedronGeometry(0.55), new T.MeshStandardMaterial({ color: 0x201203, emissive: 0xffb13c, emissiveIntensity: 2.2, flatShading: true }));
  dia.name = 'dia'; marker.add(dia);
  const pil = new T.Mesh(new T.CylinderGeometry(0.5, 0.9, 18, 10, 1, true), new T.MeshBasicMaterial({ color: 0xffc95e, transparent: true, opacity: 0.26, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
  pil.name = 'pil'; pil.position.y = 9; marker.add(pil);
  marker.visible = false; scene.add(marker);
}

// ---------------- game state ----------------
let state = 'loading'; // title|brief|shop|settings|help|missions|cutscene|playing|paused|dead|results
let templates = null;
let world = null;
let missionIdx = clamp(save.unlocked - 1, 0, MISSIONS.length - 1);
let threatNow = threatForMission(missionIdx); // progressive difficulty curve (tuning.js)
let runToken = 0; // generation counter: stale async timers compare against it and no-op
let enemies = [], pickups = [], pendingBooms = [];
let camYaw = Math.PI, camPitch = -0.06, camDist = 7, fovKick = 0;
let camPush = 1; // smoothed collision push-in factor
let shakeMag = 0, hitStopT = 0, hitStopScale = 1, frameRealDt = 0, elapsed = 0;
// Hit-stop (game-feel): one owner; deadline only extends, slowest scale wins,
// decay/restore run on real time so overlapping hits never re-speed the game.
function triggerHitStop(dur, slow = 0.08) {
  if (!(dur > 0)) return;
  hitStopT = Math.max(hitStopT, dur);
  hitStopScale = Math.min(hitStopScale, slow);
}
let lockedTarget = null;
const run = {
  phaseIdx: 0, groupIdx: 0, groups: [], relayHp: 0, relayMax: 0, rescueIdx: 0,
  phaseStartPos: SPAWN.clone(), bossRef: null, bossBarks: new Set(),
  score: 0, combo: 0, comboT: 0, kills: 0, shots: 0, hits: 0, damageTaken: 0,
  creditsEarned: 0, startT: 0, deaths: 0, finished: false,
};
let radioQueue = [], radioT = 0;
function radio(name, text, dur = 3.4) { radioQueue.push({ name, text, dur }); }
function updateRadio(dt) {
  if (radioT > 0) { radioT -= dt; if (radioT <= 0) show($('radioBox'), false); return; }
  const next = radioQueue.shift();
  if (!next) return;
  $('radioName').textContent = next.name;
  $('radioPortrait').textContent = (next.name[0] || 'V').toUpperCase();
  $('radioText').textContent = next.text;
  show($('radioBox'), true); radioT = next.dur;
}

// ---------------- damage numbers ----------------
const dmgPool = [];
for (let i = 0; i < 26; i++) {
  const el = document.createElement('div'); el.className = 'dmgNum'; el.style.display = 'none';
  $('dmgLayer').appendChild(el);
  dmgPool.push({ el, pos: V(), life: 0 });
}
function dmgNumber(pos, text, cls = '') {
  const d = dmgPool.find((x) => x.life <= 0) || dmgPool[0];
  d.pos.copy(pos); d.pos.x += (Math.random() - 0.5) * 0.5; d.pos.y += Math.random() * 0.4;
  d.life = 0.85; d.el.textContent = text; d.el.className = 'dmgNum ' + cls; d.el.style.display = 'block';
}
function updateDmgNumbers(dt) {
  for (const d of dmgPool) {
    if (d.life <= 0) continue;
    d.life -= dt; d.pos.y += dt * 1.6;
    if (d.life <= 0) { d.el.style.display = 'none'; continue; }
    _v1.copy(d.pos).project(camera);
    if (_v1.z > 1) { d.el.style.display = 'none'; continue; }
    d.el.style.display = 'block';
    d.el.style.left = ((_v1.x * 0.5 + 0.5) * window.innerWidth) + 'px';
    d.el.style.top = ((-_v1.y * 0.5 + 0.5) * window.innerHeight) + 'px';
    d.el.style.opacity = String(clamp(d.life / 0.4, 0, 1));
  }
}
let hitmarkerT = 0;
function hitmarker(kind = '') {
  const h = $('hitmarker'); h.className = kind; h.style.opacity = '1'; hitmarkerT = kind === 'kill' ? 0.22 : 0.12;
}

// ---------------- enemies ----------------
function disposeModel(group) {
  group.traverse((o) => {
    if (o.isMesh) { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); }
  });
}
function spawnEnemy(kind, x, z) {
  const statKind = kind === 'hunter' ? 'drone' : kind === 'siege' ? 'walker' : kind; // variants reuse rigs/brains, override stats
  let model;
  if (statKind === 'drone') model = buildDrone();
  else if (statKind === 'walker') model = buildWalker();
  else if (statKind === 'turret') model = buildTurret();
  else model = buildBrute(statKind === 'boss');
  model.group.traverse((o) => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); const m = o.material; if (m.emissive) { m.userData.be = m.emissive.getHex(); m.userData.bi = m.emissiveIntensity ?? 1; } } });
  const base = ENEMIES[kind] || ENEMIES[statKind] || ENEMIES.drone; // variant stats win; unknown kind never throws
  const elite = kind !== 'boss' && kind !== 'brute' && Math.random() < threatNow.eliteChance;
  let dmgMul = threatNow.dmgMul * (elite ? 1.35 : 1);
  if (ENEMIES[statKind]) dmgMul *= base.dmg / ENEMIES[statKind].dmg; // fold variant damage ratio in
  if (elite) model.group.scale.setScalar(1.12); // elites read bigger before they read harder
  if (kind === 'hunter') model.group.scale.multiplyScalar(0.85); // variants read at a glance
  else if (kind === 'siege') model.group.scale.multiplyScalar(1.15);
  const gy = world.groundHeight(x, z);
  const e = {
    kind: statKind, variant: kind !== statKind ? kind : null, model, mats: [], pos: V(x, gy, z), vel: V(), yaw: 0,
    hp: Math.round(enemyHp(kind, missionIdx) * (elite ? 1.7 : 1)), maxHp: 0, radius: base.radius, height: base.height,
    elite, dmgMul,
    fireCd: randRange(Math.random, 1.2, 2.6) / threatNow.aggression, burstLeft: 0, burstT: 0,
    state: 'chase', stateT: 0, attackCd: randRange(Math.random, 1.5, 3), attack: 'idle', attackT: -1,
    hurtT: 0, flashT: 0, deadT: -1, charging: false, dead: false, removeMe: false,
    touchCd: 0, strafeDir: Math.random() > 0.5 ? 1 : -1, strafeT: randRange(Math.random, 2, 4),
    targetRelay: false, enraged: false, speed: base.speed * threatNow.speedMul * (elite ? 1.15 : 1),
    navPath: null, navIdx: 0, navT: Math.random() * 0.5, navTX: 1e9, navTZ: 1e9,
    prevYaw: 0, bank: 0,
    centerY: statKind === 'drone' ? 2.6 : base.height * 0.55, hitR: base.radius + 0.35,
    animState: {},
  };
  e.maxHp = e.hp;
  model.group.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) e.mats.push(o.material); });
  const blobSizes = { drone: [3.0, 0.22], walker: [3.4, 0.5], turret: [2.6, 0.5], brute: [6.2, 0.55], boss: [7.2, 0.55] };
  const bs = blobSizes[statKind] || [3, 0.4];
  e.blob = makeBlobShadow(bs[0], bs[1]);
  scene.add(e.blob);
  model.group.position.copy(e.pos);
  if (statKind === 'drone') model.group.position.y = e.pos.y + 2.6;
  scene.add(model.group);
  enemies.push(e);
  effects.burst(V(x, e.pos.y + e.centerY, z), { count: 14, colors: [0x8df3ff, 0xffb13c], speed: 5, life: 0.4, size: 5, grav: 0 });
  return e;
}
function removeEnemy(e) {
  scene.remove(e.model.group); disposeModel(e.model.group);
  if (e.blob) { scene.remove(e.blob); e.blob.material.dispose(); }
  const i = enemies.indexOf(e); if (i >= 0) enemies.splice(i, 1);
  if (lockedTarget === e) lockedTarget = null;
  if (run.bossRef === e) { /* keep ref for phase logic */ }
}
function enemyCorePos(e, out) {
  if (e.model.parts.core) e.model.parts.core.getWorldPosition(out); else out.set(e.pos.x, e.pos.y + e.centerY, e.pos.z);
  return out;
}
function enemyCenter(e, out) { return out.set(e.pos.x, e.pos.y + e.centerY, e.pos.z); }

function damageEnemy(e, dmg, hitPos, dir, opts = {}) {
  if (e.dead || state !== 'playing') return;
  let crit = false;
  enemyCorePos(e, _v4);
  const coreR = e.kind === 'drone' ? 0.55 : e.kind === 'walker' ? 0.7 : e.kind === 'turret' ? 0.45 : e.kind === 'boss' ? 1.25 : 1.0;
  if (opts.forceCrit || (hitPos && hitPos.distanceTo(_v4) < coreR)) { dmg *= 2; crit = true; }
  if (e.state === 'stunned') dmg *= 1.5;
  if (e.shieldT > 0) { dmg *= 0.3; if (hitPos) effects.sparks(hitPos, null, 10); } // Skyshackle polarity shield
  if (crit) triggerHitStop(0.055, 0.14);        // core hit: medium tier
  if (opts.heavy) triggerHitStop(0.09, 0.08);   // heavy thump: large tier
  e.hp -= dmg;
  e.hurtT = 0.4; e.flashT = 1;
  // knockback (drones/walkers budge, brutes barely)
  const kb = opts.knock ?? (e.kind === 'drone' ? 6 : e.kind === 'walker' ? 3 : e.kind === 'brute' || e.kind === 'boss' ? 0.6 : 0);
  if (dir) { e.vel.x += dir.x * kb; e.vel.z += dir.z * kb; if (opts.knockUp) e.vel.y += opts.knockUp; }
  if (hitPos) {
    dmgNumber(hitPos, String(Math.round(dmg)), crit ? 'crit' : '');
    effects.sparks(hitPos, dir ? _v3.copy(dir).multiplyScalar(-1) : null, crit ? 16 : 9);
  }
  audio.sfx(crit ? 'kill' : 'hit', { v: crit ? 0.9 : 0.7 });
  hitmarker(crit ? 'crit' : '');
  run.combo++; run.comboT = 3;
  run.score += Math.round(dmg * 2);
  if (e.hp <= 0) killEnemy(e, crit, hitPos);
  else if ((e.kind === 'boss' || e.kind === 'brute') && !e.enraged && e.hp < e.maxHp * 0.5) {
    e.enraged = true; e.speed *= 1.3; run.bossBarks.delete('50');
    banner('WARDEN ENRAGED', e.kind === 'boss' ? 'Core exposed — finish it!' : '', 1600);
    audio.sfx('boss');
    effects.shockwave(V(e.pos.x, e.pos.y + 0.3, e.pos.z), 7, 0xff5030);
  } else if ((e.kind === 'boss' || e.kind === 'brute') && !e.enraged2 && e.hp < e.maxHp * 0.25) {
    e.enraged2 = true; e.speed *= 1.18; run.bossBarks.delete('25');
    banner('CORE CRITICAL', 'It\'s desperate — stay mobile!', 1600);
    effects.shockwave(V(e.pos.x, e.pos.y + 0.3, e.pos.z), 6, 0xffb13c);
  }
}
function killEnemy(e, crit, hitPos) {
  e.dead = true; e.deadT = 0; e.hp = 0;
  run.kills++;
  const mult = run.combo >= 30 ? 3 : run.combo >= 15 ? 2 : run.combo >= 7 ? 1.5 : 1;
  const est = ENEMIES[e.variant || e.kind] || ENEMIES[e.kind];
  const pts = Math.round(est.score * mult * (crit ? 1.25 : 1) * (e.elite ? 1.5 : 1));
  run.score += pts;
  const cred = Math.round(est.credits * (e.elite ? 1.5 : 1));
  save.credits += cred; run.creditsEarned += cred; persist();
  hitmarker('kill');
  const c = enemyCenter(e, _v1).clone();
  const big = e.kind === 'brute' || e.kind === 'boss';
  effects.explosion(c, big ? 2.2 : e.kind === 'walker' ? 1.3 : 0.8, e.kind === 'turret' ? 0xffb13c : 0xff9040);
  effects.voxelBurst(c, { count: big ? 42 : 22, colors: [0x4a5a7a, 0xc2612f, 0xe8dcc0, 0xff9040], box: big ? 2.3 : 1.4, speed: big ? 9 : 7 });
  audio.sfx(big ? 'explosion' : 'kill');
  shakeMag = Math.min(0.5, shakeMag + (big ? 0.35 : 0.08));
  if (!big) triggerHitStop(0.045, 0.18);
  if (big) { triggerHitStop(e.kind === 'boss' ? 0.15 : 0.12, 0.06); for (let i = 0; i < 3; i++) pendingBooms.push({ t: 0.22 + i * 0.22, x: c.x + (Math.random() - 0.5) * 3, y: c.y + (Math.random() - 0.5) * 2, z: c.z + (Math.random() - 0.5) * 3, scale: 1.4 }); }
  // loot
  const nSh = big ? 8 : 3;
  for (let i = 0; i < nSh; i++) spawnPickup('credit', c.x, c.y, c.z, Math.ceil(cred / nSh));
  if (big) { spawnPickup('health', c.x, c.y, c.z, 40); spawnPickup('energy', c.x, c.y, c.z, 35); }
  else if (Math.random() < 0.16) spawnPickup('health', c.x, c.y, c.z, 30);
  else if (Math.random() < 0.1) spawnPickup('energy', c.x, c.y, c.z, 35);
  if (lockedTarget === e) lockedTarget = null;
  if (e.kind === 'boss') { banner('WARDEN DESTROYED', crit ? 'Core breach — textbook shot.' : '', 2400); }
}

// ---------------- pickups ----------------
const pickupGeos = {
  credit: new T.OctahedronGeometry(0.22),
  health: new T.BoxGeometry(0.42, 0.42, 0.42),
  energy: new T.CylinderGeometry(0.14, 0.14, 0.44, 8),
};
const pickupMats = {
  credit: new T.MeshStandardMaterial({ color: 0x2a1a02, emissive: 0xffb13c, emissiveIntensity: 2.0, flatShading: true }),
  health: new T.MeshStandardMaterial({ color: 0x0a2a12, emissive: 0x2fe06a, emissiveIntensity: 1.6, flatShading: true }),
  energy: new T.MeshStandardMaterial({ color: 0x02181f, emissive: 0x35e0ff, emissiveIntensity: 1.9, flatShading: true }),
};
function spawnPickup(kind, x, y, z, value) {
  const m = new T.Mesh(pickupGeos[kind], pickupMats[kind]);
  if (kind === 'health') {
    m.material = pickupMats.health;
    const cross = new T.Group();
    const w = new T.MeshBasicMaterial({ color: 0xeafff0 });
    const a = new T.Mesh(new T.BoxGeometry(0.34, 0.11, 0.45), w); const b = new T.Mesh(new T.BoxGeometry(0.11, 0.34, 0.45), w);
    cross.add(a, b); m.add(cross);
  }
  m.position.set(x, Math.max(y, world ? world.groundHeight(x, z) + 0.6 : y), z);
  scene.add(m);
  pickups.push({ mesh: m, kind, value, pos: m.position, vel: V((Math.random() - 0.5) * 3, 2.5, (Math.random() - 0.5) * 3), t: 0, alive: true });
}
function clearPickups() { for (const p of pickups) scene.remove(p.mesh); pickups = []; }
function updatePickups(dt) {
  const magnetR = hero.stats.magnetR;
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.t += dt;
    p.mesh.rotation.y += dt * 3.2;
    _v1.set(hero.pos.x, hero.pos.y + (p.kind === 'health' ? 0.9 : 1.1), hero.pos.z);
    const d = _v1.distanceTo(p.pos);
    if (d < magnetR && hero.deadT < 0) {
      _v2.subVectors(_v1, p.pos).normalize();
      p.vel.lerp(_v2.multiplyScalar(13), 1 - Math.exp(-6 * dt));
    } else {
      p.vel.y -= 9 * dt;
      const gy = (world ? world.groundHeight(p.pos.x, p.pos.z, p.pos.y) : 0) + 0.55;
      if (p.pos.y < gy) { p.pos.y = gy; p.vel.y = Math.abs(p.vel.y) * 0.35; p.vel.x *= 0.7; p.vel.z *= 0.7; }
    }
    p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.y = p.pos.y + Math.sin(elapsed * 4 + i) * 0.07;
    if (d < 1.15 && hero.deadT < 0) {
      collectPickup(p);
      scene.remove(p.mesh); pickups.splice(i, 1);
      continue;
    }
    if (p.t > 22) { scene.remove(p.mesh); pickups.splice(i, 1); }
  }
}
function collectPickup(p) {
  if (p.kind === 'credit') { save.credits += p.value; run.creditsEarned += p.value; persist(); audio.sfx('credit'); }
  else if (p.kind === 'health') { hero.hp = clamp(hero.hp + p.value, 0, hero.stats.maxHp); audio.sfx('pickup'); effects.burst(p.pos, { count: 10, colors: [0x4dff7a, 0xffffff], speed: 3, life: 0.4, size: 5, grav: 0 }); }
  else { hero.energy = clamp(hero.energy + p.value, 0, hero.stats.maxEnergy); audio.sfx('pickup'); }
}

// ---------------- props: crates & barrels ----------------
function damageProp(prop, dmg, hitPos, dir) {
  if (!prop.alive) return;
  prop.hp -= dmg;
  if (hitPos) effects.burst(hitPos, { count: 8, colors: prop.kind === 'barrel' ? [0xffb13c, 0xffffff] : [0xc8a06a, 0x8a6a3e], speed: 5, life: 0.4, size: 5, grav: -8 });
  if (prop.hp > 0) return;
  prop.alive = false; prop.mesh.visible = false;
  if (world.nav) world.nav.invalidate();
  if (prop.kind === 'crate') {
    effects.voxelBurst(V(prop.x, prop.y, prop.z), { count: 27, colors: [0xc8a06a, 0x8a6a3e, 0xa8845a], box: 1.15, speed: 6.5 });
    effects.smokePuff(V(prop.x, prop.y, prop.z), { count: 3, color: 0xa8916f, size: 1.6, life: 0.8, peak: 0.26 });
    audio.sfx('land');
    if (Math.random() < 0.75) { const n = 2 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) spawnPickup('credit', prop.x, prop.y + 0.4, prop.z, 2 + (Math.random() * 3 | 0)); }
    if (Math.random() < 0.18) spawnPickup('health', prop.x, prop.y + 0.4, prop.z, 30);
  } else {
    pendingBooms.push({ t: 0.03, x: prop.x, y: prop.y, z: prop.z, scale: 1.5, barrel: prop });
  }
}
function explodeBarrel(x, y, z, scale) {
  const c = V(x, y, z);
  effects.explosion(c, scale, 0xff6a2a);
  effects.voxelBurst(c, { count: 20, colors: [0xff8c3c, 0x8a8f9c, 0x55483a], box: 1.3, speed: 9 });
  audio.sfx('explosion');
  shakeMag = Math.min(0.6, shakeMag + 0.3);
  for (const e of [...enemies]) {
    if (e.dead) continue;
    const d = V(e.pos.x - x, 0, e.pos.z - z).length();
    if (d < 5.5 * scale) { _v1.set(e.pos.x, e.pos.y + e.centerY, e.pos.z).sub(c).normalize(); damageEnemy(e, 110 * (1 - d / (6 * scale)) + 30, V(e.pos.x, e.pos.y + e.centerY, e.pos.z), _v1, { knock: 8 }); }
  }
  const dh = Math.hypot(hero.pos.x - x, hero.pos.z - z);
  if (dh < 4.5 * scale && hero.deadT < 0) damageHero(26, c);
  for (const prop of [...world.barrels, ...world.breakables]) {
    if (!prop.alive || prop.kind !== 'barrel') continue;
    if (Math.hypot(prop.x - x, prop.z - z) < 5.5) pendingBooms.push({ t: 0.14, x: prop.x, y: prop.y, z: prop.z, scale: 1.4, barrel: prop });
  }
  for (const prop of world.breakables) if (prop.alive && Math.hypot(prop.x - x, prop.z - z) < 4) damageProp(prop, 999, null);
}
function updatePendingBooms(dt) {
  for (let i = pendingBooms.length - 1; i >= 0; i--) {
    const b = pendingBooms[i]; b.t -= dt;
    if (b.t <= 0) {
      if (b.barrel) { if (b.barrel.alive) { b.barrel.alive = false; b.barrel.mesh.visible = false; explodeBarrel(b.x, b.y, b.z, b.scale || 1.5); } }
      else { effects.explosion(V(b.x, b.y, b.z), b.scale || 1.4, 0xffa040); audio.sfx('explosion'); }
      pendingBooms.splice(i, 1);
    }
  }
}

// ---------------- world / mission loading ----------------
function loadMissionWorld(idx) {
  for (const e of [...enemies]) removeEnemy(e);
  enemies = []; clearPickups(); effects.clearBolts(); effects.clearTrail(); pendingBooms = [];
  lockedTarget = null; run.bossRef = null;
  if (world) world.dispose();
  const mission = MISSIONS[idx];
  const mood = idx % 3; // per-mission light/weather variant: low sun / noon / high sun
  const sunLift = [0.72, 1.0, 1.35][mood], fogMul = [1.18, 1.0, 0.84][mood];
  world = buildWorld(scene, mission.district, templates, idx + 1, { incursion: !!mission.incursion, sunLift });
  threatNow = threatForMission(idx);
  world.setReflections(!save.settings.ps2);
  const pal = PALETTES[mission.district % 3];
  scene.fog = new T.FogExp2(pal.fog, pal.fogDensity * fogMul); // atmospheric scattering: exponential haze
  if (mission.incursion) { scene.fog.color.setHex(0x2e6a8a); scene.fog.density = pal.fogDensity * fogMul * 1.55; } // Vale Prime storm haze
  scene.background = new T.Color(pal.skyMid);
  sun.color.setHex(pal.sun); sun.intensity = pal.sunI;
  sun.position.set(pal.sunDir[0] * 2, pal.sunDir[1] * sunLift * 2, pal.sunDir[2] * 2);
  sunDirV.set(pal.sunDir[0], pal.sunDir[1] * sunLift, pal.sunDir[2]).normalize();
  sun.target.position.set(0, 0, 0);
  hemi.color.setHex(pal.hemiSky); hemi.groundColor.setHex(pal.hemiGnd); hemi.intensity = pal.hemiI;
  applyEnvironment(pal);
}
function resetHero(pos) {
  hero.pos.copy(pos); hero.vel.set(0, 0, 0);
  hero.stats = playerStats(save);
  hero.hp = hero.stats.maxHp; hero.energy = hero.stats.maxEnergy;
  hero.heat = 0; hero.overheated = false; hero.charges = hero.stats.dashCharges; hero.chargeT = 0;
  hero.deadT = -1; hero.dashT = 0; hero.iframesT = 0; hero.hurtT = 0; hero.meleeT = -1; hero.charge = 0;
  hero.yaw = Math.PI; hero.grounded = true; hero.jumps = 0;
  camYaw = Math.PI; camPitch = -0.06; camDist = 7;
}
// ---------------- phases ----------------
function currentObjectivePos() {
  const m = MISSIONS[missionIdx];
  const ph = m.phases[run.phaseIdx];
  if (!ph) return null;
  if (ph.type === 'reach') return _v1.set(ph.pos[0], 0, ph.pos[1]);
  if (ph.type === 'rescue') { const p = ph.points[run.rescueIdx]; return p ? _v1.set(p[0], 0, p[1]) : null; }
  if (ph.type === 'defend' && world.relay) return _v1.set(world.relay.x, 0, world.relay.z);
  if (ph.type === 'boss' && run.bossRef && !run.bossRef.dead) return _v1.set(run.bossRef.pos.x, 0, run.bossRef.pos.z);
  if (ph.type === 'wave' || ph.type === 'defend') {
    let best = null, bd = Infinity;
    for (const e of enemies) { if (e.dead) continue; const d = (e.pos.x - hero.pos.x) ** 2 + (e.pos.z - hero.pos.z) ** 2; if (d < bd) { bd = d; best = e; } }
    if (best) return _v1.set(best.pos.x, 0, best.pos.z);
  }
  return null;
}
function setObjective(title, text, sub = '') {
  $('objTitle').textContent = title; $('objText').textContent = text; $('objSub').textContent = sub;
}
function spawnGroup(groupIdx) {
  const m = MISSIONS[missionIdx];
  const ph = m.phases[run.phaseIdx];
  const groups = ph.groups || [];
  if (groupIdx >= groups.length) return;
  const [kind, count] = groups[groupIdx];
  const relayAvoid = ph.type === 'defend' && world.relay ? [[world.relay.x, world.relay.z]] : [];
  const pts = world.spawnPoints(count, kind === 'turret' ? 16 : 18, 46, [...relayAvoid, [hero.pos.x, hero.pos.z]]);
  pts.forEach(([x, z], i) => {
    const e = spawnEnemy(variantFor(m.district, kind, Math.random()), x, z);
    if (ph.type === 'defend' && kind !== 'turret' && i % 2 === 0) e.targetRelay = true;
  });
  if (groupIdx > 0) { banner('WAVE ' + (groupIdx + 1), ph.text, 1700); audio.sfx('wave'); }
}
function startPhase(idx) {
  run.phaseIdx = idx; run.groupIdx = 0; run.rescueIdx = 0; run.surgeFired = false;
  run.phaseStartPos.copy(hero.pos);
  const m = MISSIONS[missionIdx];
  const ph = m.phases[idx];
  marker.visible = false;
  show($('bossWrap'), false);
  $('targetWrap').classList.add('hidden');
  if (world.relay) world.removeRelay();
  // hide rescue beacons
  world.beacons.forEach((b, i) => world.setBeacon(i, 0, 0, false));
  if (ph.type === 'wave') {
    setObjective('OBJECTIVE — ' + ph.text.toUpperCase(), ph.text, enemiesLeftText());
    run.groups = ph.groups; spawnGroup(0);
  } else if (ph.type === 'reach') {
    marker.position.set(ph.pos[0], world.groundHeight(ph.pos[0], ph.pos[1]) + 2.4, ph.pos[1]);
    marker.visible = true;
    setObjective('OBJECTIVE — ' + ph.marker.toUpperCase(), ph.text, 'Follow the gold marker');
  } else if (ph.type === 'defend') {
    const spots = [[0, -14], [20, -6], [-20, 10], [8, 20]];
    const s = spots[(missionIdx + idx) % spots.length];
    world.createRelay(s[0], s[1], ph.targetName);
    run.relayMax = ph.hp; run.relayHp = ph.hp;
    marker.position.set(s[0], world.groundHeight(s[0], s[1]) + 6, s[1]); marker.visible = true;
    setObjective('DEFEND — ' + ph.targetName.toUpperCase(), ph.text, 'Destroy attackers · protect the relay core');
    $('targetName').textContent = ph.targetName.toUpperCase();
    $('targetWrap').classList.remove('hidden');
    run.groups = ph.groups; spawnGroup(0);
    radio('LIRA / RADIO', ph.targetName + ' is exposed. Hold the ring, Verrin.', 3);
  } else if (ph.type === 'rescue') {
    ph.points.forEach(([x, z], i) => world.setBeacon(i, x, z, true));
    setObjective('RESCUE', ph.text, 'Shelter 1 of ' + ph.points.length + ' — follow the green beacon');
    radio('LIRA / RADIO', 'Survivor shelters marked green. Reach each one.', 3);
  } else if (ph.type === 'boss') {
    setObjective(ph.name, ph.text, 'Watch the telegraphs · hit the glowing core');
    const gx = clamp(hero.pos.x * -0.4, -12, 12), gz = -26;
    const boss = spawnEnemy(ph.kind, gx === 0 ? 0 : gx, gz);
    run.bossRef = boss; run.bossBarks.clear();
    boss.skyshackle = !!ph.skyshackle; // S-9 Vayan, the Skyshackle: masked machine-priest boss (mission 17, not the finale)
    if (boss.skyshackle) {
      boss.magCd = 4; boss.model.group.scale.setScalar(1.18);
      const gear = new T.Group();
      const ringM = new T.MeshStandardMaterial({ color: 0x2a3542, emissive: 0x35c8ff, emissiveIntensity: 1.6, metalness: 0.85, roughness: 0.3 });
      const r1 = new T.Mesh(new T.TorusGeometry(2.7, 0.13, 10, 40), ringM);
      const r2 = new T.Mesh(new T.TorusGeometry(3.3, 0.09, 10, 40), ringM);
      r2.rotation.x = Math.PI / 2.4;
      gear.add(r1, r2);
      gear.position.y = boss.centerY;
      gear.add(new T.PointLight(0x66ccff, 40, 20, 2));
      boss.model.group.add(gear);
      boss.magRings = gear;
    }
    $('bossName').textContent = ph.name;
    show($('bossWrap'), true);
    banner(ph.name, ph.text, 2600);
    audio.sfx('boss');
    radio('LIRA / RADIO', ph.skyshackle ? 'Magnetic signature — a machine that OWNS metal! Its shield eats shots, and the pull drags you in. DASH to break free!' : 'Warden-class signature! Core is the weak point — keep moving!', 3.4);
  }
  hero.grounded = true;
}
function enemiesLeftText() {
  const alive = enemies.filter((e) => !e.dead).length;
  const m = MISSIONS[missionIdx]; const ph = m.phases[run.phaseIdx];
  if (ph && ph.groups) {
    const remaining = ph.groups.slice(run.groupIdx + 1).reduce((a, g) => a + g[1], 0);
    return alive + remaining > 0 ? (alive + remaining) + ' hostiles remain' : '';
  }
  return alive > 0 ? alive + ' hostiles remain' : '';
}
function completePhase() {
  audio.sfx('wave');
  save.credits += 30; run.creditsEarned += 30;
  const m = MISSIONS[missionIdx];
  if (run.phaseIdx + 1 >= m.phases.length) { missionComplete(); return; }
  banner('OBJECTIVE COMPLETE', '+30 salvage credits', 1600);
  startPhase(run.phaseIdx + 1);
}
function updatePhase(dt) {
  const m = MISSIONS[missionIdx];
  const ph = m.phases[run.phaseIdx];
  if (!ph) return;
  const aliveCount = enemies.filter((e) => !e.dead).length;
  if (ph.type === 'wave') {
    $('objSub').textContent = enemiesLeftText();
    if (aliveCount === 0) {
      run.groupIdx++;
      if (run.groupIdx < ph.groups.length) spawnGroup(run.groupIdx);
      else completePhase();
    }
  } else if (ph.type === 'reach') {
    const d = Math.hypot(hero.pos.x - ph.pos[0], hero.pos.z - ph.pos[1]);
    if (d < 2.6) {
      marker.visible = false;
      effects.burst(_v1.set(hero.pos.x, hero.pos.y + 1.4, hero.pos.z), { count: 26, colors: [0xffd27a, 0xffffff, 0xffb13c], speed: 6, life: 0.7, size: 6, grav: -2 });
      completePhase();
    }
  } else if (ph.type === 'defend') {
    $('objSub').textContent = enemiesLeftText() + '  ·  Relay hull ' + Math.max(0, Math.ceil(run.relayHp)) + '/' + run.relayMax;
    $('targetBarFill').style.width = clamp(run.relayHp / run.relayMax * 100, 0, 100) + '%';
    if (ph.surge && !run.surgeFired && run.relayMax > 0 && run.relayHp < run.relayMax * 0.55) {
      // scripted incursion beat: the collapsing sky throws a wreckage surge at the Core
      run.surgeFired = true;
      banner('⚠ INCURSION SURGE', 'The core is being pulled — hold!', 2000);
      radio('LIRA / RADIO', 'Surge wave inbound! The sky is falling on the Core — hold the ring, Verrin!', 3.6);
      audio.sfx('boss');
      shakeMag = Math.min(0.6, shakeMag + 0.35);
      for (const [x, z] of world.spawnPoints(5, 16, 40, [[hero.pos.x, hero.pos.z]])) spawnEnemy(Math.random() < 0.3 ? 'walker' : 'drone', x, z);
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * TAU, r = 12 + Math.random() * 20;
        pendingBooms.push({ t: 0.15 * i, x: Math.cos(a) * r, y: 2, z: Math.sin(a) * r, scale: 1.3 });
      }
    }
    if (run.relayHp <= 0) {
      banner('RELAY DESTROYED', 'Systems rebooting the phase…', 2000);
      audio.sfx('defeat');
      const tok = runToken; // if the player restarts/quits first, this timer is stale
      setTimeout(() => { if (state === 'playing' && tok === runToken) restartPhase(true); }, 900);
      run.relayHp = 99999; // guard re-entry
      return;
    }
    if (aliveCount === 0) {
      run.groupIdx++;
      if (run.groupIdx < ph.groups.length) spawnGroup(run.groupIdx);
      else completePhase();
    }
  } else if (ph.type === 'rescue') {
    const p = ph.points[run.rescueIdx];
    if (p && Math.hypot(hero.pos.x - p[0], hero.pos.z - p[1]) < 3.1) {
      world.setBeacon(run.rescueIdx, p[0], p[1], false);
      effects.burst(_v1.set(p[0], 1.2, p[1]), { count: 22, colors: [0x4dff7a, 0xffffff], speed: 5, life: 0.6, size: 6, grav: -1 });
      audio.sfx('pickup');
      run.rescueIdx++;
      if (run.rescueIdx >= ph.points.length) completePhase();
      else { setObjective('RESCUE', ph.text, 'Shelter ' + (run.rescueIdx + 1) + ' of ' + ph.points.length + ' — follow the green beacon'); toast('SURVIVORS SECURED ✓'); }
    }
  } else if (ph.type === 'boss') {
    const b = run.bossRef;
    if (b) {
      show($('bossWrap'), true);
      $('bossBarFill').style.width = clamp(b.hp / b.maxHp * 100, 0, 100) + '%';
      const frac = b.hp / b.maxHp;
      for (const [th, line] of [[0.75, 'Core shielding dropping — keep the pressure on!'], [0.25, 'It\'s cracking open! One last push!']]) {
        if (frac < th && !run.bossBarks.has(th)) { run.bossBarks.add(th); radio('LIRA / RADIO', line, 3); }
      }
      if (b.dead && b.removeMe) completePhase();
      else if (b.dead && b.deadT > 1.1) b.removeMe = true;
    }
  }
}
function restartPhase(silent = false) {
  runToken++; // invalidate any pending restart/death/outro timers from the old phase
  for (const e of [...enemies]) removeEnemy(e);
  enemies = []; clearPickups(); effects.clearBolts(); effects.clearTrail(); pendingBooms = [];
  lockedTarget = null;
  hero.hp = hero.stats.maxHp; hero.energy = hero.stats.maxEnergy; hero.heat = 0; hero.overheated = false;
  hero.deadT = -1; hero.vel.set(0, 0, 0);
  hero.pos.copy(run.phaseStartPos);
  hero.pos.y = world.groundHeight(hero.pos.x, hero.pos.z, 999);
  camYaw = Math.PI; camPitch = -0.06;
  if (world.relay) world.removeRelay();
  show($('bossWrap'), false);
  startPhase(run.phaseIdx);
  if (!silent) toast('CHECKPOINT — PHASE RESTARTED');
}

// ---------------- mission flow ----------------
function startMission(idx, skipCutscene = false) {
  runToken++;
  missionIdx = idx;
  loadMissionWorld(idx);
  resetHero(SPAWN.clone());
  hero.pos.y = world.groundHeight(hero.pos.x, hero.pos.z, 999);
  run.score = 0; run.combo = 0; run.comboT = 0; run.kills = 0; run.shots = 0; run.hits = 0;
  run.damageTaken = 0; run.creditsEarned = 0; run.startT = elapsed; run.deaths = 0; run.finished = false;
  run.phaseStartPos.copy(SPAWN);
  radioQueue = [];
  const m = MISSIONS[idx];
  $('missionTag').textContent = 'MISSION ' + String(idx + 1).padStart(2, '0') + ' · ' + DISTRICTS[m.district].name;
  audio.setMood(m.district);
  showScreen(null);
  show($('hud'), true);
  updateTouchVisibility();
  const begin = () => {
    state = 'playing';
    show($('cutscene'), false);
    show($('hud'), true);
    updateTouchVisibility();
    banner('MISSION ' + (idx + 1), m.title.toUpperCase(), 2400);
    startPhase(0);
    input.requestLock();
  };
  if (skipCutscene || !m.intro) begin();
  else playCutscene(m.intro, begin);
}
function missionComplete() {
  if (run.finished) return;
  run.finished = true;
  const m = MISSIONS[missionIdx];
  const timeSec = elapsed - run.startT;
  const accuracy = run.shots > 0 ? run.hits / run.shots : 0;
  const rank = missionRank({ score: run.score, timeSec, deaths: run.deaths, accuracy, damageTaken: run.damageTaken });
  const rankBonus = RANK_BONUS[rank];
  save.credits += m.reward + rankBonus;
  run.creditsEarned += m.reward + rankBonus;
  const prevRank = save.ranks[missionIdx];
  if (!prevRank || RANK_ORDER[rank] > RANK_ORDER[prevRank]) save.ranks[missionIdx] = rank;
  save.unlocked = clamp(Math.max(save.unlocked, missionIdx + 2), 1, MISSIONS.length);
  save.started = true;
  persist();
  audio.sfx('victory');
  input.exitLock();
  state = 'results';
  // fanfare bursts
  for (let i = 0; i < 5; i++) pendingBooms.push({ t: i * 0.18, x: hero.pos.x + (Math.random() - 0.5) * 8, y: hero.pos.y + 2 + Math.random() * 3, z: hero.pos.z + (Math.random() - 0.5) * 8, scale: 0.9, firework: true });
  $('resKicker').textContent = missionIdx === MISSIONS.length - 1 ? '★ CAMPAIGN COMPLETE — EVERY ROAD OPEN ★' : 'MISSION COMPLETE';
  $('resTitleText').textContent = 'Mission ' + (missionIdx + 1) + ' — ' + m.title;
  $('resRank').textContent = rank;
  $('resStats').innerHTML =
    '<div><span>Time</span><b>' + formatTime(timeSec) + '</b></div>' +
    '<div><span>KOs</span><b>' + run.kills + '</b></div>' +
    '<div><span>Score</span><b>' + run.score.toLocaleString() + '</b></div>' +
    '<div><span>Accuracy</span><b>' + Math.round(accuracy * 100) + '%</b></div>' +
    '<div><span>Damage taken</span><b>' + Math.round(run.damageTaken) + '</b></div>' +
    '<div><span>Deaths</span><b>' + run.deaths + '</b></div>';
  $('resCredits').textContent = '+' + run.creditsEarned + ' ◈ SALVAGE CREDITS (incl. ●' + rank + ' bonus ' + rankBonus + ')';
  $('btnNextMission').style.display = missionIdx < MISSIONS.length - 1 ? '' : 'none';
  show($('hud'), false); updateTouchVisibility();
  show($('resultScreen'), true);
  if (m.outro && m.outro.length) { const tok = runToken; setTimeout(() => { if (state === 'results' && tok === runToken) playCutscene(m.outro, () => { state = 'results'; show($('cutscene'), false); show($('resultScreen'), true); }); }, 600); }
}
function failMissionToTitle() {
  runToken++;
  input.exitLock();
  state = 'title';
  show($('deadScreen'), false); show($('hud'), false);
  loadMenuScene();
  showScreen($('titleScreen'));
  refreshTitle();
}

// ---------------- hero damage ----------------
function damageHero(dmg, fromPos) {
  if (hero.deadT >= 0 || hero.iframesT > 0 || state !== 'playing') return;
  hero.hp -= dmg; run.damageTaken += dmg;
  hero.hurtT = 1; hero.iframesT = Math.max(hero.iframesT, 0.45);
  run.combo = 0;
  const v = $('dmgVignette'); v.style.opacity = '1'; setTimeout(() => { if (hero.hp > 30) v.style.opacity = '0'; }, 160);
  audio.sfx('hurt');
  shakeMag = Math.min(0.55, shakeMag + 0.18);
  if (fromPos) { _v1.subVectors(hero.pos, fromPos); _v1.y = 0; if (_v1.lengthSq() > 0.01) { _v1.normalize(); hero.vel.x += _v1.x * 4; hero.vel.z += _v1.z * 4; } }
  dmgNumber(_v1.set(hero.pos.x, hero.pos.y + 1.8, hero.pos.z), '-' + Math.round(dmg), 'hurt');
  if (hero.hp <= 0) {
    hero.hp = 0; hero.deadT = 0; run.deaths++;
    audio.sfx('defeat');
    effects.explosion(_v1.set(hero.pos.x, hero.pos.y + 1.2, hero.pos.z), 1.2, 0xff5040);
    input.exitLock();
    const tok = runToken;
    setTimeout(() => {
      if (tok === runToken && hero.deadT >= 0 && state === 'playing') {
        state = 'dead'; show($('deadScreen'), true); updateTouchVisibility();
      }
    }, 1250);
  }
}

// ---------------- combat helpers ----------------
const _s1 = new T.Vector3(), _s2 = new T.Vector3(), _s3 = new T.Vector3();
function segPointDist(a, b, p) {
  _s1.subVectors(b, a); _s2.subVectors(p, a);
  const len2 = _s1.lengthSq();
  const t = len2 > 0 ? clamp(_s2.dot(_s1) / len2, 0, 1) : 0;
  _s3.copy(a).addScaledVector(_s1, t);
  return _s3.distanceTo(p);
}
function boltHitWorld(pos) {
  if (pos.y < world.groundHeight(pos.x, pos.z, pos.y + 2) + 0.06) return true;
  for (const c of world.circles) {
    if (c.breakRef && !c.breakRef.alive) continue;
    if (pos.y < (c.topY ?? 99) && Math.hypot(pos.x - c.x, pos.z - c.z) < c.r) return true;
  }
  return false;
}
function onBoltMove(bolt, prev, pos) {
  if (bolt.fromPlayer) {
    // sample segment at 3 points for fast bolts
    for (let s = 0; s <= 1; s += 0.5) {
      _v1.lerpVectors(prev, pos, s);
      // enemies
      for (const e of enemies) {
        if (e.dead) continue;
        enemyCenter(e, _v2);
        if (segPointDist(prev, pos, _v2) < e.hitR + (bolt.heavy ? 0.5 : 0.15)) {
          const hitPos = _v1.clone();
          _v3.subVectors(pos, prev).normalize();
          if (bolt.heavy) { heavyImpact(pos, bolt); }
          else { run.hits++; damageEnemy(e, bolt.dmg * falloff(_v1.distanceTo(hero.pos)), hitPos, _v3); }
          return true;
        }
      }
      if (!bolt.heavy) {
        for (const prop of [...world.breakables, ...world.barrels]) {
          if (!prop.alive) continue;
          _v2.set(prop.x, prop.y, prop.z);
          if (_v1.distanceTo(_v2) < 0.85) {
            run.hits++; _v3.subVectors(pos, prev).normalize();
            damageProp(prop, bolt.dmg, _v1.clone(), _v3);
            return true;
          }
        }
      }
      if (boltHitWorld(_v1)) {
        if (bolt.heavy) heavyImpact(_v1, bolt);
        else effects.sparks(_v1, null, 6);
        return true;
      }
      if (s >= 1) break;
    }
    if (bolt.life <= 0 && bolt.heavy) { heavyImpact(pos, bolt); return true; }
    return false;
  } else {
    // enemy bolt vs hero / relay / world
    if (world.relay && _v4.set(world.relay.x, 3.4, world.relay.z).distanceTo(pos) < 1.5) {
      run.relayHp -= bolt.dmg * 1.5;
      effects.sparks(pos, null, 8);
      audio.sfx('hit', { v: 0.8 });
      return true;
    }
    // hero capsule approx via segment-to-segment-ish sampling
    const feetY = hero.pos.y;
    for (let s = 0; s <= 1.01; s += 0.34) {
      _v1.lerpVectors(prev, pos, s);
      if (_v1.y > feetY + 0.15 && _v1.y < feetY + 1.85 && Math.hypot(_v1.x - hero.pos.x, _v1.z - hero.pos.z) < 0.62) {
        if (hero.deadT < 0) { damageHero(bolt.dmg, prev); effects.sparks(_v1, null, 8); }
        return true;
      }
    }
    if (boltHitWorld(pos)) { effects.sparks(pos, null, 4); return true; }
    return false;
  }
}
function heavyImpact(pos, bolt) {
  const R = hero.stats.heavyRadius;
  effects.explosion(pos, 1.5, 0xffb13c);
  audio.sfx('heavyFire'); audio.sfx('explosion', { v: 0.7 });
  shakeMag = Math.min(0.6, shakeMag + 0.3);
  triggerHitStop(0.09, 0.08);
  for (const e of [...enemies]) {
    if (e.dead) continue;
    enemyCenter(e, _v2);
    const d = _v2.distanceTo(pos);
    if (d < R + 1) {
      _v3.subVectors(_v2, pos); _v3.y *= 0.4; _v3.normalize();
      run.hits++;
      damageEnemy(e, bolt.dmg * (1 - (d / (R + 1)) * 0.45), _v2.clone(), _v3, { knock: 10, knockUp: 5 });
    }
  }
  for (const prop of world.breakables) if (prop.alive && Math.hypot(prop.x - pos.x, prop.z - pos.z) < R) damageProp(prop, 999, null);
  for (const prop of world.barrels) if (prop.alive && Math.hypot(prop.x - pos.x, prop.z - pos.z) < R + 1) pendingBooms.push({ t: 0.08, x: prop.x, y: prop.y, z: prop.z, scale: 1.4, barrel: prop });
  const dh = Math.hypot(hero.pos.x - pos.x, hero.pos.z - pos.z);
  if (dh < R * 0.7) damageHero(14, pos);
}
function tryMelee() {
  hero.meleeT = 0; hero.meleeCd = 0.45; hero.meleeHitDone = false;
  audio.sfx('melee');
  effects.slash(hero.pos, hero.yaw);
  _v1.set(Math.sin(hero.yaw), 0, Math.cos(hero.yaw));
  effects.burst(_v1.multiplyScalar(1.6).add(hero.pos), { count: 6, colors: [0x7df9ff], speed: 3, life: 0.25, size: 5, grav: 0 });
}

// ---------------- hero update ----------------
const _aimDir = new T.Vector3(), _moveDir = new T.Vector3(), _camPos = new T.Vector3(), _chest = new T.Vector3();
function heroAimDir() {
  return _aimDir.set(Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch));
}
function updateHero(dt) {
  const st = hero.stats;
  hero.fireCd -= dt; hero.meleeCd -= dt; hero.iframesT -= dt; hero.hurtT = Math.max(0, hero.hurtT - dt * 2.4);
  hero.coyoteT -= dt; hero.jetT = Math.max(0, hero.jetT - dt * 2);
  hero.landT = Math.max(0, hero.landT - dt * 3.4);
  hero.jumpBufferT = Math.max(0, hero.jumpBufferT - dt);
  if (hero.meleeCd < 0) hero.meleeCd = 0;
  if (hero.meleeT >= 0) {
    hero.meleeT += dt / 0.32;
    if (!hero.meleeHitDone && hero.meleeT > 0.3) {
      hero.meleeHitDone = true;
      const fx = Math.sin(hero.yaw), fz = Math.cos(hero.yaw);
      for (const e of [...enemies]) {
        if (e.dead) continue;
        const dx = e.pos.x - hero.pos.x, dz = e.pos.z - hero.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.7 + e.radius && (d < 0.8 || (dx * fx + dz * fz) / d > 0.15)) {
          _v1.set(e.pos.x, e.pos.y + e.centerY, e.pos.z);
          _v2.set(dx, 0.2, dz).normalize();
          run.hits++;
          damageEnemy(e, 20, _v1.clone(), _v2, { knock: 9 });
        }
      }
      for (const prop of [...world.breakables, ...world.barrels]) {
        if (prop.alive && Math.hypot(prop.x - hero.pos.x, prop.z - hero.pos.z) < 2.4) damageProp(prop, 30, V(prop.x, prop.y, prop.z));
      }
    }
    if (hero.meleeT >= 1) hero.meleeT = -1;
  }
  if (hero.deadT >= 0) {
    hero.deadT += dt;
    hero.vel.x *= Math.exp(-6 * dt); hero.vel.z *= Math.exp(-6 * dt);
    hero.pos.addScaledVector(hero.vel, dt);
    hero.pos.y = world.groundHeight(hero.pos.x, hero.pos.z, 999);
    heroModel.group.position.copy(hero.pos);
    heroModel.group.rotation.y = hero.yaw;
    heroModel.animate(dt, { speed: 0, grounded: true, deadT: hero.deadT, baseY: hero.pos.y, hurtT: 0 });
    heroModel.group.updateMatrixWorld(true);
    return;
  }
  // energy regen + dash recharge
  hero.energy = clamp(hero.energy + dt * 7, 0, st.maxEnergy);
  if (hero.charges < st.dashCharges) {
    hero.chargeT += dt;
    if (hero.chargeT >= st.dashRecharge) { hero.chargeT = 0; hero.charges++; }
  } else hero.chargeT = 0;
  // heat
  if (elapsed - hero.lastFireT > 0.28 && !hero.overheated) hero.heat = Math.max(0, hero.heat - dt * 38);
  if (hero.overheated && hero.heat <= 30) hero.overheated = false;

  const aiming = input.aim;
  // --- movement basis (camera-relative)
  const fwd = _v1.set(Math.sin(camYaw), 0, Math.cos(camYaw));
  const right = _v2.set(-fwd.z, 0, fwd.x); // cross(fwd, up): facing -Z (yaw=π) -> right = +X ✓
  _moveDir.set(0, 0, 0)
    .addScaledVector(fwd, input.moveY)
    .addScaledVector(right, input.moveX);
  const moveLen = _moveDir.length();
  const hasMove = moveLen > 0.08;
  if (hasMove) _moveDir.normalize();
  const speedMul = st.speedMul * (aiming ? 0.55 : 1);
  const maxSpeed = 7.4 * speedMul;

  // --- dash
  if (input.pressed.has('dash') && hero.charges > 0 && hero.deadT < 0 && (!hero.grounded ? !hero.airDashUsed : true)) {
    hero.charges--; hero.dashT = 0.22;
    hero.iframesT = Math.max(hero.iframesT, 0.38);
    if (hasMove) hero.dashDir.copy(_moveDir);
    else hero.dashDir.set(Math.sin(hero.yaw), 0, Math.cos(hero.yaw));
    if (!hero.grounded) hero.airDashUsed = true;
    // keep vertical momentum a touch when dashing in air
    audio.sfx('dash');
    if (hero.grounded) audio.screech(0.85); // tire bite on dash launch
    fovKick = 9;
    effects.burst(_v1.set(hero.pos.x, hero.pos.y + 0.3, hero.pos.z), { count: 12, colors: [0x63e6ff, 0xffffff], speed: 4, life: 0.35, size: 6, grav: 0 });
  }
  if (hero.dashT > 0) hero.dashT -= dt;

  // --- jump / jetpack (double jump)
  if (input.pressed.has('jump')) hero.jumpBufferT = 0.13;
  if (hero.jumpBufferT > 0 && hero.deadT < 0) {
    if (hero.grounded || hero.coyoteT > 0) {
      hero.vel.y = 8.9; hero.grounded = false; hero.jumps = 1; hero.coyoteT = 0; hero.jumpCutDone = false; hero.jumpBufferT = 0;
      audio.sfx('jump');
      effects.puff(_v1.set(hero.pos.x, hero.pos.y + 0.1, hero.pos.z), 0xcfc4b0, 5);
    } else if (hero.jumps < 2) {
      hero.vel.y = Math.max(hero.vel.y, 8.0); hero.jumps = 2; hero.jetT = 1; hero.jumpCutDone = false; hero.jumpBufferT = 0;
      audio.sfx('jet');
      effects.burst(_v1.set(hero.pos.x, hero.pos.y + 0.2, hero.pos.z), { count: 14, colors: [0xff9a3c, 0x63e6ff], speed: 5, life: 0.35, size: 6, grav: 2 });
    }
  }
  if (!input.jumpHeld && hero.vel.y > 3.5 && !hero.jumpCutDone && hero.jumps > 0) { hero.vel.y *= 0.55; hero.jumpCutDone = true; }

  // --- melee
  if (input.pressed.has('melee') && hero.meleeCd <= 0 && hero.deadT < 0) tryMelee();

  // --- horizontal velocity
  if (hero.dashT > 0) {
    const k = hero.dashT / 0.22;
    hero.vel.x = hero.dashDir.x * 25 * (0.55 + 0.45 * k);
    hero.vel.z = hero.dashDir.z * 25 * (0.55 + 0.45 * k);
    if (!hero.grounded) hero.vel.y = Math.max(hero.vel.y, -1);
    effects.puff(_v1.set(hero.pos.x, hero.pos.y + 0.4, hero.pos.z), 0x63c8ff, 1, 5);
    hero._trailT = (hero._trailT || 0) - dt;
    if (hero._trailT <= 0) {
      hero._trailT = 0.045;
      effects.addTrailPoint(hero.pos.x, hero.pos.y, hero.pos.z, 0.85, 0x0a0a0d, 6);
      { // wet-road tire spray behind the dash (plaza + ring road only)
        const hr = Math.hypot(hero.pos.x, hero.pos.z);
        if (hr < 13 || (hr > 23.5 && hr < 31.5)) effects.burst(_v1.set(hero.pos.x - Math.sin(hero.yaw) * 0.3, hero.pos.y + 0.15, hero.pos.z - Math.cos(hero.yaw) * 0.3), { count: 3, colors: [0xbfd9ec, 0x8fb6cc], speed: 3.5, life: 0.45, size: 3.5, grav: -11, dir: { x: -Math.sin(hero.yaw), y: 0.5, z: -Math.cos(hero.yaw) }, spread: 0.8 });
      }
      effects.smokePuff(_v1.set(hero.pos.x - Math.sin(hero.yaw) * 0.3, hero.pos.y + 0.25, hero.pos.z - Math.cos(hero.yaw) * 0.3),
        { count: 1, color: 0x9a8d78, size: 1.5, life: 0.85, spread: 0.4, up: 1.1, peak: 0.3 });
    }
  } else {
    const accel = hero.grounded ? 16 : 4.5;
    const tx = _moveDir.x * maxSpeed * clamp(moveLen, 0, 1);
    const tz = _moveDir.z * maxSpeed * clamp(moveLen, 0, 1);
    const blend = 1 - Math.exp(-accel * dt);
    hero.vel.x += (tx - hero.vel.x) * blend;
    hero.vel.z += (tz - hero.vel.z) * blend;
  }
  // --- gravity & integrate
  hero.vel.y -= 24 * dt;
  const wasGrounded = hero.grounded;
  const prevVy = hero.vel.y;
  hero.pos.addScaledVector(hero.vel, dt);
  const gh = world.groundHeight(hero.pos.x, hero.pos.z, hero.pos.y);
  if (hero.pos.y <= gh && hero.vel.y <= 0.5) {
    if (!wasGrounded) {
      if (prevVy < -11) { audio.sfx('land'); effects.puff(_v1.set(hero.pos.x, hero.pos.y + 0.15, hero.pos.z), 0xcfc4b0, 8, 7); effects.smokePuff(_v1.set(hero.pos.x, hero.pos.y + 0.3, hero.pos.z), { count: 6, color: 0xb09a78, size: 2.0, life: 1.0, spread: 1.4, peak: 0.32 }); shakeMag = Math.min(0.4, shakeMag + 0.08); }
      else if (prevVy < -4) effects.puff(_v1.set(hero.pos.x, hero.pos.y + 0.1, hero.pos.z), 0xcfc4b0, 3);
      hero.jumps = 0; hero.airDashUsed = false;
      if (prevVy < -4) hero.landT = clamp(-prevVy / 15, 0.3, 1);
    }
    hero.pos.y = gh; hero.vel.y = 0; hero.grounded = true; hero.coyoteT = 0.12;
  } else if (hero.pos.y > gh + 0.03) {
    if (wasGrounded) hero.coyoteT = 0.12;
    hero.grounded = false;
  }
  world.resolveXZ(hero.pos, 0.45, hero.pos.y);
  // booster pads: launch along pad direction with dash physics + energy refill
  if (hero.grounded && hero.deadT < 0) {
    for (const pad of world.boostPads) {
      if (pad.cd > 0) continue;
      if (Math.hypot(hero.pos.x - pad.x, hero.pos.z - pad.z) < 2.0) {
        pad.cd = 1.4;
        hero.dashT = 0.34;
        hero.dashDir.set(pad.dirX, 0, pad.dirZ);
        hero.iframesT = Math.max(hero.iframesT, 0.35);
        hero.vel.y = Math.max(hero.vel.y, 4.2);
        hero.grounded = false; hero.jumps = 1;
        hero.energy = clamp(hero.energy + 25, 0, hero.stats.maxEnergy);
        fovKick = 13;
        audio.sfx('jet'); audio.sfx('dash');
        effects.burst(_v1.set(pad.x, 0.4, pad.z), { count: 20, colors: [0xffb13c, 0xff8c2e, 0xffffff], speed: 6, life: 0.45, size: 6, grav: -2 });
        if (!run.boostSeen) { run.boostSeen = true; toast('⚡ BOOST PAD — +ENERGY', 1800); }
      }
    }
  }

  // --- facing
  let desiredYaw = hero.yaw;
  if (lockedTarget && !lockedTarget.dead) {
    desiredYaw = Math.atan2(lockedTarget.pos.x - hero.pos.x, lockedTarget.pos.z - hero.pos.z);
  } else if (aiming || input.fireHeld || input.padFire) {
    desiredYaw = Math.atan2(Math.sin(camYaw), Math.cos(camYaw));
  } else if (hasMove) {
    desiredYaw = Math.atan2(_moveDir.x, _moveDir.z);
  }
  const turnRate = (aiming || input.fireHeld) ? 16 : 10;
  hero.yaw = angleLerp(hero.yaw, desiredYaw, 1 - Math.exp(-turnRate * dt));

  // --- fire blaster
  const firing = (input.fireHeld || input.padFire) && hero.deadT < 0 && hero.meleeT < 0;
  if (firing && hero.fireCd <= 0 && !hero.overheated) {
    hero.fireCd = 1 / st.fireRate;
    hero.lastFireT = elapsed;
    hero.heat += 6.2;
    if (hero.heat >= 100) { hero.heat = 100; hero.overheated = true; audio.sfx('overheat'); toast('⚠ BLASTER OVERHEATED — VENTING', 1200); }
    fireBlaster(aiming);
  }
  // --- heavy pulse charge
  const heavyHeld = input.heavyHeld || input.padHeavy;
  if (heavyHeld && hero.deadT < 0 && hero.meleeT < 0) {
    if (hero.charge === 0) audio.sfx('heavy');
    hero.charge = clamp(hero.charge + dt / 0.6, 0, 1);
    heroModel.parts.muzzle.getWorldPosition(_v1);
    effects.spawnParticle(_v1.x, _v1.y, _v1.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.25, 5 + hero.charge * 5, 0xffb13c, 0, 0);
  } else if (hero.charge > 0) {
    const c = hero.charge; hero.charge = 0;
    if (c >= 0.25 && hero.energy >= 15) {
      hero.energy = Math.max(0, hero.energy - (15 + c * 25));
      fireHeavy(c);
    } else if (c >= 0.25) { audio.sfx('overheat'); toast('NOT ENOUGH ENERGY FOR PULSE', 1100); }
  }

  // --- footsteps / jet particles
  const hSpeed = Math.hypot(hero.vel.x, hero.vel.z);
  if (hero.grounded && hSpeed > 2.5) {
    if (Math.random() < dt * hSpeed * 0.9) { audio.sfx('step'); }
    if (Math.random() < dt * 6) effects.puff(_v1.set(hero.pos.x, hero.pos.y + 0.08, hero.pos.z), 0xb8a888, 1, 4);
  }
  if (hero.jetT > 0 && hero.jetT < 0.9) effects.burst(_v1.set(hero.pos.x - Math.sin(hero.yaw) * 0.2, hero.pos.y + 0.16, hero.pos.z - Math.cos(hero.yaw) * 0.2), { count: 2, colors: [0xff9a3c, 0xffd27a], speed: 2.5, life: 0.3, size: 5, grav: 3 });
  if (hero.jetT > 0.4 && hero.grounded && hSpeed > 6) {
    hero._trailT = (hero._trailT || 0) - dt;
    if (hero._trailT <= 0) { hero._trailT = 0.05; effects.addTrailPoint(hero.pos.x, hero.pos.y, hero.pos.z, 0.7, 0x0a0a0d, 5); }
  }
  if (hero.deadT >= 0) hero.deadT += dt;

  { // contact blob shadow tracks the ground under the hero
    const bgy = world.groundHeight(hero.pos.x, hero.pos.z, 999);
    const hover = Math.max(0, hero.pos.y - bgy);
    heroBlob.position.set(hero.pos.x, bgy + 0.06, hero.pos.z);
    const bs = 2.7 * (1 + hover * 0.14);
    heroBlob.scale.set(bs, bs, 1);
    heroBlob.material.opacity = clamp(0.55 - hover * 0.07, 0.12, 0.55);
  }
  // --- apply to model
  heroModel.group.position.copy(hero.pos);
  heroModel.group.rotation.y = hero.yaw;
  heroAimDir(); const aimPitch = Math.asin(clamp(_aimDir.y, -1, 1));
  const _yawDelta = ((hero.yaw - (hero._prevYaw ?? hero.yaw) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  hero._prevYaw = hero.yaw;
  const heroTurnRate = dt > 0 ? _yawDelta / dt : 0;
  { // Night Shift stems: continuous jetpack engine + surface scuff, driven per frame
    const jettingNow = hero.jetT > 0.4;
    audio.setEngine({
      level: hero.deadT >= 0 ? 0 : (jettingNow ? 0.15 : hero.dashT > 0 ? 0.11 : hSpeed > 1 ? 0.03 : 0.014),
      rpm: jettingNow ? 0.9 : hero.dashT > 0 ? 0.62 : clamp(hSpeed / 18, 0, 0.45),
      load: (jettingNow || hero.dashT > 0) ? 1 : clamp(hSpeed / 18, 0, 1),
      boost: jettingNow ? clamp(hero.jetT, 0, 1) : 0,
    });
    const slipNow = hero.dashT > 0 ? 0.9 : (hero.grounded && hSpeed > 9 && Math.abs(heroTurnRate) > 2.4 ? clamp(Math.abs(heroTurnRate) / 4, 0, 1) : 0);
    audio.setSurface({ speed: hSpeed, slip: slipNow, grounded: hero.grounded });
    hero._screechCd = Math.max(0, (hero._screechCd || 0) - dt);
    if (slipNow > 0.55 && hero._screechCd <= 0) { audio.screech(0.7); hero._screechCd = 1.4; }
    if (world.rumbleStrips) { // front axle now, rear axle 1.9m/speed later (audio schedules both)
      for (const st of world.rumbleStrips) {
        st.cd = Math.max(0, st.cd - dt);
        if (st.cd > 0 || !hero.grounded || hSpeed < 4.5 || hero.deadT >= 0) continue;
        const dx = hero.pos.x - st.x, dz = hero.pos.z - st.z;
        const tan = dx * st.tanX + dz * st.tanZ, rad = dx * st.radX + dz * st.radZ;
        if (Math.abs(tan) < 2.4 && Math.abs(rad) < 3.4) {
          st.cd = 1.4;
          audio.rumbleStrip(clamp(hSpeed / 16, 0.35, 1.1), hSpeed);
          if (save.settings.shake) shakeMag = Math.min(0.5, shakeMag + 0.06);
        }
      }
    }
  }
  heroModel.animate(dt, {
    speed: hSpeed, grounded: hero.grounded, vy: hero.vel.y,
    aiming: aiming || firing, firing, meleeT: hero.meleeT >= 0 ? hero.meleeT : -1,
    dashing: hero.dashT > 0, hurtT: hero.hurtT, deadT: hero.deadT,
    jetting: hero.jetT > 0.4, aimPitch: aiming ? -camPitch : 0,
    crouch: aiming && hSpeed < 0.6 && hero.grounded, baseY: hero.pos.y, landT: hero.landT,
    turnRate: heroTurnRate,
  });
  heroModel.group.updateMatrixWorld(true);
}
function fireBlaster(aiming) {
  const st = hero.stats;
  heroModel.parts.muzzle.getWorldPosition(_v1);
  // aim point: locked target chest, else camera ray convergence
  _v2.copy(hero.pos); _v2.y += 1.45;
  let targetPoint;
  if (lockedTarget && !lockedTarget.dead) {
    targetPoint = enemyCenter(lockedTarget, _v3);
    // slight lead for drones
    if (lockedTarget.kind === 'drone') { targetPoint.addScaledVector(lockedTarget.vel, 0.12); }
  } else {
    const dir = heroAimDir();
    targetPoint = _v3.copy(camera.position).addScaledVector(dir, 70);
    targetPoint.y += 0; // keep level with crosshair
    // soft aim assist: snap to enemy near ray
    let best = null, bestScore = 0.06;
    for (const e of enemies) {
      if (e.dead) continue;
      enemyCenter(e, _v4);
      const d = _v4.distanceTo(targetPoint);
      const hd = Math.hypot(e.pos.x - hero.pos.x, e.pos.z - hero.pos.z);
      if (hd < 55) { const score = d / Math.max(6, hd); if (score < bestScore) { bestScore = score; best = e; } }
    }
    if (best && aiming) targetPoint = enemyCenter(best, _v3);
  }
  _v4.subVectors(targetPoint, _v1).normalize();
  // hipfire spread
  const spread = aiming || lockedTarget ? 0.004 : 0.022;
  _v4.x += (Math.random() - 0.5) * 2 * spread; _v4.y += (Math.random() - 0.5) * 2 * spread; _v4.z += (Math.random() - 0.5) * 2 * spread;
  _v4.normalize();
  const dmg = st.blasterDmg * (aiming ? 1.1 : 1);
  effects.fireBolt(_v1, _v4, 62, { color: 0x63e6ff, dmg, fromPlayer: true, len: 1.7 });
  run.shots++;
  audio.sfx('shoot');
  effects.flashLight.position.copy(_v1); effects.flashLight.intensity = 7; effects.flashLight.color.setHex(0x63c8ff);
  fovKick = Math.max(fovKick, aiming ? 0 : 1.2);
  shakeMag = Math.min(0.3, shakeMag + (aiming ? 0.012 : 0.03));
}
function fireHeavy(chargeT) {
  const st = hero.stats;
  heroModel.parts.muzzle.getWorldPosition(_v1);
  let targetPoint;
  if (lockedTarget && !lockedTarget.dead) targetPoint = enemyCenter(lockedTarget, _v3);
  else { const dir = heroAimDir(); targetPoint = _v3.copy(camera.position).addScaledVector(dir, 60); }
  _v4.subVectors(targetPoint, _v1).normalize();
  const dmg = st.heavyDmg * (0.45 + 0.55 * chargeT);
  effects.fireBolt(_v1, _v4, 46, { color: 0xffb13c, dmg, fromPlayer: true, heavy: true, len: 2.2 });
  run.shots++;
  audio.sfx('heavyFire');
  shakeMag = Math.min(0.5, shakeMag + 0.14);
}

// ---------------- enemies update ----------------
function faceToward(e, tx, tz, dt, rate = 6) {
  const desired = Math.atan2(tx - e.pos.x, tz - e.pos.z);
  e.yaw = angleLerp(e.yaw, desired, 1 - Math.exp(-rate * dt));
}
function enemyFireBolt(e, targetPos, { dmg, speed, color = 0xff5040, spread = 0.05, count = 1 } = {}) {
  e.model.group.updateMatrixWorld(true);
  const from = e.model.parts.muzzle ? e.model.parts.muzzle.getWorldPosition(new T.Vector3()) : V(e.pos.x, e.pos.y + e.centerY, e.pos.z);
  for (let i = 0; i < count; i++) {
    _v1.subVectors(targetPos, from).normalize();
    _v1.x += (Math.random() - 0.5) * spread; _v1.y += (Math.random() - 0.5) * spread * 0.6; _v1.z += (Math.random() - 0.5) * spread;
    _v1.normalize();
    effects.fireBolt(from, _v1.clone(), speed, { color, dmg, fromPlayer: false, len: 1.4 });
  }
  audio.sfx('enemyShoot', { v: 0.8 });
}
// Recast-style steering: follow the smoothed A* path (replans when the goal
// moves or the path is finished); null = direct steering fallback.
function navSteerDir(e, tx, tz, dt) {
  if (!world || !world.nav) return null;
  e.navT -= dt;
  const moved = Math.hypot(tx - e.navTX, tz - e.navTZ) > 3.5;
  if (!e.navPath || (e.navT <= 0 && (moved || e.navIdx >= e.navPath.length - 1))) {
    e.navPath = world.nav.findPath(e.pos.x, e.pos.z, tx, tz, e.radius * 0.8 + 0.3);
    e.navIdx = 0; e.navT = 0.55 + Math.random() * 0.3; e.navTX = tx; e.navTZ = tz;
  }
  if (!e.navPath || e.navPath.length < 2) return null;
  while (e.navIdx < e.navPath.length - 1 && Math.hypot(e.navPath[e.navIdx].x - e.pos.x, e.navPath[e.navIdx].z - e.pos.z) < 1.6) e.navIdx++;
  const wp = e.navPath[e.navIdx];
  const dx = wp.x - e.pos.x, dz = wp.z - e.pos.z, d = Math.hypot(dx, dz);
  return d < 0.05 ? null : { x: dx / d, z: dz / d };
}
function updateEnemy(e, dt) {
  e.hurtT = Math.max(0, e.hurtT - dt * 3);
  e.flashT = Math.max(0, e.flashT - dt * 6);
  for (const m of e.mats) {
    if (e.flashT > 0) { m.emissive.setHex(0xff3820); m.emissiveIntensity = 0.85 * e.flashT + (m.userData.bi || 0) * (1 - e.flashT); }
    else if (m.emissive.getHex() === 0xff3820) { m.emissive.setHex(m.userData.be ?? 0); m.emissiveIntensity = m.userData.bi ?? 1; }
  }
  if (e.blob) {
    const bgy = world.groundHeight(e.pos.x, e.pos.z, 999);
    e.blob.position.set(e.pos.x, bgy + 0.05, e.pos.z);
    if (e.kind === 'drone') e.blob.material.opacity = 0.2;
  }
  if (e.dead) {
    e.deadT += dt;
    e.model.animate(dt, { ...e.animState, hurtT: 0, deadT: e.deadT, speed: 0, charging: false });
    e.model.group.position.y = e.pos.y + (e.kind === 'drone' ? 2.6 - e.deadT * 1.6 : 0);
    if (e.deadT > 1.15) e.removeMe = true;
    return;
  }
  e.touchCd -= dt;
  e.fireCd -= dt;
  e.attackCd -= dt;
  e.strafeT -= dt;
  if (e.strafeT <= 0) { e.strafeT = 2 + Math.random() * 3; e.strafeDir *= -1; }
  const targetPos = e.targetRelay && world.relay ? _v1.set(world.relay.x, 3.4, world.relay.z) : null;
  const goalX = targetPos ? targetPos.x : hero.pos.x;
  const goalZ = targetPos ? targetPos.z : hero.pos.z;
  const dx = goalX - e.pos.x, dz = goalZ - e.pos.z;
  const distGoal = Math.hypot(dx, dz);
  const dh = Math.hypot(hero.pos.x - e.pos.x, hero.pos.z - e.pos.z);
  const enrageMul = e.enraged ? 1.3 : 1;
  let moveX = 0, moveZ = 0, speedNow = 0;
  e.charging = false;

  if (e.kind === 'drone') {
    // hover-strafe around goal at mid range
    const want = e.targetRelay ? 11 : 12;
    let tx = 0, tz = 0;
    if (distGoal > want + 2) { tx = dx / distGoal; tz = dz / distGoal; }
    else if (distGoal < want - 3) { tx = -dx / distGoal; tz = -dz / distGoal; }
    // tangential strafe
    tx += (-dz / (distGoal || 1)) * e.strafeDir * 0.7;
    tz += (dx / (distGoal || 1)) * e.strafeDir * 0.7;
    const tl = Math.hypot(tx, tz) || 1;
    speedNow = e.speed * enrageMul;
    moveX = tx / tl; moveZ = tz / tl;
    faceToward(e, goalX, goalZ, dt, 8);
    // hover fire
    if (e.fireCd <= 0 && !e.targetRelay && dh < 36 && hero.deadT < 0) {
      if (!e.chargeWarn) { e.chargeWarn = 0.45; e.charging = true; }
    }
    if (e.chargeWarn > 0) {
      e.chargeWarn -= dt; e.charging = true;
      if (e.chargeWarn <= 0) {
        e.chargeWarn = 0; e.fireCd = randRange(Math.random, 1.7, 2.6) / (enrageMul * threatNow.aggression);
        _v2.set(hero.pos.x + hero.vel.x * 0.18, hero.pos.y + 1.25, hero.pos.z + hero.vel.z * 0.18);
        enemyFireBolt(e, _v2, { dmg: ENEMIES.drone.dmg * e.dmgMul, speed: 27, spread: 0.06 });
      }
    }
    if (e.targetRelay && e.fireCd <= 0 && distGoal < 30) {
      if (!e.chargeWarn) e.chargeWarn = 0.5;
      if (e.chargeWarn > 0) { e.chargeWarn -= dt; e.charging = true; if (e.chargeWarn <= 0) { e.chargeWarn = 0; e.fireCd = 2.2 / threatNow.aggression; enemyFireBolt(e, _v2.set(goalX, 3.3, goalZ), { dmg: 16 * e.dmgMul, speed: 26, spread: 0.03 }); } }
    }
  } else if (e.kind === 'walker') {
    const want = e.targetRelay ? 9 : 8;
    if (distGoal > want) { const nd = navSteerDir(e, goalX, goalZ, dt); if (nd) { moveX = nd.x; moveZ = nd.z; } else { moveX = dx / distGoal; moveZ = dz / distGoal; } speedNow = e.speed * enrageMul; faceToward(e, goalX, goalZ, dt, 5); }
    else faceToward(e, goalX, goalZ, dt, 7);
    // lunge when hero close and hero is goal
    if (!e.targetRelay && dh < 4.2 && e.attackCd <= 0 && hero.deadT < 0) {
      e.attackCd = 2.4; e.stateT = 0.45;
      _v2.set(Math.sin(e.yaw), 0, Math.cos(e.yaw));
      e.vel.x += _v2.x * 13; e.vel.z += _v2.z * 13;
      audio.sfx('dash', { v: 0.7 });
    }
    e.stateT -= dt;
    // ranged
    if (e.fireCd <= 0 && distGoal < 34 && (e.targetRelay || hero.deadT < 0)) {
      if (!e.chargeWarn) e.chargeWarn = 0.55;
      if (e.chargeWarn > 0) {
        e.chargeWarn -= dt; e.charging = true;
        if (e.chargeWarn <= 0) {
          e.chargeWarn = 0; e.fireCd = randRange(Math.random, 2.2, 3) / (enrageMul * threatNow.aggression);
          const ty = e.targetRelay ? 3.3 : hero.pos.y + 1.2;
          _v2.set(goalX, ty, goalZ);
          enemyFireBolt(e, _v2, { dmg: ENEMIES.walker.dmg * e.dmgMul, speed: 25, spread: 0.045, count: (missionIdx > 6 || e.elite) ? 2 : 1 });
          e.animState.aimPitch = 0.15;
        }
      }
    }
  } else if (e.kind === 'turret') {
    faceToward(e, hero.pos.x, hero.pos.z, dt, 4);
    if (e.fireCd <= 0 && dh < 38 && hero.deadT < 0) {
      if (!e.chargeWarn) e.chargeWarn = 0.65;
      if (e.chargeWarn > 0) {
        e.chargeWarn -= dt; e.charging = true;
        if (e.chargeWarn <= 0 && e.burstLeft <= 0) { e.burstLeft = 3; e.burstT = 0; e.chargeWarn = 0; }
      }
    }
    if (e.burstLeft > 0) {
      e.burstT -= dt;
      if (e.burstT <= 0) {
        e.burstT = 0.14; e.burstLeft--;
        _v2.set(hero.pos.x + hero.vel.x * 0.12, hero.pos.y + 1.2, hero.pos.z + hero.vel.z * 0.12);
        enemyFireBolt(e, _v2, { dmg: ENEMIES.turret.dmg * e.dmgMul, speed: 30, spread: 0.035 });
        if (e.burstLeft <= 0) e.fireCd = randRange(Math.random, 2.4, 3.2) / threatNow.aggression;
      }
    }
    const dy = (hero.pos.y + 1.2) - (e.pos.y + 1.7);
    e.animState.pitch = clamp(-Math.atan2(dy, Math.max(2, dh)), -0.7, 0.7);
    e.animState.charging = e.charging;
  } else { // brute / boss
    const isBoss = e.kind === 'boss';
    if (e.shieldT > 0) {
      e.shieldT -= dt;
      if (Math.random() < dt * 24) effects.spawnParticle(e.pos.x + (Math.random() - 0.5) * 3.4, e.pos.y + e.centerY + (Math.random() - 0.5) * 2.5, e.pos.z + (Math.random() - 0.5) * 3.4, 0, 0.4, 0, 0.5, 4, 0x66ccff, 0, 1);
      if (e.shieldT <= 0) { e.shieldT = 0; effects.shockwave(V(e.pos.x, e.pos.y + 1.5, e.pos.z), 4, 0x66ccff); }
    }
    if (e.skyshackle) {
      if (e.magRings) { e.magRings.rotation.x += dt * 0.9; e.magRings.rotation.y += dt * 1.35; }
      e.skyCd = (e.skyCd ?? 11) - dt / threatNow.aggression;
      if (e.skyCd <= 0) {
        // the collapsing sky keeps dropping wreckage around you — visual threat, dodged by moving
        e.skyCd = randRange(Math.random, 11, 15);
        toast('☄ SKY COLLAPSE — WATCH THE FALL!', 1300);
        shakeMag = Math.min(0.55, shakeMag + 0.18);
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * TAU, r = 9 + Math.random() * 9;
          const bx = hero.pos.x + Math.cos(a) * r, bz = hero.pos.z + Math.sin(a) * r;
          pendingBooms.push({ t: i * 0.22, x: bx, y: world.groundHeight(bx, bz, 999) + 1.6, z: bz, scale: 1.35 });
        }
      }
    }
    if (e.state === 'chargeTele') {
      e.stateT -= dt; faceToward(e, hero.pos.x, hero.pos.z, dt, 3);
      e.attackT = 0; e.attack = 'charge';
      if (Math.random() < dt * 22) effects.puff(_v1.set(e.pos.x, e.pos.y + 0.2, e.pos.z), 0xcfc4b0, 1);
      if (e.stateT <= 0) {
        e.state = 'charging'; e.stateT = 0.85;
        e.chargeDirX = Math.sin(e.yaw); e.chargeDirZ = Math.cos(e.yaw);
        audio.sfx('dash', { v: 1.2 });
      }
    } else if (e.state === 'magTele') {
      e.stateT -= dt; e.charging = true; e.attack = 'charge'; e.attackT = 0;
      faceToward(e, hero.pos.x, hero.pos.z, dt, 2);
      if (Math.random() < dt * 30) effects.spawnParticle(e.pos.x + (e.pos.x - hero.pos.x) * 0.2, e.pos.y + 1.5, e.pos.z + (e.pos.z - hero.pos.z) * 0.2, (hero.pos.x - e.pos.x) * 0.6, 0.5, (hero.pos.z - e.pos.z) * 0.6, 0.3, 4, 0x66ccff, 0, 0);
      if (e.stateT <= 0) {
        e.state = 'chase'; e.attack = 'idle'; e.attackT = -1; e.attackCd = 1.2; e.magCd = randRange(Math.random, 5.5, 7.5);
        audio.sfx('heavyFire', { v: 0.9 });
        effects.shockwave(V(e.pos.x, e.pos.y + 1.5, e.pos.z), 7, 0x66ccff);
        if (hero.deadT < 0 && hero.dashT <= 0 && dh < 22 && dh > 0.5) {
          hero.vel.x += ((e.pos.x - hero.pos.x) / dh) * 15;
          hero.vel.z += ((e.pos.z - hero.pos.z) / dh) * 15;
          hero.vel.y = Math.max(hero.vel.y, 2.5);
          toast('🧲 MAGNETIC PULL!', 1200);
          shakeMag = Math.min(0.55, shakeMag + 0.22);
        } else if (hero.deadT < 0) toast('🧲 PULL BROKEN — NICE DASH!', 1100);
      }
    } else if (e.state === 'charging') {
      e.stateT -= dt;
      speedNow = 15 * enrageMul;
      moveX = e.chargeDirX; moveZ = e.chargeDirZ;
      effects.puff(_v1.set(e.pos.x, e.pos.y + 0.3, e.pos.z), 0xcfc4b0, 2, 6);
      e._trailT = (e._trailT || 0) - dt;
      if (e._trailT <= 0) {
        e._trailT = 0.05;
        effects.addTrailPoint(e.pos.x, e.pos.y + 0.1, e.pos.z, 2.4, 0x14100c, 7);
        effects.smokePuff(_v1.set(e.pos.x, e.pos.y + 0.4, e.pos.z), { count: 2, color: 0xa8916f, size: 2.2, life: 1.1, spread: 1.6, peak: 0.34 });
      }
      if (e.stateT <= 0 || Math.hypot(e.pos.x, e.pos.z) > ARENA_R - 3) {
        e.state = 'stunned'; e.stateT = 1.4; e.attack = 'idle'; e.attackT = -1;
        toast('💥 WARDEN STUNNED — HIT THE CORE!', 1600);
        audio.sfx('slam');
        effects.shockwave(V(e.pos.x, e.pos.y + 0.4, e.pos.z), 5, 0xffb13c);
        shakeMag = Math.min(0.5, shakeMag + 0.2);
      }
    } else if (e.state === 'stunned') {
      e.stateT -= dt; e.attack = 'idle';
      if (e.stateT <= 0) { e.state = 'chase'; e.attackCd = 2.2; }
    } else {
      // chase
      if (dh > 4.4) { const nd = navSteerDir(e, hero.pos.x, hero.pos.z, dt); if (nd) { moveX = nd.x; moveZ = nd.z; } else { moveX = (hero.pos.x - e.pos.x) / dh; moveZ = (hero.pos.z - e.pos.z) / dh; } speedNow = e.speed * enrageMul; }
      faceToward(e, hero.pos.x, hero.pos.z, dt, 3.2);
      e.attack = 'idle'; e.attackT = -1;
      if (e.skyshackle) {
        e.magCd = (e.magCd ?? 5) - dt / threatNow.aggression;
        if (e.magCd <= 0 && hero.deadT < 0) {
          e.magFlip = !e.magFlip;
          if (e.magFlip && dh < 26) {
            e.state = 'magTele'; e.stateT = 0.75; e.magCd = 7;
            toast('⚠ MAGNETIC SURGE CHARGING — MOVE!', 1100);
          } else {
            e.shieldT = 2.4; e.magCd = randRange(Math.random, 5.5, 7.5);
            toast('🧲 POLARITY SHIELD UP — HOLD FIRE!', 1400);
            audio.sfx('boss', { v: 0.7 });
            effects.shockwave(V(e.pos.x, e.pos.y + 1.5, e.pos.z), 6, 0x66ccff);
          }
        }
      }
      if (e.attackCd <= 0 && hero.deadT < 0 && e.state === 'chase') {
        if (dh < 3.9 * (isBoss ? 1.3 : 1)) {
          // slam
          e.state = 'slam'; e.stateT = 0.95; e.attack = 'slam'; e.attackT = 0; e.attackCd = randRange(Math.random, 2.6, 3.6) / enrageMul;
          audio.sfx('boss', { v: 0.8 });
        } else if (dh > 9 && dh < 24 && Math.random() < 0.6) {
          e.state = 'chargeTele'; e.stateT = 0.65; e.attackCd = randRange(Math.random, 3.2, 4.6) / enrageMul;
          toast('⚠ WARDEN CHARGING — DODGE!', 1100); audio.sfx('boss', { v: 0.6 });
        } else if (isBoss && dh > 13 && dh < 34) {
          e.state = 'shoot'; e.stateT = 0.9; e.attack = 'shoot'; e.attackT = 0; e.attackCd = randRange(Math.random, 3.4, 4.6) / enrageMul;
          e.charging = true;
        }
      }
    }
    if (e.state === 'slam') {
      e.stateT -= dt;
      e.attackT = clamp(1 - e.stateT / 0.95, 0, 1);
      if (e.attackT >= 0.62 && !e.slamDone) {
        e.slamDone = true;
        audio.sfx('slam');
        effects.shockwave(V(e.pos.x, e.pos.y + 0.3, e.pos.z), 5.2, 0xff8c3c);
        effects.burst(V(e.pos.x, e.pos.y + 0.4, e.pos.z), { count: 26, colors: [0xffb13c, 0xc8a06a, 0xffffff], speed: 8, life: 0.6, size: 6, grav: -9 });
        shakeMag = Math.min(0.65, shakeMag + 0.3);
        if (dh < 4.6 && hero.pos.y - e.pos.y < 2.2 && hero.deadT < 0) {
          damageHero(24 * e.dmgMul, e.pos);
          hero.vel.y = Math.max(hero.vel.y, 7);
          hero.vel.x += (hero.pos.x - e.pos.x) / Math.max(1, dh) * 9;
          hero.vel.z += (hero.pos.z - e.pos.z) / Math.max(1, dh) * 9;
        }
      }
      if (e.stateT <= 0) { e.state = 'chase'; e.attack = 'idle'; e.attackT = -1; e.slamDone = false; }
    }
    if (e.state === 'shoot') {
      e.stateT -= dt; e.attackT = clamp(1 - e.stateT / 0.9, 0, 1);
      e.charging = e.attackT < 0.7;
      if (e.attackT >= 0.7 && !e.shootDone) {
        e.shootDone = true;
        _v2.set(hero.pos.x, hero.pos.y + 1.2, hero.pos.z);
        enemyFireBolt(e, _v2, { dmg: 15 * e.dmgMul, speed: 32, spread: e.skyshackle ? 0.09 : (e.enraged ? 0.05 : 0.02), count: e.skyshackle ? 5 : 3 });
        // side bolts handled by spread approx
        audio.sfx('heavyFire', { v: 0.5 });
      }
      if (e.stateT <= 0) { e.state = 'chase'; e.attack = 'idle'; e.attackT = -1; e.shootDone = false; e.charging = false; }
    }
  }
  // --- integrate movement + knockback decay
  const kv = 1 - Math.exp(-7 * dt);
  e.vel.x += ((moveX * speedNow) - e.vel.x * (speedNow > 0 ? 0.4 : 1)) * kv * 1.4;
  e.vel.z += ((moveZ * speedNow) - e.vel.z * (speedNow > 0 ? 0.4 : 1)) * kv * 1.4;
  if (e.stateT && e.kind === 'walker') e.animState.lungeT = clamp(e.stateT / 0.45, 0, 1) * (e.stateT > 0 ? 1 : 0);
  else e.animState.lungeT = 0;
  e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt;
  // knockback friction when no move intent
  if (speedNow === 0) { e.vel.x *= Math.exp(-5 * dt); e.vel.z *= Math.exp(-5 * dt); }
  if (e.kind !== 'turret') world.resolveXZ(e.pos, e.radius * 0.8, e.pos.y);
  if (e.kind === 'turret') e.pos.y = world.groundHeight(e.pos.x, e.pos.z, 999);
  else if (e.kind !== 'drone') e.pos.y = world.groundHeight(e.pos.x, e.pos.z, e.pos.y);
  else e.pos.y = world.groundHeight(e.pos.x, e.pos.z, 999);
  // separation
  for (const o of enemies) {
    if (o === e || o.dead) continue;
    const sx = e.pos.x - o.pos.x, sz = e.pos.z - o.pos.z;
    const sd = Math.hypot(sx, sz), min = e.radius + o.radius + 0.3;
    if (sd > 0.01 && sd < min) { e.pos.x += (sx / sd) * (min - sd) * 0.5; e.pos.z += (sz / sd) * (min - sd) * 0.5; }
  }
  // contact damage (walker lunge / brute proximity handled by slam; small touch)
  if (e.kind === 'walker' && dh < e.radius + 0.85 && e.touchCd <= 0 && hero.deadT < 0) {
    e.touchCd = 1.1; damageHero(12 * e.dmgMul, e.pos);
  }
  if ((e.kind === 'brute' || e.kind === 'boss') && e.state === 'charging' && dh < e.radius + 0.9 && e.touchCd <= 0 && hero.deadT < 0) {
    e.touchCd = 0.9; damageHero(20 * e.dmgMul, e.pos);
  }
  // --- pose model
  e.model.group.position.set(e.pos.x, e.pos.y + (e.kind === 'drone' ? 2.6 : 0), e.pos.z);
  e.model.group.rotation.y = e.yaw;
  { // body rolls into turns, linked to yaw rate (vehicle-style steering rig)
    const dyA = ((e.yaw - (e.prevYaw ?? e.yaw) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    e.prevYaw = e.yaw;
    const yawRate = dt > 0 ? dyA / dt : 0;
    let bankT = e.kind === 'turret' ? 0 : clamp(yawRate * 0.09, -0.38, 0.38);
    if (e.kind === 'drone') bankT += clamp((e.vel.x * Math.cos(e.yaw) - e.vel.z * Math.sin(e.yaw)) * 0.03, -0.3, 0.3);
    e.bank = damp(e.bank || 0, bankT, 8, dt);
    e.model.group.rotation.z = e.bank;
  }
  const hSpeed = Math.hypot(e.vel.x, e.vel.z);
  const fwdComp = e.vel.x * Math.sin(e.yaw) + e.vel.z * Math.cos(e.yaw);
  const rightComp = e.vel.x * Math.cos(e.yaw) - e.vel.z * Math.sin(e.yaw);
  e.animState = {
    speed: hSpeed, velF: fwdComp, velR: rightComp, vy: e.vel.y,
    charging: e.charging, hurtT: e.hurtT, deadT: -1,
    aimPitch: e.animState.aimPitch, pitch: e.animState.pitch || 0,
    attack: e.attack, attackT: e.attackT, enraged: e.enraged,
    lungeT: e.animState.lungeT || 0, yaw: 0,
  };
  e.model.animate(dt, e.animState);
}

// ---------------- lock-on ----------------
function toggleLock() {
  if (lockedTarget && !lockedTarget.dead) { lockedTarget = null; audio.sfx('uiBack'); return; }
  let best = null, bestScore = Infinity;
  const dir = heroAimDir();
  for (const e of enemies) {
    if (e.dead) continue;
    enemyCenter(e, _v1);
    const toE = _v2.subVectors(_v1, hero.pos); _v2.y += 0;
    const dist = toE.length(); if (dist > 46 || dist < 1) continue;
    toE.normalize();
    const dot = toE.dot(dir);
    if (dot < 0.35) continue;
    const score = (1 - dot) * 100 + dist * 0.4;
    if (score < bestScore) { bestScore = score; best = e; }
  }
  if (best) { lockedTarget = best; audio.sfx('lock'); }
  else toast('NO TARGET IN SIGHT', 900);
}
function updateLock(dt) {
  const el = $('lockReticle');
  if (!lockedTarget || lockedTarget.dead) { el.style.display = 'none'; if (lockedTarget && lockedTarget.dead) lockedTarget = null; return; }
  enemyCenter(lockedTarget, _v1);
  const dist = _v1.distanceTo(hero.pos);
  if (dist > 52) { lockedTarget = null; el.style.display = 'none'; return; }
  _v1.project(camera);
  if (_v1.z > 1) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.style.left = ((_v1.x * 0.5 + 0.5) * window.innerWidth) + 'px';
  el.style.top = ((-_v1.y * 0.5 + 0.5) * window.innerHeight) + 'px';
  el.querySelector('.lrDist').textContent = Math.round(dist) + 'm';
}

// ---------------- camera ----------------
function updateCamera(dt) {
  const aiming = input.aim;
  // lock-on camera bias
  if (lockedTarget && !lockedTarget.dead) {
    const dx = lockedTarget.pos.x - hero.pos.x, dz = lockedTarget.pos.z - hero.pos.z;
    const yawT = Math.atan2(dx, dz);
    camYaw = angleLerp(camYaw, yawT, 1 - Math.exp(-7 * dt));
    enemyCenter(lockedTarget, _v1);
    const horiz = Math.hypot(dx, dz);
    const pitchT = clamp(Math.atan2((_v1.y - (hero.pos.y + 1.5)), Math.max(2, horiz)), -0.55, 0.75);
    camPitch = damp(camPitch, pitchT, 6, dt);
  }
  camPitch = clamp(camPitch, -1.15, 1.0);
  const dir = heroAimDir();
  const right = _v1.crossVectors(dir, new T.Vector3(0, 1, 0)).normalize();
  _chest.set(hero.pos.x, hero.pos.y + 1.62, hero.pos.z);
  const shoulder = aiming ? 1.0 : 0.35;
  const wantDist = aiming ? 4.3 : 7.0;
  camDist = damp(camDist, wantDist, 10, dt);
  // collision: shorten distance if ray hits ground/colliders
  let dist = camDist;
  for (let k = 1; k <= 8; k++) {
    const t = (k / 8) * dist;
    _v2.copy(_chest).addScaledVector(dir, -t).addScaledVector(right, shoulder * (t / camDist));
    const gy = world.groundHeight(_v2.x, _v2.z, _v2.y + 2) + 0.45;
    if (_v2.y < gy) { dist = Math.max(1.6, t * 0.85); break; }
    let hit = false;
    for (const c of world.circles) {
      if (c.breakRef && !c.breakRef.alive) continue;
      if (_v2.y < (c.topY ?? 99) && Math.hypot(_v2.x - c.x, _v2.z - c.z) < c.r + 0.3) { hit = true; break; }
    }
    if (!hit) for (const b of world.boxes) {
      if (_v2.y < b.top + 0.15 && _v2.x > b.minX - 0.35 && _v2.x < b.maxX + 0.35 && _v2.z > b.minZ - 0.35 && _v2.z < b.maxZ + 0.35) { hit = true; break; }
    }
    if (hit) { dist = Math.max(1.8, t * 0.85); break; }
  }
  { // pull in fast when blocked, ease back out slowly (no popping)
    const pushT = dist / Math.max(camDist, 0.001);
    camPush = damp(camPush, pushT, pushT < camPush ? 45 : 4.5, dt);
    dist = Math.max(1.6, camDist * camPush);
  }
  _camPos.copy(_chest).addScaledVector(dir, -dist).addScaledVector(right, shoulder * (dist / camDist));
  _camPos.y = Math.max(_camPos.y, world.groundHeight(_camPos.x, _camPos.z, _camPos.y + 2) + 0.5, 0.5);
  // shake
  shakeMag = Math.max(0, shakeMag - frameRealDt * 1.8); // trauma decays in real time, even mid hit-stop
  if (shakeMag > 0.003 && save.settings.shake) {
    const s = shakeMag * 0.35;
    _camPos.x += (Math.random() - 0.5) * s; _camPos.y += (Math.random() - 0.5) * s; _camPos.z += (Math.random() - 0.5) * s;
  }
  camera.position.copy(_camPos);
  _v3.copy(_chest).addScaledVector(dir, 24);
  if (shakeMag > 0.003 && save.settings.shake) { _v3.x += (Math.random() - 0.5) * shakeMag * 0.4; _v3.y += (Math.random() - 0.5) * shakeMag * 0.4; }
  camera.lookAt(_v3);
  // FOV kick (dash/aim)
  fovKick = damp(fovKick, aiming ? -7 : (Math.hypot(hero.vel.x, hero.vel.z) > 9 ? 4 : 0), 8, dt);
  const fov = 62 + fovKick;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // crosshair spread states
  const ch = $('crosshair');
  ch.classList.toggle('aiming', aiming);
  ch.classList.toggle('spread', !aiming && (input.fireHeld || input.padFire));
}

// ---------------- HUD ----------------
const hudCache = {};
function setText(id, txt) { if (hudCache[id] !== txt) { hudCache[id] = txt; $(id).textContent = txt; } }
function updateHUD(dt) {
  const st = hero.stats;
  const hpFrac = clamp(hero.hp / st.maxHp, 0, 1);
  $('hpBarFill').style.width = (hpFrac * 100) + '%';
  $('hpGhost').style.width = (hpFrac * 100) + '%';
  $('hpGhost').style.left = '0';
  document.querySelector('.hpBar').classList.toggle('low', hpFrac < 0.3);
  setText('hpText', String(Math.ceil(hero.hp)));
  $('enBarFill').style.width = clamp(hero.energy / st.maxEnergy * 100, 0, 100) + '%';
  setText('enText', String(Math.floor(hero.energy)));
  $('heatBarFill').style.width = hero.heat + '%';
  $('heatWrap').classList.toggle('overheated', hero.overheated || hero.heat > 82);
  setText('heatText', hero.overheated ? 'HOT!' : '');
  $('dmgVignette').classList.toggle('lowhp', hero.hp <= 30 && hero.hp > 0 && state === 'playing');
  if (hero.hp > 30) $('dmgVignette').style.opacity = '0';
  // dash pips
  const dp = $('dashPips');
  if (dp.childElementCount !== st.dashCharges) { dp.innerHTML = ''; for (let i = 0; i < st.dashCharges; i++) dp.appendChild(document.createElement('i')); }
  [...dp.children].forEach((el, i) => el.classList.toggle('on', i < hero.charges));
  const hp2 = $('heavyPips');
  if (hp2.childElementCount !== 4) { hp2.innerHTML = ''; for (let i = 0; i < 4; i++) hp2.appendChild(document.createElement('i')); }
  const chargePips = Math.round(hero.charge * 4);
  [...hp2.children].forEach((el, i) => el.classList.toggle('on', i < chargePips));
  hp2.classList.toggle('charging', hero.charge > 0);
  setText('creditsText', '◈ ' + save.credits);
  setText('scoreText', 'SCORE ' + run.score.toLocaleString());
  if (run.combo >= 3 && run.comboT > 0) {
    const mult = run.combo >= 30 ? '×3' : run.combo >= 15 ? '×2' : run.combo >= 7 ? '×1.5' : '';
    setText('comboText', run.combo + ' HITS ' + mult);
  } else setText('comboText', '');
  // hitmarker fade
  if (hitmarkerT > 0) { hitmarkerT -= dt; if (hitmarkerT <= 0) $('hitmarker').style.opacity = '0'; }
  // objective arrow
  const op = currentObjectivePos();
  const wrap = $('objArrowWrap');
  if (op) {
    const dx = op.x - hero.pos.x, dz = op.z - hero.pos.z;
    const dist = Math.hypot(dx, dz);
    wrap.style.display = dist < 3.5 ? 'none' : 'block';
    const fwd = _v1.set(Math.sin(camYaw), 0, Math.cos(camYaw));
    _v2.set(dx, 0, dz).normalize();
    const rightComp = _v2.x * -Math.cos(camYaw) + _v2.z * Math.sin(camYaw);
    const fwdComp = _v2.x * fwd.x + _v2.z * fwd.z;
    const ang = Math.atan2(rightComp, fwdComp) * 180 / Math.PI;
    $('objArrow').style.transform = 'rotate(' + ang + 'deg)';
    setText('objDist', Math.round(dist) + 'm');
  } else wrap.style.display = 'none';
  // marker spin/bob
  if (marker.visible) {
    marker.rotation.y += dt * 2.4;
    const dia = marker.getObjectByName('dia'); if (dia) dia.rotation.y += dt * 3;
    marker.position.y += Math.sin(elapsed * 2.6) * dt * 0.35;
  }
  // locked target mini bar
  const tw = $('targetWrap');
  const m = MISSIONS[missionIdx]; const ph = m.phases[run.phaseIdx];
  if (ph && ph.type !== 'defend') {
    if (lockedTarget && !lockedTarget.dead) {
      tw.classList.remove('hidden');
      setText('targetName', lockedTarget.kind.toUpperCase());
      $('targetBarFill').style.width = clamp(lockedTarget.hp / lockedTarget.maxHp * 100, 0, 100) + '%';
    } else tw.classList.add('hidden');
  }
  drawRadar();
}
const radarCtx = $('radar').getContext('2d');
function drawRadar() {
  const ctx = radarCtx, W = 132, C = W / 2, R = W / 2 - 4;
  ctx.clearRect(0, 0, W, W);
  ctx.save();
  ctx.beginPath(); ctx.arc(C, C, R, 0, TAU); ctx.clip();
  ctx.strokeStyle = 'rgba(99,230,255,0.25)'; ctx.lineWidth = 1;
  for (const r of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(C, C, R * r, 0, TAU); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(C, 4); ctx.lineTo(C, W - 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, C); ctx.lineTo(W - 4, C); ctx.stroke();
  const scale = R / 46;
  const fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
  const rightX = -fwdZ, rightZ = fwdX; // camera-relative right
  const plot = (wx, wz, color, size, shape) => {
    const dx = wx - hero.pos.x, dz = wz - hero.pos.z;
    const rx = dx * rightX + dz * rightZ;
    const ry = dx * fwdX + dz * fwdZ;
    let px = C + rx * scale, py = C - ry * scale;
    const d = Math.hypot(px - C, py - C);
    if (d > R - 5) { const k = (R - 5) / d; px = C + (px - C) * k; py = C + (py - C) * k; }
    ctx.fillStyle = color;
    if (shape === 'diamond') { ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI / 4); ctx.fillRect(-size / 2, -size / 2, size, size); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(px, py, size, 0, TAU); ctx.fill(); }
  };
  for (const e of enemies) if (!e.dead) plot(e.pos.x, e.pos.z, '#ff5540', e.kind === 'boss' || e.kind === 'brute' ? 5 : 3, 'dot');
  const op = currentObjectivePos();
  if (op) plot(op.x, op.z, '#ffd27a', 6, 'diamond');
  if (world && world.relay) plot(world.relay.x, world.relay.z, '#35e0ff', 5, 'diamond');
  // player arrow up
  ctx.fillStyle = '#bff3ff';
  ctx.beginPath(); ctx.moveTo(C, C - 7); ctx.lineTo(C - 5, C + 5); ctx.lineTo(C + 5, C + 5); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ---------------- cutscene ----------------
let cs = null;
function playCutscene(lines, onDone) {
  state = 'cutscene';
  cs = { lines, i: 0, chars: 0, t: 0, onDone };
  show($('cutscene'), true);
  show($('hud'), false);
  showScreen(null); // panels sit above the letterbox layer
  updateTouchVisibility();
  csStartLine();
}
function csStartLine() {
  const [name, text] = cs.lines[cs.i];
  $('csName').textContent = name;
  $('csPortrait').textContent = (name[0] || 'V').toUpperCase();
  $('csPortrait').style.background = name.startsWith('JORA') ? 'radial-gradient(circle at 35% 30%, #d8c8ff, #6b4adf 75%)'
    : name.startsWith('LIRA') ? 'radial-gradient(circle at 35% 30%, #b8ffd8, #17a05a 75%)'
    : name.startsWith('CAEL') ? 'radial-gradient(circle at 35% 30%, #ffd0b8, #c75a2a 75%)'
    : name.startsWith('ASTRO') ? 'radial-gradient(circle at 35% 30%, #b8f3ff, #1e8fa8 75%)'
    : 'radial-gradient(circle at 35% 30%, #ffe9bb, #ffb13c 70%)';
  cs.chars = 0; cs.t = 0; cs.holdT = 0; cs.full = text;
  { // storyboard panel transitions: box cuts in, portrait pops (CSS keyframes)
    const box = $('csBox'); box.classList.remove('shotIn'); void box.offsetWidth; box.classList.add('shotIn');
    const pf = $('csPortrait'); pf.classList.remove('popIn'); void pf.offsetWidth; pf.classList.add('popIn');
  }
  renderCsPips();
  $('csText').textContent = '';
  audio.sfx('ui');
}
function renderCsPips() {
  const el = $('csPips'); if (!el || !cs) return;
  el.innerHTML = cs.lines.map((_, i) => '<i class="' + (i < cs.i ? 'done' : i === cs.i ? 'now' : '') + '"></i>').join('');
}
function csAdvance() {
  if (!cs) return;
  if (cs.chars < cs.full.length) { cs.chars = cs.full.length; $('csText').textContent = cs.full; return; }
  cs.i++;
  if (cs.i >= cs.lines.length) {
    const done = cs.onDone; cs = null;
    show($('cutscene'), false);
    if (done) done();
    return;
  }
  csStartLine();
}
// Storyboard shots: each dialogue line is a film panel — the camera performs a
// move (orbit / dolly / crane / low angle / drift, chosen by speaker) and the
// hero turns to face the lens, so scenes read as animation, not a text card.
const CS_SHOTS = [
  (t) => ({ az: 2.2 + t * 0.14, r: 6.4 - Math.min(1.2, t * 0.25), y: 2.0 }),
  (t) => ({ az: 0.7 + Math.min(0.5, t * 0.12), r: 9.0 - Math.min(3.6, t * 0.7), y: 1.6 }),
  (t) => ({ az: 2.8, r: 7.2, y: 1.1 + Math.min(2.6, t * 0.45) }),
  (t) => ({ az: -0.9 + t * 0.06, r: 5.6, y: 0.75 }),
  (t) => ({ az: 1.6 + Math.sin(t * 0.5) * 0.35, r: 8.0, y: 2.6 }),
];
function csShotFor(lineIdx) {
  const name = (cs.lines[lineIdx] && cs.lines[lineIdx][0]) || '';
  let h = lineIdx * 7 + 3;
  for (let i = 0; i < name.length; i++) h += name.charCodeAt(i);
  return CS_SHOTS[((h % CS_SHOTS.length) + CS_SHOTS.length) % CS_SHOTS.length];
}
function updateCutscene(dt) {
  if (!cs) return;
  cs.t += dt; cs.holdT = (cs.holdT || 0) + dt;
  const target = Math.min(cs.full.length, Math.floor(cs.t * 42));
  if (target > cs.chars) { cs.chars = target; $('csText').textContent = cs.full.slice(0, cs.chars); }
  const s = csShotFor(cs.i)(cs.t);
  const cx = hero.pos.x + Math.sin(s.az) * s.r, cz = hero.pos.z + Math.cos(s.az) * s.r;
  camera.position.set(cx, hero.pos.y + s.y + Math.sin(elapsed * 0.4) * 0.12, cz);
  camera.lookAt(hero.pos.x, hero.pos.y + 1.35, hero.pos.z);
  heroModel.group.rotation.y = Math.atan2(cx - hero.pos.x, cz - hero.pos.z); // face the lens
  heroModel.animate(dt, { speed: 0, grounded: true, aiming: false, deadT: -1 });
  if (input.pressed.has('confirm')) { cs.holdT = 0; csAdvance(); return; }
  // auto-play panels: after the line finishes typing, hold one beat, then cut
  if (cs.chars >= cs.full.length && cs.holdT > cs.full.length / 42 + 2.0) csAdvance();
}

// ---------------- screens / menus ----------------
function showScreen(el) {
  for (const id of ['titleScreen', 'missionScreen', 'briefScreen', 'shopScreen', 'settingsPanel', 'helpScreen', 'pauseMenu', 'deadScreen', 'resultScreen']) {
    show($(id), $(id) === el);
  }
  updateTouchVisibility();
}
function updateTouchVisibility() {
  const inGame = state === 'playing';
  const touchOn = input.isTouch && inGame;
  show($('touchUI'), touchOn);
  show($('btnPauseTouch'), touchOn);
  $('btnPauseTouch').style.display = touchOn ? '' : 'none';
  if (!input.isTouch) $('btnPauseTouch').style.display = 'none';
}
function refreshTitle() {
  const MC = MISSIONS.length;
  $('titleProgress').textContent = save.unlocked >= MC && save.ranks[MC - 1] ? 'CAMPAIGN COMPLETE ★' : 'MISSION ' + clamp(save.unlocked, 1, MC) + ' OF ' + MC;
  $('titleCredits').textContent = '◈ ' + save.credits + ' CREDITS';
  $('continueLabel').textContent = save.started ? 'CONTINUE — MISSION ' + clamp(save.unlocked, 1, MC) : 'NEW GAME';
  $('saveNote').textContent = save.started ? 'PILOT RECORD: ' + Object.keys(save.ranks).length + '/' + MC + ' MISSIONS RANKED' : 'NEW PILOT RECORD';
}
function loadMenuScene(fixedIdx) {
  const idx = fixedIdx !== undefined ? fixedIdx : clamp(save.unlocked - 1, 0, MISSIONS.length - 1);
  missionIdx = idx;
  loadMissionWorld(idx);
  resetHero(V(0, 0, 12));
  hero.pos.y = world.groundHeight(0, 12, 999);
  show($('bossWrap'), false);
  audio.setMood(MISSIONS[idx].district);
}
function renderMissionGrid() {
  const g = $('missionGrid'); g.innerHTML = '';
  MISSIONS.forEach((m, i) => {
    const locked = i >= save.unlocked;
    const b = document.createElement('button');
    b.className = 'mCard d' + m.district; b.disabled = locked;
    b.innerHTML = '<div class="mNum">MISSION ' + String(i + 1).padStart(2, '0') + '</div><div class="mTitle">' + m.title + '</div>' +
      '<div class="mDist">' + DISTRICTS[m.district].name + ' — ' + DISTRICTS[m.district].sub + '</div>' +
      (save.ranks[i] ? '<div class="mRank">' + save.ranks[i] + '</div>' : '') +
      (locked ? '<div class="mLock">🔒</div>' : '');
    b.onclick = () => { audio.init(); audio.sfx('ui'); openBrief(i); };
    g.appendChild(b);
  });
}
function openBrief(idx) {
  missionIdx = idx;
  const m = MISSIONS[idx];
  $('briefKicker').textContent = 'MISSION ' + String(idx + 1).padStart(2, '0');
  $('briefTitle').textContent = m.title;
  $('briefDistrict').textContent = DISTRICTS[m.district].name + ' — ' + DISTRICTS[m.district].sub;
  $('briefText').textContent = m.brief;
  const phases = m.phases.length;
  $('briefMeta').innerHTML = '<span>◈ REWARD ' + m.reward + '</span><span>◆ ' + phases + ' OBJECTIVES</span><span>★ BEST RANK: ' + (save.ranks[idx] || '—') + '</span>' + (m.phases.some((p) => p.type === 'boss') ? '<span>⚔ BOSS FIGHT</span>' : '');
  // backdrop world for briefing
  loadMenuScene(idx);
  state = 'brief';
  showScreen($('briefScreen'));
}
function renderShop() {
  $('shopCredits').textContent = '◈ ' + save.credits;
  const g = $('shopGrid'); g.innerHTML = '';
  for (const [key, u] of Object.entries(UPGRADES)) {
    const lvl = save.upgrades[key] || 0;
    const cost = upgradeCost(key, lvl);
    const card = document.createElement('div');
    card.className = 'uCard';
    card.innerHTML = '<h4>' + u.name + '</h4><p>' + u.desc + '</p><div class="uPips">' +
      Array.from({ length: u.max }, (_, i) => '<i class="' + (i < lvl ? 'on' : '') + '"></i>').join('') + '</div>';
    const btn = document.createElement('button');
    btn.className = 'uBuy';
    btn.textContent = lvl >= u.max ? 'MAXED OUT ★' : 'UPGRADE — ◈ ' + cost;
    btn.disabled = lvl >= u.max || save.credits < cost;
    btn.onclick = () => {
      if (save.credits < cost) return;
      save.credits -= cost; save.upgrades[key] = lvl + 1;
      hero.stats = playerStats(save);
      persist(); audio.sfx('pickup'); renderShop(); refreshTitle();
    };
    card.appendChild(btn);
    g.appendChild(card);
  }
}

// settings wiring
let settingsReturn = null; // 'title' | 'pause'
function applySettings() {
  audio.setVolume(save.settings.volume);
  audio.setMusicVolume(save.settings.music);
  input.sensitivity = save.settings.sens;
  input.invertY = save.settings.invert;
  $('scanlines').style.display = save.settings.scan ? '' : 'none';
  $('setVolume').value = Math.round(save.settings.volume * 100);
  $('setMusic').value = Math.round(save.settings.music * 100);
  $('setSens').value = Math.round(save.settings.sens * 100);
  $('volVal').textContent = Math.round(save.settings.volume * 100);
  $('musicVal').textContent = Math.round(save.settings.music * 100);
  $('sensVal').textContent = save.settings.sens.toFixed(1);
  const tog = (id, on, label) => { const el = $(id); el.classList.toggle('on', on); if (label) el.textContent = label; };
  tog('setInvert', save.settings.invert, save.settings.invert ? 'ON' : 'OFF');
  tog('setShake', save.settings.shake, save.settings.shake ? 'ON' : 'OFF');
  tog('setShadows', save.settings.shadows, save.settings.shadows ? 'ON' : 'OFF');
  tog('setPs2', save.settings.ps2, save.settings.ps2 ? 'ON' : 'OFF');
  tog('setScan', save.settings.scan, save.settings.scan ? 'ON' : 'OFF');
  tog('setBloom', save.settings.bloom, save.settings.bloom ? 'ON' : 'OFF');
  tog('setGrade', save.settings.grade, save.settings.grade ? 'ON' : 'OFF');
  bloomOn = !!save.settings.bloom && !save.settings.ps2;
  if (world) world.setReflections(!save.settings.ps2);
  persist();
}
function bindSettings() {
  $('setVolume').addEventListener('input', (e) => { save.settings.volume = e.target.value / 100; audio.init(); applySettings(); });
  $('setMusic').addEventListener('input', (e) => { save.settings.music = e.target.value / 100; audio.init(); applySettings(); });
  $('setSens').addEventListener('input', (e) => { save.settings.sens = e.target.value / 100; applySettings(); });
  const flipMap = { setInvert: 'invert', setShake: 'shake', setShadows: 'shadows', setPs2: 'ps2', setScan: 'scan', setBloom: 'bloom', setGrade: 'grade' };
  const flip = (key, after) => $(key).addEventListener('click', () => { audio.init(); audio.sfx('ui'); const sk = flipMap[key]; save.settings[sk] = !save.settings[sk]; applySettings(); if (after) after(); });
  flip('setInvert'); flip('setShake'); flip('setScan'); flip('setBloom'); flip('setGrade');
  flip('setShadows', () => {
    renderer.shadowMap.enabled = save.settings.shadows;
    scene.traverse((o) => { if (o.isMesh && o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((mt) => { mt.needsUpdate = true; }); });
  });
  flip('setPs2', () => applyPixelRatio());
  $('btnWipeSave').addEventListener('click', () => {
    if (!confirm('Erase pilot record, credits and upgrades?')) return;
    save = defaultSave(); persist(); applySettings(); applyPixelRatio(); renderShop(); refreshTitle(); loadMenuScene();
    toast('PILOT RECORD ERASED');
  });
  $('btnSettingsBack').addEventListener('click', () => {
    audio.sfx('uiBack');
    if (settingsReturn === 'pause') { state = 'paused'; showScreen($('pauseMenu')); }
    else { state = 'title'; showScreen($('titleScreen')); refreshTitle(); }
  });
}
function openSettings(from) {
  settingsReturn = from;
  showScreen($('settingsPanel'));
  if (from === 'title') state = 'title';
}

// pause / resume
function openPause() {
  if (state !== 'playing') return;
  state = 'paused';
  input.exitLock();
  $('pauseMission').textContent = 'MISSION ' + (missionIdx + 1) + ' — ' + MISSIONS[missionIdx].title.toUpperCase();
  showScreen($('pauseMenu'));
  updateTouchVisibility();
}
function closePause() {
  showScreen(null);
  state = 'playing';
  updateTouchVisibility();
  input.requestLock();
}

function bindUI() {
  // keep Space from re-triggering focused buttons during gameplay
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button'); if (b) b.blur(); });
  const click = (id, fn) => $(id).addEventListener('click', () => { audio.init(); fn(); });
  click('btnContinue', () => { audio.sfx('ui'); const idx = clamp(save.unlocked - 1, 0, MISSIONS.length - 1); openBrief(save.started ? idx : 0); });
  click('btnMissions', () => { audio.sfx('ui'); state = 'missions'; renderMissionGrid(); showScreen($('missionScreen')); });
  click('btnMissionBack', () => { audio.sfx('uiBack'); state = 'title'; showScreen($('titleScreen')); refreshTitle(); });
  click('btnShop', () => { audio.sfx('ui'); state = 'shop'; renderShop(); showScreen($('shopScreen')); });
  click('btnShopBack', () => { audio.sfx('uiBack'); state = 'title'; showScreen($('titleScreen')); refreshTitle(); });
  click('btnSettings', () => { audio.sfx('ui'); openSettings('title'); });
  click('btnHelp', () => { audio.sfx('ui'); state = 'help'; showScreen($('helpScreen')); });
  click('btnHelpBack', () => { audio.sfx('uiBack'); state = 'title'; showScreen($('titleScreen')); });
  click('btnBriefBack', () => { audio.sfx('uiBack'); state = 'title'; loadMenuScene(); showScreen($('titleScreen')); refreshTitle(); });
  click('btnStartMission', () => { audio.sfx('ui'); startMission(missionIdx); });
  click('btnResume', () => { audio.sfx('ui'); closePause(); });
  click('btnRestart', () => { audio.sfx('ui'); startMission(missionIdx, true); });
  click('btnPauseSettings', () => { audio.sfx('ui'); openSettings('pause'); });
  click('btnQuitTitle', () => { audio.sfx('uiBack'); failMissionToTitle(); });
  click('btnRespawn', () => { audio.sfx('ui'); show($('deadScreen'), false); state = 'playing'; showScreen(null); show($('hud'), true); restartPhase(); input.requestLock(); });
  click('btnDeadQuit', () => { audio.sfx('uiBack'); failMissionToTitle(); });
  click('btnNextMission', () => { audio.sfx('ui'); openBrief(clamp(missionIdx + 1, 0, MISSIONS.length - 1)); });
  click('btnReplay', () => { audio.sfx('ui'); startMission(missionIdx, true); });
  click('btnResTitle', () => { audio.sfx('uiBack'); failMissionToTitle(); });
  $('btnSkipCut').addEventListener('click', (e) => { e.stopPropagation(); audio.init(); if (cs) { cs.chars = cs.full.length; cs.i = cs.lines.length - 1; csAdvance(); } });
  $('cutscene').addEventListener('click', () => { audio.init(); csAdvance(); });
  $('btnPauseTouch').addEventListener('pointerdown', (e) => { e.preventDefault(); audio.init(); openPause(); });
  canvas.addEventListener('pointerdown', () => {
    audio.init();
    if (state === 'playing' && !input.locked && !input.isTouch) input.requestLock();
  });
  document.addEventListener('pointerlockchange', () => {
    // losing lock during play (ESC) opens pause — but not when we exit deliberately
    if (!input.locked && state === 'playing' && hero.deadT < 0 && !input.isTouch && input._wasLocked) {
      input._wasLocked = false;
      openPause();
    }
    if (input.locked) input._wasLocked = true;
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') openPause(); });
}

// ---------------- ambient flyby ships ----------------
const flybys = [];
function initFlybys() {
  if (!templates) return;
  const makers = [];
  if (templates.RiftShip) makers.push(['RiftShip', 2.1], ['RiftShip', 1.7]);
  if (templates.VXShip) makers.push(['VXShip', 1.9]);
  if (!makers.length && templates.Patrol) makers.push(['Patrol', 1.8]);
  if (!makers.length) { // no GLB ships: fly the procedural fighter
    for (let i = 0; i < 2; i++) {
      const mesh = buildFighter(i ? 0xff4050 : 0xff9a3c);
      mesh.scale.setScalar(1.6);
      mesh.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      scene.add(mesh);
      flybys.push({ mesh, angle: i * 2.6 + 1, radius: 78 + i * 16, height: 27 + i * 6, speed: 0.05 + i * 0.014, dir: i ? -1 : 1 });
    }
    return;
  }
  makers.forEach(([key, sc], i) => {
    const mesh = templates[key].clone(true);
    mesh.scale.setScalar(sc);
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    scene.add(mesh);
    flybys.push({ mesh, angle: i * 2.2, radius: 72 + i * 13, height: 25 + i * 5, speed: 0.045 + i * 0.012, dir: i % 2 ? -1 : 1 });
  });
}
const _fbNext = new T.Vector3();
function updateFlybys(dt) {
  for (const f of flybys) {
    f.angle += dt * f.speed * f.dir;
    const x = Math.cos(f.angle) * f.radius, z = Math.sin(f.angle) * f.radius;
    const y = f.height + Math.sin(f.angle * 3 + f.radius) * 2.2;
    f.mesh.position.set(x, y, z);
    const a2 = f.angle + 0.05 * f.dir;
    _fbNext.set(Math.cos(a2) * f.radius, y, Math.sin(a2) * f.radius);
    f.mesh.lookAt(_fbNext);
    f.mesh.rotateY(-Math.PI / 2); // ship nose is +X in glTF space
    f.mesh.rotateZ(f.dir * 0.28); // banking
    if (Math.random() < dt * 14) effects.spawnParticle(x, y, z, 0, -0.5, 0, 0.5, 5, 0xffb13c, 0.5, 1);
  }
}

// ---------------- main loop ----------------
// Exception isolation: one bad system (or one bad enemy) must never freeze the
// loop or soft-lock the mission — log (throttled) and keep simulating.
const _stepWarned = {};
function safeStep(name, fn) {
  try { fn(); } catch (err) {
    const now = performance.now();
    if (!_stepWarned[name] || now - _stepWarned[name] > 5000) { _stepWarned[name] = now; console.warn('[safeStep]', name, err); }
  }
}
function finiteOrReset(v, fb) {
  if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) { v.copy(fb); return true; }
  return false;
}
let lastT = performance.now();
let menuAngle = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = clamp(finite((now - lastT) / 1000, 1 / 60), 0, 0.05); // clock hiccups / tab-switch: never negative or huge
  lastT = now;
  let timeScale = 1;
  if (hitStopT > 0) { hitStopT -= dt; timeScale = hitStopScale; if (hitStopT <= 0) hitStopScale = 1; }
  frameRealDt = dt;
  const gdt = dt * timeScale;
  elapsed += gdt;
  { // adaptive resolution: after warmup, step pixels down under sustained
    // GPU pressure, recover slowly (hysteresis prevents oscillation)
    perfWarmT += dt;
    if (!save.settings.ps2) {
      if (perfWarmT > 3) { perfAccT += dt; perfAccN++; }
      perfEvalT -= dt;
      if (perfEvalT <= 0) {
        perfEvalT = 2.5;
        if (perfAccN >= 30) {
          const avgFps = perfAccN / Math.max(perfAccT, 1e-4);
          if (avgFps < 47 && perfScale > 0.56) { perfScale = Math.max(0.55, perfScale - 0.13); applyPixelRatio(); }
          else if (avgFps > 58 && perfScale < 1) { perfScale = Math.min(1, perfScale + 0.07); applyPixelRatio(); }
        }
        perfAccT = 0; perfAccN = 0;
      }
    }
  }

  if (state === 'playing') {
    input.poll(gdt);
    // mouse look (before lock bias)
    if (lockedTarget && !lockedTarget.dead) {
      camYaw -= input.lookDX * 0.25; camPitch -= input.lookDY * 0.25;
    } else {
      camYaw -= input.lookDX; camPitch -= input.lookDY;
    }
    if (input.pressed.has('pause')) { openPause(); }
    else {
      if (input.pressed.has('lock')) toggleLock();
      if (input.pressed.has('mute')) { const m = !audio.muted; audio.setMuted(m); toast(m ? '🔇 MUTED (M)' : '🔊 SOUND ON'); }
      safeStep('hero', () => updateHero(gdt));
      for (const e of [...enemies]) safeStep('enemy:' + e.kind, () => updateEnemy(e, gdt));
      for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].removeMe) removeEnemy(enemies[i]);
      // NaN watchdog: a poisoned transform can never strand the player/enemies
      if (finiteOrReset(hero.pos, run.phaseStartPos)) {
        hero.vel.set(0, 0, 0);
        hero.pos.y = world.groundHeight(hero.pos.x, hero.pos.z, 999);
      }
      if (!Number.isFinite(hero.vel.x) || !Number.isFinite(hero.vel.y) || !Number.isFinite(hero.vel.z)) hero.vel.set(0, 0, 0);
      for (const e of enemies) {
        if (!Number.isFinite(e.pos.x) || !Number.isFinite(e.pos.z)) e.pos.set(hero.pos.x + 5, e.pos.y, hero.pos.z + 5);
        if (!Number.isFinite(e.vel.x) || !Number.isFinite(e.vel.z)) e.vel.set(0, 0, 0);
      }
      safeStep('effects', () => effects.update(gdt, onBoltMove));
      safeStep('pickups', () => updatePickups(gdt));
      safeStep('booms', () => updatePendingBooms(gdt));
      safeStep('phase', () => updatePhase(gdt));
      if (run.comboT > 0) { run.comboT -= gdt; if (run.comboT <= 0) run.combo = 0; }
      updateCamera(gdt);
      updateLock(gdt);
      updateHUD(gdt);
      updateDmgNumbers(gdt);
      updateRadio(gdt);
      if (world) world.update(gdt, elapsed);
    }
  } else if (state === 'cutscene') {
    input.poll(dt);
    updateCutscene(dt);
    effects.update(dt, null);
    if (world) world.update(dt, elapsed);
    updateDmgNumbers(dt);
  } else if (state === 'title' || state === 'brief' || state === 'shop' || state === 'missions' || state === 'help' || state === 'settings') {
    // menu orbit camera around idle hero
    menuAngle += dt * 0.14;
    const cx = hero.pos.x + Math.sin(menuAngle) * 8.5, cz = hero.pos.z + Math.cos(menuAngle) * 8.5;
    camera.position.set(cx, hero.pos.y + 2.6 + Math.sin(menuAngle * 0.7) * 0.8, cz);
    camera.lookAt(hero.pos.x, hero.pos.y + 1.3, hero.pos.z);
    heroModel.group.position.copy(hero.pos);
    heroModel.group.rotation.y = menuAngle + Math.PI * 0.9;
    heroModel.animate(dt, { speed: 0, grounded: true, deadT: -1, aiming: false });
    effects.update(dt, null);
    if (world) world.update(dt, elapsed);
    updateDmgNumbers(dt);
    if (Math.random() < dt * 1.5) effects.spawnParticle(hero.pos.x + (Math.random() - 0.5) * 18, hero.pos.y + Math.random() * 5, hero.pos.z + (Math.random() - 0.5) * 18, 0, 0.7, 0, 2.2, 3.5, 0xffd9a0, 0.4, 0);
  } else {
    // paused / dead / results: gentle idles, no sim
    audio.setEngine({ level: 0 }); audio.setSurface({ speed: 0, slip: 0, grounded: false });
    effects.update(dt * 0.2, null);
    if (state === 'results' || state === 'dead') updatePendingBooms(dt);
    updateDmgNumbers(dt);
  }
  // outro cutscene world anims even on results screen behind panel
  if (state === 'results' && world) world.update(dt, elapsed);
  updateFlybys(dt);
  sun.position.set(hero.pos.x + sunDirV.x * 85, hero.pos.y + sunDirV.y * 85, hero.pos.z + sunDirV.z * 85);
  sun.target.position.set(hero.pos.x, hero.pos.y, hero.pos.z);
  const speedBlur = speedBlurDamp(Math.hypot(hero.vel.x, hero.vel.z), { dashing: hero.dashT > 0, boost: fovKick });
  afterimagePass.uniforms['damp'].value = damp(afterimagePass.uniforms['damp'].value, speedBlur, 11, dt);
  gradePass.enabled = !!save.settings.grade && !save.settings.ps2;
  gradePass.uniforms.uTime.value = elapsed;
  gradePass.uniforms.uCA.value = speedBlur * 0.0035;
  if (bloomOn) composer.render(); else renderer.render(scene, camera);
  input.postUpdate();
}

// ---------------- boot ----------------
async function boot() {
  bindUI(); bindSettings(); applySettings(); applyPixelRatio(); resize();
  $('loadText').textContent = 'LOADING DISTRICTS…';
  $('loadFill').style.width = '35%';
  templates = {};
  const loadMan = new T.LoadingManager();
  loadMan.onProgress = (u, loaded, total) => {
    const pc = total ? Math.round((loaded / total) * 100) : 0;
    $('loadFill').style.width = `${35 + pc * 0.45}%`;
    $('loadText').textContent = `LOADING DISTRICTS… ${pc}%`;
  };
  const makeLoader = () => { const l = new GLTFLoader(loadMan); l.setMeshoptDecoder(MeshoptDecoder); return l; };
  let gltf = null;
  try { gltf = await makeLoader().loadAsync('frontier-opt.glb'); } catch (_) { /* no optimized pack — use raw */ }
  try {
    if (!gltf) gltf = await makeLoader().loadAsync('frontier.glb');
    for (const name of ['Finch', 'Meridian', 'Pathfinder', 'Skiff', 'Atlas', 'Patrol', 'Moon', 'Guardian', 'Sunstone', 'Nocturne', 'Lumen']) {
      const o = gltf.scene.getObjectByName(name);
      if (o) templates[name] = o;
    }
  } catch (err) { console.warn('frontier.glb unavailable, procedural scenery only', err); }
  try { // Blender v2 pack (tools/models_v2.py) — optional, merged when generated
    const gltf2 = await makeLoader().loadAsync('frontier-v2.glb');
    for (const name of ['VXShip', 'RiftShip', 'OrbitalGate', 'BlossomTree', 'LanternPylon', 'SkyTower']) {
      const o = gltf2.scene.getObjectByName(name);
      if (o) templates[name] = o;
    }
    if (templates.VXShip || templates.RiftShip) console.log('Blender v2 assets loaded');
  } catch (_) { /* v2 pack not generated yet — procedural equivalents are built in */ }
  initFlybys();
  $('loadFill').style.width = '80%';
  $('loadText').textContent = 'ARMING BLASTER…';
  loadMenuScene();
  refreshTitle();
  state = 'title';
  showScreen($('titleScreen'));
  show($('loading'), false);
  // start renders behind menus
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
  // music after first interaction (autoplay policy handled in pointerdown init)
  const kickMusic = () => { audio.init(); if (!audio.playing) audio.startMusic(MISSIONS[missionIdx].district); window.removeEventListener('pointerdown', kickMusic); };
  window.addEventListener('pointerdown', kickMusic);
  setTimeout(() => { $('loadFill').style.width = '100%'; }, 150);
}
boot().catch((e) => {
  console.error(e);
  $('loadText').textContent = '3D scene unavailable • ' + e.message;
});
