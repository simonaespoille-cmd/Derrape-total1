// =====================================================================
// ui_art.js — dibujo 2D (canvas) para menús y HUD (propiedad: especialista UI)
//   trackShape(def) → {px, pz, py, N, startI}  (cacheado; usa buildTrackData)
//   drawTrackCard(canvas, def, theme, shot?)   ilustración ambiental + (vista 3D 'shot' y trazado en insignia | trazado grande)
//   drawMiniBase(canvas, T, theme) → mm        base del minimapa del HUD (devuelve transformación)
//   drawSpeedo(ctx, w, h, spd01, driftLvl, driftT, boost, time)
//   avatarFallback(ch, size) → dataURL         retrato dibujado si no hay WebGL
// =====================================================================
import { buildTrackData } from './track.js';
import { rng } from './config.js';

const shapes = {};
export function trackShape(def) {
  if (shapes[def.id]) return shapes[def.id];
  const T = buildTrackData(def);
  return (shapes[def.id] = { px: T.px, pz: T.pz, py: T.py, N: T.N, hw: T.hw, T });
}

function bounds(px, pz, N) { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (let i = 0; i < N; i++) { a = Math.min(a, px[i]); b = Math.max(b, px[i]); c = Math.min(c, pz[i]); d = Math.max(d, pz[i]); } return { a, b, c, d }; }

