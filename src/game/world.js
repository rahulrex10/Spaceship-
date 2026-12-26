// Arena construction v2: PBR canvas textures (color + normal + roughness) generated
// from height maps, trim-sheet atlas, wet reflective plaza, volumetric lamp cones,
// GPU ambient particles, lantern strings, orbital gates, blossom trees, boost pads,
// blob contact shadows. Optional Blender GLB v2 templates (frontier-v2.glb) preferred
// when present; everything has a procedural fallback. Playable radius 58.
import * as T from 'three';
import { mulberry, randRange, clamp } from './tuning.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { FastNoiseLite } from './noise.js';
import { GridNav } from './nav.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toonMat, addOutline, makeVortexMaterial, sunBannerTexture, toonCrateTexture, runeStoneTexture } from './toon.js';

export const ARENA_R = 58;

const PALETTES = [
  { // Sunstone — warm golden sunset, pastel lilac clouds, sandstone viaducts, giant teal ringed planet
    skyTop: 0x3b3d7a, skyMid: 0xa26ea0, horizon: 0xffba78, fog: 0xd99b7a, fogNear: 68, fogFar: 265, fogDensity: 0.0029,
    sun: 0xffe4b8, sunI: 2.35, sunDir: [-52, 32, -32], hemiSky: 0xd6b8e8, hemiGnd: 0x9c6e4b, hemiI: 0.98, gradeHi: [1.05, 1.01, 0.94], gradeSh: [0.95, 0.96, 1.08],
    ground: '#cc9d6c', groundLine: '#8f6542', planet: 0x3b9b9c, moon: false,
    motes: 0xffd584, canopy: [0x6e8c48, 0x567236, 0x89a054, 0x4b6330],
    portalCore: 0xfff0c2, portalMid: 0x50d8ea, portalRim: 0x2674a8,
  },
  { // Nocturne — rich dusk violet-indigo, warm golden cloud banks, banded ringed gas giant, amber vortex portal
    skyTop: 0x161634, skyMid: 0x463a6e, horizon: 0xd9946e, fog: 0x3a2e58, fogNear: 66, fogFar: 260, fogDensity: 0.0031,
    sun: 0xffe0b5, sunI: 2.05, sunDir: [-38, 48, -36], hemiSky: 0xa094d8, hemiGnd: 0x443a58, hemiI: 0.96, gradeHi: [1.06, 1.01, 0.97], gradeSh: [0.94, 0.94, 1.10],
    ground: '#4a4668', groundLine: '#2d2846', planet: 0x9d7a98, moon: true,
    motes: 0xffcb78, canopy: [0x3b5064, 0x4b6276, 0x2f4152, 0x566f84],
    portalCore: 0xfff4cc, portalMid: 0xffa638, portalRim: 0xc25418,
  },
  { // Lumen Sky — starry midnight teal, emerald aurora constellations, glowing emerald crystals, cyan-gold portal
    skyTop: 0x0b1c2d, skyMid: 0x1c4a5c, horizon: 0x54aa9e, fog: 0x1e4c58, fogNear: 64, fogFar: 255, fogDensity: 0.0031,
    sun: 0xd2f8ee, sunI: 2.05, sunDir: [36, 48, -30], hemiSky: 0x8ce8d8, hemiGnd: 0x274c52, hemiI: 0.98, gradeHi: [0.97, 1.05, 1.02], gradeSh: [0.91, 1.04, 1.07],
    ground: '#426b6b', groundLine: '#284548', planet: 0x34a89e, moon: true,
    motes: 0x88f7dc, canopy: [0x2a7a6e, 0x1f625c, 0x3e9e8a, 0x266c66],
    portalCore: 0xe6fff8, portalMid: 0x38d8d0, portalRim: 0x1b6680,
  },
];

// ---------- shared blob shadow ----------
let _blobTex = null, _blobGeo = null, _blobMat = null;
export function blobTexture() {
  if (_blobTex) return _blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.62)'); g.addColorStop(0.55, 'rgba(0,0,0,0.38)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  _blobTex = new T.CanvasTexture(c);
  _blobGeo = new T.PlaneGeometry(1, 1);
  _blobMat = new T.MeshBasicMaterial({ map: _blobTex, transparent: true, depthWrite: false });
  return _blobTex;
}
export function makeBlobShadow(size = 2, opacity = 0.5) {
  blobTexture();
  const m = new T.Mesh(_blobGeo, _blobMat.clone());
  m.material.opacity = opacity;
  m.rotation.x = -Math.PI / 2;
  m.scale.set(size, size, 1);
  m.renderOrder = 2;
  return m;
}

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 8;
  return t;
}
// Sobel height->normal texture (data texture, linear)
function normalFromHeight(heightCanvas, strength = 2, repeat) {
  const w = heightCanvas.width, h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const hv = (x, y) => src[((((y + h) % h) * w) + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (hv(x - 1, y) - hv(x + 1, y)) * strength;
    const dy = (hv(x, y - 1) - hv(x, y + 1)) * strength;
    const len = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
    img.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
    img.data[i + 2] = (1 / len) * 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(out);
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 8;
  return t;
}
function makeCanvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }

export function groundTextures(p) {
  // Material-Maker-style layering: tileable seeded noise fields drive color,
  // height (-> normal) and roughness (wet puddles) coherently, then panel
  // grout lines are stamped on top. Tileable => no seams at repeat 22.
  const nCol = new FastNoiseLite(23), nHgt = new FastNoiseLite(7), nWet = new FastNoiseLite(41);
  // parse palette hex into sRGB 0..1 (canvas bytes are sRGB — do NOT use
  // THREE.Color here, its components are linear and would double-darken)
  const rgb01 = (hex) => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
  const base = rgb01(p.ground), lineC = rgb01(p.groundLine);
  const cl01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const axisD = (u) => { const f = u * 4 - Math.floor(u * 4); return Math.min(f, 1 - f) / 4; };
  const grout = (u, v) => { const d = Math.min(axisD(u), axisD(v)); return d < 0.008 ? 1 : d < 0.017 ? (0.017 - d) / 0.009 : 0; };
  const pixelCanvas = (fn) => makeCanvas(512, 512, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, c = fn(x / w, y / h);
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
  const heightC = pixelCanvas((u, v) => {
    let hgt = nHgt.tileFbm(u, v, { basePeriod: 6, octaves: 4 }) * 0.72 + nHgt.tileNoise(u, v, 64) * 0.42;
    hgt *= 1 - grout(u, v) * 0.75;
    const g = Math.round(cl01(hgt) * 255);
    return [g, g, g];
  });
  const mapC = pixelCanvas((u, v) => {
    const shade = 0.8 + 0.42 * nCol.tileFbm(u, v, { basePeriod: 5, octaves: 4 }) + 0.12 * (nCol.tileNoise(u, v, 72) - 0.5);
    const gm = grout(u, v) * 0.85;
    return [0, 1, 2].map((k) => Math.min(255, (base[k] * shade * (1 - gm) + lineC[k] * gm) * 255));
  });
  const roughC = pixelCanvas((u, v) => {
    const wetN = nWet.tileFbm(u, v, { basePeriod: 3, octaves: 3 });
    const wet = cl01((0.44 - wetN) / 0.16);
    let g = 208 - wet * 155 + (nWet.tileNoise(u, v, 48) - 0.5) * 26 - grout(u, v) * 30;
    g = Math.max(45, Math.min(235, g));
    return [g, g, g];
  });
  const toTex = (c, srgb) => {
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(22, 22); t.anisotropy = 8;
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  return { map: toTex(mapC, true), normalMap: normalFromHeight(heightC, 2.4, [22, 22]), roughnessMap: toTex(roughC, false) };
}

// Asphalt PBR set for the ring road: aggregate speckle + fBm cracks +
// wet-puddle roughness, all from tileable seeded noise (texture mapping).
export function asphaltTextures() {
  const nA = new FastNoiseLite(97), nB = new FastNoiseLite(131);
  const cl01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const crackOf = (u, v) => cl01(1 - Math.abs(nB.tileFbm(u, v, { basePeriod: 4, octaves: 3 }) - 0.5) / 0.035);
  const pixelCanvas = (fn) => makeCanvas(512, 512, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, c = fn(x / w, y / h);
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
  const gray = (v) => { const g = Math.max(0, Math.min(255, Math.round(v))); return [g, g, g]; };
  const heightC = pixelCanvas((u, v) => {
    let hgt = 0.5 + (nA.tileNoise(u, v, 96) - 0.5) * 0.7 + (nA.tileFbm(u, v, { basePeriod: 8, octaves: 3 }) - 0.5) * 0.35;
    return gray(cl01(hgt * (1 - crackOf(u, v) * 0.8)) * 255);
  });
  const mapC = pixelCanvas((u, v) => {
    let g = 47 + (nA.tileFbm(u, v, { basePeriod: 6, octaves: 4 }) - 0.5) * 26 + (nA.tileNoise(u, v, 128) - 0.5) * 34;
    g *= 1 - crackOf(u, v) * 0.75;
    if (nB.tileNoise(u, v, 5) > 0.94) g += 26; // worn paint flecks
    g = Math.max(14, Math.min(120, g));
    return [g * 0.96, g, g * 1.12]; // cool night asphalt
  });
  const roughC = pixelCanvas((u, v) => {
    const wet = cl01((0.46 - nB.tileFbm(u, v, { basePeriod: 3, octaves: 3 })) / 0.16);
    return gray(205 - wet * 140 + (nA.tileNoise(u, v, 64) - 0.5) * 30);
  });
  const toTex = (c, srgb) => {
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(10, 10); t.anisotropy = 8;
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  return { map: toTex(mapC, true), normalMap: normalFromHeight(heightC, 1.7, [10, 10]), roughnessMap: toTex(roughC, false) };
}

// Rock grain detail for terrain: near-white fBm + strata bands, multiplied
// by vertex colours so tint/snowline survive (PBR texture detail layer).
export function rockDetailTexture() {
  const n = new FastNoiseLite(313);
  const c = makeCanvas(512, 512, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      const strata = 0.5 + 0.5 * Math.sin(v * 46 + n.tileFbm(u, v, { basePeriod: 3, octaves: 2 }) * 7);
      const grain = n.tileFbm(u, v, { basePeriod: 8, octaves: 4 });
      const g = Math.max(70, Math.min(255, Math.round((0.72 + 0.38 * grain + (strata - 0.5) * 0.16) * 255)));
      const i = (y * w + x) * 4;
      img.data[i] = g; img.data[i + 1] = g; img.data[i + 2] = g; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(56, 56); t.anisotropy = 8;
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

// Trim-sheet atlas: one 1024 texture, four material quadrants (draw calls share one image)
export function trimSheetTexture() {
  const rng = mulberry(31);
  return canvasTex(1024, 1024, (ctx, w, h) => {
    const q = 512;
    // stone tiles (top-left)
    ctx.fillStyle = '#7a7468'; ctx.fillRect(0, 0, q, q);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      ctx.fillStyle = `rgb(${115 + rng() * 30 | 0},${108 + rng() * 26 | 0},${94 + rng() * 20 | 0})`;
      ctx.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
    }
    ctx.strokeStyle = '#3d382e'; ctx.lineWidth = 6;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * 128, 0); ctx.lineTo(i * 128, q); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * 128); ctx.lineTo(q, i * 128); ctx.stroke(); }
    // metal panels (top-right)
    ctx.fillStyle = '#5a6474'; ctx.fillRect(q, 0, q, q);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      ctx.fillStyle = `rgb(${88 + rng() * 24 | 0},${98 + rng() * 22 | 0},${114 + rng() * 24 | 0})`;
      ctx.fillRect(q + x * 256 + 4, y * 256 + 4, 248, 248);
      ctx.strokeStyle = '#2c313c'; ctx.lineWidth = 5; ctx.strokeRect(q + x * 256 + 8, y * 256 + 8, 240, 240);
      ctx.fillStyle = '#c8d2e0';
      for (const [bx, by] of [[18, 18], [228, 18], [18, 228], [228, 228]]) { ctx.beginPath(); ctx.arc(q + x * 256 + bx, y * 256 + by, 7, 0, 7); ctx.fill(); }
      ctx.fillStyle = 'rgba(20,26,36,0.7)';
      for (let i = 0; i < 5; i++) ctx.fillRect(q + x * 256 + 30, y * 256 + 40 + i * 38, 120, 14);
    }
    // hazard stripes (bottom-left)
    ctx.fillStyle = '#c8861a'; ctx.fillRect(0, q, q, q);
    ctx.save(); ctx.beginPath(); ctx.rect(0, q, q, q); ctx.clip();
    ctx.fillStyle = '#1d1d22';
    for (let i = -6; i < 14; i++) { ctx.save(); ctx.translate(i * 64, q); ctx.rotate(0.6); ctx.fillRect(0, -140, 32, 800); ctx.restore(); }
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let i = 0; i < 500; i++) ctx.fillRect(rng() * q, q + rng() * q, 3, 3);
    // wood planks (bottom-right)
    ctx.fillStyle = '#7a5a34'; ctx.fillRect(q, q, q, q);
    for (let y = 0; y < q; y += 64) {
      ctx.fillStyle = `rgb(${118 + rng() * 26 | 0},${84 + rng() * 20 | 0},${48 + rng() * 14 | 0})`;
      ctx.fillRect(q + 3, q + y + 3, q - 6, 58);
      ctx.strokeStyle = 'rgba(60,38,16,0.5)'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) { const yy = q + y + 8 + rng() * 48; ctx.beginPath(); ctx.moveTo(q + 6, yy); ctx.bezierCurveTo(q + 170, yy + 3, q + 340, yy - 3, q + q - 6, yy + 2); ctx.stroke(); }
    }
    ctx.strokeStyle = '#3a2a14'; ctx.lineWidth = 8;
    for (let y = 0; y <= q; y += 64) { ctx.beginPath(); ctx.moveTo(q, q + y); ctx.lineTo(w, q + y); ctx.stroke(); }
  });
}
function regionTex(base, ox, oy, rx, ry) {
  const t = base.clone();
  t.repeat.set(rx, ry); t.offset.set(ox, oy);
  t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

function buildingTextures(base, lit, rng) {
  // Architectural masonry facades with tall pointed lancet / arched windows
  // (sparse warm interior glow rather than harsh neon disco squares).
  const winLayout = [];
  for (let y = 26; y < 484; y += 56) {
    for (let x = 18; x < 238; x += 42) {
      winLayout.push([x, y, rng() > 0.62]);
    }
  }
  const drawArch = (ctx, x, y, w, h) => {
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + h * 0.34);
    ctx.quadraticCurveTo(x, y, x + w * 0.5, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + h * 0.34);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
  };
  const heightC = makeCanvas(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, w, h);
    // stone pilasters & cornice ledges
    ctx.fillStyle = '#bdbdbd';
    for (let x = 0; x < w; x += 42) ctx.fillRect(x, 0, 8, h);
    for (let y = 0; y < h; y += 56) ctx.fillRect(0, y, w, 6);
    ctx.strokeStyle = '#3c3c3c'; ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 14) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = '#3e3e3e';
    for (const [x, y] of winLayout) drawArch(ctx, x, y, 16, 30);
  });
  const map = canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    // subtle weathered stone mottling
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(rng() * w, rng() * h, 4 + rng() * 6, 3 + rng() * 4);
    }
    // subtle masonry pilasters and floor stringcourses
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = 0; x < w; x += 42) ctx.fillRect(x + 2, 0, 6, h);
    for (let y = 0; y < h; y += 56) ctx.fillRect(0, y, w, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let y = 0; y < h; y += 56) ctx.fillRect(0, y + 5, w, 2);
    // recessed arched window bays with mullion cross
    ctx.fillStyle = 'rgba(10,13,22,0.92)';
    for (const [x, y] of winLayout) drawArch(ctx, x, y, 16, 30);
    ctx.strokeStyle = 'rgba(40,44,58,0.65)'; ctx.lineWidth = 1.5;
    for (const [x, y] of winLayout) {
      ctx.beginPath(); ctx.moveTo(x + 8, y + 3); ctx.lineTo(x + 8, y + 30); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 1, y + 17); ctx.lineTo(x + 15, y + 17); ctx.stroke();
    }
  });
  const emis = canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    for (const [x, y, on] of winLayout) {
      if (!on) continue;
      const g = ctx.createLinearGradient(x, y, x, y + 30);
      g.addColorStop(0, '#000000');
      g.addColorStop(0.28, lit);
      g.addColorStop(1, lit);
      ctx.fillStyle = g;
      drawArch(ctx, x + 2, y + 3, 12, 25);
      // mullion cutout keeps window crisp instead of glowing blob
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 7.2, y + 3, 1.8, 25);
      ctx.fillRect(x + 2, y + 16.5, 12, 1.6);
    }
  });
  const rough = canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#cfcfcf'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#383838';
    for (const [x, y] of winLayout) drawArch(ctx, x, y, 16, 30);
  });
  rough.colorSpace = T.NoColorSpace;
  const normal = normalFromHeight(heightC, 1.8, null);
  return { map, emis, normal, rough };
}

