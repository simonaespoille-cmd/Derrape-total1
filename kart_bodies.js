// =====================================================================
// kart_bodies.js — carrocerías, ruedas y emblemas procedurales (propiedad: especialista de personajes)
// API interna para kart.js:
//   buildWheel(pal, spec) → BufferGeometry (eje = X, cara exterior hacia +X, centro en el origen)
//   BODY_TYPES[type](b, C, spec) → añade la carrocería al Builder b y devuelve la "spec" del kart:
//     { wheels:{fz, rz, fx, rx, fr, rr, fw, rw, style}, exhausts:[{p:[x,y,z], d:[x,y,z]}],
//       steer:{p:[x,y,z], tilt}, seat:{y,z}, glowCells }
//   emblem(b, cell, name, x,y,z, rx,ry,rz, s) — emblema 2D extruido (llama, rayo, corazón…)
// =====================================================================
import * as THREE from 'three';
import { Builder, xf, sph, ell, cap, cyl, cone, box, rbox, tor, tube, pipe, lathe, extrudeSide, shapeExtrude, shapeFrom, mirrorX } from './kart_parts.js';

// ---------------------------------------------------------------- ruedas
export function buildWheel(pal, w) {
  const b = new Builder(pal);
  const R = w.r, W = w.w, ri = R * 0.64;
  const tireC = pal.c('#1d1d22', 'rubber'), wallC = pal.c('#26262c', [0.7, 0, 0.1, 0]);
  // neumático (perfil de torta redondeada, revolucionado alrededor de Y)
  const t = w.style === 'knobby' ? 0.9 : 1;
  const prof = [[ri, -W / 2 + 0.01], [R * 0.86, -W / 2], [R * 0.96, -W / 2 + W * 0.06], [R * t, -W / 2 + W * 0.2], [R * t, W / 2 - W * 0.2], [R * 0.96, W / 2 - W * 0.06], [R * 0.86, W / 2], [ri, W / 2 - 0.01]];
  b.add(lathe(prof, 30), tireC);
  // dibujo
  const tread = (n, rows, bw, bl, bt, tilt, rr) => {
    for (let i = 0; i < n; i++) for (let row = 0; row < rows; row++) {
      const phi = (i + (row % 2) * 0.5) / n * Math.PI * 2;
      const yy = rows === 1 ? 0 : (row / (rows - 1) - 0.5) * W * 0.55;
      const g = box(bt, bl, bw); // caja simple: 12 triángulos por taco (la versión redondeada costaba ~108)
      g.rotateX(rows === 1 ? 0 : (row % 2 ? tilt : -tilt)); g.rotateY(phi - Math.PI / 2);
      g.translate(Math.sin(phi) * rr, yy, Math.cos(phi) * rr); b.add(g, tireC);
    }
  };
  if (w.style === 'knobby') tread(14, 3, R * 0.2, W * 0.26, R * 0.16, 0, R * 0.9);
  else if (w.style === 'slick') { b.add(tor(R * 0.83, 0.008, 4, 30), w.accent ?? wallC, 0, W / 2 - 0.004, 0, Math.PI / 2); b.add(tor(R * 0.83, 0.008, 4, 30), w.accent ?? wallC, 0, -W / 2 + 0.004, 0, Math.PI / 2); }
  else tread(16, 2, R * 0.16, W * 0.42, 0.035, 0.45, R - 0.006);
  // llanta
  const rimC = w.rim, chromeC = pal.c('#e8ecf2', 'chrome'), darkC = pal.c('#2a2d33', 'metal');
  b.add(lathe([[ri * 1.02, W * 0.4], [ri * 0.98, W * 0.3], [ri * 0.9, W * 0.12], [ri * 0.9, -W * 0.3], [ri * 1.0, -W * 0.38]], 26), w.rimStyle === 'dish' ? rimC : chromeC);
  b.add(cyl(ri * 0.9, ri * 0.9, W * 0.05, 24), darkC, 0, W * 0.05, 0);
  const sp = w.rimStyle === 'star' ? 6 : 5;
  if (w.rimStyle === 'dish') {
    b.add(lathe([[0.001, W * 0.36], [R * 0.16, W * 0.35], [R * 0.24, W * 0.26], [ri * 0.9, W * 0.2]], 24), rimC);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(sph(R * 0.05, 8, 6), darkC, Math.sin(a) * ri * 0.6, W * 0.24, Math.cos(a) * ri * 0.6, 0, 0, 0, 1, 0.4, 1); }
  } else {
    for (let i = 0; i < sp; i++) {
      const a = i / sp * Math.PI * 2, g = rbox(R * (w.rimStyle === 'star' ? 0.09 : 0.14), W * 0.12, ri * 0.82, 0.015, 1);
      g.translate(0, W * 0.26, ri * 0.47); g.rotateY(a); b.add(g, rimC);
    }
    b.add(cyl(R * 0.22, R * 0.26, W * 0.16, 16), rimC, 0, W * 0.26, 0);
  }
  b.add(ell(R * 0.13, W * 0.12, R * 0.13, 12, 8), chromeC, 0, W * 0.38, 0);
  const g = b.build(); g.rotateZ(-Math.PI / 2); return g;
}

