// Unified input: keyboard + pointer-lock mouse + gamepad + touch.
const fin = (v, fb = 0) => (typeof v === 'number' && Number.isFinite(v)) ? v : fb;
// Game polls each frame: input.poll(dt) -> reads axes/flags -> input.postUpdate() clears edges.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.lookDX = 0; this.lookDY = 0;
    this.fireHeld = false; this.aimHeld = false; this.heavyHeld = false;
    this.moveX = 0; this.moveY = 0; // strafe right+, forward+
    this.sensitivity = 1; this.invertY = false;
    this.locked = false;
    this.isTouch = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
    this.padPrev = [];
    this.padFire = false; this.padAim = false; this.padHeavy = false; this.padJump = false;
    this._stick = { x: 0, y: 0, id: null };
    this._touchBtns = {};
    this._bindKeys(); this._bindMouse(); this._bindTouch();
  }
  _bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        if (e.code === 'Space') { this.pressed.add('jump'); e.preventDefault(); }
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.pressed.add('dash');
        if (e.code === 'KeyE') this.pressed.add('melee');
        if (e.code === 'KeyF') this.heavyHeld = true;
        if (e.code === 'KeyQ' || e.code === 'Tab') this.pressed.add('lock');
        if (e.code === 'Escape' || e.code === 'KeyP') this.pressed.add('pause');
        if (e.code === 'KeyM') this.pressed.add('mute');
        if (e.code === 'Enter' || e.code === 'KeyF2') this.pressed.add('confirm');
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyF') this.heavyHeld = false;
    });
    window.addEventListener('blur', () => {
      this.keys.clear(); this.fireHeld = false; this.aimHeld = false; this.heavyHeld = false;
      this._dragLook = false; this._stick.id = null; this._stick.x = 0; this._stick.y = 0;
      this._touchBtns = {}; this.padFire = false; this.padAim = false; this.padHeavy = false; this.padJump = false;
    });
  }
  _bindMouse() {
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) { this.fireHeld = false; this.aimHeld = false; }
    });
    window.addEventListener('mousemove', (e) => {
      const mx = fin(e.movementX), my = fin(e.movementY); // some touch browsers report undefined
      if (this.locked) {
        this.lookDX += mx * 0.0022 * this.sensitivity;
        this.lookDY += my * 0.0022 * this.sensitivity * (this.invertY ? -1 : 1);
      } else if (this._dragLook) {
        this.lookDX += mx * 0.0035 * this.sensitivity;
        this.lookDY += my * 0.0035 * this.sensitivity * (this.invertY ? -1 : 1);
      }
    });
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.fireHeld = true; if (!this.locked && !this.isTouch) this._dragLook = true; }
      if (e.button === 2) { this.aimHeld = true; this._dragLook = true; }
      if (e.button === 1) { this.pressed.add('lock'); e.preventDefault(); }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.fireHeld = false; this._dragLook = false; }
      if (e.button === 2) { this.aimHeld = false; this._dragLook = false; }
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  _bindTouch() {
    // virtual joystick
    const base = document.getElementById('stickBase');
    const knob = document.getElementById('stickKnob');
    if (base) {
      const R = 52;
      const setKnob = (dx, dy) => { if (knob) knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; };
      base.addEventListener('pointerdown', (e) => {
        this._stick.id = e.pointerId;
        try { base.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone: move/up still tracked */ }
        const r = base.getBoundingClientRect();
        this._stick.cx = r.left + r.width / 2; this._stick.cy = r.top + r.height / 2;
        e.preventDefault();
      });
      base.addEventListener('pointermove', (e) => {
        if (this._stick.id !== e.pointerId) return;
        let dx = e.clientX - this._stick.cx, dy = e.clientY - this._stick.cy;
        const len = Math.hypot(dx, dy);
        if (len > R) { dx *= R / len; dy *= R / len; }
        this._stick.x = dx / R; this._stick.y = dy / R;
        setKnob(dx, dy);
      });
      const end = (e) => { if (this._stick.id === e.pointerId) { this._stick.id = null; this._stick.x = 0; this._stick.y = 0; setKnob(0, 0); } };
      base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
      base.addEventListener('lostpointercapture', end);
    }
    // touch buttons (data-btn="fire|aim|jump|dash|melee|heavy|lock")
    document.querySelectorAll('[data-btn]').forEach((el) => {
      const name = el.dataset.btn;
      const down = (e) => {
        e.preventDefault(); el.classList.add('active');
        if (name === 'fire') this.fireHeld = true;
        else if (name === 'aim') { this._touchBtns.aim = !this._touchBtns.aim; if (this._touchBtns.aim) el.classList.add('toggled'); else el.classList.remove('toggled'); }
        else if (name === 'heavy') this.heavyHeld = true;
        else { this.pressed.add(name); if (name === 'jump') this._touchBtns.jump = true; }
      };
      const up = (e) => {
        e.preventDefault(); el.classList.remove('active');
        if (name === 'fire') this.fireHeld = false;
        if (name === 'heavy') this.heavyHeld = false;
        if (name === 'jump') this._touchBtns.jump = false;
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('lostpointercapture', up);
    });
    // Multi-touch camera drag: track its own touch identifier via changedTouches
    // so holding the left joystick or action buttons never hijacks camera aiming.
    let lookTouch = null;
    const isHudControl = (el) => !!(el && el.closest && el.closest('#stickBase, [data-btn], #btnPauseTouch'));
    this.canvas.addEventListener('touchstart', (e) => {
      if (lookTouch !== null) return;
      for (const t of e.changedTouches) {
        if (isHudControl(t.target)) continue;
        lookTouch = { x: t.clientX, y: t.clientY, id: t.identifier };
        break;
      }
    }, { passive: true });
    this.canvas.addEventListener('touchmove', (e) => {
      if (lookTouch === null) return;
      for (const t of e.changedTouches) {
        if (t.identifier === lookTouch.id) {
          this.lookDX += (t.clientX - lookTouch.x) * 0.0058 * this.sensitivity;
          this.lookDY += (t.clientY - lookTouch.y) * 0.0058 * this.sensitivity * (this.invertY ? -1 : 1);
          lookTouch.x = t.clientX; lookTouch.y = t.clientY;
          break;
        }
      }
    }, { passive: true });
    const endLook = (e) => {
      if (lookTouch === null) return;
      for (const t of e.changedTouches) {
        if (t.identifier === lookTouch.id) { lookTouch = null; break; }
      }
    };
    this.canvas.addEventListener('touchend', endLook, { passive: true });
    this.canvas.addEventListener('touchcancel', endLook, { passive: true });
  }
  requestLock() {
    if (this.isTouch) return;
    try { const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) { /* drag-look fallback */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  get aim() { return this.aimHeld || this.padAim || !!this._touchBtns.aim; }
  get jumpHeld() { return this.keys.has('Space') || !!this._touchBtns.jump || !!this.padJump; }
  get stickActive() { return Math.abs(this._stick.x) > 0.12 || Math.abs(this._stick.y) > 0.12; }
  poll(dt) {
    let x = 0, y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    // (Q = lock-on, E = melee; camera rotation is mouse / right-stick / touch drag)
    // stick
    const sx = fin(this._stick.x), sy = -fin(this._stick.y);
    if (sx * sx + sy * sy > 0.01) { x = sx; y = sy; }
    // gamepad
    let gp = null;
    try { const pads = navigator.getGamepads ? navigator.getGamepads() : []; gp = pads && [...pads].find((p) => p && p.connected); } catch (_) { gp = null; }
    if (gp) {
      const dz = (v) => { v = fin(v); return Math.abs(v) < 0.16 ? 0 : v; };
      const gx = dz(gp.axes[0] || 0), gy = dz(gp.axes[1] || 0);
      if (gx || gy) { x = gx; y = -gy; }
      this.lookDX += dz(gp.axes[2] || 0) * dt * 3.2 * this.sensitivity;
      this.lookDY += dz(gp.axes[3] || 0) * dt * 2.4 * this.sensitivity * (this.invertY ? -1 : 1);
      const B = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const edge = (i, name) => { if (B(i) && !this.padPrev[i]) this.pressed.add(name); this.padPrev[i] = B(i); };
      // Standard Xbox/Web Gamepad layout: A=jump/fly, B=dash, X=melee, Y=pulse tap, LB=lock, RB=pulse hold, LT=aim, RT=fire, Start=pause
      edge(0, 'jump'); edge(1, 'dash'); edge(2, 'melee'); edge(3, 'heavytap'); edge(4, 'lock'); edge(9, 'pause');
      this.padFire = B(7); this.padAim = B(6); this.padHeavy = B(5); this.padJump = B(0);
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    this.moveX = x; this.moveY = y;
    // keyboard camera arrows alt: Left/Right already strafe; use Z/X? skip.
  }
  postUpdate() {
    this.pressed.clear();
    this.lookDX = 0; this.lookDY = 0;
  }
}
