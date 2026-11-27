// =====================================================================
// props_pico.js — Pico Helado (anochecer nevado): pinos nevados con balanceo, cabañas de troncos con
//   ventanas cálidas y chimenea humeante, telesillas con sillas en movimiento, muñecos de nieve,
//   cristales de hielo luminosos, farolas, lago helado, rocas nevadas, cordilleras en el horizonte.
// buildPico(S)
// =====================================================================
import * as THREE from 'three';
import { part, merge, xform, mat, Batch, Kind, windify, blob, grad, noise3 } from './props_lib.js';
import { horizon, closeCommon } from './props_common.js';

const cyl = (a, b, h, s = 8) => new THREE.CylinderGeometry(a, b, h, s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const _c = new THREE.Color();

function pine(tiers, snowy, seed) {
  const P = [part(cyl(0.22, 0.32, 2.2, 6), '#5a3a22', 0, 1.0, 0)];
  const G = grad('#0f4a3a', '#2f8a5a', 0, 10);
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, rr = 2.4 * (1 - t * 0.72), h = 3.0 - t * 0.9, y = 1.6 + k * 1.7;
    const cone = new THREE.ConeGeometry(rr, h, 9, 1); const p = cone.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const a = Math.atan2(p.getZ(i), p.getX(i)); const w = 1 + 0.12 * Math.sin(a * 5 + seed + k); p.setX(i, p.getX(i) * w); p.setZ(i, p.getZ(i) * w); p.setY(i, p.getY(i) + Math.sin(a * 4 + k) * 0.12); }
    P.push(part(cone, G, 0, y + h / 2, 0));
    if (snowy) {
      const sc = new THREE.ConeGeometry(rr * 0.93, h * 0.62, 9, 1); const q = sc.attributes.position;
      for (let i = 0; i < q.count; i++) if (q.getY(i) < 0) { const a = Math.atan2(q.getZ(i), q.getX(i)); const w = 1 + 0.12 * Math.sin(a * 5 + seed + k); q.setX(i, q.getX(i) * w); q.setZ(i, q.getZ(i) * w); q.setY(i, q.getY(i) + Math.sin(a * 3 + seed) * 0.18); }
      P.push(part(sc, grad('#dfe8ff', '#ffffff', 0, 1), 0, y + h - h * 0.31 + 0.06, 0));
    }
  }
  return merge(P);
}
function cabin(pal, k) {
  const P = [];
  const log = (x, y, z) => _c.set(Math.floor((y + 10) * 2.6) % 2 ? '#8a5530' : '#a8683a');
  P.push(part(box(7, 3.8, 5.4), log, 0, 1.9, 0));
  for (const sx of [-3.6, 3.6]) for (const sz of [-2.8, 2.8]) P.push(part(cyl(0.22, 0.22, 4, 6), '#6b3f22', sx, 2, sz));
  const roof = new THREE.CylinderGeometry(4.4, 4.4, 8.2, 3); roof.rotateZ(Math.PI / 2); roof.scale(1, 0.75, 1);
  P.push(part(roof, '#7a2a20', 0, 4.95, 0, 0, Math.PI / 2, 0));
  const snow = new THREE.CylinderGeometry(4.6, 4.6, 8.5, 3); snow.rotateZ(Math.PI / 2); snow.scale(1, 0.72, 1);
  P.push(part(snow, '#f4f8ff', 0, 5.25, 0, 0, Math.PI / 2, 0));
  P.push(part(box(0.9, 2.6, 0.9), '#7c7f8a', 2.2, 6.4, -0.6), part(box(1.1, 0.35, 1.1), '#ffffff', 2.2, 7.8, -0.6));
  P.push(part(box(1.3, 2.3, 0.2), '#4a2a14', 0, 1.15, 2.75), part(box(2.6, 0.2, 1.4), '#f4f8ff', 0, 2.6, 3.1));
  P.push(part(box(2.0, 0.15, 0.4), pal[k % pal.length], -2.3, 1.2, 2.85), part(box(2.0, 0.15, 0.4), pal[(k + 2) % pal.length], 2.3, 1.2, 2.85));
  // montón de leña y nieve acumulada
  for (let j = 0; j < 6; j++) P.push(part(cyl(0.18, 0.18, 1.4, 6), '#9a6a3a', -4.4, 0.25 + (j % 3) * 0.36, -1 + Math.floor(j / 3) * 0.38 + (j % 3) * 0.1, Math.PI / 2, 0, 0));
  P.push(part(blob(1.4, 1, 0.3, k, 0.4), '#ffffff', 3.4, 0.1, 3.2), part(blob(1.2, 1, 0.3, k + 3, 0.4), '#ffffff', -3.6, 0.1, 2.6));
  return merge(P);
}
function cabinWindows() {
  const P = [];
  for (const sx of [-2.1, 2.1]) P.push(part(new THREE.PlaneGeometry(1.2, 1.1), '#ffc46a', sx, 2.1, 2.72));
  P.push(part(new THREE.PlaneGeometry(1.1, 1.0), '#ffb24a', 3.52, 2.1, 0, 0, Math.PI / 2, 0), part(new THREE.PlaneGeometry(1.1, 1.0), '#ffb24a', -3.52, 2.1, 0, 0, -Math.PI / 2, 0));
  P.push(part(new THREE.PlaneGeometry(1.2, 1.1), '#ffc46a', 0, 2.1, -2.72, 0, Math.PI, 0));
  return merge(P);
}
function snowman(pal) {
  return merge([
    part(new THREE.SphereGeometry(1, 14, 10), '#ffffff', 0, 0.9, 0), part(new THREE.SphereGeometry(0.72, 14, 10), '#ffffff', 0, 2.2, 0), part(new THREE.SphereGeometry(0.5, 14, 10), '#ffffff', 0, 3.15, 0),
    part(new THREE.ConeGeometry(0.1, 0.6, 6), '#ff7b1f', 0, 3.15, 0.75, Math.PI / 2, 0, 0),
    part(new THREE.SphereGeometry(0.07, 5, 4), '#111', -0.18, 3.3, 0.44), part(new THREE.SphereGeometry(0.07, 5, 4), '#111', 0.18, 3.3, 0.44),
    part(cyl(0.38, 0.4, 0.55, 10), '#20222a', 0, 3.75, 0), part(cyl(0.6, 0.6, 0.06, 12), '#20222a', 0, 3.5, 0), part(cyl(0.41, 0.41, 0.12, 10), pal[2], 0, 3.55, 0),
    part(new THREE.TorusGeometry(0.55, 0.13, 6, 14), pal[0], 0, 2.72, 0, Math.PI / 2, 0, 0), part(box(0.25, 0.8, 0.1), pal[0], 0.35, 2.3, 0.6, 0.2, 0, 0.2),
    part(cyl(0.04, 0.05, 1.4, 4), '#5a3a22', 0.95, 2.4, 0, 0, 0, -1.0), part(cyl(0.04, 0.05, 1.4, 4), '#5a3a22', -0.95, 2.4, 0, 0, 0, 1.0),
    part(new THREE.SphereGeometry(0.08, 5, 4), '#111', 0, 2.3, 0.7), part(new THREE.SphereGeometry(0.08, 5, 4), '#111', 0, 2.0, 0.72),
  ]);
}
function crystal() {
  const P = [];
  for (let k = 0; k < 5; k++) { const a = k * 1.3, t = k === 0 ? 0 : 0.5; P.push(part(new THREE.OctahedronGeometry(0.6, 0), '#ffffff', Math.cos(a) * t * 0.8, (k === 0 ? 1.6 : 0.9), Math.sin(a) * t * 0.8, Math.cos(a) * t, 0, Math.sin(a) * t, 1, k === 0 ? 4.2 : 2.4, 1)); }
  return merge(P);
}

