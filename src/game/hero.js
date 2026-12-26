// Hero pilot "Verrin Sal" v3 — stylized 7-head athletic proportions inspired by
// the Orbital Frontier Artbook & Storyboard: ceramic cream pilot jacket with
// burnt-amber sleeve stripes, slate-navy tactical harness & trousers, asymmetric
// flowing royal-indigo scarf, sculpted wavy dark hair, sleek compact flight rig,
// and Iron-Man-style plasma thruster boots with wrist stabilizers.
// Model forward is local +Z.
import * as T from 'three';
import { clamp, lerp } from './tuning.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PoseBlender } from './animation.js';
import { toonMat, addOutline } from './toon.js';

// Smooth cel-shaded cartoon materials with soft rim light (matches character lineup art).
const armor = (c, rim = 0.28, rimCol = 0xcfe8ff) =>
  toonMat(c, { rim, rimColor: rimCol });
const cloth = (c, rim = 0.2) =>
  toonMat(c, { soft: true, rim, rimColor: 0xffd9a8 });
const metalM = (c, rim = 0.42) =>
  toonMat(c, { rim, rimColor: 0xffe4b8 });
const skinM = (c) =>
  toonMat(c, { soft: true, rim: 0.22, rimColor: 0xffd2a8 });
const glowM = (c, e, ei = 1.9) =>
  new T.MeshStandardMaterial({ color: c, roughness: 0.2, metalness: 0.05, emissive: e, emissiveIntensity: ei });

function rbox(w, h, d, mat, x = 0, y = 0, z = 0, rad = 0.04) {
  const m = new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(rad, Math.min(w, h, d) * 0.35)), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
