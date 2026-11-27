// =====================================================================
// main.js — ORQUESTACIÓN: estados, bucle, cámara, carrera (propiedad: integrador)
// =====================================================================
import * as THREE from 'three';
import { CHARS, TRACKS, THEMES, CC, LAPS, POINTS, BASE_MAX, clamp, lerp, wrapA, rand, fmtTime } from './config.js';
import { buildTrackData } from './track.js';
import { buildTrackArt } from './trackArt.js';
import { buildProps } from './props.js';
import { createKartModel } from './kart.js';
import { createRenderer } from './renderer.js';
import { FX } from './fx.js';
import { Items } from './items.js';
import { makeProjectile, makeTrap, makeShield, makeStarAura } from './itemsArt.js';
import { aiControl } from './ai.js';
import { createKart, stepKart, collideKarts } from './physics.js';
import { poll } from './input.js';
import { A, Music } from './audio.js';
import ui, { isTouch } from './ui.js';
import { Net, mountLobby, renderLobby, clearNetObjects } from './net.js';

const R = createRenderer(document.getElementById('app'));
const fx = new FX(R.scene, R.camera);
const cfg = { mode: 'gp', char: 0, cc: 1, track: 0, gpRace: 0, gpPts: null };
const cache = {};
let world = null, G = null, menuT = 0;
window.__game = () => G; // depuración / pruebas automáticas
window.__cfg = cfg;
window.__sim = (sec) => { const n = Math.round(sec * 60); for (let i = 0; i < n && G && !G.resultsShown; i++) step(1 / 60); return G && { t: G.time, state: G.state }; };
window.__start = (i, mode = 'race', cc = 2) => { cfg.mode = mode; cfg.cc = cc; if (mode === 'gp') { cfg.gpRace = i; cfg.gpPts = new Array(8).fill(0); } startRace(i); };

function loadTrack(i) {
  if (cache[i]) return cache[i];
  const def = TRACKS[i], theme = THEMES[def.theme];
  const T = buildTrackData(def); T.grip = theme.grip;
  const art = buildTrackArt(T, theme, R);
  const props = buildProps(T, theme, R);
  return (cache[i] = { def, theme, T, art, props });
}
// Rendimiento: en calidad media/baja el decorado no proyecta sombras (la pasada de sombras
// redibuja todos los árboles/edificios instanciados y es lo más caro en GPU integrada).
function applyShadowPolicy() {
  if (!world) return; const hi = R.quality === 'high';
  world.traverse(o => { if (!o.isMesh && !o.isInstancedMesh) return; if (o.userData._cs === undefined) o.userData._cs = o.castShadow; o.castShadow = o.userData._cs && (hi || o.userData._kart === true); });
}
R.onQuality = () => applyShadowPolicy();
// Precompilar shaders para evitar tirones la primera vez que aparece un objeto/efecto.
function prewarm() {
  try {
    const tmp = new THREE.Group(), P = G ? G.player.pos : new THREE.Vector3();
    for (const v of [makeProjectile('g'), makeProjectile('r'), makeTrap(), makeShield(), makeStarAura()]) { v.group.position.set(P.x, P.y - 50, P.z); tmp.add(v.group); }
    R.scene.add(tmp);
    for (const t of ['explosion', 'boxBreak', 'shockwave', 'zap', 'miniturbo', 'confetti', 'landing', 'padBoost']) fx.emit(t, new THREE.Vector3(P.x, P.y - 50, P.z), { level: 3, color: '#ffffff' });
    R.renderer.compile(R.scene, R.camera);
    R.scene.remove(tmp); fx.clear();
  } catch (e) { console.warn('prewarm', e); }
}
function setWorld(L) {
  if (world) R.scene.remove(world);
  world = new THREE.Group(); world.add(L.art.group, L.props.group); R.scene.add(world);
  R.setTheme(L.theme, L.T);
  applyShadowPolicy();
}