// ---------------------------------------------------------------- emblemas
function circleShape(r, n = 20, cx = 0, cy = 0) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return p; }
const EMB = {
  flame: () => [shapeExtrude([[0, -0.5], [0.38, -0.25], [0.42, 0.1], [0.22, 0.05], [0.28, 0.5], [0.02, 0.18], [-0.08, 0.55], [-0.3, 0.1], [-0.42, -0.2]], 0.05, 0.015, true)],
  bolt: () => [shapeExtrude([[0.12, 0.55], [-0.3, 0.02], [-0.02, 0.02], [-0.16, -0.55], [0.32, 0.08], [0.04, 0.08]], 0.05, 0.015)],
  heart: () => { const s = new THREE.Shape(); s.moveTo(0, -0.45); s.bezierCurveTo(0.5, -0.05, 0.55, 0.45, 0.22, 0.45); s.bezierCurveTo(0.08, 0.45, 0, 0.3, 0, 0.22); s.bezierCurveTo(0, 0.3, -0.08, 0.45, -0.22, 0.45); s.bezierCurveTo(-0.55, 0.45, -0.5, -0.05, 0, -0.45); return [shapeFrom(s, 0.05, 0.015)]; },
  horns: () => { const s = new THREE.Shape(); s.moveTo(-0.5, 0.45); s.quadraticCurveTo(-0.45, -0.05, -0.12, -0.1); s.lineTo(-0.15, -0.45); s.lineTo(0.15, -0.45); s.lineTo(0.12, -0.1); s.quadraticCurveTo(0.45, -0.05, 0.5, 0.45); s.quadraticCurveTo(0.3, 0.1, 0, 0.12); s.quadraticCurveTo(-0.3, 0.1, -0.5, 0.45); return [shapeFrom(s, 0.05, 0.015)]; },
  moon: () => { const s = new THREE.Shape(); s.absarc(0, 0, 0.45, 0, Math.PI * 2, false); const h = new THREE.Path(); h.absarc(0.2, 0.12, 0.36, 0, Math.PI * 2, true); s.holes.push(h); return [shapeFrom(s, 0.05, 0.012)]; },
  flower: () => { const out = []; for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + Math.PI / 2; out.push(xf(shapeExtrude(circleShape(0.2, 14), 0.04, 0.012), Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0)); } out.push(xf(shapeExtrude(circleShape(0.15, 14), 0.06, 0.012), 0, 0, 0.01)); return out; },
  flake: () => { const out = []; for (let i = 0; i < 3; i++) { out.push(xf(shapeExtrude([[-0.06, -0.5], [0.06, -0.5], [0.06, 0.5], [-0.06, 0.5]], 0.05, 0.012), 0, 0, 0, 0, 0, i / 3 * Math.PI)); for (const sgn of [-1, 1]) { out.push(xf(shapeExtrude([[-0.04, 0], [0.04, 0], [0.04, 0.2], [-0.04, 0.2]], 0.05, 0.01), 0, sgn * 0.3, 0, 0, 0, i / 3 * Math.PI + (sgn > 0 ? 0 : Math.PI))); } } return out; },
  eye: () => { const s = new THREE.Shape(); s.moveTo(-0.55, 0); s.quadraticCurveTo(0, 0.42, 0.55, 0); s.quadraticCurveTo(0, -0.42, -0.55, 0); const h = new THREE.Path(); h.absarc(0, 0, 0.14, 0, Math.PI * 2, true); s.holes.push(h); return [shapeFrom(s, 0.05, 0.012)]; },
};
export function emblem(b, cell, name, x, y, z, rx, ry, rz, s, discCell = null, discR = 0.62) {
  const parts = EMB[name]();
  if (discCell != null) parts.push(Object.assign(xf(cyl(discR, discR, 0.03, 24), 0, 0, -0.03, Math.PI / 2, 0, 0), { _disc: true }));
  for (const g of parts) { const c = g._disc ? discCell : cell; xf(g, 0, 0, 0, 0, 0, 0, s, s, s); b.add(g, c, x, y, z, rx, ry, rz); }
}

