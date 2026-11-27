// =====================================================================
// trackart_tex.js — TEXTURAS PROCEDURALES DE PISTA (propiedad: especialista de pista)
// Uso interno de trackArt.js. Todo se genera en canvas (sin red), tileable, con mipmaps.
//   texSet(theme, renderer) → { asphalt:{map,normal,rough}, ground:{map,normal,rough,emis?},
//        noise, skid, curb, ads, rock, decals, env }   (cacheado por tema)
// =====================================================================
import * as THREE from 'three';
import { rng } from './config.js';

const cache = {};
let shared = null;

// ---------- ruido tileable ----------
function valueNoise(size, period, seed) {
  const r = rng(seed), lat = new Float32Array(period * period);
  for (let i = 0; i < lat.length; i++) lat[i] = r();
  const out = new Float32Array(size * size), k = period / size;
  const fx = new Float32Array(size), ix = new Int32Array(size);
  for (let x = 0; x < size; x++) { const f = x * k; ix[x] = Math.floor(f); const t = f - ix[x]; fx[x] = t * t * (3 - 2 * t); }
  for (let y = 0; y < size; y++) {
    const y0 = ix[y], y1 = (y0 + 1) % period, ty = fx[y], r0 = y0 * period, r1 = y1 * period;
    for (let x = 0; x < size; x++) {
      const x0 = ix[x], x1 = (x0 + 1) % period, tx = fx[x];
      const a = lat[r0 + x0], b = lat[r0 + x1], c = lat[r1 + x0], d = lat[r1 + x1];
      out[y * size + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}
function fbm(size, p0, oct, seed, gain = 0.5) {
  const out = new Float32Array(size * size); let amp = 1, tot = 0, p = p0;
  for (let o = 0; o < oct && p <= size; o++) {
    const n = valueNoise(size, p, seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    tot += amp; amp *= gain; p *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function stretch(a) { // normaliza a 0..1
  let lo = Infinity, hi = -Infinity; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const s = 1 / (hi - lo || 1); for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) * s; return a;
}
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function canvasOf(size, h = size) { const c = document.createElement('canvas'); c.width = size; c.height = h; return c; }
function toTex(canvas, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true; return t;
}
function writeRGB(size, fn, srgb = true) { // fn(i, x, y) → [r,g,b] 0..1
  const c = canvasOf(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const v = fn(i, x, y); d[i * 4] = v[0] * 255; d[i * 4 + 1] = v[1] * 255; d[i * 4 + 2] = v[2] * 255; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); return toTex(c, srgb);
}
function normalFrom(h, size, strength) {
  const c = canvasOf(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data, m = size - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = h[y * size + ((x - 1) & m)], r = h[y * size + ((x + 1) & m)], u = h[((y - 1) & m) * size + x], b = h[((y + 1) & m) * size + x];
    let nx = (l - r) * strength, ny = (b - u) * strength, nz = 1; const il = 1 / Math.hypot(nx, ny, nz);
    const i = (y * size + x) * 4; d[i] = (nx * il * 0.5 + 0.5) * 255; d[i + 1] = (ny * il * 0.5 + 0.5) * 255; d[i + 2] = (nz * il * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); return toTex(c, false);
}
function stamp(h, size, cx, cy, rad, val, mode = 0) { // piedras / gotas en un heightfield tileable
  const r2 = rad * rad, R = Math.ceil(rad), m = size - 1;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const q = (dx * dx + dy * dy) / r2; if (q > 1) continue;
    const i = ((cy + dy) & m) * size + ((cx + dx) & m); const f = mode ? (1 - q) : Math.sqrt(1 - q);
    h[i] = Math.max(h[i], val * f);
  }
}
const hex = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- compartidas (todas las pistas) ----------
function makeShared() {
  // ruido macro tileable: R = fbm grande, G = fbm medio, B = celdas/manchas
  const S = 512, a = stretch(fbm(S, 4, 6, 7, 0.55)), b = stretch(fbm(S, 16, 5, 19, 0.5)), c = stretch(fbm(S, 8, 4, 31, 0.6));
  const noise = writeRGB(S, (i) => [a[i], b[i], c[i]], false);
  // marcas de derrape: pares de rodadas curvas, acumuladas
  const W = 256, H = 1024, cv = canvasOf(W, H), x = cv.getContext('2d'); const r = rng(5);
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.lineCap = 'round';
  for (let n = 0; n < 26; n++) {
    const x0 = 30 + r() * (W - 60), sw = (r() - 0.5) * 120, y0 = r() * H, L = 120 + r() * 380, gap = 9 + r() * 3, a = 0.18 + r() * 0.35;
    for (const off of [-gap, gap]) for (const dy of [0, H, -H]) {
      x.strokeStyle = `rgba(255,255,255,${a})`; x.lineWidth = 3.5 + r() * 2; x.beginPath();
      for (let k = 0; k <= 24; k++) { const t = k / 24, yy = y0 + dy + t * L, xx = x0 + off + Math.sin(t * Math.PI) * sw * (0.6 + 0.4 * t); k ? x.lineTo(xx, yy) : x.moveTo(xx, yy); }
      x.stroke();
    }
  }
  const skid = toTex(cv, false);
  return { noise, skid };
}

// ---------- asfalto ----------
function makeAsphalt(theme, key) {
  const S = 1024, r = rng(key.length * 77 + 3);
  const h = fbm(S, 64, 4, 11, 0.55); stretch(h); for (let i = 0; i < h.length; i++) h[i] *= 0.35;
  const stone = new Float32Array(S * S), tint = new Float32Array(S * S);
  for (let n = 0; n < 9000; n++) {
    const cx = (r() * S) | 0, cy = (r() * S) | 0, rad = 1.2 + r() * r() * 4.5, v = 0.5 + r() * 0.5;
    stamp(stone, S, cx, cy, rad, v);
    const t = r(); stamp(tint, S, cx, cy, rad, t < 0.5 ? 0.25 + t : 0.75 + t * 0.5, 1);
  }
  const macro = stretch(fbm(S, 4, 4, 23, 0.6));
  const base = {
    valle: [hex('#7e7b78'), hex('#a09d98')], dunas: [hex('#b2a18e'), hex('#cbbaa3')],
    pico: [hex('#6a7891'), hex('#8e9db8')], neon: [hex('#1a1a24'), hex('#30303e')],
  }[key];
  const hh = new Float32Array(S * S);
  for (let i = 0; i < hh.length; i++) hh[i] = h[i] + stone[i] * 0.6;
  const map = writeRGB(S, (i) => {
    let c = mixc(base[0], base[1], macro[i] * 0.6 + h[i] * 0.9);
    if (stone[i] > 0) { const t = tint[i]; const sc = t > 0.75 ? 1.28 : t > 0.5 ? 0.78 : 1.12; c = mixc(c, [c[0] * sc, c[1] * sc * (key === 'dunas' ? 0.98 : 1), c[2] * sc * (key === 'dunas' ? 0.92 : 1)], Math.min(1, stone[i] * 1.6)); }
    return c;
  });
  const rough = writeRGB(S, (i) => { const g = (key === 'neon' ? 0.55 : key === 'pico' ? 0.5 : 0.92) - stone[i] * 0.25 + (macro[i] - 0.5) * 0.15; return [1, Math.max(0.05, Math.min(1, g)), 0]; }, false);
  const normal = normalFrom(hh, S, 2.2);
  return { map, normal, rough };
}

// ---------- suelo exterior (hierba / arena / nieve / pavimento neón) ----------
function makeGround(theme, key) {
  const S = 1024, r = rng(key.length * 31 + 9);
  if (key === 'valle') {
    const n1 = stretch(fbm(S, 32, 5, 41, 0.6)), h = new Float32Array(S * S), col = new Float32Array(S * S);
    for (let n = 0; n < 60000; n++) { const cx = (r() * S) | 0, cy = (r() * S) | 0, v = 0.4 + r() * 0.6; stamp(h, S, cx, cy, 1 + r() * 2.2, v, 1); col[cy * S + cx] = r(); }
    for (let n = 0; n < 220; n++) { // florecillas / tréboles
      const cx = (r() * S) | 0, cy = (r() * S) | 0; stamp(col, S, cx, cy, 2.5, 2 + (r() < 0.5 ? 0 : 1), 1);
    }
    const map = writeRGB(S, (i) => {
      let c = mixc(hex('#3f8f2a'), hex('#79c447'), n1[i] * 0.7 + h[i] * 0.5);
      if (col[i] > 2.5) c = [1, 1, 0.92]; else if (col[i] > 1.8) c = [1, 0.85, 0.25];
      return c;
    });
    const hh = new Float32Array(S * S); for (let i = 0; i < hh.length; i++) hh[i] = h[i] + n1[i] * 0.4;
    return { map, normal: normalFrom(hh, S, 3), rough: writeRGB(S, () => [1, 0.95, 0], false), scale: 5 };
  }
  if (key === 'dunas') {
    const w = fbm(S, 8, 4, 51, 0.5), g = fbm(S, 128, 3, 52, 0.5), h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x; const ph = (y / S) * 18 * Math.PI * 2 + w[i] * 24; const rip = Math.pow(0.5 + 0.5 * Math.sin(ph), 2.2);
      h[i] = rip * 0.7 + g[i] * 0.5;
    }
    const map = writeRGB(S, (i) => mixc(hex('#e2c48e'), hex('#f8e8c4'), h[i] * 0.55 + w[i] * 0.3 + 0.1));
    return { map, normal: normalFrom(h, S, 1.4), rough: writeRGB(S, () => [1, 0.97, 0], false), scale: 7 };
  }
  if (key === 'pico') {
    const n1 = stretch(fbm(S, 16, 5, 61, 0.55)), h = new Float32Array(S * S); for (let i = 0; i < h.length; i++) h[i] = n1[i];
    const spark = new Uint8Array(S * S); for (let n = 0; n < 14000; n++) spark[((r() * S) | 0) * S + ((r() * S) | 0)] = 1;
    const map = writeRGB(S, (i) => spark[i] ? [1, 1, 1] : mixc(hex('#c9d8f2'), hex('#f7fbff'), 0.35 + n1[i] * 0.65));
    const rough = writeRGB(S, (i) => [1, spark[i] ? 0.08 : 0.75, 0], false);
    return { map, normal: normalFrom(h, S, 1.4), rough, scale: 6 };
  }
  // neon: losas oscuras con juntas que brillan levemente
  const n1 = stretch(fbm(S, 16, 4, 71, 0.55)), h = new Float32Array(S * S), T = 8, cell = S / T, cv = new Float32Array(T * T);
  for (let i = 0; i < cv.length; i++) cv[i] = r();
  const grout = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, gx = x % cell, gy = y % cell, e = Math.min(gx, gy, cell - gx, cell - gy);
    grout[i] = e < 2.5 ? 1 : 0; h[i] = (e < 2.5 ? 0 : Math.min(1, e / 5)) * 0.8 + n1[i] * 0.2;
  }
  const map = writeRGB(S, (i, x, y) => grout[i] ? [0.05, 0.04, 0.08] : mixc(hex('#16112a'), hex('#2b2148'), n1[i] * 0.5 + cv[((y / cell) | 0) * T + ((x / cell) | 0)] * 0.5));
  const emis = writeRGB(S, (i, x, y) => grout[i] ? (((x / cell | 0) + (y / cell | 0)) % 3 === 0 ? [1, 0.1, 0.85] : [0.1, 0.8, 1]) : [0, 0, 0]);
  const rough = writeRGB(S, (i) => [1, grout[i] ? 0.9 : 0.25 + n1[i] * 0.3, 0], false);
  return { map, normal: normalFrom(h, S, 2.5), rough, emis, scale: 20 };
}

// ---------- pianos ----------
function makeCurb(theme, key) {
  const W = 128, H = 512, c = canvasOf(W, H), x = c.getContext('2d');
  const [a, b] = theme.curb;
  x.fillStyle = a; x.fillRect(0, 0, W, H / 2); x.fillStyle = b; x.fillRect(0, H / 2, W, H / 2);
  // ranura entre bloques + suciedad / desgaste
  x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 0, W, 5); x.fillRect(0, H / 2, W, 5);
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(0, 6, W, 4); x.fillRect(0, H / 2 + 6, W, 4);
  const r = rng(3); for (let n = 0; n < 900; n++) { x.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.08})`; x.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3); }
  // borde exterior más oscuro (biselado)
  const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(0,0,0,0.25)'); g.addColorStop(0.12, 'rgba(0,0,0,0)'); g.addColorStop(0.85, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  return toTex(c);
}

// ---------- publicidad inventada ----------
const ADS = [
  ['TURBOLUX', '#ffd23f', '#d6202a', 'aceites de alto voltaje'],
  ['ZUMO ZAP', '#ffffff', '#2fae4a', '¡refresca la vuelta!'],
  ['GOMAS GALOPE', '#111111', '#ffb000', 'agarre de campeón'],
  ['PISTÓN+', '#ffffff', '#2f6fe0', 'motores que sonríen'],
  ['NITRO NUBE', '#2de2e6', '#3a0c58', 'vuela bajito'],
  ['KARTOPIA', '#ffffff', '#ff2e8a', 'parque de derrapes'],
  ['VOLTIO', '#1d1d1d', '#a8ff3c', 'baterías chispeantes'],
  ['RUEDA LOCA', '#ffd23f', '#5b2bd6', 'neumáticos con ritmo'],
];
function makeAds() {
  const cw = 512, ch = 128, c = canvasOf(cw * 2, ch * 4), x = c.getContext('2d');
  ADS.forEach(([name, fg, bg, tag], k) => {
    const ox = (k % 2) * cw, oy = ((k / 2) | 0) * ch;
    const g = x.createLinearGradient(0, oy, 0, oy + ch); g.addColorStop(0, bg); g.addColorStop(1, shade(bg, -0.25));
    x.fillStyle = g; x.fillRect(ox, oy, cw, ch);
    x.fillStyle = 'rgba(255,255,255,0.15)'; x.beginPath(); x.moveTo(ox + cw * 0.62, oy); x.lineTo(ox + cw * 0.8, oy); x.lineTo(ox + cw * 0.68, oy + ch); x.lineTo(ox + cw * 0.5, oy + ch); x.fill();
    x.fillStyle = fg; x.font = '900 64px Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 8; x.strokeStyle = 'rgba(0,0,0,0.35)'; x.strokeText(name, ox + cw / 2, oy + ch * 0.42); x.fillText(name, ox + cw / 2, oy + ch * 0.42);
    x.font = 'italic 700 22px Arial, sans-serif'; x.fillText(tag, ox + cw / 2, oy + ch * 0.82);
    x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 4; x.strokeRect(ox + 4, oy + 4, cw - 8, ch - 8);
  });
  const t = toTex(c, true, false); return t;
}
function shade(c, k) { const q = new THREE.Color(c); q.offsetHSL(0, 0, k); return '#' + q.getHexString(); }

// ---------- roca arenisca estratificada ----------
function makeRock() {
  const S = 512, w = fbm(S, 4, 4, 81, 0.5), g = fbm(S, 32, 4, 82, 0.55), h = new Float32Array(S * S);
  const bands = [hex('#c96a3a'), hex('#e09a5c'), hex('#b5532c'), hex('#eab676'), hex('#d27c44'), hex('#a8492a')];
  const map = writeRGB(S, (i, x, y) => {
    const v = (y / S) * 7 + w[i] * 2.2; const b = Math.floor(v), f = v - b;
    const c0 = bands[((b % 6) + 6) % 6], c1 = bands[(((b + 1) % 6) + 6) % 6];
    h[i] = (f < 0.12 ? f / 0.12 * 0.5 : 0.5 + (1 - f) * 0.3) + g[i] * 0.5;
    return mixc(mixc(c0, c1, sm(0.8, 1, f)), [0.3, 0.15, 0.08], (1 - g[i]) * 0.25 + (f < 0.1 ? 0.25 : 0));
  });
  return { map, normal: normalFrom(h, S, 3.5) };
}

// ---------- calcas (flechas de curva, logotipo, parrilla) ----------
function makeDecals(theme, key) {
  const S = 1024, c = canvasOf(S), x = c.getContext('2d'); const cs = S / 2;
  x.clearRect(0, 0, S, S);
  const paint = key === 'neon' ? '#9ff6ff' : key === 'pico' ? '#ffffff' : '#ffffff';
  // 0: chevron doble (curva) — apunta a +x (derecha de la textura)
  x.save(); x.translate(cs / 2, cs / 2);
  for (const o of [-70, 50]) { x.beginPath(); x.moveTo(o - 50, -150); x.lineTo(o + 50, 0); x.lineTo(o - 50, 150); x.lineTo(o - 110, 150); x.lineTo(o - 10, 0); x.lineTo(o - 110, -150); x.closePath(); x.fillStyle = paint; x.fill(); }
  x.restore();
  // 1: flecha recta grande (apunta hacia +y de la textura = hacia delante)
  x.save(); x.translate(cs * 1.5, cs / 2);
  x.beginPath(); x.moveTo(0, -200); x.lineTo(150, -30); x.lineTo(55, -30); x.lineTo(55, 200); x.lineTo(-55, 200); x.lineTo(-55, -30); x.lineTo(-150, -30); x.closePath(); x.fillStyle = paint; x.fill(); x.restore();
  // 2: logotipo de la carrera
  x.save(); x.translate(cs / 2, cs * 1.5); x.font = '900 92px Arial Black, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = paint; x.fillText('DERRAPE', 0, -55); x.fillText('TOTAL', 0, 55); x.restore();
  // 3: marca de parrilla (escuadra ⌐¬)
  x.save(); x.translate(cs * 1.5, cs * 1.5); x.fillStyle = paint;
  x.fillRect(-200, -200, 400, 40); x.fillRect(-200, -200, 40, 200); x.fillRect(160, -200, 40, 200); x.restore();
  // desgaste: borrar puntos al azar para que parezca pintura
  const r = rng(91); x.globalCompositeOperation = 'destination-out';
  for (let n = 0; n < 4000; n++) { x.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.6})`; x.beginPath(); x.arc(r() * S, r() * S, 1 + r() * 4, 0, 6.3); x.fill(); }
  x.globalCompositeOperation = 'source-over';
  return toTex(c, true, false);
}

