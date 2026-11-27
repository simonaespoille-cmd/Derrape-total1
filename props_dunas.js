// =====================================================================
// props_dunas.js — Dunas Doradas (atardecer): saguaros con costillas, palmeras con frondas al viento,
//   ruinas originales (columnas rotas, arcos, templo escalonado con disco solar), oasis con agua animada,
//   chimeneas de roca (hoodoos), mercado de toldos a rayas, rodadoras que cruzan, mesetas en el horizonte.
// buildDunas(S)
// =====================================================================
import * as THREE from 'three';
import { part, merge, xform, mat, Batch, Kind, windify, blob, grad, waterMat, noise3 } from './props_lib.js';
import { horizon, closeCommon } from './props_common.js';

const cyl = (a, b, h, s = 8) => new THREE.CylinderGeometry(a, b, h, s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const _c = new THREE.Color();

// cactus saguaro con costillas (color alterno por ángulo) y brazos
function saguaro(variant) {
  const A = new THREE.Color('#2f8a3a'), B = new THREE.Color('#5cbf4a');
  const rib = (x, y, z) => { const a = Math.atan2(z, x); return _c.copy(Math.cos(a * 6) > 0 ? B : A).offsetHSL(0, 0, y * 0.006); };
  const P = [part(cyl(0.55, 0.62, 6, 12), rib, 0, 3, 0), part(new THREE.SphereGeometry(0.55, 12, 5, 0, 6.29, 0, 1.6), rib, 0, 6, 0)];
  const arm = (sx, y0, len, up) => {
    P.push(part(cyl(0.34, 0.34, len, 10), rib, sx * len / 2, y0, 0, 0, 0, Math.PI / 2));
    P.push(part(new THREE.SphereGeometry(0.34, 10, 6), rib, sx * len, y0, 0));
    P.push(part(cyl(0.34, 0.34, up, 10), rib, sx * len, y0 + up / 2, 0));
    P.push(part(new THREE.SphereGeometry(0.34, 10, 4, 0, 6.29, 0, 1.6), rib, sx * len, y0 + up, 0));
    P.push(part(new THREE.IcosahedronGeometry(0.16, 0), '#ff6fb5', sx * len, y0 + up + 0.32, 0));
  };
  if (variant === 0) { arm(1, 2.6, 1.3, 2.0); arm(-1, 3.4, 1.1, 1.5); }
  else if (variant === 1) { arm(1, 3.2, 1.2, 1.6); }
  else { arm(-1, 2.2, 1.4, 2.4); arm(1, 3.8, 1.0, 1.2); }
  P.push(part(new THREE.IcosahedronGeometry(0.2, 0), '#ffd23f', 0.15, 6.5, 0.1), part(new THREE.IcosahedronGeometry(0.18, 0), '#ff6fb5', -0.2, 6.45, -0.1));
  return merge(P);
}
// cactus redondo (barril) y nopal
function barrel() {
  const A = new THREE.Color('#2f8a3a'), B = new THREE.Color('#6fd05a');
  const rib = (x, y, z) => _c.copy(Math.cos(Math.atan2(z, x) * 8) > 0 ? B : A);
  return merge([part(new THREE.SphereGeometry(0.8, 16, 10), rib, 0, 0.6, 0, 0, 0, 0, 1, 0.9, 1),
    part(new THREE.IcosahedronGeometry(0.18, 0), '#ff4d6d', 0, 1.35, 0), part(new THREE.IcosahedronGeometry(0.14, 0), '#ffd23f', 0.25, 1.28, 0.1)]);
}
function nopal() {
  const P = [], pad = (x, y, z, rz, s) => P.push(part(new THREE.SphereGeometry(0.55, 10, 8), grad('#3f9a3a', '#8fd85a', -0.5, 0.5), x, y, z, 0, 0, rz, s, s * 1.3, s * 0.32));
  pad(0, 0.7, 0, 0, 1); pad(0.5, 1.6, 0, -0.5, 0.8); pad(-0.45, 1.55, 0.05, 0.6, 0.75); pad(0.8, 2.3, 0, -0.2, 0.55);
  P.push(part(new THREE.IcosahedronGeometry(0.12, 0), '#ff4d6d', 0.85, 2.9, 0), part(new THREE.IcosahedronGeometry(0.12, 0), '#ffd23f', -0.6, 2.2, 0));
  return merge(P);
}
// palmera: tronco curvo anillado + frondas arqueadas + cocos
function palm(bend, seed) {
  const P = [], segs = 9, H = 9;
  let px = 0, py = 0;
  for (let k = 0; k < segs; k++) {
    const t0 = k / segs, t1 = (k + 1) / segs, x0 = bend * t0 * t0 * 2.2, x1 = bend * t1 * t1 * 2.2, y0 = t0 * H, y1 = t1 * H;
    const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(x1 - x0, y1 - y0);
    P.push(part(cyl(0.3 - t1 * 0.1, 0.36 - t0 * 0.1, len, 8), k % 2 ? '#a8763f' : '#8a5a2b', (x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, -ang));
    P.push(part(cyl(0.38 - t0 * 0.1, 0.38 - t0 * 0.1, 0.12, 8), '#6b4423', x0, y0, 0, 0, 0, -ang));
    px = x1; py = y1;
  }
  const fr = 8;
  for (let f = 0; f < fr; f++) {
    const g = new THREE.PlaneGeometry(4.8, 1.1, 8, 2); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + 2.4, u = x / 4.8, w = Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.05)) * (1 - u * 0.55);
      const yy = p.getY(i) * w;
      p.setXYZ(i, x, -0.55 * x * x * 0.18 + 0.6 * u + Math.abs(yy) * 0.35, yy);
    }
    g.computeVertexNormals();
    const a = f / fr * Math.PI * 2 + seed, tilt = (f % 2 ? 0.25 : -0.05);
    P.push(part(g, grad('#2c8a2a', '#9be05a', -2, 1), px, py, 0, tilt, a, 0));
  }
  for (let k = 0; k < 4; k++) { const a = k * 1.6 + seed; P.push(part(new THREE.SphereGeometry(0.24, 8, 6), '#6b4a1f', px + Math.cos(a) * 0.35, py - 0.35, Math.sin(a) * 0.35)); }
  return merge(P);
}
// columna con estrías, rota a altura h
function column(h, broken) {
  const P = [part(box(1.7, 0.45, 1.7), '#d9a55f', 0, 0.22, 0), part(cyl(0.62, 0.68, h, 12), (x, y, z) => _c.set(Math.cos(Math.atan2(z, x) * 6) > 0 ? '#f0c98a' : '#d9a868').offsetHSL(0, 0, -y * 0.004), 0, 0.45 + h / 2, 0)];
  if (!broken) { P.push(part(box(1.6, 0.4, 1.6), '#e2b36f', 0, 0.45 + h + 0.2, 0)); P.push(part(box(1.3, 0.3, 1.3), '#2fb5c8', 0, 0.45 + h + 0.55, 0)); }
  else P.push(part(new THREE.ConeGeometry(0.64, 0.6, 12), '#e8bd7c', 0.05, 0.45 + h + 0.2, 0, 0.2, 0, 0.25));
  return P;
}
// templo escalonado original con disco solar y escalinata
function temple(pal) {
  const P = [], sand = ['#e8b46a', '#d9a055', '#efc17d', '#cf9548'];
  for (let k = 0; k < 5; k++) { const w = 22 - k * 3.6; P.push(part(box(w, 2.6, w), sand[k % 4], 0, 1.3 + k * 2.6, 0)); P.push(part(box(w + 0.3, 0.35, w + 0.3), '#2fb5c8', 0, 2.55 + k * 2.6, 0)); }
  P.push(part(box(5.5, 13, 3), '#c98e46', 0, 6.5, 11 - 1.5, 0.52, 0, 0));
  for (let k = 0; k < 14; k++) P.push(part(box(5.6, 0.18, 0.4), '#f3cf92', 0, 0.6 + k * 0.92, 11.5 - k * 0.6));
  P.push(part(box(6, 4, 6), '#b9803d', 0, 15, 0), part(box(2, 2.8, 0.4), '#3a2010', 0, 14.4, 3.05));
  P.push(part(new THREE.TorusGeometry(2.4, 0.35, 8, 24), '#ffcf3a', 0, 20.5, 0), part(new THREE.CircleGeometry(2.2, 24), '#ffb020', 0, 20.5, 0.05), part(new THREE.CircleGeometry(2.2, 24), '#ffb020', 0, 20.5, -0.05, 0, Math.PI, 0));
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.28; P.push(part(new THREE.ConeGeometry(0.35, 1.3, 4), '#ffcf3a', Math.cos(a) * 3.4, 20.5 + Math.sin(a) * 3.4, 0, 0, 0, a - Math.PI / 2)); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { P.push(part(box(1.2, 3, 1.2), '#e2b36f', sx * 10.5, 4.1, sz * 10.5)); P.push(part(new THREE.ConeGeometry(0.9, 1.4, 4), pal[0], sx * 10.5, 6.3, sz * 10.5, 0, Math.PI / 4, 0)); }
  return merge(P);
}
// arco en ruinas
function ruinArch() {
  const P = [...column(5.5, false).map(g => g.translate(-3.2, 0, 0)), ...column(5.5, false).map(g => g.translate(3.2, 0, 0))];
  P.push(part(new THREE.TorusGeometry(3.2, 0.55, 8, 16, Math.PI), '#e0b06a', 0, 6.7, 0));
  P.push(part(box(8.6, 0.8, 1.6), '#d9a055', 0, 10.3, 0));
  for (let k = 0; k < 7; k++) P.push(part(new THREE.CircleGeometry(0.28, 6), k % 2 ? '#2fb5c8' : '#e8402a', -3 + k, 10.3, 0.82));
  return merge(P);
}
// chimenea de roca (hoodoo) con bandas
function hoodoo(seed) {
  const band = (x, y) => _c.set('#c8642e').lerp(_c.clone().set('#f0a860'), 0.5 + 0.5 * Math.sin(y * 1.6)).offsetHSL(0, 0, (noise3(x, y, seed) - 0.5) * 0.08);
  return merge([part(blob(2.2, 1, 0.3, seed, 1.6), band, 0, 2.6, 0), part(blob(1.6, 1, 0.3, seed + 1, 1.5), band, 0.2, 6.2, 0.1), part(blob(1.9, 1, 0.25, seed + 2, 0.55), band, 0.1, 8.6, 0)]);
}

