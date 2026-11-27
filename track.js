// =====================================================================
// track.js — DATOS Y GEOMETRÍA DE LA PISTA (propiedad: integrador / física)
// API estable usada por TODOS los módulos. No cambiar firmas sin coordinar.
//
// buildTrackData(def) → Track:
//   N, len, hw (semi-ancho de calzada m), OFF (ancho zona fuera de pista m)
//   px,py,pz  Float32Array  centro de la calzada (y = altura sin rampas)
//   tx,tz     tangente horizontal normalizada (sentido de carrera)
//   rx,rz     vector "derecha" horizontal = (-tz, tx)
//   grade     pendiente dy/ds a lo largo
//   bank      pendiente lateral: altura += lat * bank[i]   (peralte; lat>0 = derecha)
//   curv      curvatura rad/m (>0 = curva a la izquierda)
//   heading   rumbo θ de la tangente (forward = (sinθ, cosθ))
//   ramps     [{i0, i1, h, len}]  pads [{i, lat, pos, heading}]  boxes [{i, lat, pos}]
//             (def.pads [f, lat, inside?]: si inside, lat se coloca en el interior de la curva; def.cuts [f0, f1, |lat|])
//   colliders [] (los rellena props.js: {x, z, r})
//   nearest(x, z, hint) → índice
//   surfaceAt(x, z, hint) → {i, t, lat, along, h, type:'road'|'off'|'wall', normal:Vector3, grade}
//   pointAt(i, lat, out?) → Vector3 sobre la superficie (incluye peralte, sin rampa)
//   heightAt(i, t, lat) → altura incluyendo peralte y rampas
//   gridSlot(slot) → {pos, heading, i, lat}  posiciones de salida
//   — v2 — rampH Float32Array (altura extra de rampa por muestra; perfil cóncavo con borde vertical)
//   line Float32Array  lateral de la trazada ideal (m) ; lineCurv curvatura de esa trazada (rad/m)
//   shortcuts [{i0, i1, lat}] atajos por fuera de pista (def.cuts) — los usa la IA con turbo
//   def.sc escala x,z propia del circuito ; def.bankMul multiplica el peralte
//   — v3 — def.crests [f, largo, alto] lomas en la rasante (se ven en py; despegue natural a alta velocidad)
//   crests [{i0, i1, h}]
// =====================================================================
import * as THREE from 'three';
import { SAMPLE, clamp, wrapA, lerp, TRACK_SCALE } from './config.js';

export const OFF = 11;     // zona de hierba/arena entre la calzada y el muro
export const WALL_PAD = 1.0;

function catmull(p0, p1, p2, p3, t) { const t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }

export function buildTrackData(def) {
  const SC = TRACK_SCALE * (def.sc || 1), cp = def.cp.map(([x, z, h]) => [x * SC, z * SC, h]), n = cp.length, SEG = 40, raw = [];
  for (let i = 0; i < n; i++) {
    const a = cp[(i - 1 + n) % n], b = cp[i], c = cp[(i + 1) % n], d = cp[(i + 2) % n];
    for (let k = 0; k < SEG; k++) { const t = k / SEG; raw.push([catmull(a[0], b[0], c[0], d[0], t), catmull(a[1], b[1], c[1], d[1], t), catmull(a[2], b[2], c[2], d[2], t)]); }
  }
  raw.push(...raw.splice(0, SEG / 2)); // meta en mitad de la primera recta
  let L = 0; const acc = [0];
  for (let i = 1; i <= raw.length; i++) { const p = raw[i - 1], q = raw[i % raw.length]; L += Math.hypot(q[0] - p[0], q[1] - p[1]); acc.push(L); }
  const N = Math.round(L / SAMPLE);
  const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = i * L / N; while (acc[j + 1] < s) j++;
    const f = (s - acc[j]) / (acc[j + 1] - acc[j]); const p = raw[j], q = raw[(j + 1) % raw.length];
    px[i] = lerp(p[0], q[0], f); pz[i] = lerp(p[1], q[1], f); py[i] = lerp(p[2], q[2], f);
  }
  // suavizar alturas
  for (let pass = 0; pass < 3; pass++) { const c = py.slice(); for (let i = 0; i < N; i++) { let s = 0; for (let k = -4; k <= 4; k++) s += c[(i + k + N) % N]; py[i] = s / 9; } }
  // crestas / lomas (def.crests [fracción, largo m, altura m]): joroba cos² sobre la rasante. Con la velocidad
  // punta el kart despega en la cima (vuelo corto + pirueta con turbo) — colocarlas en rectas.
  for (const [f, len, hh] of def.crests || []) {
    const c0 = Math.round(f * N), half = Math.max(2, Math.round(len / SAMPLE / 2));
    for (let k = -half; k <= half; k++) { const u = Math.cos(k / half * Math.PI / 2); py[((c0 + k) % N + N) % N] += hh * u * u; }
  }
  const tx = new Float32Array(N), tz = new Float32Array(N), rx = new Float32Array(N), rz = new Float32Array(N), heading = new Float32Array(N);
  const grade = new Float32Array(N), curv = new Float32Array(N), bank = new Float32Array(N), rampH = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N; const dx = px[b] - px[a], dz = pz[b] - pz[a], l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l; tz[i] = dz / l; rx[i] = -tz[i]; rz[i] = tx[i]; heading[i] = Math.atan2(tx[i], tz[i]);
    grade[i] = (py[b] - py[a]) / (2 * SAMPLE);
  }
  // θ creciente gira hacia la izquierda del piloto ⇒ curv>0 = curva a la izquierda
  for (let i = 0; i < N; i++) curv[i] = wrapA(heading[(i + 4) % N] - heading[(i - 4 + N) % N]) / (8 * SAMPLE);
  // peralte: borde exterior más alto. curv>0 ⇒ giro a la izquierda ⇒ derecha (lat>0) más alta
  const BM = def.bankMul || 1;
  for (let i = 0; i < N; i++) bank[i] = clamp(curv[i] * 6.5 * BM, -0.2, 0.2);
  for (let pass = 0; pass < 4; pass++) { const c = bank.slice(); for (let i = 0; i < N; i++) { let s = 0; for (let k = -5; k <= 5; k++) s += c[(i + k + N) % N]; bank[i] = s / 11; } }

  const T = { def, N, len: L, hw: def.hw, OFF, px, py, pz, tx, tz, rx, rz, heading, grade, curv, bank, rampH, colliders: [] };

  // rampas (cuña: sube linealmente y cae de golpe → despegue)
  T.crests = (def.crests || []).map(([f, len, hh]) => { const c0 = Math.round(f * N), half = Math.max(2, Math.round(len / SAMPLE / 2)); return { i0: ((c0 - half) % N + N) % N, i1: (c0 + half) % N, h: hh }; });
  T.ramps = (def.ramps || []).map(([f, len, h]) => {
    const i0 = Math.round(f * N) % N, nS = Math.max(2, Math.round(len / SAMPLE));
    // perfil cóncavo: arranca suave y se empina en el borde → despegue alto y limpio
    for (let k = 0; k <= nS; k++) rampH[(i0 + k) % N] = h * Math.pow(k / nS, 1.7);
    return { i0, i1: (i0 + nS) % N, h, len: nS * SAMPLE };
  });

  T.nearest = (x, z, hint = 0) => {
    const h0 = ((hint | 0) % N + N) % N; let best = h0, bd = Infinity;
    for (let k = -24; k <= 24; k++) { const i = (h0 + k + N) % N; const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    if (bd > 60 * 60) { for (let i = 0; i < N; i++) { const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } } }
    return best;
  };
  const rampAt = (i, t, lat) => {
    const r0 = rampH[i], r1 = rampH[(i + 1) % N]; if (r0 === 0 && r1 === 0) return 0;
    let h = (r1 === 0 && r0 > 0) ? r0 : lerp(r0, r1, t); // borde vertical al final
    const edge = T.hw * 0.85; const a = Math.abs(lat);
    if (a > edge) h *= clamp(1 - (a - edge) / 1.5, 0, 1);
    return h;
  };
  T.heightAt = (i, t, lat) => { const i2 = (i + 1) % N; return lerp(py[i], py[i2], t) + lat * lerp(bank[i], bank[i2], t) + rampAt(i, t, lat); };
  const _n = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3();
  T.surfaceAt = (x, z, hint = 0) => {
    let i = T.nearest(x, z, hint);
    // proyectar sobre el segmento i→i+1 o i-1→i
    let i2 = (i + 1) % N, dx = x - px[i], dz = z - pz[i];
    let al = dx * tx[i] + dz * tz[i];
    if (al < 0) { i = (i - 1 + N) % N; i2 = (i + 1) % N; dx = x - px[i]; dz = z - pz[i]; al = dx * tx[i] + dz * tz[i]; }
    const t = clamp(al / SAMPLE, 0, 1);
    const lat = dx * rx[i] + dz * rz[i];
    const a = Math.abs(lat);
    const type = a < T.hw ? 'road' : a < T.hw + OFF ? 'off' : 'wall';
    const h = T.heightAt(i, t, clamp(lat, -(T.hw + OFF), T.hw + OFF));
    const g = lerp(grade[i], grade[i2], t), b = lerp(bank[i], bank[i2], t);
    _f.set(tx[i], g, tz[i]).normalize(); _r.set(rx[i], b, rz[i]).normalize();
    _n.crossVectors(_r, _f).normalize(); if (_n.y < 0) _n.negate();
    return { i, t, lat, along: i + t, h, type, normal: _n.clone(), grade: g };
  };
  T.pointAt = (i, lat, out = new THREE.Vector3()) => { i = ((i % N) + N) % N; return out.set(px[i] + rx[i] * lat, py[i] + lat * bank[i], pz[i] + rz[i] * lat); };
  // lado interior de la curva en i (lat<0 = izquierda): curv>0 = curva a la izquierda
  const inside = (i) => { let c = 0; for (let k = -10; k <= 10; k++) c += curv[(i + k + N) % N]; return c > 0 ? -1 : 1; };
  T.pads = (def.pads || []).map(([f, lat, inn]) => { const i = Math.round(f * N) % N; if (inn) lat = Math.abs(lat) * inside(i); return { i, lat, pos: T.pointAt(i, lat), heading: heading[i] }; });
  T.boxes = [];
  for (const f of def.boxes || []) { const i = Math.round(f * N) % N; for (const lat of [-6, -2, 2, 6]) T.boxes.push({ i, lat, pos: T.pointAt(i, lat), t: 0 }); }
  T.gridSlot = (slot) => {
    const row = Math.floor(slot / 2), side = slot % 2; const back = 3 + row * 4 + (side ? 2 : 0);
    const i = (N - back) % N, lat = side ? 3.2 : -3.2;
    return { pos: T.pointAt(i, lat), heading: heading[i], i, lat, prog: i - N };
  };
  // ---- trazada ideal (mínima curvatura, relajación multiescala) ----
  {
    const line = new Float32Array(N), W = T.hw - 2.4;
    for (const K of [16, 10, 6, 3]) for (let it = 0; it < 60; it++) for (let i = 0; i < N; i++) {
      const a = (i - K + N) % N, b = (i + K) % N;
      const mx = (px[a] + rx[a] * line[a] + px[b] + rx[b] * line[b]) * 0.5, mz = (pz[a] + rz[a] * line[a] + pz[b] + rz[b] * line[b]) * 0.5;
      const l = (mx - px[i]) * rx[i] + (mz - pz[i]) * rz[i];
      line[i] = clamp(line[i] + (l - line[i]) * 0.6, -W, W);
    }
    // suavizado final
    for (let pass = 0; pass < 6; pass++) { const c = line.slice(); for (let i = 0; i < N; i++) line[i] = (c[(i - 1 + N) % N] + 2 * c[i] + c[(i + 1) % N]) / 4; }
    const lcurv = new Float32Array(N), lx = new Float32Array(N), lz = new Float32Array(N);
    for (let i = 0; i < N; i++) { lx[i] = px[i] + rx[i] * line[i]; lz[i] = pz[i] + rz[i] * line[i]; }
    for (let i = 0; i < N; i++) {
      const a = (i - 4 + N) % N, b = (i + 4) % N;
      const h1 = Math.atan2(lx[i] - lx[a], lz[i] - lz[a]), h2 = Math.atan2(lx[b] - lx[i], lz[b] - lz[i]);
      const d = Math.hypot(lx[b] - lx[a], lz[b] - lz[a]) || 1; lcurv[i] = wrapA(h2 - h1) / (d * 0.5);
    }
    T.line = line; T.lineCurv = lcurv;
  }
  // atajos: [fracción inicio, fracción fin, lateral] (por la zona exterior, normalmente con placa turbo)
  T.shortcuts = (def.cuts || []).map(([f0, f1, mag]) => { const i0 = Math.round(f0 * N) % N, i1 = Math.round(f1 * N) % N; const mid = i1 >= i0 ? (i0 + i1) >> 1 : ((i0 + i1 + N) >> 1) % N; return { i0, i1, lat: Math.abs(mag) * inside(mid) }; });
  return T;
}
