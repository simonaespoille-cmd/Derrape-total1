// =====================================================================
// trackArt.js — ARTE DE LA PISTA (propiedad: especialista de pista)
// buildTrackArt(T, theme, renderer) → { group: THREE.Group, update(dt, time, camera) }
// Debe dibujar: calzada (con peralte, rampas), pianos, línea de meta, zona fuera de pista,
// muros/barreras en |lat| = hw+OFF, terreno exterior, placas turbo (T.pads), rampas (T.ramps).
// Usa T.pointAt(i, lat) / T.heightAt(i, t, lat) para que la geometría coincida con la física.
// Además publica:
//   T.groundAt(x, z) → altura del terreno visual en (x,z) (para que props apoye objetos fuera
//                      del muro; dentro de |lat| < hw+OFF coincide con la física).
// Archivos auxiliares: trackart_tex.js (texturas canvas), trackart_shaders.js (materiales).
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OFF } from './track.js';
import { rng } from './config.js';
import { texSet } from './trackart_tex.js';
import { roadMaterial, groundMaterial, padMaterial, rampMaterial, neonWallMaterial } from './trackart_shaders.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- acumulador de geometría ----------
class Geo {
  constructor(attrs = {}) { this.p = []; this.uv = []; this.c = []; this.ix = []; this.attrs = attrs; this.a = {}; for (const k in attrs) this.a[k] = []; }
  get n() { return this.p.length / 3; }
  v(x, y, z, u, w, col, extra) {
    this.p.push(x, y, z); this.uv.push(u, w); if (col) this.c.push(col[0], col[1], col[2]);
    for (const k in this.attrs) { const e = extra && extra[k]; const s = this.attrs[k]; if (s === 1) this.a[k].push(e || 0); else for (let j = 0; j < s; j++) this.a[k].push(e ? e[j] : 0); }
  }
  tri(a, b, c) { this.ix.push(a, b, c); }
  build(normals = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    for (const k in this.attrs) g.setAttribute(k, new THREE.Float32BufferAttribute(this.a[k], this.attrs[k]));
    g.setIndex(this.ix); if (normals) g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
// tira (rows × cols): vfn(row, col) añade un vértice. flip invierte el sentido de las caras.
function strip(geo, rows, ncols, vfn, flip = false) {
  const base = geo.n;
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < ncols; c++) vfn(rows[r], c);
  for (let r = 0; r < rows.length - 1; r++) {
    if (rows[r + 1].brk) continue;
    for (let c = 0; c < ncols - 1; c++) {
      const a = base + r * ncols + c, b = a + 1, cc = a + ncols, d = cc + 1;
      if (flip) { geo.tri(a, cc, b); geo.tri(b, cc, d); } else { geo.tri(a, b, cc); geo.tri(b, d, cc); }
    }
  }
}
// ruido 1D suave
function noise1(seed) {
  const r = rng(seed), L = 512, t = new Float32Array(L); for (let i = 0; i < L; i++) t[i] = r();
  return (x) => { const i = Math.floor(x), f = x - i, a = t[((i % L) + L) % L], b = t[(((i + 1) % L) + L) % L]; const s = f * f * (3 - 2 * f); return a + (b - a) * s; };
}
// ruido 2D (valor) para el terreno
function noise2(seed) {
  const r = rng(seed), L = 256, t = new Float32Array(L * L); for (let i = 0; i < t.length; i++) t[i] = r();
  const at = (i, j) => t[(((j % L) + L) % L) * L + (((i % L) + L) % L)];
  const n = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy; };
  return (x, y, oct = 4) => { let s = 0, a = 1, f = 1, tot = 0; for (let o = 0; o < oct; o++) { s += n(x * f + o * 17.3, y * f - o * 9.1) * a; tot += a; a *= 0.5; f *= 2.03; } return s / tot; };
}

