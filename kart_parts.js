// =====================================================================
// kart_parts.js — utilidades de modelado para kart.js (propiedad: especialista de personajes)
// API interna (solo la usan kart*.js):
//   new Palette()            — atlas de "materiales" en una textura: cada celda = color + rugosidad +
//                              metal + clearcoat + emisivo. Un único MeshPhysicalMaterial por kart pinta
//                              carrocería brillante, cromo, goma, piel, ojos… ⇒ muy pocos draw calls.
//     pal.c(color, kind|opts) → id de celda;  pal.material() → MeshPhysicalMaterial (tras definir celdas)
//   Builder: b.add(geo, cell, x,y,z, rx,ry,rz, sx,sy,sz) acumula geometría; b.build() → BufferGeometry fusionada.
//   Formas: sph, ell, cap, cyl, rbox, tor, tube, lathe, extrudeSide, shapeExtrude, cone, box
// =====================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const CELLS = 16, CPX = 4, TEX = CELLS * CPX;
// tipos de material predefinidos: [rugosidad, metal, clearcoat, emisivo]
export const KIND = {
  paint: [0.32, 0.25, 1, 0], candy: [0.2, 0.3, 1, 0], gloss: [0.3, 0, 0.8, 0], plastic: [0.55, 0, 0.2, 0],
  matte: [0.75, 0, 0, 0], rubber: [0.85, 0, 0, 0], chrome: [0.12, 1, 0.6, 0], metal: [0.35, 0.9, 0, 0],
  skin: [0.5, 0, 0.15, 0.07], hair: [0.5, 0, 0.35, 0], cloth: [0.8, 0, 0, 0], eye: [0.1, 0, 1, 0.12],
  glow: [0.4, 0, 0, 1], glass: [0.05, 0.3, 1, 0], leather: [0.6, 0, 0.3, 0],
};

export class Palette {
  constructor() { this.cells = []; this.map = new Map(); }
  c(color, kind = 'paint') {
    const k = typeof kind === 'string' ? KIND[kind] : kind;
    const col = new THREE.Color(color);
    const key = col.getHexString() + k.join(',');
    if (this.map.has(key)) return this.map.get(key);
    const id = this.cells.length; if (id >= CELLS * CELLS) throw new Error('palette full');
    this.cells.push({ col, k }); this.map.set(key, id); return id;
  }
  uv(id) { const cx = id % CELLS, cy = Math.floor(id / CELLS); return [(cx + 0.5) / CELLS, 1 - (cy + 0.5) / CELLS]; }
  material() {
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = TEX; return c; };
    const cm = mk(), cr = mk(), ce = mk();
    const gm = cm.getContext('2d'), gr = cr.getContext('2d'), ge = ce.getContext('2d');
    ge.fillStyle = '#000'; ge.fillRect(0, 0, TEX, TEX);
    this.cells.forEach((cell, id) => {
      const x = (id % CELLS) * CPX, y = Math.floor(id / CELLS) * CPX;
      const [ro, me, cc, em] = cell.k;
      gm.fillStyle = '#' + cell.col.getHexString(); gm.fillRect(x, y, CPX, CPX);
      gr.fillStyle = `rgb(${Math.round(cc * 255)},${Math.round(ro * 255)},${Math.round(me * 255)})`; gr.fillRect(x, y, CPX, CPX);
      if (em) { ge.fillStyle = '#' + cell.col.clone().multiplyScalar(Math.min(1, em)).getHexString(); ge.fillRect(x, y, CPX, CPX); } // em fraccional = calidez tipo subsurface
    });
    const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const rm = tex(cr, false);
    this.mat = new THREE.MeshPhysicalMaterial({
      map: tex(cm, true), roughnessMap: rm, metalnessMap: rm, clearcoatMap: rm, roughness: 1, metalness: 1,
      clearcoat: 1, clearcoatRoughness: 0.08, emissiveMap: tex(ce, true), emissive: 0xffffff, emissiveIntensity: 1.6,
      envMapIntensity: 1.0,
    });
    return this.mat;
  }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export function xf(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _q.setFromEuler(_e.set(rx, ry, rz)); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); geo.applyMatrix4(_m); return geo;
}
function clean(geo) {
  for (const n of Object.keys(geo.attributes)) if (n !== 'position' && n !== 'normal') geo.deleteAttribute(n);
  if (!geo.index) { const n = geo.attributes.position.count, idx = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) idx[i] = i; geo.setIndex(new THREE.BufferAttribute(idx, 1)); }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return geo;
}
export class Builder {
  constructor(pal) { this.pal = pal; this.list = []; }
  // añade una geometría con la celda de paleta indicada y transformación
  add(geo, cell, x, y, z, rx, ry, rz, sx, sy, sz) {
    xf(geo, x, y, z, rx, ry, rz, sx, sy, sz); clean(geo);
    const n = geo.attributes.position.count, uv = new Float32Array(n * 2), [u, v] = this.pal.uv(cell);
    for (let i = 0; i < n; i++) { uv[i * 2] = u; uv[i * 2 + 1] = v; }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); this.list.push(geo); return geo;
  }
  // añade simétrico en X (x y -x); rz/ry se invierten
  addMirror(mk, cell, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    this.add(mk(), cell, x, y, z, rx, ry, rz, sx, sy, sz);
    const g = mk(); xf(g, 0, 0, 0, rx, ry, rz, sx, sy, sz); mirrorX(g); xf(g, -x, y, z); return this.add(g, cell);
  }
  build() {
    // mezclar índices 16/32 bits: forzar todos a 32 si hace falta
    const tot = this.list.reduce((a, g) => a + g.attributes.position.count, 0);
    if (tot > 65535) for (const g of this.list) if (!(g.index.array instanceof Uint32Array)) g.setIndex(new THREE.BufferAttribute(new Uint32Array(g.index.array), 1));
    const out = mergeGeometries(this.list, false); for (const g of this.list) g.dispose(); this.list = [];
    out.computeBoundingSphere(); return out;
  }
}
export function mirrorX(g) {
  const p = g.attributes.position, nn = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); if (nn) nn.setX(i, -nn.getX(i)); }
  const idx = g.index; if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); } }
  else { // invertir triángulos
    const arr = p.array, nar = nn ? nn.array : null;
    for (let i = 0; i < p.count; i += 3) for (let c = 0; c < 3; c++) {
      const t = arr[(i + 1) * 3 + c]; arr[(i + 1) * 3 + c] = arr[(i + 2) * 3 + c]; arr[(i + 2) * 3 + c] = t;
      if (nar) { const t2 = nar[(i + 1) * 3 + c]; nar[(i + 1) * 3 + c] = nar[(i + 2) * 3 + c]; nar[(i + 2) * 3 + c] = t2; }
    }
  }
  return g;
}

