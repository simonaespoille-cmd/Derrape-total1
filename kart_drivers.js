// =====================================================================
// kart_drivers.js — pilotos cartoon procedurales (propiedad: especialista de personajes)
// API interna para kart.js:
//   DRIVERS[id] → estilo del piloto (escala, colores, rasgos)
//   buildDriver(pal, ch, st) → {
//     legs(b, seatY, seatZ)                 añade piernas/zapatos al Builder del chasis
//     torso: BufferGeometry  (origen = cadera)          shoulders: [[x,y,z],[x,y,z]] (local torso)
//     neck: [x,y,z] (local torso)  head/eyes: geo (origen = centro de la cabeza), headY (cuello→centro)
//     mouth: geo|null (origen = centro de la boca), mouthPos [x,y,z] (local cabeza)
//     arm(L): BufferGeometry (de hombro a mano a lo largo de +Y, guante en el extremo)
//     dyn: geo|null — pelo/cintas que se balancean (origen = punto de anclaje), dynPos [x,y,z] (local cabeza)
//     hairTop: altura (local cabeza) del punto más alto del pelo/accesorio (para colocar estrellitas)
//   }
// =====================================================================
import * as THREE from 'three';
import { Builder, xf, sph, ell, cap, cyl, cone, box, rbox, tor, tube, pipe, lathe, shapeExtrude, shapeFrom, bendXY, bendY, faceDir, sphDir, mirrorX } from './kart_parts.js';
import { emblem } from './kart_bodies.js';

export const DRIVERS = {
  lola: { scale: 1, hr: 0.31, hair: '#d8441c', hair2: '#ffb21f', iris: '#2f8a3a', glove: '#ffffff', brow: 0.12, emblem: 'flame', skin2: '#f7a58a' },
  max: { scale: 1.02, hr: 0.31, hair: '#22242a', iris: '#2a62d6', glove: '#ffe14d', brow: -0.12, emblem: 'bolt', skin2: '#f0a080' },
  pipa: { scale: 0.86, hr: 0.31, hair: '#ff8cc6', iris: '#c0307a', glove: '#ff5aa5', brow: 0.2, emblem: 'heart', lashes: true, skin2: '#ff9cae' },
  bruno: { scale: 1.16, hr: 0.32, hair: '#4a2c14', iris: '#5a3a20', glove: '#6b4223', brow: -0.18, emblem: 'horns', wide: 1.12, skin2: '#c7735a' },
  nina: { scale: 0.96, hr: 0.31, hair: '#4b2490', iris: '#8a3ff0', glove: '#d6b3ff', brow: 0.1, emblem: 'moon', lashes: true, skin2: '#f4a6a6' },
  coco: { scale: 0.95, hr: 0.31, hair: '#2a8a3a', iris: '#141414', glove: null, brow: 0.05, emblem: 'flower', beady: true, skin2: '#e98aa0' },
  iker: { scale: 1.0, hr: 0.31, hair: '#eef8ff', iris: '#33aee8', glove: '#7fd8f2', brow: -0.05, emblem: 'flake', skin2: '#f3a7a0' },
  sombra: { scale: 1.0, hr: 0.31, hair: '#16171b', iris: '#18d6a3', glove: '#1b1d22', brow: -0.35, emblem: 'eye', glowEyes: true, skin2: '#7a7f90' },
};

function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString(); }
function mixc(a, b, t) { return '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString(); }

// tubo con radio variable r0 → r1 (coletas, cintas)
function taperTube(pts, r0, r1, seg = 18, rs = 10) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const g = new THREE.TubeGeometry(c, seg, 1, rs, false), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let j = 0; j <= seg; j++) { const t = j / seg, ctr = c.getPointAt(t), r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    for (let i = 0; i <= rs; i++) { const k = j * (rs + 1) + i; v.set(n.getX(k), n.getY(k), n.getZ(k)); p.setXYZ(k, ctr.x + v.x * r, ctr.y + v.y * r, ctr.z + v.z * r); } }
  return g;
}
// cinta plana ondulada (pts = línea central, w = anchura, normal de la cinta ~ up)
function ribbon(pts, w0, w1, th = 0.012) {
  const g = []; for (let i = 0; i < pts.length - 1; i++) { const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]), m = a.clone().add(b).multiplyScalar(0.5), d = b.clone().sub(a), L = d.length();
    const w = w0 + (w1 - w0) * (i + 0.5) / (pts.length - 1); const bx = new THREE.BoxGeometry(w, th, L * 1.12); bx.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize())); bx.translate(m.x, m.y, m.z); g.push(bx); }
  return g;
}
// casquete esférico: parte superior de la esfera hasta theta (0 = polo norte)
const capSph = (r, theta, w = 28, h = 14, ps = 0, pl = Math.PI * 2) => new THREE.SphereGeometry(r, w, h, ps, pl, 0, theta);