// ---------- mapa de entorno (para reflejos del asfalto / hielo / mojado) ----------
function makeEnv(theme, key, renderer) {
  if (!renderer) return null;
  const W = 1024, H = 512, c = canvasOf(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, theme.sky[0]); g.addColorStop(0.48, theme.sky[1]); g.addColorStop(0.52, theme.fog); g.addColorStop(1, theme.outside);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const r = rng(13);
  if (key === 'neon') {
    for (let n = 0; n < 70; n++) { // rascacielos con ventanas
      const bx = r() * W, bw = 14 + r() * 40, bh = 30 + r() * 150; x.fillStyle = '#08041a'; x.fillRect(bx, H / 2 - bh, bw, bh + 4);
      for (let wy = H / 2 - bh + 4; wy < H / 2 - 2; wy += 6) for (let wx = bx + 2; wx < bx + bw - 2; wx += 5) if (r() < 0.35) { x.fillStyle = r() < 0.5 ? '#ffcf7a' : r() < 0.5 ? '#ff4fd8' : '#4fe8ff'; x.fillRect(wx, wy, 2, 3); }
    }
    for (let n = 0; n < 26; n++) { x.fillStyle = r() < 0.5 ? '#ff2bd6' : '#18f0ff'; x.fillRect(r() * W, H / 2 - 20 - r() * 120, 20 + r() * 60, 4 + r() * 6); }
  } else {
    const sx = (Math.atan2(theme.sun[0], theme.sun[2]) / (Math.PI * 2) + 0.5) * W, sy = (0.5 - Math.asin(Math.min(1, theme.sun[1] / Math.hypot(...theme.sun))) / Math.PI) * H;
    const sg = x.createRadialGradient(sx, sy, 2, sx, sy, 90); sg.addColorStop(0, '#ffffff'); sg.addColorStop(0.2, theme.sunColor); sg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = sg; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,0.55)'; for (let n = 0; n < 30; n++) { x.beginPath(); x.ellipse(r() * W, H * 0.15 + r() * H * 0.25, 30 + r() * 60, 8 + r() * 12, 0, 0, 6.3); x.fill(); }
  }
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromEquirectangular(t); pm.dispose(); t.dispose();
  return rt.texture;
}

export function texSet(theme, key, renderer) {
  if (cache[key]) return cache[key];
  if (!shared) shared = makeShared();
  const set = {
    ...shared, asphalt: makeAsphalt(theme, key), ground: makeGround(theme, key), curb: makeCurb(theme, key),
    ads: key === 'valle' ? makeAds() : null, rock: key === 'dunas' ? makeRock() : null,
    decals: makeDecals(theme, key), env: null, // los materiales heredan scene.environment (IBL del renderer)
  };
  return (cache[key] = set);
}