function alphaGradientTexture() {
  return canvasTex(16, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#000000');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// Procedural cargo hauler: smooth cel-shaded hull, container stack, twin blue
// engine bells (concept-art freighters) — nose faces +X like all ships.
export function buildHauler(accent = 0xd66a32) {
  const g = new T.Group();
  const hullM = toonMat(0xe6e0d2, { rim: 0.25, rimColor: 0xffe8c6 });
  const darkM = toonMat(0x3a4256, { rim: 0.22, rimColor: 0xaad4ff });
  const accM = toonMat(accent, { rim: 0.28, rimColor: 0xffd09a });
  const glowM = new T.MeshBasicMaterial({ color: 0x58dcff });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  add(new RoundedBoxGeometry(6.6, 1.8, 2.3, 3, 0.16), hullM, 0, 1.5, 0);
  const nose = add(new T.ConeGeometry(1.08, 2.4, 8), hullM, 4.4, 1.5, 0, 0, Math.PI / 4, -Math.PI / 2); nose.scale.set(1, 1, 0.62);
  add(new RoundedBoxGeometry(1.7, 0.75, 1.7, 3, 0.1), darkM, 2.5, 2.7, 0);
  add(new RoundedBoxGeometry(2.6, 1.05, 1.9, 3, 0.1), accM, -1.2, 2.85, 0);
  add(new RoundedBoxGeometry(1.8, 0.85, 1.7, 3, 0.1), darkM, 1.2, 2.75, 0);
  add(new RoundedBoxGeometry(1.6, 2.1, 2.5, 3, 0.12), darkM, -3.9, 1.5, 0);
  for (const s of [-1, 1]) {
    add(new T.CylinderGeometry(0.34, 0.5, 0.7, 16), darkM, -4.9, 1.5, s * 0.62, 0, 0, Math.PI / 2);
    add(new T.CylinderGeometry(0.4, 0.4, 0.12, 16), glowM, -5.3, 1.5, s * 0.62, 0, 0, Math.PI / 2);
    add(new RoundedBoxGeometry(3.6, 0.16, 0.5, 2, 0.05), accM, -0.4, 1.05, s * 1.3);
  }
  addOutline(g, 0.035, 0x1b1628);
  return g;
}

// Smooth cel-shaded fighter jet (matches the cream & crimson delta fighter concept sheet!).
export function buildFighter(accent = 0xc94432, legs = false) {
  const g = new T.Group();
  const hullM = toonMat(0xf0ece0, { rim: 0.34, rimColor: 0xffeacc });
  const accentM = toonMat(accent, { rim: 0.32, rimColor: 0xffc69e });
  const darkM = toonMat(0x2f3648, { rim: 0.24, rimColor: 0x9ed2ff });
  const glassM = toonMat(0x4f7c9e, { rim: 0.55, rimColor: 0xc2f2ff });
  const glowM = new T.MeshBasicMaterial({ color: 0xffb24c });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; g.add(m); return m;
  };
  const body = add(new T.SphereGeometry(1, 24, 16), hullM, 0, 1.0, 0); body.scale.set(3.4, 0.58, 0.82);
  const nose = add(new T.ConeGeometry(0.56, 2.5, 20), hullM, 4.15, 1.0, 0, 0, 0, -Math.PI / 2); nose.scale.set(1, 0.95, 0.82);
  add(new T.CylinderGeometry(0.025, 0.05, 1.1, 10), darkM, 5.6, 1.0, 0, 0, 0, -Math.PI / 2);
  const canopy = add(new T.SphereGeometry(0.62, 20, 14), glassM, 1.05, 1.4, 0); canopy.scale.set(1.75, 0.58, 0.78); canopy.castShadow = false;
  add(new RoundedBoxGeometry(2.8, 0.22, 0.52, 3, 0.08), accentM, -0.7, 1.5, 0);
  // crimson delta wing stripes
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(1.9, 0.1, 2.9, 3, 0.05), hullM, -1.05, 0.82, s * 1.85, 0, s * -0.52, 0);
    add(new RoundedBoxGeometry(1.2, 0.12, 0.52, 2, 0.04), accentM, -1.45, 0.84, s * 1.95, 0, s * -0.52, 0);
    add(new RoundedBoxGeometry(0.95, 0.11, 0.55, 2, 0.04), accentM, -2.2, 0.82, s * 3.05, 0, s * -0.52, 0);
    add(new T.CylinderGeometry(0.32, 0.38, 1.5, 14), darkM, -0.25, 0.72, s * 0.88, 0, 0, Math.PI / 2);
    add(new T.CylinderGeometry(0.36, 0.42, 1.7, 16), darkM, -3.15, 0.98, s * 0.46, 0, 0, Math.PI / 2);
    add(new T.CylinderGeometry(0.28, 0.28, 0.14, 14), glowM, -4.02, 0.98, s * 0.46, 0, 0, Math.PI / 2);
    add(new RoundedBoxGeometry(0.92, 0.08, 2.3, 2, 0.04), hullM, -2.95, 1.0, s * 0.95, 0, s * 0.22, 0);
  }
  add(new RoundedBoxGeometry(1.18, 1.05, 0.1, 2, 0.04), accentM, -2.85, 1.58, 0, 0, 0, 0.32);
  add(new RoundedBoxGeometry(0.7, 0.12, 0.5, 2, 0.05), darkM, 0.4, 0.62, 0);
  if (legs) {
    for (const [lx, lz] of [[1.5, 0], [-1.7, 0.75], [-1.7, -0.75]]) {
      add(new T.CylinderGeometry(0.07, 0.09, 0.95, 12), darkM, lx, 0.48, lz);
      add(new RoundedBoxGeometry(0.5, 0.08, 0.34, 2, 0.04), darkM, lx, 0.04, lz);
    }
  }
  addOutline(g, 0.032, 0x1b1628);
  return g;
}

