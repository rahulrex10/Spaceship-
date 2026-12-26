// Hero pilot "Verrin" v2 — original anime-inspired chunky design (spiky hair,
// determined face, orange bomber jacket, flowing scarf, comm headset, jetpack).
// Built from real-time 3D meshes with clearcoat paint materials; every joint is
// a pivot animated procedurally. Model forward is local +Z.
import * as T from 'three';
import { clamp, lerp } from './tuning.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PoseBlender } from './animation.js';

// Scratched-paint roughness texture: bright streaks = worn, rougher paint.
let _scratchTex = null;
function scratchTexture() {
  if (_scratchTex) return _scratchTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a8a8a8'; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, l = 4 + Math.random() * 28, a = Math.random() * Math.PI;
    ctx.strokeStyle = `rgba(232,232,232,${0.10 + Math.random() * 0.22})`;
    ctx.lineWidth = 0.7 + Math.random() * 1.1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  for (let i = 0; i < 36; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 8 + Math.random() * 26;
    const gr = ctx.createRadialGradient(x, y, 1, x, y, r);
    gr.addColorStop(0, 'rgba(220,220,220,0.16)'); gr.addColorStop(1, 'rgba(220,220,220,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  _scratchTex = new T.CanvasTexture(c);
  _scratchTex.wrapS = _scratchTex.wrapT = T.RepeatWrapping;
  return _scratchTex;
}
const paint = (c, rough = 0.42, metal = 0.15) =>
  new T.MeshPhysicalMaterial({ color: c, roughness: rough, roughnessMap: scratchTexture(), metalness: metal, clearcoat: 0.85, clearcoatRoughness: 0.32, flatShading: true });
const matte = (c, rough = 0.85) =>
  new T.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.05, flatShading: true });