// ---------------------------------------------------------------- piezas comunes
function seatAndColumn(b, C, o = {}) {
  const sz = o.seatZ ?? -0.32, sy = o.seatY ?? 0.36;
  b.add(rbox(0.5, 0.12, 0.42, 0.05), C.seat, 0, sy, sz + 0.05);
  b.add(rbox(0.52, 0.56, 0.12, 0.05), C.seat, 0, sy + 0.3, sz - 0.2, -0.22);
  b.add(rbox(0.36, 0.3, 0.05, 0.02), C.seatTrim, 0, sy + 0.36, sz - 0.135, -0.22);
  // columna de dirección
  const sp = o.steer ?? [0, 0.78, 0.3];
  b.add(tube([[0, 0.38, 0.62], [0, (0.38 + sp[1]) / 2, (0.62 + sp[2]) / 2 + 0.02], [0, sp[1] - 0.03, sp[2] + 0.05]], 0.022, 8, 8), C.chrome);
  // suelo y ejes
  b.add(rbox(0.92, 0.07, 1.5, 0.03), C.dark, 0, 0.17, -0.02);
}
function axles(b, C, W) {
  b.add(cyl(0.025, 0.025, W.fx * 2, 8), C.dark, 0, W.fr, W.fz, 0, 0, Math.PI / 2);
  b.add(cyl(0.03, 0.03, W.rx * 2, 8), C.dark, 0, W.rr, W.rz, 0, 0, Math.PI / 2);
}
// motor trasero: bloque + variante por estilo (cada kart se reconoce también por su motor desde atrás)
//   o.style: 'v8' (tapas de balancines de color + trompetas cromadas) | 'airbox' (carenado de fórmula) |
//            'cowl' (capó redondo con rejilla cromada) | 'blower' (compresor cromado con correa) |
//            'boxer' (cilindros aleteados a los lados + filtro cromado) | por defecto: bloque + filtro
function engine(b, C, z, y, o = {}) {
  const w = o.w ?? 0.46, st = o.style;
  b.add(rbox(w, 0.26, 0.3, 0.06), st === 'cowl' || st === 'airbox' ? C.dark : C.metal, 0, y, z);
  if (st === 'v8') {
    for (const s of [-1, 1]) {
      b.add(rbox(0.12, 0.07, 0.3, 0.03), C.accent, s * w * 0.27, y + 0.16, z, 0, 0, s * -0.45);
      for (let i = -1; i <= 1; i++) b.add(cyl(0.018, 0.018, 0.02, 8), C.chrome, s * w * 0.3, y + 0.2, z + i * 0.09, 0, 0, s * -0.45);
    }
    for (const dz of [-0.07, 0.07]) for (const s of [-1, 1]) { b.add(cyl(0.035, 0.028, 0.16, 14, false), C.chrome, s * 0.05, y + 0.25, z + dz); b.add(tor(0.035, 0.008, 6, 14), C.chrome, s * 0.05, y + 0.33, z + dz, Math.PI / 2, 0, 0); }
  } else if (st === 'airbox') {
    b.add(rbox(w * 0.7, 0.2, 0.34, 0.08), C.body, 0, y + 0.18, z + 0.02);
    b.add(rbox(w * 0.72, 0.03, 0.35, 0.012), C.accent, 0, y + 0.29, z + 0.02);
    for (let i = -2; i <= 2; i++) b.add(rbox(0.012, 0.11, 0.2, 0.004), C.black, i * 0.05, y + 0.17, z - 0.155);
    for (const s of [-1, 1]) b.add(cyl(0.022, 0.022, 0.28, 10), C.chrome, s * (w / 2 + 0.01), y - 0.02, z, Math.PI / 2, 0, 0);
  } else if (st === 'cowl') {
    b.add(ell(w * 0.62, 0.17, 0.2, 20, 12), C.accent2, 0, y + 0.1, z);
    for (let i = 0; i < 4; i++) b.add(rbox(w * 0.7 - i * 0.04, 0.016, 0.03, 0.006), C.chrome, 0, y + 0.02 + i * 0.045, z - 0.19);
    b.add(cyl(0.06, 0.06, 0.03, 16), C.chrome, 0, y + 0.27, z);
  } else if (st === 'blower') {
    b.add(rbox(w * 0.55, 0.16, 0.26, 0.04), C.chrome, 0, y + 0.22, z);
    b.add(rbox(w * 0.5, 0.11, 0.2, 0.04), C.black, 0, y + 0.35, z + 0.01);
    b.add(rbox(w * 0.52, 0.03, 0.03, 0.01), C.accent, 0, y + 0.41, z - 0.08);
    for (const s of [-1, 1]) b.add(tor(0.06, 0.018, 6, 16), C.accent, s * w * 0.3, y + 0.17, z - 0.1, 0, Math.PI / 2, 0);
    for (let i = 0; i < 5; i++) b.add(rbox(w * 0.56, 0.008, 0.012, 0.003), C.metal, 0, y + 0.16 + i * 0.026, z - 0.135);
  } else if (st === 'boxer') {
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.add(cyl(0.085, 0.085, 0.014, 16), C.chrome, s * (w / 2 + 0.03 + i * 0.022), y + 0.02, z, 0, 0, Math.PI / 2);
    b.add(ell(0.15, 0.08, 0.15, 16, 10), C.accent, 0, y + 0.19, z + 0.02);
    b.add(cyl(0.16, 0.16, 0.025, 20), C.chrome, 0, y + 0.15, z + 0.02);
  } else {
    b.add(rbox(w * 0.85, 0.08, 0.26, 0.03), C.chrome, 0, y + 0.15, z);
    if (o.filter !== false) b.add(cyl(0.12, 0.12, 0.08, 18), C.chrome, 0, y + 0.23, z + 0.02);
    if (o.filter !== false) b.add(cyl(0.13, 0.13, 0.03, 18), C.accent, 0, y + 0.27, z + 0.02);
  }
  if (st !== 'boxer' && st !== 'airbox') for (let i = -1; i <= 1; i += 2) b.add(rbox(0.1, 0.14, 0.28, 0.03), C.dark, i * (w / 2 + 0.03), y + 0.03, z, 0, 0, i * 0.4);
}
function exhaustPipe(b, C, pts, r = 0.045) {
  pipe(b, C.chrome, pts, r, 16);
  // boca: anillo oscuro
  const e = pts[pts.length - 1], p = pts[pts.length - 2];
  const d = new THREE.Vector3(e[0] - p[0], e[1] - p[1], e[2] - p[2]).normalize();
  const g = cyl(r * 1.25, r * 1.1, 0.06, 14, false); g.rotateX(Math.PI / 2);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d));
  b.add(g, C.chrome, e[0], e[1], e[2]);
  const h = cyl(r * 0.85, r * 0.85, 0.065, 12); h.rotateX(Math.PI / 2); h.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d));
  b.add(h, C.black, e[0] + d.x * 0.003, e[1] + d.y * 0.003, e[2] + d.z * 0.003);
  return { p: [e[0] + d.x * 0.03, e[1] + d.y * 0.03, e[2] + d.z * 0.03], d: [d.x, d.y, d.z], r };
}
function headlight(b, C, x, y, z, r = 0.07, ry = 0) {
  b.add(cyl(r * 1.25, r * 1.25, 0.05, 18), C.chrome, x, y, z, Math.PI / 2, ry, 0);
  b.add(ell(r, r, r * 0.45, 16, 10), C.light, x + Math.sin(ry) * 0.026, y, z + Math.cos(ry) * 0.026);
}

