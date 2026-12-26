// Stylized cel-shaded cartoon enemy models with warm-charcoal ink outlines.
// Forward is local +Z for every model.
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as T from 'three';
import { clamp } from './tuning.js';
import { toonMat, addOutline } from './toon.js';

const toon = (c, rim = 0.26, rimCol = 0xffdfc2) => toonMat(c, { rim, rimColor: rimCol });
const toonSoft = (c, rim = 0.18) => toonMat(c, { soft: true, rim, rimColor: 0xffd6b2 });
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(0.09, Math.min(w, h, d) * 0.28)), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
function cyl(r1, r2, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  const m = new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
function grp(x = 0, y = 0, z = 0) { const g = new T.Group(); g.position.set(x, y, z); return g; }

const gunmetal = toon(0x526486, 0.34, 0xbfe2ff);
const darkmetal = toon(0x2d3344, 0.26, 0xa8c6f0);
const bone = toonSoft(0xf2e6cc, 0.22);
const rust = toon(0xd66a32, 0.32, 0xffd0a0);
const dangerRed = toon(0xd83b36, 0.38, 0xffa694);
const goldM = toon(0xf2b244, 0.44, 0xfff0b8);
const eyeMat = () => new T.MeshStandardMaterial({ color: 0x3b0808, roughness: 0.2, metalness: 0.1, emissive: 0xff3b2a, emissiveIntensity: 2.1 });
const coreMat = () => new T.MeshStandardMaterial({ color: 0x361404, roughness: 0.2, metalness: 0.1, emissive: 0xffa838, emissiveIntensity: 2.2 });

// ---------- Patrol Drone: smooth rounded spiky hover-bot (concept prop style!) ----------
export function buildDrone() {
  const root = new T.Group();
  const body = grp(0, 0, 0); root.add(body);
  // Smooth rounded armored sphere hull
  const shell = new T.Mesh(new T.SphereGeometry(0.52, 22, 16), gunmetal);
  shell.scale.set(1.12, 0.88, 1.0); shell.castShadow = true; body.add(shell);
  // Equatorial bronze collar band
  const band = new T.Mesh(new T.TorusGeometry(0.53, 0.055, 10, 26), darkmetal);
  band.rotation.x = Math.PI / 2; body.add(band);
  // Top armor cap
  body.add(box(0.68, 0.22, 0.52, darkmetal, 0, 0.34, 0));
  // Spiky crimson accent fins (inspired by concept art red hover-mines)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    const spike = new T.Mesh(new T.ConeGeometry(0.085, 0.28, 12), dangerRed);
    spike.position.set(Math.cos(a) * 0.56, 0.08, Math.sin(a) * 0.52);
    spike.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
    spike.castShadow = true; body.add(spike);
  }
  // Expressive glowing crimson optic eye with brass bezel
  const bezel = new T.Mesh(new T.TorusGeometry(0.24, 0.04, 10, 22), goldM);
  bezel.position.set(0, 0.02, 0.44); body.add(bezel);
  const eye = new T.Mesh(new T.SphereGeometry(0.21, 18, 14), eyeMat());
  eye.position.set(0, 0.02, 0.42); eye.scale.set(1, 0.9, 0.65); body.add(eye);
  // Blaster chin barrel
  body.add(cyl(0.1, 0.125, 0.16, darkmetal, 0, -0.09, 0.50));
  const barrel = cyl(0.036, 0.046, 0.36, darkmetal, 0, -0.1, 0.62); barrel.rotation.x = Math.PI / 2; body.add(barrel);
  const muzzle = new T.Object3D(); muzzle.position.set(0, -0.1, 0.82); body.add(muzzle);
  const rotors = [];
  for (const s of [-1, 1]) {
    body.add(box(0.28, 0.14, 0.28, darkmetal, s * 0.68, 0.18, 0));
    const r = grp(s * 0.68, 0.3, 0); body.add(r);
    for (let i = 0; i < 3; i++) { const b = box(0.62, 0.035, 0.11, rust); b.rotation.y = i * Math.PI / 3; r.add(b); }
    rotors.push(r);
    const pod = cyl(0.09, 0.115, 0.32, rust, s * 0.54, -0.25, -0.1); pod.rotation.x = Math.PI / 2; body.add(pod);
  }
  body.add(cyl(0.018, 0.018, 0.4, darkmetal, 0.25, 0.55, -0.2));
  const tip = new T.Mesh(new T.SphereGeometry(0.055, 12, 10), eye.material.clone());
  tip.material.emissiveIntensity = 1.6; tip.position.set(0.25, 0.77, -0.2); body.add(tip);
  addOutline(root, 0.022, 0x1b1628);
  const P = { body, eye, muzzle, rotors, core: eye };
  let t = 0;
  function animate(dt, s) {
    t += dt;
    rotors.forEach((r, i) => { r.rotation.y += dt * (i ? -38 : 38); });
    body.position.y = Math.sin(t * 5.2) * 0.08;
    body.rotation.x = clamp((s.vy || 0) * -0.04, -0.3, 0.3) + (s.velF || 0) * 0.03;
    body.rotation.z = clamp(-(s.velR || 0) * 0.05, -0.4, 0.4);
    eye.material.emissiveIntensity = s.charging ? 3.8 : 1.9 + Math.sin(t * 6) * 0.35;
    if (s.hurtT > 0) body.rotation.z += Math.sin(t * 40) * 0.12 * s.hurtT;
    if (s.deadT >= 0) { root.rotation.x = -s.deadT * 2; body.position.y = -s.deadT * 1.2; }
  }
  return { group: root, parts: P, animate };
}