export function buildDunas(S) {
  const T = S.T, e = S.e, r = S.r, pal = S.pal;
  // ---------- horizonte: dunas cercanas + mesetas lejanas ----------
  horizon(S, { gap: 60, depth: 150, hMin: 3, hMax: 30, colors: ['#e09a4c', '#f2b866', '#ffd59a'], pow: 1.2, freq: 1.8, seed: 5, base: -3 });
  horizon(S, { gap: 260, depth: 260, hMin: 6, hMax: 85, mesa: true, colors: ['#b4552c', '#d87a3e', '#f0a860'], bands: 0.35, freq: 2.4, seed: 21, base: -6, K: 9 });
  horizon(S, { gap: 560, depth: 300, hMin: 30, hMax: 140, colors: ['#c47a6a', '#d8908a', '#f0b8a8'], ridge: true, pow: 1.5, freq: 2.0, seed: 41, base: -10, K: 6 });

  const solid = S.solid;
  const cactM = mat({ roughness: 0.65 });
  const K = {
    sag: [0, 1, 2].map(v => new Kind(saguaro(v), cactM)),
    barrel: new Kind(barrel(), cactM, { shadow: false }),
    nopal: new Kind(nopal(), windify(mat({ roughness: 0.7 }), 0.01, 1.2, 1)),
    palm: [new Kind(palm(1, 0), windify(mat({ roughness: 0.7, side: THREE.DoubleSide }), 0.0016, 1.1, 5)), new Kind(palm(-0.6, 1.3), windify(mat({ roughness: 0.7, side: THREE.DoubleSide }), 0.0016, 1.1, 5))],
    hoodoo: [new Kind(hoodoo(3), mat({ roughness: 0.95 })), new Kind(hoodoo(9), mat({ roughness: 0.95 }))],
    rock: new Kind(merge([part(blob(1, 1, 0.5, 7, 0.65), grad('#b8602e', '#f0a860', -0.5, 1), 0, 0.3, 0), part(blob(0.6, 1, 0.5, 8, 0.7), grad('#b8602e', '#f0a860', -0.5, 1), 0.9, 0.1, 0.3)]), mat({ roughness: 0.95 })),
    skull: null,
  };
  const tints = ['#ffffff', '#f4ffe0', '#e8f8d0', '#fff4d8'];
  const addCactus = (x, z, near, big = 1) => {
    const q = r(), y = S.gy(x, z), s = (0.8 + r() * 0.5) * big;
    if (q < 0.45) S.pick(K.sag).add(x, y - 0.1, z, r() * 6.28, s, S.pick(tints), s, near);
    else if (q < 0.7) K.barrel.add(x, y, z, r() * 6.28, s * 0.9, S.pick(tints), s * 0.9, near);
    else if (q < 0.85) K.nopal.add(x, y, z, r() * 6.28, s, S.pick(tints), s, near);
    else K.rock.add(x, y - 0.1, z, r() * 6.28, 0.8 + r(), null, 0.7 + r() * 0.6, near);
  };
  S.scatterOut(380, 1.2, 22, 1.4, (x, z) => addCactus(x, z, true), 5);
  S.scatterOut(120, 22, 70, 2, (x, z) => addCactus(x, z, S.near(x, z), 1.2), 5);
  S.scatterBox(160, 10, 160, 2, (x, z) => addCactus(x, z, S.near(x, z), 1.3), 8, 60);
  // obstáculos sólidos en la zona exterior
  S.scatterOff(Math.round(T.len / 110), 0.9, (x, z) => { const y = S.gy(x, z); if (r() < 0.6) S.pick(K.sag).add(x, y - 0.1, z, r() * 6.28, 0.85, null, 0.85, true); else K.barrel.add(x, y, z, r() * 6.28, 1.1, null, 1.1, true); });
  S.scatterOff(Math.round(T.len / 260), 1.2, (x, z) => K.rock.add(x, S.gy(x, z) - 0.2, z, r() * 6.28, 1.2, null, 1, true));

  // ---------- hoodoos / chimeneas de roca ----------
  S.scatterOut(40, 4, 70, 4, (x, z) => S.pick(K.hoodoo).add(x, S.gy(x, z) - 0.6, z, r() * 6.28, 0.8 + r() * 0.8, null, 0.8 + r() * 0.9, S.near(x, z)), 6);
  S.scatterBox(30, 40, 200, 6, (x, z) => S.pick(K.hoodoo).add(x, S.gy(x, z) - 1, z, r() * 6.28, 1.3 + r() * 1.4, null, 1.4 + r() * 1.6, false), 8, 80);

  // ---------- palmeras ----------
  const addPalm = (x, z, near, s = 1) => S.pick(K.palm).add(x, S.gy(x, z) - 0.2, z, r() * 6.28, s * (0.85 + r() * 0.35), S.pick(tints), s * (0.85 + r() * 0.4), near);
  S.scatterOut(110, 1.5, 16, 2, (x, z) => addPalm(x, z, true), 5);
  S.scatterOut(60, 16, 60, 2, (x, z) => addPalm(x, z, S.near(x, z), 1.2), 5);

  // ---------- oasis ----------
  const waterB = new Batch(waterMat('#ffffff')), shoreB = new Batch(mat({ roughness: 1 }));
  const reeds = new Kind(merge([0, 1, 2, 3, 4].map(k => part(cyl(0.03, 0.05, 1.6 + k * 0.2, 3), grad('#4f8a2a', '#c8e070', 0, 2), Math.cos(k * 1.3) * 0.3, 0.8 + k * 0.1, Math.sin(k * 1.3) * 0.3, Math.cos(k) * 0.15, 0, Math.sin(k) * 0.15))), windify(mat({ roughness: 0.8 }), 0.06, 2, 0.2), { shadow: false });
  const mkDisc = (x, z, R, rs, yy, cIn, cOut, wave) => {
    const pos = [], col = [], A = 48, ci = new THREE.Color(cIn), co = new THREE.Color(cOut);
    for (let a = 0; a < A; a++) {
      const a0 = a / A * 6.28, a1 = (a + 1) / A * 6.28;
      pos.push(x, yy, z, x + Math.cos(a1) * R * rs * wave(a1), yy, z + Math.sin(a1) * R * rs * wave(a1), x + Math.cos(a0) * R * rs * wave(a0), yy, z + Math.sin(a0) * R * rs * wave(a0));
      col.push(ci.r, ci.g, ci.b, co.r, co.g, co.b, co.r, co.g, co.b);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); return g;
  };
  const oases = [];
  S.scatterBox(3, 8, 90, 16, (x, z, d) => oases.push({ x, z, R: Math.min(20, d - e - 5) }), 40, 30);
  for (const O of oases) {
    const { x, z, R } = O, y = Math.min(S.gy(x, z), S.gy(x + R, z), S.gy(x - R, z), S.gy(x, z + R), S.gy(x, z - R)) + 0.15;
    const wave = a => 1 + 0.16 * Math.sin(a * 3 + x) + 0.1 * Math.sin(a * 5 + z);
    shoreB.push(mkDisc(x, z, R, 1.45, y - 0.08, '#7fbf4a', '#e8c27a', wave));
    shoreB.push(mkDisc(x, z, R, 1.12, y - 0.05, '#f2dca0', '#5aa83c', wave));
    waterB.push(mkDisc(x, z, R, 1.0, y, '#0f8fb0', '#4fe0e0', wave));
    for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28 + r(), rr = R * (1.15 + r() * 0.25); addPalm(x + Math.cos(a) * rr, z + Math.sin(a) * rr, S.near(x, z), 1.1); }
    for (let k = 0; k < 16; k++) { const a = r() * 6.28, rr = R * (0.98 + r() * 0.1); reeds.add(x + Math.cos(a) * rr, y - 0.1, z + Math.sin(a) * rr, r() * 6.28, 0.8 + r() * 0.6, null, 1, false); }
  }
  const wm = waterB.mesh(false, true); if (wm) { wm.userData.noGround = true; S.group.add(wm); }
  const sm = shoreB.mesh(false, true); if (sm) { sm.userData.noGround = true; S.group.add(sm); }

  // ---------- ruinas ----------
  S.scatterOut(14, 3, 30, 3, (x, z) => {
    const y = S.gy(x, z), i = S.F.idx(x, z), ry = r() * 6.28;
    const P = [];
    const n = 2 + ((r() * 3) | 0);
    for (let k = 0; k < n; k++) P.push(...column(2 + r() * 5, r() < 0.6).map(g => g.translate((k - n / 2) * 3.2, 0, 0)));
    if (r() < 0.5) P.push(part(box(3.6, 0.8, 1.5), '#e2b36f', 1.2, 0.4, 2.4, 0, 0.6, 0.3));
    P.push(part(box(1.4, 1.0, 1.4), '#d9a055', -2, 0.3, -2, 0.3, 0.4, 0.2));
    solid.push(xform(merge(P), x, y - 0.3, z, ry, 1));
  }, 6);
  S.scatterOut(5, 6, 40, 6, (x, z) => { const i = S.F.idx(x, z); solid.push(xform(ruinArch(), x, S.gy(x, z) - 0.3, z, Math.atan2(T.tx[i], T.tz[i]) + (r() - 0.5) * 0.5, 1)); }, 8);
  // templos grandes (lejos, se ven por encima de las dunas)
  const tg = temple(pal);
  S.scatterBox(2, 45, 170, 16, (x, z) => { const i = S.F.idx(x, z); solid.push(xform(tg, x, S.gy(x, z) - 0.5, z, Math.atan2(T.px[i] - x, T.pz[i] - z), 1.2)); }, 40, 60);
  tg.dispose();

  // ---------- mercado de toldos (cerca de la meta, tras el muro) ----------
  const stripes = (cA, cB) => (x, y, z) => _c.set(Math.floor((x + 10) * 1.2) % 2 ? cA : cB);
  const tent = (cA) => {
    const P = [part(box(4, 0.15, 3.2), stripes(cA, '#ffffff'), 0, 2.7, 0, 0.18, 0, 0)];
    for (const [sx, sz] of [[-1.9, -1.5], [1.9, -1.5], [-1.9, 1.5], [1.9, 1.5]]) P.push(part(cyl(0.07, 0.07, sz < 0 ? 3.0 : 2.5, 5), '#6b4423', sx, (sz < 0 ? 3.0 : 2.5) / 2, sz));
    P.push(part(box(3.6, 0.9, 1.2), '#8a5a2b', 0, 0.45, 0.6));
    for (let k = 0; k < 5; k++) P.push(part(new THREE.SphereGeometry(0.22, 6, 5), S.pick(['#ff7b00', '#ffd23f', '#e8262a', '#7fd04a']), -1.4 + k * 0.7, 1.05, 0.6));
    P.push(part(cyl(0.35, 0.25, 0.6, 8), '#c0603a', 1.3, 0.3, -0.8), part(cyl(0.3, 0.3, 0.7, 8), '#2fb5c8', -1.2, 0.35, -0.9));
    return merge(P);
  };
  const tents = [tent(pal[0]), tent(pal[3]), tent(pal[5]), tent(pal[2])];
  let ti = 0;
  for (const s of [-1, 1]) for (let i = T.N - 60; i < T.N + 60; i += 9) {
    const ii = i % T.N, p = S.at(ii, s * (e + 4.5 + r() * 2)); if (!S.okOut(p.x, p.z, 2.4, 2)) continue;
    S.take(p.x, p.z, 2.4); solid.push(xform(tents[ti++ % 4], p.x, S.gy(p.x, p.z) - 0.1, p.z, S.face(-s * T.rx[ii], -s * T.rz[ii]), 1));
  }
  tents.forEach(g => g.dispose());

  // ---------- rodadoras (cruzan rodando tras el muro) ----------
  const twG = new THREE.IcosahedronGeometry(0.7, 1); { const p = twG.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(0.8 + noise3(v.x * 3, v.y * 3, v.z * 3) * 0.5); p.setXYZ(i, v.x, v.y, v.z); } }
  const twM = new THREE.MeshStandardMaterial({ color: '#a07840', roughness: 1 });
  const tw = []; S.scatterOut(14, 2, 30, 1, (x, z, d, i, s) => tw.push({ x, z, i, s, ph: r() * 100, sp: 2 + r() * 3 }), 4);
  const twIM = new THREE.InstancedMesh(twG, twM, Math.max(1, tw.length)); twIM.count = tw.length; twIM.frustumCulled = false; S.group.add(twIM);
  { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
    S.updaters.push((dt, t) => {
      tw.forEach((W, n) => {
        const u = Math.sin((t * W.sp + W.ph) * 0.08) * 9, ii = W.i, x = W.x + T.tx[ii] * u, z = W.z + T.tz[ii] * u;
        p.set(x, S.gy(x, z) + 0.55 + Math.abs(Math.sin(t * 3 + W.ph)) * 0.6, z); eu.set(t * W.sp * 1.4, 0, 0); q.setFromEuler(eu); m4.compose(p, q, sc); twIM.setMatrixAt(n, m4);
      });
      twIM.instanceMatrix.needsUpdate = true;
    }); }

  for (const k of [...K.sag, K.barrel, K.nopal, ...K.palm, ...K.hoodoo, K.rock, reeds]) k.build(S.group);
  closeCommon(S);
}