export function buildWorld(scene, districtIdx, templates, seed = 11, opts = {}) {
  const pal = PALETTES[districtIdx % 3];
  const incursion = !!opts.incursion; // mission-17 chapter set dressing (Vale Prime collapse)
  const rng = mulberry(seed * 131 + districtIdx * 17 + 3);
  const group = new T.Group(); scene.add(group);
  const circles = [], boxes = [], platforms = [];
  const breakables = [], barrels = [], rotators = [], pulsers = [], boostPads = [];
  let plazaMirror = null;
  const valleyClouds = [], valleyMists = [], incursionDyn = [];
  const incursionDummy = new T.Object3D();
  let skyMatRef = null;
  const disposables = [];
  const track = (res) => { disposables.push(res); return res; };
  const T2 = templates || {};
  const has = (k) => !!T2[k];
  const addBlob = (x, z, size, opacity = .42, y = 0.04) => {
    const b = makeBlobShadow(size, opacity);
    b.position.set(x, y, z);
    group.add(b);
    return b;
  };

  // ---------- sky ----------
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new T.Color(pal.skyTop) }, mid: { value: new T.Color(pal.skyMid) },
      hor: { value: new T.Color(pal.fog).lerp(new T.Color(pal.horizon), 0.45) }, sunDir: { value: new T.Vector3(pal.sunDir[0], pal.sunDir[1] * (opts.sunLift || 1), pal.sunDir[2]).normalize() },
      sunCol: { value: new T.Color(pal.sun) },
      uTime: { value: 0 },
      moonDir: { value: new T.Vector3(180, 120, -240).normalize() },
      cloudCov: { value: pal.moon ? 0.44 : 0.52 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 top,mid,hor,sunCol; uniform vec3 sunDir; uniform vec3 moonDir; uniform float uTime; uniform float cloudCov;
      float hash21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i); float b = hash21(i + vec2(1.0, 0.0)); float c = hash21(i + vec2(0.0, 1.0)); float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
      float fbm2(vec2 p){ float s = 0.0; float a = 0.5; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s / 0.9375; }
      void main(){
        float h = clamp(vDir.y, -0.1, 1.0);
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.28, h));
        c = mix(c, top, smoothstep(0.22, 0.75, h));
        float s = max(dot(vDir, sunDir), 0.0);
        c += sunCol * (pow(s, 180.0) * 1.4 + pow(s, 8.0) * 0.22);
        // volumetric cloud slab: 6-step raymarch through y in [70,135],
        // sunlit edges + moonlight glint reflected off the cloud plane
        vec3 d = normalize(vDir);
        if (d.y > 0.02) {
          float tEnter = 70.0 / d.y;
          float tExit = min(135.0 / d.y, 430.0);
          vec2 wind = vec2(uTime * 0.006, uTime * 0.0022);
          float sunLit = pow(max(dot(d, sunDir), 0.0), 3.0);
          vec3 R = reflect(-d, vec3(0.0, 1.0, 0.0));
          float moonGlint = pow(max(dot(R, moonDir), 0.0), 80.0);
          float trans = 1.0;
          vec3 scol = vec3(0.0);
          float maxMask = 0.0;
          for (int i = 0; i < 6; i++) {
            float fr = (float(i) + 0.5) / 6.0;
            float tt = mix(tEnter, tExit, fr);
            vec3 p = d * tt;
            float dens = fbm2(p.xz * 0.0042 + wind + vec2(float(i) * 0.31, float(i) * -0.17));
            float mask = smoothstep(1.0 - cloudCov - 0.16, 1.06 - cloudCov + 0.14, dens);
            float profile = sin(3.14159 * fr);
            float sa = mask * profile * 0.42;
            maxMask = max(maxMask, mask);
            vec3 litCol = mix(hor * 0.42, hor * 1.25 + sunCol * 0.35, dens) + sunCol * sunLit * 0.55 * mask;
            scol += trans * sa * litCol;
            trans *= (1.0 - sa);
          }
          float horizonFade = smoothstep(0.02, 0.22, d.y);
          c = c * mix(1.0, trans, horizonFade) + scol * horizonFade;
          c += vec3(0.72, 0.8, 1.0) * moonGlint * maxMask * 0.4 * horizonFade;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  skyMatRef = skyMat;
  group.add(new T.Mesh(track(new T.SphereGeometry(420, 24, 14)), track(skyMat)));
  { // painterly stars + Lumen Sky glowing emerald constellations
    const n = 950, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = rng() * Math.PI * 2, ph = Math.acos(randRange(rng, -0.02, 1)), r = 385;
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = r * Math.cos(ph); pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const g = track(new T.BufferGeometry());
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    group.add(new T.Points(g, track(new T.PointsMaterial({ color: districtIdx % 3 === 2 ? 0xcaffea : 0xfff4de, size: 1.9, sizeAttenuation: false, transparent: true, opacity: districtIdx % 3 === 0 ? 0.55 : 0.92, fog: false }))));
    if (districtIdx % 3 === 2) {
      // Iconic emerald constellation star lines over the northern sky
      const cPts = [[-120, 175, -280], [-72, 205, -270], [-25, 168, -288], [28, 212, -268], [84, 182, -278], [46, 138, -296], [-25, 168, -288]];
      const lineArr = [];
      for (let i = 0; i < cPts.length - 1; i++) lineArr.push(...cPts[i], ...cPts[i + 1]);
      const lg = track(new T.BufferGeometry());
      lg.setAttribute('position', new T.Float32BufferAttribute(lineArr, 3));
      group.add(new T.LineSegments(lg, track(new T.LineBasicMaterial({ color: 0x6cffbe, transparent: true, opacity: 0.72, fog: false }))));
      const sg = track(new T.BufferGeometry());
      sg.setAttribute('position', new T.Float32BufferAttribute(cPts.flat(), 3));
      group.add(new T.Points(sg, track(new T.PointsMaterial({ color: 0xd8fff0, size: 6.5, sizeAttenuation: false, transparent: true, opacity: 0.95, fog: false }))));
    }
  }
  { // Giant painterly ringed gas giant dominating the horizon + cratered ringed moon
    const planet = new T.Group();
    const isSunstone = districtIdx % 3 === 0;
    const tex = canvasTex(512, 256, (ctx, w, h) => {
      const c = new T.Color(pal.planet);
      const hi = isSunstone ? new T.Color(0x9be2d8) : new T.Color(0xf2ccb0);
      const dk = isSunstone ? new T.Color(0x1f5c6e) : new T.Color(0x523f68);
      for (let y = 0; y < h; y++) {
        const v = y / h;
        const wave = 0.5 + 0.5 * Math.sin(v * 22 + Math.sin(v * 9) * 1.4);
        const band = new T.Color().copy(dk).lerp(c, 0.45 + 0.35 * wave).lerp(hi, Math.pow(wave, 2.2) * 0.55);
        ctx.fillStyle = '#' + band.getHexString();
        ctx.fillRect(0, y, w, 1);
      }
    });
    const pMesh = new T.Mesh(
      track(new T.SphereGeometry(64, 36, 24)),
      track(new T.MeshBasicMaterial({ map: tex, fog: false })),
    );
    planet.add(pMesh);
    // Soft translucent stylized orbital rings
    for (const [ri, ro, op, col] of [[78, 98, 0.62, isSunstone ? 0xeed4f2 : 0xf4cfa8], [103, 118, 0.38, isSunstone ? 0xb8f0ea : 0xcab8e6]]) {
      const ring = new T.Mesh(track(new T.RingGeometry(ri, ro, 64)), track(new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, side: T.DoubleSide, fog: false })));
      ring.rotation.x = Math.PI / 2.25; planet.add(ring);
    }
    planet.position.set(isSunstone ? -72 : -62, 132, -280);
    planet.rotation.set(0.18, 0, -0.34);
    group.add(planet); rotators.push({ obj: planet, axis: 'y', speed: 0.006 });

    // Cratered cartoon moon with glowing cyan orbital ring (and emerald crystals in Lumen Sky!)
    const moonGrp = new T.Group();
    const mTex = canvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#ddd6c8'; ctx.fillRect(0, 0, w, h);
      const mr = mulberry(districtIdx * 97 + 13);
      for (let i = 0; i < 36; i++) {
        const x = mr() * w, y = mr() * h, rad = 4 + mr() * 14;
        ctx.fillStyle = 'rgba(130,124,118,0.45)';
        ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,250,240,0.45)';
        ctx.beginPath(); ctx.arc(x - rad * 0.2, y - rad * 0.2, rad * 0.65, 0, Math.PI * 2); ctx.fill();
      }
    });
    moonGrp.add(new T.Mesh(track(new T.SphereGeometry(20, 28, 20)), track(new T.MeshToonMaterial({ map: mTex, fog: false }))));
    const mRing = new T.Mesh(track(new T.RingGeometry(24, 28.5, 48)), track(new T.MeshBasicMaterial({ color: districtIdx % 3 === 2 ? 0x6cffde : 0x8be2ff, transparent: true, opacity: 0.68, side: T.DoubleSide, fog: false })));
    mRing.rotation.set(Math.PI / 2.35, 0.2, 0.2);
    moonGrp.add(mRing);
    if (districtIdx % 3 === 2) {
      const mCrys = new T.MeshBasicMaterial({ color: 0x52ffcb, fog: false });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, el = (rng() - 0.5) * 1.1;
        const sp = new T.Mesh(track(new T.ConeGeometry(2.6, 11 + rng() * 8, 6)), mCrys);
        const r = 19.5;
        sp.position.set(Math.cos(el) * Math.cos(a) * r, Math.sin(el) * r, Math.cos(el) * Math.sin(a) * r);
        sp.lookAt(sp.position.clone().multiplyScalar(2));
        sp.rotateX(Math.PI / 2);
        moonGrp.add(sp);
      }
    }
    moonGrp.position.set(165, 118, -245);
    group.add(moonGrp); rotators.push({ obj: moonGrp, axis: 'y', speed: 0.015 });
  }

  // ---------- ground (PBR trio) + wet plaza/road ----------
  const trimBase = track(trimSheetTexture());
  const gt = groundTextures(pal);
  track(gt.map); track(gt.normalMap); track(gt.roughnessMap);
  const ground = new T.Mesh(track(new T.CircleGeometry(95, 48)),
    track(new T.MeshStandardMaterial({ map: gt.map, normalMap: gt.normalMap, normalScale: new T.Vector2(0.7, 0.7), roughnessMap: gt.roughnessMap, roughness: 1.0, metalness: 0.04, envMapIntensity: 0.45 })));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; group.add(ground);
  // True planar reflection: mirrored render target under a tinted wet overlay
  // (hero, gates and lanterns reflect in the plaza like a rain-slick mirror).
  plazaMirror = new Reflector(new T.CircleGeometry(13, 36), { clipBias: 0.003, textureWidth: 512, textureHeight: 512, color: districtIdx % 3 === 1 ? 0x525a6c : 0x707a84 });
  plazaMirror.rotation.x = -Math.PI / 2; plazaMirror.position.y = 0.155; group.add(plazaMirror);
  const plazaTint = districtIdx % 3 === 1 ? 0x262e42 : new T.Color(pal.ground).multiplyScalar(0.82);
  const plazaMat = track(new T.MeshStandardMaterial({ color: plazaTint, roughness: districtIdx % 3 === 1 ? 0.28 : 0.34, metalness: 0.22, envMapIntensity: 0.9, transparent: true, opacity: districtIdx % 3 === 1 ? 0.62 : 0.64 }));
  const plaza = new T.Mesh(track(new T.CircleGeometry(13, 36)), plazaMat);
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.185; plaza.receiveShadow = true; group.add(plaza);
  const accentHex = districtIdx % 3 === 1 ? 0xc49144 : pal.horizon;
  const plazaRing = new T.Mesh(track(new T.RingGeometry(12.35, 12.65, 48)), track(new T.MeshBasicMaterial({ color: accentHex })));
  plazaRing.rotation.x = -Math.PI / 2; plazaRing.position.y = 0.19; group.add(plazaRing);
  { // warm brass runway lights ringing the plaza (one instanced draw)
    const rl = new T.InstancedMesh(track(new T.SphereGeometry(0.08, 8, 6)),
      track(new T.MeshStandardMaterial({ color: 0x181006, emissive: accentHex, emissiveIntensity: 1.65, roughness: 0.4 })), 18);
    const d0 = new T.Object3D();
    for (let i = 0; i < 18; i++) {
      const a2 = (i / 18) * Math.PI * 2;
      d0.position.set(Math.cos(a2) * 13.9, 0.3, Math.sin(a2) * 13.9);
      d0.updateMatrix(); rl.setMatrixAt(i, d0.matrix);
    }
    group.add(rl);
  }
  const atx = asphaltTextures();
  track(atx.map); track(atx.normalMap); track(atx.roughnessMap);
  const road = new T.Mesh(track(new T.RingGeometry(24, 31, 48)),
    track(new T.MeshStandardMaterial({ map: atx.map, normalMap: atx.normalMap, normalScale: new T.Vector2(0.55, 0.55), roughnessMap: atx.roughnessMap, roughness: 1.0, metalness: 0.08, envMapIntensity: 1.0 })));
  road.rotation.x = -Math.PI / 2; road.position.y = 0.03; road.receiveShadow = true; group.add(road);
  const roadLine = new T.Mesh(track(new T.RingGeometry(27.3, 27.7, 48)), track(new T.MeshBasicMaterial({ color: pal.horizon })));
  roadLine.rotation.x = -Math.PI / 2; roadLine.position.y = 0.05; group.add(roadLine);
  // rumble bars: eight ridges across the lane (Night Shift foley, road.hpp) —
  // crossing them fires the front/rear-axle impact pattern in game.js/audio.js
  const rumbleStrips = [];
  {
    const bumps = new T.InstancedMesh(track(new RoundedBoxGeometry(0.2, 0.09, 6.0, 2, 0.04)),
      track(new T.MeshStandardMaterial({ color: 0x9a7f26, roughness: 0.9, metalness: 0.05, envMapIntensity: 0.5 })), 32);
    const dB = new T.Object3D();
    let bi = 0;
    for (const deg of [45, 135, 225, 315]) {
      const a = deg * Math.PI / 180;
      const cx = Math.cos(a) * 27.5, cz = Math.sin(a) * 27.5;
      const tanX = -Math.sin(a), tanZ = Math.cos(a), radX = Math.cos(a), radZ = Math.sin(a);
      for (let k = 0; k < 8; k++) {
        const off = (k - 3.5) * 0.52;
        dB.position.set(cx + tanX * off, 0.075, cz + tanZ * off);
        dB.rotation.set(0, Math.atan2(radX, radZ), 0);
        dB.updateMatrix();
        bumps.setMatrixAt(bi++, dB.matrix);
      }
      rumbleStrips.push({ x: cx, z: cz, tanX, tanZ, radX, radZ, cd: 0 });
    }
    bumps.receiveShadow = true;
    group.add(bumps);
  }
  { // subtle architectural perimeter balustrade/energy barrier (matches district palette)
    const fenceCol = districtIdx % 3 === 1 ? 'rgba(196,145,68,0.65)' : districtIdx % 3 === 2 ? 'rgba(90,216,192,0.55)' : 'rgba(230,168,100,0.55)';
    const fenceTex = track(canvasTex(128, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h); ctx.strokeStyle = fenceCol; ctx.lineWidth = 2;
      for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x, h * 0.25); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(0, h * 0.25); ctx.lineTo(w, h * 0.25); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, h * 0.85); ctx.lineTo(w, h * 0.85); ctx.stroke();
    }, [36, 1]));
    fenceTex.wrapS = T.RepeatWrapping;
    const fence = new T.Mesh(track(new T.CylinderGeometry(ARENA_R + 0.5, ARENA_R + 0.5, 4.2, 48, 1, true)),
      track(new T.MeshBasicMaterial({ map: fenceTex, transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false, color: 0xffffff })));
    fence.position.y = 2.1; group.add(fence);
  }

  // ---------- procedural terrain beyond the fence (heightfield + scatter) ----------
  const terrainNoise = new FastNoiseLite(seed * 911 + districtIdx * 37 + 5);
  const smooth01 = (a2, b2, x) => { const t = clamp((x - a2) / (b2 - a2), 0, 1); return t * t * (3 - 2 * t); };
  function terrainHeight(x, z) {
    const r = Math.hypot(x, z);
    const mask = smooth01(62, 125, r);
    if (mask <= 0) return 0;
    const ridge = terrainNoise.ridged(x * 0.014 + 13.1, z * 0.014 + 7.7, { octaves: 4 });
    const rolling = terrainNoise.fbm(x * 0.02 + 3.3, z * 0.02 + 9.1, { octaves: 3 });
    let h = mask * (Math.pow(ridge, 1.6) * 46 + Math.max(0, rolling) * 9);
    // distant jagged peak ring (snowline painted by vertex colour below)
    const peak = terrainNoise.ridged(x * 0.011 + 31, z * 0.011 + 17, { octaves: 4 });
    h += smooth01(165, 255, r) * Math.pow(peak, 2.2) * 95;
    h += smooth01(240, 320, r) * terrainNoise.ridged(x * 0.006 + 71, z * 0.006 + 43, { octaves: 3 }) * 60;
    return h;
  }
  {
    const tg = track(new T.PlaneGeometry(560, 560, 118, 118));
    tg.rotateX(-Math.PI / 2);
    const posA = tg.attributes.position;
    const cols = new Float32Array(posA.count * 3);
    const cBase = new T.Color(pal.ground).multiplyScalar(0.72);
    const cDark = new T.Color(pal.groundLine);
    const cRock = new T.Color(0x5d6070), cPeak = new T.Color(0xd8dee8);
    const tc = new T.Color();
    for (let i = 0; i < posA.count; i++) {
      const x = posA.getX(i), z = posA.getZ(i);
      const h = terrainHeight(x, z);
      posA.setY(i, h - 0.06);
      const slope = Math.min(1, (Math.abs(terrainHeight(x + 3, z) - h) + Math.abs(terrainHeight(x, z + 3) - h)) * 0.35);
      const patch = terrainNoise.fbm(x * 0.045, z * 0.045, { octaves: 3 }) * 0.5 + 0.5;
      tc.copy(cBase).lerp(cDark, patch * 0.55).lerp(cRock, slope * 0.8).lerp(cPeak, smooth01(34, 62, h) * 0.65);
      cols[i * 3] = tc.r; cols[i * 3 + 1] = tc.g; cols[i * 3 + 2] = tc.b;
    }
    tg.setAttribute('color', new T.BufferAttribute(cols, 3));
    tg.computeVertexNormals();
    const rockTex = track(rockDetailTexture());
    const terrain = new T.Mesh(tg, track(new T.MeshStandardMaterial({ map: rockTex, vertexColors: true, roughness: 1, metalness: 0.02, envMapIntensity: 0.35 })));
    terrain.material.color.setRGB(1, 0.96 + ((seed * 7) % 5) * 0.012, 0.93 + ((seed * 11) % 5) * 0.014); // per-mission ground mood tint
    terrain.receiveShadow = true;
    group.add(terrain);
    // noise-scattered smooth toon rocks + rounded cartoon trees on the hills
    const dummy = new T.Object3D();
    const rocks = new T.InstancedMesh(track(new T.DodecahedronGeometry(1, 0)),
      track(toonMat(districtIdx % 3 === 0 ? 0xa67c5c : districtIdx % 3 === 2 ? 0x3b585c : 0x5c587a, { soft: true })), 420);
    let placed = 0, guard = 0;
    while (placed < 420 && guard++ < 2600) {
      const a = rng() * Math.PI * 2, r = 68 + Math.pow(rng(), 0.7) * 190;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, h = terrainHeight(x, z);
      if (h < 0.4) continue;
      const sc = 0.7 + rng() * 2.8;
      dummy.position.set(x, h + sc * 0.22, z);
      dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      dummy.scale.set(sc, sc * (0.55 + rng() * 0.6), sc);
      dummy.updateMatrix();
      rocks.setMatrixAt(placed++, dummy.matrix);
    }
    rocks.count = placed; rocks.receiveShadow = true; group.add(rocks);
    const TREES = 850;
    const trunks = new T.InstancedMesh(track(new T.CylinderGeometry(0.14, 0.28, 3.0, 7)),
      track(toonMat(0x523b2a, { soft: true })), TREES);
    const canopies = new T.InstancedMesh(
      track(districtIdx % 3 === 2 ? new T.ConeGeometry(1.1, 4.6, 6) : new T.SphereGeometry(1.55, 8, 6)),
      track(toonMat(0xffffff, { soft: true })), TREES);
    const cTmp = new T.Color();
    placed = 0; guard = 0;
    while (placed < TREES && guard++ < 5200) {
      const a = rng() * Math.PI * 2, r = 66 + Math.pow(rng(), 0.8) * 130;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, h = terrainHeight(x, z);
      if (h < 0.3) continue;
      const clump = terrainNoise.fbm(x * 0.018 + 51.7, z * 0.018 + 23.9, { octaves: 2 });
      if (clump < -0.08 && rng() > 0.12) continue;
      const s2 = 0.8 + rng() * 0.95;
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.position.set(x, h + 1.4 * s2, z); dummy.scale.set(s2, s2, s2); dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      dummy.position.set(x, h + (districtIdx % 3 === 2 ? 3.8 : 3.5) * s2, z);
      const sy = districtIdx % 3 === 1 ? 1.55 : districtIdx % 3 === 2 ? 1.15 : 0.92;
      dummy.scale.set(s2 * (0.76 + rng() * 0.32), s2 * sy * (0.88 + rng() * 0.28), s2 * (0.76 + rng() * 0.32)); dummy.updateMatrix();
      canopies.setMatrixAt(placed, dummy.matrix);
      canopies.setColorAt(placed, cTmp.setHex(pal.canopy[(rng() * pal.canopy.length) | 0]).multiplyScalar(0.84 + rng() * 0.28));
      placed++;
    }
    trunks.count = placed; canopies.count = placed;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    group.add(trunks, canopies);
    // instanced grass tufts carpeting the slopes outside the fence
    const TUFTS = 1400;
    const tufts = new T.InstancedMesh(track(new T.ConeGeometry(0.09, 0.55, 4)),
      track(toonMat(0xffffff, { soft: true })), TUFTS);
    placed = 0; guard = 0;
    while (placed < TUFTS && guard++ < 9000) {
      const a = rng() * Math.PI * 2, r = 59 + Math.pow(rng(), 1.5) * 140;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = terrainHeight(x, z);
      const sc = 0.7 + rng() * 1.3;
      dummy.position.set(x, h + 0.26 * sc, z);
      dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      tufts.setMatrixAt(placed, dummy.matrix);
      tufts.setColorAt(placed, cTmp.setHex(pal.canopy[(rng() * pal.canopy.length) | 0]).multiplyScalar(0.4 + rng() * 0.35));
      placed++;
    }
    tufts.count = placed;
    if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
    group.add(tufts);
  }

  // ---------- valley clouds + mist (fly-through billboards drifting over the hills) ----------
  {
    const cn = new FastNoiseLite(707);
    const cloudCanvas = makeCanvas(256, 256, (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = x / w, v = y / h;
        const rr = Math.hypot((u - 0.5) * 1.25, (v - 0.52) * 1.7);
        let a = cn.tileFbm(u, v, { basePeriod: 5, octaves: 4 });
        a = Math.max(0, a - 0.42) * 2.2 * Math.max(0, 1 - rr * 1.7);
        const i = (y * w + x) * 4;
        img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, a * 255);
      }
      ctx.putImageData(img, 0, 0);
    });
    const cloudTex = track(new T.CanvasTexture(cloudCanvas));
    const cloudTint = new T.Color(pal.horizon).lerp(new T.Color(0xffffff), 0.55);
    for (let i = 0; i < 44; i++) {
      const m = new T.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.16 + rng() * 0.22, depthWrite: false, fog: false, color: cloudTint, rotation: (rng() - 0.5) * 0.4 });
      const sp = new T.Sprite(m);
      const a = rng() * Math.PI * 2, r = 95 + Math.pow(rng(), 0.8) * 210;
      const sc = 45 + rng() * 85;
      sp.position.set(Math.cos(a) * r, 45 + rng() * 75, Math.sin(a) * r);
      sp.scale.set(sc, sc * 0.42, 1);
      group.add(sp);
      valleyClouds.push({ sp, drift: 0.6 + rng() * 1.4 });
    }
    for (let i = 0; i < 5; i++) {
      const mm = new T.Mesh(track(new T.PlaneGeometry(150, 150)),
        track(new T.MeshBasicMaterial({ map: cloudTex, transparent: true, opacity: 0.10 + rng() * 0.06, depthWrite: false, color: pal.horizon })));
      mm.rotation.x = -Math.PI / 2; mm.rotation.z = rng() * 3;
      const a = rng() * Math.PI * 2, r = 95 + rng() * 90;
      mm.position.set(Math.cos(a) * r, 7 + i * 2.2, Math.sin(a) * r);
      mm.renderOrder = 4;
      mm.userData.drift = 0.5 + rng() * 0.8;
      group.add(mm);
      valleyMists.push(mm);
    }
  }

  // ---------- incursion chapter: Vale Prime collapse (mission 17 only) ----------
  if (incursion) {
    // Vale Prime itself: gas-band limb filling the northern horizon, slow spin
    const pn = new FastNoiseLite(909);
    const planetCanvas = makeCanvas(512, 256, (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      const cA = [16, 90, 110], cB = [64, 44, 120], cC = [30, 160, 170];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = x / w, v = y / h;
        const band = 0.5 + 0.5 * Math.sin(v * 22 + pn.tileFbm(u, v, { basePeriod: 4, octaves: 3 }) * 6);
        const swirl = pn.tileFbm(u, v, { basePeriod: 3, octaves: 4 });
        let r = cA[0] + (cB[0] - cA[0]) * band, g = cA[1] + (cB[1] - cA[1]) * band, b = cA[2] + (cB[2] - cA[2]) * band;
        const mixAmt = Math.max(0, swirl - 0.35);
        r += (cC[0] - r) * mixAmt; g += (cC[1] - g) * mixAmt; b += (cC[2] - b) * mixAmt;
        const i = (y * w + x) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    });
    const planetTex = track(new T.CanvasTexture(planetCanvas)); planetTex.colorSpace = T.SRGBColorSpace;
    const valePrime = new T.Mesh(track(new T.SphereGeometry(205, 36, 24)), track(new T.MeshBasicMaterial({ map: planetTex, fog: false })));
    valePrime.position.set(0, -95, -310);
    group.add(valePrime);
    incursionDyn.push({ kind: 'spin', obj: valePrime, sp: 0.008 });
    const halo = new T.Mesh(track(new T.SphereGeometry(216, 32, 20)), track(new T.MeshBasicMaterial({ color: 0x3fc8e8, transparent: true, opacity: 0.10, side: T.BackSide, blending: T.AdditiveBlending, depthWrite: false, fog: false })));
    halo.position.copy(valePrime.position);
    group.add(halo);
    // shattered magnetosphere rings arcing around the planet
    for (const [rr, tube, arc, tiltX, tiltZ, sp] of [[228, 2.4, 4.3, 1.15, 0.3, 0.02], [246, 1.6, 3.4, 1.45, -0.5, -0.014]]) {
      const ring = new T.Mesh(track(new T.TorusGeometry(rr, tube, 8, 72, arc)), track(new T.MeshBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.75, fog: false })));
      ring.position.copy(valePrime.position);
      ring.rotation.set(tiltX, 0, tiltZ);
      group.add(ring);
      incursionDyn.push({ kind: 'ring', obj: ring, sp });
    }
    // the magnetosphere dome over the arena — the shield being restored
    const domeMat = track(new T.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.07, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
    const dome = new T.Mesh(track(new T.SphereGeometry(57, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2)), domeMat);
    dome.renderOrder = 6;
    group.add(dome);
    incursionDyn.push({ kind: 'dome', mat: domeMat });
    // metal wreckage being pulled UP into the collapsing sky (streaking points)
    const DN = 420;
    const dPos = new Float32Array(DN * 3);
    const dSeeds = [];
    for (let i = 0; i < DN; i++) dSeeds.push({ a: rng() * Math.PI * 2, r: 58 + rng() * 130, y: rng() * 120, sp: 7 + rng() * 13 });
    const dGeo = track(new T.BufferGeometry());
    dGeo.setAttribute('position', new T.BufferAttribute(dPos, 3));
    const debris = new T.Points(dGeo, track(new T.PointsMaterial({ color: 0xffc98a, size: 1.5, sizeAttenuation: true, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, fog: false })));
    debris.renderOrder = 5; debris.frustumCulled = false;
    group.add(debris);
    incursionDyn.push({ kind: 'debris', geo: dGeo, seeds: dSeeds });
    // tumbling wreckage chunks spiralling upward around the arena
    const WY = 36;
    const wreck = new T.InstancedMesh(track(new T.BoxGeometry(1, 1, 1)), track(new T.MeshStandardMaterial({ color: 0x565e6c, metalness: 0.85, roughness: 0.42, emissive: 0xff6a2a, emissiveIntensity: 0.25, envMapIntensity: 0.9 })), WY);
    wreck.frustumCulled = false;
    const wSeeds = [];
    for (let i = 0; i < WY; i++) wSeeds.push({ a: rng() * Math.PI * 2, r: 68 + rng() * 110, y: 8 + rng() * 65, sp: 0.8 + rng() * 1.8, ph: rng() * 6.28, sx: 1 + rng() * 3, sy: 0.5 + rng() * 1.4, sz: 1 + rng() * 2, rx: rng() * 3, ry: rng() * 3 });
    group.add(wreck);
    incursionDyn.push({ kind: 'wreck', mesh: wreck, seeds: wSeeds });
    // tilted basalt monoliths ring the arena — real cover, with live colliders
    const monoMat = track(new T.MeshStandardMaterial({ color: 0x2e3440, roughness: 0.92, metalness: 0.25, emissive: 0x1a4a66, emissiveIntensity: 0.5, flatShading: true, envMapIntensity: 0.5 }));
    const monos = new T.InstancedMesh(track(new T.BoxGeometry(1.5, 6.5, 0.9)), monoMat, 14);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.18;
      const r = 50 + rng() * 5;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const sc = 0.8 + rng() * 0.7;
      incursionDummy.position.set(x, terrainHeight(x, z) + 2.6 * sc, z);
      incursionDummy.rotation.set((rng() - 0.5) * 0.22, -a + Math.PI / 2 + (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.3);
      incursionDummy.scale.set(1, sc, 1);
      incursionDummy.updateMatrix();
      monos.setMatrixAt(i, incursionDummy.matrix);
      circles.push({ x, z, r: 1.35, topY: 6.5 });
    }
    monos.instanceMatrix.needsUpdate = true;
    monos.castShadow = true;
    group.add(monos);
  }

  // ---------- sky-shard ring + crystal clusters (seeded far-field dressing) ----------
  {
    const dummy = new T.Object3D();
    // floating rock shards beyond the fence give the horizon parallax while flying
    const shardGeo = track(new T.ConeGeometry(1, 1, 5));
    const shardMat = track(new T.MeshStandardMaterial({ color: new T.Color(pal.hemiGnd).lerp(new T.Color(0x8a7a9a), 0.5), roughness: 1, metalness: 0.05, flatShading: true, envMapIntensity: 0.4 }));
    const shards = new T.InstancedMesh(shardGeo, shardMat, 60);
    for (let i = 0; i < 60; i++) {
      const a = rng() * Math.PI * 2, r = 135 + rng() * 170;
      const sx = 6 + rng() * 14, sy = 9 + rng() * 22;
      dummy.position.set(Math.cos(a) * r, 38 + rng() * 85, Math.sin(a) * r);
      dummy.rotation.set((rng() - 0.5) * 0.9, rng() * Math.PI, (rng() - 0.5) * 0.9 + Math.PI); // mostly inverted cones
      dummy.scale.set(sx, sy, sx * (0.7 + rng() * 0.6));
      dummy.updateMatrix();
      shards.setMatrixAt(i, dummy.matrix);
    }
    shards.instanceMatrix.needsUpdate = true;
    group.add(shards);

    // subtle mineral spires ringing the arena edge (slate-steel in Nocturne, mineral teal in Lumen, ochre sandstone in Sunstone)
    const crysCol = districtIdx % 3 === 1 ? 0x3a4258 : pal.horizon;
    const crysGeo = track(new T.OctahedronGeometry(1));
    const crysMat = track(new T.MeshStandardMaterial({ color: districtIdx % 3 === 1 ? 0x1d2232 : 0x0e1820, emissive: crysCol, emissiveIntensity: districtIdx % 3 === 1 ? 0.22 : 0.55, roughness: 0.35, metalness: 0.22, flatShading: true, envMapIntensity: 0.85 }));
    const crystals = new T.InstancedMesh(crysGeo, crysMat, 90);
    for (let i = 0; i < 90; i++) {
      const a = rng() * Math.PI * 2, r = 49 + rng() * 8;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const s = 0.5 + rng() * 1.5;
      dummy.position.set(x, terrainHeight(x, z) + s * 1.1, z);
      dummy.rotation.set((rng() - 0.5) * 0.7, rng() * Math.PI, (rng() - 0.5) * 0.7);
      dummy.scale.set(s * 0.55, s * 2.1, s * 0.55);
      dummy.updateMatrix();
      crystals.setMatrixAt(i, dummy.matrix);
    }
    crystals.instanceMatrix.needsUpdate = true;
    group.add(crystals);
  }

  // ---------- GPU ambient particles (petals / embers / motes) ----------
  let ambientMat = null;
  {
    const N = 1100;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N), size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 62;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = rng() * 18; pos[i * 3 + 2] = Math.sin(a) * r;
      seed[i] = rng(); size[i] = 0.72 + rng() * 1.1;
    }
    const g = track(new T.BufferGeometry());
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new T.BufferAttribute(seed, 1));
    g.setAttribute('aSize', new T.BufferAttribute(size, 1));
    ambientMat = track(new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 }, uColor: { value: new T.Color(pal.motes) } },
      vertexShader: `attribute float aSeed; attribute float aSize;
        uniform float uTime; varying float vA; varying float vS;
        void main(){
          vec3 p = position;
          float fall = 0.35 + aSeed * 0.75;
          p.y = mod(p.y - uTime * fall, 18.0);
          p.x += sin(uTime * (0.35 + aSeed * 0.8) + aSeed * 40.0) * 1.4;
          p.z += cos(uTime * (0.28 + aSeed * 0.6) + aSeed * 31.0) * 1.4;
          vA = smoothstep(0.0, 2.5, p.y) * smoothstep(18.0, 12.0, p.y);
          vS = aSeed;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(aSize * (92.0 / max(2.2, -mv.z)), 1.0, 12.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; varying float vS;
        void main(){
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv * vec2(1.0, 1.0 + vS * 0.5));
          float a = smoothstep(0.5, 0.08, d) * vA * 0.42;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
          #include <colorspace_fragment>
        }`,
    }));
    const pts = new T.Points(g, ambientMat);
    pts.frustumCulled = false;
    group.add(pts);
  }

  // ---------- buildings ----------
  const bases = ['#b2845e', '#463f66', '#2e555e'];
  const lits = ['#ffce78', '#ffd078', '#78ffe0'];
  const bt = buildingTextures(bases[districtIdx % 3], lits[districtIdx % 3], rng);
  track(bt.map); track(bt.emis); track(bt.normal); track(bt.rough);
  const wallMat = track(toonMat(0xffffff, { soft: true, map: bt.map, emissiveMap: bt.emis, emissive: 0xffffff, emissiveIntensity: 0.92, rim: 0.16, rimColor: pal.horizon }));
  const trimMat = track(toonMat(districtIdx % 3 === 1 ? 0x625c82 : new T.Color(pal.horizon).multiplyScalar(0.75), { rim: 0.22, rimColor: 0xffdfad }));
  function tower(x, z, w, d, h, collide = true) {
    const m = new T.Mesh(track(new T.BoxGeometry(w, h, d)), wallMat);
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true; m.rotation.y = rng() * 0.6;
    group.add(m);
    const cap = new T.Mesh(track(new T.BoxGeometry(w * 1.08, 0.5, d * 1.08)), trimMat);
    cap.position.set(x, h + 0.25, z); cap.rotation.y = m.rotation.y; group.add(cap);
    addBlob(x, z, Math.max(w, d) * 1.7, 0.34);
    if (collide) circles.push({ x, z, r: Math.max(w, d) * 0.62, topY: h + 1 });
    return m;
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng() * 0.3;
    const r = randRange(rng, 80, 108);
    tower(Math.cos(a) * r, Math.sin(a) * r, randRange(rng, 9, 16), randRange(rng, 9, 16), randRange(rng, 18, 44), false);
  }
  for (const [x, z] of [[-42, -18], [44, -26], [-38, 34], [40, 30], [0, -50], [-14, 48]])
    tower(x, z, randRange(rng, 7, 10), randRange(rng, 7, 10), randRange(rng, 12, 20));
  if (T2.SkyTower) { // Blender v2 sky towers on the horizon
    for (const [x, z, s2, ry] of [[-120, -70, 2.4, .5], [125, -40, 2.8, -.3], [60, -130, 2.2, 1.2]]) {
      const t = T2.SkyTower.clone(true);
      t.position.set(x, 0, z); t.scale.setScalar(s2); t.rotation.y = ry;
      t.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      group.add(t);
    }
  }
  { // GLB v1 district skylines
    const key = ['Sunstone', 'Nocturne', 'Lumen'][districtIdx % 3];
    if (T2[key]) for (const [x, z, s2, ry] of [[-95, -80, 15, 0.6], [100, -60, 18, -0.4], [-70, 95, 13, 2.4], [85, 85, 16, 2.9]]) {
      const d = T2[key].clone(true);
      d.position.set(x, 0, z); d.scale.setScalar(s2); d.rotation.y = ry;
      d.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      group.add(d);
    }
  }

  // ---------- cover blocks & terraces (smooth cel-shaded cartoon style) ----------
  const panelTex = track(regionTex(trimBase, 0.5, 0.5, 2, 2));
  const stoneTex = track(regionTex(trimBase, 0, 0.5, 3, 3));
  const coverMat = track(toonMat(districtIdx % 3 === 1 ? 0x626b88 : districtIdx % 3 === 2 ? 0x4f787d : 0xd0a274, { map: panelTex, soft: true, rim: 0.22, rimColor: 0xffe6c2 }));
  const platMat = track(toonMat(districtIdx % 3 === 1 ? 0x6d688c : districtIdx % 3 === 2 ? 0x5c8588 : 0xdcb080, { map: stoneTex, soft: true, rim: 0.2, rimColor: 0xffe4b8 }));
  function block(x, z, w, d, h, mat, platformTop = null) {
    const m = new T.Mesh(track(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.07, Math.min(w, h, d) * 0.18))), mat);
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true; group.add(m);
    addBlob(x, z, Math.max(w, d) * 1.35, 0.3);
    boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: h, h });
    if (platformTop !== null) platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: platformTop });
    return m;
  }
  for (const [x, z, w, d] of [[-16, -8, 7, 1.4], [16, 8, 7, 1.4], [-8, 16, 1.4, 7], [8, -16, 1.4, 7], [-24, 22, 6, 1.4], [24, -22, 6, 1.4]])
    block(x, z, w, d, 1.25, coverMat, 1.25);
  function terrace(cx, cz) {
    for (const [w, d, h] of [[11, 11, 0.55], [8.5, 8.5, 1.15], [6, 6, 1.8]]) block(cx, cz, w, d, h, platMat, h);
    const trim = new T.Mesh(track(new T.BoxGeometry(6.3, 0.18, 6.3)), trimMat);
    trim.position.set(cx, 1.9, cz); group.add(trim);
  }
  terrace(30, 28); terrace(-30, -28); terrace(-32, 26);
  { // per-mission seeded layout: every mission plays a different arena
    const keepClear = [[0, 20], [0, 14], [0, -14], [20, -6], [-20, 10], [8, 20], [30, -28], [-32, 6], [6, 34], [30, 28], [-30, -28], [-32, 26], [0, -38], [34, 20], [-34, 24], [0, -42], [-30, -30]];
    const clearOf = (x, z, d) => keepClear.every(([kx, kz]) => Math.hypot(x - kx, z - kz) > d);
    const spot = (minR, maxR, d) => {
      for (let tries = 0; tries < 40; tries++) {
        const a = rng() * Math.PI * 2, r = randRange(rng, minR, maxR);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (clearOf(x, z, d)) return [x, z];
      }
      return null;
    };
    for (let i = 0; i < 2; i++) { const s = spot(27, 40, 11); if (s) terrace(s[0], s[1]); }
    const nCover = 5 + (rng() * 3 | 0); // 5-7 tactical cover clusters, reshuffled every mission
    for (let i = 0; i < nCover; i++) {
      const s = spot(19, 43, 8); if (!s) continue;
      const [x, z] = s;
      const horiz = rng() > 0.5, len = randRange(rng, 4.5, 7.5), hgt = randRange(rng, 1.1, 1.7);
      const stacked = rng() > 0.55;
      block(x, z, horiz ? len : 1.4, horiz ? 1.4 : len, hgt, rng() > 0.4 ? coverMat : platMat, stacked ? hgt : null);
      if (rng() > 0.45) { // perpendicular buddy block -> L-shaped corner cover
        const off = len / 2 + 0.8;
        block(horiz ? x + off : x, horiz ? z : z + off, horiz ? 1.4 : len * 0.55, horiz ? len * 0.55 : 1.4, hgt * randRange(rng, 0.8, 1.1), coverMat, null);
      }
    }
  }

  // ---------- lamps + volumetric cones + lantern strings ----------
  const lampCol = districtIdx % 3 === 1 ? 0xe5ae5c : districtIdx % 3 === 2 ? 0x6ce4ca : 0xffbd72;
  const lampGlowMat = track(new T.MeshStandardMaterial({ color: 0x221608, emissive: lampCol, emissiveIntensity: 1.55, envMapIntensity: 0.4 }));
  const poleMat = track(new T.MeshStandardMaterial({ color: 0x262b36, roughness: 0.42, metalness: 0.68, envMapIntensity: 0.7 }));
  const coneAlpha = track(alphaGradientTexture());
  function lightCone(x, y, z, rBottom, height, color, opacity) {
    const mat = track(new T.MeshBasicMaterial({ color, transparent: true, opacity, alphaMap: coneAlpha, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    const cone = new T.Mesh(track(new T.CylinderGeometry(0.18, rBottom, height, 16, 1, true)), mat);
    cone.position.set(x, y - height / 2, z);
    cone.renderOrder = 3;
    group.add(cone);
    return cone;
  }
  const lampPts = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31;
    const x = Math.cos(a) * 20, z = Math.sin(a) * 20;
    lampPts.push([x, z]);
    let bulbY = 3.7;
    if (T2.LanternPylon) {
      const p = T2.LanternPylon.clone(true);
      p.position.set(x, 0, z); p.rotation.y = -a + Math.PI / 2; p.scale.setScalar(0.85);
      p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      group.add(p);
      bulbY = 3.4;
    } else {
      const pole = new T.Mesh(track(new T.CylinderGeometry(0.07, 0.1, 3.6, 6)), poleMat);
      pole.position.set(x, 1.8, z); pole.castShadow = true; group.add(pole);
      const bulb = new T.Mesh(track(new T.SphereGeometry(0.17, 8, 6)), lampGlowMat);
      bulb.position.set(x, 3.7, z); group.add(bulb);
    }
    lightCone(x, bulbY, z, 1.5, 3.2, lampCol, 0.09);
    addBlob(x, z, 2.2, 0.3);
  }
  { // lantern strings between lamps (instanced bulbs + chain lines)
    const segN = 9, total = lampPts.length * segN;
    const inst = new T.InstancedMesh(track(new T.SphereGeometry(0.1, 6, 5)), track(lampGlowMat.clone()), total);
    const dummy = new T.Object3D();
    const linePts = [];
    let idx = 0;
    for (let i = 0; i < lampPts.length; i++) {
      const [x1, z1] = lampPts[i], [x2, z2] = lampPts[(i + 1) % lampPts.length];
      let prev = null;
      for (let k = 0; k <= segN; k++) {
        const t = k / segN;
        const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
        const y = 3.45 - Math.sin(t * Math.PI) * 0.65;
        dummy.position.set(x, y, z); dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
        if (prev) linePts.push(prev[0], prev[1], prev[2], x, y + 0.06, z);
        prev = [x, y + 0.06, z];
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
    const lg = track(new T.BufferGeometry());
    lg.setAttribute('position', new T.Float32BufferAttribute(linePts, 3));
    group.add(new T.LineSegments(lg, track(new T.LineBasicMaterial({ color: 0x14161e }))));
  }
  pulsers.push({ mat: lampGlowMat, base: 1.55, amp: 0.25, speed: 1.9 });

  // ---------- orbital gates (carved stone arch + fluttering sun banner) ----------
  const bannerTex = track(sunBannerTexture(districtIdx % 3 === 2 ? '#23827a' : '#c85a22', '#f7cb5e'));
  const bannerMat = track(new T.MeshToonMaterial({ map: bannerTex, transparent: true, alphaTest: 0.35, side: T.DoubleSide }));
  const runeStoneTex = track(runeStoneTexture(
    districtIdx % 3 === 0 ? '#cc9e6c' : districtIdx % 3 === 2 ? '#5d7c7e' : '#635c7e',
    districtIdx % 3 === 0 ? '#8c623d' : districtIdx % 3 === 2 ? '#344c50' : '#3a3450',
    districtIdx % 3 === 2 ? '#68f2d8' : '#f5c058',
  ));
  function gateColliders(x, z, ry, halfSpan, topY = 12) {
    for (const sd of [-1, 1]) {
      const lx = sd * halfSpan, lz = 0;
      const wx = x + lx * Math.cos(ry) + lz * Math.sin(ry);
      const wz = z - lx * Math.sin(ry) + lz * Math.cos(ry);
      circles.push({ x: wx, z: wz, r: 1.0, topY });
      addBlob(wx, wz, 3.2, 0.35);
    }
  }
  function proceduralGate() {
    const g = new T.Group();
    const stone = toonMat(0xffffff, { map: runeStoneTex, soft: true, rim: 0.22, rimColor: 0xffe4b8 });
    const goldM = toonMat(0xebb048, { rim: 0.4, rimColor: 0xfff0be });
    for (const sd of [-1, 1]) {
      const pil = new T.Mesh(track(new RoundedBoxGeometry(1.45, 7.6, 1.45, 3, 0.14)), stone);
      pil.position.set(sd * 3.6, 3.8, 0); pil.castShadow = true; pil.receiveShadow = true; g.add(pil);
      const base = new T.Mesh(track(new RoundedBoxGeometry(1.85, 0.95, 1.85, 3, 0.1)), stone);
      base.position.set(sd * 3.6, 0.48, 0); g.add(base);
      const cap = new T.Mesh(track(new RoundedBoxGeometry(1.8, 0.55, 1.8, 3, 0.09)), goldM);
      cap.position.set(sd * 3.6, 7.4, 0); g.add(cap);
      const orb = new T.Mesh(track(new T.SphereGeometry(0.36, 14, 10)), lampGlowMat);
      orb.position.set(sd * 3.6, 8.05, 0); g.add(orb);
    }
    // Smooth rounded carved stone arch spanning the pillars
    const arch = new T.Mesh(track(new T.TorusGeometry(3.6, 0.68, 12, 28, Math.PI)), stone);
    arch.position.set(0, 5.2, 0); arch.castShadow = true; g.add(arch);
    const beam = new T.Mesh(track(new RoundedBoxGeometry(8.9, 0.55, 1.15, 2, 0.08)), goldM);
    beam.position.set(0, 8.2, 0); g.add(beam);
    // Sun-crest banner hanging from keystone
    const ban = new T.Mesh(track(new T.PlaneGeometry(1.55, 3.1)), bannerMat);
    ban.position.set(0, 6.25, 0.68); ban.userData.noOutline = true; g.add(ban);
    const banBack = ban.clone(); banBack.position.z = -0.68; g.add(banBack);
    addOutline(g, 0.045, 0x1b1628);
    return g;
  }
  function addGate(x, z, ry, scale = 1.25) {
    const g = proceduralGate();
    g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(scale);
    group.add(g);
    const half = 3.6 * scale;
    gateColliders(x, z, ry, half);
    lightCone(x, 8.5 * scale, z, 2.2 * scale, 7.5 * scale, pal.horizon, 0.045);
    return g;
  }
  addGate(21, 0, Math.PI / 2);
  addGate(-21, 0, Math.PI / 2);
  addGate(0, 21, 0);

  // ---------- smooth painterly cartoon cypress / pine / emerald crystal trees ----------
  const trunkMat = track(toonMat(0x5c4230, { soft: true, rim: 0.14, rimColor: 0xffd29a }));
  const canopyMats = pal.canopy.map((c) => track(toonMat(c, {
    soft: true,
    emissive: districtIdx % 3 === 2 ? c : 0x000000,
    emissiveIntensity: districtIdx % 3 === 2 ? 0.32 : 0.0,
    rim: districtIdx % 3 === 2 ? 0.48 : 0.22,
    rimColor: districtIdx % 3 === 2 ? 0x8effdf : 0xffe4b8,
  })));
  function proceduralTree(scale) {
    const g = new T.Group();
    const isCrystal = districtIdx % 3 === 2;
    const isNocturne = districtIdx % 3 === 1;
    if (isCrystal) {
      // Smooth glowing emerald mineral crystal clusters rising from dark stone
      const baseRock = new T.Mesh(track(new T.DodecahedronGeometry(1.15, 1)), toonMat(0x3a4854, { soft: true }));
      baseRock.scale.set(1.2, 0.45, 1.15); baseRock.position.y = 0.28; g.add(baseRock);
      const spires = [[0, 2.8, 0, 0.78, 5.1, 0, 0], [0.68, 1.9, 0.34, 0.52, 3.4, 0.2, -0.26], [-0.62, 1.7, -0.3, 0.48, 3.0, -0.18, 0.28], [0.24, 1.5, -0.62, 0.42, 2.4, -0.24, -0.12]];
      for (const [x, y, z, r, h, rx, rz] of spires) {
        const m = new T.Mesh(track(new T.ConeGeometry(r, h, 7)), canopyMats[(rng() * canopyMats.length) | 0]);
        m.position.set(x, y, z); m.rotation.set(rx, rng() * 2, rz);
        m.castShadow = true; m.receiveShadow = true; g.add(m);
      }
      addOutline(g, 0.04, 0x10282a);
    } else if (isNocturne) {
      // Smooth stacked cartoon cypress silhouette
      const trunk = new T.Mesh(track(new T.CylinderGeometry(0.18, 0.36, 2.6, 12)), trunkMat);
      trunk.position.y = 1.3; trunk.castShadow = true; g.add(trunk);
      const blobs = [[0, 2.9, 0, 1.25, 1.35], [0, 4.3, 0, 0.98, 1.3], [0, 5.5, 0, 0.72, 1.15], [0, 6.4, 0, 0.45, 0.85]];
      for (const [x, y, z, r, sy] of blobs) {
        const m = new T.Mesh(track(new T.SphereGeometry(r, 16, 12)), canopyMats[(rng() * canopyMats.length) | 0]);
        m.position.set(x, y, z); m.scale.set(1, sy, 1);
        m.castShadow = true; m.receiveShadow = true; g.add(m);
      }
      addOutline(g, 0.036, 0x1b1628);
    } else {
      // Painterly Ghibli-like rounded cliff pine / olive tree
      const trunk = new T.Mesh(track(new T.CylinderGeometry(0.2, 0.38, 2.9, 12)), trunkMat);
      trunk.position.y = 1.45; trunk.castShadow = true; g.add(trunk);
      const blobs = [[0, 3.6, 0, 1.85, 0.88], [0.95, 3.3, 0.35, 1.35, 0.78], [-0.9, 3.2, -0.25, 1.3, 0.78], [0.15, 4.7, -0.1, 1.35, 0.85]];
      for (const [x, y, z, r, sy] of blobs) {
        const m = new T.Mesh(track(new T.SphereGeometry(r, 16, 12)), canopyMats[(rng() * canopyMats.length) | 0]);
        m.position.set(x, y, z); m.scale.set(1.05, sy, 1.05);
        m.castShadow = true; m.receiveShadow = true; g.add(m);
      }
      addOutline(g, 0.038, 0x261d1e);
    }
    g.scale.setScalar(scale);
    return g;
  }
  function addTree(x, z, scale = 1.2) {
    // Always use our Artbook-aligned procedural foliage (avoid neon pink GLB blossoms)
    const t = proceduralTree(scale);
    t.position.set(x, 0, z); t.rotation.y = rng() * Math.PI * 2;
    group.add(t);
    circles.push({ x, z, r: 0.55 * scale, topY: 9 });
    addBlob(x, z, 4.4 * scale, 0.3);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.55 + rng() * 0.25;
    const r = randRange(rng, 40, 51);
    addTree(Math.cos(a) * r, Math.sin(a) * r, randRange(rng, 1.0, 1.45));
  }
  addTree(-15.5, -15, 1.1); addTree(15.5, -15, 1.25);

  // ---------- crystal / pillar flavor (compact versions) ----------
  if (districtIdx % 3 === 2) {
    const crysMat = track(new T.MeshStandardMaterial({ color: 0x1de9b6, emissive: 0x17c39a, emissiveIntensity: 1.1, roughness: 0.25, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.92, envMapIntensity: 1.2 }));
    for (let i = 0; i < 12; i++) {
      const a = rng() * Math.PI * 2, r = randRange(rng, 37, 54);
      const x = Math.cos(a) * r, z = Math.sin(a) * r, h = randRange(rng, 1.6, 4.2);
      const c = new T.Mesh(track(new T.ConeGeometry(randRange(rng, 0.3, 0.6), h, 5)), crysMat);
      c.position.set(x, h / 2, z); c.rotation.set(randRange(rng, -0.25, 0.25), rng() * 3, randRange(rng, -0.25, 0.25));
      c.castShadow = true; group.add(c);
      circles.push({ x, z, r: 0.7, topY: h });
      addBlob(x, z, 1.8, 0.3);
    }
    pulsers.push({ mat: crysMat, base: 1.1, amp: 0.35, speed: 1.7 });
    { // floating crystal islets: a slow-turning ring above the fence line
      const islets = new T.Group();
      const isoGeo = track(new T.OctahedronGeometry(1));
      const fallMat = track(new T.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.16, alphaMap: coneAlpha, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + rng() * 0.3, r = randRange(rng, 62, 95);
        const m = new T.Mesh(isoGeo, crysMat);
        const sc = randRange(rng, 1.6, 4.2);
        m.position.set(Math.cos(a) * r, randRange(rng, 13, 27), Math.sin(a) * r);
        m.scale.set(sc * 0.8, sc * 1.7, sc * 0.8);
        m.rotation.set(rng() * 0.4, rng() * 3, rng() * 0.4);
        islets.add(m);
        const fall = new T.Mesh(track(new T.PlaneGeometry(sc * 1.1, 16)), fallMat);
        fall.position.set(m.position.x, m.position.y - 9.5, m.position.z);
        fall.rotation.y = -a + Math.PI / 2;
        islets.add(fall);
      }
      group.add(islets);
      rotators.push({ obj: islets, axis: 'y', speed: 0.012 });
    }
    { // the ringed giant hanging over Lumen's north-east horizon
      const ptexC = makeCanvas(256, 128, (ctx, w, h) => {
        const img = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const v = y / h, band = 0.5 + 0.5 * Math.sin(v * 26 + Math.sin((x / w) * 12.6) * 1.5);
          const i = (y * w + x) * 4;
          img.data[i] = 24 + band * 42; img.data[i + 1] = 128 + band * 72; img.data[i + 2] = 118 + band * 62; img.data[i + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
      });
      const ptex = track(new T.CanvasTexture(ptexC)); ptex.colorSpace = T.SRGBColorSpace;
      const pg = new T.Group(); pg.position.set(150, 62, -255);
      const giant = new T.Mesh(track(new T.SphereGeometry(88, 32, 22)), track(new T.MeshBasicMaterial({ map: ptex, fog: false })));
      pg.add(giant);
      rotators.push({ obj: giant, axis: 'y', speed: 0.005 });
      for (const [rr, tube, op] of [[118, 2.6, 0.5], [141, 1.4, 0.35]]) {
        const ring = new T.Mesh(track(new T.TorusGeometry(rr, tube, 8, 72)), track(new T.MeshBasicMaterial({ color: 0xbfe8d8, transparent: true, opacity: op, fog: false })));
        ring.rotation.set(1.25, 0, 0.4);
        pg.add(ring);
      }
      group.add(pg);
    }
  } else if (districtIdx % 3 === 1) {
    // Nocturne archive slabs: tall dark vaults with lit windows ring the deck
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.85;
      const x = Math.cos(a) * 45, z = Math.sin(a) * 45;
      block(x, z, randRange(rng, 2.2, 3.2), randRange(rng, 2.2, 3.2), randRange(rng, 4.5, 7.5), wallMat, null);
    }
    { // ruined aqueduct on the north ridge + a hauler down in the shallows
      const ruinMat = track(new T.MeshStandardMaterial({ color: 0x4a4f58, roughness: 1, flatShading: true }));
      const pierH = [15, 11, 17, 7, 13, 9];
      for (let i = 0; i < 6; i++) {
        const x = -55 + i * 15 + (rng() - 0.5) * 4;
        const pier = new T.Mesh(track(new T.BoxGeometry(4.2, pierH[i], 3.2)), ruinMat);
        pier.position.set(x, pierH[i] / 2 - 2.5, -74);
        pier.rotation.z = (rng() - 0.5) * 0.14; pier.rotation.x = (rng() - 0.5) * 0.1;
        group.add(pier);
      }
      const fallen = new T.Mesh(track(new T.BoxGeometry(16, 1.6, 3)), ruinMat);
      fallen.position.set(-30, 1.2, -66); fallen.rotation.set(0.1, 0.5, 0.22); group.add(fallen);
      const wreckShip = buildHauler(0x7a6a58);
      wreckShip.position.set(39, 0.35, 15);
      wreckShip.rotation.set(0.12, -0.7, 0.38); // nose-down, broken back
      wreckShip.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      group.add(wreckShip);
      circles.push({ x: 39, z: 15, r: 4.6, topY: 3.2 });
      addBlob(39, 15, 11, 0.35);
      const puddle = new T.Mesh(track(new T.CircleGeometry(5.2, 24)), track(new T.MeshStandardMaterial({ color: 0x0a1626, metalness: 1, roughness: 0.08, envMapIntensity: 1.6 })));
      puddle.rotation.x = -Math.PI / 2; puddle.position.set(41.5, 0.06, 17.5); puddle.scale.set(1.3, 0.8, 1); group.add(puddle);
      const rubble = new T.InstancedMesh(track(new T.IcosahedronGeometry(0.55, 0)), ruinMat, 26);
      const dm = new T.Object3D();
      for (let i = 0; i < 26; i++) {
        const a = rng() * Math.PI * 2, r = 3 + rng() * 6.5;
        dm.position.set(39 + Math.cos(a) * r, 0.3, 15 + Math.sin(a) * r);
        dm.rotation.set(rng() * 3, rng() * 3, rng() * 3);
        dm.scale.setScalar(0.5 + rng() * 1.5);
        dm.updateMatrix(); rubble.setMatrixAt(i, dm.matrix);
      }
      rubble.instanceMatrix.needsUpdate = true; group.add(rubble);
      const flickerM = track(new T.MeshStandardMaterial({ color: 0x201004, emissive: 0xff9a3c, emissiveIntensity: 0.9 }));
      const fl = new T.Mesh(track(new T.SphereGeometry(0.3, 8, 6)), flickerM);
      fl.position.set(36.5, 2.4, 13); group.add(fl);
      pulsers.push({ mat: flickerM, base: 0.9, amp: 0.6, speed: 7 });
    }
  } else if (districtIdx % 3 === 0) {
    const pilMat = track(new T.MeshStandardMaterial({ color: 0xb07a48, roughness: 0.85, flatShading: true }));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      const x = Math.cos(a) * 44, z = Math.sin(a) * 44;
      const p = new T.Mesh(track(new T.CylinderGeometry(0.8, 1.1, randRange(rng, 5, 8), 8)), pilMat);
      p.position.set(x, 3, z); p.castShadow = true; group.add(p);
      circles.push({ x, z, r: 1.15, topY: 9 });
      addBlob(x, z, 2.8, 0.32);
    }
    // Sunstone launch gantry: twin pylons + crossbeam over the gate road
    block(-8.5, -44, 1.8, 1.8, 11, coverMat, null); block(8.5, -44, 1.8, 1.8, 11, coverMat, null);
    const beam = new T.Mesh(track(new T.BoxGeometry(18.8, 1.3, 1.6)), platMat);
    beam.position.set(0, 11.6, -44); beam.castShadow = true; group.add(beam);
    const gantryLampM = track(new T.MeshStandardMaterial({ color: 0x221102, emissive: 0xffb13c, emissiveIntensity: 2.2 }));
    for (const sd of [-1, 1]) { const orb = new T.Mesh(track(new T.SphereGeometry(0.4, 10, 8)), gantryLampM); orb.position.set(sd * 8.5, 12.5, -44); group.add(orb); }
    { // canyon aqueduct: two-tier arched bridge along the northern horizon
      const aqMat = track(new T.MeshStandardMaterial({ color: 0xa88a68, roughness: 0.95, metalness: 0.02, flatShading: true, envMapIntensity: 0.35 }));
      for (let i = 0; i < 9; i++) {
        const x = -64 + i * 16;
        const pier = new T.Mesh(track(new T.BoxGeometry(4.5, 23, 3.4)), aqMat);
        pier.position.set(x, 6, -82); group.add(pier);
        const pier2 = new T.Mesh(track(new T.BoxGeometry(3.2, 9, 2.6)), aqMat);
        pier2.position.set(x + 8, 21, -82); group.add(pier2);
      }
      const chan = new T.Mesh(track(new T.BoxGeometry(142, 1.8, 3.6)), aqMat);
      chan.position.set(0, 17.5, -82); group.add(chan);
      const chan2 = new T.Mesh(track(new T.BoxGeometry(126, 1.5, 3.0)), aqMat);
      chan2.position.set(0, 26.2, -82); group.add(chan2);
      const water = new T.Mesh(track(new T.BoxGeometry(142, 0.35, 3.0)), track(new T.MeshStandardMaterial({ color: 0x2e6a7a, metalness: 0.85, roughness: 0.15, envMapIntensity: 1.2 })));
      water.position.set(0, 18.5, -82); group.add(water);
      // hauler convoy circling the canyon on approach lanes
      for (let i = 0; i < 3; i++) {
        const pivot = new T.Group();
        const hau = buildHauler(i === 1 ? 0xc2612f : 0x8a94a4);
        const dir = i === 1 ? -1 : 1;
        hau.position.set(74 + i * 17, 20 + i * 3.5, 0);
        hau.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2; // nose along travel
        hau.traverse((o) => { if (o.isMesh) o.castShadow = false; });
        pivot.add(hau); group.add(pivot);
        rotators.push({ obj: pivot, axis: 'y', speed: dir * (0.016 + i * 0.003) });
      }
    }
  }

  // ---------- north gate landmark: carved rune Stargate vortex + chained monoliths + floating Gothic Citadel ----------
  let vortexMat = null;
  const floaters = [];
  {
    const gateGrp = new T.Group();
    gateGrp.position.set(0, 10.2, -46);
    const runeMat = track(toonMat(0xffffff, { map: runeStoneTex, soft: true, rim: 0.28, rimColor: 0xffe2a8 }));
    const goldRingMat = track(toonMat(0xf0b84c, { rim: 0.45, rimColor: 0xfff3c4 }));
    // Carved outer stone ring + stepped inner brass bezel
    const outerRing = new T.Mesh(track(new T.TorusGeometry(9.2, 1.45, 16, 40)), runeMat);
    outerRing.castShadow = true; gateGrp.add(outerRing);
    const innerRing = new T.Mesh(track(new T.TorusGeometry(7.75, 0.38, 12, 40)), goldRingMat);
    gateGrp.add(innerRing);
    // Beveled rune keystone blocks around the gate ring
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const kb = new T.Mesh(track(new RoundedBoxGeometry(1.75, 2.1, 2.3, 2, 0.14)), i % 3 === 0 ? goldRingMat : runeMat);
      kb.position.set(Math.cos(a) * 9.5, Math.sin(a) * 9.5, 0);
      kb.rotation.z = a; kb.castShadow = true; gateGrp.add(kb);
    }
    // Animated swirling vortex shader disc (amber-gold in Nocturne, cyan-gold in Sunstone/Lumen)
    vortexMat = track(makeVortexMaterial(pal.portalCore, pal.portalMid, pal.portalRim));
    const vortex = new T.Mesh(track(new T.CircleGeometry(7.65, 48)), vortexMat);
    vortex.userData.noOutline = true;
    gateGrp.add(vortex);
    // Fluted base pedestals anchoring the Stargate to the plaza
    for (const sd of [-1, 1]) {
      const ped = new T.Mesh(track(new RoundedBoxGeometry(2.8, 7.6, 2.8, 3, 0.18)), runeMat);
      ped.position.set(sd * 7.6, -6.5, 0); ped.castShadow = true; gateGrp.add(ped);
      const brazier = new T.Mesh(track(new T.SphereGeometry(0.55, 14, 10)), lampGlowMat);
      brazier.position.set(sd * 7.6, -2.2, 0); gateGrp.add(brazier);
      circles.push({ x: sd * 7.6, z: -46, r: 1.5, topY: 9 });
      addBlob(sd * 7.6, -46, 3.2, 0.35);
    }
    addOutline(gateGrp, 0.06, 0x1b1628);
    group.add(gateGrp);
    circles.push({ x: 0, z: -46, r: 2.2, topY: 18 });
    lightCone(0, 12, -46, 4.2, 11, pal.portalMid, 0.075);

    // Floating carved monoliths tethered to the Stargate by glowing golden chains (concept 7!)
    const chainCol = districtIdx % 3 === 2 ? 0x62ffd8 : 0xffcb5c;
    const chainMat = track(new T.MeshBasicMaterial({ color: chainCol }));
    const monoSpecs = [
      [-15.5, 14.5, -42, 3.4, 2.6, 4.8, 0.25, -0.35],
      [16.2, 12.8, -40, 3.2, 2.4, 4.6, -0.22, 0.3],
      [-12.8, 22.0, -49, 2.8, 2.2, 4.0, 0.18, 0.28],
      [13.4, 21.4, -48, 2.6, 2.0, 3.8, -0.15, -0.24],
    ];
    monoSpecs.forEach(([mx, my, mz, mw, mh, md, rx, rz], idx) => {
      const mGrp = new T.Group();
      const blk = new T.Mesh(track(new RoundedBoxGeometry(mw, mh, md, 3, 0.26)), runeMat);
      blk.rotation.set(rx, idx * 0.4, rz);
      mGrp.add(blk);
      const band = new T.Mesh(track(new RoundedBoxGeometry(mw * 1.08, mh * 0.26, md * 1.08, 2, 0.08)), goldRingMat);
      band.rotation.copy(blk.rotation);
      mGrp.add(band);
      mGrp.position.set(mx, my, mz);
      addOutline(mGrp, 0.055, 0x1b1628);
      group.add(mGrp);
      floaters.push({ obj: mGrp, baseY: my, amp: 0.9, speed: 0.8 + idx * 0.17, phase: idx * 1.4 });
      // Glowing energy chain links from gate rim to monolith
      const start = new T.Vector3(Math.sign(mx) * 8.2, 10.2 + (my > 18 ? 6.0 : 1.0), -46);
      const end = new T.Vector3(mx, my, mz);
      for (let k = 1; k <= 7; k++) {
        const lk = new T.Mesh(track(new T.TorusGeometry(0.32, 0.09, 8, 14)), chainMat);
        lk.position.lerpVectors(start, end, k / 8);
        lk.lookAt(end);
        if (k % 2 === 0) lk.rotateZ(Math.PI / 2);
        group.add(lk);
      }
    });

    // Floating Gothic Spire Citadel hovering high behind the Stargate (concepts 4, 5, 7!)
    const cit = new T.Group();
    const citStone = track(toonMat(districtIdx % 3 === 0 ? 0x6c5a74 : districtIdx % 3 === 2 ? 0x3b4d5a : 0x4b4264, { soft: true, rim: 0.3, rimColor: pal.horizon }));
    const citRoof = track(toonMat(0x28263c, { rim: 0.28, rimColor: 0xffe2a6 }));
    const winGlow = track(new T.MeshBasicMaterial({ color: districtIdx % 3 === 2 ? 0x6cffde : 0xffbe5c }));
    // Tapered floating rock underside
    const island = new T.Mesh(track(new T.ConeGeometry(18, 22, 10)), citStone);
    island.rotation.x = Math.PI; island.position.y = -11; cit.add(island);
    // Main cathedral nave + arched wings
    const nave = new T.Mesh(track(new RoundedBoxGeometry(22, 14, 12, 2, 0.4)), citStone);
    nave.position.y = 7; cit.add(nave);
    const bridgeW = new T.Mesh(track(new T.BoxGeometry(58, 3.2, 5.5)), citStone);
    bridgeW.position.y = 2.5; cit.add(bridgeW);
    // Tall pointed Gothic spires
    for (const [sx, sh, sr, roofH] of [[0, 26, 3.4, 16], [-7.5, 19, 2.3, 12], [7.5, 19, 2.3, 12], [-15, 12, 1.5, 8], [15, 12, 1.5, 8], [-25, 10, 1.2, 7], [25, 10, 1.2, 7]]) {
      const tw = new T.Mesh(track(new T.CylinderGeometry(sr * 0.85, sr, sh, 8)), citStone);
      tw.position.set(sx, sh / 2, 0); cit.add(tw);
      const rf = new T.Mesh(track(new T.ConeGeometry(sr * 1.15, roofH, 8)), citRoof);
      rf.position.set(sx, sh + roofH / 2 - 0.3, 0); cit.add(rf);
      if (Math.abs(sx) <= 8) {
        const wl = new T.Mesh(track(new T.PlaneGeometry(sr * 0.72, sh * 0.38)), winGlow);
        wl.position.set(sx, sh * 0.55, sr * 0.96); wl.userData.noOutline = true; cit.add(wl);
      }
    }
    // Iconic glowing amber rose window on central facade
    const rose = new T.Mesh(track(new T.CircleGeometry(4.2, 24)), winGlow);
    rose.position.set(0, 11.2, 6.2); rose.userData.noOutline = true; cit.add(rose);
    const roseRim = new T.Mesh(track(new T.TorusGeometry(4.3, 0.42, 10, 28)), goldRingMat);
    roseRim.position.set(0, 11.2, 6.25); cit.add(roseRim);
    // Hanging orange citadel banners
    for (const bx of [-12, 12]) {
      const cb = new T.Mesh(track(new T.PlaneGeometry(3.4, 9.5)), bannerMat);
      cb.position.set(bx, -2.5, 3.2); cb.userData.noOutline = true; cit.add(cb);
    }
    cit.position.set(districtIdx % 3 === 0 ? 34 : 26, 54, -148);
    cit.scale.setScalar(1.22);
    addOutline(cit, 0.14, 0x1b1628);
    group.add(cit);
    floaters.push({ obj: cit, baseY: 54, amp: 1.8, speed: 0.32, phase: 0.5 });
  }

  // ---------- parked smooth cel-shaded delta fighters ----------
  {
    for (let i = 0; i < 2; i++) {
      const sh = buildFighter(i ? 0x2ec4b8 : 0xc94432, true);
      const a = 2.45 + i * 1.15;
      sh.position.set(Math.cos(a) * 17, 0, 16 + Math.sin(a) * 10);
      sh.rotation.y = -a + 1.2;
      sh.traverse((o) => { if (o.isMesh && !o.userData.isOutline) o.castShadow = true; });
      group.add(sh);
      circles.push({ x: sh.position.x, z: sh.position.z, r: 4.2, topY: 3 });
      addBlob(sh.position.x, sh.position.z, 9, 0.3);
    }
  }

  // ---------- boost pads ----------
  {
    const chevTex = track(canvasTex(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) {
        const y = 22 + i * 36;
        ctx.beginPath();
        ctx.moveTo(18, y + 26); ctx.lineTo(64, y); ctx.lineTo(110, y + 26); ctx.lineTo(110, y + 40); ctx.lineTo(64, y + 14); ctx.lineTo(18, y + 40);
        ctx.closePath(); ctx.fill();
      }
    }));
    const padBaseMat = track(new T.MeshStandardMaterial({ color: 0x1c2436, roughness: 0.4, metalness: 0.6, envMapIntensity: 0.8 }));
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      const x = Math.cos(a) * 27.5, z = Math.sin(a) * 27.5;
      const dx = -Math.sin(a), dz = Math.cos(a); // tangent (counter-clockwise)
      const g = new T.Group();
      const base = new T.Mesh(track(new T.BoxGeometry(3.4, 0.16, 2.4)), padBaseMat);
      base.position.y = 0.08; base.receiveShadow = true; g.add(base);
      const chevMat = track(new T.MeshBasicMaterial({ map: chevTex, color: 0xffa030, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
      const top = new T.Mesh(track(new T.PlaneGeometry(3.1, 2.1)), chevMat);
      top.rotation.x = -Math.PI / 2; top.position.y = 0.18; top.renderOrder = 2; g.add(top);
      for (const sd of [-1, 1]) {
        const strip = new T.Mesh(track(new T.BoxGeometry(3.4, 0.1, 0.16)), track(new T.MeshStandardMaterial({ color: 0x201203, emissive: 0xff8c2e, emissiveIntensity: 2.2 })));
        strip.position.set(0, 0.1, sd * 1.12); g.add(strip);
      }
      g.position.set(x, 0.02, z);
      g.rotation.y = Math.atan2(dx, dz) + Math.PI;
      group.add(g);
      boostPads.push({ x, z, dirX: dx, dirZ: dz, cd: 0, mat: chevMat, group: g });
    }
  }

  // ---------- crates (stylized toon wood/bronze) & barrels (explosive) ----------
  const crateTex = track(toonCrateTexture());
  const hazTex = track(regionTex(trimBase, 0, 0, 3, 1));
  const crateMat = track(toonMat(0xffffff, { map: crateTex, soft: true, rim: 0.2, rimColor: 0xffe2a8 }));
  const crateSpots = [[-12, -20], [14, -14], [20, 18], [-20, 12], [4, 26], [-6, -30], [28, -6], [-28, -2], [10, 38], [-38, 8]];
  for (const [x, z] of crateSpots) {
    const n = rng() > 0.45 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const m = new T.Mesh(track(new RoundedBoxGeometry(1.18, 1.18, 1.18, 3, 0.08)), crateMat);
      m.position.set(x + (i ? 0.4 : 0), 0.59 + (i ? 1.18 : 0), z + (i ? 0.3 : 0));
      m.rotation.y = rng() * 0.7; m.castShadow = true; m.receiveShadow = true;
      addOutline(m, 0.025, 0x1b1628);
      group.add(m);
      breakables.push({ mesh: m, x: m.position.x, z: m.position.z, y: m.position.y, hp: 22, alive: true, kind: 'crate' });
    }
    circles.push({ x, z, r: 1.0, topY: 1.3, breakRef: breakables[breakables.length - 1] });
    addBlob(x, z, 2.4, 0.35);
  }
  const barrelMat = track(toonMat(0xd64d36, { map: hazTex, rim: 0.28, rimColor: 0xffc694 }));
  for (const [x, z] of [[-18, -16], [18, 14], [26, -18], [-26, 20], [0, 20]]) {
    const m = new T.Mesh(track(new T.CylinderGeometry(0.48, 0.48, 1.25, 16)), barrelMat);
    m.position.set(x, 0.63, z); m.castShadow = true;
    addOutline(m, 0.025, 0x1b1628);
    group.add(m);
    barrels.push({ mesh: m, x, z, y: 0.7, hp: 14, alive: true, kind: 'barrel' });
    circles.push({ x, z, r: 0.62, topY: 1.3, breakRef: barrels[barrels.length - 1] });
    addBlob(x, z, 1.6, 0.4);
  }

  function spawnPoints(count, minR = 20, maxR = 46, avoid = []) {
    const pts = [];
    let guard = 0;
    while (pts.length < count && guard++ < 300) {
      const a = rng() * Math.PI * 2, r = randRange(rng, minR, maxR);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (avoid.some((p) => Math.hypot(p[0] - x, p[1] - z) < 10)) continue;
      if (circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 1.6)) continue;
      if (pts.some((p) => Math.hypot(p[0] - x, p[1] - z) < 5)) continue;
      pts.push([x, z]);
    }
    return pts;
  }

  let relay = null;
  function createRelay(x, z, label) {
    if (relay) removeRelay();
    const g = new T.Group();
    const base = new T.Mesh(track(new T.CylinderGeometry(1.6, 2.1, 0.7, 12)), trimMat); base.position.y = 0.35; base.castShadow = true; g.add(base);
    const pyl = new T.Mesh(track(new T.CylinderGeometry(0.4, 0.65, 2.6, 8)), wallMat); pyl.position.y = 1.9; pyl.castShadow = true; g.add(pyl);
    const coreM = new T.Mesh(track(new T.OctahedronGeometry(0.55)), track(new T.MeshStandardMaterial({ color: 0x081018, emissive: 0x35e0ff, emissiveIntensity: 2.4, flatShading: true })));
    coreM.position.y = 3.5; g.add(coreM);
    const ring1 = new T.Mesh(track(new T.TorusGeometry(1.15, 0.09, 8, 28)), track(new T.MeshBasicMaterial({ color: 0x63e6ff })));
    ring1.position.y = 3.5; g.add(ring1);
    const ring2 = ring1.clone(); ring2.scale.setScalar(1.35); g.add(ring2);
    const light = new T.PointLight(0x35c8ff, 60, 22, 2); light.position.y = 3.5; g.add(light); // physical falloff
    g.position.set(x, 0, z); group.add(g);
    circles.push({ x, z, r: 2.1, topY: 4.4, relay: true });
    relay = { group: g, core: coreM, ring1, ring2, x, z, label };
    nav.invalidate();
    return relay;
  }
  function removeRelay() {
    if (!relay) return;
    group.remove(relay.group);
    for (let i = circles.length - 1; i >= 0; i--) if (circles[i].relay) circles.splice(i, 1);
    relay = null;
    nav.invalidate();
  }
  const beacons = [];
  for (let i = 0; i < 3; i++) {
    const g = new T.Group();
    const dome = new T.Mesh(track(new T.SphereGeometry(1.7, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), track(new T.MeshStandardMaterial({ color: 0xb8a888, roughness: 0.8, flatShading: true })));
    dome.position.y = 0.1; dome.castShadow = true; g.add(dome);
    const pillar = new T.Mesh(track(new T.CylinderGeometry(0.55, 0.85, 16, 10, 1, true)),
      track(new T.MeshBasicMaterial({ color: 0x7dff9a, transparent: true, opacity: 0.30, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, fog: false })));
    pillar.position.y = 8; g.add(pillar);
    const lampM = new T.Mesh(track(new T.SphereGeometry(0.28, 10, 8)), track(new T.MeshStandardMaterial({ color: 0x061206, emissive: 0x4dff7a, emissiveIntensity: 2.6 })));
    lampM.position.y = 1.9; g.add(lampM);
    g.visible = false; group.add(g);
    beacons.push({ group: g, pillar, lampM, x: 0, z: 0 });
  }
  function setBeacon(i, x, z, active) {
    const b = beacons[i]; if (!b) return;
    b.group.position.set(x, 0, z); b.group.visible = active; b.x = x; b.z = z;
  }

  function groundHeight(x, z, feetY = 999) {
    let h = 0;
    if (Math.hypot(x, z) < 13) h = 0.17;
    for (const p of platforms) {
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && p.top <= feetY + 0.6) h = Math.max(h, p.top);
    }
    return h;
  }
  function resolveXZ(pos, radius, feetY) {
    for (const c of circles) {
      if (c.breakRef && !c.breakRef.alive) continue;
      if (feetY > (c.topY ?? 99) - 0.4) continue;
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const rr = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          pos.x = c.x + (dx / d) * rr; pos.z = c.z + (dz / d) * rr;
        } else { pos.x = c.x + rr; pos.z = c.z; } // exactly on centre: deterministic push-out, never NaN/stuck
      }
    }
    for (const b of boxes) {
      if (feetY >= b.top - 0.4) continue;
      const nx = clamp(pos.x, b.minX, b.maxX), nz = clamp(pos.z, b.minZ, b.maxZ);
      const dx = pos.x - nx, dz = pos.z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 < 1e-8) {
          const l = pos.x - b.minX, r = b.maxX - pos.x, t = pos.z - b.minZ, bt = b.maxZ - pos.z;
          const m = Math.min(l, r, t, bt);
          if (m === l) pos.x = b.minX - radius; else if (m === r) pos.x = b.maxX + radius;
          else if (m === t) pos.z = b.minZ - radius; else pos.z = b.maxZ + radius;
        } else {
          const d = Math.sqrt(d2);
          pos.x = nx + (dx / d) * radius; pos.z = nz + (dz / d) * radius;
        }
      }
    }
    const distC = Math.hypot(pos.x, pos.z);
    if (distC > ARENA_R) { pos.x *= ARENA_R / distC; pos.z *= ARENA_R / distC; }
  }

  let elapsed = 0;
  function update(dt, t) {
    elapsed += dt;
    if (ambientMat) ambientMat.uniforms.uTime.value = t;
    if (vortexMat) vortexMat.uniforms.uTime.value = t;
    for (const f of floaters) f.obj.position.y = f.baseY + Math.sin(t * f.speed + f.phase) * f.amp;
    for (const c of valleyClouds) { c.sp.position.x += c.drift * dt; if (c.sp.position.x > 340) c.sp.position.x -= 680; }
    for (const m of valleyMists) { m.position.x += m.userData.drift * dt; if (m.position.x > 320) m.position.x -= 640; }
    for (const d of incursionDyn) {
      if (d.kind === 'spin') d.obj.rotation.y += d.sp * dt;
      else if (d.kind === 'ring') d.obj.rotation.z += d.sp * dt;
      else if (d.kind === 'dome') d.mat.opacity = 0.055 + 0.032 * (0.5 + 0.5 * Math.sin(t * 1.4));
      else if (d.kind === 'debris') {
        const pos = d.geo.attributes.position;
        for (let i = 0; i < d.seeds.length; i++) {
          const sd = d.seeds[i];
          sd.y += sd.sp * dt; if (sd.y > 125) sd.y = 5;
          const a = sd.a + t * 0.014;
          pos.setXYZ(i, Math.cos(a) * sd.r, sd.y, Math.sin(a) * sd.r);
        }
        pos.needsUpdate = true;
      } else if (d.kind === 'wreck') {
        for (let i = 0; i < d.seeds.length; i++) {
          const sd = d.seeds[i];
          const a = sd.a + t * 0.01;
          incursionDummy.position.set(Math.cos(a) * sd.r, sd.y + Math.sin(t * sd.sp + sd.ph) * 2.2, Math.sin(a) * sd.r);
          incursionDummy.rotation.set(sd.rx + t * sd.sp * 0.4, sd.ry + t * sd.sp * 0.3, sd.ph);
          incursionDummy.scale.set(sd.sx, sd.sy, sd.sz);
          incursionDummy.updateMatrix();
          d.mesh.setMatrixAt(i, incursionDummy.matrix);
        }
        d.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (skyMatRef) skyMatRef.uniforms.uTime.value = t; // drifting clouds
    for (const r of rotators) {
      if (!r.obj) continue;
      if (r.axis === 'offsetX') r.obj.offset.x = (elapsed * r.speed) % 1;
      else r.obj.rotation[r.axis] += r.speed * dt;
    }
    for (const p of pulsers) p.mat.emissiveIntensity = p.base + Math.sin(t * p.speed) * p.amp;
    for (const pad of boostPads) {
      if (pad.cd > 0) {
        pad.cd -= dt;
        pad.mat.color.setHex(0x77552a);
        if (pad.cd <= 0) pad.mat.color.setHex(0xffa030);
      } else {
        const pulse = 0.85 + Math.sin(t * 5 + pad.x) * 0.15;
        pad.mat.color.setRGB(1 * pulse, 0.63 * pulse, 0.19 * pulse);
      }
    }
    if (relay) {
      relay.ring1.rotation.x += dt * 1.8; relay.ring1.rotation.y += dt * 0.7;
      relay.ring2.rotation.y -= dt * 1.3; relay.ring2.rotation.z += dt * 0.9;
      relay.core.rotation.y += dt * 2.2;
      relay.core.material.emissiveIntensity = 2.2 + Math.sin(t * 3.2) * 0.5;
    }
    for (const b of beacons) {
      if (!b.group.visible) continue;
      b.pillar.material.opacity = 0.24 + Math.sin(t * 4) * 0.08;
      b.lampM.material.emissiveIntensity = 2.4 + Math.sin(t * 5) * 0.8;
    }
  }
  const nav = new GridNav({ circles, boxes, bounds: ARENA_R + 6, cell: 2 });
  function setReflections(on) {
    if (plazaMirror) plazaMirror.visible = on;
    plazaMat.opacity = on ? 0.52 : 0.94; // PS2 mode: mirror off, plain wet disc
  }
  function dispose() {
    if (plazaMirror) { plazaMirror.getRenderTarget().dispose(); plazaMirror.material.dispose(); }
    scene.remove(group);
    for (const d of disposables) { if (d.dispose) d.dispose(); }
    group.traverse((o) => { if (o.isMesh && o.geometry && !disposables.includes(o.geometry)) o.geometry.dispose(); });
  }
  return {
    group, pal, circles, boxes, platforms, breakables, barrels, boostPads, spawnPoints, nav, setReflections, rumbleStrips,
    groundHeight, resolveXZ, createRelay, removeRelay, setBeacon, beacons,
    get relay() { return relay; },
    update, dispose, skyInfo: pal,
  };
}
export { PALETTES };
