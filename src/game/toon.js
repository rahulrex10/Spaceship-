// Shared painterly cartoon / cel-shading & inked outline toolkit.
// Gives Orbital Frontier 3D a smooth, artful, hand-painted animated film look
// (soft 4-band gradient ramp, subtle Fresnel rim light, warm-charcoal outlines)
// while keeping full shadow reception, fog, and crisp silhouette readability.
import * as T from 'three';

let _toonGrad4 = null;
let _toonGrad3 = null;
let _outlineCache = new Map();

// Softly-stepped 4-band cartoon shading ramp (never harsh binary black/white).
// Keeps shadow tones rich and colorful instead of muddy gray.
export function toonGradient4() {
  if (_toonGrad4) return _toonGrad4;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 1;
  const ctx = c.getContext('2d');
  const stops = [
    [0.00, 108], [0.24, 114],  // deep warm/cool shadow band
    [0.32, 162], [0.54, 168],  // mid shadow
    [0.62, 214], [0.80, 222],  // clean lit midtone
    [0.88, 255], [1.00, 255],  // sunlit highlight
  ];
  const g = ctx.createLinearGradient(0, 0, 64, 0);
  for (const [p, v] of stops) g.addColorStop(p, `rgb(${v},${v},${v})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 1);
  const t = new T.CanvasTexture(c);
  t.minFilter = T.LinearFilter;
  t.magFilter = T.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  _toonGrad4 = t;
  return t;
}

// Softer 3-band ramp ideal for skin, clouds, stones, and foliage.
export function toonGradient3() {
  if (_toonGrad3) return _toonGrad3;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 1;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0.00, 'rgb(122,122,122)');
  g.addColorStop(0.30, 'rgb(132,132,132)');
  g.addColorStop(0.42, 'rgb(192,192,192)');
  g.addColorStop(0.68, 'rgb(204,204,204)');
  g.addColorStop(0.80, 'rgb(252,252,252)');
  g.addColorStop(1.00, 'rgb(255,255,255)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 1);
  const t = new T.CanvasTexture(c);
  t.minFilter = T.LinearFilter;
  t.magFilter = T.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  _toonGrad3 = t;
  return t;
}

// Build a smooth cartoon MeshToonMaterial with optional emissive glow & subtle rim.
export function toonMat(color, opts = {}) {
  const {
    soft = false,
    emissive = 0x000000,
    emissiveIntensity = 0,
    map = null,
    emissiveMap = null,
    transparent = false,
    opacity = 1,
    side = T.FrontSide,
    rim = 0,
    rimColor = 0xffffff,
  } = opts;
  const m = new T.MeshToonMaterial({
    color,
    gradientMap: soft ? toonGradient3() : toonGradient4(),
    emissive,
    emissiveIntensity,
    map,
    emissiveMap,
    transparent,
    opacity,
    side,
  });
  if (rim > 0.001) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uRimColor = { value: new T.Color(rimColor) };
      shader.uniforms.uRimPow = { value: 2.6 };
      shader.uniforms.uRimStr = { value: rim };
      shader.fragmentShader =
        `uniform vec3 uRimColor;\nuniform float uRimPow;\nuniform float uRimStr;\n` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `float _rimF = 1.0 - clamp(dot(normalize(vViewPosition), normalize(normal)), 0.0, 1.0);
           outgoingLight += uRimColor * pow(_rimF, uRimPow) * uRimStr;
           #include <opaque_fragment>`,
        );
    };
  }
  return m;
}

// Warm-charcoal / deep-indigo cartoon ink outline material (cached per thickness/color).
export function outlineMaterial(thickness = 0.018, color = 0x1b1628) {
  const key = `${thickness.toFixed(4)}_${color}`;
  let mat = _outlineCache.get(key);
  if (mat) return mat;
  mat = new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: T.UniformsUtils.merge([
      T.UniformsLib.fog,
      {
        uThickness: { value: thickness },
        uColor: { value: new T.Color(color) },
      },
    ]),
    vertexShader: `
      uniform float uThickness;
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position + normalize(normal) * uThickness;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }
    `,
    fog: true,
  });
  _outlineCache.set(key, mat);
  return mat;
}

// Attach a crisp cartoon ink hull to a single mesh or every opaque non-glow mesh in a group.
export function addOutline(target, thickness = 0.016, color = 0x1b1628) {
  const mat = outlineMaterial(thickness, color);
  const attach = (mesh) => {
    if (!mesh.isMesh || mesh.userData.isOutline || mesh.userData.noOutline) return;
    const baseMat = mesh.material;
    if (!baseMat || baseMat.transparent || baseMat.blending === T.AdditiveBlending) return;
    if (baseMat.emissiveIntensity > 1.2) return;
    const hull = new T.Mesh(mesh.geometry, mat);
    hull.userData.isOutline = true;
    hull.castShadow = false;
    hull.receiveShadow = false;
    hull.renderOrder = -1;
    mesh.add(hull);
  };
  if (target.isMesh) {
    attach(target);
  } else {
    const meshes = [];
    target.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const m of meshes) attach(m);
  }
  return target;
}