// ---------- escenas de fondo por tema ----------
function hills(g, w, h, y0, amp, col, seed, freq = 3) {
  const r = rng(seed); const ph = [r() * 6, r() * 6, r() * 6];
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += 4) { const u = x / w; g.lineTo(x, y0 - amp * (0.5 + 0.3 * Math.sin(u * freq * 6.28 + ph[0]) + 0.2 * Math.sin(u * freq * 13 + ph[1]))); }
  g.lineTo(w, h); g.closePath(); g.fillStyle = col; g.fill();
}
function sky(g, w, h, stops) { const gr = g.createLinearGradient(0, 0, 0, h); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
function scene(g, w, h, id) {
  const r = rng(id.length * 97 + 3);
  if (id === 'valle') {
    sky(g, w, h, [[0, '#2e7fe8'], [0.55, '#9fd6ff'], [1, '#d8f1ff']]);
    g.fillStyle = 'rgba(255,250,220,.95)'; g.beginPath(); g.arc(w * 0.82, h * 0.18, h * 0.08, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,250,200,.25)'; g.beginPath(); g.arc(w * 0.82, h * 0.18, h * 0.15, 0, 7); g.fill();
    for (let i = 0; i < 4; i++) { const x = r() * w, y = h * (0.08 + r() * 0.25), s = 14 + r() * 18; g.fillStyle = 'rgba(255,255,255,.9)'; for (const [dx, dy, rr] of [[0, 0, 1], [1, .2, .8], [-1, .25, .75], [.4, -.4, .8]]) { g.beginPath(); g.arc(x + dx * s, y + dy * s, rr * s, 0, 7); g.fill(); } }
    hills(g, w, h, h * 0.62, h * 0.18, '#7fc4e8', 1, 2); hills(g, w, h, h * 0.72, h * 0.16, '#5fae3e', 2, 2.5); hills(g, w, h, h * 0.86, h * 0.12, '#3f8a2f', 3, 3.5);
    for (let i = 0; i < 14; i++) { const x = r() * w, y = h * (0.74 + r() * 0.2), s = 6 + r() * 8; g.fillStyle = '#6b4a2a'; g.fillRect(x - 1.5, y, 3, s); g.fillStyle = ['#2f8a2a', '#3fa63a', '#1f6a22'][i % 3]; g.beginPath(); g.arc(x, y, s * 0.8, 0, 7); g.fill(); }
  } else if (id === 'dunas') {
    sky(g, w, h, [[0, '#ff5e3a'], [0.45, '#ff9a3d'], [0.75, '#ffd98a'], [1, '#ffe9b8']]);
    const sx = w * 0.5, sy = h * 0.58, sr = h * 0.28; const sg = g.createLinearGradient(0, sy - sr, 0, sy); sg.addColorStop(0, '#fff1a0'); sg.addColorStop(1, '#ff6a2a'); g.fillStyle = sg; g.beginPath(); g.arc(sx, sy, sr, Math.PI, 0); g.fill();
    g.fillStyle = 'rgba(255,120,60,.9)'; for (let i = 0; i < 4; i++) g.fillRect(sx - sr, sy - sr * (0.1 + i * 0.16), sr * 2, 3 + i);
    hills(g, w, h, h * 0.66, h * 0.1, '#e89a4d', 4, 1.5); hills(g, w, h, h * 0.78, h * 0.12, '#e8b96f', 5, 1.2); hills(g, w, h, h * 0.92, h * 0.1, '#d99a4d', 6, 1.8);
    g.fillStyle = '#7a3a1a'; for (let i = 0; i < 5; i++) { const x = r() * w, y = h * (0.78 + r() * 0.12), s = 10 + r() * 12; g.fillRect(x - 2.5, y - s, 5, s); g.fillRect(x - 8, y - s * 0.7, 3, s * 0.4); g.fillRect(x - 8, y - s * 0.7, 7, 3); g.fillRect(x + 5, y - s * 0.85, 3, s * 0.4); g.fillRect(x + 2, y - s * 0.5, 6, 3); }
  } else if (id === 'pico') {
    sky(g, w, h, [[0, '#1d1b55'], [0.45, '#6a4a9a'], [0.8, '#f2b3cf'], [1, '#ffd6e6']]);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.6})`; g.fillRect(r() * w, r() * h * 0.4, 1.5, 1.5); }
    g.fillStyle = '#fff7fb'; g.beginPath(); g.arc(w * 0.2, h * 0.17, h * 0.06, 0, 7); g.fill();
    const mtn = (x, base, hh, ww, c, cap) => { g.fillStyle = c; g.beginPath(); g.moveTo(x - ww, base); g.lineTo(x, base - hh); g.lineTo(x + ww, base); g.fill(); g.fillStyle = cap; g.beginPath(); g.moveTo(x, base - hh); g.lineTo(x - ww * 0.33, base - hh * 0.67); g.lineTo(x - ww * 0.12, base - hh * 0.72); g.lineTo(x + ww * 0.05, base - hh * 0.62); g.lineTo(x + ww * 0.33, base - hh * 0.67); g.fill(); };
    mtn(w * 0.25, h * 0.75, h * 0.48, w * 0.3, '#7a6aa8', '#ffffff'); mtn(w * 0.7, h * 0.75, h * 0.58, w * 0.32, '#5a4a8a', '#f4f0ff'); mtn(w * 0.95, h * 0.78, h * 0.36, w * 0.22, '#6a5a98', '#ffffff');
    hills(g, w, h, h * 0.84, h * 0.08, '#e4eefc', 7, 2); hills(g, w, h, h * 0.94, h * 0.06, '#f6faff', 8, 3);
    for (let i = 0; i < 9; i++) { const x = r() * w, y = h * (0.84 + r() * 0.1), s = 10 + r() * 10; g.fillStyle = '#1f5a5a'; g.beginPath(); g.moveTo(x, y - s * 1.6); g.lineTo(x - s * 0.6, y); g.lineTo(x + s * 0.6, y); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, y - s * 1.6); g.lineTo(x - s * 0.25, y - s * 0.9); g.lineTo(x + s * 0.25, y - s * 0.9); g.fill(); }
  } else {
    sky(g, w, h, [[0, '#05010f'], [0.5, '#2a0a48'], [0.75, '#6a1a7a'], [1, '#1a0630']]);
    const sx = w * 0.5, sy = h * 0.56, sr = h * 0.22; const sg = g.createLinearGradient(0, sy - sr, 0, sy); sg.addColorStop(0, '#ffe14a'); sg.addColorStop(1, '#ff2bd6'); g.fillStyle = sg; g.beginPath(); g.arc(sx, sy, sr, Math.PI, 0); g.fill();
    g.fillStyle = '#2a0a48'; for (let i = 0; i < 5; i++) g.fillRect(sx - sr, sy - sr * (0.08 + i * 0.15), sr * 2, 2 + i * 0.8);
    for (let i = 0; i < 26; i++) { const bw = 12 + r() * 22, bh = h * (0.12 + r() * 0.32), x = (i / 26) * w - 6 + r() * 8; g.fillStyle = i % 2 ? '#120428' : '#1c0838'; g.fillRect(x, h * 0.66 - bh, bw, bh); for (let wy = h * 0.66 - bh + 5; wy < h * 0.64; wy += 6) for (let wx = x + 3; wx < x + bw - 3; wx += 5) if (r() < 0.35) { g.fillStyle = ['#18f0ff', '#ff2bd6', '#ffe14a'][(r() * 3) | 0]; g.fillRect(wx, wy, 2, 2); } }
    g.fillStyle = '#0d0a22'; g.fillRect(0, h * 0.66, w, h); g.strokeStyle = 'rgba(255,43,214,.75)'; g.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) { const y = h * 0.66 + Math.pow(i / 8, 2) * h * 0.34; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let i = -10; i <= 10; i++) { g.beginPath(); g.moveTo(w / 2 + i * 8, h * 0.66); g.lineTo(w / 2 + i * 60, h); g.stroke(); }
  }
}

function roadPath(g, S, mm) { g.beginPath(); for (let i = 0; i <= S.N; i += 2) { const k = i % S.N; const x = mm.ox + (S.px[k] - mm.a) * mm.s, y = mm.oy + (S.pz[k] - mm.c) * mm.s * mm.sy; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); }
function startLine(g, S, mm, len) {
  const x = mm.ox + (S.px[0] - mm.a) * mm.s, y = mm.oy + (S.pz[0] - mm.c) * mm.s * mm.sy; const dx = S.px[2] - S.px[0], dz = (S.pz[2] - S.pz[0]) * mm.sy, l = Math.hypot(dx, dz) || 1; const nx = -dz / l, ny = dx / l;
  g.save(); g.translate(x, y); g.rotate(Math.atan2(ny, nx)); const q = len / 4; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(-len / 2 + i * q, -q + j * q, q, q); } g.restore();
}

export function drawTrackCard(cv, def, theme, shot) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height; scene(g, w, h, def.theme);
  if (shot) { // vista 3D del circuito + trazado en una insignia en la esquina
    g.drawImage(shot, 0, 0, w, h);
    const vg = g.createLinearGradient(0, h * 0.55, 0, h); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,4,30,.45)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
    const S = trackShape(def), B = bounds(S.px, S.pz, S.N), bw = w * 0.3, bx = 10, by = 10;
    g.fillStyle = 'rgba(14,6,40,.72)'; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; g.beginPath(); g.roundRect(bx, by, bw, bw * 0.82, 14); g.fill(); g.stroke();
    const s = Math.min((bw - 20) / (B.b - B.a), (bw * 0.82 - 20) / (B.d - B.c));
    const mm = { a: B.a, c: B.c, s, sy: 1, ox: bx + (bw - (B.b - B.a) * s) / 2, oy: by + (bw * 0.82 - (B.d - B.c) * s) / 2 };
    roadPath(g, S, mm); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 3; g.strokeStyle = theme.curb[1]; g.stroke();
    startLine(g, S, mm, 9);
    return;
  }
  const S = trackShape(def); const B = bounds(S.px, S.pz, S.N);
  const pad = w * 0.13, sy = 0.62; const s = Math.min((w - pad * 2) / (B.b - B.a), (h * 0.62) / ((B.d - B.c) * sy));
  const mm = { a: B.a, c: B.c, s, sy, ox: (w - (B.b - B.a) * s) / 2, oy: h * 0.6 - (B.d - B.c) * s * sy / 2 };
  // sombra
  g.save(); g.translate(0, 7); roadPath(g, S, mm); g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = 'rgba(0,0,0,.35)'; g.stroke(); g.restore();
  // borde / bordillo / asfalto
  roadPath(g, S, mm); g.lineJoin = 'round';
  g.lineWidth = 17; g.strokeStyle = '#170a2c'; g.stroke();
  g.lineWidth = 12; g.strokeStyle = theme.curb[1]; g.stroke();
  g.setLineDash([5, 5]); g.strokeStyle = theme.curb[0]; g.stroke(); g.setLineDash([]);
  g.lineWidth = 8; g.strokeStyle = theme.road; g.stroke();
  g.lineWidth = 1.2; g.setLineDash([4, 5]); g.strokeStyle = 'rgba(255,255,255,.7)'; g.stroke(); g.setLineDash([]);
  startLine(g, S, mm, 14);
  // viñeta
  const vg = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.9); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
}

export function drawMiniBase(cv, T, theme) {
  const W = cv.width, g = cv.getContext('2d'); g.clearRect(0, 0, W, W);
  const B = bounds(T.px, T.pz, T.N); const pad = W * 0.09; const s = (W - pad * 2) / Math.max(B.b - B.a, B.d - B.c);
  const mm = { a: B.a, c: B.c, s, sy: 1, ox: (W - (B.b - B.a) * s) / 2, oy: (W - (B.d - B.c) * s) / 2 };
  const S = { px: T.px, pz: T.pz, N: T.N };
  g.lineJoin = 'round'; g.lineCap = 'round';
  roadPath(g, S, mm);
  g.lineWidth = W * 0.085; g.strokeStyle = 'rgba(12,4,30,.55)'; g.stroke();
  g.lineWidth = W * 0.06; g.strokeStyle = '#ffffff'; g.stroke();
  g.lineWidth = W * 0.038; g.strokeStyle = theme.road; g.stroke();
  // rampas/placas marcadas
  if (T.pads) for (const p of T.pads) { const x = mm.ox + (T.px[p.i] - mm.a) * s, y = mm.oy + (T.pz[p.i] - mm.c) * s; g.fillStyle = '#ffae00'; g.beginPath(); g.arc(x, y, W * 0.014, 0, 7); g.fill(); }
  startLine(g, S, mm, W * 0.07);
  return mm;
}

// ---------- velocímetro + indicador de mini-turbo ----------
const DCOL = ['#ffffff', '#3fa9ff', '#ff9a1a', '#d46bff'];
export function drawSpeedo(g, w, h, spd, lvl, driftT, drifting, boost, t) {
  g.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h * 0.8, R = Math.min(w * 0.44, h * 0.74), a0 = Math.PI * 0.95, a1 = Math.PI * 2.05;
  const lw = R * 0.2;
  // fondo
  g.lineCap = 'round';
  g.beginPath(); g.arc(cx, cy, R, a0, a1); g.lineWidth = lw + 10; g.strokeStyle = 'rgba(12,4,30,.75)'; g.stroke();
  g.beginPath(); g.arc(cx, cy, R, a0, a1); g.lineWidth = lw; g.strokeStyle = 'rgba(255,255,255,.14)'; g.stroke();
  // segmentos
  const seg = 18, f = Math.min(1, spd / 1.25);
  for (let i = 0; i < seg; i++) {
    const u0 = i / seg, u1 = (i + 0.78) / seg; if (u0 > f) break;
    const hue = 120 - u0 * 125; g.beginPath(); g.arc(cx, cy, R, a0 + (a1 - a0) * u0, a0 + (a1 - a0) * Math.min(u1, f)); g.lineCap = 'butt'; g.lineWidth = lw * 0.8;
    g.strokeStyle = boost ? `hsl(${(t * 400 + i * 20) % 360},100%,60%)` : `hsl(${hue},100%,${55 + u0 * 5}%)`; g.stroke();
  }
  // anillo de derrape (mini-turbo)
  if (drifting) {
    const tgt = [0.9, 1.9, 3.0]; const prev = lvl > 0 ? tgt[lvl - 1] : 0, nxt = tgt[Math.min(lvl, 2)]; const sub = lvl >= 3 ? 1 : Math.min(1, (driftT - prev) / (nxt - prev));
    const ri = R - lw * 0.95; g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy, ri, a0, a1); g.lineWidth = lw * 0.42; g.strokeStyle = 'rgba(12,4,30,.7)'; g.stroke();
    for (let l = 1; l <= 3; l++) { const u0 = (l - 1) / 3, u1 = l / 3; const fill = l <= lvl ? 1 : l === lvl + 1 ? sub : 0; if (fill <= 0) continue; g.beginPath(); g.arc(cx, cy, ri, a0 + (a1 - a0) * (u0 + 0.01), a0 + (a1 - a0) * (u0 + (u1 - u0) * fill - 0.01)); g.lineWidth = lw * 0.3; g.strokeStyle = DCOL[l]; g.shadowColor = DCOL[l]; g.shadowBlur = l <= lvl ? 12 + Math.sin(t * 20) * 4 : 0; g.stroke(); g.shadowBlur = 0; }
  }
  // aguja
  const an = a0 + (a1 - a0) * f; g.save(); g.translate(cx, cy); g.rotate(an);
  g.beginPath(); g.moveTo(R - lw * 1.05, -3.5); g.lineTo(R + lw * 0.6, 0); g.lineTo(R - lw * 1.05, 3.5); g.closePath(); g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4; g.fill(); g.restore();
}

export function avatarFallback(ch, sz = 96) {
  const c = document.createElement('canvas'); c.width = c.height = sz; const g = c.getContext('2d');
  const gr = g.createRadialGradient(sz * 0.4, sz * 0.35, 2, sz / 2, sz / 2, sz / 2); gr.addColorStop(0, ch.helmet); gr.addColorStop(1, ch.body); g.fillStyle = gr; g.beginPath(); g.arc(sz / 2, sz / 2, sz * 0.42, 0, 7); g.fill();
  g.fillStyle = ch.skin; g.beginPath(); g.ellipse(sz / 2, sz * 0.58, sz * 0.24, sz * 0.18, 0, 0, 7); g.fill();
  g.fillStyle = '#111'; g.fillRect(sz * 0.4, sz * 0.54, sz * 0.05, sz * 0.07); g.fillRect(sz * 0.55, sz * 0.54, sz * 0.05, sz * 0.07);
  g.fillStyle = 'rgba(30,30,60,.8)'; g.fillRect(sz * 0.24, sz * 0.36, sz * 0.52, sz * 0.12);
  return c.toDataURL();
}
