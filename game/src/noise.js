// Seeded procedural noise (FastNoiseLite-style): classic gradient (Perlin)
// noise for terrain/world shaping plus a periodic tileable value-noise fBm
// for seamless PBR textures. Deterministic per seed — worlds, hills and
// materials look identical on every device and every reset.
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRAD = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];

export class FastNoiseLite {
  constructor(seed = 1337) {
    this.seed = (seed >>> 0) || 1;
    const rng = mulberry32(this.seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  // Gradient noise, roughly [-1, 1].
  noise2(x, y) {
    const perm = this.perm;
    const X = Math.floor(x), Y = Math.floor(y);
    const xf = x - X, yf = y - Y;
    const xi = X & 255, yi = Y & 255;
    const u = fade(xf), v = fade(yf);
    const aa = perm[perm[xi] + yi], ab = perm[perm[xi] + yi + 1];
    const ba = perm[perm[xi + 1] + yi], bb = perm[perm[xi + 1] + yi + 1];
    const g = (h, gx, gy) => { const gr = GRAD[h & 7]; return gr[0] * gx + gr[1] * gy; };
    return lerp(
      lerp(g(aa, xf, yf), g(ba, xf - 1, yf), u),
      lerp(g(ab, xf, yf - 1), g(bb, xf - 1, yf - 1), u), v) * 0.7071;
  }

  // Fractal Brownian motion, amplitude-normalized to roughly [-1, 1].
  fbm(x, y, { octaves = 4, gain = 0.5, lacunarity = 2 } = {}) {
    let amp = 1, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise2(x * f, y * f);
      norm += amp; amp *= gain; f *= lacunarity;
    }
    return sum / norm;
  }

  // Ridged fBm in [0, 1]: sharp crests (mountains) where noise crosses zero.
  ridged(x, y, { octaves = 4, gain = 0.5, lacunarity = 2 } = {}) {
    let amp = 0.5, f = 1, sum = 0, norm = 0, w = 1;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(this.noise2(x * f, y * f));
      sum += amp * w * n * n; norm += amp * w;
      w = clamp01(n * 1.6); amp *= gain; f *= lacunarity;
    }
    return clamp01(sum / norm);
  }

  _hashInt(ix, iy) {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(this.seed | 0, 974634211)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  // Tileable value noise: u,v in [0,1), `period` lattice cells across.
  // valueTile(0, v, p) === valueTile(1, v, p) so textures wrap seamlessly.
  tileNoise(u, v, period = 8) {
    const x = u * period, y = v * period;
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = fade(x - ix), fy = fade(y - iy);
    const mod = (a) => ((a % period) + period) % period;
    const a = this._hashInt(mod(ix), mod(iy)), b = this._hashInt(mod(ix + 1), mod(iy));
    const c = this._hashInt(mod(ix), mod(iy + 1)), d = this._hashInt(mod(ix + 1), mod(iy + 1));
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
  }

  // Tileable fBm in [0, 1] for texture generation (color/height/roughness).
  tileFbm(u, v, { basePeriod = 8, octaves = 4, gain = 0.5 } = {}) {
    let amp = 1, per = basePeriod, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.tileNoise(u, v, per);
      norm += amp; amp *= gain; per *= 2;
    }
    return sum / norm;
  }
}

export function createNoise(seed) { return new FastNoiseLite(seed); }