// ---------- formas ----------
// Detalle global (rendimiento en GPU integrada): escala los segmentos de todas las primitivas.
export const DETAIL = 0.62;
const sg = (n, min = 3) => Math.max(min, Math.round(n * DETAIL));
export const sph = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, sg(w, 6), sg(h, 4));
export const ell = (rx, ry, rz, w = 18, h = 12) => xf(new THREE.SphereGeometry(1, sg(w, 6), sg(h, 4)), 0, 0, 0, 0, 0, 0, rx, ry, rz);
export const cap = (r, len, rs = 12, cs = 4) => new THREE.CapsuleGeometry(r, len, sg(cs, 2), sg(rs, 6));
export const cyl = (rt, rb, h, s = 16, open = false) => new THREE.CylinderGeometry(rt, rb, h, sg(s, 5), 1, open);
export const cone = (r, h, s = 8) => new THREE.ConeGeometry(r, h, sg(s, 4));
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const rbox = (w, h, d, r, seg = 2) => new RoundedBoxGeometry(w, h, d, Math.max(1, Math.round(seg * DETAIL)), Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
export const tor = (R, r, rs = 8, ts = 24, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, sg(rs, 4), sg(ts, 6), arc);
export function tube(pts, r, seg = 24, rs = 8, closed = false) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed, 'centripetal');
  return new THREE.TubeGeometry(c, sg(seg, 4), r, sg(rs, 4), closed);
}
// tubo con extremos tapados (esferas)
export function pipe(b, cell, pts, r, seg = 20) {
  b.add(tube(pts, r, seg, 10), cell);
  b.add(sph(r, 10, 8), cell, ...pts[0]); b.add(sph(r, 10, 8), cell, ...pts[pts.length - 1]);
}
export const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), sg(seg, 6));
// Perfil lateral (z,y) extruido a lo ancho (X) con bisel redondeado. taper(z,y)→ factor de anchura.
export function extrudeSide(prof, width, bevel = 0.08, taper = null, curveSeg = 10) {
  const sh = new THREE.Shape(); sh.moveTo(prof[0][0], prof[0][1]);
  if (prof.length > 3) sh.splineThru(prof.slice(1).map(p => new THREE.Vector2(p[0], p[1])));
  else for (let i = 1; i < prof.length; i++) sh.lineTo(prof[i][0], prof[i][1]);
  sh.closePath();
  const depth = Math.max(0.01, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 3, curveSegments: sg(curveSeg, 4), steps: 1 });
  g.translate(0, 0, -depth / 2); g.rotateY(-Math.PI / 2);
  if (taper) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * taper(p.getZ(i), p.getY(i))); }
  return smoothGeo(g);
}
// ExtrudeGeometry no está indexada ⇒ normales planas (facetas visibles en la pintura). Soldamos vértices
// y recalculamos normales suaves: carrocería "de plástico inyectado" sin bandas.
export function smoothGeo(g) {
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); g.dispose(); return m;
}
// Forma 2D (lista de [x,y]) extruida en Z (grosor d) con pequeño bisel; centrada en z.
export function shapeExtrude(pts, d = 0.02, bevel = 0.006, smooth = false) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  if (smooth) sh.splineThru(pts.slice(1).map(p => new THREE.Vector2(p[0], p[1]))); else for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -d / 2); return g;
}
export function shapeFrom(sh, d = 0.02, bevel = 0.006) {
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -d / 2); return g;
}
// curva la geometría alrededor del eje Y (para pegarla a una esfera/cilindro de radio R): z -= x²/(2R)
export function bendY(g, R) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, p.getZ(i) - x * x / (2 * R)); } g.computeVertexNormals(); return g; }
export function bendXY(g, R) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) - (x * x + y * y) / (2 * R)); } g.computeVertexNormals(); return g; }

// orienta +Z de una geometría hacia dir (vector normalizado)
const _z = new THREE.Vector3(0, 0, 1);
export function faceDir(g, dir) { _q.setFromUnitVectors(_z, dir); g.applyQuaternion(_q); return g; }
export function sphDir(yaw, pitch) { return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); }