const glow = (c, e, ei = 2.2) =>
  new T.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.1, flatShading: true, emissive: e, emissiveIntensity: ei });

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  // beveled edges catch rim light instead of flat-shaded corners (mesh detail)
  const m = new T.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.05, Math.min(w, h, d) * 0.22)), mat);
  m.position.set(x, y, z); m.castShadow = true; return m;
}
function cyl(r1, r2, h, mat, x = 0, y = 0, z = 0, seg = 10) {
  const m = new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; return m;
}
function sph(r, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new T.Mesh(new T.SphereGeometry(r, 14, 11), mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; return m;
}
function cone(r, h, mat, x = 0, y = 0, z = 0, seg = 8) {
  const m = new T.Mesh(new T.ConeGeometry(r, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; return m;
}
function grp(x = 0, y = 0, z = 0) { const g = new T.Group(); g.position.set(x, y, z); return g; }

export function buildHero() {
  const jacket = paint(0xe85d26, 0.45, 0.1);      // signal orange bomber
  const jacketDk = paint(0xc2441a, 0.5, 0.1);
  const navy = paint(0x24365e, 0.5, 0.3);
  const cream = matte(0xf2e8d5, 0.8);
  const gold = paint(0xf5a623, 0.32, 0.65);
  const teal = paint(0x14b8a6, 0.5, 0.15);
  const dark = matte(0x23262e, 0.7);
  const skin = matte(0xf2c49b, 0.62);
  const hairM = paint(0x2b3350, 0.55, 0.05);
  const hairTip = paint(0xff7b2f, 0.5, 0.05);
  const glowCyan = glow(0x0b2b33, 0x22d3ee, 2.4);
  const glowOrange = glow(0x331303, 0xff7b2f, 2.6);
  const eyeWhite = matte(0xffffff, 0.35);
  const eyeDark = matte(0x141824, 0.4);
  const bootM = paint(0xd84a2a, 0.5, 0.1);

  const root = new T.Group();
  const hips = grp(0, 0.96, 0); root.add(hips);
  hips.add(box(0.44, 0.24, 0.28, navy, 0, 0.02, 0));                  // pelvis (pants)
  hips.add(box(0.46, 0.1, 0.3, dark, 0, 0.13, 0));                    // belt
  hips.add(box(0.13, 0.09, 0.03, gold, 0, 0.13, 0.16));               // buckle
  hips.add(box(0.05, 0.04, 0.02, glowCyan, 0, 0.13, 0.18));

  const torso = grp(0, 0.1, 0); hips.add(torso);
  torso.add(box(0.54, 0.52, 0.32, jacket, 0, 0.27, 0));               // jacket body
  torso.add(box(0.34, 0.3, 0.04, cream, 0, 0.26, 0.17));              // shirt front
  const strap = box(0.12, 0.52, 0.035, navy, 0.02, 0.28, 0.18); strap.rotation.z = 0.62; torso.add(strap); // chest strap
  torso.add(box(0.56, 0.1, 0.34, jacketDk, 0, 0.05, 0));              // jacket hem
  torso.add(box(0.2, 0.07, 0.04, glowCyan, 0, 0.38, 0.18));           // chest light bar
  for (const s of [-1, 1]) torso.add(box(0.09, 0.16, 0.03, gold, s * 0.17, 0.12, 0.17)); // pockets trim
  const collarRing = new T.Mesh(new T.TorusGeometry(0.2, 0.055, 8, 16), teal); // scarf ring
  collarRing.rotation.x = Math.PI / 2; collarRing.position.set(0, 0.54, 0); collarRing.castShadow = true; torso.add(collarRing);

  // flowing scarf tail (animated in animate())
  const scarf1 = grp(0.05, 0.52, -0.17); torso.add(scarf1);
  scarf1.add(box(0.17, 0.34, 0.035, teal, 0, -0.15, 0));
  const scarf2 = grp(0, -0.3, 0); scarf1.add(scarf2);
  scarf2.add(box(0.15, 0.3, 0.03, paint(0x0e8f7d, 0.6, 0.05), 0, -0.13, 0));
  scarf2.add(box(0.15, 0.07, 0.035, gold, 0, -0.27, 0));

  // ------- head: face + spiky hair + headset -------
  const head = grp(0, 0.62, 0); torso.add(head);
  head.add(sph(0.255, skin, 0, 0.15, 0, 1, 1.06, 0.96));              // face
  head.add(box(0.3, 0.12, 0.16, skin, 0, -0.02, 0.09));               // jaw/chin
  for (const s of [-1, 1]) head.add(sph(0.07, skin, s * 0.24, 0.13, 0)); // ears
  // eyes: white + pupil + determined angled brows
  for (const s of [-1, 1]) {
    const ew = box(0.085, 0.065, 0.025, eyeWhite, s * 0.1, 0.17, 0.225); ew.rotation.y = -s * 0.28; head.add(ew);
    const pu = box(0.04, 0.05, 0.02, eyeDark, s * 0.103, 0.165, 0.24); pu.rotation.y = -s * 0.28; head.add(pu);
    const br = box(0.105, 0.028, 0.025, hairM, s * 0.105, 0.245, 0.225); br.rotation.set(0, -s * 0.28, -s * 0.38); head.add(br);
  }
  const mouth = box(0.075, 0.02, 0.02, eyeDark, 0.01, 0.015, 0.235); mouth.rotation.z = -0.12; head.add(mouth); // grin
  head.add(box(0.045, 0.06, 0.03, skin, 0, 0.1, 0.25));               // nose bridge hint
  // hair cap + spikes
  const cap = sph(0.275, hairM, 0, 0.26, -0.035, 1.04, 0.82, 1.02); head.add(cap);
  const spikes = [
    [0, 0.52, -0.02, 0, 0.34, 0, 0.24], [0.16, 0.48, -0.06, -0.5, 0.3, 0.3, 0.21],
    [-0.16, 0.48, -0.05, 0.5, 0.3, -0.3, 0.21], [0.1, 0.44, 0.14, -0.3, 0.35, 0.55, 0.18],
    [-0.1, 0.44, 0.13, 0.3, 0.35, -0.55, 0.18], [0, 0.47, -0.2, 0.1, 0.32, -0.25, 0.2],
    [0.05, 0.5, 0.17, -0.15, 0.5, 0.75, 0.13], // front cowlick (dyed tip below)
  ];
  spikes.forEach((sp, i) => {
    const c = cone(sp[6], sp[4], i === spikes.length - 1 ? hairTip : hairM, sp[0], sp[1], sp[2], 7);
    c.rotation.set(sp[5], 0, sp[3]);
    head.add(c);
  });
  for (const s of [-1, 1]) head.add(box(0.05, 0.16, 0.1, hairM, s * 0.235, 0.22, 0.1)); // sideburns
  // comm headset: band over hair, ear cups, mic boom, antenna
  const band = new T.Mesh(new T.TorusGeometry(0.285, 0.032, 7, 18, Math.PI), dark);
  band.position.set(0, 0.2, -0.01); band.rotation.x = 0.12; // ear-to-ear over the hair
  band.castShadow = true; head.add(band);
  for (const s of [-1, 1]) {
    const cup = cyl(0.085, 0.095, 0.07, navy, s * 0.265, 0.14, 0); cup.rotation.z = Math.PI / 2; head.add(cup);
    const padG = cyl(0.05, 0.05, 0.03, gold, s * 0.3, 0.14, 0); padG.rotation.z = Math.PI / 2; head.add(padG);
  }
  const micBoom = cyl(0.012, 0.012, 0.3, dark, 0.2, 0.04, 0.14); micBoom.rotation.set(0.9, 0, -0.9); head.add(micBoom);
  head.add(sph(0.028, glowCyan, 0.1, -0.01, 0.24));
  const ant = cyl(0.011, 0.011, 0.32, dark, -0.27, 0.36, -0.04); ant.rotation.z = 0.25; head.add(ant);
  head.add(sph(0.032, glowOrange, -0.31, 0.52, -0.04));

  // jetpack on back (-Z)
  const pack = grp(0, 0.3, -0.25); torso.add(pack);
  pack.add(box(0.4, 0.46, 0.18, navy, 0, 0, 0));
  pack.add(box(0.42, 0.12, 0.2, gold, 0, 0.2, 0));
  const nozzleTips = [];
  for (const s of [-1, 1]) {
    pack.add(cyl(0.07, 0.095, 0.3, gold, s * 0.12, 0.05, -0.04));
    const nz = cyl(0.045, 0.062, 0.1, glowOrange, s * 0.12, -0.14, -0.04);
    pack.add(nz); nozzleTips.push(nz);
    pack.add(box(0.11, 0.22, 0.05, glowCyan, s * 0.12, 0.1, -0.11));
    const winglet = box(0.06, 0.3, 0.22, jacket, s * 0.26, 0.22, -0.05); winglet.rotation.z = s * 0.35; pack.add(winglet);
  }

  function arm(side) {
    const sh = grp(side * 0.34, 0.46, 0); torso.add(sh);
    sh.add(box(0.23, 0.19, 0.25, gold, side * 0.04, 0.04, 0));          // chunky shoulder pad
    sh.add(box(0.25, 0.07, 0.27, navy, side * 0.04, -0.05, 0));
    sh.add(box(0.16, 0.3, 0.18, navy, 0, -0.2, 0));                    // sleeve
    const el = grp(0, -0.36, 0); sh.add(el);
    el.add(box(0.14, 0.28, 0.16, jacket, 0, -0.14, 0));                // forearm
    el.add(box(0.15, 0.12, 0.17, teal, 0, -0.26, 0));                  // cuff
    el.add(box(0.15, 0.13, 0.16, dark, 0, -0.36, 0.01));               // glove fist
    return { sh, el };
  }
  const armL = arm(-1), armR = arm(1);

  // chunky blaster in right hand, barrel along +Z
  const gun = grp(0, -0.36, 0.08); armR.el.add(gun);
  gun.add(box(0.13, 0.18, 0.46, navy, 0, 0.02, 0.12));
  gun.add(box(0.09, 0.1, 0.32, jacket, 0, 0.11, 0.16));
  const barrel = cyl(0.035, 0.045, 0.36, dark, 0, 0.05, 0.4); barrel.rotation.x = Math.PI / 2; gun.add(barrel);
  gun.add(box(0.06, 0.06, 0.1, glowCyan, 0, 0.05, 0.56));
  for (const s of [-1, 1]) gun.add(box(0.035, 0.07, 0.18, glowCyan, s * 0.08, 0.02, 0.14));
  gun.add(box(0.07, 0.12, 0.08, gold, 0, -0.1, 0.05));                 // grip block
  const muzzle = new T.Object3D(); muzzle.position.set(0, 0.05, 0.62); gun.add(muzzle);
  const flash = new T.Mesh(new T.ConeGeometry(0.12, 0.36, 8),
    new T.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
  flash.rotation.x = Math.PI / 2; flash.position.set(0, 0.05, 0.7); flash.visible = false; gun.add(flash);

  function leg(side) {
    const hip = grp(side * 0.15, -0.06, 0); hips.add(hip);
    hip.add(box(0.19, 0.4, 0.21, navy, 0, -0.19, 0));                  // thigh pants
    hip.add(box(0.2, 0.13, 0.22, jacketDk, 0, -0.08, 0));              // thigh pocket band
    const knee = grp(0, -0.42, 0); hip.add(knee);
    knee.add(box(0.16, 0.38, 0.18, navy, 0, -0.18, 0));                // shin
    knee.add(box(0.17, 0.1, 0.05, glowCyan, 0, -0.12, -0.1));          // heel light
    knee.add(box(0.18, 0.14, 0.28, bootM, 0, -0.42, 0.05));            // chunky boot
    knee.add(box(0.19, 0.05, 0.29, dark, 0, -0.5, 0.05));              // sole
    return { hip, knee };
  }
  const legL = leg(-1), legR = leg(1);

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const pose = new PoseBlender();
  const P = { hips, torso, head, armL, armR, legL, legR, gun, muzzle, flash, nozzleTips, pack, scarf1, scarf2, pose };
  let runPhase = Math.random() * 6, t = 0, flashT = 0;
  // state: {speed, grounded, vy, aiming, firing, meleeT(-1 idle), dashing, hurtT, deadT(-1 alive), jetting, aimPitch, crouch, landT}
  function animate(dt, s) {
    t += dt;
    const sp = s.speed || 0;
    const speedN = clamp(sp / 8, 0, 1.4);
    runPhase += dt * (4 + sp * 1.35);
    const grounded = s.grounded !== false;
    const air = !grounded;
    const landT = clamp(s.landT || 0, 0, 1);
    const turnLean = clamp(s.turnRate || 0, -3.5, 3.5); // steering-linked body roll
    // ozz-style blended locomotion layers (idle/run/air crossfade + attack env)
    const blend = pose.update(dt, { speedNorm: speedN, grounded, attacking: s.meleeT >= 0 });
    const swing = Math.sin(runPhase) * (0.22 + 0.62 * speedN) * (0.3 + 0.7 * blend.run);

    const bob = grounded ? Math.abs(Math.sin(runPhase)) * 0.09 * speedN * (0.25 + 0.75 * blend.run) : 0;
    const breathe = Math.sin(t * 2.1) * 0.012 * (1 - speedN) * (0.35 + 0.65 * blend.idle) * (1 - blend.air * 0.6);
    P.hips.position.y = 0.96 + bob + breathe - (s.crouch ? 0.22 : 0) - landT * 0.1;
    root.scale.set(1 + landT * 0.09, 1 - landT * 0.13, 1 + landT * 0.09); // landing squash
    let lean = 0.06 + speedN * 0.22 + (s.dashing ? 0.45 : 0);
    if (air) lean += clamp(-(s.vy || 0) * 0.012, -0.25, 0.35);
    if (s.deadT >= 0) lean = -0.2;
    P.torso.rotation.x = lean + (s.hurtT > 0 ? -0.35 * s.hurtT : 0);
    P.torso.rotation.y = (s.aiming ? -0.35 : 0) + Math.sin(runPhase) * 0.08 * speedN + (s.meleeT >= 0 ? Math.sin(s.meleeT * Math.PI) * -0.7 : 0);
    P.torso.rotation.z = Math.sin(runPhase) * 0.05 * speedN - turnLean * 0.05;

    P.head.rotation.x = (s.aimPitch || 0) * 0.5 - lean * 0.55 + (s.hurtT > 0 ? -0.3 * s.hurtT : 0);
    P.head.rotation.y = s.aiming ? 0.3 : Math.sin(t * 0.7) * 0.06 * (1 - speedN);

    // scarf flutter (lag + speed)
    const flutter = 0.45 + speedN * 0.7 + (s.jetting ? 0.5 : 0) + (air ? 0.3 : 0);
    P.scarf1.rotation.x = -flutter + Math.sin(t * 9) * 0.09 * (0.4 + speedN);
    P.scarf1.rotation.z = Math.sin(t * 7.3) * 0.12 * (0.3 + speedN) + Math.sin(runPhase) * 0.1 * speedN - turnLean * 0.07;
    P.scarf2.rotation.x = -0.35 - speedN * 0.4 + Math.sin(t * 11 + 1) * 0.14 * (0.4 + speedN);

    if (s.deadT >= 0) {
      P.legL.hip.rotation.x = 0.15; P.legR.hip.rotation.x = -0.1;
      P.legL.knee.rotation.x = 0.25; P.legR.knee.rotation.x = 0.4;
    } else if (air) {
      const airK = 0.04 + 0.22 * blend.air;
      P.legL.hip.rotation.x = lerp(P.legL.hip.rotation.x, -0.5, airK);
      P.legR.hip.rotation.x = lerp(P.legR.hip.rotation.x, 0.35, airK);
      P.legL.hip.rotation.z = 0.16; P.legR.hip.rotation.z = -0.16;
      P.legL.knee.rotation.x = lerp(P.legL.knee.rotation.x, 0.7, 0.2);
      P.legR.knee.rotation.x = lerp(P.legR.knee.rotation.x, 0.45, 0.2);
    } else {
      P.legL.hip.rotation.z = 0; P.legR.hip.rotation.z = 0;
      P.legL.hip.rotation.x = swing; P.legR.hip.rotation.x = -swing;
      P.legL.knee.rotation.x = Math.max(0.08, -Math.sin(runPhase - 0.6)) * (0.25 + 0.95 * speedN);
      P.legR.knee.rotation.x = Math.max(0.08, Math.sin(runPhase - 0.6)) * (0.25 + 0.95 * speedN);
      if (s.crouch) { P.legL.hip.rotation.x = -0.7; P.legR.hip.rotation.x = -0.5; P.legL.knee.rotation.x = 1.1; P.legR.knee.rotation.x = 1.2; }
    }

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
      P.armR.sh.rotation.z = -0.12;
      P.armR.el.rotation.x = -0.08;
      P.armL.sh.rotation.x = aimX * 0.82 + 0.25;
      P.armL.sh.rotation.z = 0.55; P.armL.el.rotation.x = -0.55;
    } else if (air) {
      P.armR.sh.rotation.x = lerp(P.armR.sh.rotation.x, -0.7, 0.04 + 0.2 * blend.air);
      P.armR.sh.rotation.z = -0.5; P.armR.el.rotation.x = -0.4;
      P.armL.sh.rotation.x = lerp(P.armL.sh.rotation.x, -0.4, 0.04 + 0.2 * blend.air);
      P.armL.sh.rotation.z = 0.5; P.armL.el.rotation.x = -0.4;
    } else {
      P.armR.sh.rotation.x = -swing * 0.7 - 0.15;
      P.armL.sh.rotation.x = swing * 0.7 - 0.15;
      P.armR.sh.rotation.z = -0.12; P.armL.sh.rotation.z = 0.12;
      P.armR.el.rotation.x = -0.55 - speedN * 0.3;
      P.armL.el.rotation.x = -0.35 - speedN * 0.25;
    }
    if (s.hurtT > 0) { P.armL.sh.rotation.x -= 0.8 * s.hurtT; P.armR.sh.rotation.x -= 0.6 * s.hurtT; }

    if (s.firing) flashT = 0.05;
    flashT = Math.max(0, flashT - dt);
    P.flash.visible = flashT > 0 && s.meleeT < 0;
    if (P.flash.visible) { const sc = 0.8 + Math.random() * 0.5; P.flash.scale.set(sc, sc, sc); }

    const jet = s.jetting || s.dashing;
    P.nozzleTips.forEach((n) => { n.material.emissiveIntensity = jet ? 3.2 + Math.random() * 1.5 : 1.1; });

    if (s.deadT >= 0) {
      root.rotation.x = -Math.min(1, s.deadT * 2.2) * Math.PI * 0.48;
      root.position.y = (s.baseY || 0) + Math.sin(Math.min(1, s.deadT * 2.2) * Math.PI * 0.5) * -0.1;
    } else root.rotation.x = 0;
  }
  return { group: root, parts: P, animate };
}