export function buildTrackArt(T, theme, R) {
  const key = T.def.theme in { valle: 1, dunas: 1, pico: 1, neon: 1 } ? T.def.theme : 'valle';
  const tex = texSet(theme, key, R);
  const group = new THREE.Group(); group.name = 'trackArt';
  const U = { uTime: { value: 0 } };
  const N = T.N, DS = T.len / N, hw = T.hw, W = hw + OFF;
  const { px, py, pz, rx, rz, bank, curv } = T;
  const edge = hw * 0.85;

  // ---------- muestreo de superficie en índice fraccional ----------
  const P = { x: 0, y: 0, z: 0 };
  function S(s, lat, ramp = true) {
    s = ((s % N) + N) % N; const i = Math.floor(s), t = s - i, i2 = (i + 1) % N;
    const rxx = rx[i] + (rx[i2] - rx[i]) * t, rzz = rz[i] + (rz[i2] - rz[i]) * t;
    P.x = px[i] + (px[i2] - px[i]) * t + rxx * lat; P.z = pz[i] + (pz[i2] - pz[i]) * t + rzz * lat;
    P.y = ramp ? T.heightAt(i, t, lat) : py[i] + (py[i2] - py[i]) * t + lat * (bank[i] + (bank[i2] - bank[i]) * t);
    return P;
  }
  const curvS = (s) => { s = ((Math.round(s) % N) + N) % N; return curv[s]; };
  // curvatura suavizada
  const cs = new Float32Array(N); for (let i = 0; i < N; i++) { let a = 0; for (let k = -6; k <= 6; k++) a += curv[(i + k + N) % N]; cs[i] = a / 13; }

  // filas de la vuelta completa con cortes en el borde de caída de cada rampa
  function loopRows(step = 1) {
    const rows = []; for (let s = 0; s <= N; s += step) rows.push({ s });
    for (const rp of T.ramps) {
      const e = (rp.i1 + 1) % N;
      for (const se of [e, e + N]) {
        if (se <= 0 || se > N) continue;
        const k = rows.findIndex(r => r.s >= se); if (k < 0) continue;
        rows.splice(k, 0, { s: se - 0.002 }); rows[k + 1] = { s: se, brk: true }; if (rows[k + 1].s !== se) rows.splice(k + 1, 0, { s: se, brk: true });
      }
    }
    return rows;
  }
  const rows = loopRows(1);

  // ======================================================== CALZADA
  {
    const cols = new Set(); for (let k = 0; k <= 12; k++) cols.add(+(-hw + 2 * hw * k / 12).toFixed(3));
    cols.add(+edge.toFixed(3)); cols.add(-(+edge.toFixed(3))); cols.add(hw - 1.35); cols.add(-(hw - 1.35));
    const lats = [...cols].sort((a, b) => a - b);
    const g = new Geo({ aCurv: 1 });
    strip(g, rows, lats.length, (r, c) => { const p = S(r.s, lats[c]); g.v(p.x, p.y + 0.012, p.z, lats[c], r.s * DS, null, { aCurv: cs[Math.floor(r.s) % N] }); });
    const m = new THREE.Mesh(g.build(), roadMaterial(T, theme, key, tex, U)); m.receiveShadow = true; m.name = 'road'; group.add(m);
  }

  // ======================================================== PIANOS 3D (en curvas)
  {
    const mask = new Float32Array(N); for (let i = 0; i < N; i++) mask[i] = smooth(0.006, 0.012, Math.abs(cs[i]));
    const m2 = new Float32Array(N); for (let i = 0; i < N; i++) { let a = 0; for (let k = -4; k <= 4; k++) a = Math.max(a, mask[(i + k + N) % N]); m2[i] = a; }
    // pianos siempre en la recta de meta: no; en rampas: no
    for (const rp of T.ramps) for (let k = -3; k <= rp.len / DS + 3; k++) m2[(rp.i0 + k + N) % N] = 0;
    const prof = [[0, 0], [0.1, 0.05], [0.28, 0.085], [1.2, 0.1], [1.4, 0.05], [1.55, 0]];
    const inner = hw - 1.15;
    const g = new Geo();
    for (const sg of [-1, 1]) {
      let run = [];
      const flush = () => { if (run.length > 2) strip(g, run, prof.length, (r, c) => {
        const [u, y] = prof[c]; const lat = sg * (inner + u); const p = S(r.s, lat); const h = y * r.m;
        g.v(p.x, p.y + 0.015 + h, p.z, u / 1.55, r.s * DS / 4);
      }, sg < 0); run = []; };
      for (let i = 0; i <= N; i++) { const mm = m2[i % N]; if (mm > 0.02) run.push({ s: i, m: Math.min(1, mm * 1.4) }); else flush(); }
      flush();
    }
    const mat = new THREE.MeshStandardMaterial({ map: tex.curb, roughness: key === 'pico' ? 0.3 : 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 });
    if (key === 'neon') { mat.emissiveMap = tex.curb; mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = 0.6; }
    if (key === 'pico') { mat.envMapIntensity = 0.8; }
    const m = new THREE.Mesh(g.build(), mat); m.receiveShadow = true; m.castShadow = false; m.name = 'curbs'; group.add(m);
  }

  // ======================================================== SUELO FUERA DE PISTA + TERRENO
  const nz = noise2(T.def.seed * 7 + 1);
  // altura del terreno exterior (suave, nunca invade la pista)
  const coarse = []; for (let i = 0; i < N; i += 3) coarse.push(i);
  function nearestIdx(x, z) {
    let best = 0, bd = Infinity;
    for (const i of coarse) { const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    for (let k = -3; k <= 3; k++) { const i = (best + k + N) % N; const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  const reliefAmp = { valle: 1, dunas: 1.25, pico: 1.6, neon: 0.35 }[key];
  function terrainH(x, z, info) {
    const i = nearestIdx(x, z), dx = x - px[i], dz = z - pz[i], d = Math.hypot(dx, dz), lat = dx * rx[i] + dz * rz[i];
    const near = py[i] + Math.max(-W, Math.min(W, lat)) * bank[i];
    let base = near;
    if (d > W + 6) { // mezcla suave con alturas de toda la pista (evita escalones)
      let sw = 0, sh = 0; const d0 = d;
      for (const j of coarse) { const dj = Math.hypot(px[j] - x, pz[j] - z); const w = Math.exp(-(dj - d0) / 30); sw += w; sh += w * py[j]; }
      base = near + (sh / sw - near) * smooth(W + 6, W + 90, d);
    }
    const n = nz(x / 70, z / 70, 5), n2 = nz(x / 260 + 3, z / 260 - 7, 3);
    const nearA = { valle: 2.6, dunas: 5.5, pico: 4.5, neon: 2.2 }[key];
    let amp = smooth(W + 7, W + 40, d) * (nearA + 26 * smooth(70, 380, d) * (0.4 + n2)) * reliefAmp;
    let rel = (n - 0.32) * amp;
    if (key === 'dunas') rel = (Math.pow(Math.abs(Math.sin(x / 55 + n * 3.5) * Math.cos(z / 80 + n2 * 2)), 1.4) * 0.8 + n * 0.5 - 0.3) * amp * 1.2;
    if (key === 'neon') rel = (n - 0.5) * amp * 0.5 - smooth(W + 7, W + 30, d) * 0.4;
    const sink = 1 - smooth(W + 4, W + 10, d);
    if (info) { info.d = d; info.rel = rel; }
    return base + rel - 1.0 * sink;
  }
  T.groundAt = (x, z) => { const s = T.surfaceAt ? T.surfaceAt(x, z) : null; if (s && Math.abs(s.lat) < W) return s.h; return terrainH(x, z); };

  {
    const gs = tex.ground.scale;
    const toLin = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
    // --- franja fuera de pista (coincide exactamente con la física) ---
    const ga = new Geo({ aMisc: 2 });
    const edgeW = { valle: 1.6, dunas: 2.4, pico: 2.0, neon: 1.2 }[key];
    for (const sg of [-1, 1]) {
      const lats = [hw - 0.25, hw + 0.4, hw + 1.0, hw + 1.8, hw + 3, hw + 5, hw + 7.5, W - 1.5, W - 0.5, W, W + 1.5, W + 4, W + 7];
      const L = sg > 0 ? lats : lats.map(l => -l).reverse();
      strip(ga, rows, L.length, (r, c) => {
        const lat = L[c], al = Math.abs(lat); const p = S(r.s, Math.max(-W, Math.min(W, lat)));
        let y = p.y; if (al > W) { const q = S(r.s, lat, false); P.x = q.x; P.z = q.z; }
        const x = P.x, z = P.z;
        if (al > W) y -= (al - W) * 0.05;
        const e = 1 - smooth(hw + 0.1, hw + edgeW, al);
        const ao = 1 - 0.22 * smooth(W - 3, W, al) * (al <= W + 0.01 ? 1 : 0);
        ga.v(x, y - 0.01, z, x / gs, z / gs, [ao, ao, ao], { aMisc: [e, 1] });
      });
    }
    const gOff = ga.build();
    // --- terreno con relieve (malla densa en el centro) ---
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < N; i++) { minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]); minZ = Math.min(minZ, pz[i]); maxZ = Math.max(maxZ, pz[i]); }
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, HS = Math.max(maxX - minX, maxZ - minZ) / 2 + 650;
    const GN = 220, gt = new Geo({ aMisc: 2 }), info = {};
    const warp = (u) => Math.sign(u) * Math.pow(Math.abs(u), 1.7);
    const cA = { valle: ['#7fbf4a', '#4f9a35', '#8a8f7a'], dunas: ['#f6e2b4', '#e8c88e', '#c9935e'], pico: ['#f4f8ff', '#cfe0fa', '#6f7f99'], neon: ['#2a1f48', '#140f28', '#0a0818'] }[key].map(toLin);
    const hs = new Float32Array((GN + 1) * (GN + 1));
    const ps = [];
    for (let j = 0; j <= GN; j++) for (let k = 0; k <= GN; k++) {
      const x = cx + warp(k / GN * 2 - 1) * HS, z = cz + warp(j / GN * 2 - 1) * HS;
      const h = terrainH(x, z, info); hs[j * (GN + 1) + k] = h; ps.push([x, z, info.d, info.rel]);
    }
    for (let j = 0; j <= GN; j++) for (let k = 0; k <= GN; k++) {
      const id = j * (GN + 1) + k, [x, z, d, rel] = ps[id], h = hs[id];
      // pendiente aproximada para roca en laderas
      const hx = hs[j * (GN + 1) + Math.min(GN, k + 1)] - hs[j * (GN + 1) + Math.max(0, k - 1)], hz = hs[Math.min(GN, j + 1) * (GN + 1) + k] - hs[Math.max(0, j - 1) * (GN + 1) + k];
      const dxk = Math.max(0.5, Math.abs(ps[j * (GN + 1) + Math.min(GN, k + 1)][0] - ps[j * (GN + 1) + Math.max(0, k - 1)][0]));
      const dzk = Math.max(0.5, Math.abs(ps[Math.min(GN, j + 1) * (GN + 1) + k][1] - ps[Math.max(0, j - 1) * (GN + 1) + k][1]));
      const slope = Math.hypot(hx / dxk, hz / dzk);
      const t1 = Math.min(1, Math.max(0, rel / 14 + 0.5));
      let c = [cA[0][0] + (cA[1][0] - cA[0][0]) * t1, cA[0][1] + (cA[1][1] - cA[0][1]) * t1, cA[0][2] + (cA[1][2] - cA[0][2]) * t1];
      const rk = smooth(0.45, 0.8, slope); c = [c[0] + (cA[2][0] - c[0]) * rk, c[1] + (cA[2][1] - c[1]) * rk, c[2] + (cA[2][2] - c[2]) * rk];
      const base = toLin(theme.off); const nb = 1 - smooth(W, W + 30, d); // cerca del muro igual que la zona exterior
      c = [c[0] + (1 - c[0]) * nb, c[1] + (1 - c[1]) * nb, c[2] + (1 - c[2]) * nb];
      gt.v(x, h - 0.02, z, x / gs, z / gs, c, { aMisc: [0, 1 - smooth(W + 8, W + 70, d)] });
    }
    for (let j = 0; j < GN; j++) for (let k = 0; k < GN; k++) { const a = j * (GN + 1) + k, b = a + 1, c = a + GN + 1, d = c + 1; gt.tri(a, c, b); gt.tri(b, c, d); }
    const gTer = gt.build();
    // cerca de la pista el color del terreno es blanco (tinte lo da el material), igual que la franja
    const merged = mergeGeometries([gOff, gTer]);
    const m = new THREE.Mesh(merged, groundMaterial(theme, key, tex, U)); m.receiveShadow = true; m.name = 'ground'; group.add(m);
  }

  // ======================================================== MUROS / BARRERAS
  const wallRows = loopRows(1).filter(r => !r.brk || true);
  const n1 = noise1(T.def.seed * 3 + 5);
  function wallSweep(g, profFn, opts = {}) {
    for (const sg of [-1, 1]) {
      const pr0 = profFn(0, sg); const nc = pr0.length;
      strip(g, wallRows, nc, (r, c) => {
        const pr = profFn(r.s, sg)[c]; const [u, y] = pr;
        const lat = sg * (W + u); const base = S(r.s, sg * W).y;
        S(r.s, lat, false);
        g.v(P.x, base + y, P.z, r.s * DS / (opts.uScale || 1), pr[2] !== undefined ? pr[2] : y, pr[3] || null, opts.extra ? opts.extra(r.s, sg, pr) : null);
      }, sg < 0);
    }
  }
  const castAll = (m) => { m.castShadow = true; m.receiveShadow = true; group.add(m); return m; };

  if (key === 'valle') {
    // barrera de hormigón pintada a franjas + paneles publicitarios + pilas de neumáticos en curvas
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
    x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, 128, 64); x.fillStyle = theme.wall; x.fillRect(128, 0, 128, 64);
    x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 0, 3, 64); x.fillRect(128, 0, 3, 64);
    const gr = x.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(0.85, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0.2)');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 64);
    const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace; bt.wrapS = THREE.RepeatWrapping; bt.anisotropy = 8;
    const g = new Geo();
    const prof = [[-0.05, -0.3, 0], [0, 0.0, 0.0], [0, 0.75, 0.55], [0.08, 0.95, 0.75], [0.3, 1.02, 0.9], [0.55, 0.95, 1], [0.65, 0.75, 1], [0.65, -0.3, 1]];
    wallSweep(g, () => prof, { uScale: 6 });
    // paneles publicitarios en las rectas (con postes): cara delantera en atlas, trasera a franjas
    const ga = new Geo(); const r = rng(T.def.seed + 99);
    for (const sg of [-1, 1]) {
      let s = 6; let k = (r() * 8) | 0;
      while (s < N - 6) {
        const len = 9 / DS; let ok = true; for (let q = 0; q <= len; q++) if (Math.abs(cs[Math.floor(s + q) % N]) > 0.005) { ok = false; break; }
        if (!ok) { s += 2; continue; }
        const cell = k++ % 8, u0 = (cell % 2) * 0.5, v0 = 1 - ((cell / 2) | 0) * 0.25 - 0.25;
        const segs = 4, y0 = 1.05, y1 = 2.3, uo = 0.32;
        const b = ga.n;
        for (let q = 0; q <= segs; q++) {
          const ss = s + len * q / segs, base = S(ss, sg * W).y; S(ss, sg * (W + uo), false);
          const uu = sg > 0 ? u0 + 0.5 * q / segs : u0 + 0.5 - 0.5 * q / segs;
          ga.v(P.x, base + y0, P.z, uu, v0); ga.v(P.x, base + y1, P.z, uu, v0 + 0.25);
        }
        for (let q = 0; q < segs; q++) { const a = b + q * 2; if (sg > 0) { ga.tri(a, a + 2, a + 1); ga.tri(a + 1, a + 2, a + 3); } else { ga.tri(a, a + 1, a + 2); ga.tri(a + 1, a + 3, a + 2); } }
        // trasera
        const bb = g.n;
        for (let q = 0; q <= segs; q++) { const ss = s + len * q / segs, base = S(ss, sg * W).y; S(ss, sg * (W + uo + 0.06), false); g.v(P.x, base + y0, P.z, ss * DS / 6, 0.5); g.v(P.x, base + y1 + 0.08, P.z, ss * DS / 6, 0.9); }
        for (let q = 0; q < segs; q++) { const a = bb + q * 2; if (sg > 0) { g.tri(a, a + 1, a + 2); g.tri(a + 1, a + 3, a + 2); } else { g.tri(a, a + 2, a + 1); g.tri(a + 1, a + 2, a + 3); } }
        s += len + 1.5 / DS + (r() < 0.3 ? 20 / DS : 0);
      }
    }
    castAll(new THREE.Mesh(g.build(), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.55 })));
    const adMat = new THREE.MeshStandardMaterial({ map: tex.ads, roughness: 0.4, emissiveMap: tex.ads, emissive: 0xffffff, emissiveIntensity: 0.12 });
    castAll(new THREE.Mesh(ga.build(), adMat));
    // pilas de neumáticos en el exterior de las curvas cerradas
    const tires = []; const step = 0.78 / DS;
    for (let s = 0; s < N; s += step) {
      const cv = cs[Math.floor(s) % N]; if (Math.abs(cv) < 0.011) continue;
      const sg = cv > 0 ? 1 : -1; const lat = sg * (W - 0.42); const p = S(s, lat);
      const col = Math.floor(s / step) % 4 < 2 ? 0 : 1;
      for (let lv = 0; lv < 3; lv++) tires.push([p.x, p.y + 0.15 + lv * 0.29, p.z, col, lv]);
    }
    if (tires.length) {
      const tg = new THREE.TorusGeometry(0.3, 0.14, 4, 9); tg.rotateX(Math.PI / 2);
      const im = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ roughness: 0.75 }), tires.length);
      const M = new THREE.Matrix4(), cW = new THREE.Color('#f2f2f2'), cR = new THREE.Color(theme.wall), cB = new THREE.Color('#1c1c22');
      tires.forEach((t, i) => { M.makeRotationY(i * 0.7); M.setPosition(t[0], t[1], t[2]); im.setMatrixAt(i, M); im.setColorAt(i, t[4] === 1 ? cB : (t[3] ? cR : cW)); });
      castAll(im);
    }
  } else if (key === 'dunas') {
    // muro de roca arenisca estratificada, irregular
    const g = new Geo();
    const prof = (s, sg) => {
      const n = n1(s * 0.09 + (sg > 0 ? 0 : 200)), m = n1(s * 0.31 + (sg > 0 ? 50 : 300)), h = 0.85 + n * 0.75 + m * 0.3;
      const j = (k) => (n1(s * 0.5 + k * 13.7 + sg * 77) - 0.5) * 0.5;
      return [[-0.3, -0.4], [j(1) * 0.3, 0.0], [j(2) * 0.5 - 0.05, h * 0.35], [0.1 + j(3), h * 0.7], [0.3 + j(4), h * 0.95], [0.6 + j(5), h + m * 0.2], [1.1 + j(6), h * 0.85], [1.6, h * 0.4], [2.1, -0.5]].map(([u, y]) => [u, y, y / 2.5]);
    };
    wallSweep(g, prof, { uScale: 5 });
    const rt = tex.rock; rt.map.wrapS = rt.map.wrapT = THREE.RepeatWrapping;
    const rockMat = new THREE.MeshStandardMaterial({ map: rt.map, normalMap: rt.normal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.92, flatShading: false });
    castAll(new THREE.Mesh(g.build(), rockMat));
    // pilares de arenisca dispersos sobre el muro bajo: marcan el límite sin tapar el decorado
    const pil = []; const rr = rng(T.def.seed + 7);
    for (const sg of [-1, 1]) for (let s = rr() * 10; s < N; s += (26 + rr() * 22) / DS) {
      S(s, sg * (W + 0.7), false); const b = S(s, sg * W).y; pil.push([P.x, b, P.z, 1.9 + rr() * 1.6, rr() * 6.3, 0.8 + rr() * 0.4]);
    }
    if (pil.length) {
      const pg = new THREE.CylinderGeometry(0.55, 0.85, 1, 7, 3); pg.translate(0, 0.5, 0);
      const pp = pg.attributes.position; for (let k = 0; k < pp.count; k++) { const y = pp.getY(k); const w = 1 + 0.12 * Math.sin(y * 9 + k); pp.setX(k, pp.getX(k) * w); pp.setZ(k, pp.getZ(k) * w); }
      const uvA = pg.attributes.uv; for (let k = 0; k < uvA.count; k++) uvA.setY(k, uvA.getY(k) * 0.9);
      pg.computeVertexNormals();
      const im = new THREE.InstancedMesh(pg, rockMat, pil.length); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
      pil.forEach((q, k) => { Q.setFromAxisAngle(V.set(0, 1, 0), q[4]); M.compose(V.set(q[0], q[1] - 0.3, q[2]), Q, Sc.set(q[5], q[3], q[5])); im.setMatrixAt(k, M); });
      castAll(im);
    }
  } else if (key === 'pico') {
    // muro macizo de nieve compactada (~1.4 m): cara interior de bloques de hielo azulado, corona de nieve
    // con visera que sobresale hacia la pista y carámbanos colgando bajo ella. Balizas azules cada 14 m.
    const g = new Geo();
    const ice = [0.42, 0.6, 0.9], iceM = [0.62, 0.78, 0.98], snowC = [1, 1, 1], mid = [0.85, 0.92, 1.0];
    const hAt = (s, sg) => 1.3 + n1(s * 0.07 + (sg > 0 ? 0 : 99)) * 0.35;
    const prof = (s, sg) => { const h = hAt(s, sg); const j = (k) => (n1(s * 0.4 + k * 9.1 + sg * 31) - 0.5) * 0.1;
      return [[-0.1, -0.3, ice], [0.0, 0.0, ice], [0.0 + j(1), h * 0.48, iceM], [0.03 + j(2), h * 0.84, mid], [-0.16, h * 0.95, snowC], [-0.14, h * 1.06, snowC], [0.25 + j(3), h * 1.16, snowC], [0.9 + j(4), h * 1.18, snowC], [1.7 + j(5), h * 1.02, snowC], [2.7, h * 0.55, snowC], [3.5, -0.3, snowC]].map(([u, y, c]) => [u, y, y / 6 + u / 6, c]); };
    wallSweep(g, prof, { uScale: 6 });
    const snowMat = new THREE.MeshStandardMaterial({ map: tex.ground.map, normalMap: tex.ground.normal, roughnessMap: tex.ground.rough, roughness: 1, color: 0xf4f8ff, vertexColors: true });
    castAll(new THREE.Mesh(g.build(), snowMat));
    // carámbanos bajo la visera
    const ic = []; const rr = rng(T.def.seed + 17);
    for (const sg of [-1, 1]) for (let s = rr() * 2; s < N; s += (0.7 + rr() * 1.3) / DS) {
      const h = hAt(s, sg); S(s, sg * (W - 0.12), false); const b = S(s, sg * W).y; ic.push([P.x, b + h * 0.96, P.z, 0.25 + rr() * rr() * 0.75, 0.6 + rr() * 0.6]);
    }
    const icg = new THREE.ConeGeometry(0.07, 1, 5, 1); icg.rotateX(Math.PI); icg.translate(0, -0.5, 0);
    const icm = new THREE.MeshStandardMaterial({ color: 0xcfeaff, roughness: 0.08, metalness: 0.1, emissive: 0x3a6aa8, emissiveIntensity: 0.35, envMapIntensity: 1.4 });
    const icIM = new THREE.InstancedMesh(icg, icm, ic.length); { const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
      ic.forEach((q, k) => { M.compose(V.set(q[0], q[1], q[2]), Q, Sc.set(q[4], q[3], q[4])); icIM.setMatrixAt(k, M); }); }
    icIM.receiveShadow = false; group.add(icIM);
    // balizas: postes azules con reflectante sobre la corona
    const railMat = new THREE.MeshStandardMaterial({ color: theme.wall, metalness: 0.3, roughness: 0.35, emissive: theme.wall, emissiveIntensity: 0.25 });
    const posts = []; for (let s = 0; s < N; s += 14 / DS) for (const sg of [-1, 1]) { S(s, sg * (W + 0.4), false); const b = S(s, sg * W).y; posts.push([P.x, b + hAt(s, sg) * 1.12, P.z]); }
    const pg = new THREE.CylinderGeometry(0.08, 0.1, 1.1, 6); pg.translate(0, 0.55, 0);
    const im = new THREE.InstancedMesh(pg, railMat, posts.length); const M = new THREE.Matrix4();
    posts.forEach((p, i) => { M.makeTranslation(p[0], p[1], p[2]); im.setMatrixAt(i, M); }); castAll(im);
  } else {
    // neon: barrera metálica oscura con franjas de neón animadas (cian a la izquierda, magenta a la derecha)
    const g = new Geo({ aMisc: 2, aNeon: 3 });
    const prof = [[0, -0.2, -0.2, 1], [0, 1.3, 1.3, 1], [0, 1.3, 1.3, 0], [0.12, 1.45, 1.45, 0], [0.12, 1.45, 1.45, 2], [0.5, 1.45, 1.45, 2], [0.5, 1.45, 1.45, 0], [0.6, 1.3, 1.3, 0], [0.6, -0.2, -0.2, 0]];
    const cL = new THREE.Color(theme.curb[0]), cR = new THREE.Color(theme.curb[1]);
    for (const sg of [-1, 1]) {
      const cc = sg > 0 ? cR : cL;
      strip(g, wallRows, prof.length, (r, c) => {
        const [u, y, v, f] = prof[c]; const lat = sg * (W + u); const base = S(r.s, sg * W).y; S(r.s, lat, false);
        g.v(P.x, base + y, P.z, r.s * DS, v, null, { aMisc: [f === 1 ? 1 : 0, f === 2 ? 0.35 : 0], aNeon: [cc.r, cc.g, cc.b] });
      }, sg < 0);
    }
    castAll(new THREE.Mesh(g.build(), neonWallMaterial(U, tex.env)));
  }

  // ======================================================== CALCAS (flechas de curva, logo)
  {
    const g = new Geo();
    const quad = (s0, lat0, Lf, Wd, cell, flipU) => { // Lf metros hacia delante, Wd ancho
      const cu = (cell % 2) * 0.5, cv = 1 - ((cell / 2) | 0) * 0.5 - 0.5; const nA = 4, nL = 4, b = g.n;
      for (let a = 0; a <= nA; a++) for (let l = 0; l <= nL; l++) {
        const s = s0 + (Lf * a / nA) / DS, lat = lat0 + (l / nL - 0.5) * Wd; const p = S(s, lat);
        const uu = flipU ? 1 - l / nL : l / nL; g.v(p.x, p.y + 0.025, p.z, cu + uu * 0.5, cv + a / nA * 0.5);
      }
      for (let a = 0; a < nA; a++) for (let l = 0; l < nL; l++) { const i0 = b + a * (nL + 1) + l, i1 = i0 + 1, i2 = i0 + nL + 1, i3 = i2 + 1; g.tri(i0, i1, i2); g.tri(i1, i3, i2); }
    };
    // flechas antes de cada curva fuerte (apuntan hacia el giro, en la mitad exterior)
    let last = -999; const rampNear = (s) => T.ramps.some(rp => { const d = ((s - rp.i0) % N + N) % N; return d < rp.len / DS + 10 || d > N - 12; });
    for (let i = 0; i < N; i++) {
      const c = Math.abs(cs[i]); if (c < 0.014) continue;
      let peak = true; for (let k = -10; k <= 10; k++) if (Math.abs(cs[(i + k + N) % N]) > c) { peak = false; break; }
      if (!peak || i - last < 50) continue; last = i;
      const sg = cs[i] > 0 ? 1 : -1; // gira a la izquierda → flecha hacia la izquierda; colocada en el exterior (derecha)
      for (let k = 0; k < 3; k++) { const s = (i - 22 + k * 4 + N) % N; if (rampNear(s)) continue; quad(s, sg * (hw * 0.45), 4.2, 4.2, 0, sg > 0); }
    }
    // logotipo tras la meta y flechas de dirección
    quad(8 / DS, 0, 7, 7, 2, false);
    const mat = new THREE.MeshStandardMaterial({ map: tex.decals, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    if (key === 'neon') { mat.emissiveMap = tex.decals; mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = 1.2; }
    mat.opacity = key === 'neon' ? 0.95 : 0.88;
    const m = new THREE.Mesh(g.build(), mat); m.receiveShadow = true; m.renderOrder = 1; m.name = 'decals'; group.add(m);
  }

  // ======================================================== PLACAS TURBO
  if (T.pads.length) {
    const L = 6.4, Wd = 5.0, g = new Geo(), gf = new Geo();
    for (const pd of T.pads) {
      // marco local rígido de la placa (centro + tangente/derecha en pd.i): en el interior de curvas cerradas
      // con |lat| grande, S(s, lat) comprimía la longitud casi a cero (placa aplastada en cuña)
      const ci = pd.i % N, c0 = S(ci, pd.lat), cx0 = c0.x, cz0 = c0.z, ftx = T.tx[ci], ftz = T.tz[ci], frx = rx[ci], frz = rz[ci];
      const LP = (al, la) => { const x = cx0 + ftx * al + frx * la, z = cz0 + ftz * al + frz * la; P.x = x; P.z = z; P.y = T.surfaceAt(x, z, ci).h; return P; };
      const nA = 8, nL = 4, b = g.n;
      for (let a = 0; a <= nA; a++) for (let l = 0; l <= nL; l++) {
        const p = LP(-L / 2 + L * a / nA, (l / nL - 0.5) * Wd);
        g.v(p.x, p.y + 0.045, p.z, (l / nL) * 2 - 1, L * a / nA);
      }
      for (let a = 0; a < nA; a++) for (let l = 0; l < nL; l++) { const i0 = b + a * (nL + 1) + l, i1 = i0 + 1, i2 = i0 + nL + 1, i3 = i2 + 1; g.tri(i0, i1, i2); g.tri(i1, i3, i2); }
      // marco metálico elevado (7 cm) con bisel, rodeando la placa: anillo de perfil [fuera-abajo, fuera-arriba, dentro-arriba, dentro-abajo]
      const ring = []; const hl = Wd / 2, ha = L / 2, nS = 8;
      const push = (al, la, ia, il) => ring.push([al, la, ia, il]); // posición en (along, lat) y dirección hacia dentro
      for (let k = 0; k < nS; k++) push(-ha + L * k / nS, -hl, 0, 1);
      for (let k = 0; k < 2; k++) push(ha, -hl + Wd * k / 2, -1, 0);
      for (let k = 0; k < nS; k++) push(ha - L * k / nS, hl, 0, -1);
      for (let k = 0; k < 2; k++) push(-ha, hl - Wd * k / 2, 1, 0);
      const prof = [[-0.06, 0.0], [-0.02, 0.075], [0.2, 0.075], [0.24, 0.05]];
      const rb = gf.n;
      ring.forEach(([al, la, ia, il], k) => {
        // en las esquinas, dirección diagonal
        const prev = ring[(k - 1 + ring.length) % ring.length]; let dA = ia + (prev[2] !== ia || prev[3] !== il ? prev[2] : 0), dL = il + (prev[2] !== ia || prev[3] !== il ? prev[3] : 0);
        for (const [o, y] of prof) { const p = LP(al + dA * o, la + dL * o); gf.v(p.x, p.y + 0.03 + y, p.z, o, y); }
      });
      const nr = ring.length, np = prof.length;
      for (let k = 0; k < nr; k++) { const k2 = (k + 1) % nr; for (let c = 0; c < np - 1; c++) { const a = rb + k * np + c, b2 = rb + k2 * np + c; gf.tri(a, a + 1, b2); gf.tri(a + 1, b2 + 1, b2); } }
    }
    const m = new THREE.Mesh(g.build(), padMaterial(U, L, key)); m.receiveShadow = true; m.name = 'pads'; group.add(m);
    const fm = new THREE.Mesh(gf.build(), new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.85, roughness: 0.28, envMapIntensity: 1.2 }));
    fm.receiveShadow = true; fm.name = 'padFrames'; group.add(fm);
  }

  // ======================================================== RAMPAS (panel de salto)
  if (T.ramps.length) {
    const g = new Geo(); const lim = edge + 1.5;
    const lats = []; for (let k = 0; k <= 16; k++) lats.push(-lim + 2 * lim * k / 16); lats.push(edge, -edge, edge - 0.2, -(edge - 0.2)); lats.sort((a, b) => a - b);
    for (const rp of T.ramps) {
      const sEnd = rp.i0 + rp.len / DS + 1 - 0.003; const rws = [];
      for (let s = rp.i0; s < sEnd; s += 0.5) rws.push({ s }); rws.push({ s: sEnd });
      strip(g, rws, lats.length, (r, c) => { const p = S(r.s, lats[c]); g.v(p.x, p.y + 0.03, p.z, lats[c], (r.s - rp.i0) * DS); });
      // cara frontal vertical (caída)
      const b = g.n;
      for (let c = 0; c < lats.length; c++) {
        const top = S(sEnd, lats[c]); const tx = top.x, ty = top.y, tz = top.z; const bot = S(sEnd + 0.003, lats[c]);
        g.v(tx, ty + 0.03, tz, lats[c], -0.01); g.v(tx, Math.min(bot.y, ty) - 0.05, tz, lats[c], -(ty - bot.y) - 0.01);
      }
      for (let c = 0; c < lats.length - 1; c++) { const a = b + c * 2; g.tri(a, a + 2, a + 1); g.tri(a + 1, a + 2, a + 3); }
    }
    const L = T.ramps[0].len;
    const m = new THREE.Mesh(g.build(), rampMaterial(U, edge, L, key)); m.material.side = THREE.DoubleSide; m.receiveShadow = true; m.castShadow = true; m.name = 'ramps'; group.add(m);
  }

  return {
    group,
    update(dt, time, camera) { U.uTime.value = time || 0; if (camera) window.__taCam = camera; },
  };
}