function startRace(i, online = null) {
  if (G) endRace();
  const L = loadTrack(i); setWorld(L);
  const T = L.T, tt = cfg.mode === 'tt' && !online;
  const karts = [];
  if (online) { // asientos decididos por el anfitrión: [peer|'', personaje]
    cfg.cc = online.cc; const myPeer = online.seats[online.mySeat][0];
    online.seats.forEach(([peer, ci], s) => {
      const isP = s === online.mySeat; const k = createKart(CHARS[ci], ci, s, T, isP);
      k.netKey = peer || ('a' + s); k.nick = peer ? (Net.peers().find(p => p.peer === peer)?.presence.nick || CHARS[ci].name) : null;
      if (!isP && (peer || !online.isHost)) k.remote = true;
      karts.push(k);
    });
  } else {
    const others = CHARS.map((c, j) => j).filter(j => j !== cfg.char).sort(() => Math.random() - 0.5);
    const n = tt ? 1 : 8;
    for (let s = 0; s < n; s++) { const isP = tt || s === n - 1; const ci = isP ? cfg.char : others[s]; karts.push(createKart(CHARS[ci], ci, tt ? 0 : s, T, isP)); }
  }
  const player = karts.find(k => k.isPlayer);
  if (tt) { player.item = 'turbo3'; player.itemN = 3; }
  const models = karts.map(k => { const m = createKartModel(k.ch); m.group.traverse(o => { o.userData._kart = true; }); world.add(m.group); m.update(k, 0, 0); return m; });
  fx.clear();
  G = { cfg, T, def: L.def, theme: L.theme, art: L.art, props: L.props, karts, models, player, order: karts.slice(), time: 0, count: 5.6, lastCount: 4, state: 'count',
    tt, cc: cfg.cc, trackIdx: i, scene: world, fx, flash: 0, finT: 0, paused: false, finalShown: false, resultsShown: false,
    cam: { yaw: player.heading, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 56, shake: 0, intro: 2.0 },
    sfx: (name, pos, always) => { if (always || !pos || pos.distanceTo(player.pos) < 45) A.sfx(name); },
    online, net: online ? Net : null, netHost: !!(online && online.isHost), netHostPeer: online && online.hostPeer, netRid: online && online.rid,
  };
  if (tt) for (const b of T.boxes) b.disabled = true;
  G.items = new Items(G);
  if (tt) for (const b of G.items.boxes) { b.t = 1e9; b.v.group.visible = false; }
  placeCamera(true);
  applyShadowPolicy(); prewarm(); R.racing = true;
  A.init(); A.engineStart(); Music.start(L.def.music.root, L.def.music.tempo, L.def.seed);
  ui.setRacing(false); ui.show(null);
}
function endRace() { R.racing = false; if (!G) return; clearNetObjects(world); G.items.dispose(); for (const m of G.models) { world.remove(m.group); m.dispose(); } G = null; }