// ---------- Rift Walker: smooth cartoon armored quadruped ----------
export function buildWalker() {
  const root = new T.Group();
  const body = grp(0, 1.55, 0); root.add(body);
  const hull = box(0.98, 0.62, 1.72, gunmetal, 0, 0.1, 0); body.add(hull);
  body.add(box(1.06, 0.22, 0.85, rust, 0, 0.42, 0.18));
  const core = new T.Mesh(new T.OctahedronGeometry(0.28, 1), coreMat());
  core.position.set(0, 0.66, 0.1); core.castShadow = true; body.add(core);
  const coreHalo = new T.Mesh(new T.TorusGeometry(0.38, 0.04, 10, 22), goldM);
  coreHalo.rotation.x = Math.PI / 2; coreHalo.position.set(0, 0.66, 0.1); body.add(coreHalo);
  // head
  const head = grp(0, 0.05, 0.96); body.add(head);
  head.add(box(0.58, 0.44, 0.62, darkmetal, 0, 0, 0.15));
  const eye = new T.Mesh(new T.SphereGeometry(0.15, 16, 12), eyeMat());
  eye.position.set(0, 0.08, 0.46); eye.scale.set(1.4, 0.62, 0.6); head.add(eye);
  for (const s of [-1, 1]) {
    const horn = cyl(0.015, 0.072, 0.52, bone, s * 0.3, 0.28, 0.05, 12); horn.rotation.z = s * -0.7; horn.rotation.x = -0.4; head.add(horn);
    const jaw = box(0.09, 0.09, 0.42, bone, s * 0.22, -0.24, 0.3); jaw.rotation.x = 0.25; head.add(jaw);
  }
  const muzzle = new T.Object3D(); muzzle.position.set(0, -0.05, 0.56); head.add(muzzle);
  // tail cannon
  const tail = grp(0, 0.35, -0.85); body.add(tail);
  const tb = cyl(0.055, 0.095, 0.82, darkmetal, 0, 0.18, -0.3);
  tb.rotation.x = Math.PI / 2 - 0.5; tail.add(tb);
  // legs: hip pivots, two smooth segments
  const legs = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const hip = grp(sx * 0.42, -0.15, sz * 0.6); body.add(hip);
    hip.add(box(0.22, 0.62, 0.25, darkmetal, sx * 0.08, -0.3, 0));
    const knee = grp(sx * 0.12, -0.6, 0); hip.add(knee);
    knee.add(box(0.17, 0.6, 0.18, gunmetal, 0, -0.28, 0));
    knee.add(box(0.24, 0.12, 0.34, rust, 0, -0.6, 0.08));
    legs.push({ hip, knee, phase: (sx < 0 ? 0 : Math.PI) + (sz < 0 ? Math.PI : 0) });
  }
  addOutline(root, 0.024, 0x1b1628);
  const P = { body, head, core, muzzle, eye, legs };
  let t = 0, walk = 0;
  function animate(dt, s) {
    t += dt;
    const sp = s.speed || 0;
    walk += dt * (2.2 + sp * 1.6);
    const amp = clamp(sp / 3.4, 0, 1) * 0.55;
    legs.forEach((L) => {
      L.hip.rotation.x = Math.sin(walk + L.phase) * amp;
      L.knee.rotation.x = Math.max(0, Math.sin(walk + L.phase + 1.1)) * amp * 0.9 + 0.12;
    });
    body.position.y = 1.55 + Math.abs(Math.sin(walk)) * 0.07 * (amp > 0.05 ? 1 : 0) + Math.sin(t * 2) * 0.02;
    body.rotation.x = (s.aimPitch || 0) * 0.6 + amp * 0.05;
    head.rotation.x = (s.aimPitch || 0) * 0.8 + Math.sin(t * 1.7) * 0.05;
    core.rotation.y += dt * 2.4; core.rotation.x += dt * 0.7;
    coreHalo.rotation.z += dt * 1.8;
    core.material.emissiveIntensity = s.charging ? 4.2 : 2.1 + Math.sin(t * 4) * 0.4;
    if (s.hurtT > 0) body.rotation.z = Math.sin(t * 35) * 0.08 * s.hurtT;
    if (s.lungeT > 0) { body.rotation.x = -0.35 * s.lungeT; head.rotation.x = 0.5 * s.lungeT; }
    if (s.deadT >= 0) { root.rotation.x = Math.min(1, s.deadT * 2) * 0.9; }
  }
  return { group: root, parts: P, animate };
}

