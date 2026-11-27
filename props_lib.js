// =====================================================================
// props_lib.js — utilidades del módulo de escenario (propiedad: especialista de escenario)
// Uso interno de props*.js. API:
//   PU                      uniforms globales compartidos { uTime }
//   part(geo, color, x,y,z, rx,ry,rz, sx,sy,sz) → geometría no indexada con color/uv, transformada
//   merge(parts[])          → BufferGeometry fusionada
//   Batch(mat)              .add(geo, x,y,z, ry, s) .mesh()  — geometría estática fusionada (1 draw call)
//   Kind(geo, mat, opts)    .add(x,y,z, ry, s, color?, sy?) .build(group) — InstancedMesh cerca/lejos
//   mat(opts), windify(mat, amp, freq, base), crowdify(mat), inject(mat, key, vDecl, vBody, fDecl, [fFind, fRepl])
//   buildField(T)           campo de distancia a la pista {dist(x,z), idx(x,z)}
//   Ground                  altura del terreno (raster de la geometría de trackArt o estimación)
//   brandAtlas(), neonAtlas() texturas canvas con marcas inventadas
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const PU = { uTime: { value: 0 } };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

// ---------- geometría ----------
export function part(geo, color = '#ffffff', x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  const col = new Float32Array(n * 3);
  if (typeof color === 'function') {
    const p = g.attributes.position;
    for (let i = 0; i < n; i++) { const c = color(p.getX(i), p.getY(i), p.getZ(i)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  } else { _c.set(color); for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; } }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
  g.applyMatrix4(_m);
  return g;
}
export function merge(parts) { const g = mergeGeometries(parts.filter(Boolean), false); for (const p of parts) p && p.dispose(); return g; }
export function xform(g, x, y, z, ry = 0, s = 1, sy = s, rx = 0, rz = 0) { const c = g.clone(); _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(s, sy, s)); c.applyMatrix4(_m); return c; }

// ruido de valor 3D barato y determinista
function hash3(x, y, z) { let h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), L(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    L(L(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), L(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
// esfera abultada (copa de árbol, roca…)
export function blob(r, detail, amp, seed = 0, sq = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i); const n = noise3(_v.x * 1.3 / r + seed, _v.y * 1.3 / r, _v.z * 1.3 / r - seed);
    _v.multiplyScalar(1 + (n - 0.5) * amp); _v.y *= sq; p.setXYZ(i, _v.x, _v.y, _v.z);
  }
  // sombreado suave: soldar vértices (Icosahedron no es indexada → normales facetadas) y
  // mezclar la normal con la radial del elipsoide para un volumen redondeado tipo cartoon
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const mg = mergeVertices(g, 1e-4); g.dispose();
  mg.computeVertexNormals();
  const np = mg.attributes.position, nn = mg.attributes.normal, _r = new THREE.Vector3();
  for (let i = 0; i < np.count; i++) {
    _r.set(np.getX(i), np.getY(i) / (sq * sq), np.getZ(i)).normalize(); _v.fromBufferAttribute(nn, i).lerp(_r, 0.45).normalize(); nn.setXYZ(i, _v.x, _v.y, _v.z);
  }
  return mg;
}
export const grad = (c0, c1, y0, y1) => { const a = new THREE.Color(c0), b = new THREE.Color(c1), o = new THREE.Color(); return (x, y) => o.copy(a).lerp(b, Math.min(1, Math.max(0, (y - y0) / (y1 - y0)))); };

// ---------- materiales ----------
export function mat(o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, ...o });
  return m;
}
export function inject(m, key, vertDecl, vertBody, fragDecl, fragBody) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev && prev.call(m, s, r);
    s.uniforms.uTime = PU.uTime;
    if (vertDecl || vertBody) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\n' + (vertDecl || ''));
    if (vertBody) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vertBody);
    if (fragDecl || fragBody) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;\n' + (fragDecl || ''));
    if (fragBody) s.fragmentShader = s.fragmentShader.replace(fragBody[0], fragBody[1]);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