// ---------------- cámara ----------------
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
function placeCamera(snap, dt = 1 / 60) {
  const P = G.player, c = G.cam;
  const targetYaw = P.heading + (P.drift ? P.drift * -0.18 : 0);
  c.yaw = snap ? targetYaw : c.yaw + wrapA(targetYaw - c.yaw) * Math.min(1, dt * (P.spinT > 0 ? 1.5 : 5));
  const boost = P.boostT > 0 ? 1 : 0, spd = clamp(Math.abs(P.s) / BASE_MAX, 0, 1.4);
  const dist = 4.2 + spd * 0.5 + boost * 0.6, height = 1.7 + spd * 0.15;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  _v.set(P.pos.x - fx * dist, P.pos.y + height, P.pos.z - fz * dist);
  if (c.intro > 0 && G.state === 'count') { // vuelo de presentación
    const a = c.intro / 2.0; const ang = c.yaw + a * 2.4; const r = dist + a * 16;
    _v.set(P.pos.x - Math.sin(ang) * r, P.pos.y + height + a * 9, P.pos.z - Math.cos(ang) * r);
  }
  if (G.state === 'done') { // cámara orbital de meta
    const r = 5.2; let best = null;
    for (let tries = 0; tries < 8; tries++) { // evitar que un rival tape la vista
      const ang = c.yaw + Math.PI + G.finT * 0.45 + (c.orbOff || 0) + tries * 0.8, h = 3.4 + tries * 0.35;
      _v.set(P.pos.x + Math.sin(ang) * r, P.pos.y + h, P.pos.z + Math.cos(ang) * r);
      let blocked = false;
      for (const o of G.karts) { if (o === P) continue; const ax = P.pos.x - _v.x, az = P.pos.z - _v.z, L2 = ax * ax + az * az; const t = clamp(((o.pos.x - _v.x) * ax + (o.pos.z - _v.z) * az) / L2, 0, 1); const dx = _v.x + ax * t - o.pos.x, dz = _v.z + az * t - o.pos.z; if (t < 0.9 && dx * dx + dz * dz < 1.5 * 1.5) { blocked = true; break; } }
      if (!blocked) { if (tries) c.orbOff = (c.orbOff || 0) + tries * 0.8; best = 1; break; }
    }
  }
  const gs = G.T.surfaceAt(_v.x, _v.z, P.idx); if (_v.y < gs.h + 1.0) _v.y = gs.h + 1.0;
  if (snap) c.pos.copy(_v); else c.pos.lerp(_v, Math.min(1, dt * 10));
  c.sway = lerp(c.sway || 0, P.drift ? P.drift * 0.9 : 0, Math.min(1, dt * 3));
  if (G.state === 'done') _w.set(P.pos.x, P.pos.y + 0.9, P.pos.z);
  else _w.set(P.pos.x + Math.sin(P.heading) * 5 - Math.cos(P.heading) * c.sway, P.pos.y + 0.95, P.pos.z + Math.cos(P.heading) * 5 + Math.sin(P.heading) * c.sway);
  if (snap) c.look.copy(_w); else c.look.lerp(_w, Math.min(1, dt * 12));
  const vmax = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(45)) / R.camera.aspect) * 180 / Math.PI; // limita el FOV horizontal a ~90°
  c.fov = lerp(c.fov, Math.min(54 + spd * 4 + boost * 6, Math.max(vmax, 42)), Math.min(1, dt * 4));
  R.camera.position.copy(c.pos);
  if (c.shake > 0) { c.shake -= dt; R.camera.position.x += (Math.random() - 0.5) * c.shake; R.camera.position.y += (Math.random() - 0.5) * c.shake; }
  R.camera.lookAt(c.look); if (G.state !== 'done') R.camera.rotateZ(-(c.sway || 0) * 0.035); R.camera.fov = c.fov; R.camera.updateProjectionMatrix();
  R.setSpeedFX(clamp((spd - 0.8) * 2 + boost * 0.6, 0, 1));
}

