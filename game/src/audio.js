// Procedural WebAudio SFX + synth music. No audio assets (keeps the APK lean).
// Stem recipes ported from Peter Gostev's Night Shift (MIT, petergpt/cpp-3d-styles):
// firing-pulse engine wavetable, speed-tracking tire bands, modal impacts,
// front/rear-axle rumble timing, descending-whistle screech.
export function firingPulse(u) {
  const smooth01 = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
  const port = (t, rise, decay) => {
    t -= Math.floor(t);
    return (Math.exp(-t / decay) - Math.exp(-t / rise)) * smooth01((1 - t) / 0.19);
  };
  return 1.47 * port(u, 0.014, 0.119) - 0.31 * port(u - 0.196, 0.041, 0.165) + 0.095 * port(u - 0.31, 0.018, 0.085);
}
export class GameAudio {
  constructor() {
    this.ctx = null; this.master = null; this.sfxGain = null; this.musicGain = null;
    this.volume = 0.8; this.musicVol = 0.5; this.muted = false;
    this.musicTimer = null; this.step = 0; this.nextStepTime = 0; this.mood = 0; this.playing = false;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.9; this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.musicVol; this.musicGain.connect(this.master);
    // gentle limiter-ish compressor so stacked explosions don't clip harshly
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 6;
    this.sfxGain.disconnect(); this.sfxGain.connect(this.comp); this.comp.connect(this.master);
    // Night Shift stems: engine / surface buses into the same glue compressor.
    this.engineBus = this.ctx.createGain(); this.engineBus.connect(this.comp);
    this.surfaceBus = this.ctx.createGain(); this.surfaceBus.connect(this.comp);
    this.stemGains = { engine: 1, surface: 1, sfx: 1 };
    this._buildStemLoops();
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = this.muted ? 0 : v; }
  setMusicVolume(v) { this.musicVol = v; if (this.musicGain) this.musicGain.gain.value = v; }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : this.volume; }

  _osc(type, f0, f1, dur, vol, when = 0, dest) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  }
  _noise(dur, vol, filterFreq, type = 'lowpass', when = 0, sweepTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(filterFreq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(t); src.stop(t + dur + 0.02);
  }
  sfx(name, opt = {}) {
    if (!this.ctx || this.muted) return;
    const v = opt.v ?? 1;
    switch (name) {
      case 'shoot': this._osc('square', 880 + Math.random() * 120, 220, 0.09, 0.12 * v); this._osc('sawtooth', 1500, 500, 0.05, 0.05 * v); break;
      case 'enemyShoot': this._osc('sawtooth', 420, 140, 0.12, 0.07 * v); break;
      case 'hit': this._noise(0.05, 0.12 * v, 3200, 'highpass'); this._osc('square', 900, 700, 0.04, 0.06 * v); break;
      case 'kill': this._noise(0.28, 0.3 * v, 2400, 'lowpass', 0, 180); this._osc('sine', 220, 40, 0.28, 0.35 * v); break;
      case 'explosion': this._noise(0.6, 0.55 * v, 3000, 'lowpass', 0, 90); this._osc('sine', 160, 32, 0.55, 0.6 * v); this._noise(0.18, 0.2 * v, 6000, 'highpass'); break;
      case 'heavy': this._osc('sawtooth', 180, 1600, 0.35, 0.1 * v); break;
      case 'heavyFire': this._osc('sine', 300, 60, 0.3, 0.5 * v); this._noise(0.25, 0.3 * v, 1800, 'lowpass', 0, 200); break;
      case 'melee': this._noise(0.12, 0.22 * v, 1200, 'bandpass'); this._osc('triangle', 500, 900, 0.1, 0.12 * v); break;
      case 'jump': this._noise(0.14, 0.1 * v, 900, 'bandpass', 0, 2400); break;
      case 'jet': this._noise(0.22, 0.16 * v, 500, 'bandpass', 0, 1800); break;
      case 'dash': this._noise(0.2, 0.18 * v, 700, 'bandpass', 0, 3200); break;
      case 'land': this._noise(0.08, 0.14 * v, 400); this.impact(0.5 * v); break;
      case 'hurt': this._osc('sawtooth', 200, 90, 0.16, 0.28 * v); this._noise(0.1, 0.15 * v, 800); break;
      case 'pickup': [660, 880, 1320].forEach((f, i) => this._osc('sine', f, f, 0.12, 0.12 * v, i * 0.05)); break;
      case 'credit': this._osc('sine', 1240, 1560, 0.07, 0.08 * v); break;
      case 'lock': this._osc('square', 1560, 1560, 0.05, 0.08 * v); break;
      case 'ui': this._osc('square', 700, 700, 0.05, 0.07 * v); break;
      case 'uiBack': this._osc('square', 440, 380, 0.06, 0.07 * v); break;
      case 'wave': [523, 659, 784].forEach((f, i) => this._osc('triangle', f, f, 0.22, 0.14 * v, i * 0.09)); break;
      case 'boss': [98, 98, 147, 98].forEach((f, i) => this._osc('sawtooth', f, f * 0.97, 0.3, 0.2 * v, i * 0.16)); break;
      case 'slam': this._osc('sine', 120, 30, 0.4, 0.55 * v); this._noise(0.3, 0.3 * v, 600, 'lowpass', 0, 100); this.impact(1.1 * v, { metal: true }); break;
      case 'victory': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this._osc('triangle', f, f, 0.3, 0.16 * v, i * 0.13)); break;
      case 'defeat': [392, 349, 311, 261].forEach((f, i) => this._osc('triangle', f, f, 0.35, 0.15 * v, i * 0.16)); break;
      case 'overheat': this._osc('square', 300, 120, 0.25, 0.14 * v); break;
      case 'step': this._noise(0.04, 0.05 * v, 500); break;
    }
  }
  // ---------- Night Shift stems: engine / surface / foley ----------
  _noiseBuffer(sec = 2) {
    if (this._noiseBuf) return this._noiseBuf;
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
    return buf;
  }
  _loopNoise() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(); src.loop = true;
    return src;
  }
  _band(type, freq, q, dest, gain0 = 0) {
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = gain0;
    f.connect(g); g.connect(dest);
    return { f, g };
  }
  _buildStemLoops() {
    const ctx = this.ctx;
    // ENGINE (jetpack): firing-pulse wavetable loop -> tanh bark -> lowpass.
    // Two firings per shaft turn, like his twin-cam pulse table.
    const N = 2048;
    const eBuf = ctx.createBuffer(1, N, ctx.sampleRate);
    const ed = eBuf.getChannelData(0);
    for (let i = 0; i < N; i++) ed[i] = firingPulse(i / N) * 0.85;
    this.engSrc = ctx.createBufferSource(); this.engSrc.buffer = eBuf; this.engSrc.loop = true;
    this.engSrc.playbackRate.value = 48;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(1.7 * x); }
    shaper.curve = curve;
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 800; this.engFilter.Q.value = 0.7;
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.engSrc.connect(shaper); shaper.connect(this.engFilter);
    // exhaust gas noise, amplitude follows load (his aperture term)
    this.engNoiseGain = ctx.createGain(); this.engNoiseGain.gain.value = 0;
    const engNoise = this._loopNoise(); engNoise.connect(this.engNoiseGain); this.engNoiseGain.connect(this.engFilter);
    this.engFilter.connect(this.engGain); this.engGain.connect(this.engineBus);
    // crank sub sine (half the firing rate)
    this.engSub = ctx.createOscillator(); this.engSub.type = 'sine'; this.engSub.frequency.value = 24;
    const subG = ctx.createGain(); subG.gain.value = 0.5;
    this.engSub.connect(subG); subG.connect(this.engFilter);
    // turbo whistle: 1210 + 1490*boost Hz, straight from engines.hpp
    this.whistleOsc = ctx.createOscillator(); this.whistleOsc.type = 'sine'; this.whistleOsc.frequency.value = 1500;
    this.whistleGain = ctx.createGain(); this.whistleGain.gain.value = 0;
    this.whistleOsc.connect(this.whistleGain); this.whistleGain.connect(this.engineBus);
    this.engSrc.start(); engNoise.start(); this.engSub.start(); this.whistleOsc.start();
    // SURFACE (tires): rumble LF + tread band + speed-tracking slip band (Q 2.9)
    const surf = this._loopNoise();
    this.rumbleBand = this._band('lowpass', 240, 0.7, this.surfaceBus);
    this.treadBand = this._band('bandpass', 850, 0.78, this.surfaceBus);
    this.slipBand = this._band('bandpass', 700, 2.9, this.surfaceBus);
    surf.connect(this.rumbleBand.f); surf.connect(this.treadBand.f); surf.connect(this.slipBand.f);
    surf.start();
  }
  setEngine({ level = 0, rpm = 0, load = 0, boost = 0 } = {}) {
    if (!this.ctx || !this.engGain) return;
    const t = this.ctx.currentTime, tc = 0.09;
    const crank = 24 + rpm * 92;                    // shaft Hz
    this.engSrc.playbackRate.setTargetAtTime(crank * 2, t, tc);
    this.engSub.frequency.setTargetAtTime(crank, t, tc);
    this.engFilter.frequency.setTargetAtTime(550 + load * 2400 + rpm * 700, t, tc);
    this.engGain.gain.setTargetAtTime(level * (this.stemGains?.engine ?? 1), t, tc);
    this.engNoiseGain.gain.setTargetAtTime(level * (0.1 + 0.5 * load), t, tc);
    this.whistleOsc.frequency.setTargetAtTime(1210 + 1490 * boost, t, tc);
    this.whistleGain.gain.setTargetAtTime(boost > 0.03 ? level * boost * 0.22 : 0, t, tc);
  }
  setSurface({ speed = 0, slip = 0, grounded = true } = {}) {
    if (!this.ctx || !this.rumbleBand) return;
    const t = this.ctx.currentTime, tc = 0.07;
    const sp = Math.min(speed / 24, 1.4);
    const g = (v) => grounded ? v : 0;
    this.rumbleBand.g.gain.setTargetAtTime(g(0.13 * Math.pow(sp, 1.2)), t, tc);
    this.treadBand.g.gain.setTargetAtTime(g(0.11 * Math.pow(sp, 1.5)), t, tc);
    this.treadBand.f.frequency.setTargetAtTime(720 + speed * 12, t, tc);
    this.slipBand.f.frequency.setTargetAtTime(430 + speed * 26, t, tc); // resonant slip band tracks speed
    this.slipBand.g.gain.setTargetAtTime(g(slip * 0.16), t, tc);
  }
  setStems({ engine = 1, surface = 1, sfx = 1 } = {}) {
    this.stemGains = { engine, surface, sfx };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.engineBus) this.engineBus.gain.setTargetAtTime(engine, t, 0.05);
    if (this.surfaceBus) this.surfaceBus.gain.setTargetAtTime(surface, t, 0.05);
    if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(0.9 * sfx, t, 0.05);
  }
  _mode(at, freq, tau, peak) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(Math.max(peak, 0.0001), at);
    g.gain.setTargetAtTime(0.0001, at, Math.max(tau * 0.35, 0.004));
    o.connect(g); g.connect(this.sfxGain);
    o.start(at); o.stop(at + tau * 6 + 0.05);
  }
  // Modal impact (road.hpp impact): body/chassis/contact resonances + noise edge.
  impact(weight = 1, { metal = false, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay, W = weight;
    const modes = metal
      ? [[106, 0.022, 0.49], [337, 0.017, 0.28], [1230, 0.009, 0.13]]
      : [[73, 0.022, 0.49], [184, 0.017, 0.28], [670, 0.009, 0.13]];
    for (const [f, tau, g] of modes) this._mode(t, f, tau, g * W * 0.55);
    const burst = (type, freq, q, peak, tau) => {
      const src = this.ctx.createBufferSource(); src.buffer = this._noiseBuffer();
      const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(peak, t); g.gain.setTargetAtTime(0.0001, t, tau);
      src.connect(fl); fl.connect(g); g.connect(this.sfxGain);
      src.start(t, Math.random() * 1.2, 0.3); src.stop(t + 0.3);
    };
    burst('lowpass', metal ? 4600 : 1800, 0.7, 0.65 * W * 0.5, 0.012);
    burst('bandpass', 930, 0.71, 0.3 * W * 0.5, 0.02);
  }
  // Rear-axle delay for a 1.9 m wheelbase at speed m/s (78 ms at ~24 m/s).
  static rumbleDelay(speedMs) { return Math.max(0.045, Math.min(0.11, 1.9 / Math.max(speedMs, 1))); }
  // Eight rumble bars: front impacts 24 ms apart, rear axle 1.9m/speed later
  // (road.hpp: f.impact(at+k*.024,...); f.impact(at+.078,...)).
  rumbleStrip(strength = 1, speedMs = 12) {
    if (!this.ctx || this.muted) return;
    const rear = GameAudio.rumbleDelay(speedMs);
    for (let k = 0; k < 8; k++) {
      this.impact(strength * (0.72 + (k % 3) * 0.11), { delay: k * 0.024 });
      this.impact(strength * (0.55 + (k % 2) * 0.1), { delay: k * 0.024 + rear });
    }
  }
  // Tire bite/screech (road.hpp bite): descending whistle + band noise + chatter AM.
  screech(intensity = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = 0.43, I = Math.max(0, Math.min(1.4, intensity));
    const chatter = ctx.createGain(); chatter.gain.value = 0.8; chatter.connect(this.sfxGain);
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 37.8;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.22;
    lfo.connect(lfoG); lfoG.connect(chatter.gain);
    const layer = (build) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(1, t + 0.012);
      g.gain.setTargetAtTime(0.0001, t + 0.19, 0.09);
      g.connect(chatter);
      build(g);
    };
    const noiseLayer = (freq, q, peak) => layer((g) => {
      const src = this._loopNoise();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const lg = ctx.createGain(); lg.gain.value = peak;
      src.connect(f); f.connect(lg); lg.connect(g);
      src.start(t, Math.random()); src.stop(t + dur + 0.05);
    });
    noiseLayer(1720, 0.72, 0.5 * I);
    noiseLayer(2910, 1.18, 0.24 * I);
    const whistle = (mult, peak) => layer((g) => {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(1620 * mult, t);
      o.frequency.exponentialRampToValueAtTime(1180 * mult, t + 0.36);
      const og = ctx.createGain(); og.gain.value = peak;
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + dur + 0.05);
    });
    whistle(1, 0.14 * I);
    whistle(2.03, 0.045 * I);
    lfo.start(t); lfo.stop(t + dur + 0.05);
  }
  // --- music: 16-step sequencer, mood 0 sunstone / 1 nocturne / 2 lumen, boss=3
  startMusic(mood) {
    if (!this.ctx) return;
    this.mood = mood; this.step = 0; this.nextStepTime = this.ctx.currentTime + 0.06;
    if (this.playing) return;
    this.playing = true;
    const tick = () => {
      if (!this.playing) return;
      const spb = 60 / 116 / 4; // 16ths @116bpm
      while (this.nextStepTime < this.ctx.currentTime + 0.18) {
        this._scheduleStep(this.step, this.nextStepTime);
        this.nextStepTime += spb; this.step = (this.step + 1) % 64;
      }
      this.musicTimer = setTimeout(tick, 40);
    };
    tick();
  }
  setMood(m) { this.mood = m; }
  stopMusic() { this.playing = false; if (this.musicTimer) clearTimeout(this.musicTimer); }
  _note(freq, t, dur, type, vol, dest) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || this.musicGain);
    o.start(t); o.stop(t + dur + 0.03);
  }
  _scheduleStep(step, t) {
    const roots = [110, 87.3, 98, 130.8];           // A2 F2 G2 C3 (per bar)
    const moods = this.mood;
    const bar = Math.floor(step / 16), s16 = step % 16;
    const bassRoot = moods === 3 ? 73.4 : roots[bar % 4] * (moods === 1 ? 0.89 : 1);
    const when = Math.max(0, t - this.ctx.currentTime);
    // bass pulse on 8ths
    if (s16 % 2 === 0) {
      const f = bassRoot * (s16 === 14 ? 1.5 : 1);
      this._note(f, t, 0.22, 'triangle', moods === 3 ? 0.30 : 0.22);
    }
    // pad chord at bar start (long, quiet)
    if (s16 === 0) {
      const third = moods === 1 ? 1.189 : 1.26, fifth = 1.498;
      [1, third, fifth].forEach((m) => this._note(bassRoot * 2 * m, t, 60 / 116 * 4, 'sawtooth', 0.028));
    }
    // arp sparkle on off-16ths, mood-dependent density
    const arpOn = moods === 2 || moods === 3 ? s16 % 2 === 1 : s16 % 4 === 3;
    if (arpOn) {
      const scale = [1, 1.26, 1.5, 2, 2.52, 3];
      const f = bassRoot * 4 * scale[(step * 3 + bar) % scale.length];
      this._note(f, t, 0.14, 'square', moods === 3 ? 0.05 : 0.035);
    }
    // tiny hat
    if (s16 % 4 === 2 && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.03);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource(); src.buffer = buf;
      const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
      const g = this.ctx.createGain(); g.gain.value = moods === 3 ? 0.10 : 0.05;
      src.connect(hp); hp.connect(g); g.connect(this.musicGain);
      src.start(t);
    }
    void when;
  }
}