const IPOS = `
#ifdef USE_INSTANCING
  vec3 ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
  vec3 ipos = vec3(0.0);
#endif
`;
// balanceo por viento: desplaza en función de la altura local (y > base)
export function windify(m, amp = 0.04, freq = 1.6, base = 0.5) {
  return inject(m, 'wind' + amp + '_' + freq + '_' + base, '', IPOS + `
  { float hh = max(position.y - ${base.toFixed(2)}, 0.0);
    float ph = ipos.x * 0.07 + ipos.z * 0.05;
    float w = sin(uTime * ${freq.toFixed(2)} + ph) + 0.35 * sin(uTime * ${(freq * 2.7).toFixed(2)} + ph * 3.0);
    transformed.x += w * ${amp.toFixed(3)} * hh * hh; transformed.z += w * ${(amp * 0.6).toFixed(3)} * hh * hh; }`);
}
// público: salta y agita los brazos (vértices altos). El color de instancia solo tiñe el cuerpo (y < 1).
export function crowdify(m) {
  inject(m, 'crowd', '', IPOS + `
  { float ph = fract(sin(dot(ipos.xz, vec2(12.9898, 78.233))) * 43758.5453);
    float sp = 5.0 + ph * 5.0;
    float j = abs(sin(uTime * sp + ph * 6.28));
    float exc = smoothstep(0.25, 0.6, sin(uTime * 0.7 + ph * 9.0) * 0.5 + 0.5);
    transformed.y += j * (0.08 + 0.3 * exc);
    float arm = step(1.25, position.y) * step(abs(position.x), 0.9) * step(0.12, abs(position.x));
    transformed.x += arm * sin(uTime * (sp * 1.3) + ph * 12.0) * 0.25 * (position.y - 1.1); }`);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { prev(s, r); s.vertexShader = s.vertexShader.replace('#include <color_vertex>', `
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
  vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
  vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor *= mix(vec3(1.0), instanceColor.xyz, step(position.y, 1.0));
#endif`); };
  return m;
}
// banderín colgante: se balancea más cuanto más abajo (y < base)
export function hangify(m, amp = 0.25) {
  return inject(m, 'hang' + amp, '', IPOS + `
  { float hh = max(-position.y, 0.0);
    float ph = ipos.x * 0.21 + ipos.z * 0.17;
    transformed.z += sin(uTime * 4.0 + ph) * ${amp.toFixed(2)} * hh;
    transformed.x += sin(uTime * 2.6 + ph * 1.7) * ${(amp * 0.4).toFixed(2)} * hh; }`);
}
// bandera: ondea a lo largo de x local (0 = mástil)
export function flagify(m, len = 3, amp = 0.35) {
  return inject(m, 'flag' + len + amp, '', IPOS + `
  { float fx = clamp(position.x / ${len.toFixed(2)}, 0.0, 1.0);
    float ph = ipos.x * 0.13 + ipos.z * 0.11;
    transformed.z += sin(position.x * 2.2 - uTime * 7.0 + ph) * ${amp.toFixed(2)} * fx;
    transformed.y += sin(position.x * 1.7 - uTime * 5.0 + ph) * ${(amp * 0.25).toFixed(2)} * fx; }`);
}

// ---------- geometría estática fusionada ----------
export class Batch {
  constructor(material) { this.material = material; this.parts = []; }
  add(geo, x = 0, y = 0, z = 0, ry = 0, s = 1, sy = s) { this.parts.push(xform(geo, x, y, z, ry, s, sy)); return this; }
  push(g) { this.parts.push(g); return this; }
  mesh(cast = false, receive = true) {
    if (!this.parts.length) return null;
    const g = merge(this.parts); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.material); m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; return m;
  }
}

// ---------- instanciado (cerca: sombras; lejos: sin sombras) ----------
export class Kind {
  constructor(geo, material, o = {}) { this.geo = geo; this.material = material; this.o = o; this.list = []; }
  add(x, y, z, ry = 0, s = 1, color = null, sy = s, near = true) { this.list.push([x, y, z, ry, s, sy, color, near]); return this; }
  build(group) {
    const out = [];
    for (const near of [true, false]) {
      const L = this.list.filter(e => e[7] === near); if (!L.length) continue;
      const im = new THREE.InstancedMesh(this.geo, this.material, L.length);
      L.forEach((e, i) => {
        _m.compose(_v.set(e[0], e[1], e[2]), _q.setFromAxisAngle(_s.set(0, 1, 0), e[3]), _s.set(e[4], e[5], e[4]));
        im.setMatrixAt(i, _m); if (e[6]) im.setColorAt(i, _c.set(e[6]));
      });
      if (im.instanceColor) for (let i = 0; i < L.length; i++) if (!L[i][6]) im.setColorAt(i, _c.set('#ffffff'));
      im.castShadow = near && this.o.shadow !== false; im.receiveShadow = this.o.receive !== false;
      im.computeBoundingSphere(); im.matrixAutoUpdate = false; group.add(im); out.push(im);
    }
    return out;
  }
}