// ---------------- simulación ----------------
const ZERO = { up: 0, down: 0, steer: 0, drift: false, driftPressed: false, item: 0 };
let inp = { ...ZERO };
const DRIFT_COL = ['#dfe8ff', '#3fa9ff', '#ff9a1a', '#d46bff'];
function step(dt) {
  const T = G.T, P = G.player;
  if (G.state === 'count') {
    G.count -= dt; const wasIntro = G.cam.intro > 0; G.cam.intro = Math.max(0, G.cam.intro - dt); if (wasIntro && G.cam.intro <= 0) ui.setRacing(true);
    const c = Math.ceil(G.count - 0.6);
    if (c !== G.lastCount && c >= 1 && c <= 3) { G.lastCount = c; A.sfx('count'); }
    if (inp.up) { if (P.startHeld === 0 && G.count > 1.9) P.early = true; P.startHeld += dt; } else { P.startHeld = 0; P.early = false; }
    if (G.count <= 0.6) {
      G.state = 'race'; A.sfx('go'); ui.message('¡YA!', '#5bff6a', 1);
      for (const k of G.karts) if (k.isPlayer ? (k.startHeld > 0.08 && !k.early) : Math.random() < 0.3 + G.cc * 0.15) { k.boostT = 1.1; k.boostPow = 1.4; if (k.isPlayer) A.sfx('boost'); }
    }
  } else G.time += dt;
  const racing = G.state === 'race' || G.state === 'done';
  if (G.online) Net.apply(G, dt);
  for (const k of G.karts) {
    if (k.remote) continue;
    let ctl = ZERO;
    if (racing) ctl = (k.isPlayer && !k.finished && !window.__autopilot) ? { ...inp, item: inp.itemPressed, itemBack: inp.down } : aiControl(k, G, dt);
    let maxMul = 1;
    if (!k.isPlayer || k.finished) {
      maxMul = CC[G.cc].ai * k.ai.skill;
      if (!G.tt && !P.finished) { const d = P.prog - k.prog, q = T.N * 0.22; maxMul *= d < 0 ? 1 - clamp(-d / q, 0, 1) * 0.1 : 1 + clamp(d / q, 0, 1) * 0.09; }
    }
    stepKart(k, ctl, T, dt, { cc: G.cc, maxMul });
    if (ctl.item && racing) G.items.use(k, ctl.itemBack);
    // vueltas
    const lap = Math.floor(k.prog / T.N) + 1;
    if (lap > k.lap && lap >= 1) {
      if (k.lap >= 1) { k.lapTimes.push(G.time - k.lastLapT); k.lastLapT = G.time; }
      k.lap = lap;
      if (k.lap > LAPS && !k.finished) { k.finished = true; k.ftime = G.time; if (k.isPlayer) { G.state = 'done'; G.finT = 0; if (ui.finish) ui.finish(); ui.message('¡META!', '#ffd23f', 3.5); A.sfx('finish'); fx.emit('confetti', k.pos, {}); } }
      else if (k.isPlayer && k.lap === LAPS && !G.finalShown) { G.finalShown = true; ui.message('¡VUELTA FINAL!', '#ffd23f', 2); A.sfx('final'); }
      else if (k.isPlayer && k.lap > 1) { ui.message('Vuelta ' + k.lap, '#fff', 1.2); A.sfx('lap'); }
    }
    if (k.isPlayer) { const al = k.vel.x * T.tx[k.idx] + k.vel.z * T.tz[k.idx]; k.wrongT = al < -3 && G.state === 'race' ? k.wrongT + dt : 0; }
    if ((!k.isPlayer || k.finished) && racing) { if (Math.abs(k.s) < 2 && k.spinT <= 0) k.stuckT += dt; else k.stuckT = 0; if (k.stuckT > 1.8) { k.heading = T.heading[k.idx]; k.s = 8; k.stuckT = 0; } }
  }
  const _rp = G.online ? G.karts.filter(k => k.remote).map(k => [k, k.pos.clone()]) : null;
  collideKarts(G.karts);
  if (_rp) for (const [k, p] of _rp) k.pos.copy(p); // los fantasmas no se mueven por choques locales
  G.items.update(dt, G.time);
  const sorted = G.karts.slice().sort((a, b) => a.finished && b.finished ? a.ftime - b.ftime : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog);
  sorted.forEach((k, i) => k.place = i + 1); G.order = sorted;
  // eventos → sonido / efectos
  for (const k of G.karts) {
    const near = k.isPlayer || k.pos.distanceTo(P.pos) < 40;
    for (const e of k.events) {
      if (k.isPlayer) {
        if (e === 'hop') A.sfx('hop'); else if (e.startsWith('miniturbo')) A.sfx('mini' + e.slice(-1)); else if (e === 'pad') A.sfx('boost');
        else if (e === 'wall' || e === 'bump' || e === 'kartBump') { A.sfx('bump'); G.cam.shake = 0.25; } else if (e === 'hit') { A.sfx('hit'); G.cam.shake = 0.5; }
        else if (e === 'bigLand') { A.sfx('land'); G.cam.shake = 0.3; } else if (e === 'land') A.sfx('land'); else if (e === 'trick') A.sfx('trick'); else if (e === 'trickBoost') A.sfx('boost');
        else if (e === 'shieldPop') A.sfx('shield');
      }
      if (near) {
        if (e.startsWith('miniturbo')) fx.emit('miniturbo', k.pos, { level: +e.slice(-1) });
        else if (e === 'bigLand' || e === 'land') fx.emit('landing', k.pos, { power: e === 'bigLand' ? 1 : 0.4 });
        else if (e === 'wall') fx.emit('sparkHit', k.pos, {});
        else if (e === 'pad') fx.emit('padBoost', k.pos, {});
        else if (e === 'hit') fx.emit('explosion', k.pos, { color: '#ffdd55' });
      }
    }
    k.events.length = 0;
  }
  if (G.state === 'done') { G.finT += dt; if (G.finT > 3.5 && !G.resultsShown) { G.resultsShown = true; showResults(); } }
  if (G.flash > 0) G.flash -= dt;
}

