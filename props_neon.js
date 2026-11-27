// =====================================================================
// props_neon.js — Neón City (noche): rascacielos con ventanas procedurales (shader en espacio mundo),
//   remates de neón en cornisas, antenas con baliza, letreros de neón parpadeantes, pantallas gigantes
//   animadas, puentes peatonales iluminados sobre la pista, farolas de tubo, bolardos luminosos,
//   coches voladores, dirigible publicitario y skyline lejano.
// buildNeon(S)
// =====================================================================
import * as THREE from 'three';
import { part, merge, xform, mat, Batch, Kind, inject, neonMat, setPhase, neonAtlas, brandAtlas, PU, NEON } from './props_lib.js';
import { horizon, closeCommon } from './props_common.js';

const cyl = (a, b, h, s = 8) => new THREE.CylinderGeometry(a, b, h, s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// material de fachada: ventanas procedurales en espacio mundo (sirve para mallas fusionadas e instanciadas)
function facadeMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
  return inject(m, 'facade', 'varying vec3 vWp; varying vec3 vWn; varying vec2 vBS;', `
    vBS = uv;
    #ifdef USE_INSTANCING
      vBS = fract(instanceMatrix[3].xz * vec2(0.0137, 0.0219) + vec2(0.31, 0.77));
    #endif
    vec4 wp4 = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wp4 = instanceMatrix * wp4;
    #endif
    vec3 wn0 = objectNormal;
    #ifdef USE_INSTANCING
      wn0 = mat3(instanceMatrix) * wn0;
    #endif
    vWp = (modelMatrix * wp4).xyz; vWn = normalize(mat3(modelMatrix) * wn0);`,
    'varying vec3 vWp; varying vec3 vWn; varying vec2 vBS; float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    ['#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    if (abs(vWn.y) < 0.5) {
      float u = abs(vWn.x) > abs(vWn.z) ? vWp.z : vWp.x; float v = vWp.y;
      // variación POR EDIFICIO (uv = semilla, estilo): tamaño/forma de ventana, ocupación, color dominante
      vec2 blk = floor(vBS * 977.0);
      float b1 = vBS.x, b2 = fract(vBS.x * 7.13 + vBS.y * 3.7), b3 = fract(vBS.y * 5.31 + 0.17), st = vBS.y;
      vec2 csz; float mx, my;
      if (st < 0.28) { csz = vec2(1.4 + b1, 2.9 + b2 * 0.8); mx = 0.2; my = 0.25; }          // ventanas sueltas
      else if (st < 0.52) { csz = vec2(2.0 + b1 * 1.5, 3.4); mx = 0.04; my = 0.3; }          // bandas corridas
      else if (st < 0.74) { csz = vec2(1.1 + b1 * 0.6, 3.2); mx = 0.32; my = 0.06; }          // listones verticales
      else { csz = vec2(3.6 + b1 * 2.0, 4.2 + b2 * 1.5); mx = 0.1; my = 0.14; }               // paños grandes
      vec2 cell = floor(vec2(u, v) / csz); vec2 f = fract(vec2(u, v) / csz);
      float win = step(mx, f.x) * step(f.x, 1.0 - mx) * step(my, f.y) * step(f.y, 1.0 - my);
      float h = hsh(cell + blk * 17.0 + floor(vWn.xz * 3.0) * 5.0);
      float rowOff = step(0.62 + b2 * 0.2, hsh(vec2(floor(cell.y / (1.0 + floor(b1 * 3.0))), blk.x * 3.0 + blk.y)));   // franjas de plantas apagadas
      float colOff = step(0.78, hsh(vec2(floor(cell.x / 3.0), blk.y * 5.0 + blk.x)));
      float occ = 0.2 + b3 * 0.6;                                                                   // ocupación 20–80 %
      float lit = step(occ, h) * step(1.5, v) * (1.0 - rowOff) * (1.0 - colOff * 0.85);
      float flick = step(0.995, hsh(cell + floor(uTime * 0.5)));
      vec3 dom = b2 < 0.45 ? vec3(1.0, 0.78, 0.45) : b2 < 0.7 ? vec3(0.7, 0.88, 1.0) : b2 < 0.85 ? vec3(0.5, 1.0, 0.95) : vec3(1.0, 0.55, 0.9);
      vec3 wc = h > 0.93 ? vec3(1.0, 0.85, 0.6) : dom;
      wc *= 0.55 + 0.75 * hsh(cell * 1.7 + 2.0);
      totalEmissiveRadiance += win * (lit * (1.0 - flick) * wc * 0.6 + (1.0 - lit) * vec3(0.012, 0.016, 0.04));
      diffuseColor.rgb *= mix(1.0, 0.25, win);
      diffuseColor.rgb *= 0.85 + 0.15 * step(0.1, fract(v / csz.y));
    }`]);
}
// pantalla gigante animada
function screenMat(seed) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: PU.uTime, map: { value: brandAtlas() }, uSeed: { value: seed } }, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform float uSeed; uniform sampler2D map; varying vec2 vUv;
      void main(){
        float t = uTime + uSeed * 7.0; float seg = floor(t / 4.0); float f = fract(t / 4.0);
        float ci = mod(seg * 5.0 + uSeed * 3.0, 12.0);
        vec2 o = vec2(mod(ci, 4.0) * 0.25, 1.0 - (floor(ci / 4.0) + 1.0) * 0.25);
        vec2 uv = vUv; uv.x += (1.0 - smoothstep(0.0, 0.12, f)) * 1.0;
        vec3 col = texture2D(map, o + clamp(uv, 0.002, 0.998) * 0.25).rgb * step(uv.x, 1.0);
        float k = vUv.x * 6.0 + vUv.y * 3.0 - t * 1.5; vec3 rb = 0.5 + 0.5 * cos(6.28 * (k * 0.15 + vec3(0.0, 0.33, 0.67)));
        col = mix(col, rb, (1.0 - step(uv.x, 1.0)) * 0.9);
        col *= 1.0 - smoothstep(0.9, 1.0, f) * 0.6;
        vec2 px = fract(vUv * vec2(160.0, 90.0)); col *= 0.7 + 0.3 * step(0.25, px.x) * step(0.25, px.y);
        float sl = 0.92 + 0.08 * sin(vUv.y * 400.0 - t * 30.0);
        gl_FragColor = vec4(col * 1.3 * sl, 1.0); }`,
  });
}