// Swirling magical portal vortex ShaderMaterial (cyan-gold or golden-amber like concept art).
export function makeVortexMaterial(coreHex, midHex, rimHex) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uCore: { value: new T.Color(coreHex) },
      uMid: { value: new T.Color(midHex) },
      uRim: { value: new T.Color(rimHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCore, uMid, uRim;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float swirl = ang + r * 5.2 - uTime * 1.4;
        float n1 = noise(vec2(swirl * 1.6, r * 4.2 - uTime * 0.65));
        float n2 = noise(vec2(swirl * 3.1 - uTime * 0.4, r * 8.0 - uTime * 1.1));
        float bands = 0.5 + 0.5 * sin(swirl * 3.0 + n1 * 3.2);
        float energy = mix(bands, n2, 0.42);
        // stepped cartoon magic glow
        float coreMask = smoothstep(0.42, 0.04, r);
        float midMask = smoothstep(0.88, 0.25, r) * (0.58 + 0.42 * energy);
        float rimRing = smoothstep(0.72, 0.92, r) * smoothstep(1.0, 0.94, r);
        vec3 col = mix(uRim, uMid, clamp(midMask, 0.0, 1.0));
        col = mix(col, uCore, clamp(coreMask + pow(energy, 2.4) * 0.55 * (1.0 - r * 0.6), 0.0, 1.0));
        col += uCore * rimRing * 0.65;
        float alpha = smoothstep(1.0, 0.86, r) * (0.86 + 0.14 * energy);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

// Painterly banner canvas texture (burnt-orange with golden orbital sun crest).
export function sunBannerTexture(baseHex = '#c85a22', emblemHex = '#f5c458') {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  // swallowtail banner shape (clear alpha bottom V-notch)
  ctx.clearRect(0, 0, 128, 256);
  ctx.fillStyle = baseHex;
  ctx.beginPath();
  ctx.moveTo(6, 0); ctx.lineTo(122, 0);
  ctx.lineTo(122, 248); ctx.lineTo(64, 198); ctx.lineTo(6, 248);
  ctx.closePath();
  ctx.fill();
  // ink border + inner trim
  ctx.strokeStyle = '#24181e'; ctx.lineWidth = 6; ctx.stroke();
  ctx.strokeStyle = emblemHex; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(16, 10); ctx.lineTo(112, 10);
  ctx.lineTo(112, 224); ctx.lineTo(64, 184); ctx.lineTo(16, 224);
  ctx.closePath();
  ctx.stroke();
  // golden orbital ring & compass star emblem
  ctx.strokeStyle = emblemHex; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(64, 96, 28, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = emblemHex;
  ctx.beginPath(); ctx.moveTo(64, 48); ctx.lineTo(71, 88); ctx.lineTo(64, 144); ctx.lineTo(57, 88); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(28, 96); ctx.lineTo(64, 89); ctx.lineTo(100, 96); ctx.lineTo(64, 103); ctx.closePath(); ctx.fill();
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Painterly sandstone / wood crate canvas texture with crisp cartoon ink lines.
export function toonCrateTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  // warm wood slats
  ctx.fillStyle = '#a8703a';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#b67d44' : '#9c6634';
    ctx.fillRect(0, i * 42.6, 256, 40);
    ctx.fillStyle = '#4e2f16';
    ctx.fillRect(0, i * 42.6 + 40, 256, 3);
  }
  // diagonal brace X
  ctx.strokeStyle = '#c99052'; ctx.lineWidth = 28;
  ctx.beginPath(); ctx.moveTo(24, 24); ctx.lineTo(232, 232); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(232, 24); ctx.lineTo(24, 232); ctx.stroke();
  ctx.strokeStyle = '#3b2412'; ctx.lineWidth = 5;
  ctx.strokeRect(24, 24, 208, 208);
  // outer bronze-slate frame
  ctx.strokeStyle = '#434b5c'; ctx.lineWidth = 26;
  ctx.strokeRect(13, 13, 230, 230);
  // crisp ink line
  ctx.strokeStyle = '#1b1628'; ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 250);
  // corner rivets
  ctx.fillStyle = '#e2b25e';
  for (const [x, y] of [[18, 18], [238, 18], [18, 238], [238, 238]]) {
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Carved stone rune arch / monolith canvas texture with warm cartoon shading.
export function runeStoneTexture(baseHex = '#b98f64', shadeHex = '#7c583c', runeHex = '#f5c458') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  // smooth hand-painted stone blocks
  const rows = 4;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 48;
    for (let x = -64; x < 320; x += 96) {
      const bx = x + off, by = r * rh;
      ctx.fillStyle = ((r + Math.round(x / 96)) % 2 === 0) ? baseHex : shadeHex;
      ctx.globalAlpha = 0.22;
      ctx.fillRect(bx + 3, by + 3, 90, rh - 6);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(30,20,24,0.55)'; ctx.lineWidth = 4;
      ctx.strokeRect(bx + 1, by + 1, 94, rh - 2);
      ctx.strokeStyle = 'rgba(255,235,205,0.22)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx + 4, by + 5); ctx.lineTo(bx + 90, by + 5); ctx.stroke();
    }
  }
  // subtle golden rune band across center
  ctx.strokeStyle = runeHex; ctx.lineWidth = 3; ctx.globalAlpha = 0.72;
  ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.stroke();
  for (let x = 22; x < 248; x += 44) {
    ctx.beginPath(); ctx.arc(x, 128, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, 114); ctx.lineTo(x, 142); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