const _back = new THREE.Vector3(), _right = new THREE.Vector3(), _p = new THREE.Vector3(), _dir = new THREE.Vector3();
function emitKartFX(k, dt) {
  const fxv = Math.sin(k.heading), fzv = Math.cos(k.heading);
  _back.set(-fxv, 0, -fzv); _right.set(-fzv, 0, fxv);
  if (k.drift && k.grounded) {
    for (const s of [-1, 1]) { _p.copy(k.pos).addScaledVector(_back, 0.75).addScaledVector(_right, s * 0.62); _p.y += 0.12; fx.emit('driftSpark', _p, { color: DRIFT_COL[k.driftLvl], level: k.driftLvl, dir: _back }); }
    if (Math.random() < 0.18) fx.emit('smoke', _p, {});
  }
  if (k.boostT > 0) { _p.copy(k.pos).addScaledVector(_back, 1.05); _p.y += 0.55; fx.emit('boostFlame', _p, { dir: _back, power: k.boostPow }); }
  if (k.surf === 'off' && k.grounded && Math.abs(k.s) > 6 && Math.random() < 0.6) { _p.copy(k.pos).addScaledVector(_back, 0.8); fx.emit('dust', _p, { color: G.theme.off }); }
  if (k.starT > 0) fx.emit('starTrail', k.pos, {});
}