function cap(r, len, mat, x = 0, y = 0, z = 0, seg = 14) {
  const m = new T.Mesh(new T.CapsuleGeometry(r, len, 6, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
function cyl(r1, r2, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  const m = new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
function sph(r, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, wSeg = 18, hSeg = 14) {
  const m = new T.Mesh(new T.SphereGeometry(r, wSeg, hSeg), mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; return m;
}
function grp(x = 0, y = 0, z = 0) { const g = new T.Group(); g.position.set(x, y, z); return g; }

function flameMat(color, opacity = 0.85) {
  return new T.MeshBasicMaterial({
    color, transparent: true, opacity,
    blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
  });
}

// Sculpted Iron-Man style plasma thruster unit attached beneath each boot sole.
function makeBootThruster(glowCoreMat) {
  const g = grp(0, -0.02, 0);
  // outer thruster cone (cyan-amber)
  const outer = new T.Mesh(new T.ConeGeometry(0.11, 0.72, 14, 1, true), flameMat(0x28c8ff, 0.72));
  outer.rotation.x = Math.PI;
  outer.position.set(0, -0.36, 0);
  g.add(outer);
  // inner hot core cone (bright white-cyan)
  const core = new T.Mesh(new T.ConeGeometry(0.06, 0.48, 12, 1, true), flameMat(0xe6fbff, 0.92));
  core.rotation.x = Math.PI;
  core.position.set(0, -0.24, 0);
  g.add(core);
  // warm amber edge ring flare
  const amber = new T.Mesh(new T.ConeGeometry(0.135, 0.34, 14, 1, true), flameMat(0xff9e3d, 0.45));
  amber.rotation.x = Math.PI;
  amber.position.set(0, -0.17, 0);
  g.add(amber);
  // descending shock ring
  const ring = new T.Mesh(new T.TorusGeometry(0.12, 0.014, 8, 20), flameMat(0x7be8ff, 0.78));
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, -0.18, 0);
  g.add(ring);
  // luminous sole emitter plate
  const soleGlow = new T.Mesh(new T.CylinderGeometry(0.075, 0.085, 0.018, 16), glowCoreMat);
  soleGlow.position.set(0, 0.005, 0);
  g.add(soleGlow);
  g.visible = false;
  return { root: g, outer, core, amber, ring, soleGlow };
}

export function buildHero() {
  // Smooth cel-shaded Verrin Sal palette (matches character lineup + storyboard)
  const jacket = armor(0xe8e0d0, 0.30, 0xffe8c6);     // warm ceramic-cream pilot jacket
  const jacketShade = cloth(0xc9beaa, 0.16);          // seam/hem shading
  const amber = armor(0xd96b24, 0.34, 0xffd08e);      // vibrant burnt-amber stripes & accents
  const slate = cloth(0x28324a, 0.22);                // tactical pants & under-layer
  const armorDk = armor(0x20283a, 0.32, 0x9ed4ff);    // slate armor plates & boot chassis
  const brass = metalM(0xe4ae4c, 0.44);               // buckles, comms ring, collar pin
  const indigo = cloth(0x3a4c94, 0.28);               // flowing royal-indigo scarf
  const indigoDk = cloth(0x28366e, 0.18);             // deeper fold tone
  const leather = armor(0x4b3528, 0.18, 0xffc896);    // harness straps & gloves
  const skin = skinM(0xd69e74);                       // warm natural skin tone
  const hair = cloth(0x1e2436, 0.24);                 // dark wavy hair
  const hairHi = cloth(0x313c56, 0.32);               // subtle rim lock tone
  const eyeWhite = new T.MeshBasicMaterial({ color: 0xf7f4ee });
  const iris = armor(0x5c361e, 0.1, 0xffd8b0);
  const pupil = new T.MeshBasicMaterial({ color: 0x10131e });
  const lip = cloth(0xb5765a, 0.1);
  const glowCyan = glowM(0x0b2630, 0x38dcff, 1.9);
  const glowSole = glowM(0x143848, 0x94f4ff, 2.3);
  const glowAmber = glowM(0x2e1506, 0xffa43d, 1.85);

  const root = new T.Group();
  // Slightly higher athletic hip line for crisp ~7-head proportion (total ~1.84m)
  const hips = grp(0, 0.96, 0); root.add(hips);

  // Pelvis + sculpted utility belt
  hips.add(rbox(0.32, 0.19, 0.21, slate, 0, 0.01, 0, 0.06));
  hips.add(cyl(0.165, 0.172, 0.07, leather, 0, 0.105, 0, 16));
  // angled brass belt buckle
  hips.add(rbox(0.085, 0.062, 0.03, brass, 0, 0.105, 0.162, 0.01));
  hips.add(rbox(0.04, 0.025, 0.018, glowCyan, 0, 0.105, 0.176, 0.006));
  // belt pouches
  for (const s of [-1, 1]) {
    hips.add(rbox(0.065, 0.075, 0.05, leather, s * 0.155, 0.09, 0.04, 0.015));
    hips.add(rbox(0.068, 0.015, 0.052, brass, s * 0.155, 0.115, 0.04, 0.005));
  }

  // ------- Torso: tapered athletic cream-white pilot jacket -------
  const torso = grp(0, 0.1, 0); hips.add(torso);
  // waist -> ribcage -> broad shoulders (smooth lathe silhouette)
  const torsoPts = [
    new T.Vector2(0.0, 0.0),
    new T.Vector2(0.145, 0.0),
    new T.Vector2(0.155, 0.14),
    new T.Vector2(0.188, 0.34),
    new T.Vector2(0.205, 0.44),
    new T.Vector2(0.175, 0.51),
    new T.Vector2(0.07, 0.53),
  ];
  const torsoMesh = new T.Mesh(new T.LatheGeometry(torsoPts, 18), jacket);
  torsoMesh.scale.set(1.12, 1.0, 0.72);
  torsoMesh.castShadow = true; torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  // Jacket lower hem + cream front zipper placket
  torso.add(cyl(0.165, 0.172, 0.065, jacketShade, 0, 0.03, 0, 18)).scale.set(1.11, 1, 0.74);
  torso.add(rbox(0.055, 0.46, 0.025, slate, 0, 0.27, 0.14, 0.008));
  torso.add(rbox(0.018, 0.44, 0.016, brass, 0, 0.27, 0.154, 0.004));
  // Subtle chest core emblem (clean brass arc + small cyan flight indicator)
  const chestRing = new T.Mesh(new T.TorusGeometry(0.046, 0.009, 8, 20), brass);
  chestRing.position.set(0.088, 0.37, 0.145); torso.add(chestRing);
  torso.add(sph(0.028, glowCyan, 0.088, 0.37, 0.148, 1, 1, 0.4, 12, 10));

  // Diagonal leather pilot harness strap across chest
  const strap = rbox(0.055, 0.54, 0.024, leather, -0.02, 0.28, 0.145, 0.008);
  strap.rotation.z = 0.56;
  torso.add(strap);
  const strapBack = rbox(0.055, 0.54, 0.024, leather, -0.02, 0.28, -0.14, 0.008);
  strapBack.rotation.z = -0.56;
  torso.add(strapBack);

  // Burnt-amber jacket shoulder yoke stripes
  for (const s of [-1, 1]) {
    const shStripe = rbox(0.14, 0.05, 0.15, amber, s * 0.155, 0.465, 0.0, 0.018);
    shStripe.rotation.z = -s * 0.28;
    torso.add(shStripe);
  }

  // Stand-up cream collar tucked under scarf
  const collar = cyl(0.085, 0.098, 0.075, slate, 0, 0.54, 0, 16);
  torso.add(collar);

  // ------- Asymmetric Flowing Royal-Indigo Scarf (Storyboard signature!) -------
  const scarfWrap = new T.Mesh(new T.TorusGeometry(0.135, 0.046, 10, 22), indigo);
  scarfWrap.rotation.set(Math.PI / 2 + 0.12, 0, 0.06);
  scarfWrap.position.set(0, 0.525, 0.005);
  scarfWrap.scale.set(1.12, 1.0, 0.96);
  scarfWrap.castShadow = true;
  torso.add(scarfWrap);
  // Draped front cowl fold
  const frontFold = rbox(0.19, 0.13, 0.075, indigo, -0.025, 0.465, 0.12, 0.032);
  frontFold.rotation.set(0.28, -0.12, 0.18);
  torso.add(frontFold);
  // Brass scarf clasp pin
  torso.add(sph(0.022, brass, 0.05, 0.495, 0.16, 1, 1, 0.5, 10, 8));

  // Trailing 3-segment scarf tail off left shoulder
  const scarf1 = grp(-0.08, 0.50, -0.14); torso.add(scarf1);
  scarf1.add(rbox(0.16, 0.30, 0.028, indigo, 0, -0.14, 0, 0.012));
  const scarf2 = grp(0, -0.28, 0); scarf1.add(scarf2);
  scarf2.add(rbox(0.145, 0.30, 0.024, indigoDk, 0, -0.14, 0, 0.01));
  const scarf3 = grp(0, -0.28, 0); scarf2.add(scarf3);
  scarf3.add(rbox(0.125, 0.24, 0.02, indigo, 0, -0.11, 0, 0.008));
  scarf3.add(rbox(0.13, 0.042, 0.022, amber, 0, -0.215, 0, 0.006)); // copper/amber hem trim

  // ------- Neck & Sculpted Head (Storyboard Verrin Sal) -------
  const neck = cyl(0.055, 0.064, 0.12, skin, 0, 0.56, 0.005, 14);
  torso.add(neck);

  const head = grp(0, 0.62, 0.01); torso.add(head);
  // Refined cranial egg + softer tapered jaw (no blocky chin)
  head.add(sph(0.128, skin, 0, 0.115, 0, 0.92, 1.08, 0.96, 20, 16));
  const jaw = sph(0.095, skin, 0, 0.04, 0.032, 0.86, 0.82, 0.88, 16, 12);
  head.add(jaw);
  for (const s of [-1, 1]) {
    const ear = sph(0.028, skin, s * 0.115, 0.105, -0.008, 0.55, 0.95, 0.72, 10, 8);
    head.add(ear);
  }
  // Subtle sculpted nose bridge
  const nose = rbox(0.024, 0.048, 0.036, skin, 0, 0.092, 0.116, 0.01);
  nose.rotation.x = -0.26;
  head.add(nose);
  // Calm determined mouth
  const mouth = rbox(0.042, 0.009, 0.012, lip, 0, 0.038, 0.11, 0.004);
  head.add(mouth);
  // Expressive anime-stylized eyes + angled brows
  for (const s of [-1, 1]) {
    const ew = rbox(0.044, 0.028, 0.014, eyeWhite, s * 0.046, 0.122, 0.104, 0.006);
    ew.rotation.y = -s * 0.24; head.add(ew);
    const ir = sph(0.014, iris, s * 0.046, 0.121, 0.11, 0.92, 1.05, 0.45, 10, 8);
    ir.rotation.y = -s * 0.24; head.add(ir);
    const pu = sph(0.007, pupil, s * 0.046, 0.121, 0.115, 1, 1, 0.4, 8, 6);
    head.add(pu);
    // tiny catchlight speck
    head.add(sph(0.0038, eyeWhite, s * 0.041, 0.127, 0.116, 1, 1, 0.5, 6, 6));
    const br = rbox(0.055, 0.013, 0.014, hair, s * 0.048, 0.15, 0.106, 0.005);
    br.rotation.set(0.05, -s * 0.22, -s * 0.16);
    head.add(br);
  }

  // Sculpted tousled dark wavy hair (matches Storyboard p.4/8/12 — NOT spiky neon!)
  head.add(sph(0.138, hair, 0, 0.155, -0.018, 0.98, 0.88, 1.04, 20, 14));
  const locks = [
    // [x, y, z, sx, sy, sz, rx, ry, rz, useHighlight]
    [0.0, 0.24, 0.02, 0.095, 0.055, 0.105, -0.18, 0.1, 0.05, true],
    [-0.07, 0.22, 0.05, 0.068, 0.048, 0.09, 0.15, -0.3, 0.35, false],
    [0.075, 0.215, 0.055, 0.07, 0.045, 0.088, 0.22, 0.32, -0.38, true],
    // sweeping bangs framing brow
    [-0.055, 0.17, 0.105, 0.042, 0.062, 0.036, 0.32, -0.25, 0.28, false],
    [0.005, 0.178, 0.115, 0.038, 0.052, 0.032, 0.38, 0.08, -0.18, true],
    [0.058, 0.168, 0.102, 0.04, 0.06, 0.034, 0.3, 0.25, -0.32, false],
    // wavy back & nape layers
    [0.0, 0.14, -0.108, 0.105, 0.088, 0.065, -0.28, 0, 0, false],
    [-0.082, 0.115, -0.078, 0.058, 0.085, 0.068, -0.22, -0.3, 0.18, true],
    [0.082, 0.115, -0.078, 0.058, 0.085, 0.068, -0.22, 0.3, -0.18, false],
    [0.0, 0.068, -0.105, 0.08, 0.062, 0.05, -0.35, 0, 0, false],
    // side hair locks
    [-0.108, 0.12, 0.035, 0.032, 0.078, 0.055, 0.12, 0, 0.16, false],
    [0.108, 0.12, 0.035, 0.032, 0.078, 0.055, 0.12, 0, -0.16, false],
  ];
  for (const [lx, ly, lz, sx, sy, sz, rx, ry, rz, hi] of locks) {
    const lk = sph(1, hi ? hairHi : hair, lx, ly, lz, sx, sy, sz, 12, 10);
    lk.rotation.set(rx, ry, rz);
    head.add(lk);
  }
  // Sleek subtle earpiece comms unit (brass + tiny cyan status dot)
  const earCom = cyl(0.024, 0.028, 0.022, armorDk, -0.124, 0.102, 0.004, 14);
  earCom.rotation.z = Math.PI / 2;
  head.add(earCom);
  const earRing = cyl(0.015, 0.015, 0.025, brass, -0.128, 0.102, 0.004, 14);
  earRing.rotation.z = Math.PI / 2;
  head.add(earRing);
  head.add(sph(0.008, glowCyan, -0.136, 0.102, 0.012, 1, 1, 1, 8, 6));

  // ------- Compact Dorsal Stabilizer Rig (slim & sleek so boots stay hero!) -------
  const pack = grp(0, 0.30, -0.155); torso.add(pack);
  pack.add(rbox(0.24, 0.28, 0.085, armorDk, 0, 0.01, 0, 0.025));
  pack.add(rbox(0.18, 0.06, 0.095, brass, 0, 0.12, 0.004, 0.014));
  const nozzleTips = [];
  for (const s of [-1, 1]) {
    pack.add(cyl(0.036, 0.048, 0.18, brass, s * 0.082, -0.02, -0.02, 14));
    const nz = cyl(0.028, 0.038, 0.065, glowAmber, s * 0.082, -0.13, -0.02, 14);
    pack.add(nz); nozzleTips.push(nz);
    // micro fin stabilizer
    const fin = rbox(0.024, 0.19, 0.12, jacket, s * 0.145, 0.09, -0.045, 0.008);
    fin.rotation.set(-0.22, 0, -s * 0.28);
    pack.add(fin);
    // tiny amber trim tip
    const finTip = rbox(0.026, 0.05, 0.08, amber, s * 0.165, 0.16, -0.055, 0.006);
    finTip.rotation.set(-0.22, 0, -s * 0.28);
    pack.add(finTip);
  }
  pack.add(rbox(0.048, 0.14, 0.022, glowCyan, 0, 0.02, -0.048, 0.006));

  // ------- Arms (sleek tapered sleeves + wrist repulsor stabilizers) -------
  const palmFlames = [];
  function arm(side) {
    const sh = grp(side * 0.235, 0.445, 0); torso.add(sh);
    // smooth rounded shoulder cap with amber racing band
    sh.add(sph(0.072, jacket, 0, 0.01, 0, 1.0, 0.96, 0.95, 14, 12));
    sh.add(cap(0.058, 0.19, jacket, side * 0.01, -0.135, 0, 14));
    // burnt-amber upper arm stripe (signature Storyboard detail!)
    const stripe = cyl(0.062, 0.061, 0.048, amber, side * 0.01, -0.105, 0, 14);
    sh.add(stripe);
    const el = grp(side * 0.01, -0.275, 0); sh.add(el);
    el.add(sph(0.052, slate, 0, 0, 0, 1, 1, 1, 12, 10));
    el.add(cap(0.048, 0.19, jacket, 0, -0.13, 0, 14));
    // dark tactical cuff & leather pilot glove
    el.add(cyl(0.052, 0.048, 0.065, armorDk, 0, -0.23, 0, 14));
    el.add(rbox(0.064, 0.09, 0.072, leather, 0, -0.30, 0.006, 0.022));
    // palm repulsor glow disc (subtle Iron-Man stabilizer!)
    const palmCore = new T.Mesh(new T.CylinderGeometry(0.022, 0.022, 0.012, 12), glowSole);
    palmCore.position.set(-side * 0.01, -0.34, 0.005);
    el.add(palmCore);
    const pf = new T.Mesh(new T.ConeGeometry(0.052, 0.34, 10, 1, true), flameMat(0x5ae2ff, 0.7));
    pf.rotation.x = Math.PI;
    pf.position.set(-side * 0.01, -0.52, 0.005);
    pf.visible = false;
    el.add(pf);
    palmFlames.push(pf);
    return { sh, el };
  }
  const armL = arm(-1), armR = arm(1);

  // ------- Sleek Sidearm Blaster in right hand (barrel along +Z) -------
  const gun = grp(0, -0.305, 0.06); armR.el.add(gun);
  gun.add(rbox(0.078, 0.105, 0.36, armorDk, 0, 0.02, 0.11, 0.016));
  gun.add(rbox(0.056, 0.055, 0.24, jacket, 0, 0.075, 0.14, 0.012));
  gun.add(rbox(0.082, 0.026, 0.20, amber, 0, 0.032, 0.16, 0.006));
  const barrel = cyl(0.022, 0.028, 0.28, brass, 0, 0.04, 0.34, 14);
  barrel.rotation.x = Math.PI / 2; gun.add(barrel);
  gun.add(sph(0.022, glowCyan, 0, 0.04, 0.47, 1, 1, 0.6, 10, 8));
  for (const s of [-1, 1]) gun.add(rbox(0.014, 0.032, 0.16, glowCyan, s * 0.045, 0.022, 0.14, 0.004));
  gun.add(rbox(0.045, 0.095, 0.052, leather, 0, -0.065, 0.02, 0.01));
  const muzzle = new T.Object3D(); muzzle.position.set(0, 0.04, 0.50); gun.add(muzzle);
  const flash = new T.Mesh(new T.ConeGeometry(0.11, 0.34, 10), flameMat(0xffd27a, 0.92));
  flash.rotation.x = Math.PI / 2; flash.position.set(0, 0.04, 0.58); flash.visible = false; gun.add(flash);

  // ------- Legs + Iron-Man Flying Thruster Boots -------
  const bootThrusters = [];
  function leg(side) {
    const hip = grp(side * 0.105, -0.05, 0); hips.add(hip);
    // Athletic tapered trouser thigh
    hip.add(cap(0.082, 0.28, slate, 0, -0.20, 0, 14));
    // Leather thigh holster strap (right leg) / utility band (left)
    hip.add(cyl(0.086, 0.08, 0.036, leather, 0, -0.18, 0, 14));
    hip.add(rbox(0.036, 0.05, 0.03, brass, side * 0.084, -0.18, 0.01, 0.008));

    const knee = grp(0, -0.43, 0); hip.add(knee);
    // Knee guard
    knee.add(rbox(0.086, 0.09, 0.055, armorDk, 0, 0.0, 0.055, 0.02));
    // Lower leg calf
    knee.add(cap(0.068, 0.24, slate, 0, -0.17, 0, 14));

    // ---- Iron-Man Flight Boot (high-detail thruster shoe) ----
    const boot = grp(0, -0.34, 0.015); knee.add(boot);
    // Armored shin-cuff collar with copper trim
    boot.add(cyl(0.078, 0.086, 0.17, armorDk, 0, 0.045, -0.01, 16));
    boot.add(cyl(0.082, 0.084, 0.028, amber, 0, 0.115, -0.01, 16));
    boot.add(cyl(0.088, 0.092, 0.026, brass, 0, -0.02, -0.01, 16));
    // Glowing ankle thruster accent
    boot.add(rbox(0.068, 0.032, 0.024, glowCyan, 0, 0.03, -0.088, 0.006));
    // Swept ankle stabilizer fins (iconic flight boot silhouette)
    for (const fs of [-1, 1]) {
      const fin = rbox(0.016, 0.14, 0.075, jacket, fs * 0.085, 0.035, -0.055, 0.005);
      fin.rotation.set(0.32, fs * 0.22, fs * 0.18);
      boot.add(fin);
      const finEdge = rbox(0.018, 0.11, 0.02, amber, fs * 0.09, 0.04, -0.088, 0.004);
      finEdge.rotation.set(0.32, fs * 0.22, fs * 0.18);
      boot.add(finEdge);
    }
    // Sculpted armored foot shell + beveled toe cap
    boot.add(rbox(0.145, 0.095, 0.27, armorDk, 0, -0.07, 0.045, 0.032));
    boot.add(rbox(0.132, 0.055, 0.11, amber, 0, -0.075, 0.135, 0.02)); // toe plate
    // Heavy metallic thruster sole rim
    boot.add(rbox(0.155, 0.036, 0.285, brass, 0, -0.125, 0.045, 0.012));

    // Twin sole plasma thruster nozzle beneath heel/arch
    const th = makeBootThruster(glowSole);
    th.root.position.set(0, -0.142, 0.03);
    boot.add(th.root);
    bootThrusters.push(th);

    // Secondary micro heel nozzle
    const heelRing = new T.Mesh(new T.CylinderGeometry(0.034, 0.04, 0.025, 12), glowSole);
    heelRing.position.set(0, -0.145, -0.055);
    boot.add(heelRing);

    return { hip, knee, boot };
  }
  const legL = leg(-1), legR = leg(1);

  // Subtle warm-charcoal ink outline for crisp animated-film readability.
  addOutline(root, 0.011, 0x1b1628);

  const pose = new PoseBlender();
  const P = {
    hips, torso, head, armL, armR, legL, legR,
    gun, muzzle, flash, nozzleTips, pack, scarf1, scarf2, scarf3,
    bootThrusters, palmFlames, pose,
  };
  let runPhase = Math.random() * 6, t = 0, flashT = 0;

  // state: {speed, grounded, vy, aiming, firing, meleeT(-1 idle), dashing, hurtT, deadT(-1 alive), jetting, hovering, aimPitch, crouch, landT, turnRate}
  function animate(dt, s) {
    t += dt;
    const sp = s.speed || 0;
    const speedN = clamp(sp / 8, 0, 1.4);
    runPhase += dt * (4.2 + sp * 1.3);
    const grounded = s.grounded !== false;
    const air = !grounded;
    const hovering = !!s.hovering;
    const jet = !!s.jetting || hovering || !!s.dashing;
    const landT = clamp(s.landT || 0, 0, 1);
    const turnLean = clamp(s.turnRate || 0, -3.5, 3.5);
    const blend = pose.update(dt, { speedNorm: speedN, grounded, attacking: s.meleeT >= 0 });
    const swing = Math.sin(runPhase) * (0.18 + 0.58 * speedN) * (0.28 + 0.72 * blend.run);

    const bob = grounded ? Math.abs(Math.sin(runPhase)) * 0.075 * speedN * (0.25 + 0.75 * blend.run) : 0;
    const breathe = Math.sin(t * 2.1) * 0.011 * (1 - speedN) * (0.35 + 0.65 * blend.idle) * (1 - blend.air * 0.6);
    const hoverBob = hovering ? Math.sin(t * 5.2) * 0.035 : 0;
    P.hips.position.y = 0.96 + bob + breathe + hoverBob - (s.crouch ? 0.2 : 0) - landT * 0.09;
    root.scale.set(1 + landT * 0.07, 1 - landT * 0.11, 1 + landT * 0.07);

    // Dynamic Iron-Man forward pitch when jet-boot flying or dashing
    let lean = 0.04 + speedN * 0.18;
    if (s.dashing) lean = 0.52;
    else if (hovering) lean = 0.14 + clamp(speedN * 0.42, 0, 0.62);
    else if (air) lean += clamp(-(s.vy || 0) * 0.01, -0.18, 0.28);
    if (s.deadT >= 0) lean = -0.2;

    P.torso.rotation.x = lerp(P.torso.rotation.x, lean + (s.hurtT > 0 ? -0.32 * s.hurtT : 0), Math.min(1, dt * 12));
    P.torso.rotation.y = (s.aiming ? -0.32 : 0) + Math.sin(runPhase) * 0.07 * speedN + (s.meleeT >= 0 ? Math.sin(s.meleeT * Math.PI) * -0.7 : 0);
    P.torso.rotation.z = Math.sin(runPhase) * 0.04 * speedN - turnLean * (hovering ? 0.12 : 0.05);

    P.head.rotation.x = (s.aimPitch || 0) * 0.5 - P.torso.rotation.x * 0.65 + (s.hurtT > 0 ? -0.28 * s.hurtT : 0);
    P.head.rotation.y = s.aiming ? 0.28 : Math.sin(t * 0.7) * 0.05 * (1 - speedN);

    // Dynamic 3-segment scarf flutter
    const flutter = 0.36 + speedN * 0.72 + (jet ? 0.68 : 0) + (air ? 0.32 : 0);
    P.scarf1.rotation.x = -flutter + Math.sin(t * (jet ? 16 : 9)) * (0.08 + (jet ? 0.08 : 0)) * (0.4 + speedN);
    P.scarf1.rotation.z = Math.sin(t * 7.2) * 0.11 * (0.3 + speedN) + Math.sin(runPhase) * 0.09 * speedN - turnLean * 0.09;
    P.scarf2.rotation.x = -0.28 - speedN * 0.32 - (jet ? 0.25 : 0) + Math.sin(t * 12 + 1) * 0.13 * (0.45 + speedN);
    P.scarf3.rotation.x = -0.22 - speedN * 0.28 + Math.sin(t * 15 + 2) * 0.17 * (0.5 + speedN);

    // Legs & boot angle
    if (s.deadT >= 0) {
      P.legL.hip.rotation.x = 0.15; P.legR.hip.rotation.x = -0.1;
      P.legL.knee.rotation.x = 0.25; P.legR.knee.rotation.x = 0.4;
      P.legL.boot.rotation.x = 0; P.legR.boot.rotation.x = 0;
    } else if (hovering || (air && jet)) {
      // Heroic Iron-Man flying posture: swept legs, pointed stabilizer boots
      const flyTilt = clamp(speedN * 0.45, 0.08, 0.58);
      const k = Math.min(1, dt * 10);
      P.legL.hip.rotation.x = lerp(P.legL.hip.rotation.x, flyTilt - 0.12, k);
      P.legR.hip.rotation.x = lerp(P.legR.hip.rotation.x, flyTilt + 0.18, k);
      P.legL.hip.rotation.z = lerp(P.legL.hip.rotation.z, 0.11, k);
      P.legR.hip.rotation.z = lerp(P.legR.hip.rotation.z, -0.11, k);
      P.legL.knee.rotation.x = lerp(P.legL.knee.rotation.x, 0.28, k);
      P.legR.knee.rotation.x = lerp(P.legR.knee.rotation.x, 0.16, k);
      P.legL.boot.rotation.x = lerp(P.legL.boot.rotation.x, 0.25, k);
      P.legR.boot.rotation.x = lerp(P.legR.boot.rotation.x, 0.28, k);
    } else if (air) {
      const airK = 0.04 + 0.22 * blend.air;
      P.legL.hip.rotation.x = lerp(P.legL.hip.rotation.x, -0.42, airK);
      P.legR.hip.rotation.x = lerp(P.legR.hip.rotation.x, 0.30, airK);
      P.legL.hip.rotation.z = 0.12; P.legR.hip.rotation.z = -0.12;
      P.legL.knee.rotation.x = lerp(P.legL.knee.rotation.x, 0.62, 0.2);
      P.legR.knee.rotation.x = lerp(P.legR.knee.rotation.x, 0.38, 0.2);
      P.legL.boot.rotation.x = lerp(P.legL.boot.rotation.x, 0.18, 0.2);
      P.legR.boot.rotation.x = lerp(P.legR.boot.rotation.x, 0.18, 0.2);
    } else {
      P.legL.hip.rotation.z = 0; P.legR.hip.rotation.z = 0;
      P.legL.hip.rotation.x = swing; P.legR.hip.rotation.x = -swing;
      P.legL.knee.rotation.x = Math.max(0.06, -Math.sin(runPhase - 0.6)) * (0.22 + 0.9 * speedN);
      P.legR.knee.rotation.x = Math.max(0.06, Math.sin(runPhase - 0.6)) * (0.22 + 0.9 * speedN);
      P.legL.boot.rotation.x = 0; P.legR.boot.rotation.x = 0;
      if (s.crouch) {
        P.legL.hip.rotation.x = -0.68; P.legR.hip.rotation.x = -0.48;
        P.legL.knee.rotation.x = 1.05; P.legR.knee.rotation.x = 1.15;
      }
    }

    // Arms (aiming, melee, Iron-Man swept stabilizer flight pose, or run swing)
    const aimX = -Math.PI / 2 + (s.aimPitch || 0) + 0.12;
    if (s.meleeT >= 0) {
      const m = s.meleeT;
      const sweep = Math.sin(m * Math.PI);
      P.armR.sh.rotation.x = lerp(-2.4, -0.4, m) + 0.2;
      P.armR.sh.rotation.z = lerp(0.9, -1.1, m) * (0.4 + 0.6 * sweep);
      P.armR.el.rotation.x = -0.5 + sweep * 0.4;
      P.armL.sh.rotation.x = 0.5 * sweep; P.armL.sh.rotation.z = 0.5;
    } else if (s.aiming || s.firing) {
      P.armR.sh.rotation.x = aimX + (s.firing ? Math.sin(t * 60) * 0.02 : 0);
      P.armR.sh.rotation.z = -0.1;
      P.armR.el.rotation.x = -0.08;
      P.armL.sh.rotation.x = hovering ? 0.35 : aimX * 0.8 + 0.28;
      P.armL.sh.rotation.z = hovering ? 0.42 : 0.48;
      P.armL.el.rotation.x = hovering ? -0.18 : -0.52;
    } else if (hovering || (air && jet)) {
      // Swept-back palm-stabilizer Iron-Man pose
      const k = Math.min(1, dt * 10);
      P.armR.sh.rotation.x = lerp(P.armR.sh.rotation.x, 0.38, k);
      P.armR.sh.rotation.z = lerp(P.armR.sh.rotation.z, -0.44, k);
      P.armR.el.rotation.x = lerp(P.armR.el.rotation.x, -0.22, k);
      P.armL.sh.rotation.x = lerp(P.armL.sh.rotation.x, 0.38, k);
      P.armL.sh.rotation.z = lerp(P.armL.sh.rotation.z, 0.44, k);
      P.armL.el.rotation.x = lerp(P.armL.el.rotation.x, -0.22, k);
    } else if (air) {
      const k = 0.04 + 0.2 * blend.air;
      P.armR.sh.rotation.x = lerp(P.armR.sh.rotation.x, -0.55, k);
      P.armR.sh.rotation.z = -0.42; P.armR.el.rotation.x = -0.35;
      P.armL.sh.rotation.x = lerp(P.armL.sh.rotation.x, -0.35, k);
      P.armL.sh.rotation.z = 0.42; P.armL.el.rotation.x = -0.35;
    } else {
      P.armR.sh.rotation.x = -swing * 0.65 - 0.14;
      P.armL.sh.rotation.x = swing * 0.65 - 0.14;
      P.armR.sh.rotation.z = -0.1; P.armL.sh.rotation.z = 0.1;
      P.armR.el.rotation.x = -0.5 - speedN * 0.28;
      P.armL.el.rotation.x = -0.32 - speedN * 0.22;
    }
    if (s.hurtT > 0) { P.armL.sh.rotation.x -= 0.7 * s.hurtT; P.armR.sh.rotation.x -= 0.55 * s.hurtT; }

    // Muzzle flash
    if (s.firing) flashT = 0.05;
    flashT = Math.max(0, flashT - dt);
    P.flash.visible = flashT > 0 && s.meleeT < 0;
    if (P.flash.visible) { const sc = 0.75 + Math.random() * 0.45; P.flash.scale.set(sc, sc, sc); }

    // Iron-Man boot thrusters & dorsal jet nozzles
    P.nozzleTips.forEach((n) => {
      n.material.emissiveIntensity = jet ? 3.2 + Math.random() * 1.4 : 0.7;
    });
    const thrustPow = hovering ? 1.0 + clamp(speedN * 0.35, 0, 0.55) : (s.dashing ? 1.35 : (s.jetting ? 0.95 : 0));
    P.bootThrusters.forEach((bt, idx) => {
      bt.root.visible = thrustPow > 0.05;
      if (bt.root.visible) {
        const flick = 0.85 + Math.random() * 0.32;
        const len = thrustPow * flick;
        bt.outer.scale.set(0.95 + Math.random() * 0.16, len, 0.95 + Math.random() * 0.16);
        bt.outer.position.y = -0.36 * len;
        bt.core.scale.set(0.92 + Math.random() * 0.18, len * 0.95, 0.92 + Math.random() * 0.18);
        bt.core.position.y = -0.24 * len * 0.95;
        bt.amber.scale.set(0.96 + Math.random() * 0.15, len * 0.9, 0.96 + Math.random() * 0.15);
        bt.amber.position.y = -0.17 * len * 0.9;
        // pulsing descending shock ring
        const ph = (t * 6.5 + idx * 0.5) % 1;
        bt.ring.position.y = -0.06 - ph * 0.55 * len;
        const rsc = 0.75 + ph * 0.95;
        bt.ring.scale.set(rsc, rsc, 1);
        bt.ring.material.opacity = (1 - ph) * 0.75;
        bt.soleGlow.material.emissiveIntensity = 3.6 + Math.random() * 1.2;
      } else {
        bt.soleGlow.material.emissiveIntensity = 0.6;
      }
    });
    // Palm repulsor stabilizer flares during hover/flight (suppress right palm when firing)
    P.palmFlames.forEach((pf, idx) => {
      const showPalm = hovering && !(idx === 1 && (s.aiming || s.firing));
      pf.visible = showPalm;
      if (showPalm) {
        const sc = 0.75 + Math.random() * 0.45;
        pf.scale.set(0.9, sc, 0.9);
        pf.position.y = -0.34 - 0.17 * sc;
      }
    });

    if (s.deadT >= 0) {
      root.rotation.x = -Math.min(1, s.deadT * 2.2) * Math.PI * 0.48;
      root.position.y = (s.baseY || 0) + Math.sin(Math.min(1, s.deadT * 2.2) * Math.PI * 0.5) * -0.1;
    } else root.rotation.x = 0;
  }
  return { group: root, parts: P, animate };
}