export function buildDriver(pal, ch) {
  const D = DRIVERS[ch.id] || DRIVERS.lola;
  const S = D.scale, R = D.hr * (0.9 + S * 0.1), wide = D.wide || 1;
  const C = {
    skin: pal.c(ch.skin, 'skin'), skinD: pal.c(shade(ch.skin, 0.82), 'skin'), blush: pal.c(D.skin2, [0.6, 0, 0, 0]),
    hair: pal.c(D.hair, 'hair'), hair2: pal.c(D.hair2 || D.hair, 'hair'), suit: pal.c(ch.suit, 'cloth'), suitD: pal.c(shade(ch.suit, 0.7), 'cloth'),
    accent: pal.c(ch.accent, 'gloss'), helmet: pal.c(ch.helmet, 'paint'), body: pal.c(ch.body, 'paint'),
    white: pal.c('#ffffff', 'eye'), black: pal.c('#121216', 'eye'), iris: pal.c(D.iris, 'eye'), irisL: pal.c(mixc(D.iris, '#ffffff', 0.35), 'eye'),
    shine: pal.c('#ffffff', 'glow'), mouth: pal.c('#5a1622', 'matte'), tongue: pal.c('#ff6f7d', 'skin'), teeth: pal.c('#fbfbff', 'gloss'),
    glove: pal.c(D.glove || ch.skin, D.glove ? 'leather' : 'skin'), chrome: pal.c('#e8ecf2', 'chrome'), glass: pal.c('#222a38', 'glass'),
    glow: pal.c(ch.accent, 'glow'), shoe: pal.c(shade(ch.body, 0.6), 'gloss'), sole: pal.c('#f4f4f4', 'plastic'), brow: pal.c(D.browC || D.hair, 'hair'),
    dark: pal.c('#1a1b20', 'cloth'),
  };
  if (ch.id === 'sombra') { C.brow = pal.c('#0c0d10', 'hair'); C.skin = pal.c('#6c7184', 'skin'); }
  if (ch.id === 'iker') C.brow = pal.c('#cfe6f5', 'hair');

  // ---------------------------------------------------------- TORSO (origen = cadera)
  const tb = new Builder(pal);
  const tw = 0.2 * S * wide, th = S;
  tb.add(ell(tw, 0.17 * th, 0.15 * S, 18, 12), C.suitD, 0, 0.06 * th, -0.02);          // caderas
  tb.add(ell(tw * 1.08, 0.24 * th, 0.165 * S, 22, 14), C.suit, 0, 0.27 * th, 0, 0.12);  // pecho
  tb.add(tor(tw * 0.95, 0.03 * S, 8, 24), C.suitD, 0, 0.1 * th, 0, Math.PI / 2, 0, 0, 1, 0.78, 1); // cinturón
  tb.add(rbox(0.09 * S, 0.06 * S, 0.03, 0.01), C.chrome, 0, 0.1 * th, 0.13 * S);
  for (const s of [-1, 1]) tb.add(sph(0.085 * S, 14, 10), C.suit, s * tw * 1.0, 0.4 * th, -0.01);          // hombros
  const neck = [0, 0.5 * th, 0.0];
  tb.add(cyl(0.065 * S, 0.075 * S, 0.12, 12), C.skinD, neck[0], neck[1] - 0.03, neck[2]);
  tb.add(tor(0.085 * S, 0.035 * S, 8, 20), C.accent, 0, 0.46 * th, 0.0, Math.PI / 2 + 0.15, 0, 0);       // cuello del mono
  // emblema en el pecho y franjas
  emblem(tb, C.body, D.emblem, 0, 0.33 * th, 0.16 * S, -0.25, 0, 0, 0.09 * S, C.white, 0.62);
  for (const s of [-1, 1]) tb.add(cap(0.018, 0.3 * th, 6, 3), C.accent, s * tw * 0.75, 0.25 * th, 0.115 * S, 0.1, 0, s * 0.15);
  // extras por personaje
  if (ch.id === 'iker') { // bufanda con cola al viento
    tb.add(tor(0.11, 0.05, 10, 24), C.accent, 0, 0.45 * th, 0.0, Math.PI / 2 + 0.1, 0, 0, 1, 1, 0.9);
    tb.add(tor(0.11, 0.05, 10, 24), pal.c('#3ccbe8', 'cloth'), 0, 0.42 * th, 0.0, Math.PI / 2 + 0.1, 0, 0, 1.02, 1.02, 0.5);
    pipe(tb, C.accent, [[0.08, 0.44, -0.1], [0.14, 0.42, -0.28], [0.12, 0.46, -0.46]], 0.045);
    pipe(tb, pal.c('#3ccbe8', 'cloth'), [[0.04, 0.43, -0.1], [0.04, 0.36, -0.26], [0.0, 0.4, -0.4]], 0.04);
  }
  if (ch.id === 'bruno') { // chaleco abierto
    for (const s of [-1, 1]) tb.add(ell(tw * 0.55, 0.22, 0.12, 14, 10), pal.c('#5a3418', 'leather'), s * tw * 0.62, 0.28, 0.06, 0.1, s * -0.3, 0);
  }
  if (ch.id === 'sombra') { // fajín y bufanda-cinta trasera
    tb.add(tor(tw * 0.98, 0.04, 8, 24), C.glow, 0, 0.14, 0, Math.PI / 2, 0, 0, 1, 0.8, 1);
    pipe(tb, C.glow, [[0.06, 0.12, -0.13], [0.14, 0.1, -0.3], [0.2, 0.18, -0.46]], 0.03);
    pipe(tb, C.glow, [[-0.04, 0.12, -0.13], [-0.1, 0.06, -0.3], [-0.12, 0.12, -0.44]], 0.025);
  }
  if (ch.id === 'coco') { // poncho
    tb.add(new THREE.ConeGeometry(tw * 1.5, 0.3, 20, 1, true), C.suit, 0, 0.32, 0.0);
    tb.add(tor(tw * 1.48, 0.025, 6, 20), pal.c('#e2262a', 'cloth'), 0, 0.2, 0, Math.PI / 2);
    tb.add(tor(tw * 1.3, 0.02, 6, 20), pal.c('#2f6fe0', 'cloth'), 0, 0.25, 0, Math.PI / 2);
  }
  // espalda del mono (vista de juego): emblema grande, franja vertical y hombreras de color
  emblem(tb, C.body, D.emblem, 0, 0.3 * th, -0.165 * S, 0.12, Math.PI, 0, 0.1 * S, C.white, 0.66);
  tb.add(rbox(0.05 * S, 0.34 * th, 0.03, 0.012), C.accent, 0, 0.22 * th, -0.15 * S, -0.1);
  for (const s of [-1, 1]) tb.add(ell(0.1 * S, 0.06 * S, 0.11 * S, 14, 8), C.accent, s * tw * 1.0, 0.45 * th, -0.01, 0, 0, s * -0.35);
  tb.add(rbox(0.018, 0.2 * th, 0.012, 0.005), C.chrome, 0, 0.28 * th, 0.162 * S, -0.18); // cremallera
  const shoulders = [[tw * 1.0, 0.4 * th, -0.01], [-tw * 1.0, 0.4 * th, -0.01]];

  // ---------------------------------------------------------- CABEZA (origen = centro)
  const hb = new Builder(pal), eb = new Builder(pal), db = new Builder(pal); let dynPos = null, hairTop = R * 1.1;
  const DY = (geo, cell, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => db.add(geo, cell, x, y, z, rx, ry, rz, sx, sy, sz);
  const hs = ch.id === 'coco' ? [0.95, 1.1, 0.95] : [wide, 0.96, 0.98];
  hb.add(sph(R, 28, 20), C.skin, 0, 0, 0, 0, 0, 0, ...hs);
  hb.add(ell(R * 0.82 * wide, R * 0.55, R * 0.78, 22, 14), C.skin, 0, -R * 0.34, R * 0.08);          // mofletes/mandíbula
  // nariz
  const nd = sphDir(0, -0.17);
  hb.add(ell(R * 0.12, R * 0.1, R * 0.11, 14, 10), ch.id === 'bruno' ? C.blush : C.skin, nd.x * R * 0.98, nd.y * R * 0.98, nd.z * R * 0.98, 0, 0, 0, ch.id === 'bruno' ? 1.4 : 1);
  // orejas
  if (ch.id !== 'sombra') for (const s of [-1, 1]) hb.add(ell(R * 0.14, R * 0.2, R * 0.1, 12, 10), C.skin, s * R * 0.95 * wide, -R * 0.06, -R * 0.05, 0, s * 0.4, 0);
  // rubor
  for (const s of [-1, 1]) { const d = sphDir(s * 0.62, -0.3); hb.add(faceDir(ell(R * 0.16, R * 0.1, R * 0.03, 14, 8), d), C.blush, d.x * R * 0.99 * wide, d.y * R * 0.97, d.z * R * 0.99); }

  // ojos (malla aparte para parpadear): grandes, juntos y algo verticales (estilo cartoon)
  const eyeYaw = D.beady ? 0.3 : 0.25, eyePitch = 0.04;
  const headRad = (yaw, pitch) => { const d = sphDir(yaw, pitch); return R / Math.hypot(d.x / hs[0], d.y / hs[1], d.z / hs[2]); }; // radio de la cabeza en esa dirección
  for (const s of [-1, 1]) {
    const d = sphDir(s * eyeYaw, eyePitch), g = [];
    const big = ch.id === 'pipa' ? 1.1 : ch.id === 'bruno' ? 0.86 : ch.id === 'nina' ? 1.05 : 1;
    let er = headRad(s * eyeYaw, eyePitch) * 0.93;
    if (D.beady) {
      g.push([ell(R * 0.15, R * 0.22, R * 0.1, 16, 12), C.black, 0, 0, 0]);
      g.push([sph(R * 0.055, 8, 6), C.shine, s * -R * 0.04, R * 0.08, R * 0.085]);
      g.push([sph(R * 0.028, 6, 6), C.shine, s * R * 0.04, -R * 0.07, R * 0.085]);
    } else if (D.glowEyes) {
      const sh = shapeExtrude([[-0.55, -0.1], [0.5, -0.25], [0.6, 0.12], [-0.3, 0.38]], 0.2, 0.05, true);
      xf(sh, 0, 0, 0, 0, 0, 0, R * 0.34, R * 0.34, R * 0.3); if (s < 0) mirrorX(sh);
      g.push([sh, C.glow, 0, 0, R * 0.02]);
      g.push([sph(R * 0.035, 6, 6), C.shine, s * R * 0.06, R * 0.02, R * 0.07]);
      er = headRad(s * eyeYaw, eyePitch) * 0.96;
    } else {
      const ew = R * 0.235 * big, eh = R * 0.33 * big;
      g.push([ell(ew, eh, R * 0.13, 20, 16), C.white, 0, 0, 0]);
      g.push([ell(ew * 0.74, eh * 0.7, R * 0.05, 20, 14), C.iris, s * -ew * 0.05, -eh * 0.08, R * 0.095]);
      g.push([ell(ew * 0.5, eh * 0.42, R * 0.03, 16, 10), C.irisL, s * -ew * 0.05, -eh * 0.26, R * 0.112]);
      g.push([ell(ew * 0.38, eh * 0.42, R * 0.05, 16, 12), C.black, s * -ew * 0.05, -eh * 0.04, R * 0.12]);
      g.push([ell(R * 0.075 * big, R * 0.09 * big, R * 0.04, 12, 8), C.shine, s * ew * 0.12, eh * 0.3, R * 0.15]);
      g.push([sph(R * 0.03 * big, 8, 6), C.shine, s * -ew * 0.42, -eh * 0.36, R * 0.14]);
      // párpado superior (línea oscura gruesa que da expresión)
      const lid = tor(ew * 1.0, R * 0.028, 6, 16, Math.PI * 0.8); lid.rotateZ(Math.PI * 0.1); lid.scale(1, eh / ew, 1); g.push([lid, C.black, 0, 0, R * 0.075]);
      if (D.lashes) for (let i = 0; i < 3; i++) g.push([cap(R * 0.022, R * 0.12, 4, 2), C.black, s * (ew * 0.72 + i * ew * 0.16), eh * (0.78 - i * 0.24), R * 0.06, 0, 0, s * (-0.8 - i * 0.35)]);
    }
    for (const [geo, cell, x, y, z, rx = 0, ry = 0, rz = 0] of g) {
      xf(geo, x, y, z, rx, ry, rz); faceDir(geo, d);
      eb.add(geo, cell, d.x * er, d.y * er, d.z * er);
    }
    // ceja arqueada (por delante del flequillo: rasgo clave de la expresión)
    const bp = eyePitch + (D.beady ? 0.4 : 0.47), byaw = s * (eyeYaw + 0.03), bd = sphDir(byaw, bp);
    const bw = R * (ch.id === 'bruno' ? 0.07 : 0.05), arc = 1.1;
    const bg = tor(R * 0.3, bw, 6, 12, arc); bg.rotateZ(Math.PI / 2 - arc / 2); bg.translate(0, -R * 0.3, 0); bg.scale(1, 0.7, 1);
    xf(bg, 0, 0, 0, 0, 0, s * D.brow); faceDir(bg, bd);
    const br = (D.browR || 1.09) * headRad(byaw, bp);
    hb.add(bg, C.brow, bd.x * br, bd.y * br, bd.z * br);
  }

  // boca (malla aparte): sonrisa abierta con dientes y lengua
  let mouth = null; const mpitch = -0.36, md = sphDir(0, mpitch), mr = headRad(0, mpitch) * 0.99, mouthPos = [md.x * mr, md.y * mr, md.z * mr];
  if (ch.id !== 'sombra') {
    const mb = new Builder(pal);
    const s = new THREE.Shape(); const mw = R * (ch.id === 'bruno' ? 0.36 : 0.3), mh = R * 0.24;
    s.moveTo(-mw, mh * 0.4); s.quadraticCurveTo(0, mh * 0.02, mw, mh * 0.4); s.quadraticCurveTo(mw * 0.8, -mh, 0, -mh); s.quadraticCurveTo(-mw * 0.8, -mh, -mw, mh * 0.4);
    const g = shapeFrom(s, R * 0.05, R * 0.014); bendXY(g, R * 0.95); g.rotateX(0.32);
    mb.add(g, C.mouth);
    const t = ell(mw * 0.5, mh * 0.34, R * 0.04, 14, 8); bendXY(t, R); t.rotateX(0.32); mb.add(t, C.tongue, 0, -mh * 0.6, R * 0.018);
    const te = rbox(mw * 1.15, mh * 0.26, R * 0.035, 0.01, 1); bendY(te, R * 0.9); te.rotateX(0.32); mb.add(te, C.teeth, 0, mh * 0.1, R * 0.022);
    mouth = mb.build();
  }

  // pelo / accesorios por piloto
  const H = (geo, cell, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => hb.add(geo, cell, x, y, z, rx, ry, rz, sx, sy, sz);
  const onSph = (yaw, pitch, rr = 1) => { const d = sphDir(yaw, pitch); return [d.x * R * rr * wide, d.y * R * rr, d.z * R * rr]; };
  const hairCap = (cell, rr = 1.07, theta = Math.PI * 0.52, dy = 0.02, dz = -0.04) => { H(capSph(R * rr, theta), cell, 0, R * dy, R * dz, -0.35, 0, 0, wide, 1, 1); H(sph(R * rr * 0.98, 24, 16), cell, 0, -R * 0.04, -R * 0.2, 0, 0, 0, wide, 1, 0.9); };
  const fringe = (cell, n, yawSpan, pitch, len, thick = 0.13) => {
    for (let i = 0; i < n; i++) {
      const yaw = (n === 1 ? 0 : (i / (n - 1) - 0.5) * 2) * yawSpan; const d = sphDir(yaw, pitch);
      const g = ell(R * thick, R * len, R * 0.1, 12, 10); xf(g, 0, -R * len * 0.5, 0, 0, 0, -yaw * 0.6); faceDir(g, d);
      H(g, cell, d.x * R * 1.02 * wide, d.y * R * 1.02 + R * len * 0.25, d.z * R * 1.02);
    }
  };
  // pinchos de pelo: [yaw, pitch (posición), largo, radio, pitch de la dirección]
  const spikes = (cell, list) => { for (const [yaw, pitch, len, rad, dp = 0] of list) { const p = sphDir(yaw, pitch), d = sphDir(yaw * 1.3, dp); const g = cone(R * rad, R * len, 8); g.translate(0, R * len * 0.45, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); H(g, cell, p.x * R * 0.95 * wide, p.y * R * 0.95, p.z * R * 0.95); } };
  const goggles = (strap, rim, lens, pitch = 0.62, rr = 1.06) => {
    H(tor(R * 1.03, R * 0.045, 8, 32), strap, 0, R * 0.32, -R * 0.06, Math.PI / 2 - 0.5, 0, 0, wide, 1, 1);
    for (const s of [-1, 1]) {
      const d = sphDir(s * 0.32, pitch); const p = [d.x * R * rr * wide, d.y * R * rr, d.z * R * rr];
      H(faceDir(xf(tor(R * 0.16, R * 0.05, 8, 20), 0, 0, 0), d), rim, ...p);
      H(faceDir(ell(R * 0.16, R * 0.16, R * 0.05, 14, 10), d), lens, ...p);
      H(faceDir(xf(sph(R * 0.04, 6, 6), R * 0.06, R * 0.06, R * 0.05), d), C.shine, ...p);
    }
  };

  switch (ch.id) {
    case 'lola': {
      hairCap(C.hair);
      fringe(C.hair, 5, 0.55, 0.66, 0.3);
      for (const s of [-1, 1]) H(ell(R * 0.2, R * 0.42, R * 0.18, 12, 10), C.hair, s * R * 0.86, -R * 0.12, R * 0.12, 0, 0, s * 0.15);
      // dos coletas bajas que caen hacia abajo y atrás (nada de puntas hacia arriba: no deben leerse como cuernos),
      // con gomas amarillas y extremo redondeado; raya central y moñito en la nuca
      dynPos = [0, -R * 0.05, -R * 0.8];
      for (const s of [-1, 1]) {
        const P = [[s * 0.68, -0.02, -0.72], [s * 0.92, -0.3, -0.92], [s * 1.02, -0.68, -1.0], [s * 0.98, -1.02, -0.94], [s * 0.9, -1.22, -0.86]].map(([x, y, z]) => [x * R, y * R, z * R]);
        DY(taperTube(P, R * 0.25, R * 0.17, 20, 12), C.hair); DY(sph(R * 0.25, 14, 10), C.hair, ...P[0]); DY(sph(R * 0.17, 12, 10), C.hair, ...P[4]);
        DY(tor(R * 0.22, R * 0.07, 8, 18), C.hair2, P[1][0], P[1][1], P[1][2], 1.0, s * 0.5, 0);
        for (const dz of [-1, 1]) DY(sph(R * 0.075, 8, 6), C.accent, P[1][0] + s * R * 0.16, P[1][1] + R * 0.1, P[1][2] + dz * R * 0.09);
        DY(tor(R * 0.18, R * 0.055, 8, 16), C.hair2, P[3][0], P[3][1], P[3][2], 1.3, s * 0.3, 0);
      }
      H(sph(R * 0.24, 14, 10), C.hair, 0, R * 0.42, -R * 0.98);                    // moñito
      H(tor(R * 0.15, R * 0.05, 8, 16), C.hair2, 0, R * 0.42, -R * 0.86, 0.3, 0, 0);
      H(tor(R * 1.075, R * 0.022, 6, 30, Math.PI * 0.62), pal.c(shade(D.hair, 0.55), 'hair'), 0, R * 0.02, -R * 0.04, 0, Math.PI / 2, Math.PI * 0.42); // raya
      for (let i = 0; i < 4; i++) { const yaw = Math.PI + (i - 1.5) * 0.42, d = sphDir(yaw, 0.1); H(faceDir(ell(R * 0.2, R * 0.42, R * 0.14, 12, 10), d), C.hair, d.x * R * 0.96, d.y * R * 0.96 - R * 0.28, d.z * R * 0.96); } // mechones de la nuca
      goggles(C.dark, C.accent, pal.c('#ff8a1f', 'glass'), 0.72, 1.12);
      break;
    }
    case 'max': {
      // pelo de pinchos bajo el casco
      spikes(C.hair, [[-0.4, 0.5, 0.42, 0.14, -0.2], [-0.13, 0.52, 0.48, 0.15, -0.35], [0.15, 0.52, 0.46, 0.15, -0.3], [0.42, 0.5, 0.4, 0.14, -0.15]]);
      H(capSph(R * 1.14, Math.PI * 0.46, 32, 16), C.helmet, 0, R * 0.04, -R * 0.06, -0.38);
      H(tor(R * 1.1, R * 0.06, 8, 36), pal.c(ch.body, 'paint'), 0, R * 0.12, R * 0.02, Math.PI / 2 - 0.38, 0, 0);
      H(tor(R * 1.15, R * 0.07, 8, 36, Math.PI * 0.74), pal.c(ch.body, 'paint'), 0, R * 0.04, -R * 0.06, 0, Math.PI / 2, 0);
      for (const s of [-1, 1]) emblem(hb, C.accent, 'bolt', s * R * 1.12, R * 0.3, -R * 0.1, 0, s * Math.PI / 2, 0, R * 0.6);
      // visera levantada
      H(new THREE.SphereGeometry(R * 1.2, 28, 8, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.2, Math.PI * 0.15), C.glass, 0, R * 0.12, 0, 0, 0, 0);
      for (const s of [-1, 1]) H(cyl(R * 0.1, R * 0.1, R * 0.06, 12), C.chrome, s * R * 1.13, R * 0.05, 0, 0, 0, Math.PI / 2);
      // cresta-aleta central y alerón trasero del casco (silueta de "piloto de fórmula" desde atrás)
      { const fin = shapeExtrude([[0.55, 0.0], [0.1, 0.18], [-0.55, 0.42], [-1.05, 0.5], [-1.0, 0.1], [-0.5, -0.02]], R * 0.12, R * 0.03, true); xf(fin, 0, 0, 0, 0, Math.PI / 2, 0, R * 1.05, R * 1.35, 1); H(fin, pal.c(ch.body, 'paint'), 0, R * 0.98, -R * 0.12, 0.2); hairTop = R * 1.5; }
      H(rbox(R * 1.5, R * 0.09, R * 0.38, R * 0.04), pal.c(ch.body, 'paint'), 0, -R * 0.02, -R * 1.18, -0.35);
      for (const s of [-1, 1]) H(rbox(R * 0.06, R * 0.3, R * 0.42, R * 0.025), C.accent, s * R * 0.76, R * 0.02, -R * 1.12, -0.35);
      emblem(hb, C.accent, 'bolt', 0, R * 0.45, -R * 1.08, -0.5, Math.PI, 0, R * 0.7, pal.c(ch.body, 'paint'), 0.75);
      // correa de las gafas por detrás
      H(tor(R * 1.12, R * 0.05, 6, 30, Math.PI * 0.9), C.dark, 0, R * 0.22, -R * 0.02, Math.PI / 2 - 0.2, 0, Math.PI * 1.05);
      break;
    }
    case 'pipa': {
      hairCap(C.hair, 1.08, Math.PI * 0.56);
      fringe(C.hair, 6, 0.6, 0.66, 0.26, 0.12);
      for (const s of [-1, 1]) H(ell(R * 0.26, R * 0.5, R * 0.3, 14, 12), C.hair, s * R * 0.84, -R * 0.24, R * 0.04, 0, 0, s * 0.12);
      for (const s of [-1, 1]) { H(sph(R * 0.36, 18, 14), C.hair, s * R * 0.72, R * 0.78, -R * 0.15); H(tor(R * 0.2, R * 0.07, 8, 16), C.helmet, s * R * 0.66, R * 0.64, -R * 0.12, 0.9, 0, s * 0.7); }
      // lazo
      for (const s of [-1, 1]) H(ell(R * 0.3, R * 0.2, R * 0.1, 14, 10), C.helmet, s * R * 0.28, R * 1.06, R * 0.02, 0.2, 0, s * -0.35);
      H(sph(R * 0.12, 12, 10), C.helmet, 0, R * 1.04, R * 0.08);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const p = onSph(s * (0.48 + i * 0.1), -0.18 - (i % 2) * 0.08, 1.0); H(sph(R * 0.022, 6, 4), pal.c('#d07a50', 'skin'), ...p); }
      // lazo grande en la nuca + tirabuzones que cuelgan de los moños
      // lazo alto en la coronilla trasera (lejos de la nuca: así no compone una "cara"), con cintas que caen por el pelo
      for (const s of [-1, 1]) H(ell(R * 0.36, R * 0.2, R * 0.13, 14, 10), C.helmet, s * R * 0.32, R * 0.78, -R * 0.8, -0.75, s * 0.25, s * -0.25);
      H(ell(R * 0.13, R * 0.12, R * 0.1, 12, 10), C.helmet, 0, R * 0.78, -R * 0.86, -0.75);
      for (const s of [-1, 1]) H(taperTube([[s * 0.06, 0.7, -0.9], [s * 0.14, 0.45, -1.04], [s * 0.2, 0.15, -1.1]].map(([x, y, z]) => [x * R, y * R, z * R]), R * 0.05, R * 0.04, 8, 6), C.helmet);
      dynPos = [0, R * 0.62, -R * 0.3];
      for (const s of [-1, 1]) { const P = [[s * 0.9, 0.62, -0.32], [s * 1.12, 0.3, -0.5], [s * 1.0, -0.05, -0.58], [s * 1.18, -0.4, -0.6], [s * 1.05, -0.72, -0.55]].map(([x, y, z]) => [x * R, y * R, z * R]); DY(taperTube(P, R * 0.17, R * 0.1), C.hair); DY(sph(R * 0.12, 10, 8), C.hair, ...P[4]); }
      break;
    }
    case 'bruno': {
      // gorro de aviador de cuero
      H(capSph(R * 1.1, Math.PI * 0.55, 30, 16), pal.c(ch.helmet, 'leather'), 0, R * 0.02, -R * 0.06, -0.3, 0, 0, wide, 1, 1);
      for (const s of [-1, 1]) H(rbox(R * 0.18, R * 0.6, R * 0.44, R * 0.08), pal.c(ch.helmet, 'leather'), s * R * 1.0 * wide, -R * 0.2, -R * 0.04, 0, 0, s * 0.1);
      for (const s of [-1, 1]) H(cyl(R * 0.04, R * 0.04, R * 0.3, 6), pal.c('#8a5a30', 'leather'), s * R * 0.75, -R * 0.62, R * 0.2, 0.5, 0, s * 0.6);
      H(tor(R * 1.06, R * 0.05, 8, 30, Math.PI * 0.62), pal.c('#6b4223', 'leather'), 0, R * 0.02, -R * 0.06, 0, Math.PI / 2, 0, wide, 1, 1);
      goggles(pal.c('#2a1a0e', 'leather'), C.chrome, pal.c('#ffb347', 'glass'), 0.68, 1.12);
      // cuernos de toro en el gorro (silueta inconfundible desde atrás) + costura y hebilla trasera
      for (const s of [-1, 1]) { const P = [[s * 0.78, 0.58, -0.1], [s * 1.18, 0.72, -0.12], [s * 1.42, 1.02, -0.06], [s * 1.46, 1.32, 0.02]].map(([x, y, z]) => [x * R * wide, y * R, z * R]); H(taperTube(P, R * 0.17, R * 0.03, 14, 10), C.ivory || pal.c('#f4ead0', 'gloss')); H(sph(R * 0.19, 12, 10), pal.c('#8a5a30', 'leather'), ...P[0]); }
      hairTop = R * 1.4;
      H(tor(R * 1.1, R * 0.035, 6, 30, Math.PI * 0.7), pal.c('#8a5a30', 'leather'), 0, R * 0.05, -R * 0.06, 0, Math.PI / 2, Math.PI * 0.55, wide, 1, 1);
      H(rbox(R * 0.24, R * 0.2, R * 0.06, R * 0.03), C.chrome, 0, -R * 0.2, -R * 1.08, 0.2);
      // bigotón
      for (const s of [-1, 1]) {
        H(ell(R * 0.26, R * 0.14, R * 0.14, 14, 10), C.hair, s * R * 0.2, -R * 0.24, R * 0.92, 0, s * 0.3, s * -0.35);
        H(ell(R * 0.12, R * 0.08, R * 0.08, 10, 8), C.hair, s * R * 0.42, -R * 0.2, R * 0.78, 0, 0, s * 0.8);
      }
      // barba de tres días
      H(ell(R * 0.84 * wide, R * 0.5, R * 0.8, 22, 14), pal.c(shade(ch.skin, 0.72), 'skin'), 0, -R * 0.42, R * 0.07);
      break;
    }
    case 'nina': {
      hairCap(C.hair, 1.08, Math.PI * 0.55);
      // melena trasera corta + coleta lateral larga sobre el hombro derecho (silueta asimétrica)
      H(ell(R * 0.92, R * 0.8, R * 0.5, 20, 14), C.hair, 0, -R * 0.35, -R * 0.55);
      dynPos = [R * 0.35, R * 0.55, -R * 0.82];
      { const P = [[0.3, 0.6, -0.85], [0.75, 0.6, -1.1], [1.15, 0.2, -1.12], [1.3, -0.35, -0.95], [1.22, -0.9, -0.8], [1.35, -1.3, -0.72]].map(([x, y, z]) => [x * R, y * R, z * R]);
        DY(taperTube(P, R * 0.3, R * 0.1, 22, 12), C.hair); DY(sph(R * 0.3, 14, 10), C.hair, ...P[0]);
        DY(tor(R * 0.24, R * 0.07, 8, 18), C.glow, P[1][0], P[1][1], P[1][2], 0, 0.9, 0.5);
        const tip = cone(R * 0.11, R * 0.36, 8); DY(tip, pal.c(ch.accent, 'hair'), P[5][0], P[5][1] - R * 0.12, P[5][2], 0, 0, Math.PI - 0.2); }
      for (const s of [-1, 1]) H(ell(R * 0.2, R * 0.7, R * 0.25, 12, 10), C.hair, s * R * 0.88, -R * 0.45, -R * 0.05, 0, 0, s * 0.08);
      // flequillo ladeado con mechón cian
      { const d = sphDir(-0.25, 0.55); const g = ell(R * 0.55, R * 0.22, R * 0.18, 16, 10); xf(g, 0, 0, 0, 0, 0, -0.45); faceDir(g, d); H(g, C.hair, d.x * R * 1.0, d.y * R * 1.0, d.z * R * 1.0); }
      { const d = sphDir(0.4, 0.48); const g = ell(R * 0.3, R * 0.14, R * 0.12, 14, 8); xf(g, 0, 0, 0, 0, 0, 0.5); faceDir(g, d); H(g, pal.c(ch.accent, 'hair'), d.x * R * 1.03, d.y * R * 1.03, d.z * R * 1.03); }
      // diadema espacial con auriculares y antena luminosa
      H(tor(R * 1.1, R * 0.05, 8, 32, Math.PI), pal.c(ch.helmet, 'paint'), 0, R * 0.05, -R * 0.08, -0.25, 0, 0);
      for (const s of [-1, 1]) { H(cyl(R * 0.26, R * 0.26, R * 0.14, 20), pal.c(ch.helmet, 'paint'), s * R * 1.04, 0, 0, 0, 0, Math.PI / 2); H(cyl(R * 0.17, R * 0.17, R * 0.16, 20), C.glow, s * R * 1.06, 0, 0, 0, 0, Math.PI / 2); }
      H(cyl(R * 0.025, R * 0.025, R * 0.7, 6), C.chrome, R * 1.12, R * 0.38, -R * 0.06, 0, 0, -0.3);
      H(sph(R * 0.09, 12, 10), C.glow, R * 1.24, R * 0.72, -R * 0.06);
      break;
    }
    case 'coco': {
      // costillas de cactus
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; if (Math.abs(Math.sin(a / 2 + 0)) < 0.0) continue; const yaw = a; if (Math.cos(yaw) > 0.55) continue; const d = sphDir(yaw, 0.05); H(ell(R * 0.1, R * 0.95, R * 0.08, 8, 12), pal.c(shade(ch.skin, 0.8), 'skin'), d.x * R * 0.9, R * 0.05, d.z * R * 0.9, 0, yaw, 0); }
      // espinas
      for (let i = 0; i < 22; i++) { const yaw = (i * 2.4) % (Math.PI * 2), pitch = -0.5 + ((i * 0.37) % 1.3); if (Math.cos(yaw) > 0.4 && pitch < 0.75) continue; const d = sphDir(yaw, pitch); const g = cone(R * 0.025, R * 0.16, 4); g.translate(0, R * 0.08, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); H(g, pal.c('#fff6c8', 'plastic'), d.x * R * 0.98, d.y * R * 1.08, d.z * R * 0.98); }
      // brazo de cactus en la cabeza
      H(cap(R * 0.15, R * 0.25, 10, 4), C.skin, -R * 1.05, R * 0.12, -R * 0.1, 0, 0, Math.PI / 2);
      H(cap(R * 0.14, R * 0.35, 10, 4), C.skin, -R * 1.25, R * 0.38, -R * 0.1);
      // flor
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; H(ell(R * 0.2, R * 0.07, R * 0.12, 12, 8), pal.c('#ff5aa5', 'gloss'), Math.cos(a) * R * 0.18, R * 1.13, Math.sin(a) * R * 0.18, 0, -a, 0.35); }
      H(sph(R * 0.11, 12, 10), pal.c('#ffd23f', 'gloss'), 0, R * 1.17, 0);
      break;
    }
    case 'iker': {
      spikes(C.hair, [[-0.45, 0.42, 0.42, 0.14, 0.1], [-0.16, 0.46, 0.5, 0.15, 0.0], [0.16, 0.46, 0.48, 0.15, 0.05], [0.45, 0.42, 0.42, 0.14, 0.12], [0.9, 0.2, 0.4, 0.13, 0.2], [-0.9, 0.2, 0.4, 0.13, 0.2]]);
      // gorro de lana
      H(capSph(R * 1.1, Math.PI * 0.45, 30, 14), pal.c(ch.helmet, 'cloth'), 0, R * 0.08, -R * 0.06, -0.3);
      for (let i = 0; i < 3; i++) H(tor(R * (1.07 - i * 0.12), R * 0.025, 6, 30), pal.c('#ffffff', 'cloth'), 0, R * (0.45 + i * 0.22), -R * (0.2 + i * 0.05), Math.PI / 2 - 0.3);
      H(tor(R * 1.08, R * 0.1, 10, 32), pal.c(shade(ch.helmet, 0.85), 'cloth'), 0, R * 0.32, -R * 0.02, Math.PI / 2 - 0.3);
      H(sph(R * 0.24, 10, 8), pal.c('#ffffff', 'cloth'), 0, R * 1.24, -R * 0.42);
      for (let i = 0; i < 8; i++) { const a = i * 0.8; H(sph(R * 0.11, 6, 5), pal.c('#ffffff', 'cloth'), Math.cos(a) * R * 0.16, R * (1.24 + Math.sin(i) * 0.12), -R * 0.42 + Math.sin(a) * R * 0.16); }
      hairTop = R * 1.5;
      // orejeras del gorro con cordones y borlas que se balancean
      for (const s of [-1, 1]) H(ell(R * 0.16, R * 0.42, R * 0.34, 12, 10), pal.c(ch.helmet, 'cloth'), s * R * 1.0, -R * 0.08, -R * 0.08, 0, 0, s * 0.12);
      dynPos = [0, -R * 0.45, -R * 0.1];
      for (const s of [-1, 1]) { const P = [[s * 1.0, -0.45, -0.1], [s * 1.08, -0.8, -0.22], [s * 1.02, -1.12, -0.38]].map(([x, y, z]) => [x * R, y * R, z * R]); DY(taperTube(P, R * 0.04, R * 0.035, 8, 6), pal.c('#ffffff', 'cloth')); DY(sph(R * 0.13, 10, 8), pal.c('#3ccbe8', 'cloth'), ...P[2]); }
      break;
    }
    case 'sombra': {
      // capucha con orejitas, abierta por delante
      const hood = pal.c('#4a5162', 'leather');
      H(new THREE.SphereGeometry(R * 1.16, 30, 18, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.78), hood, 0, R * 0.04, -R * 0.04);
      H(sph(R * 1.05, 20, 14), pal.c('#0b0c0f', 'cloth'), 0, 0, -R * 0.12);
      for (const s of [-1, 1]) { H(cone(R * 0.34, R * 0.78, 12), hood, s * R * 0.58, R * 1.15, -R * 0.15, -0.12, 0, s * -0.42); H(cone(R * 0.18, R * 0.5, 8), C.glow, s * R * 0.6, R * 1.12, -R * 0.02, -0.12, 0, s * -0.42); }
      hairTop = R * 1.55;
      H(cone(R * 0.4, R * 0.7, 12), hood, 0, -R * 0.55, -R * 1.0, -2.6, 0, 0); // pico de la capucha hacia la espalda
      // costura central limpia de la capucha (frente → nuca) + dos colas de la banda, lisas, con puntas luminosas
      H(tor(R * 1.175, R * 0.035, 6, 30, Math.PI * 0.85), C.glow, 0, R * 0.04, -R * 0.04, 0, Math.PI / 2, Math.PI * 0.15);
      H(sph(R * 0.14, 10, 8), pal.c('#3b3f48', 'leather'), 0, R * 0.42, -R * 1.0);
      dynPos = [0, R * 0.42, -R * 1.02];
      for (const s of [-1, 1]) { const P = [[0, 0.42, -1.02], [s * 0.14, 0.2, -1.2], [s * 0.22, -0.12, -1.3], [s * 0.27, -0.5, -1.24]].map(([x, y, z]) => [x * R, y * R, z * R]);
        DY(taperTube(P, R * 0.1, R * 0.08, 14, 8), pal.c('#3b3f48', 'leather')); DY(cone(R * 0.085, R * 0.2, 8), C.glow, P[3][0], P[3][1] - R * 0.08, P[3][2], Math.PI, 0, 0); }
      // máscara inferior con franja
      H(ell(R * 0.97, R * 0.56, R * 0.99, 24, 14), pal.c('#22252b', 'cloth'), 0, -R * 0.33, R * 0.06);
      H(tor(R * 0.9, R * 0.03, 6, 30, Math.PI), C.glow, 0, -R * 0.12, R * 0.07, Math.PI / 2 + 0.25, 0, 0);
      // banda en la frente
      H(tor(R * 1.0, R * 0.06, 8, 30), pal.c('#3b3f48', 'leather'), 0, R * 0.45, 0, Math.PI / 2 - 0.15);
      H(rbox(R * 0.36, R * 0.2, R * 0.06, R * 0.03), C.chrome, 0, R * 0.5, R * 0.93, -0.25);
      emblem(hb, C.glow, 'eye', 0, R * 0.5, R * 0.97, -0.25, 0, 0, R * 0.25);
      break;
    }
  }

  const head = hb.build(), eyes = eb.build();
  let dyn = null;
  if (db.list.length) { dyn = db.build(); dyn.translate(-dynPos[0], -dynPos[1], -dynPos[2]); dyn.computeBoundingSphere(); }
  const headY = R * 0.95;

  // ---------------------------------------------------------- BRAZO
  const sleeveC = C.suit;
  const arm = (L) => {
    const ab = new Builder(pal); const ar = 0.055 * S * (wide > 1 ? 1.2 : 1);
    ab.add(cap(ar, L * 0.5, 10, 3), sleeveC, 0, L * 0.3, 0);
    ab.add(cap(ar * 0.9, L * 0.4, 10, 3), ch.id === 'bruno' ? C.skin : sleeveC, 0, L * 0.68, 0);
    if (ch.id === 'bruno') ab.add(sph(ar * 1.05, 10, 8), sleeveC, 0, L * 0.5, 0);
    // guante
    const gr = 0.068 * S * (wide > 1 ? 1.15 : 1);
    ab.add(cyl(ar * 1.25, ar * 1.05, 0.06, 12), D.glove ? C.glove : C.skin, 0, L * 0.86, 0);
    ab.add(ell(gr, gr * 1.1, gr * 0.9, 14, 10), C.glove, 0, L, 0);
    ab.add(ell(gr * 0.4, gr * 0.6, gr * 0.4, 8, 6), C.glove, gr * 0.6, L - gr * 0.2, gr * 0.5, 0.4, 0, -0.5);
    if (ch.id === 'coco') for (let i = 0; i < 5; i++) ab.add(cone(0.008, 0.05, 4), pal.c('#fff6c8', 'plastic'), Math.cos(i * 1.3) * ar, L * (0.3 + i * 0.12), Math.sin(i * 1.3) * ar, Math.sin(i * 1.3) * 1.3, 0, -Math.cos(i * 1.3) * 1.3);
    return ab.build();
  };

  // ---------------------------------------------------------- PIERNAS (al chasis)
  const legs = (b, seatY, seatZ) => {
    for (const s of [-1, 1]) {
      const hip = [s * 0.11 * S, seatY + 0.1, seatZ + 0.05], knee = [s * 0.15 * S, seatY + 0.2, seatZ + 0.38 * S + 0.05], foot = [s * 0.15 * S, 0.3, seatZ + 0.7 * S];
      pipe(b, C.suitD, [hip, knee], 0.075 * S); pipe(b, C.suitD, [knee, foot], 0.065 * S);
      b.add(ell(0.075 * S, 0.07 * S, 0.12 * S, 12, 8), C.shoe, foot[0], foot[1], foot[2] + 0.05);
    }
  };

  return { legs, torso: tb.build(), shoulders, neck, head, eyes, headY, mouth, mouthPos, arm, R, scale: S, dyn, dynPos, hairTop };
}