function showResults() {
  const T = G.T; A.engineSet(0, 0, 0);
  for (const k of G.karts) if (!k.finished) { const rem = (LAPS * T.N - k.prog) * 2; k.ftime = G.time + rem / (BASE_MAX * CC[G.cc].mul * 0.85); k.est = true; }
  const order = G.karts.slice().sort((a, b) => a.ftime - b.ftime);
  let html;
  if (G.online) {
    const pp = order.indexOf(G.player) + 1; const nm = k => (k.nick ? k.nick.replace(/[&<>"']/g, '') + ' · ' : '') + k.ch.name;
    html = `<h2>Online · ${G.def.name}</h2><div class="big ${pp <= 3 ? 'gold' : ''}">${pp}º puesto</div><table>` + order.map((k, i) => `<tr class="${k.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${k.ch.body}"></span>${nm(k)}</td><td>${k.est ? '~' : ''}${fmtTime(k.ftime)}</td></tr>`).join('') + '</table><div class="row"><button class="primary" data-act="lobby">Volver a la sala ▶</button></div>';
    ui.results(html); ui.setRacing(false); document.querySelectorAll('#results [data-act]').forEach(b => b.onclick = () => H[b.dataset.act]()); return;
  }
  if (G.tt) {
    const P = G.player; let best = null; try { best = +localStorage.getItem('dt3_best_' + G.trackIdx) || null; } catch (e) { }
    const rec = !best || P.ftime < best; if (rec) try { localStorage.setItem('dt3_best_' + G.trackIdx, P.ftime); } catch (e) { }
    html = `<h2>${rec ? '¡NUEVO RÉCORD!' : 'Contrarreloj'}</h2><div class="big">${fmtTime(P.ftime)}</div><table>${P.lapTimes.map((t, i) => `<tr><td>Vuelta ${i + 1}</td><td>${fmtTime(t)}</td></tr>`).join('')}</table><div class="row"><button class="primary" data-act="retry">Reintentar</button><button data-act="quit">Menú</button></div>`;
  } else {
    const gp = cfg.mode === 'gp'; if (gp) order.forEach((k, i) => cfg.gpPts[k.ci] += POINTS[i]);
    const pp = order.indexOf(G.player) + 1;
    html = `<h2>${gp ? `Carrera ${cfg.gpRace + 1}/4 · ` : ''}${G.def.name}</h2><div class="big ${pp <= 3 ? 'gold' : ''}">${pp}º puesto</div><table>` +
      order.map((k, i) => `<tr class="${k.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${k.ch.body}"></span>${k.ch.name}</td><td>${k.est ? '~' : ''}${fmtTime(k.ftime)}</td>${gp ? `<td>+${POINTS[i]}</td><td><b>${cfg.gpPts[k.ci]}</b></td>` : ''}</tr>`).join('') + '</table><div class="row">' +
      (gp && cfg.gpRace < 3 ? '<button class="primary" data-act="next">Siguiente carrera ▶</button>' : gp ? '<button class="primary" data-act="final">Ver clasificación ▶</button>' : '<button class="primary" data-act="retry">Revancha</button>') + '<button data-act="quit">Menú</button></div>';
  }
  ui.results(html); ui.setRacing(false);
  document.querySelectorAll('#results [data-act]').forEach(b => b.onclick = () => H[b.dataset.act]());
}
function gpFinal() {
  const st = CHARS.map((c, i) => ({ c, i, p: cfg.gpPts[i] })).sort((a, b) => b.p - a.p); const me = st.findIndex(x => x.i === cfg.char) + 1;
  ui.results(`<h2>Clasificación final · ${CC[cfg.cc].name}</h2><div class="big ${me <= 3 ? 'gold' : ''}">${me === 1 ? '¡CAMPEÓN!' : me + 'º puesto'}</div><table>${st.map((x, i) => `<tr class="${x.i === cfg.char ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${x.c.body}"></span>${x.c.name}</td><td><b>${x.p}</b> pts</td></tr>`).join('')}</table><div class="row"><button class="primary" data-act="quit">Volver al menú</button></div>`, { podium: true });
  document.querySelectorAll('#results [data-act]').forEach(b => b.onclick = () => H[b.dataset.act]());
}

const H = {
  mode(m) { cfg.mode = m; A.init(); A.sfx('select'); if (!Music.timer) Music.start(64, 120, 7); ui.buildCharSelect(); ui.show('scr-char'); },
  charNext() { A.sfx('select'); if (cfg.mode === 'online') { ui.show('scr-online'); renderLobby(); return; } if (cfg.mode === 'gp') { cfg.gpRace = 0; cfg.gpPts = new Array(8).fill(0); startRace(0); } else { ui.buildTrackSelect(i => { cfg.track = i; startRace(i); }); ui.show('scr-track'); } },
  next() { cfg.gpRace++; startRace(cfg.gpRace); },
  retry() { startRace(G ? G.trackIdx : cfg.track); },
  final: gpFinal,
  lobby() { endRace(); Net.backToLobby(); Music.stop(); A.engineStop(); ui.setRacing(false); ui.show('scr-online'); renderLobby(); },
  quit() { if (G && G.online) { H.lobby(); return; } endRace(); Music.stop(); A.engineStop(); ui.setRacing(false); ui.show('scr-title'); },
  resume() { togglePause(); }, restart() { if (G.online) { togglePause(); return; } const i = G.trackIdx; startRace(i); },
  mute() { A.init(); return A.toggleMute(); }, select() { A.init(); A.sfx('select'); }, unlockAudio() { A.init(); },
};
function togglePause() { if (!G || G.resultsShown) return; if (G.online) { G.ovl = !G.ovl; ui.show(G.ovl ? 'scr-pause' : null); return; } G.paused = !G.paused; ui.show(G.paused ? 'scr-pause' : null); if (G.paused) { Music.stop(); A.engineSet(0, 0, 0); } else Music.start(G.def.music.root, G.def.music.tempo, G.def.seed); }
ui.init(H, cfg);
mountLobby(cfg, { back: () => ui.show('scr-title') });
Net.onStart = o => { A.init(); startRace(o.track, o); };
Net.init(); window.__net = Net;
// Selector de calidad gráfica (pausa)
(() => { const host = document.querySelector('#scr-pause .btns') || document.querySelector('#scr-pause'); if (!host) return;
  const row = document.createElement('div'); row.id = 'gfx-q'; row.style.cssText = 'display:flex;gap:8px;justify-content:center;align-items:center;margin-top:8px;font-size:14px';
  row.innerHTML = '<span>Gráficos:</span>' + [['low', 'Rápido'], ['medium', 'Equilibrado'], ['high', 'Calidad']].map(([q, n]) => `<button data-q="${q}" style="padding:6px 12px;font-size:14px">${n}</button>`).join('');
  host.appendChild(row);
  const mark = () => row.querySelectorAll('button').forEach(b => b.style.outline = b.dataset.q === R.quality ? '3px solid #ffd23f' : 'none');
  row.querySelectorAll('button').forEach(b => b.onclick = () => { R.setManualQuality(b.dataset.q); try { localStorage.setItem('dt3_q', b.dataset.q); } catch (e) { } mark(); });
  try { const q = localStorage.getItem('dt3_q'); if (q && !new URLSearchParams(location.search).get('q')) R.setManualQuality(q); } catch (e) { }
  new MutationObserver(mark).observe(document.getElementById('scr-pause'), { attributes: true }); mark();
})();

// ---------------- bucle ----------------
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  inp = poll();
  if (inp.pausePressed) togglePause();
  if (G && !G.paused) {
    acc += dt; let n = 0;
    while (acc >= 1 / 60 && n < 5) { step(1 / 60); acc -= 1 / 60; n++; inp.driftPressed = false; inp.itemPressed = false; }
    if (n >= 5) acc = 0;
    for (let i = 0; i < G.karts.length; i++) { const k = G.karts[i]; G.models[i].update(k, dt, G.time, k.pos.distanceTo(R.camera.position)); if (k.isPlayer || k.pos.distanceTo(G.player.pos) < 60) emitKartFX(k, dt); }
    placeCamera(false, dt);
    if (G.online) Net.send(G, now);
    R.follow(G.player.pos);
    A.engineSet(clamp(Math.abs(G.player.s) / BASE_MAX, 0, 1.4), G.player.drift !== 0 && G.player.grounded, G.player.boostT > 0);
    ui.hud(G, dt);
  } else if (!G) { // fondo del menú: vuelo sobre la pista
    menuT += dt; const L = loadTrack(0); if (!world || world.children[0] !== L.art.group) setWorld(L);
    const T = L.T, i = Math.floor(menuT * 5) % T.N, p = T.pointAt(i, 0), q = T.pointAt(i + 14, 0), sd = T.hw + 9;
    R.camera.position.set(p.x + T.rx[i] * sd, p.y + 5.5, p.z + T.rz[i] * sd); R.camera.lookAt(q.x, q.y + 1.5, q.z); R.camera.fov = 55; R.camera.updateProjectionMatrix(); R.follow(q);
  }
  if (G || true) { const t = G ? G.time : menuT; const L = G ? G : null; if (L) { L.art.update(dt, t, R.camera); L.props.update(dt, t, R.camera); } fx.update(dt, t); }
  if (!window.__norender) R.render(dt);
  requestAnimationFrame(frame);
}
document.body.addEventListener('pointerdown', () => A.init(), { once: true });
// Indicador de rendimiento: tecla F
const fpsEl = document.createElement('div'); fpsEl.style.cssText = 'position:fixed;left:8px;top:50%;z-index:60;font:12px monospace;color:#fff;background:rgba(0,0,0,.6);padding:4px 6px;border-radius:4px;display:none;pointer-events:none';
document.body.appendChild(fpsEl);
addEventListener('keydown', e => { if (e.code === 'KeyF') fpsEl.style.display = fpsEl.style.display === 'none' ? 'block' : 'none'; });
setInterval(() => { if (fpsEl.style.display !== 'none' && R.stats) { const s = R.stats(); fpsEl.textContent = `${s.fps} fps · ${s.quality} · px ${(+s.pixelRatio).toFixed(2)} · ${s.calls} calls · ${(s.tris / 1000).toFixed(0)}k tris`; } }, 500);
document.getElementById('loading')?.remove();
ui.show('scr-title');
requestAnimationFrame(frame);