// ---------------------------------------------------------------- carrocerías
// Cada tipo recibe colores C y devuelve la spec del kart.
export const BODY_TYPES = {
  // Clásico redondeado (Lola): tina con morro bajo, pontones con llamas, alerón pato y escapes dobles.
  classic(b, C, o) {
    const W = { fz: 0.66, rz: -0.6, fx: 0.6, rx: 0.62, fr: 0.25, rr: 0.29, fw: 0.22, rw: 0.28, style: 'block', rimStyle: 'spoke' };
    const prof = [[-0.84, 0.16], [-0.86, 0.36], [-0.62, 0.44], [-0.2, 0.41], [0.18, 0.5], [0.52, 0.47], [0.86, 0.31], [0.93, 0.2], [0.78, 0.12], [-0.6, 0.12]];
    b.add(extrudeSide(prof, 0.84, 0.12, (z, y) => (z > 0.2 ? 1 - (z - 0.2) * 0.55 : 1) * (0.92 + y * 0.2)), C.body);
    // pontones laterales
    for (const s of [-1, 1]) {
      b.add(cap(0.13, 0.62, 14, 6), C.body, s * 0.5, 0.28, -0.08, Math.PI / 2, 0, 0, 1, 1.05, 1);
      b.add(cap(0.06, 0.6, 10, 4), C.accent, s * 0.62, 0.28, -0.08, Math.PI / 2, 0, 0);
      emblem(b, C.accent2, 'flame', s * 0.635, 0.3, 0.05, 0, s * Math.PI / 2, -Math.PI / 2 + 0.2 * s, 0.22);
    }
    // parachoques cromado
    b.add(tube([[-0.42, 0.2, 0.86], [-0.2, 0.2, 1.0], [0.2, 0.2, 1.0], [0.42, 0.2, 0.86]], 0.035, 20, 8), C.chrome);
    // morro: disco con emblema
    emblem(b, C.accent, o.emblem, 0, 0.44, 0.68, -1.15, 0, 0, 0.16, C.white, 0.6);
    headlight(b, C, -0.27, 0.33, 0.84, 0.055, 0.25); headlight(b, C, 0.27, 0.33, 0.84, 0.055, -0.25);
    seatAndColumn(b, C);
    engine(b, C, -0.72, 0.52, { style: 'v8' });
    // alerón pato
    b.add(rbox(0.96, 0.05, 0.22, 0.02), C.body, 0, 0.82, -0.9, 0.12);
    b.add(rbox(0.98, 0.02, 0.05, 0.01), C.accent, 0, 0.84, -0.995, 0.12);
    for (const s of [-1, 1]) b.add(rbox(0.04, 0.3, 0.12, 0.015), C.dark, s * 0.32, 0.66, -0.88, 0.2);
    for (const s of [-1, 1]) b.add(rbox(0.035, 0.18, 0.28, 0.015), C.body, s * 0.485, 0.82, -0.9, 0.12);
    const ex = [];
    for (const s of [-1, 1]) ex.push(exhaustPipe(b, C, [[s * 0.15, 0.5, -0.82], [s * 0.2, 0.52, -0.95], [s * 0.24, 0.6, -1.05]], 0.045));
    axles(b, C, W);
    return { wheels: W, exhausts: ex, steer: { p: [0, 0.8, 0.3], tilt: -0.95 } };
  },

  // Fórmula (Max / Iker): morro afilado, alerón delantero y gran alerón trasero, pontones con tomas.
  formula(b, C, o) {
    const W = { fz: 0.7, rz: -0.6, fx: 0.6, rx: 0.62, fr: 0.25, rr: 0.3, fw: 0.22, rw: 0.32, style: 'slick', rimStyle: o.ice ? 'star' : 'spoke' };
    // morro (lathe ovalado)
    const nose = lathe([[0.001, 1.0], [0.06, 0.96], [0.1, 0.84], [0.15, 0.6], [0.2, 0.35], [0.24, 0.1], [0.25, -0.2], [0.001, -0.22]], 22);
    nose.rotateX(Math.PI / 2); b.add(nose, C.body, 0, 0.32, 0.02, 0, 0, 0, 1.35, 0.85, 1);
    // tina/cockpit
    b.add(extrudeSide([[-0.82, 0.16], [-0.84, 0.4], [-0.55, 0.47], [-0.15, 0.4], [0.3, 0.42], [0.35, 0.16]], 0.7, 0.12), C.body);
    // pontones
    for (const s of [-1, 1]) {
      b.add(extrudeSide([[-0.55, 0.12], [-0.6, 0.32], [-0.3, 0.38], [0.15, 0.36], [0.25, 0.2], [0.2, 0.12]], 0.28, 0.08), C.body, s * 0.42, 0, -0.1);
      b.add(rbox(0.2, 0.14, 0.04, 0.03), C.black, s * 0.42, 0.27, 0.13);
      b.add(rbox(0.04, 0.08, 0.6, 0.02), C.accent, s * 0.565, 0.25, -0.25);
      emblem(b, C.accent, o.emblem, s * 0.57, 0.23, -0.2, 0, s * Math.PI / 2, 0, 0.17, C.white, 0.6);
    }
    // alerón delantero
    b.add(rbox(1.2, 0.035, 0.22, 0.015), C.accent, 0, 0.13, 0.96, -0.08);
    b.add(rbox(1.14, 0.03, 0.12, 0.012), C.body, 0, 0.19, 0.93, -0.2);
    for (const s of [-1, 1]) b.add(rbox(0.035, 0.16, 0.3, 0.015), C.body, s * 0.6, 0.18, 0.95);
    // franja del morro
    b.add(rbox(0.06, 0.02, 0.7, 0.01), C.accent, 0, 0.45, 0.5, 0.25);
    if (o.ice) { // aletas de cristal de hielo
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.add(cone(0.05, 0.22 - i * 0.04, 4), C.ice, s * (0.5 - i * 0.04), 0.42 + i * 0.02, -0.15 - i * 0.14, -0.6, 0, -s * 0.5);
    }
    seatAndColumn(b, C, { seatZ: -0.34 });
    engine(b, C, -0.72, 0.5, { style: 'airbox' });
    // toma de aire sobre la cabeza
    b.add(rbox(0.22, 0.26, 0.4, 0.08), C.body, 0, 0.62, -0.64, -0.2);
    b.add(rbox(0.16, 0.14, 0.03, 0.04), C.black, 0, 0.7, -0.44, -0.2);
    // alerón trasero grande
    b.add(rbox(1.16, 0.04, 0.3, 0.015), C.body, 0, 1.0, -0.96, 0.18);
    b.add(rbox(1.12, 0.03, 0.14, 0.012), C.accent, 0, 1.06, -1.06, 0.4);
    for (const s of [-1, 1]) b.add(rbox(0.035, 0.36, 0.42, 0.02), C.accent2, s * 0.58, 0.96, -0.98);
    b.add(rbox(0.05, 0.42, 0.1, 0.02), C.dark, 0, 0.76, -0.92, 0.15);
    const ex = [exhaustPipe(b, C, [[0, 0.44, -0.84], [0, 0.46, -0.98], [0, 0.52, -1.08]], 0.06)];
    axles(b, C, W);
    return { wheels: W, exhausts: ex, steer: { p: [0, 0.76, 0.3], tilt: -1.05 } };
  },

  // Burbuja (Pipa): cuerpo de huevo, guardabarros redondos, faros-ojo, colita y antena con banderín.
  bubble(b, C, o) {
    const W = { fz: 0.6, rz: -0.56, fx: 0.56, rx: 0.58, fr: 0.24, rr: 0.26, fw: 0.2, rw: 0.24, style: 'block', rimStyle: 'dish' };
    b.add(ell(0.55, 0.3, 0.92, 26, 16), C.body, 0, 0.34, 0.0);
    b.add(tor(0.56, 0.035, 8, 40), C.white, 0, 0.36, 0, Math.PI / 2, 0, 0, 1, 1.62, 1);
    // hueco del cockpit (asiento oscuro dentro)
    b.add(ell(0.36, 0.1, 0.42, 20, 10), C.dark, 0, 0.55, -0.2);
    b.add(tor(0.36, 0.04, 8, 30), C.accent, 0, 0.56, -0.2, Math.PI / 2, 0, 0, 1, 1.16, 1);
    // guardabarros
    for (const s of [-1, 1]) for (const [z, r] of [[W.fz, W.fr], [W.rz, W.rr]]) {
      b.add(tor(r + 0.05, 0.065, 8, 20, Math.PI * 1.05), C.body, s * (z > 0 ? W.fx : W.rx), r, z, 0, Math.PI / 2, -0.03, 1, 1, 1.4);
    }
    // faros-ojo y "mofletes"
    headlight(b, C, -0.22, 0.45, 0.8, 0.08, 0.3); headlight(b, C, 0.22, 0.45, 0.8, 0.08, -0.3);
    for (const s of [-1, 1]) b.add(ell(0.07, 0.04, 0.02, 12, 8), C.accent2, s * 0.36, 0.32, 0.78, 0, s * -0.55, 0);
    b.add(tube([[-0.36, 0.2, 0.78], [0, 0.18, 0.94], [0.36, 0.2, 0.78]], 0.03, 16, 8), C.chrome);
    emblem(b, C.accent2, 'heart', 0, 0.6, 0.55, -1.1, 0, 0, 0.17, C.white, 0.62);
    for (const s of [-1, 1]) emblem(b, C.accent2, 'heart', s * 0.56, 0.36, 0.05, 0, s * Math.PI / 2, 0, 0.16);
    seatAndColumn(b, C, { seatZ: -0.3, seatY: 0.4 });
    engine(b, C, -0.74, 0.52, { w: 0.36, style: 'cowl' });
    // antena con banderín
    b.add(cyl(0.012, 0.012, 0.75, 6), C.chrome, 0.32, 0.9, -0.82, -0.15, 0, 0);
    b.add(shapeExtrude([[0, 0], [0.22, -0.06], [0, -0.14]], 0.01, 0.003), C.accent2, 0.32, 1.25, -0.88, 0, Math.PI / 2, 0);
    b.add(sph(0.03, 10, 8), C.accent2, 0.32, 1.28, -0.87);
    const ex = [];
    for (const s of [-1, 1]) ex.push(exhaustPipe(b, C, [[s * 0.12, 0.42, -0.8], [s * 0.14, 0.4, -0.95]], 0.04));
    axles(b, C, W);
    return { wheels: W, exhausts: ex, steer: { p: [0, 0.82, 0.28], tilt: -0.9 }, mudguards: true };
  },

  // Musculoso (Bruno): carrocería ancha, parrilla cromada, cuernos, V8 al aire con 6 chimeneas, ruedas traseras enormes.
  muscle(b, C, o) {
    const W = { fz: 0.68, rz: -0.6, fx: 0.6, rx: 0.66, fr: 0.25, rr: 0.36, fw: 0.24, rw: 0.38, style: 'knobby', rimStyle: 'dish' };
    b.add(extrudeSide([[-0.86, 0.18], [-0.9, 0.46], [-0.6, 0.5], [-0.15, 0.46], [0.3, 0.6], [0.8, 0.56], [0.98, 0.42], [0.98, 0.2], [0.8, 0.12], [-0.6, 0.12]], 1.04, 0.14, (z, y) => (z > 0.6 ? 1 - (z - 0.6) * 0.3 : 1)), C.body);
    // capó con franjas de carreras
    for (const s of [-1, 1]) b.add(rbox(0.1, 0.02, 0.62, 0.01), C.accent, s * 0.1, 0.6, 0.62, -0.1);
    // parrilla
    b.add(rbox(0.7, 0.2, 0.06, 0.04), C.chrome, 0, 0.3, 1.04);
    for (let i = -3; i <= 3; i++) b.add(box(0.03, 0.16, 0.03), C.black, i * 0.085, 0.3, 1.075);
    b.add(rbox(1.0, 0.1, 0.12, 0.05), C.chrome, 0, 0.16, 1.02);
    headlight(b, C, -0.44, 0.38, 0.98, 0.07); headlight(b, C, 0.44, 0.38, 0.98, 0.07);
    // cuernos
    for (const s of [-1, 1]) b.add(tube([[s * 0.3, 0.6, 0.88], [s * 0.48, 0.7, 0.98], [s * 0.6, 0.86, 0.92]], 0.04, 12, 8), C.ivory), b.add(cone(0.04, 0.12, 8), C.ivory, s * 0.62, 0.92, 0.9, 0, 0, -s * 0.35);
    // compresor que sale del capó
    b.add(rbox(0.36, 0.14, 0.3, 0.05), C.chrome, 0, 0.68, 0.48);
    b.add(rbox(0.3, 0.1, 0.22, 0.04), C.dark, 0, 0.78, 0.48);
    // guardabarros traseros
    for (const s of [-1, 1]) b.add(tor(W.rr + 0.06, 0.08, 8, 20, Math.PI), C.body, s * W.rx, W.rr, W.rz, 0, Math.PI / 2, 0, 1, 1, 1.6);
    for (const s of [-1, 1]) emblem(b, C.accent, o.emblem, s * 0.53, 0.33, 0.3, 0, s * Math.PI / 2, 0, 0.17, C.white, 0.62);
    emblem(b, C.accent, o.emblem, 0, 0.6, 0.88, -1.0, 0, 0, 0.0001);
    seatAndColumn(b, C, { seatZ: -0.36, steer: [0, 0.84, 0.28] });
    engine(b, C, -0.74, 0.62, { w: 0.56, style: 'blower' });
    const ex = [];
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const z = -0.62 - i * 0.12;
      ex.push(exhaustPipe(b, C, [[s * 0.27, 0.62, z], [s * 0.36, 0.7, z], [s * 0.38, 0.95 - i * 0.03, z - 0.02]], 0.035));
    }
    axles(b, C, W);
    return { wheels: W, exhausts: ex, steer: { p: [0, 0.84, 0.28], tilt: -0.85 } };
  },

  // Futurista (Nina / Sombra): cuerpo en cuña afilada, franjas luminosas, ruedas carenadas y alerón-anillo o aletas.
  future(b, C, o) {
    const W = { fz: 0.68, rz: -0.6, fx: 0.6, rx: 0.62, fr: 0.24, rr: 0.28, fw: 0.2, rw: 0.26, style: 'slick', rimStyle: o.dark ? 'star' : 'dish', accent: C.glow };
    const sharp = !!o.dark;
    b.add(extrudeSide(sharp ? [[-0.84, 0.16], [-0.9, 0.4], [-0.5, 0.44], [0.2, 0.44], [1.0, 0.24], [1.02, 0.18], [0.8, 0.12], [-0.6, 0.12]] : [[-0.84, 0.16], [-0.88, 0.4], [-0.5, 0.46], [0.1, 0.44], [0.6, 0.38], [0.98, 0.24], [0.96, 0.15], [0.7, 0.11], [-0.6, 0.12]],
      0.86, 0.12, (z, y) => (z > 0.1 ? 1 - (z - 0.1) * (sharp ? 0.62 : 0.45) : 1)), C.body);
    // franjas luminosas laterales y frontales
    for (const s of [-1, 1]) {
      b.add(rbox(0.03, 0.03, 1.2, 0.012), C.glow, s * 0.44, 0.3, 0.05, 0, s * 0.07, 0);
      b.add(rbox(0.12, 0.08, 0.9, 0.04), C.body2, s * 0.53, 0.24, -0.1);
      // carenado de ruedas
      b.add(tor(W.fr + 0.05, 0.05, 6, 20, Math.PI * 0.9), C.body2, s * W.fx, W.fr, W.fz, 0, Math.PI / 2, 0.15, 1, 1, 1.5);
      b.add(tor(W.rr + 0.05, 0.05, 6, 20, Math.PI * 0.9), C.body2, s * W.rx, W.rr, W.rz, 0, Math.PI / 2, 0.15, 1, 1, 1.5);
      emblem(b, C.glow, o.emblem, s * 0.595, 0.24, -0.2, 0, s * Math.PI / 2, 0, 0.15);
    }
    b.add(rbox(0.5, 0.025, 0.03, 0.01), C.glow, 0, 0.2, 0.98);
    emblem(b, C.glow, o.emblem, 0, 0.4, 0.62, sharp ? -1.3 : -1.2, 0, 0, 0.14, C.body2, 0.62);
    seatAndColumn(b, C, { seatZ: -0.34 });
    // motor: turbina
    b.add(cyl(0.2, 0.17, 0.42, 20), C.body2, 0, 0.52, -0.74, Math.PI / 2, 0, 0);
    b.add(cyl(0.15, 0.15, 0.02, 20), C.glow, 0, 0.52, -0.96, Math.PI / 2, 0, 0);
    b.add(tor(0.18, 0.025, 8, 24), C.chrome, 0, 0.52, -0.95);
    const ex = [];
    if (sharp) {
      // aletas de murciélago
      for (const s of [-1, 1]) {
        b.add(shapeExtrude([[0, 0], [0.5, 0.42], [0.42, 0.18], [0.6, 0.2], [0.35, 0]], 0.03, 0.01), C.body2, s * 0.25, 0.55, -0.85, 0, s > 0 ? -Math.PI / 2 : -Math.PI / 2, 0, 1, 1, 1);
        b.add(rbox(0.02, 0.02, 0.4, 0.008), C.glow, s * 0.25, 0.75, -0.95, 0.9, 0, 0);
      }
      for (const s of [-1, 1]) ex.push(exhaustPipe(b, C, [[s * 0.2, 0.42, -0.84], [s * 0.24, 0.42, -1.0]], 0.045));
    } else {
      // alerón-anillo (anillo planetario)
      b.add(tor(0.34, 0.035, 10, 40), C.accent, 0, 0.92, -0.86, Math.PI / 2 - 0.25, 0, 0, 1.5, 1, 1);
      b.add(sph(0.12, 18, 12), C.body2, 0, 0.92, -0.86);
      b.add(tor(0.125, 0.012, 6, 24), C.glow, 0, 0.92, -0.86, Math.PI / 2 - 0.25, 0, 0);
      for (const s of [-1, 1]) b.add(rbox(0.03, 0.3, 0.06, 0.01), C.dark, s * 0.1, 0.75, -0.84, 0.1, 0, -s * 0.3);
      ex.push(exhaustPipe(b, C, [[0, 0.52, -0.92], [0, 0.52, -1.0]], 0.1));
    }
    axles(b, C, W);
    return { wheels: W, exhausts: ex, steer: { p: [0, 0.78, 0.3], tilt: -1.0 } };
  },

  // Buggy (Coco): tina pequeña, jaula antivuelco tubular, barra de luces, ruedas de tacos altas.
  buggy(b, C, o) {
    const W = { fz: 0.66, rz: -0.6, fx: 0.62, rx: 0.64, fr: 0.28, rr: 0.32, fw: 0.24, rw: 0.3, style: 'knobby', rimStyle: 'spoke' };
    b.add(extrudeSide([[-0.8, 0.2], [-0.82, 0.44], [-0.4, 0.46], [0.2, 0.44], [0.7, 0.42], [0.9, 0.3], [0.85, 0.2], [-0.5, 0.16]], 0.78, 0.1, (z, y) => z > 0.4 ? 1 - (z - 0.4) * 0.4 : 1), C.body);
    // placa protectora frontal
    b.add(rbox(0.6, 0.2, 0.06, 0.02), C.metal, 0, 0.24, 0.9, 0.5);
    // jaula antivuelco
    const cg = C.cage;
    for (const s of [-1, 1]) {
      pipe(b, cg, [[s * 0.36, 0.44, -0.6], [s * 0.34, 1.0, -0.58], [s * 0.3, 1.38, -0.46], [s * 0.26, 1.42, -0.2]], 0.032);
      pipe(b, cg, [[s * 0.26, 1.42, -0.2], [s * 0.32, 1.1, 0.22], [s * 0.38, 0.5, 0.5]], 0.032);
      pipe(b, cg, [[s * 0.36, 0.44, -0.6], [s * 0.6, 0.3, -0.62]], 0.025);
      pipe(b, cg, [[s * 0.38, 0.45, 0.5], [s * 0.6, 0.27, 0.64]], 0.025);
    }
    pipe(b, cg, [[-0.3, 1.38, -0.46], [0.3, 1.38, -0.46]], 0.03);
    pipe(b, cg, [[-0.26, 1.42, -0.2], [0.26, 1.42, -0.2]], 0.03);
    // barra de luces
    b.add(rbox(0.52, 0.07, 0.07, 0.02), C.dark, 0, 1.46, -0.2);
    for (let i = -1.5; i <= 1.5; i++) b.add(cyl(0.028, 0.028, 0.02, 12), C.light, i * 0.12, 1.46, -0.16, Math.PI / 2, 0, 0);
    for (const s of [-1, 1]) emblem(b, C.accent, o.emblem, s * 0.39, 0.32, 0.1, 0, s * Math.PI / 2, 0, 0.18, C.white, 0.62);
    emblem(b, C.accent, o.emblem, 0, 0.47, 0.62, -1.2, 0, 0, 0.13, C.white, 0.6);
    headlight(b, C, -0.24, 0.36, 0.86, 0.06, 0.2); headlight(b, C, 0.24, 0.36, 0.86, 0.06, -0.2);
    // amortiguadores visibles
    for (const s of [-1, 1]) { b.add(cyl(0.03, 0.03, 0.34, 8), C.accent, s * 0.45, 0.38, 0.6, 0, 0, s * 0.9); b.add(cyl(0.03, 0.03, 0.34, 8), C.accent, s * 0.47, 0.42, -0.55, 0, 0, s * 0.9); }
    seatAndColumn(b, C, { seatZ: -0.32, seatY: 0.42, steer: [0, 0.84, 0.3] });
    engine(b, C, -0.72, 0.56, { w: 0.42, style: 'boxer' });
    // bidón de repuesto
    b.add(rbox(0.16, 0.26, 0.1, 0.03), C.accent, 0.3, 0.72, -0.86);
    const ex = [];
    for (const s of [-1, 1]) ex.push(exhaustPipe(b, C, [[s * 0.14, 0.52, -0.84], [s * 0.16, 0.6, -0.96], [s * 0.18, 0.82, -1.0]], 0.04));
    axles(b, C, W);
    return { wheels: W, exhausts: ex, steer: { p: [0, 0.84, 0.3], tilt: -0.9 } };
  },
};