export function buildNeon(S) {
  const T = S.T, e = S.e, r = S.r, pal = S.pal;
  // ---------- horizonte: colinas oscuras lejanas ----------
  horizon(S, { gap: 600, depth: 300, hMin: 20, hMax: 110, colors: ['#0a0618', '#160c30', '#2a1450'], ridge: true, pow: 1.4, freq: 2.5, seed: 17, base: -10, K: 6, mat: { roughness: 1 } });

  const solid = S.solid, glow = S.glow;
  const fac = new Batch(facadeMat());
  const neonB = new Batch(neonMat());
  const bColors = ['#2a2f4a', '#33284a', '#1f3348', '#3a3a52', '#28243a', '#2e3a4e', '#402a48'];
  const beacons = [];
  let signN = 0;
  // un edificio en (x,z) de w×d×h, girado ry; face = vector hacia la pista
  const building = (x, z, w, d, h, ry, nearTrack) => {
    const y = S.gy(x, z) - 0.5, col = S.pick(bColors), P = [];
    const tiers = h > 40 && r() < 0.6 ? 2 : 1;
    P.push(part(box(w, h, d), col, 0, h / 2, 0));
    if (tiers === 2) { const h2 = h * (0.2 + r() * 0.25); P.push(part(box(w * 0.7, h2, d * 0.7), col, 0, h + h2 / 2, 0)); h += h2; }
    P.push(part(box(w + 0.4, 0.6, d + 0.4), '#15151f', 0, h + 0.3, 0));
    // planta baja: escaparates. uv = (semilla, estilo) por edificio → el shader de fachada varía ventanas
    const bg = merge(P), bs = r(), bst = r(), bu = bg.attributes.uv; for (let k = 0; k < bu.count; k++) bu.setXY(k, bs, bst);
    fac.push(xform(bg, x, y, z, ry, 1));
    const c = pal[(r() * pal.length) | 0], c2 = pal[(r() * pal.length) | 0];
    const G = [];
    // cornisas de neón
    for (const [ww, dd, yy] of [[w + 0.5, d + 0.5, h + 0.62], [w + 0.1, d + 0.1, 4.2]]) {
      G.push(part(box(ww, 0.18, 0.18), yy > 5 ? c : c2, 0, yy, dd / 2), part(box(ww, 0.18, 0.18), yy > 5 ? c : c2, 0, yy, -dd / 2));
      G.push(part(box(0.18, 0.18, dd), yy > 5 ? c : c2, ww / 2, yy, 0), part(box(0.18, 0.18, dd), yy > 5 ? c : c2, -ww / 2, yy, 0));
    }
    // aristas verticales iluminadas en algunos
    if (r() < 0.4) for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) G.push(part(box(0.15, h - 4, 0.15), c, sx * (w / 2 + 0.05), 4 + (h - 4) / 2, sz * (d / 2 + 0.05)));
    // escaparate de planta baja
    G.push(part(new THREE.PlaneGeometry(w * 0.8, 2.6), S.pick(['#6a4a30', '#2a5a6a', '#5a2a52']), 0, 1.8, d / 2 + 0.03));
    glow.push(xform(merge(G), x, y, z, ry, 1));
    // remates de azotea: máquinas de clima, depósito de agua o caseta (rompen el perfil de "dado")
    { const R = []; const q = r();
      if (q < 0.45) for (let k = 0; k < 1 + ((r() * 3) | 0); k++) R.push(part(box(1.5 + r() * 2.5, 1 + r() * 1.4, 1.5 + r() * 2), '#3a3c48', (r() - 0.5) * w * 0.6, h + 1.1, (r() - 0.5) * d * 0.6));
      else if (q < 0.7) { const tx = (r() - 0.5) * w * 0.4, tz = (r() - 0.5) * d * 0.4; R.push(part(cyl(1.6, 1.6, 3, 10), '#4a3a34', tx, h + 3.9, tz), part(new THREE.ConeGeometry(1.75, 0.9, 10), '#2a2226', tx, h + 5.85, tz));
        for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) R.push(part(cyl(0.1, 0.1, 2.4, 4), '#2a2a32', tx + a * 1.1, h + 1.2, tz + b * 1.1)); }
      else if (q < 0.85) R.push(part(box(w * 0.4, 3, d * 0.35), col, (r() - 0.5) * w * 0.3, h + 1.5, (r() - 0.5) * d * 0.3));
      if (R.length) solid.push(xform(merge(R), x, y, z, ry, 1)); }
    // antena con baliza
    if (h > 35 && r() < 0.7) {
      solid.push(xform(merge([part(cyl(0.12, 0.25, 8, 5), '#3a3a4a', 0, h + 4.6, 0), part(cyl(0.6, 0.6, 0.4, 8), '#3a3a4a', 0, h + 0.8, 0)]), x, y, z, ry, 1));
      beacons.push([x, y + h + 8.8, z]);
    }
    // letrero de neón en la fachada que mira a la pista
    if (nearTrack && r() < 0.85) {
      const cell = signN++ % 16, sw = Math.min(w * 0.85, 10), sh = sw / 2, sy = 6 + r() * Math.max(1, h - 14);
      const g = new THREE.PlaneGeometry(sw, sh); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (cell % 4) / 4 + uv.getX(i) * 0.25, 1 - (Math.floor(cell / 4) + 1) / 4 + uv.getY(i) * 0.25);
      const pg = part(g, '#ffffff', 0, sy, d / 2 + 0.25); setPhase(pg, r());
      neonB.push(xform(pg, x, y, z, ry, 1));
      solid.push(xform(part(box(sw + 0.4, sh + 0.4, 0.2), '#0b0b12', 0, sy, d / 2 + 0.1), x, y, z, ry, 1));
    }
    // letrero vertical lateral
    if (nearTrack && r() < 0.45) {
      const cell = signN++ % 16, g = new THREE.PlaneGeometry(9, 2.2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (cell % 4) / 4 + uv.getX(i) * 0.25, 1 - (Math.floor(cell / 4) + 1) / 4 + uv.getY(i) * 0.25);
      const sx = (r() < 0.5 ? -1 : 1) * (w / 2 - 1.2);
      for (const fz of [1, -1]) { const pg = part(g.clone(), '#ffffff', 0, 0, 0, 0, fz > 0 ? 0 : Math.PI, Math.PI / 2); pg.translate(sx, 9 + r() * 6, d / 2 + 1.4 + fz * 0.12); setPhase(pg, r()); neonB.push(xform(pg, x, y, z, ry, 1)); }
      solid.push(xform(part(box(2.6, 9.4, 0.18), '#0b0b12', sx, 9 + 3, d / 2 + 1.4), x, y, z, ry, 1));
    }
  };

  // ---------- pantallas gigantes ----------
  const scrs = [];
  for (let k = 0; k < 4; k++) {
    const i = Math.round(((k + 0.3) / 4) * T.N + r() * 20) % T.N, s = k % 2 ? 1 : -1;
    const p = S.at(i, s * (e + 9)); if (!S.okOut(p.x, p.z, 8, 2)) continue;
    const y = S.gy(p.x, p.z), ry = S.face(-s * T.rx[i] - T.tx[i] * 0.6, -s * T.rz[i] - T.tz[i] * 0.6);
    const W = 22, H = 12.4, base = 14;
    solid.push(xform(merge([part(box(W + 1.4, H + 1.4, 1), '#14141c', 0, base + H / 2, -0.55), part(box(1.4, base, 1.4), '#2a2a36', -W / 3, base / 2, -1), part(box(1.4, base, 1.4), '#2a2a36', W / 3, base / 2, -1)]), p.x, y, p.z, ry, 1));
    glow.push(xform(merge([part(box(W + 1.6, 0.25, 0.25), pal[k % pal.length], 0, base - 0.2, 0), part(box(W + 1.6, 0.25, 0.25), pal[k % pal.length], 0, base + H + 0.75, 0)]), p.x, y, p.z, ry, 1));
    const sm = new THREE.Mesh(xform(part(new THREE.PlaneGeometry(W, H), '#fff', 0, base + H / 2, 0), p.x, y, p.z, ry, 1), screenMat(k)); sm.matrixAutoUpdate = false; scrs.push(sm);
    S.take(p.x, p.z, 10);
  }
  // fusionar las pantallas en una sola malla (comparten shader)
  if (scrs.length) { const ms = screenMat(1.7); const g = merge(scrs.map(m => m.geometry)); const sm = new THREE.Mesh(g, ms); sm.matrixAutoUpdate = false; S.group.add(sm); }

  // ---------- anillo de edificios junto al muro (fachadas mirando a la pista) ----------
  const step = 7;
  for (const s of [-1, 1]) for (let i = 0; i < T.N; i += step) {
    const w = 10 + r() * 10, d = 10 + r() * 8, h = 14 + r() * 40 * (r() < 0.25 ? 2 : 1);
    const dist = e + 4 + d / 2 + r() * 4, p = S.at(i, s * dist);
    if (!S.okOut(p.x, p.z, Math.max(w, d) * 0.55, 3)) continue;
    // todas las esquinas lejos del muro
    const ry = S.face(-s * T.rx[i], -s * T.rz[i]); let ok = true;
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const lx = a * w / 2, lz = b * d / 2, cx = p.x + Math.cos(ry) * lx + Math.sin(ry) * lz, cz = p.z - Math.sin(ry) * lx + Math.cos(ry) * lz; if (S.F.dist(cx, cz) < e + 2.5) ok = false; }
    if (!ok) continue;
    S.take(p.x, p.z, Math.max(w, d) * 0.6);
    building(p.x, p.z, w, d, h, ry, true);
  }
  // segunda y tercera fila (más altas)
  S.scatterOut(70, 18, 70, 9, (x, z) => { const i = S.F.idx(x, z); building(x, z, 12 + r() * 14, 12 + r() * 12, 30 + r() * 70, Math.atan2(T.px[i] - x, T.pz[i] - z), r() < 0.5); }, 8);
  S.scatterBox(90, 50, 260, 10, (x, z) => building(x, z, 14 + r() * 16, 14 + r() * 16, 40 + r() * 110, r() * 6.28, false), 6, 160);

  // ---------- skyline lejano instanciado ----------
  {
    const g = part(box(1, 1, 1), '#ffffff', 0, 0.5, 0);
    const sk = new Kind(g, facadeMat(), { shadow: false, receive: false });
    const F = S.F, R0 = Math.hypot(F.x1 - F.x0, F.z1 - F.z0) / 2;
    for (let k = 0; k < 260; k++) {
      const a = r() * 6.28, rr = R0 + 120 + r() * 260, x = F.cx + Math.cos(a) * rr, z = F.cz + Math.sin(a) * rr;
      if (S.F.dist(x, z) < e + 150) continue;
      const w = 18 + r() * 30, h = 50 + r() * 200 * r();
      sk.list.push([x, -2, z, r() * 6.28, w, h, S.pick(bColors), false]);
    }
    // Kind usa escala uniforme x/z = s, y = sy
    sk.build(S.group);
  }

  // ---------- puentes peatonales sobre la pista ----------
  const nB = 3;
  for (let b = 0; b < nB; b++) {
    const i = Math.round(((b + 0.62) / nB) * T.N) % T.N;
    if (T.ramps.some(R => Math.abs(((i - R.i0 + T.N) % T.N)) < 40 || Math.abs(((R.i0 - i + T.N) % T.N)) < 20)) continue;
    const top = T.py[i] + 10.5, ry = T.heading[i], span = 2 * (e + 3);
    const cx = T.px[i], cz = T.pz[i];
    const P = [part(box(span, 1.0, 4.5), '#2a2a3a', 0, top, 0), part(box(span, 0.12, 4.6), '#3a3a50', 0, top + 0.56, 0)];
    for (const sz of [-2.2, 2.2]) { P.push(part(box(span, 1.2, 0.1), '#4a5a7a', 0, top + 1.2, sz)); P.push(part(box(span, 0.12, 0.2), '#555', 0, top + 1.85, sz)); }
    for (let k = 0; k < 12; k++) P.push(part(box(0.12, 4, 0.12), '#555', -span / 2 + (k + 0.5) * span / 12, top + 2.6, -2.2), part(box(0.12, 4, 0.12), '#555', -span / 2 + (k + 0.5) * span / 12, top + 2.6, 2.2));
    P.push(part(box(span, 0.2, 4.8), '#22222e', 0, top + 4.6, 0));
    for (const sd of [-1, 1]) {
      const lx = sd * (e + 3), wx = cx + Math.cos(ry) * lx, wz = cz - Math.sin(ry) * lx, gy = S.gy(wx, wz);
      P.push(part(box(3, top - gy + 5, 5.5), '#2e2e40', lx, gy + (top - gy + 5) / 2 - 0.5, 0));
      S.take(wx, wz, 4);
    }
    solid.push(xform(merge(P), cx, 0, cz, ry, 1));
    const G = [];
    for (const sz of [-2.3, 2.3]) G.push(part(box(span, 0.18, 0.18), pal[b % pal.length], 0, top - 0.55, sz), part(box(span, 0.12, 0.12), pal[(b + 1) % pal.length], 0, top + 4.45, sz));
    for (let k = 0; k < 16; k++) G.push(part(box(0.6, 0.08, 3.6), '#e0f8ff', -span / 2 + (k + 0.5) * span / 16, top - 0.52, 0));
    glow.push(xform(merge(G), cx, 0, cz, ry, 1));
    // cartel bajo el puente (ambas caras)
    for (const fz of [1, -1]) { const cell = (b * 3 + (fz > 0 ? 0 : 7)) % 16, g = new THREE.PlaneGeometry(14, 3.0); const uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, (cell % 4) / 4 + uv.getX(q) * 0.25, 1 - (Math.floor(cell / 4) + 1) / 4 + uv.getY(q) * 0.25); const pg = part(g, '#fff', 0, top + 1.2, fz * 2.42, 0, fz > 0 ? 0 : Math.PI, 0); setPhase(pg, 0.1 + b * 0.2); neonB.push(xform(pg, cx, 0, cz, ry, 1)); }
  }

  // ---------- farolas de tubo y bolardos ----------
  const poleK = new Kind(merge([part(cyl(0.1, 0.14, 7, 6), '#20202c', 0, 3.5, 0), part(box(2.2, 0.14, 0.14), '#20202c', 0.9, 7, 0)]), mat({ roughness: 0.4, metalness: 0.6 }), { shadow: false });
  const tubeK = new Kind(part(box(1.6, 0.12, 0.3), '#ffffff', 1.1, 6.85, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), { shadow: false });
  for (const s of [-1, 1]) for (let i = (s > 0 ? 0 : 11); i < T.N; i += 22) {
    const p = S.at(i, s * (e + 1.2)); if (S.F.dist(p.x, p.z) < e + 0.8) continue;
    const ry = S.face(-s * T.rx[i], -s * T.rz[i]) - Math.PI / 2, y = S.gy(p.x, p.z);
    poleK.add(p.x, y, p.z, ry, 1, null, 1, true); tubeK.add(p.x, y, p.z, ry, 1, S.pick(['#18f0ff', '#ff2bd6', '#c16bff']), 1, true);
  }
  // pilonas holográficas sólidas en la zona exterior
  const pyK = new Kind(merge([part(cyl(0.7, 0.9, 1.4, 10), '#1a1a26', 0, 0.7, 0), part(cyl(0.45, 0.6, 2.2, 10), '#2a2a3a', 0, 2.5, 0)]), mat({ roughness: 0.4, metalness: 0.6 }));
  const ringK = new Kind(merge([part(new THREE.TorusGeometry(0.75, 0.08, 6, 20), '#ffffff', 0, 1.45, 0, Math.PI / 2, 0, 0), part(new THREE.TorusGeometry(0.55, 0.07, 6, 20), '#ffffff', 0, 3.65, 0, Math.PI / 2, 0, 0), part(new THREE.OctahedronGeometry(0.4, 0), '#ffffff', 0, 4.4, 0)]), new THREE.MeshBasicMaterial({ toneMapped: false }), { shadow: false });
  S.scatterOff(Math.round(T.len / 140), 0.9, (x, z) => { const y = S.gy(x, z), c = S.pick(pal); pyK.add(x, y, z, 0, 1, null, 1, true); ringK.add(x, y, z, 0, 1, c, 1, true); });

  // ---------- focos que barren el cielo (3 conos aditivos, 1 material) ----------
  {
    const cg = new THREE.CylinderGeometry(9, 0.5, 260, 16, 1, true); cg.translate(0, 130, 0);
    const cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
      uniforms: { uC: { value: new THREE.Color(0.55, 0.5, 0.85) } },
      vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = position.y / 260.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.5); float a = (1.0 - rim) * (1.0 - vY) * smoothstep(0.0, 0.03, vY) * 0.22; gl_FragColor = vec4(uC * a, a); }' });
    const lights = [];
    for (let k = 0; k < 3; k++) {
      let x, z, ok = false; for (let t = 0; t < 40 && !ok; t++) { const i = (r() * T.N) | 0, sd = r() < 0.5 ? -1 : 1, p = S.at(i, sd * (e + 60 + r() * 90)); x = p.x; z = p.z; ok = S.F.dist(x, z) > e + 50; }
      if (!ok) continue;
      const m = new THREE.Mesh(cg, cm); m.position.set(x, S.gy(x, z), z); m.frustumCulled = false; m.renderOrder = 2; S.group.add(m); lights.push({ m, ph: k * 2.1, sp: 0.25 + k * 0.08 });
    }
    S.updaters.push((dt, t) => { for (const L of lights) { L.m.rotation.set(0.35 * Math.sin(t * L.sp + L.ph), t * 0.15 + L.ph, 0.3 * Math.cos(t * L.sp * 0.8 + L.ph)); } });
  }

  // balizas rojas de antenas
  if (beacons.length) {
    const bm = new THREE.MeshBasicMaterial({ color: '#ff2a3a', toneMapped: false });
    const bIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 6, 4), bm, beacons.length), m4 = new THREE.Matrix4();
    beacons.forEach((b, n) => { m4.makeTranslation(b[0], b[1], b[2]); bIM.setMatrixAt(n, m4); }); bIM.matrixAutoUpdate = false; S.group.add(bIM);
    S.updaters.push((dt, t) => { const v = 0.35 + 0.65 * (Math.sin(t * 3) > 0.2 ? 1 : 0); bm.color.setRGB(v, v * 0.16, v * 0.22); });
  }

  // ---------- coches voladores ----------
  const carG = merge([part(box(1.8, 0.6, 3.6), '#2a2a3a', 0, 0, 0), part(box(1.4, 0.5, 1.8), '#5ad8ff', 0, 0.5, -0.2), part(box(1.6, 0.1, 0.1), '#ff2a3a', 0, 0, -1.82), part(box(1.6, 0.12, 0.1), '#ffffff', 0, 0, 1.82), part(box(1.9, 0.08, 3.4), '#ff2bd6', 0, -0.32, 0)]);
  const carM = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const cars = []; const F = S.F;
  for (let k = 0; k < 40; k++) cars.push({ cx: F.cx + (r() - 0.5) * (F.x1 - F.x0) * 0.6, cz: F.cz + (r() - 0.5) * (F.z1 - F.z0) * 0.6, R: 80 + r() * 260, y: 30 + r() * 60, sp: (0.03 + r() * 0.05) * (r() < 0.5 ? -1 : 1), ph: r() * 6.28 });
  const carIM = new THREE.InstancedMesh(carG, carM, cars.length); carIM.frustumCulled = false; S.group.add(carIM);
  { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), ax = new THREE.Vector3(0, 1, 0);
    S.updaters.push((dt, t) => {
      cars.forEach((C, n) => { const a = C.ph + t * C.sp; p.set(C.cx + Math.cos(a) * C.R, C.y + Math.sin(t * 0.7 + C.ph) * 2, C.cz + Math.sin(a) * C.R); q.setFromAxisAngle(ax, -a + (C.sp > 0 ? 0 : Math.PI)); m4.compose(p, q, one); carIM.setMatrixAt(n, m4); });
      carIM.instanceMatrix.needsUpdate = true;
    }); }

  // ---------- dirigible publicitario ----------
  {
    const P = [part(new THREE.SphereGeometry(1, 20, 12), '#d8d8e8', 0, 0, 0, 0, 0, 0, 7, 7, 22), part(box(3, 2, 6), '#2a2a3a', 0, -7.5, 0)];
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) P.push(part(box(0.4, 5, 5), '#ff2bd6', Math.sin(a) * 4, Math.cos(a) * 4, -19, 0, 0, -a));
    const zep = new THREE.Mesh(merge(P), mat({ roughness: 0.5 }));
    const scr = screenMat(3.3);
    const sg = merge([part(new THREE.PlaneGeometry(22, 6), '#fff', 7.15, 0, 0, 0, Math.PI / 2, 0), part(new THREE.PlaneGeometry(22, 6), '#fff', -7.15, 0, 0, 0, -Math.PI / 2, 0)]);
    const zs = new THREE.Mesh(sg, scr); zep.add(zs);
    const zg = new THREE.Group(); zg.add(zep); S.group.add(zg);
    const R = Math.hypot(F.x1 - F.x0, F.z1 - F.z0) * 0.32;
    S.updaters.push((dt, t) => { const a = t * 0.02; zep.position.set(F.cx + Math.cos(a) * R, 70, F.cz + Math.sin(a) * R); zep.rotation.y = -a; });
  }

  for (const B of [fac, neonB]) { const m = B.mesh(false, true); if (m) { m.userData.noGround = true; S.group.add(m); } }
  for (const k of [poleK, tubeK, pyK, ringK]) k.build(S.group);
  closeCommon(S);
}
