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

export const ARENA_R = 58;

const PALETTES = [
  { // Sunstone — golden dusk, ember motes, amber trees
    skyTop: 0x1d3a6e, skyMid: 0x7a4a8a, horizon: 0xff9a4d, fog: 0xc47a55, fogNear: 55, fogFar: 220, fogDensity: 0.0046,
    sun: 0xffd9a0, sunI: 2.6, sunDir: [-52, 30, 24], hemiSky: 0xbdd7ff, hemiGnd: 0x8a5a3a, hemiI: 0.85, gradeHi: [1.10, 1.0, 0.88], gradeSh: [0.90, 1.04, 1.15],
    ground: '#9c7a54', groundLine: '#6e5439', planet: 0xd97b4f, moon: false,
    motes: 0xffb36b, canopy: [0xff9a3c, 0xffc95e, 0xe07b2a, 0xffb35e],
  },
  { // Nocturne — violet night, falling violet blossom-motes
    skyTop: 0x050818, skyMid: 0x2a1d5e, horizon: 0x6b4a9e, fog: 0x3d2c66, fogNear: 45, fogFar: 190, fogDensity: 0.0062,
    sun: 0xa8c8ff, sunI: 1.5, sunDir: [-30, 60, -20], hemiSky: 0x7a8fd0, hemiGnd: 0x3a2c50, hemiI: 0.75, gradeHi: [1.02, 0.96, 1.12], gradeSh: [0.88, 0.90, 1.18],
    ground: '#4a4266', groundLine: '#2e2844', planet: 0x7a5fc0, moon: true,
    motes: 0xc0a8ff, canopy: [0xb565d8, 0xd8a0f0, 0x8a4adf, 0xe8b8ff],
  },
  { // Lumen Sky — teal crystal night, glowing motes, crystal trees
    skyTop: 0x02141f, skyMid: 0x0a3a4a, horizon: 0x1e7a6e, fog: 0x12455a, fogNear: 48, fogFar: 200, fogDensity: 0.0052,
    sun: 0xbdf3e0, sunI: 1.7, sunDir: [35, 55, 30], hemiSky: 0x8fd8d0, hemiGnd: 0x1e3a42, hemiI: 0.85, gradeHi: [0.94, 1.08, 1.0], gradeSh: [0.86, 1.06, 1.10],
    ground: '#3d6a68', groundLine: '#274a48', planet: 0x2fae9e, moon: true,
    motes: 0x7dffd8, canopy: [0x2fe0c0, 0x17b8a6, 0x7dffd8, 0x1e9e8f],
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
  const winLayout = [];
  for (let y = 14; y < 490; y += 34) for (let x = 12; x < 236; x += 30) winLayout.push([x, y, rng() > 0.45]);
  const heightC = makeCanvas(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#909090'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#303030'; ctx.lineWidth = 4;
    for (let x = 0; x <= w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = '#585858';
    for (const [x, y] of winLayout) ctx.fillRect(x, y, 18, 22);
  });
  const map = canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.07)'; ctx.fillRect(rng() * w, rng() * h, 3, 3); }
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3;
    for (let x = 0; x <= w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(10,16,26,0.88)';
    for (const [x, y] of winLayout) ctx.fillRect(x, y, 18, 22);
  });
  const emis = canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = lit;
    for (const [x, y, on] of winLayout) if (on) ctx.fillRect(x, y, 18, 22);
  });
  const rough = canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c4c4c4'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#404040';
    for (const [x, y] of winLayout) ctx.fillRect(x, y, 18, 22);
  });
  rough.colorSpace = T.NoColorSpace;
  const normal = normalFromHeight(heightC, 1.6, null);
  return { map, emis, normal, rough };
}