export function buildPico(S) {
  const T = S.T, e = S.e, r = S.r, pal = S.pal;
  // ---------- horizonte ----------
  horizon(S, { gap: 55, depth: 150, hMin: 6, hMax: 48, colors: ['#e8eefc', '#f4f8ff', '#ffffff'], pow: 1.3, freq: 2.4, seed: 7, base: -3 });
  horizon(S, { gap: 230, depth: 260, hMin: 40, hMax: 170, colors: ['#24305a', '#3e5088', '#7086b8'], snowLine: 0.5, snow: '#e4ecfa', ridge: true, pow: 1.25, freq: 3.2, seed: 13, base: -8, K: 9 });
  horizon(S, { gap: 520, depth: 320, hMin: 90, hMax: 320, colors: ['#2e3a70', '#56649e', '#9aa6d0'], snowLine: 0.55, snow: '#f0f2fc', ridge: true, pow: 1.4, freq: 2.2, seed: 29, base: -15, K: 7 });

  const solid = S.solid, glow = S.glow;
  // ---------- pinos ----------
  const pm = windify(mat({ roughness: 0.85 }), 0.0022, 1.0, 2.5);
  const P = { a: new Kind(pine(5, true, 1), pm), b: new Kind(pine(4, true, 4), pm), c: new Kind(pine(6, true, 7), pm), d: new Kind(pine(4, false, 9), pm), far: new Kind(pine(3, true, 2), pm, { shadow: false }) };
  const tints = ['#ffffff', '#e8f0ff', '#f0fff4', '#e0ecf8'];
  const addPine = (x, z, near, big = 1) => { const q = r(), s = (0.75 + r() * 0.6) * big, k = q < 0.35 ? P.a : q < 0.65 ? P.b : q < 0.9 ? P.c : P.d; k.add(x, S.gy(x, z) - 0.2, z, r() * 6.28, s, S.pick(tints), s * (0.9 + r() * 0.3), near); };
  S.scatterOut(480, 1.5, 24, 2.2, (x, z) => addPine(x, z, true), 5);
  S.scatterOut(200, 24, 70, 2.4, (x, z) => addPine(x, z, S.near(x, z), 1.2), 5);
  S.scatterBox(700, 10, 220, 2.6, (x, z) => { if (S.near(x, z)) addPine(x, z, true, 1.3); else { const s = 1.5 + r() * 0.8; P.far.add(x, S.gy(x, z) - 0.2, z, r() * 6.28, s, S.pick(tints), s * 1.15, false); } }, 8, 80);
  for (let c = 0; c < 12; c++) {
    let cx, cz, ok = false;
    for (let t = 0; t < 30 && !ok; t++) { cx = S.F.x0 - 40 + r() * (S.F.x1 - S.F.x0 + 80); cz = S.F.z0 - 40 + r() * (S.F.z1 - S.F.z0 + 80); ok = S.F.dist(cx, cz) > e + 25; }
    if (!ok) continue;
    for (let k = 0; k < 22; k++) { const a = r() * 6.28, rr = r() * 20, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; if (S.okOut(x, z, 2, 6)) { S.take(x, z, 2); addPine(x, z, S.near(x, z), 1.3); } }
  }
  S.scatterOff(Math.round(T.len / 120), 1.0, (x, z) => addPine(x, z, true, 0.75));

  // ---------- rocas nevadas ----------
  const rock = merge([part(blob(1.2, 1, 0.5, 3, 0.75), grad('#5a6078', '#9aa2b8', -0.6, 1), 0, 0.3, 0), part(blob(1.0, 1, 0.4, 4, 0.35), '#ffffff', 0, 0.95, 0), part(blob(0.7, 1, 0.5, 5, 0.8), grad('#5a6078', '#9aa2b8', -0.5, 0.8), 1.1, 0.1, 0.4)]);
  const rockK = new Kind(rock, mat({ roughness: 0.85 }));
  S.scatterOut(50, 1, 40, 1.6, (x, z) => rockK.add(x, S.gy(x, z) - 0.2, z, r() * 6.28, 0.7 + r() * 1.4, null, 0.7 + r(), S.near(x, z)));
  S.scatterOff(Math.round(T.len / 260), 1.3, (x, z) => rockK.add(x, S.gy(x, z) - 0.2, z, r() * 6.28, 1.1, null, 1, true));

  // ---------- muñecos de nieve ----------
  const smK = new Kind(snowman(pal), mat({ roughness: 0.6 }));
  S.scatterOut(14, 1.5, 20, 1.2, (x, z, d, i, s) => smK.add(x, S.gy(x, z) - 0.15, z, S.face(-s * T.rx[i], -s * T.rz[i]) + (r() - 0.5) * 0.8, 0.9 + r() * 0.3, null, 0.9 + r() * 0.3, true));
  S.scatterOff(Math.max(2, Math.round(T.len / 500)), 1.0, (x, z, i, s) => smK.add(x, S.gy(x, z) - 0.15, z, S.face(-s * T.rx[i], -s * T.rz[i]), 1, null, 1, true));

  // ---------- cristales de hielo luminosos ----------
  const crM = new THREE.MeshStandardMaterial({ vertexColors: false, roughness: 0.15, metalness: 0.1, emissive: '#5a7cff', emissiveIntensity: 0.9, transparent: true, opacity: 0.88 });
  const crK = new Kind(crystal(), crM, { shadow: false });
  const crC = ['#bff4ff', '#ffc8f0', '#d8c8ff', '#a8fff0'];
  S.scatterOut(40, 1, 30, 1.2, (x, z) => crK.add(x, S.gy(x, z) - 0.3, z, r() * 6.28, 0.7 + r() * 0.9, S.pick(crC), 0.7 + r() * 1.1, S.near(x, z)));

  // ---------- cabañas ----------
  const cab = [0, 1, 2].map(k => cabin(pal, k)), win = cabinWindows();
  const chimneys = [];
  const placeCabin = (x, z, ry) => {
    const y = S.gy(x, z) - 0.25, k = (r() * 3) | 0;
    solid.push(xform(cab[k], x, y, z, ry, 1)); glow.push(xform(win, x, y, z, ry, 1));
    const c = Math.cos(ry), s = Math.sin(ry); chimneys.push(new THREE.Vector3(x + c * 2.2 + s * -0.6, y + 8.2, z - s * 2.2 + c * -0.6));
  };
  S.scatterOut(16, 4, 26, 6, (x, z) => { const i = S.F.idx(x, z); placeCabin(x, z, Math.atan2(T.px[i] - x, T.pz[i] - z) + (r() - 0.5) * 0.5); }, 8);
  S.scatterBox(8, 35, 150, 6, (x, z) => placeCabin(x, z, r() * 6.28), 10, 60);
  cab.forEach(g => g.dispose()); win.dispose();
  // humo de chimenea: bolitas que suben y se desvanecen (instanciado)
  const smG = new THREE.IcosahedronGeometry(0.6, 1), smM = new THREE.MeshStandardMaterial({ color: '#e8e4f0', roughness: 1, transparent: true, opacity: 0.55, depthWrite: false });
  const PUFF = 6, smIM = new THREE.InstancedMesh(smG, smM, Math.max(1, chimneys.length * PUFF)); smIM.count = chimneys.length * PUFF; smIM.frustumCulled = false; S.group.add(smIM);
  { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    S.updaters.push((dt, t) => {
      let n = 0;
      for (let c = 0; c < chimneys.length; c++) for (let k = 0; k < PUFF; k++) {
        const u = ((t * 0.35 + k / PUFF + c * 0.37) % 1), C = chimneys[c];
        p.set(C.x + u * 2.5 + Math.sin(t + k) * 0.3, C.y + u * 6, C.z + u * 1.2); const s = 0.5 + u * 1.8; sc.set(s, s, s);
        m4.compose(p, q, sc); smIM.setMatrixAt(n++, m4);
      }
      smIM.instanceMatrix.needsUpdate = true;
    }); }

  // ---------- farolas cálidas junto al muro (visibles desde la cámara de carrera) ----------
  // poste alto de forja con farol de cristal cálido + halo aditivo (Points, 1 draw call) + charco de luz
  const poleK = new Kind(merge([part(cyl(0.14, 0.2, 6.6, 6), '#23262f', 0, 3.3, 0), part(box(1.5, 0.12, 0.12), '#23262f', 0.6, 6.45, 0),
    part(cyl(0.12, 0.42, 0.4, 6), '#23262f', 1.25, 6.35, 0), part(cyl(0.34, 0.34, 0.1, 6), '#23262f', 1.25, 5.25, 0), part(cyl(0.4, 0.5, 0.35, 8), '#23262f', 0, 0.18, 0)]), mat({ roughness: 0.5, metalness: 0.5 }), { shadow: false });
  const bulbM = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); bulbM.color.setScalar(6);
  const bulbK = new Kind(part(cyl(0.28, 0.28, 0.85, 6), '#ffc070', 1.25, 5.75, 0), bulbM, { shadow: false });
  const poolG = new THREE.CircleGeometry(7, 24); poolG.rotateX(-Math.PI / 2);
  { const p = poolG.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getZ(i)) / 7, k = Math.pow(Math.max(0, 1 - d), 1.8); c[i * 3] = k; c[i * 3 + 1] = k * 0.6; c[i * 3 + 2] = k * 0.25; } poolG.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); }
  const poolM = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const poolK = new Kind(poolG, poolM, { shadow: false, receive: false });
  const halo = [];
  for (const s of [-1, 1]) for (let i = (s > 0 ? 0 : 9); i < T.N; i += 18) {
    const p = S.at(i, s * (e + 0.9)); if (S.F.dist(p.x, p.z) < e + 0.5 || !S.free(p.x, p.z, 0.4)) continue;
    const ry = S.face(-s * T.rx[i], -s * T.rz[i]) - Math.PI / 2, y = S.gy(p.x, p.z);
    poleK.add(p.x, y, p.z, ry, 1, null, 1, true); bulbK.add(p.x, y, p.z, ry, 1, null, 1, true);
    const hx = p.x + Math.cos(ry) * 1.25, hz = p.z - Math.sin(ry) * 1.25;
    halo.push(hx, y + 5.75, hz);
    poolK.add(hx, S.gy(hx, hz) + 0.08, hz, 0, 1, null, 1, false);
  }
  if (halo.length) {
    const hc = document.createElement('canvas'); hc.width = hc.height = 64; const hx = hc.getContext('2d');
    const gr = hx.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,210,1)'); gr.addColorStop(0.18, 'rgba(255,190,110,0.75)'); gr.addColorStop(0.5, 'rgba(255,140,60,0.18)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
    hx.fillStyle = gr; hx.fillRect(0, 0, 64, 64);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(halo, 3));
    const hm = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(hc), size: 6.0, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    hm.color.setRGB(1.6, 1.25, 0.9);
    const pts = new THREE.Points(hg, hm); pts.renderOrder = 3; S.group.add(pts);
  }

  // ---------- copos de nieve cayendo alrededor de la cámara (1 draw call, todo en el shader) ----------
  {
    const NF = 1400, pos = new Float32Array(NF * 3), rs = r;
    for (let k = 0; k < NF; k++) { pos[k * 3] = rs() * 70; pos[k * 3 + 1] = rs() * 30; pos[k * 3 + 2] = rs() * 70; }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uPR: { value: 1 } },
      vertexShader: `uniform float uT; uniform vec3 uCam; uniform float uPR; varying float vA;
        void main(){ vec3 b = vec3(70.0, 30.0, 70.0); vec3 p = position + vec3(sin(uT*0.7 + position.y)*1.5 + uT*1.2, -uT*2.2, cos(uT*0.5 + position.x)*1.2);
          p = mod(p - uCam + b*0.5, b) + uCam - b*0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          float d = -mv.z; vA = smoothstep(1.5, 4.0, d) * (1.0 - smoothstep(22.0, 34.0, d));
          gl_PointSize = clamp(90.0 * uPR / d, 1.0, 9.0); }`,
      fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = (1.0 - smoothstep(0.2, 0.5, r)) * vA * 0.85; if (a < 0.01) discard; gl_FragColor = vec4(0.92, 0.95, 1.0, a); }` });
    const flakes = new THREE.Points(fg, fm); flakes.frustumCulled = false; flakes.renderOrder = 4; S.group.add(flakes);
    S.updaters.push((dt, t, cam) => { fm.uniforms.uT.value = t; if (cam) fm.uniforms.uCam.value.copy(cam.position); });
  }

  // ---------- lago helado ----------
  const iceM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.2 }); iceM.userData.noGround = true;
  const iceB = new Batch(iceM);
  S.scatterBox(2, 10, 120, 18, (x, z, d) => {
    const R = Math.min(26, d - e - 6), y = Math.min(S.gy(x, z), S.gy(x + R, z), S.gy(x - R, z), S.gy(x, z + R), S.gy(x, z - R)) + 0.1;
    const pos = [], col = [], A = 40, ci = new THREE.Color('#9fd8ff'), co = new THREE.Color('#e8f6ff');
    const wave = a => 1 + 0.15 * Math.sin(a * 3 + x) + 0.08 * Math.sin(a * 5 + z);
    for (let a = 0; a < A; a++) { const a0 = a / A * 6.28, a1 = (a + 1) / A * 6.28; pos.push(x, y, z, x + Math.cos(a1) * R * wave(a1), y, z + Math.sin(a1) * R * wave(a1), x + Math.cos(a0) * R * wave(a0), y, z + Math.sin(a0) * R * wave(a0)); col.push(ci.r, ci.g, ci.b, co.r, co.g, co.b, co.r, co.g, co.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); iceB.push(g);
    for (let k = 0; k < 8; k++) { const a = r() * 6.28; rockK.add(x + Math.cos(a) * R * 1.05, y - 0.2, z + Math.sin(a) * R * 1.05, r() * 6.28, 0.6 + r() * 0.6, null, 0.6, false); }
  }, 30, 40);
  const im = iceB.mesh(false, true); if (im) { im.userData.noGround = true; S.group.add(im); }

  // ---------- telesillas ----------
  const towerG = merge([part(cyl(0.35, 0.5, 14, 8), '#3a3f4e', 0, 7, 0), part(box(5.6, 0.45, 0.45), '#e8262a', 0, 14, 0), part(box(1.4, 0.8, 1.4), '#2a2e3a', 0, 0.4, 0), part(cyl(0.3, 0.3, 0.3, 8), '#ffd23f', -2.5, 13.7, 0, Math.PI / 2, 0, 0), part(cyl(0.3, 0.3, 0.3, 8), '#ffd23f', 2.5, 13.7, 0, Math.PI / 2, 0, 0)]);
  const chairG = merge([part(cyl(0.04, 0.04, 2.6, 4), '#333', 0, -1.3, 0), part(box(1.8, 0.18, 0.7), '#e8262a', 0, -2.6, 0.15), part(box(1.8, 0.8, 0.12), '#e8262a', 0, -2.15, -0.2), part(box(1.9, 0.08, 0.08), '#333', 0, -2.0, 0.55)]);
  const towersK = new Kind(towerG, mat({ roughness: 0.5, metalness: 0.3 }));
  const lifts = [];
  for (let L = 0; L < 2; L++) {
    // de un punto junto a la pista hacia fuera, cuesta arriba
    let best = null;
    for (let t = 0; t < 60; t++) {
      const i = (r() * T.N) | 0, s = r() < 0.5 ? -1 : 1, a = S.at(i, s * (e + 12)), b = S.at(i, s * (e + 150));
      if (S.F.dist(a.x, a.z) < e + 9 || S.F.dist(b.x, b.z) < e + 100) continue;
      let ok = true; for (let k = 0; k <= 10; k++) { const u = k / 10, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u; if (S.F.dist(x, z) < e + 8) ok = false; }
      if (!ok || lifts.some(l => Math.hypot(l.a.x - a.x, l.a.z - a.z) < 120)) continue;
      best = { a, b }; break;
    }
    if (!best) continue;
    const { a, b } = best, len = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len, ry = Math.atan2(dx, dz);
    const nT = Math.ceil(len / 28), pts = [];
    for (let k = 0; k <= nT; k++) {
      const u = k / nT, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = S.gy(x, z) - 0.3;
      towersK.add(x, y, z, ry, 1, null, 1, S.near(x, z)); S.take(x, z, 2);
      pts.push(new THREE.Vector3(x, y + 13.7, z));
    }
    // estaciones
    for (const [p, h] of [[a, 0], [b, 1]]) {
      const y = S.gy(p.x, p.z) - 0.3;
      solid.push(xform(merge([part(box(8, 4, 6), '#d8dde8', 0, 2, 0), part(box(9, 0.6, 7), pal[2], 0, 4.3, 0), part(box(3, 2.2, 0.2), '#ffc46a', 0, 1.6, 3.05)]), p.x, y, p.z, ry, 1));
      S.take(p.x, p.z, 6);
    }
    for (const side of [-1, 1]) {
      // eje x local de la torre (tras rotar ry) = (cos ry, 0, -sin ry)
      const off = new THREE.Vector3(Math.cos(ry) * 2.5 * side, 0, -Math.sin(ry) * 2.5 * side);
      const sag = []; for (let k = 0; k < pts.length - 1; k++) { sag.push(pts[k].clone().add(off)); const m = pts[k].clone().lerp(pts[k + 1], 0.5).add(off); m.y -= 1.2; sag.push(m); } sag.push(pts[pts.length - 1].clone().add(off));
      const curve = new THREE.CatmullRomCurve3(sag, false, 'catmullrom', 0.3);
      solid.push(part(new THREE.TubeGeometry(curve, nT * 6, 0.05, 3), '#1a1a1a'));
      lifts.push({ a, b, curve, side, n: Math.ceil(len / 14), ry });
    }
  }
  const totalChairs = lifts.reduce((s, l) => s + l.n, 0);
  const chairIM = new THREE.InstancedMesh(chairG, mat({ roughness: 0.5 }), Math.max(1, totalChairs)); chairIM.count = totalChairs; chairIM.frustumCulled = false; S.group.add(chairIM);
  { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), ax = new THREE.Vector3(0, 1, 0);
    S.updaters.push((dt, t) => {
      let n = 0;
      for (const l of lifts) { q.setFromAxisAngle(ax, l.ry); for (let k = 0; k < l.n; k++) { let u = (k / l.n + t * 0.012) % 1; if (l.side < 0) u = 1 - u; l.curve.getPointAt(u, p); m4.compose(p, q, one); chairIM.setMatrixAt(n++, m4); } }
      chairIM.instanceMatrix.needsUpdate = true;
    }); }

  for (const k of [...Object.values(P), rockK, smK, crK, poleK, bulbK, poolK, towersK]) k.build(S.group);
  closeCommon(S);
}
