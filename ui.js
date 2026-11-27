// =====================================================================
// ui.js — MENÚS, HUD Y PANTALLAS (propiedad: especialista UI)
// ui.init(handlers, cfg)  handlers H = { mode(m), charNext(), next(), retry(), final(), quit(), resume(),
//   restart(), mute()→bool, select(), unlockAudio() };  cfg = {mode, char, cc, track, gpRace, gpPts}
// Exporta: ui.show(id|null), ui.hud(game, dt), ui.message(text, color, dur), ui.results(html, opts?),
//   ui.setRacing(bool), ui.buildCharSelect(), ui.buildTrackSelect(onPick), ui.gpFinal(data) (alias de results)
//   ui.forceTouch(bool) (pruebas: fuerza la disposición táctil), isTouch
// ui.results(html, {podium:true}) → ceremonia de podio (clasificación final del GP). También se activa si el html
//   contiene un elemento con data-final="1". Sin podio, se muestra al piloto del jugador en un foco a la izquierda.
// IDs de pantallas: scr-title, scr-char, scr-track, scr-results, scr-pause, scr-help.  HUD en #hud (DOM).
// Navegación: ratón/táctil, teclado (flechas + Enter/Espacio, Esc/Retroceso = atrás, M = sonido) y mando
//   (cruceta/stick, A aceptar, B atrás). Música de menú automática al primer gesto.
// =====================================================================
import { CHARS, TRACKS, THEMES, CC, LAPS, ITEM_NAMES, POINTS, fmtTime } from './config.js';
import { drawItemIcon } from './itemsArt.js';
import { touchState, pressEdge } from './input.js';
import { A, Music } from './audio.js';
import { preview } from './ui_preview.js';
import { drawTrackCard, drawMiniBase, drawSpeedo, avatarFallback } from './ui_art.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
export const isTouch = (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && (!window.matchMedia || matchMedia('(pointer: coarse)').matches);
let H = null, cfg = null, curScreen = null, lastG = null;
const ui = {};
export default ui;
const MODE_NAME = { gp: 'Gran Premio', race: 'Carrera libre', tt: 'Contrarreloj', online: 'Online' };
const MENU_SCREENS = ['scr-title', 'scr-char', 'scr-track', 'scr-help'];

function setMuteIcons() {
  const m = A.muted; $('#mute use').setAttribute('href', m ? '#i-mute' : '#i-sound');
  const pm = $('#p-mute'); if (pm) { pm.querySelector('use').setAttribute('href', m ? '#i-mute' : '#i-sound'); pm.querySelector('b').textContent = 'Sonido: ' + (m ? 'OFF' : 'ON'); }
}
function doMute() { H.mute(); setMuteIcons(); }
function avatar(ch, kind) { return preview.portrait(ch, kind) || avatarFallback(ch); }

ui.init = (handlers, config) => {
  H = handlers; cfg = config;
  if (isTouch) document.body.classList.add('touch');
  $$('[data-mode]').forEach(b => b.onclick = () => H.mode(b.dataset.mode));
  $('#btn-help').onclick = () => { A.sfx('select'); ui.show('scr-help'); };
  $('#help-ok').onclick = () => { A.sfx('back'); ui.show('scr-title'); };
  $('#help-back').onclick = () => { A.sfx('back'); ui.show('scr-title'); };
  $('#char-back').onclick = () => { A.sfx('back'); ui.show('scr-title'); };
  $('#char-next').onclick = () => { preview.cheer(); H.charNext(); };
  $('#track-back').onclick = () => { A.sfx('back'); ui.show('scr-char'); };
  $('#p-resume').onclick = () => H.resume(); $('#p-restart').onclick = () => H.restart(); $('#p-quit').onclick = () => H.quit();
  $('#p-mute').onclick = doMute; $('#mute').onclick = doMute;
  setMuteIcons();
  $$('#touch [data-a]').forEach(b => {
    const a = b.dataset.a;
    const on = e => { e.preventDefault(); if (!touchState[a]) pressEdge(a); touchState[a] = 1; b.classList.add('down'); H.unlockAudio && H.unlockAudio(); if (navigator.vibrate) try { navigator.vibrate(8); } catch (err) { } };
    const off = e => { e.preventDefault(); touchState[a] = 0; b.classList.remove('down'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  });
  $('#tpause').addEventListener('pointerdown', e => { e.preventDefault(); pressEdge('pause'); });
  // ayuda: iconos de objetos
  const hi = $('#help-items'); hi.innerHTML = '';
  for (const [k, n] of Object.entries(ITEM_NAMES)) { const d = document.createElement('div'); const c = document.createElement('canvas'); c.width = c.height = 80; drawItemIcon(c.getContext('2d'), k, 40, 40, 64); d.appendChild(c); d.append(n); hi.appendChild(d); }
  // música del menú al primer gesto
  const kick = () => { if (MENU_SCREENS.includes(curScreen)) { A.init(); if (!Music.playing) Music.menu(); } };
  addEventListener('pointerdown', kick); addEventListener('keydown', kick);
  addEventListener('keydown', onKey);
  // ratón: pasar por encima = enfocar (como un cursor)
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const b = e.target instanceof Element && e.target.closest('.screen button, .screen .card'); if (b && document.activeElement !== b && !b.classList.contains('char')) b.focus({ preventScroll: true }); });
  addEventListener('resize', () => { miniFor = null; });
  requestAnimationFrame(padLoop);
};

// ---------------- pantallas ----------------
ui.show = (id) => {
  const prev = curScreen; curScreen = id; document.body.classList.toggle('res', id === 'scr-results');
  $$('.screen').forEach(e => e.classList.add('hidden'));
  if (id) { const el = $('#' + id); el.classList.remove('hidden'); setTimeout(() => focusDefault(el), 30); }
  if (id === 'scr-pause') { A.duck(true); A.sfx('pause'); fillPause(); }
  else if (prev === 'scr-pause' && !id) A.duck(false);
  if (MENU_SCREENS.includes(id) && A.ctx && !Music.playing) Music.menu();
  if (id === 'scr-char' && cfg) showPreview();
  if (id === 'scr-title') showTitle();
  if (id !== 'scr-results') { $('#podium3d').classList.remove('on'); $$('#scr-results > .confetti').forEach(e => e.remove()); }
};
let titleRot = 0;
function showTitle() {
  const n = CHARS.length, pick = [0, 1, 2, 3].map(j => CHARS[(titleRot * 3 + [0, 3, 5, 6][j]) % n]); titleRot++;
  requestAnimationFrame(() => { try { preview.title($('#title-3d'), pick); } catch (e) { console.warn(e); } });
}
function fillPause() {
  const G = lastG; if (!G) return; const P = G.player;
  $('#pause-info').innerHTML = `${G.def.name} · ${MODE_NAME[cfg.mode] || ''}${G.tt ? '' : ' · ' + CC[G.cc].name}<br>Vuelta ${Math.min(Math.max(P.lap, 1), LAPS)}/${LAPS} · ${fmtTime(G.time)}${G.tt ? '' : ' · ' + P.place + 'º'}`;
}
ui.setRacing = (on) => {
  unfinish();
  if (on && !$('#hud').classList.contains('on')) { const h = $('#hud'); h.classList.remove('enter'); void h.offsetWidth; h.classList.add('enter'); requestAnimationFrame(fitList); }
  document.body.classList.toggle('racing', on); $('#hud').classList.toggle('on', on); $('#touch').classList.toggle('on', on && document.body.classList.contains('touch'));
  if (!on) { A.engineStop(); A.setDriftLevel(0); $$('#touch [data-a]').forEach(b => b.classList.remove('down')); for (const k in touchState) touchState[k] = 0; }
};
// meta: el HUD de carrera y los botones táctiles salen animados; sólo queda el rótulo de meta
ui.finish = () => {
  document.body.classList.add('finishing'); $('#hud').classList.add('fin');
  $$('#touch [data-a]').forEach(b => b.classList.remove('down')); for (const k in touchState) touchState[k] = 0;
};
function unfinish() { document.body.classList.remove('finishing'); $('#hud').classList.remove('fin'); }
ui.forceTouch = (b) => { document.body.classList.toggle('touch', b); $('#touch').classList.toggle('on', b && document.body.classList.contains('racing')); miniFor = null; };
window.__uiTouch = ui.forceTouch;

// ---------------- selección de piloto ----------------
function charInfo() {
  const c = CHARS[cfg.char]; const lab = ['Velocidad', 'Aceleración', 'Manejo', 'Peso'];
  $('#char-name').textContent = c.name; $('#char-desc').textContent = c.desc;
  const pl = $('.plate b'); pl.style.animation = 'none'; void pl.offsetWidth; pl.style.animation = '';
  const ci = $('#charinfo');
  if (!ci.children.length) ci.innerHTML = lab.map((l, i) => `<div class="stat s${i}"><span>${l}</span><i><u></u><b style="width:0"></b></i><em></em></div>`).join('');
  $$('#charinfo .stat').forEach((st, i) => { const b = st.querySelector('b'), u = st.querySelector('u'); u.style.width = b.style.width; st.querySelector('em').textContent = c.st[i]; });
  requestAnimationFrame(() => $$('#charinfo .stat b').forEach((b, i) => b.style.width = (c.st[i] / 5 * 100) + '%'));
  $('.stage').style.setProperty('--pc', c.body);
}
function showPreview() { const ok = preview.showChar($('#char-3d'), CHARS[cfg.char]); if (!ok) $('#char-3d').innerHTML = `<img src="${avatarFallback(CHARS[cfg.char], 256)}" style="width:60%;margin:15% 20%">`; }
function selectChar(i, sound = true) {
  if (cfg.char === i && $('#chars .sel')) return;
  cfg.char = i; $$('#chars .char').forEach((e, j) => e.classList.toggle('sel', j === i));
  charInfo(); showPreview(); if (sound) A.sfx('move');
}
ui.buildCharSelect = () => {
  const grid = $('#chars'); grid.innerHTML = '';
  CHARS.forEach((c, i) => {
    const d = document.createElement('button'); d.className = 'card char' + (i === cfg.char ? ' sel' : ''); d.style.setProperty('--c', c.body);
    d.innerHTML = `<img alt="" src="${avatar(c, 'card')}"><div class="nm">${c.name}</div><div class="ds">${c.desc}</div>`;
    d.onclick = () => { selectChar(i); preview.cheer(); H.select && H.select(); };
    d.addEventListener('focus', () => selectChar(i));
    grid.appendChild(d);
  });
  charInfo();
  $$('#cc button').forEach(b => { b.classList.toggle('sel', +b.dataset.cc === cfg.cc); b.onclick = () => { cfg.cc = +b.dataset.cc; A.sfx('select'); $$('#cc button').forEach(x => x.classList.toggle('sel', x === b)); updChip(); }; });
  $('#cc').style.visibility = cfg.mode === 'tt' ? 'hidden' : '';
  $('#char-title').textContent = 'Elige tu piloto';
  updChip();
};
function updChip() { const t = MODE_NAME[cfg.mode] + (cfg.mode === 'tt' ? '' : ' · ' + CC[cfg.cc].name); $('#char-mode').textContent = t; $('#track-mode').textContent = t; }

// ---------------- selección de circuito ----------------
const DIFF = [1, 2, 3, 2];
ui.buildTrackSelect = (onPick) => {
  const g = $('#tracks'); g.innerHTML = ''; updChip();
  TRACKS.forEach((t, i) => {
    const th = THEMES[t.theme]; const d = document.createElement('button'); d.className = 'card trk'; d.style.setProperty('--tc', th.curb[1]);
    let best = null; try { best = localStorage.getItem('dt3_best_' + i); } catch (e) { }
    const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300;
    let shot = null; try { shot = preview.trackShot(t, th, 400, 300); } catch (e) { console.warn(e); }
    try { drawTrackCard(cv, t, th, shot); } catch (e) { console.warn(e); }
    d.appendChild(cv);
    const info = document.createElement('div'); info.className = 'info';
    info.innerHTML = `<span class="num">${i + 1}</span><div class="nm">${t.name}</div><div class="th">${{ day: 'Día soleado', sunset: 'Atardecer', dusk: 'Anochecer nevado', night: 'Noche de neón' }[th.time] || ''} · ${LAPS} v</div><div class="meta"><span class="dif" title="Dificultad">${'★'.repeat(DIFF[i] || 1)}<i>${'★'.repeat(3 - (DIFF[i] || 1))}</i></span><span class="rec">${best ? '⏱ ' + fmtTime(+best) : cfg.mode === 'tt' ? 'Sin récord' : ''}</span></div>`;
    d.appendChild(info);
    d.onclick = () => { A.sfx('select'); onPick(i); };
    d.addEventListener('focus', () => A.sfx('move'));
    g.appendChild(d);
  });
};

// ---------------- navegación teclado / mando ----------------
function visibleScreen() { return curScreen ? $('#' + curScreen) : null; }
function focusables(scr) { return [...scr.querySelectorAll('button, .card')].filter(b => b.offsetParent !== null && !b.disabled && getComputedStyle(b).visibility !== 'hidden'); }
function focusDefault(scr) {
  if (!scr || scr.classList.contains('hidden')) return;
  const el = scr.querySelector('#chars .sel') || scr.querySelector('#tracks .card') || scr.querySelector('#results .primary') || scr.querySelector('.mbtn.primary') || focusables(scr)[0];
  if (el) el.focus({ preventScroll: true });
}
function move(dx, dy) {
  const scr = visibleScreen(); if (!scr) return; const list = focusables(scr); const cur = document.activeElement;
  if (!list.includes(cur)) { focusDefault(scr); return; }
  const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bs = Infinity;
  for (const b of list) {
    if (b === cur) continue; const q = b.getBoundingClientRect(); const x = q.left + q.width / 2 - cx, y = q.top + q.height / 2 - cy;
    const along = x * dx + y * dy, perp = Math.abs(x * dy - y * dx); if (along <= 4) continue;
    const sc = along + perp * 2.2; if (sc < bs) { bs = sc; best = b; }
  }
  if (best) { best.focus({ preventScroll: true }); if (!best.classList.contains('card')) A.sfx('move'); }
}
function activate() {
  const scr = visibleScreen(); if (!scr) return; let el = document.activeElement;
  if (!scr.contains(el)) { focusDefault(scr); el = document.activeElement; }
  if (el && el.classList.contains('char')) { $('#char-next').click(); return; }
  if (el && scr.contains(el)) el.click();
}
function back() {
  switch (curScreen) {
    case 'scr-char': $('#char-back').click(); break;
    case 'scr-track': $('#track-back').click(); break;
    case 'scr-help': $('#help-back').click(); break;
  }
}
function onKey(e) {
  if (e.code === 'KeyM' && !e.repeat) { doMute(); return; }
  if (!curScreen) return;
  const k = e.code;
  if (k === 'ArrowUp' || k === 'KeyW') move(0, -1); else if (k === 'ArrowDown' || k === 'KeyS') move(0, 1);
  else if (k === 'ArrowLeft' || k === 'KeyA') move(-1, 0); else if (k === 'ArrowRight' || k === 'KeyD') move(1, 0);
  else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') { if (!e.repeat) activate(); }
  else if ((k === 'Escape' || k === 'Backspace') && curScreen !== 'scr-pause') back();
  else return;
  e.preventDefault();
}
let padPrev = {}, padRep = 0;
function padLoop(now) {
  requestAnimationFrame(padLoop);
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g) : null; if (!gp || !curScreen) { padPrev = {}; return; }
  const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
  const st = { u: b(12) || gp.axes[1] < -0.5, d: b(13) || gp.axes[1] > 0.5, l: b(14) || gp.axes[0] < -0.5, r: b(15) || gp.axes[0] > 0.5, a: b(0), bk: b(1) };
  const dir = st.u ? 'u' : st.d ? 'd' : st.l ? 'l' : st.r ? 'r' : null;
  if (dir && (padPrev.dir !== dir || now > padRep)) { padRep = now + (padPrev.dir === dir ? 120 : 380); ({ u: () => move(0, -1), d: () => move(0, 1), l: () => move(-1, 0), r: () => move(1, 0) })[dir](); }
  if (st.a && !padPrev.a) { A.init(); activate(); }
  if (st.bk && !padPrev.bk) { if (curScreen === 'scr-pause') $('#p-resume').click(); else back(); }
  padPrev = { dir, a: st.a, bk: st.bk };
}