function alphaGradientTexture() {
  return canvasTex(16, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#000000');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// Procedural cargo hauler: long blocky hull, container stack, twin blue
// engine bells (concept-art freighters) — nose faces +X like all ships.
export function buildHauler(accent = 0xc2612f) {
  const g = new T.Group();
  const hullM = new T.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.52, metalness: 0.38, envMapIntensity: 0.9 });
  const darkM = new T.MeshStandardMaterial({ color: 0x333a44, roughness: 0.55, metalness: 0.6, envMapIntensity: 0.8 });
  const accM = new T.MeshStandardMaterial({ color: accent, roughness: 0.6, metalness: 0.3, envMapIntensity: 0.7 });
  const glowM = new T.MeshStandardMaterial({ color: 0x06181c, emissive: 0x35b6ff, emissiveIntensity: 3.2, roughness: 0.4 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  add(new RoundedBoxGeometry(6.6, 1.8, 2.3, 2, 0.1), hullM, 0, 1.5, 0);
  const nose = add(new T.ConeGeometry(1.08, 2.4, 4), hullM, 4.4, 1.5, 0, 0, Math.PI / 4, -Math.PI / 2); nose.scale.set(1, 1, 0.62);
  add(new RoundedBoxGeometry(1.7, 0.75, 1.7, 2, 0.06), darkM, 2.5, 2.7, 0); // bridge hump
  add(new RoundedBoxGeometry(2.6, 1.05, 1.9, 2, 0.06), accM, -1.2, 2.85, 0); // container stack
  add(new RoundedBoxGeometry(1.8, 0.85, 1.7, 2, 0.06), darkM, 1.2, 2.75, 0);
  add(new RoundedBoxGeometry(1.6, 2.1, 2.5, 2, 0.08), darkM, -3.9, 1.5, 0); // engine block
  for (const s of [-1, 1]) {
    add(new T.CylinderGeometry(0.34, 0.5, 0.7, 12), darkM, -4.9, 1.5, s * 0.62, 0, 0, Math.PI / 2); // bells
    add(new T.CylinderGeometry(0.4, 0.4, 0.12, 12), glowM, -5.3, 1.5, s * 0.62, 0, 0, Math.PI / 2); // blue glow
    add(new RoundedBoxGeometry(3.6, 0.16, 0.5, 2, 0.04), accM, -0.4, 1.05, s * 1.3); // side rails
  }
  return g;
}

// Procedural fighter jet built from scratch (no GLB): lathed-style fuselage,
// glass canopy, swept wings, twin engines — nose faces +X like the GLB ships.
export function buildFighter(accent = 0xff9a3c, legs = false) {
  const g = new T.Group();
  const hullM = new T.MeshPhysicalMaterial({ color: 0xe8e2d4, roughness: 0.34, metalness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.3, envMapIntensity: 1.1 });
  const accentM = new T.MeshStandardMaterial({ color: accent, roughness: 0.42, metalness: 0.4, emissive: accent, emissiveIntensity: 0.35, envMapIntensity: 0.9 });
  const darkM = new T.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.55, metalness: 0.6, envMapIntensity: 0.8 });
  const glassM = new T.MeshPhysicalMaterial({ color: 0x9fd8ff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.55, clearcoat: 1, envMapIntensity: 1.8 });
  const glowM = new T.MeshStandardMaterial({ color: 0x06181c, emissive: 0x35e0ff, emissiveIntensity: 2.6, roughness: 0.4 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; g.add(m); return m;
  };
  const body = add(new T.SphereGeometry(1, 20, 14), hullM, 0, 1.0, 0); body.scale.set(3.4, 0.62, 0.78);
  const nose = add(new T.ConeGeometry(0.55, 2.3, 16), hullM, 4.15, 1.0, 0, 0, 0, -Math.PI / 2); nose.scale.set(1, 1, 0.8);
  add(new T.CylinderGeometry(0.02, 0.045, 1.1, 6), darkM, 5.6, 1.0, 0, 0, 0, -Math.PI / 2); // pitot
  const canopy = add(new T.SphereGeometry(0.62, 18, 12), glassM, 1.15, 1.42, 0); canopy.scale.set(1.7, 0.62, 0.8); canopy.castShadow = false;
  add(new RoundedBoxGeometry(2.6, 0.22, 0.5, 2, 0.08), accentM, -0.7, 1.52, 0); // spine stripe
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(1.7, 0.08, 2.7, 2, 0.04), hullM, -1.05, 0.82, s * 1.78, 0, s * -0.5, 0); // swept wings
    add(new RoundedBoxGeometry(0.9, 0.1, 0.55, 2, 0.04), accentM, -2.15, 0.82, s * 2.95, 0, s * -0.5, 0); // wingtips
    add(new T.CylinderGeometry(0.3, 0.36, 1.5, 10), darkM, -0.25, 0.72, s * 0.88, 0, 0, Math.PI / 2); // intakes
    add(new T.CylinderGeometry(0.34, 0.4, 1.7, 12), darkM, -3.15, 0.98, s * 0.46, 0, 0, Math.PI / 2); // engines
    add(new T.CylinderGeometry(0.27, 0.27, 0.1, 12), glowM, -4.02, 0.98, s * 0.46, 0, 0, Math.PI / 2); // nozzle glow
    add(new RoundedBoxGeometry(0.9, 0.07, 2.3, 2, 0.03), hullM, -2.95, 1.0, s * 0.95, 0, s * 0.22, 0); // stabilizers
  }
  add(new RoundedBoxGeometry(1.15, 1.05, 0.09, 2, 0.04), accentM, -2.85, 1.58, 0, 0, 0, 0.32); // tail fin
  add(new RoundedBoxGeometry(0.7, 0.12, 0.5, 2, 0.05), darkM, 0.4, 0.62, 0); // belly greeble
  if (legs) {
    for (const [lx, lz] of [[1.5, 0], [-1.7, 0.75], [-1.7, -0.75]]) {
      add(new T.CylinderGeometry(0.07, 0.09, 0.95, 8), darkM, lx, 0.48, lz);
      add(new RoundedBoxGeometry(0.5, 0.08, 0.34, 2, 0.03), darkM, lx, 0.04, lz);
    }
  }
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
  { // stars
    const n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = rng() * Math.PI * 2, ph = Math.acos(randRange(rng, -0.05, 1)), r = 380;
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = r * Math.cos(ph); pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const g = track(new T.BufferGeometry());
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    group.add(new T.Points(g, track(new T.PointsMaterial({ color: 0xfff2d8, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false }))));
  }
  { // ringed planet + moon
    const planet = new T.Group();
    const tex = canvasTex(256, 128, (ctx, w, h) => {
      const c = new T.Color(pal.planet);
      for (let y = 0; y < h; y++) { const k = 0.75 + 0.35 * Math.sin(y * 0.35) * Math.sin(y * 0.07 + 2); ctx.fillStyle = `rgb(${Math.min(255, c.r * 255 * k) | 0},${Math.min(255, c.g * 255 * k) | 0},${Math.min(255, c.b * 255 * k) | 0})`; ctx.fillRect(0, y, w, 1); }
    });
    planet.add(new T.Mesh(track(new T.SphereGeometry(38, 28, 18)), track(new T.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0, emissive: new T.Color(pal.planet), emissiveIntensity: 0.25 }))));
    const ring = new T.Mesh(track(new T.RingGeometry(50, 68, 48)), track(new T.MeshBasicMaterial({ color: pal.horizon, transparent: true, opacity: 0.5, side: T.DoubleSide, fog: false })));
    ring.rotation.x = Math.PI / 2.25; planet.add(ring);
    planet.position.set(-150, 105, -260); planet.rotation.z = 0.35;
    group.add(planet); rotators.push({ obj: planet, axis: 'y', speed: 0.01 });
    let moon;
    if (T2.Moon) { moon = T2.Moon.clone(true); moon.scale.setScalar(17); }
    else moon = new T.Mesh(track(new T.SphereGeometry(17, 20, 14)), track(new T.MeshStandardMaterial({ color: 0xb8b4c8, roughness: 0.95, flatShading: true })));
    moon.position.set(180, 120, -240);
    moon.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    group.add(moon); rotators.push({ obj: moon, axis: 'y', speed: 0.02 });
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
  plazaMirror = new Reflector(new T.CircleGeometry(13, 36), { clipBias: 0.003, textureWidth: 1024, textureHeight: 1024, color: 0x707a84 });
  plazaMirror.rotation.x = -Math.PI / 2; plazaMirror.position.y = 0.155; group.add(plazaMirror);
  const plazaMat = track(new T.MeshStandardMaterial({ color: new T.Color(pal.ground).multiplyScalar(0.8), roughness: 0.14, metalness: 0.65, envMapIntensity: 1.3, transparent: true, opacity: 0.52 }));
  const plaza = new T.Mesh(track(new T.CircleGeometry(13, 36)), plazaMat);
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.185; plaza.receiveShadow = true; group.add(plaza);
  const plazaRing = new T.Mesh(track(new T.RingGeometry(12.2, 12.7, 40)), track(new T.MeshBasicMaterial({ color: pal.horizon })));
  plazaRing.rotation.x = -Math.PI / 2; plazaRing.position.y = 0.19; group.add(plazaRing);
  { // emissive runway lights ringing the plaza (one instanced draw)
    const rl = new T.InstancedMesh(track(new T.SphereGeometry(0.09, 8, 6)),
      track(new T.MeshStandardMaterial({ color: 0x180c02, emissive: pal.horizon, emissiveIntensity: 3.2, roughness: 0.4 })), 18);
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
  { // boundary fence
    const fenceTex = track(canvasTex(128, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h); ctx.strokeStyle = 'rgba(120,220,255,0.9)'; ctx.lineWidth = 3;
      for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 16, h); ctx.lineTo(x + 32, 0); ctx.stroke(); }
    }, [36, 1]));
    fenceTex.wrapS = T.RepeatWrapping;
    const fence = new T.Mesh(track(new T.CylinderGeometry(ARENA_R + 0.5, ARENA_R + 0.5, 6.5, 48, 1, true)),
      track(new T.MeshBasicMaterial({ map: fenceTex, transparent: true, opacity: 0.3, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, color: 0x8fdfFF })));
    fence.position.y = 3.25; group.add(fence);
    rotators.push({ obj: fenceTex, axis: 'offsetX', speed: 0.06 });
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
    // noise-scattered rocks + alien trees on the hills (instanced = 3 draw calls)
    const dummy = new T.Object3D();
    const rocks = new T.InstancedMesh(track(new T.IcosahedronGeometry(1, 0)),
      track(new T.MeshStandardMaterial({ color: 0x777d8c, roughness: 0.95, metalness: 0.05, flatShading: true })), 420);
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
    const trunks = new T.InstancedMesh(track(new T.CylinderGeometry(0.16, 0.32, 2.8, 6)),
      track(new T.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.95, flatShading: true })), TREES);
    const canopies = new T.InstancedMesh(track(new T.IcosahedronGeometry(1.7, 1)),
      track(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.05, flatShading: true })), TREES);
    const cTmp = new T.Color();
    placed = 0; guard = 0;
    while (placed < TREES && guard++ < 5200) {
      const a = rng() * Math.PI * 2, r = 66 + Math.pow(rng(), 0.8) * 130;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, h = terrainHeight(x, z);
      if (h < 0.3) continue;
      // grove clustering: trees gather where the clump field is high
      const clump = terrainNoise.fbm(x * 0.018 + 51.7, z * 0.018 + 23.9, { octaves: 2 });
      if (clump < -0.08 && rng() > 0.12) continue;
      const s2 = 0.8 + rng() * 0.9;
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
      dummy.position.set(x, h + 1.3 * s2, z); dummy.scale.set(s2, s2, s2); dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      dummy.position.set(x, h + (2.8 + 1.1) * s2, z);
      dummy.scale.set(s2, s2 * 0.78, s2); dummy.updateMatrix();
      canopies.setMatrixAt(placed, dummy.matrix);
      canopies.setColorAt(placed, cTmp.setHex(pal.canopy[(rng() * pal.canopy.length) | 0]).multiplyScalar(0.75 + rng() * 0.4));
      placed++;
    }
    trunks.count = placed; canopies.count = placed;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    group.add(trunks, canopies);
    // instanced grass tufts carpeting the slopes outside the fence
    const TUFTS = 1400;
    const tufts = new T.InstancedMesh(track(new T.ConeGeometry(0.09, 0.55, 5)),
      track(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true })), TUFTS);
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

    // emissive crystal clusters ringing the arena edge (district horizon hue)
    const crysGeo = track(new T.OctahedronGeometry(1));
    const crysMat = track(new T.MeshStandardMaterial({ color: 0x0a1420, emissive: pal.horizon, emissiveIntensity: 1.15, roughness: 0.25, metalness: 0.1, flatShading: true, envMapIntensity: 1.0 }));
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
      seed[i] = rng(); size[i] = 1.6 + rng() * 2.6;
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
          gl_PointSize = aSize * (150.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; varying float vS;
        void main(){
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv * vec2(1.0, 1.0 + vS * 0.8));
          float a = smoothstep(0.5, 0.1, d) * vA * 0.55;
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
  const bases = ['#6b4a38', '#3d3468', '#2c5a58'];
  const lits = ['#ffb36b', '#c0a8ff', '#7df9e0'];
  const bt = buildingTextures(bases[districtIdx % 3], lits[districtIdx % 3], rng);
  track(bt.map); track(bt.emis); track(bt.normal); track(bt.rough);
  const wallMat = track(new T.MeshStandardMaterial({ map: bt.map, normalMap: bt.normal, normalScale: new T.Vector2(0.55, 0.55), roughnessMap: bt.rough, emissiveMap: bt.emis, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 1.0, metalness: 0.08, envMapIntensity: 0.5 }));
  const trimMat = track(new T.MeshStandardMaterial({ color: new T.Color(pal.horizon).multiplyScalar(0.85), roughness: 0.35, metalness: 0.55, emissive: new T.Color(pal.horizon), emissiveIntensity: 0.35, envMapIntensity: 0.9 }));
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

  // ---------- cover blocks & terraces ----------
  const panelTex = track(regionTex(trimBase, 0.5, 0.5, 2, 2));
  const stoneTex = track(regionTex(trimBase, 0, 0.5, 3, 3));
  const coverMat = track(new T.MeshStandardMaterial({ map: panelTex, roughness: 0.6, metalness: 0.45, envMapIntensity: 0.6 }));
  const platMat = track(new T.MeshStandardMaterial({ map: stoneTex, roughness: 0.9, metalness: 0.05, envMapIntensity: 0.4 }));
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
  const lampGlowMat = track(new T.MeshStandardMaterial({ color: 0x221102, emissive: pal.horizon, emissiveIntensity: 2.6, envMapIntensity: 0.4 }));
  const poleMat = track(new T.MeshStandardMaterial({ color: 0x2a2e38, roughness: 0.45, metalness: 0.65, envMapIntensity: 0.7 }));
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
    lightCone(x, bulbY, z, 1.7, 3.4, pal.horizon, 0.14);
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
  pulsers.push({ mat: lampGlowMat, base: 2.6, amp: 0.45, speed: 2.1 });

  // ---------- orbital gates (Blender template or procedural chunky build) ----------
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
    const wood = track(new T.MeshStandardMaterial({ color: 0x16264f, roughness: 0.42, metalness: 0.35, envMapIntensity: 0.8 }));
    const goldM = trimMat;
    for (const sd of [-1, 1]) {
      const pil = new T.Mesh(track(new T.CylinderGeometry(0.5, 0.72, 7.4, 8)), wood);
      pil.position.set(sd * 3.6, 3.7, 0); pil.castShadow = true; g.add(pil);
      const band = new T.Mesh(track(new T.CylinderGeometry(0.78, 0.9, 0.9, 8)), goldM);
      band.position.set(sd * 3.6, 0.45, 0); g.add(band);
      const orb = new T.Mesh(track(new T.SphereGeometry(0.34, 10, 8)), lampGlowMat);
      orb.position.set(sd * 3.6, 7.7, 0); g.add(orb);
    }
    for (let i = 0; i < 5; i++) {
      const t = (i - 2) / 2;
      const seg = new T.Mesh(track(new T.BoxGeometry(2.1, 0.62, 0.62)), wood);
      seg.position.set(t * 3.7, 8.3 - Math.abs(t) * 0.5, 0);
      seg.rotation.z = -t * 0.16; seg.castShadow = true; g.add(seg);
    }
    const beam = new T.Mesh(track(new T.BoxGeometry(8.6, 0.34, 0.4)), goldM);
    beam.position.set(0, 7.35, 0); g.add(beam);
    const emblem = new T.Mesh(track(new T.TorusGeometry(1.05, 0.15, 8, 24)), goldM);
    emblem.position.set(0, 5.3, 0); g.add(emblem);
    const core = new T.Mesh(track(new T.SphereGeometry(0.34, 10, 8)), lampGlowMat);
    core.position.set(0, 5.3, 0); g.add(core);
    for (const lx of [-2.5, 2.5]) {
      const lamp = new T.Mesh(track(new T.SphereGeometry(0.4, 10, 8)), lampGlowMat);
      lamp.position.set(lx, 6.1, 0); lamp.scale.y = 1.2; g.add(lamp);
    }
    return g;
  }
  function addGate(x, z, ry, scale = 1.3) {
    let g;
    const useTpl = !!T2.OrbitalGate;
    if (useTpl) { g = T2.OrbitalGate.clone(true); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }
    else g = proceduralGate();
    g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(scale);
    group.add(g);
    const half = (useTpl ? 3.4 : 3.6) * scale;
    gateColliders(x, z, ry, half);
    lightCone(x, 9 * scale, z, 2.4 * scale, 8 * scale, pal.horizon, 0.05);
    return g;
  }
  addGate(21, 0, Math.PI / 2);
  addGate(-21, 0, Math.PI / 2);
  addGate(0, 21, 0);

  // ---------- blossom / crystal trees ----------
  const trunkMat = track(new T.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.95, flatShading: true }));
  const canopyMats = pal.canopy.map((c) => track(new T.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true, emissive: c, emissiveIntensity: districtIdx % 3 === 2 ? 0.35 : 0.06 })));
  function proceduralTree(scale) {
    const g = new T.Group();
    const trunk = new T.Mesh(track(new T.CylinderGeometry(0.24, 0.44, 2.6, 7)), trunkMat);
    trunk.position.y = 1.3; trunk.rotation.z = 0.08; trunk.castShadow = true; g.add(trunk);
    const branch = new T.Mesh(track(new T.CylinderGeometry(0.1, 0.2, 1.6, 6)), trunkMat);
    branch.position.set(0.5, 2.7, 0.2); branch.rotation.set(0.4, 0, -0.6); g.add(branch);
    const branch2 = branch.clone(); branch2.position.set(-0.45, 2.6, -0.15); branch2.rotation.set(-0.3, 0, 0.65); g.add(branch2);
    const blobs = [[0, 3.9, 0, 1.8], [1.25, 3.3, 0.6, 1.25], [-1.2, 3.4, -0.5, 1.3], [0.6, 3.1, -1.0, 1.05], [-0.7, 3.2, 0.9, 1.1], [0, 4.6, 0, 1.2]];
    for (const [x, y, z, r] of blobs) {
      let m;
      if (districtIdx % 3 === 2) {
        m = new T.Mesh(track(new T.ConeGeometry(r * 0.55, r * 1.7, 5)), canopyMats[(rng() * canopyMats.length) | 0]);
        m.position.set(x, y + 0.4, z); m.rotation.set(randRange(rng, -0.2, 0.2), rng() * 3, randRange(rng, -0.2, 0.2));
      } else {
        m = new T.Mesh(track(new T.IcosahedronGeometry(r, 1)), canopyMats[(rng() * canopyMats.length) | 0]);
        m.position.set(x, y, z); m.scale.y = 0.78;
      }
      m.castShadow = true; g.add(m);
    }
    g.scale.setScalar(scale);
    return g;
  }
  function addTree(x, z, scale = 1.2) {
    let t;
    if (T2.BlossomTree && districtIdx % 3 !== 2) {
      t = T2.BlossomTree.clone(true);
      t.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      t.scale.setScalar(scale * 1.25);
    } else t = proceduralTree(scale);
    t.position.set(x, 0, z); t.rotation.y = rng() * Math.PI * 2;
    group.add(t);
    circles.push({ x, z, r: 0.55 * scale, topY: 9 });
    addBlob(x, z, 4.6 * scale, 0.3);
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
      block(x, z, randRange(rng, 2.2, 3.2), randRange(rng, 2.2, 3.2), randRange(rng, 4.5, 7.5), bt, null);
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

  // ---------- north gate landmark (v1 Guardian GLB) + rotating halo ----------
  {
    let gate;
    if (T2.Guardian) { gate = T2.Guardian.clone(true); gate.scale.setScalar(4.2); gate.rotation.x = Math.PI / 2; }
    else gate = new T.Mesh(track(new T.TorusGeometry(9, 1.1, 8, 24)), track(new T.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.5, metalness: 0.5 })));
    gate.position.set(0, 9.5, -46);
    gate.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(gate);
    const halo = new T.Mesh(track(new T.TorusGeometry(7.2, 0.18, 8, 40)), track(new T.MeshBasicMaterial({ color: pal.horizon, transparent: true, opacity: 0.85 })));
    halo.position.copy(gate.position); group.add(halo);
    rotators.push({ obj: halo, axis: 'z', speed: 0.35 }, { obj: gate, axis: 'z', speed: 0.05 });
    circles.push({ x: 0, z: -46, r: 3.2, topY: 20 });
    lightCone(0, 12, -46, 3.2, 11, pal.horizon, 0.06);
    for (const sd of [-1, 1]) {
      const py = new T.Mesh(track(new T.CylinderGeometry(0.55, 0.9, 7, 8)), trimMat);
      py.position.set(sd * 7.5, 3.5, -46); py.castShadow = true; group.add(py);
      const orb = new T.Mesh(track(new T.SphereGeometry(0.42, 10, 8)), lampGlowMat);
      orb.position.set(sd * 7.5, 7.4, -46); group.add(orb);
      circles.push({ x: sd * 7.5, z: -46, r: 1.1, topY: 8 });
      addBlob(sd * 7.5, -46, 2.6, 0.35);
    }
    { // cracked gate-cube: the Hollow Gate's black core, gold-veined, over the halo
      const crackCanvas = makeCanvas(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#101014'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ffb84d'; ctx.lineWidth = 2.4; ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 6;
        const cr = mulberry(4242);
        for (let c = 0; c < 16; c++) {
          let x = cr() * w, y = cr() * h;
          ctx.beginPath(); ctx.moveTo(x, y);
          for (let s2 = 0; s2 < 9; s2++) { x += (cr() - 0.5) * 52; y += (cr() - 0.5) * 52; ctx.lineTo(x, y); }
          ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(w / 2, h / 2, 52, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.stroke();
      });
      const crackTex = track(new T.CanvasTexture(crackCanvas)); crackTex.colorSpace = T.SRGBColorSpace;
      const cube = new T.Mesh(track(new T.BoxGeometry(3, 3, 3)),
        track(new T.MeshStandardMaterial({ color: 0x14151a, roughness: 0.55, metalness: 0.35, flatShading: true, emissive: 0xffb84d, emissiveMap: crackTex, emissiveIntensity: 1.5 })));
      cube.position.set(0, 20.5, -46);
      group.add(cube);
      rotators.push({ obj: cube, axis: 'y', speed: 0.22 }, { obj: cube, axis: 'x', speed: 0.07 });
      const cubeLight = new T.PointLight(0xffb84d, 26, 30, 2);
      cubeLight.position.copy(cube.position);
      group.add(cubeLight);
    }
  }

  // ---------- parked stylish ships ----------
  {
    const shipKeys = ['VXShip', 'Finch', 'Meridian', 'Pathfinder', 'RiftShip'].filter((k) => T2[k]);
    shipKeys.slice(0, 3).forEach((k, i) => {
      const sh = T2[k].clone(true);
      const a = 2.4 + i * 1.15;
      sh.position.set(Math.cos(a) * 17, k === 'VXShip' || k === 'RiftShip' ? 0.1 : 0.7, 16 + Math.sin(a) * 10);
      sh.scale.setScalar(k === 'VXShip' || k === 'RiftShip' ? 1.35 : 1.5);
      sh.rotation.y = -a + 1.2; sh.rotation.z = 0.06;
      sh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      group.add(sh);
      circles.push({ x: sh.position.x, z: sh.position.z, r: 4.2, topY: 3 });
      addBlob(sh.position.x, sh.position.z, 9, 0.3);
    });
    if (!shipKeys.length) for (let i = 0; i < 2; i++) {
      const sh = buildFighter(i ? 0x2fe0c0 : 0xff9a3c, true);
      const a = 2.4 + i * 1.15;
      sh.position.set(Math.cos(a) * 17, 0, 16 + Math.sin(a) * 10);
      sh.rotation.y = -a + 1.2;
      sh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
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

  // ---------- crates (breakable) & barrels (explosive), trim-sheet materials ----------
  const woodTex = track(regionTex(trimBase, 0.5, 0, 1, 1));
  const hazTex = track(regionTex(trimBase, 0, 0, 3, 1));
  const crateMat = track(new T.MeshStandardMaterial({ map: woodTex, roughness: 0.85, metalness: 0.02, envMapIntensity: 0.4 }));
  const crateSpots = [[-12, -20], [14, -14], [20, 18], [-20, 12], [4, 26], [-6, -30], [28, -6], [-28, -2], [10, 38], [-38, 8]];
  for (const [x, z] of crateSpots) {
    const n = rng() > 0.45 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const m = new T.Mesh(track(new RoundedBoxGeometry(1.15, 1.15, 1.15, 3, 0.07)), crateMat);
      m.position.set(x + (i ? 0.4 : 0), 0.58 + (i ? 1.15 : 0), z + (i ? 0.3 : 0));
      m.rotation.y = rng() * 0.7; m.castShadow = true; m.receiveShadow = true; group.add(m);
      breakables.push({ mesh: m, x: m.position.x, z: m.position.z, y: m.position.y, hp: 22, alive: true, kind: 'crate' });
    }
    circles.push({ x, z, r: 1.0, topY: 1.3, breakRef: breakables[breakables.length - 1] });
    addBlob(x, z, 2.4, 0.35);
  }
  const barrelMat = track(new T.MeshStandardMaterial({ map: hazTex, roughness: 0.45, metalness: 0.4, envMapIntensity: 0.7 }));
  for (const [x, z] of [[-18, -16], [18, 14], [26, -18], [-26, 20], [0, 20]]) {
    const m = new T.Mesh(track(new T.CylinderGeometry(0.48, 0.48, 1.25, 12)), barrelMat);
    m.position.set(x, 0.63, z); m.castShadow = true; group.add(m);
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