// ---------- campo de distancia a la pista ----------
export function buildField(T) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.px[i]); x1 = Math.max(x1, T.px[i]); z0 = Math.min(z0, T.pz[i]); z1 = Math.max(z1, T.pz[i]); }
  const PAD = 140, C = 3; x0 -= PAD; z0 -= PAD; x1 += PAD; z1 += PAD;
  const nx = Math.ceil((x1 - x0) / C) + 1, nz = Math.ceil((z1 - z0) / C) + 1;
  const D = new Float32Array(nx * nz), I = new Int32Array(nx * nz);
  // muestras gruesas, luego refinado local
  for (let gz = 0; gz < nz; gz++) for (let gx = 0; gx < nx; gx++) {
    const x = x0 + gx * C, z = z0 + gz * C; let bd = Infinity, bi = 0;
    for (let i = 0; i < T.N; i += 4) { const d = (T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    for (let k = -4; k <= 4; k++) { const i = (bi + k + T.N) % T.N; const d = (T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    D[gz * nx + gx] = Math.sqrt(bd); I[gz * nx + gx] = bi;
  }
  const F = {
    x0, z0, x1, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2,
    // distancia exacta a la polilínea en el entorno del índice aproximado
    dist(x, z) {
      const gx = Math.round((x - x0) / C), gz = Math.round((z - z0) / C);
      if (gx < 0 || gz < 0 || gx >= nx || gz >= nz) { let bd = Infinity; for (let i = 0; i < T.N; i += 2) bd = Math.min(bd, (T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2); return Math.sqrt(bd); }
      const c = gz * nx + gx; if (D[c] > 30) return D[c] - 1.5;
      const bi = I[c]; let bd = Infinity;
      for (let k = -6; k <= 6; k++) { const i = (bi + k + T.N) % T.N; bd = Math.min(bd, (T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2); }
      return Math.min(Math.sqrt(bd), D[c] + 2.2);
    },
    idx(x, z) {
      const gx = Math.min(nx - 1, Math.max(0, Math.round((x - x0) / C))), gz = Math.min(nz - 1, Math.max(0, Math.round((z - z0) / C)));
      const bi = I[gz * nx + gx]; let bd = Infinity, b = bi;
      for (let k = -6; k <= 6; k++) { const i = (bi + k + T.N) % T.N; const d = (T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2; if (d < bd) { bd = d; b = i; } }
      return b;
    },
  };
  return F;
}

// ---------- altura del terreno ----------
// Si trackArt expone T.groundAt(x,z) se usa. Si no, se rasteriza (vista cenital, máx. altura) la geometría de
// los meshes hermanos (trackArt) en una rejilla de 2 m. Antes de tenerla, estimación por la pista.
export class Ground {
  constructor(T, F) { this.T = T; this.F = F; this.grid = null; }
  estimate(x, z) {
    const T = this.T, i = this.F.idx(x, z), d = this.F.dist(x, z), e = T.hw + T.OFF;
    const lat = (x - T.px[i]) * T.rx[i] + (z - T.pz[i]) * T.rz[i];
    const ht = T.py[i] + Math.max(-e, Math.min(e, lat)) * T.bank[i];
    const f = Math.min(1, Math.max(0, (d - e - 6) / 70)), s = f * f * (3 - 2 * f);
    return ht * (1 - s) + (-0.3) * s;
  }
  at(x, z) {
    if (this.T.groundAt) return this.T.groundAt(x, z);
    const G = this.grid;
    if (G) {
      const fx = (x - G.x0) / G.c, fz = (z - G.z0) / G.c, ix = Math.floor(fx), iz = Math.floor(fz);
      if (ix >= 0 && iz >= 0 && ix < G.nx - 1 && iz < G.nz - 1) {
        const a = G.h[iz * G.nx + ix], b = G.h[iz * G.nx + ix + 1], c = G.h[(iz + 1) * G.nx + ix], d = G.h[(iz + 1) * G.nx + ix + 1];
        if (a > -1e8 && b > -1e8 && c > -1e8 && d > -1e8) { const u = fx - ix, v = fz - iz; return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v; }
        const m = Math.max(a, b, c, d); if (m > -1e8) return m;
      }
    }
    return this.estimate(x, z);
  }
  raster(roots, skip) {
    const F = this.F, c = 2, x0 = F.x0 - 200, z0 = F.z0 - 200, nx = Math.ceil((F.x1 - F.x0 + 400) / c) + 1, nz = Math.ceil((F.z1 - F.z0 + 400) / c) + 1;
    const h = new Float32Array(nx * nz).fill(-1e9); let tris = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    for (const root of roots) root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || skip(o)) return;
      const mt = Array.isArray(o.material) ? o.material[0] : o.material; if (mt && (mt.transparent || mt.userData.noGround)) return;
      if (o.userData.noGround) return;
      o.updateWorldMatrix(true, false);
      const g = o.geometry, p = g.attributes.position; if (!p) return; const idx = g.index; const n = idx ? idx.count : p.count;
      if (n > 3e6) return;
      for (let t = 0; t < n; t += 3) {
        const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
        a.fromBufferAttribute(p, i0).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, i1).applyMatrix4(o.matrixWorld); d.fromBufferAttribute(p, i2).applyMatrix4(o.matrixWorld);
        const den = (b.z - d.z) * (a.x - d.x) + (d.x - b.x) * (a.z - d.z); if (Math.abs(den) < 1e-6) continue;
        const gx0 = Math.max(0, Math.ceil((Math.min(a.x, b.x, d.x) - x0) / c)), gx1 = Math.min(nx - 1, Math.floor((Math.max(a.x, b.x, d.x) - x0) / c));
        const gz0 = Math.max(0, Math.ceil((Math.min(a.z, b.z, d.z) - z0) / c)), gz1 = Math.min(nz - 1, Math.floor((Math.max(a.z, b.z, d.z) - z0) / c));
        if ((gx1 - gx0 + 1) * (gz1 - gz0 + 1) > 400000) continue; tris++;
        for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
          const x = x0 + gx * c, z = z0 + gz * c;
          const w0 = ((b.z - d.z) * (x - d.x) + (d.x - b.x) * (z - d.z)) / den, w1 = ((d.z - a.z) * (x - d.x) + (a.x - d.x) * (z - d.z)) / den, w2 = 1 - w0 - w1;
          if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
          const y = w0 * a.y + w1 * b.y + w2 * d.y, k = gz * nx + gx; if (y > h[k]) h[k] = y;
        }
      }
    });
    if (tris > 0) this.grid = { x0, z0, c, nx, nz, h };
    return tris;
  }
}

// ---------- texturas canvas ----------
export const BRANDS = [
  { t: 'TURBOLLA', s: 'aceite de carreras', bg: '#e8262a', fg: '#ffffff', ac: '#ffd23f' },
  { t: 'ChispaCola', s: '¡refresca la curva!', bg: '#1d3fbf', fg: '#ffffff', ac: '#ff3d6e' },
  { t: 'GOMAS RAYO', s: 'agarre total', bg: '#ffd23f', fg: '#1a1a1a', ac: '#e8262a' },
  { t: 'Kiwi Wheels', s: 'ruedas que ruedan', bg: '#2fae4a', fg: '#ffffff', ac: '#e9ff70' },
  { t: 'PISTÓN POP', s: 'palomitas a 300 km/h', bg: '#ff6fb5', fg: '#ffffff', ac: '#3a1060' },
  { t: 'VOLTAJUGO', s: 'energía en lata', bg: '#14141e', fg: '#2de2e6', ac: '#ff2bd6' },
  { t: 'MEGALLANTA', s: 'neumáticos', bg: '#ff8a1f', fg: '#1a1a1a', ac: '#ffffff' },
  { t: '¡ZAS!', s: 'bebidas con chispa', bg: '#8a3ff0', fg: '#ffe14d', ac: '#ffffff' },
  { t: 'DERRAPE TOTAL', s: 'GRAN PREMIO', bg: '#101018', fg: '#ffffff', ac: '#ffd23f' },
  { t: 'Burbuja Motor', s: 'desde 1987', bg: '#3ccbe8', fg: '#0b2a4a', ac: '#ffffff' },
  { t: 'NITROPEZ', s: 'el pez más rápido', bg: '#0f6a8a', fg: '#ffffff', ac: '#ffb347' },
  { t: 'SOLETE', s: 'cremas solares', bg: '#ffe14d', fg: '#e8402a', ac: '#ff8a1f' },
  { t: 'META', s: '', bg: 'checker', fg: '#ffffff', ac: '#000000' },
  { t: 'GO! GO!', s: '', bg: '#e8262a', fg: '#ffffff', ac: '#ffffff' },
  { t: 'QUESO VELOZ', s: 'el queso del campeón', bg: '#ffb347', fg: '#5a2a00', ac: '#ffffff' },
  { t: 'ROBOTITO', s: 'juguetes', bg: '#ffffff', fg: '#2f6fe0', ac: '#e8262a' },
];
let _brandTex = null;
export function brandAtlas() {
  if (_brandTex) return _brandTex;
  const W = 2048, H = 1024, cw = 512, ch = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  BRANDS.forEach((b, i) => {
    const x = (i % 4) * cw, y = Math.floor(i / 4) * ch;
    g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip();
    if (b.bg === 'checker') { for (let a = 0; a < 16; a++) for (let c = 0; c < 8; c++) { g.fillStyle = (a + c) % 2 ? '#111' : '#fff'; g.fillRect(x + a * 32, y + c * 32, 32, 32); } }
    else {
      const gr = g.createLinearGradient(x, y, x, y + ch); gr.addColorStop(0, b.bg); gr.addColorStop(1, shade(b.bg, -0.25)); g.fillStyle = gr; g.fillRect(x, y, cw, ch);
      g.fillStyle = b.ac; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(x, y + ch * 0.82); g.lineTo(x + cw, y + ch * 0.62); g.lineTo(x + cw, y + ch * 0.7); g.lineTo(x, y + ch * 0.9); g.fill(); g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 10; g.strokeRect(x + 8, y + 8, cw - 16, ch - 16);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 110; g.font = `900 italic ${fs}px Arial Black, Arial, sans-serif`; while (g.measureText(b.t).width > cw - 60 && fs > 30) { fs -= 4; g.font = `900 italic ${fs}px Arial Black, Arial, sans-serif`; }
    const ty = b.s ? y + ch * 0.42 : y + ch * 0.5;
    g.lineWidth = 12; g.strokeStyle = b.bg === 'checker' ? '#000' : shade(b.bg, -0.5); g.lineJoin = 'round'; g.strokeText(b.t, x + cw / 2, ty);
    g.fillStyle = b.bg === 'checker' ? '#ffd23f' : b.fg; g.fillText(b.t, x + cw / 2, ty);
    if (b.s) { g.font = `bold 34px Arial, sans-serif`; g.fillStyle = b.fg; g.fillText(b.s, x + cw / 2, y + ch * 0.74); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
  _brandTex = t; return t;
}
export const brandUV = (i) => ({ u0: (i % 4) / 4, v0: 1 - (Math.floor(i / 4) + 1) / 4, du: 0.25, dv: 0.25 });
export function shade(hex, k) { const c = new THREE.Color(hex); if (k < 0) c.multiplyScalar(1 + k); else c.lerp(new THREE.Color('#fff'), k); return '#' + c.getHexString(); }

// panel plano con UV a una celda del atlas de marcas (cara hacia +z)
export function panelGeo(w, h, cell, color = '#ffffff') {
  const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv, U = brandUV(cell);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, U.u0 + uv.getX(i) * U.du, U.v0 + uv.getY(i) * U.dv);
  return part(g, color);
}

export const NEON = [
  { t: 'NEOBURGER', c: '#ff2bd6' }, { t: 'KARAOKE 88', c: '#18f0ff' }, { t: 'HOTEL LUNA', c: '#ffe14d' }, { t: 'RAMEN ZEN', c: '#ff5a3d' },
  { t: 'PIXEL CLUB', c: '#7bff4d' }, { t: 'TURBO BAR', c: '#ff8a1f' }, { t: 'CYBER SUSHI', c: '#2de2e6' }, { t: 'DISCO VOLT', c: '#c16bff' },
  { t: 'OPEN 24H', c: '#ff2b4d' }, { t: 'ARCADE', c: '#18f0ff' }, { t: 'NITRO', c: '#ff2bd6' }, { t: 'TAXI', c: '#ffe14d' },
  { t: '★ CINE ★', c: '#ffffff' }, { t: 'BOLOS', c: '#7bff4d' }, { t: 'NEÓN CITY', c: '#ff2bd6' }, { t: 'GAS 99', c: '#18f0ff' },
];
let _neonTex = null;
export function neonAtlas() {
  if (_neonTex) return _neonTex;
  const W = 2048, H = 1024, cw = 512, ch = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  NEON.forEach((b, i) => {
    const x = (i % 4) * cw, y = Math.floor(i / 4) * ch;
    g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip();
    g.fillStyle = '#07040f'; g.fillRect(x, y, cw, ch);
    g.strokeStyle = b.c; g.lineWidth = 6; g.shadowColor = b.c; g.shadowBlur = 18; g.strokeRect(x + 14, y + 14, cw - 28, ch - 28);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 120; g.font = `bold ${fs}px Arial, sans-serif`; while (g.measureText(b.t).width > cw - 70 && fs > 30) { fs -= 4; g.font = `bold ${fs}px Arial, sans-serif`; }
    g.shadowBlur = 30; g.fillStyle = b.c; g.fillText(b.t, x + cw / 2, y + ch / 2);
    g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = `bold ${fs * 0.92}px Arial, sans-serif`; g.fillText(b.t, x + cw / 2, y + ch / 2);
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; _neonTex = t; return t;
}
// materiales de carteles: día (Standard + atlas) / emisivo con parpadeo (aPhase por vértice)
export function signMat(night) {
  const m = new THREE.MeshStandardMaterial({ map: brandAtlas(), vertexColors: true, roughness: 0.5, emissive: night ? '#ffffff' : '#000000', emissiveMap: night ? brandAtlas() : null, emissiveIntensity: night ? 0.55 : 0 });
  return m;
}
export function neonMat() {
  const m = new THREE.MeshBasicMaterial({ map: neonAtlas(), vertexColors: true, toneMapped: false });
  return inject(m, 'neonsign', 'attribute float aPhase; varying float vPh;', 'vPh = aPhase;', 'varying float vPh;',
    ['#include <map_fragment>', `#include <map_fragment>
    { float f = 0.85 + 0.15 * sin(uTime * 3.0 + vPh * 6.28);
      float blink = step(0.97, fract(sin(floor(uTime * 8.0 + vPh * 50.0)) * 43758.5)) ;
      float off = step(0.75, vPh) * step(0.5, fract(uTime * 0.6 + vPh * 3.0));
      diffuseColor.rgb *= (f - blink * 0.7) * (1.0 - off * 0.85) * 2.2; }`]);
}
export function setPhase(g, ph) { const n = g.attributes.position.count; g.setAttribute('aPhase', new THREE.Float32BufferAttribute(new Float32Array(n).fill(ph), 1)); return g; }

// agua estilizada: ondas animadas en la normal + brillo; color según profundidad simulada por vertex color
export function waterMat(color = '#3fb4e8', o = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.12, metalness: 0.05, vertexColors: true, ...o });
  m.userData.noGround = true;
  return inject(m, 'water', 'varying vec3 vWp;', 'vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'varying vec3 vWp;',
    ['#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    { vec2 p = vWp.xz;
      float a = sin(p.x * 0.9 + uTime * 1.7) + sin(p.y * 1.1 - uTime * 1.3) + 0.5 * sin((p.x + p.y) * 2.3 + uTime * 2.9);
      float b = cos(p.y * 0.8 + uTime * 1.5) + cos(p.x * 1.3 + uTime * 1.1) + 0.5 * cos((p.x - p.y) * 2.1 - uTime * 2.4);
      normal = normalize(normal + (viewMatrix * vec4(a * 0.06, 0.0, b * 0.06, 0.0)).xyz);
      float sp = pow(max(0.0, sin(p.x * 3.1 + uTime * 2.0) * sin(p.y * 2.7 - uTime * 1.6)), 24.0);
      diffuseColor.rgb += sp * 0.6; }`]);
}