// ---------- Sentry Turret: clean cartoon twin-cannon defense pylon ----------
export function buildTurret() {
  const root = new T.Group();
  root.add(cyl(0.56, 0.76, 0.5, darkmetal, 0, 0.25, 0, 18));
  root.add(cyl(0.32, 0.42, 1.0, gunmetal, 0, 0.95, 0, 16));
  const collar = new T.Mesh(new T.TorusGeometry(0.46, 0.06, 10, 22), goldM);
  collar.rotation.x = Math.PI / 2; collar.position.y = 1.4; root.add(collar);
  const head = grp(0, 1.55, 0); root.add(head);
  head.add(box(0.66, 0.48, 0.66, gunmetal, 0, 0, 0));
  const eye = new T.Mesh(new T.SphereGeometry(0.16, 16, 12), eyeMat());
  eye.position.set(0, 0.05, 0.34); eye.scale.set(1.25, 0.72, 0.55); head.add(eye);
  const muzzles = [];
  for (const s of [-1, 1]) {
    const b = cyl(0.038, 0.055, 0.58, darkmetal, s * 0.17, -0.05, 0.46); b.rotation.x = Math.PI / 2; head.add(b);
    const mz = new T.Object3D(); mz.position.set(s * 0.17, -0.05, 0.76); head.add(mz); muzzles.push(mz);
    head.add(cyl(0.065, 0.085, 0.32, rust, s * 0.35, 0.1, -0.2));
  }
  addOutline(root, 0.022, 0x1b1628);
  const P = { head, eye, muzzle: muzzles[0], muzzles, core: eye };
  let t = 0;
  function animate(dt, s) {
    t += dt;
    head.rotation.y = s.yaw || 0;
    head.rotation.x = s.pitch || 0;
    eye.material.emissiveIntensity = s.charging ? 4.4 : 2.0 + Math.sin(t * 5) * 0.3;
    if (s.hurtT > 0) head.rotation.z = Math.sin(t * 40) * 0.1 * s.hurtT;
    if (s.deadT >= 0) head.rotation.x = -Math.min(1, s.deadT * 1.5) * 1.2;
  }
  return { group: root, parts: P, animate };
}

