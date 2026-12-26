// Jolt-style rigid-body-lite for debris/props: semi-implicit Euler with
// substeps, gravity, ground-plane restitution + friction, and sleep — the
// same solver shape AAA engines use, tuned for pooled voxel chunks.
// Pure math (no three.js) so it is unit-testable in Node.

export const GRAVITY = -22;

const fin = (v, fb = 0) => (typeof v === 'number' && Number.isFinite(v)) ? v : fb;
const MAX_VEL = 80; // CCD-lite: cap speeds so fast debris can't tunnel/explode the solver

export function makeBody(x, y, z, {
  vx = 0, vy = 0, vz = 0, radius = 0.2,
  restitution = 0.35, friction = 2.4, gravity = GRAVITY,
} = {}) {
  return {
    x: fin(x), y: fin(y), z: fin(z),
    vx: fin(vx), vy: fin(vy), vz: fin(vz),
    radius: Math.max(0.01, Math.min(5, fin(radius, 0.2))),
    restitution: Math.max(0, Math.min(1, fin(restitution, 0.35))),
    friction: Math.max(0, fin(friction, 2.4)),
    gravity: fin(gravity, GRAVITY),
    grounded: false, asleep: false,
  };
}

export function bodySpeed(b) { return Math.hypot(b.vx, b.vy, b.vz); }

export function wakeBody(b) { b.asleep = false; return b; }

// Advance one body against the ground plane floorY. Substeps keep fast
// debris from tunneling through the floor at low frame rates.
export function stepBody(b, dt, floorY = 0) {
  if (!b || b.asleep) return b;
  dt = Math.max(0, Math.min(0.05, fin(dt))); floorY = fin(floorY);
  if (!(dt > 0)) return b;
  // Heal poisoned state in place rather than propagating NaN forever.
  b.x = fin(b.x); b.y = fin(b.y); b.z = fin(b.z);
  b.vx = Math.max(-MAX_VEL, Math.min(MAX_VEL, fin(b.vx)));
  b.vy = Math.max(-MAX_VEL, Math.min(MAX_VEL, fin(b.vy)));
  b.vz = Math.max(-MAX_VEL, Math.min(MAX_VEL, fin(b.vz)));
  b.radius = Math.max(0.01, Math.min(5, fin(b.radius, 0.2)));
  b.restitution = Math.max(0, Math.min(1, fin(b.restitution, 0.35)));
  b.friction = Math.max(0, fin(b.friction, 2.4));
  b.gravity = fin(b.gravity, GRAVITY);
  const steps = Math.max(1, Math.min(8, Math.ceil(dt / 0.008)));
  const h = dt / steps;
  for (let s = 0; s < steps; s++) {
    b.vy += b.gravity * h;
    b.vx = Math.max(-MAX_VEL, Math.min(MAX_VEL, b.vx));
    b.vy = Math.max(-MAX_VEL, Math.min(MAX_VEL, b.vy));
    b.vz = Math.max(-MAX_VEL, Math.min(MAX_VEL, b.vz));
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    const rest = floorY + b.radius;
    if (b.y <= rest) {
      b.y = rest;
      if (Math.abs(b.vy) > 0.9) b.vy = -b.vy * b.restitution;
      else b.vy = 0;
      b.grounded = true;
      const fr = Math.exp(-b.friction * h);
      b.vx *= fr; b.vz *= fr;
      if (bodySpeed(b) < 0.18) { b.vx = 0; b.vz = 0; b.vy = 0; b.asleep = true; break; }
    } else {
      b.grounded = false;
    }
  }
  return b;
}
