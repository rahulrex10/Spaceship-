// ozz-animation-style pose blending for the procedural hero rig: locomotion
// layers (idle / run / air) crossfade with exponential damping at different
// rates (air snappier than run), plus a one-shot attack envelope layered on
// top. Pure JS — the hero reads weights each frame and drives joint angles.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class PoseBlender {
  constructor() {
    this.weights = { idle: 1, run: 0, air: 0, attack: 0 };
    this._attackT = 0;      // progress 0..1 while an attack is playing
    this._attackDur = 0.38;
    this._attacking = false;
  }

  triggerAttack(dur = 0.38) {
    this._attacking = true;
    this._attackT = 0;
    this._attackDur = Math.max(0.05, dur);
  }

  // input: { speedNorm (0..~1.4), grounded, vy, attacking }
  update(dt, { speedNorm = 0, grounded = true, attacking = false } = {}) {
    const w = this.weights;
    const runT = grounded ? clamp01(speedNorm * 1.35) : 0;
    const idleT = grounded ? 1 - runT : 0;
    const airT = grounded ? 0 : 1;
    const kRun = 1 - Math.exp(-9 * Math.max(dt, 0));
    const kAir = 1 - Math.exp(-14 * Math.max(dt, 0));
    w.run += (runT - w.run) * kRun;
    w.idle += (idleT - w.idle) * kRun;
    w.air += (airT - w.air) * kAir;
    const sum = w.idle + w.run + w.air || 1;
    w.idle /= sum; w.run /= sum; w.air /= sum;

    if (attacking && !this._attacking) this.triggerAttack();
    if (this._attacking) {
      this._attackT += dt / this._attackDur;
      if (this._attackT >= 1) { this._attacking = false; w.attack = 0; }
      else w.attack = Math.sin(Math.PI * this._attackT);
    } else if (!attacking) {
      w.attack = 0;
    }
    return w;
  }
}