// ---------------- HUD ----------------
let msgT = 0, msgDur = 0;
ui.message = (t, col = '#fff', dur = 1.5) => {
  const el = $('#hud-msg'); el.className = ''; el.innerHTML = `<span>${t}</span>`; el.style.setProperty('--mc', col);
  void el.offsetWidth;
  if (t.includes('¡YA')) el.className = 'go';
  else if (t.includes('META')) {
    const G = lastG, pl = G && !G.tt && G.player ? G.player.place : 0;
    el.innerHTML = `<i class="fl l"></i><span>${t}</span><i class="fl r"></i>` + (pl ? `<b class="sub p${Math.min(pl, 4)}">${pl}º PUESTO</b>` : G && G.player ? `<b class="sub">${fmtTime(G.player.ftime || G.time)}</b>` : '');
    el.className = 'finish pop';
  }
  else if (t.includes('FINAL')) el.className = 'banner slim pop';
  else el.className = 'pop';
  msgT = msgDur = dur;
};
const ITEM_KEYS = Object.keys(ITEM_NAMES);
const hs = { pitch: 29, place: 0, lap: 0, laps: 0, roulIdx: -1, item: null, cd: null, wrong: false, rows: null, G: null, fast: false, speedT: 0 };
// la lista de posiciones nunca pisa el minimapa: se compacta (paso de fila) según el hueco disponible
function fitList() {
  const L = $('#hud-list'), M = $('#hud-mapwrap'); if (!hs.rows || !hs.rows.size || !L.offsetParent) return;
  const n = hs.rows.size, lt = L.getBoundingClientRect().top, mt = M.offsetParent && getComputedStyle(M).display !== 'none' && M.getBoundingClientRect().left < innerWidth / 2 ? M.getBoundingClientRect().top : innerHeight;
  const base = innerHeight <= 540 ? 23 : 29, p = Math.max(15, Math.min(base, Math.floor((mt - lt - 8) / n)));
  if (p !== hs.pitch) { hs.pitch = p; L.style.setProperty('--rh', (p - 3) + 'px'); L.classList.toggle('tight', p < base); L.style.height = n * p + 'px'; for (const r of hs.rows.values()) r.y = -1; }
}
addEventListener('resize', () => requestAnimationFrame(fitList));
function resetHud(G) {
  unfinish(); hs.cnt = null; hs.G = G; hs.place = G.player.place; hs.lap = 0; hs.laps = 0; hs.item = null; hs.cd = null; hs.wrong = false; hs.fast = false; hs.roulIdx = -1; miniFor = null;
  $('#hud').classList.toggle('tt', !!G.tt);
  const L = $('#hud-list'); L.innerHTML = ''; hs.rows = new Map();
  if (!G.tt) for (const k of G.karts) {
    const d = document.createElement('div'); d.className = 'pr' + (k.isPlayer ? ' me' : '');
    d.innerHTML = `<i></i><img class="av" src="${avatar(k.ch, 'head')}" style="background:${k.ch.body}"><span>${k.ch.name.split(' ')[0]}</span>`;
    d.style.position = 'absolute'; L.appendChild(d); hs.rows.set(k, { el: d, num: d.querySelector('i'), y: -1 });
  }
  hs.pitch = 0; requestAnimationFrame(fitList);
  $('#hud-msg').className = ''; $('#hud-msg').innerHTML = ''; msgT = 0;
  $('#hud-split').className = '';
}
ui.hud = (G, dt) => {
  if (hs.G !== G) resetHud(G);
  lastG = G; const P = G.player;
  // vuelta
  const lap = Math.min(Math.max(P.lap, 1), LAPS);
  if (lap !== hs.lap) { const el = $('#hud-lap'); el.textContent = `${lap}/${LAPS}`; if (hs.lap) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } hs.lap = lap; }
  if (P.lapTimes.length !== hs.laps) { hs.laps = P.lapTimes.length; if (hs.laps) { const s = $('#hud-split'); s.textContent = 'V' + hs.laps + '  ' + fmtTime(P.lapTimes[hs.laps - 1]); s.classList.remove('on'); void s.offsetWidth; s.classList.add('on'); } }
  $('#hud-time').textContent = fmtTime(P.finished ? P.ftime : G.time);
  if (!hs.fast && P.lap === LAPS && !P.finished && G.state === 'race') { hs.fast = true; Music.setFast(true); }
  // posición
  const pe = $('#hud-pos');
  if (!G.tt && P.place !== hs.place) { const up = P.place < hs.place; pe.querySelector('.n').textContent = P.place; pe.dataset.p = P.place; pe.classList.remove('chg', 'up'); void pe.offsetWidth; pe.classList.add('chg'); if (up) pe.classList.add('up'); hs.place = P.place; }
  if (!pe.querySelector('.n').textContent) { pe.querySelector('.n').textContent = P.place; pe.dataset.p = P.place; }
  // objeto
  drawItem(G, P);
  // mensajes
  if (msgT > 0) { msgT -= dt; const el = $('#hud-msg'); if (el.classList.contains('finish') && G.state === 'done') msgT = Math.max(msgT, 0.5); if (msgT <= 0.3 && !el.classList.contains('out') && el.className !== 'go') { el.classList.add('out'); el.classList.remove('pop'); } if (msgT <= 0.3 && el.className === 'go') el.className = 'out'; if (msgT <= 0) { el.innerHTML = ''; el.className = ''; } }
  // sentido contrario
  const wr = P.wrongT > 1.2; if (wr !== hs.wrong) { hs.wrong = wr; $('#hud-wrong').classList.toggle('on', wr); if (wr) A.sfx('wrong'); }
  // cuenta atrás
  const cd = $('#hud-count'); let c = '';
  if (G.state === 'count') { const n = Math.ceil(G.count - 0.6); c = n >= 1 && n <= 3 ? n : ''; }
  const cnt = G.state === 'count'; if (cnt !== hs.cnt) { hs.cnt = cnt; $('#hud').classList.toggle('count', cnt); }
  if (c !== hs.cd) { hs.cd = c; cd.innerHTML = c ? `<span data-n="${c}">${c}</span>` : ''; }
  // lista de posiciones
  if (!hs.pitch) fitList();
  if (hs.rows && hs.rows.size) G.order.forEach((k, i) => { const r = hs.rows.get(k); if (r && r.y !== i) { r.y = i; r.el.style.transform = `translateY(${i * hs.pitch}px) skewX(-8deg)`; r.num.textContent = i + 1; } });
  // velocímetro
  hs.speedT += dt;
  const spd01 = Math.abs(P.s) / 30;
  if (!document.body.classList.contains('touch')) {
    const sc = $('#hud-speedo canvas'); drawSpeedo(sc.getContext('2d'), sc.width, sc.height, spd01, P.driftLvl, P.driftT, P.drift !== 0, P.boostT > 0, hs.speedT);
    $('#hud-speed').innerHTML = Math.round(Math.abs(P.s) * 3.6) + '<small>km/h</small>';
  }
  A.setDriftLevel(P.drift ? P.driftLvl : 0);
  drawMinimap(G);
};
function drawItem(G, P) {
  const cv = $('#hud-item canvas'), g = cv.getContext('2d'), W = cv.width, box = $('#hud-item');
  const spinning = P.roul > 0; box.classList.toggle('spin', spinning);
  g.clearRect(0, 0, W, W);
  if (spinning) {
    // ruleta: tira vertical que se desacelera
    const speed = 6 + Math.min(1, P.roul) * 14; hs.rp = (hs.rp || 0) + speed * (1 / 60);
    const idx = Math.floor(hs.rp), fr = hs.rp - idx; if (idx !== hs.roulIdx) { hs.roulIdx = idx; A.sfx('roul'); }
    g.save(); g.beginPath(); g.arc(W / 2, W / 2, W * 0.46, 0, 7); g.clip();
    for (let j = -1; j <= 1; j++) { const it = ITEM_KEYS[((idx + j) % ITEM_KEYS.length + ITEM_KEYS.length) % ITEM_KEYS.length]; drawItemIcon(g, it, W / 2, W / 2 + (fr - j) * W * 0.8, W * 0.72); }
    const gr = g.createLinearGradient(0, 0, 0, W); gr.addColorStop(0, 'rgba(20,10,50,.85)'); gr.addColorStop(0.25, 'rgba(20,10,50,0)'); gr.addColorStop(0.75, 'rgba(20,10,50,0)'); gr.addColorStop(1, 'rgba(20,10,50,.85)'); g.fillStyle = gr; g.fillRect(0, 0, W, W);
    g.restore(); hs.item = null;
  } else if (P.item) {
    drawItemIcon(g, P.item, W / 2, W / 2, W * 0.8);
    if (hs.item !== P.item) { box.classList.remove('got'); void box.offsetWidth; box.classList.add('got'); hs.item = P.item; }
  } else {
    hs.item = null;
    g.font = `900 ${W * 0.42}px "Russo One","Arial Black",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.13)'; g.fillText('?', W / 2, W * 0.53);
  }
  box.classList.toggle('empty', !spinning && !P.item);
  const n = $('#hud-itemn'); const show = P.item && P.itemN > 1 && !spinning; n.classList.toggle('on', !!show); if (show) n.textContent = 'x' + P.itemN;
}
let miniBase = null, miniFor = null, mm = null; const headImgs = {};
function headImg(ch) { let im = headImgs[ch.id]; if (!im) { im = headImgs[ch.id] = new Image(); im.src = avatar(ch, 'head'); } return im; }
function drawMinimap(G) {
  const cv = $('#hud-map'), g = cv.getContext('2d'), T = G.T, W = cv.width;
  if (miniFor !== T) { miniFor = T; miniBase = document.createElement('canvas'); miniBase.width = miniBase.height = W; mm = drawMiniBase(miniBase, T, G.theme); }
  g.clearRect(0, 0, W, W); g.drawImage(miniBase, 0, 0);
  const t = performance.now() / 1000;
  const list = G.karts.slice().sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const k of list) {
    const x = mm.ox + (k.pos.x - mm.a) * mm.s, y = mm.oy + (k.pos.z - mm.c) * mm.s; const r = k.isPlayer ? W * 0.048 : W * 0.034;
    if (k.isPlayer) { g.fillStyle = 'rgba(255,210,63,.35)'; g.beginPath(); g.arc(x, y, r * (1.5 + Math.sin(t * 6) * 0.2), 0, 7); g.fill();
      g.save(); g.translate(x, y); g.rotate(-k.heading + Math.PI); g.fillStyle = '#ffd23f'; g.strokeStyle = '#170a2c'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, r * 1.9); g.lineTo(-r * 0.6, r * 1.05); g.lineTo(r * 0.6, r * 1.05); g.closePath(); g.fill(); g.stroke(); g.restore(); }
    g.fillStyle = '#170a2c'; g.beginPath(); g.arc(x, y, r + 3, 0, 7); g.fill();
    g.fillStyle = k.isPlayer ? '#ffd23f' : '#fff'; g.beginPath(); g.arc(x, y, r + 1.2, 0, 7); g.fill();
    const im = headImg(k.ch);
    g.save(); g.beginPath(); g.arc(x, y, r - 0.5, 0, 7); g.fillStyle = k.ch.body; g.fill(); g.clip(); if (im.complete && im.naturalWidth) g.drawImage(im, x - r * 1.15, y - r * 1.15, r * 2.3, r * 2.3); g.restore();
  }
}

// ---------------- resultados ----------------
ui.results = (html, opts = {}) => {
  $$('#scr-results > .confetti').forEach(e => e.remove());
  const R = $('#results'); R.innerHTML = html;
  const scr = $('#scr-results');
  const h2 = R.querySelector('h2');
  const final = !!(opts.podium || opts.final || R.querySelector('[data-final="1"]') || (h2 && /^\s*Clasificaci[oó]n final/i.test(h2.textContent)));
  scr.classList.toggle('final', final);
  const rows = $$('#results tr');
  rows.forEach((r, i) => {
    r.style.animationDelay = (0.35 + i * 0.07) + 's';
    const dot = r.querySelector('.dot'); if (!dot) return; const nm = dot.parentElement.textContent.trim(); const ch = CHARS.find(c => c.name === nm); if (!ch) return;
    const im = document.createElement('img'); im.className = 'rav'; im.src = avatar(ch, 'head'); im.style.setProperty('--c', ch.body); dot.replaceWith(im);
    // puntos del GP: la suma sube animada
    const tds = r.querySelectorAll('td'); const plus = [...tds].find(td => /^\+\d+$/.test(td.textContent.trim())); const tot = r.querySelector('td b');
    if (plus && tot) { const to = +tot.textContent, from = to - +plus.textContent.trim().slice(1); tot.textContent = from; setTimeout(() => countUp(tot, from, to, r), 900 + i * 90); }
  });
  $$('#results button').forEach(b => b.addEventListener('focus', () => A.sfx('move')));
  const big = R.querySelector('.big'); const win = !!(big && big.classList.contains('gold'));
  const me = R.querySelector('tr.me'); const myCh = me && CHARS.find(c => me.textContent.includes(c.name));
  ui.show('scr-results');
  scr.classList.toggle('win', win);
  if (win) { const cf = document.createElement('div'); cf.className = 'confetti'; const cols = ['#ffd23f', '#ff3b4e', '#3ce0ff', '#5bff8a', '#c64bff', '#fff']; for (let i = 0; i < 46; i++) { const p = document.createElement('i'); p.className = 'cf'; p.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-duration:${2.5 + Math.random() * 2.5}s;animation-delay:${-Math.random() * 4}s;transform:rotate(${Math.random() * 360}deg)`; cf.appendChild(p); } scr.appendChild(cf); }
  const pd = $('#podium3d'); pd.className = ''; pd.dataset.label = '';
  let ok = false;
  if (final && cfg && cfg.gpPts) {
    const st = CHARS.map((c, i) => ({ c, p: cfg.gpPts[i] })).sort((a, b) => b.p - a.p);
    pd.classList.add('on', 'pod'); requestAnimationFrame(() => { if (!preview.podium(pd, st.slice(0, 3).map(x => x.c))) pd.classList.remove('on'); });
    ok = true; if (A.ctx) A.sfx('finish');
  } else if (myCh) {
    pd.classList.add('on', 'hero'); pd.dataset.label = myCh.name; pd.style.setProperty('--pc', myCh.body);
    const myPl = parseInt(me.querySelector('td').textContent, 10) || (win ? 1 : 8);
    requestAnimationFrame(() => { if (!preview.hero(pd, myCh, myPl)) pd.classList.remove('on'); }); ok = true;
  }
  scr.classList.toggle('split', ok);
  if (A.ctx) Music.results(win || final);
};
function countUp(el, from, to, row) {
  const t0 = performance.now(), dur = 700;
  const f = now => { const u = Math.min(1, (now - t0) / dur); el.textContent = Math.round(from + (to - from) * u); if (u < 1) requestAnimationFrame(f); else { row.classList.add('pts'); } };
  if (A.ctx && row.classList.contains('me')) A.sfx('move');
  requestAnimationFrame(f);
}
ui.gpFinal = (html, opts) => ui.results(html, Object.assign({ podium: true }, opts));