// ---------- Warden Brute / Boss golem ----------
export function buildBrute(boss = false) {
  const S = boss ? 1.28 : 1.0;
  const root = new T.Group(); root.scale.setScalar(S);
  const hips = grp(0, 2.1, 0); root.add(hips);
  hips.add(box(1.15, 0.62, 0.8, rust, 0, 0, 0));
  hips.add(box(1.25, 0.24, 0.9, darkmetal, 0, 0.34, 0));
  const torso = grp(0, 0.3, 0); hips.add(torso);
  torso.add(box(1.72, 1.38, 1.06, gunmetal, 0, 0.72, 0));
  torso.add(box(1.88, 0.42, 1.18, darkmetal, 0, 1.3, 0));
  const core = new T.Mesh(new T.OctahedronGeometry(0.42, 1), coreMat());
  core.position.set(0, 0.78, 0.58); core.castShadow = true; torso.add(core);
  torso.add(box(0.52, 0.18, 0.08, bone, 0, 0.35, 0.55));
  for (let i = 0; i < 4; i++) {
    const sp = cyl(0.02, 0.13, 0.7, bone, 0, 1.15 - i * 0.28, -0.62, 12);
    sp.rotation.x = -0.7; torso.add(sp);
  }
  const head = grp(0, 1.62, 0.08); torso.add(head);
  head.add(box(0.64, 0.56, 0.62, darkmetal, 0, 0.1, 0));
  const eyeL = new T.Mesh(new T.SphereGeometry(0.095, 14, 10), eyeMat()); eyeL.position.set(-0.16, 0.14, 0.31); head.add(eyeL);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.16; head.add(eyeR);
  const ring = new T.Mesh(new T.TorusGeometry(0.58, 0.075, 12, 28, Math.PI * 1.55), boss ? goldM : bone);
  ring.position.set(0, 0.28, -0.05); ring.rotation.z = boss ? 0.4 : 2.4; ring.castShadow = true; head.add(ring);
  for (const s of [-1, 1]) { const h = cyl(0.015, 0.105, 0.64, bone, s * 0.42, 0.42, 0, 12); h.rotation.z = s * -0.85; head.add(h); }
  head.add(box(0.42, 0.14, 0.16, bone, 0, -0.16, 0.28));
  function arm(side) {
    const sh = grp(side * 1.02, 1.28, 0); torso.add(sh);
    sh.add(box(0.54, 0.62, 0.6, rust, side * 0.1, -0.2, 0));
    sh.add(box(0.46, 0.95, 0.5, gunmetal, side * 0.16, -0.85, 0));
    const el = grp(side * 0.2, -1.38, 0); sh.add(el);
    el.add(box(0.42, 0.85, 0.46, darkmetal, 0, -0.4, 0));
    el.add(box(0.54, 0.38, 0.58, rust, 0, -0.92, 0.04));
    return { sh, el };
  }
  const armL = arm(-1), armR = arm(1);
  let cannon = null, muzzle = null;
  if (boss) {
    cannon = grp(0, -0.9, 0.2); armR.el.add(cannon);
    cannon.add(box(0.32, 0.32, 0.9, darkmetal, 0, 0, 0.3));
    const cb = cyl(0.09, 0.125, 0.82, gunmetal, 0, 0.05, 0.85); cb.rotation.x = Math.PI / 2; cannon.add(cb);
    const glow = new T.Mesh(new T.SphereGeometry(0.12, 12, 10), coreMat()); glow.position.set(0, 0.05, 1.22); cannon.add(glow);
    muzzle = new T.Object3D(); muzzle.position.set(0, 0.05, 1.3); cannon.add(muzzle);
  }
  function leg(side) {
    const hip = grp(side * 0.42, -0.25, 0); hips.add(hip);
    hip.add(box(0.52, 0.85, 0.56, gunmetal, 0, -0.42, 0));
    const knee = grp(0, -0.9, 0); hip.add(knee);
    knee.add(box(0.44, 0.8, 0.48, darkmetal, 0, -0.4, 0));
    knee.add(box(0.52, 0.24, 0.74, rust, 0, -0.85, 0.14));
    return { hip, knee };
  }
  const legL = leg(-1), legR = leg(1);
  addOutline(root, 0.028, 0x1b1628);
  const P = { hips, torso, head, armL, armR, legL, legR, core, muzzle: muzzle || armR.el, cannon };
  let t = 0, walk = 0;
  function animate(dt, s) {
    t += dt;
    const sp = s.speed || 0;
    walk += dt * (1.6 + sp * 1.1);
    const amp = clamp(sp / 2.6, 0, 1) * 0.5;
    legL.hip.rotation.x = Math.sin(walk) * amp; legR.hip.rotation.x = -Math.sin(walk) * amp;
    legL.knee.rotation.x = Math.max(0, -Math.sin(walk - 0.5)) * amp * 0.8 + 0.08;
    legR.knee.rotation.x = Math.max(0, Math.sin(walk - 0.5)) * amp * 0.8 + 0.08;
    hips.position.y = 2.1 + Math.abs(Math.sin(walk)) * 0.1 * (amp > 0.05 ? 1 : 0) + Math.sin(t * 1.4) * 0.03;
    torso.rotation.x = 0.08 + amp * 0.18;
    torso.rotation.y = Math.sin(walk) * 0.1 * amp;
    head.rotation.x = 0.12 + (s.attack === 'slam' ? -0.3 : 0);
    armL.sh.rotation.x = -Math.sin(walk) * amp * 0.7 + 0.12;
    armR.sh.rotation.x = Math.sin(walk) * amp * 0.7 + 0.12;
    armL.sh.rotation.z = 0.22; armR.sh.rotation.z = -0.22;
    armL.el.rotation.x = -0.25; armR.el.rotation.x = -0.25;
    if (s.attack === 'slam' && s.attackT >= 0) {
      const a = s.attackT;
      const raise = a < 0.55 ? (a / 0.55) : 1 - ((a - 0.55) / 0.45);
      const up = -2.5 * raise * raise;
      armL.sh.rotation.x = up; armR.sh.rotation.x = up;
      armL.el.rotation.x = -0.6 * raise; armR.el.rotation.x = -0.6 * raise;
      torso.rotation.x += raise * 0.35;
      hips.position.y -= raise * 0.25;
    } else if (s.attack === 'charge') {
      torso.rotation.x += 0.4; armL.sh.rotation.x = -0.8; armR.sh.rotation.x = -0.8;
      armL.el.rotation.x = -1.1; armR.el.rotation.x = -1.1;
    } else if (s.attack === 'shoot' && boss) {
      armR.sh.rotation.x = -1.5; armR.el.rotation.x = -0.15; armR.sh.rotation.z = -0.1;
      torso.rotation.y = -0.25;
    }
    core.rotation.y += dt * (s.charging ? 6 : 1.6);
    core.material.emissiveIntensity = s.charging ? 4.4 : (s.enraged ? 3.2 : 2.1) + Math.sin(t * 3.4) * 0.4;
    if (s.hurtT > 0) { torso.rotation.z = Math.sin(t * 30) * 0.05 * s.hurtT; head.rotation.x -= 0.25 * s.hurtT; }
    if (s.deadT >= 0) {
      const k = Math.min(1, s.deadT * 1.4);
      root.rotation.x = k * 1.35; hips.position.y = 2.1 - k * 1.4;
      armL.sh.rotation.z = 0.9 * k; armR.sh.rotation.z = -0.9 * k;
    } else root.rotation.x = 0;
    void muzzle;
  }
  return { group: root, parts: P, animate, scale: S };
}

