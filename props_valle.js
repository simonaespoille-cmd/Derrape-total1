// =====================================================================
// props_valle.js — Valle Verde (día): árboles redondeados con balanceo, cerezos, chopos, arbustos,
//   flores, molinos con aspas girando, casitas, colinas con vallas, ovejas, lagos, rocas, horizonte.
// =====================================================================
import * as THREE from 'three';
import { part, merge, xform, mat, Batch, Kind, windify, blob, grad, waterMat, noise3 } from './props_lib.js';
import { horizon, closeCommon } from './props_common.js';

const cyl = (a, b, h, s = 8) => new THREE.CylinderGeometry(a, b, h, s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export function treeGeos(leafA, leafB, seed = 0) {
  const trunkC = '#7a4a26';
  const round = merge([
    part(cyl(0.3, 0.5, 4.2, 7), trunkC, 0, 1.5, 0),
    part(cyl(0.12, 0.16, 1.6, 5), trunkC, 0.7, 3.4, 0, 0, 0, -0.7),
    part(blob(2.5, 1, 0.35, seed + 1), grad(leafA, leafB, 2.4, 7.6), 0, 4.8, 0),
    part(blob(1.8, 1, 0.35, seed + 2), grad(leafA, leafB, 2.4, 7.6), 1.6, 4.1, 0.5),
    part(blob(1.7, 1, 0.35, seed + 3), grad(leafA, leafB, 2.4, 7.6), -1.4, 4.2, -0.6),
    part(blob(1.6, 1, 0.35, seed + 4), grad(leafA, leafB, 2.4, 7.6), 0.2, 6.3, -0.2),
  ]);
  const round2 = merge([
    part(cyl(0.28, 0.45, 3.6, 7), trunkC, 0, 1.3, 0),
    part(blob(2.1, 1, 0.3, seed + 5, 1.15), grad(leafA, leafB, 2, 6.5), 0, 4.2, 0),
    part(blob(1.4, 1, 0.3, seed + 6), grad(leafA, leafB, 2, 6.5), 0.9, 3.4, 1.0),
    part(blob(1.3, 1, 0.3, seed + 7), grad(leafA, leafB, 2, 6.5), -1.0, 3.5, 0.8),
  ]);
  return { round, round2 };
}

export function buildValle(S) {
  const T = S.T, e = S.e, r = S.r;
  // ---------- horizonte ----------
  horizon(S, { gap: 70, depth: 160, hMin: 4, hMax: 42, colors: ['#4f9a3a', '#6cb446', '#a6d66a'], pow: 1.3, freq: 2.2, seed: 3, base: -3 });
  horizon(S, { gap: 330, depth: 320, hMin: 50, hMax: 190, colors: ['#3f7458', '#557ea6', '#7f9cc4'], snowLine: 0.86, snow: '#e6eefa', ridge: true, pow: 1.4, freq: 2.6, seed: 11, base: -10, K: 7 });

  // ---------- colinas locales con vallas ----------
  const hillB = new Batch(mat({ roughness: 0.95 }));
  S.scatterBox(9, 26, 110, 30, (x, z, d) => {
    const rad = Math.min(48, d - e - 6), h = 5 + r() * Math.min(12, rad * 0.3);
    S.hills.push({ x, z, r: rad, h });
  }, 20, 40);
  const hc = grad('#4f9a35', '#86c64e', 0, 16);
  for (const H of S.hills) {
    const A = 28, K = 9, pos = [], col = [], idx = [], c = new THREE.Color();
    for (let a = 0; a <= A; a++) for (let k = 0; k < K; k++) {
      const ang = a / A * Math.PI * 2, rr = H.r * k / (K - 1) * 1.02, x = H.x + Math.cos(ang) * rr, z = H.z + Math.sin(ang) * rr;
      const y = S.gy(x, z) + (k === K - 1 ? -0.6 : k === K - 2 ? 0.05 : 0.25);
      pos.push(x, y, z); const cc = hc(0, y - S.G.at(x, z) + noise3(x * 0.1, z * 0.1, 1) * 3); col.push(cc.r, cc.g, cc.b);
    }
    for (let a = 0; a < A; a++) for (let k = 0; k < K - 1; k++) { const p0 = a * K + k, p1 = p0 + K; idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const gg = g.toNonIndexed(); gg.computeVertexNormals(); gg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(gg.attributes.position.count * 2), 2)); hillB.push(gg);
    S.take(H.x, H.z, H.r * 0.25);
  }
  const hm = hillB.mesh(false, true); if (hm) { hm.userData.noGround = true; S.group.add(hm); }

  // ---------- árboles ----------
  const tg = treeGeos('#2f7f2a', '#9ad84f', 0), tb = treeGeos('#d4558f', '#ffd3ea', 9), ty = treeGeos('#4a8f1f', '#e2e05a', 17);
  const leafM = windify(mat({ roughness: 0.8 }), 0.0032, 1.3, 2.4);
  const poplar = merge([part(cyl(0.25, 0.35, 3, 6), '#6b4423', 0, 1.0, 0), part(blob(1.35, 1, 0.25, 4, 2.7), grad('#1f6a2a', '#6fbf3f', 1.5, 9), 0, 5.4, 0)]);
  const bush = merge([part(blob(1.2, 1, 0.3, 1), grad('#2f7f2a', '#8fd04a', 0, 2), 0, 0.8, 0), part(blob(0.9, 1, 0.3, 2), grad('#2f7f2a', '#8fd04a', 0, 2), 1.0, 0.6, 0.3), part(blob(0.85, 1, 0.3, 3), grad('#2f7f2a', '#8fd04a', 0, 2), -0.9, 0.6, -0.2)]);
  const K = {
    round: new Kind(tg.round, leafM), round2: new Kind(tg.round2, leafM), blossom: new Kind(tb.round, leafM), yellow: new Kind(ty.round2, leafM),
    poplar: new Kind(poplar, windify(mat({ roughness: 0.8 }), 0.0018, 1.1, 2)), bush: new Kind(bush, windify(mat({ roughness: 0.85 }), 0.02, 1.8, 0.4)),
  };
  const tints = ['#ffffff', '#f0ffe0', '#e0f5c8', '#fff6d8', '#d8f0d0'];
  const addTree = (x, z, near, big = 1) => {
    const y = S.gy(x, z), q = r(), s = (0.8 + r() * 0.5) * big, ry = r() * 6.28;
    const k = q < 0.36 ? K.round : q < 0.62 ? K.round2 : q < 0.74 ? K.blossom : q < 0.84 ? K.poplar : q < 0.92 ? K.yellow : K.bush;
    k.add(x, y - 0.2, z, ry, s, S.pick(tints), s, near);
  };
  // borde inmediato tras el muro (lo que más se ve)
  S.scatterOut(260, 1.5, 22, 2.2, (x, z, d) => addTree(x, z, true), 5);
  S.scatterOut(240, 18, 60, 2.5, (x, z, d) => addTree(x, z, S.near(x, z), 1.1), 5);
  S.scatterBox(260, 8, 150, 2.6, (x, z, d) => addTree(x, z, S.near(x, z), 1.15), 8, 60);
  // bosquecillos densos
  for (let c = 0; c < 10; c++) {
    let cx, cz, ok = false;
    for (let t = 0; t < 30 && !ok; t++) { cx = S.F.x0 - 40 + r() * (S.F.x1 - S.F.x0 + 80); cz = S.F.z0 - 40 + r() * (S.F.z1 - S.F.z0 + 80); ok = S.F.dist(cx, cz) > e + 30; }
    if (!ok) continue;
    for (let k = 0; k < 18; k++) { const a = r() * 6.28, rr = r() * 18, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; if (S.okOut(x, z, 2.2, 6)) { S.take(x, z, 2.2); addTree(x, z, S.near(x, z), 1.2); } }
  }
  // árboles/arbustos sólidos en la zona exterior (con colisión)
  S.scatterOff(Math.round(T.len / 120), 1.0, (x, z) => { const y = S.gy(x, z); (r() < 0.5 ? K.round2 : K.bush).add(x, y - 0.1, z, r() * 6.28, 0.9, S.pick(tints), 0.9, true); });

  // ---------- flores (decoración no sólida): macizos de margaritas con pétalos recortados ----------
  // tallos+hojas sin tinte (siempre verdes) y cabezas con tinte por instancia (pétalos claros, centro oscuro)
  const daisy = () => { const g = new THREE.CircleGeometry(0.17, 12); const p = g.attributes.position;
    for (let k = 1; k < p.count; k++) { const a = Math.atan2(p.getY(k), p.getX(k)), w = 0.45 + 0.55 * Math.pow(Math.abs(Math.cos(a * 3)), 0.6); p.setX(k, p.getX(k) * w); p.setY(k, p.getY(k) * w); }
    return g; };
  const stemP = [], headP = [];
  const fpos = [[0, 0, 0.5], [0.2, 0.12, 0.4], [-0.16, 0.18, 0.36]];
  fpos.forEach(([x, z, h], k) => {
    stemP.push(part(new THREE.CylinderGeometry(0.018, 0.024, h, 3, 1, true), '#3f8a2a', x, h / 2, z, (x) * 0.3, 0, -(z) * 0.3));
    const tilt = -Math.PI / 2 + 0.5 + (k % 2) * 0.25;
    headP.push(part(daisy(), '#ffffff', x, h + 0.01, z, tilt, k * 1.3, 0));
    headP.push(part(new THREE.CircleGeometry(0.06, 6), '#6a4210', x, h + 0.025, z, tilt, k * 1.3, 0));
  });
  for (let k = 0; k < 2; k++) { const a = k / 2 * 6.28 + 0.4; const lf = new THREE.ConeGeometry(0.07, 0.42, 3); stemP.push(part(lf, k % 2 ? '#3e8f2a' : '#2f7a22', Math.cos(a) * 0.1, 0.16, Math.sin(a) * 0.1, Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6, 1, 1, 0.35)); }
  const fMat = windify(mat({ roughness: 0.7, side: THREE.DoubleSide }), 0.25, 2.2, 0.1);
  const flowers = new Kind(merge(headP), fMat, { shadow: false }), stems = new Kind(merge(stemP), fMat, { shadow: false });
  const fcol = ['#ff4d6d', '#ffd23f', '#ffffff', '#b07bff', '#ff8a1f', '#ff7fc8', '#6fc8ff'];
  for (let m = 0; m < 180; m++) { // macizos: 4–12 matas de un mismo color (a veces dos) agrupadas
    const i = (r() * T.N) | 0, s = r() < 0.5 ? -1 : 1;
    const inOff = r() < 0.55, lat0 = inOff ? s * (T.hw + 3 + r() * (S.OFF - 4.5)) : s * (e + 2 + r() * 28);
    const c0 = S.pick(fcol), c1 = S.pick(fcol), n = 4 + ((r() * 9) | 0);
    for (let k = 0; k < n; k++) {
      const p = S.at(i + (r() - 0.5) * 3, lat0 + (r() - 0.5) * 2.6), d = S.F.dist(p.x, p.z);
      if (d < T.hw + 1.6 || (d > e - 0.7 && d < e + 0.9)) continue;
      const ry = r() * 6.28, sc = 0.8 + r() * 0.6, y = S.gy(p.x, p.z);
      flowers.add(p.x, y, p.z, ry, sc, r() < 0.75 ? c0 : c1, sc, false); stems.add(p.x, y, p.z, ry, sc, null, sc, false);
    }
  }

  // ---------- molinos ----------
  const mill = merge([
    part(cyl(1.5, 2.5, 10, 8), '#f4ead8', 0, 4.5, 0), part(cyl(2.55, 2.6, 0.5, 8), '#c0392b', 0, 1.2, 0), part(cyl(1.6, 1.7, 0.4, 8), '#c0392b', 0, 9.4, 0),
    part(new THREE.ConeGeometry(2.1, 3, 8), '#c0392b', 0, 11, 0), part(box(1.2, 2, 0.3), '#6b4423', 0, 1, 2.3), part(box(0.8, 0.8, 0.2), '#7fc8ff', 0, 6, 1.95), part(cyl(0.2, 0.2, 1.4, 6), '#555', 0, 10, 1.9, Math.PI / 2, 0, 0),
  ]);
  const rotP = [part(cyl(0.45, 0.45, 0.5, 8), '#8b2a1f', 0, 0, 0, Math.PI / 2, 0, 0)];
  for (let b = 0; b < 4; b++) { const a = b * Math.PI / 2; rotP.push(part(box(0.25, 7.5, 0.2), '#7a4a26', Math.sin(a) * 3.8, Math.cos(a) * 3.8, 0, 0, 0, -a)); rotP.push(part(box(1.4, 6, 0.08), '#fbf6ea', Math.sin(a) * 4.1 + Math.cos(a) * 0.75, Math.cos(a) * 4.1 - Math.sin(a) * 0.75, 0.05, 0, 0, -a)); }
  const rotor = merge(rotP);
  const mills = [];
  // preferir lo alto de las colinas
  for (const H of S.hills.slice(0, 3)) if (S.F.dist(H.x, H.z) > e + 12) mills.push([H.x, H.z]);
  S.scatterOut(5 - Math.min(2, mills.length), 8, 45, 4.5, (x, z) => mills.push([x, z]));
  const millK = new Kind(mill, mat({ roughness: 0.7 })), rotK = [];
  const rotIM = new THREE.InstancedMesh(rotor, mat({ roughness: 0.7, side: THREE.DoubleSide }), Math.max(1, mills.length)); rotIM.count = mills.length; rotIM.castShadow = true;
  const millData = mills.map(([x, z], n) => {
    const i = S.F.idx(x, z), ry = Math.atan2(T.px[i] - x, T.pz[i] - z) + (r() - 0.5) * 0.6, y = S.gy(x, z);
    millK.add(x, y - 0.3, z, ry, 1.1, null, 1.1, S.near(x, z)); S.take(x, z, 4);
    const c = Math.cos(ry), s = Math.sin(ry);
    return { p: new THREE.Vector3(x + s * 1.9 * 1.1 * 1.25, y - 0.3 + 10 * 1.1, z + c * 1.9 * 1.1 * 1.25), ry, sp: 0.8 + r() * 0.6 };
  });
  S.group.add(rotIM);
  { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e1 = new THREE.Euler(), sc = new THREE.Vector3(1.1, 1.1, 1.1);
    S.updaters.push((dt, t) => { millData.forEach((M, n) => { e1.set(0, M.ry, t * M.sp, 'YXZ'); q.setFromEuler(e1); m4.compose(M.p, q, sc); rotIM.setMatrixAt(n, m4); }); rotIM.instanceMatrix.needsUpdate = true; }); }

  // ---------- casitas ----------
  const roof = new THREE.CylinderGeometry(3.3, 3.3, 6.6, 3); roof.rotateZ(Math.PI / 2); roof.scale(1, 0.6, 1);
  const house = merge([
    part(box(6, 3.6, 5), '#fff1d6', 0, 1.5, 0), part(roof, '#d6452a', 0, 4.25, 0, 0, Math.PI / 2, 0),
    part(box(0.9, 2.2, 0.5), '#e2c08a', 2, 5.3, 1.2), part(box(1.1, 1.8, 0.2), '#7a4a26', 0, 0.9, 2.55),
    part(box(1, 1, 0.2), '#8fd8ff', -1.8, 2, 2.55), part(box(1, 1, 0.2), '#8fd8ff', 1.8, 2, 2.55), part(box(0.2, 1, 1), '#8fd8ff', 3.05, 2, 0),
    part(box(1.4, 0.3, 0.5), '#ff7fc8', -1.8, 1.35, 2.7), part(box(1.4, 0.3, 0.5), '#ffd23f', 1.8, 1.35, 2.7),
  ]);
  const houseK = new Kind(house, mat({ roughness: 0.7 }));
  const roofTints = ['#ffffff', '#ffe8d0', '#e0f0ff', '#fff8c0'];
  S.scatterOut(5, 6, 40, 5, (x, z) => { const i = S.F.idx(x, z); houseK.add(x, S.gy(x, z) - 0.2, z, Math.atan2(T.px[i] - x, T.pz[i] - z), 1, S.pick(roofTints), 1, S.near(x, z)); });
  S.scatterBox(6, 30, 140, 5, (x, z) => houseK.add(x, S.gy(x, z) - 0.2, z, r() * 6.28, 1, S.pick(roofTints), 1, false));

  // ---------- vallas blancas ----------
  const fence = merge([part(box(0.16, 1.1, 0.16), '#ffffff', -1.5, 0.45, 0), part(box(3.05, 0.14, 0.08), '#ffffff', 0, 0.8, 0), part(box(3.05, 0.14, 0.08), '#ffffff', 0, 0.45, 0)]);
  const fenceK = new Kind(fence, mat({ roughness: 0.6 }), { shadow: false });
  for (const s of [-1, 1]) {
    let run = 0;
    for (let i = 0; i < T.N; i += 1.5) {
      const ii = Math.floor(i); if (r() < 0.02) run = run ? 0 : 1; if (ii < 50 || ii > T.N - 50) continue;
      if (!((ii / 60 | 0) % 2 === (s > 0 ? 0 : 1))) continue;
      const p = S.at(ii, s * (e + 6)); if (S.F.dist(p.x, p.z) < e + 5 || !S.free(p.x, p.z, 0.4)) continue;
      fenceK.add(p.x, S.gy(p.x, p.z), p.z, T.heading[ii] + Math.PI / 2, 1, null, 1, true);
    }
  }
  for (const H of S.hills) for (let a = 0; a < 6.28; a += 3.2 / (H.r * 0.8)) {
    const x = H.x + Math.cos(a) * H.r * 0.8, z = H.z + Math.sin(a) * H.r * 0.8; if (S.F.dist(x, z) < e + 4) continue;
    fenceK.add(x, S.gy(x, z), z, -a, 1, null, 1, false);
  }

  // ---------- ovejas ----------
  const sheep = merge([part(blob(0.8, 1, 0.45, 5, 0.8), '#ffffff', 0, 0.85, 0), part(box(0.38, 0.4, 0.5), '#2a2a2a', 0, 0.95, 0.8), part(cyl(0.08, 0.08, 0.5, 4), '#2a2a2a', 0.3, 0.25, 0.35), part(cyl(0.08, 0.08, 0.5, 4), '#2a2a2a', -0.3, 0.25, 0.35), part(cyl(0.08, 0.08, 0.5, 4), '#2a2a2a', 0.3, 0.25, -0.35), part(cyl(0.08, 0.08, 0.5, 4), '#2a2a2a', -0.3, 0.25, -0.35)]);
  const sheepK = new Kind(sheep, mat({ roughness: 0.9 }));
  for (const H of S.hills) for (let k = 0; k < 6; k++) { const a = r() * 6.28, rr = r() * H.r * 0.7, x = H.x + Math.cos(a) * rr, z = H.z + Math.sin(a) * rr; if (S.okOut(x, z, 0.8, 3)) sheepK.add(x, S.gy(x, z), z, r() * 6.28, 1, null, 1, S.near(x, z)); }

  // ---------- lagos ----------
  const waterB = new Batch(waterMat('#ffffff')), shoreB = new Batch(mat({ roughness: 1 }));
  const pads = new Kind(merge([part(new THREE.CircleGeometry(0.7, 8, 0.4, 5.6), '#3f9a35', 0, 0, 0, -Math.PI / 2, 0, 0), part(new THREE.IcosahedronGeometry(0.14, 0), '#ff7fc8', 0.2, 0.08, 0.1)]), mat({ roughness: 0.6 }), { shadow: false });
  S.scatterBox(3, 6, 120, 20, (x, z, d) => {
    const R = Math.min(32, d - e - 6), y = Math.min(S.G.at(x, z), S.G.at(x + R, z), S.G.at(x - R, z), S.G.at(x, z + R), S.G.at(x, z - R)) + 0.12;
    const wave = a => 1 + 0.18 * Math.sin(a * 3 + x) + 0.1 * Math.sin(a * 5 + z);
    const mk = (rs, yy, cIn, cOut) => {
      const pos = [], col = [], A = 48, ci = new THREE.Color(cIn), co = new THREE.Color(cOut);
      for (let a = 0; a < A; a++) {
        const a0 = a / A * 6.28, a1 = (a + 1) / A * 6.28;
        pos.push(x, yy, z, x + Math.cos(a1) * R * rs * wave(a1), yy, z + Math.sin(a1) * R * rs * wave(a1), x + Math.cos(a0) * R * rs * wave(a0), yy, z + Math.sin(a0) * R * rs * wave(a0));
        col.push(ci.r, ci.g, ci.b, co.r, co.g, co.b, co.r, co.g, co.b);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); return g;
    };
    shoreB.push(mk(1.12, y - 0.04, '#d8c690', '#c9d27a'));
    waterB.push(mk(1.0, y, '#1f7fc8', '#5fd0ff'));
    for (let k = 0; k < 10; k++) { const a = r() * 6.28, rr = R * (0.4 + r() * 0.45); pads.add(x + Math.cos(a) * rr, y + 0.03, z + Math.sin(a) * rr, r() * 6.28, 0.7 + r() * 0.6, null, 1, false); }
    // cañas en la orilla
    for (let k = 0; k < 14; k++) { const a = r() * 6.28, rr = R * (1.02 + r() * 0.1); K.bush.add(x + Math.cos(a) * rr, y - 0.1, z + Math.sin(a) * rr, r() * 6.28, 0.6, '#d0ffb0', 0.9, false); }
  }, 30, 50);
  const wm = waterB.mesh(false, true); if (wm) { wm.userData.noGround = true; S.group.add(wm); }
  const sm = shoreB.mesh(false, true); if (sm) S.group.add(sm);

  // ---------- rocas ----------
  const rock = merge([part(blob(1, 1, 0.5, 7, 0.7), grad('#8a8f98', '#c4c8cf', -0.5, 1), 0, 0.3, 0), part(blob(0.6, 1, 0.5, 8, 0.7), grad('#8a8f98', '#c4c8cf', -0.5, 1), 0.9, 0.1, 0.3)]);
  const rockK = new Kind(rock, mat({ roughness: 0.9 }));
  S.scatterOut(40, 1, 30, 1.5, (x, z) => rockK.add(x, S.gy(x, z), z, r() * 6.28, 0.7 + r() * 1.2, null, 0.7 + r(), S.near(x, z)));

  for (const k of [...Object.values(K), flowers, stems, millK, houseK, fenceK, sheepK, pads, rockK]) k.build(S.group);
  closeCommon(S);
}
