// =====================================================================
// net.js — MULTIJUGADOR ONLINE (capacidad `room` de la página: presencia en tiempo real)
//
// Modelo: cada jugador es autoritativo sobre SU kart y sus objetos; los publica en su
// presencia ~20 veces/s. El anfitrión (el primero que entró en la sala) elige circuito,
// arranca la carrera y simula los karts de la IA, que también publica.
// Los golpes a otros se envían como entradas `hit` en la presencia del que dispara; cada
// víctima los aplica a su kart (deduplicando por id). Las manchas de aceite las comprueba
// la víctima y avisa al dueño con `rm` para que la retire.
//
// Presencia (claves cortas, < 4 KiB):
//   nick, ci, t (ms de entrada), ph ('lobby'|'race'), rid (id de la carrera que corre)
//   anfitrión: cfg {tr, cc, ai}, race {id, tr, cc, seats:[[peer|'', ci], ...]}
//   en carrera: s (estado del kart), a (estados IA, sólo anfitrión), pr (proyectiles),
//               tp (manchas), hit [[clave, tipo, id]], rm [[peerDueño, idMancha]]
// =====================================================================
import * as THREE from 'three';
import { CHARS, TRACKS, CC, clamp, lerp, wrapA } from './config.js';
import { makeProjectile, makeTrap } from './itemsArt.js';
import { hitKart } from './physics.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = v => Math.round(v * 100) / 100;

export const Net = {
  room: null, r: null, code: '', joinT: 0, ready: false, lastRid: null, onStart: null, onLeaveRace: null,
  hitSeq: 0, hits: [], rms: [], seenHits: new Set(), sendT: 0, ghosts: new Map(), remoteTraps: new Map(), removedTraps: new Set(),

  async init() {
    try { if (window.claude && window.claude.use) this.room = await window.claude.use('room'); } catch (e) { this.room = null; }
    // Fuera de claude.ai (p.ej. alojado en Render): relé propio por WebSocket en /ws
    if (!this.room && /^https?:$/.test(location.protocol) && !/claude\.ai$|claudeusercontent|claude\.site/.test(location.hostname) && !window.__noWsRoom) { this.room = wsRoomFactory(); this.transport = 'ws'; }
    this.ready = true; renderLobby(); return this.room;
  },
  inRoom() { return !!this.r; },
  peers() { return this.r ? this.r.peers().filter(p => p.kind === 'viewer' && p.presence && p.presence.t) : []; },
  humans() { return this.peers().slice().sort((a, b) => (a.presence.t - b.presence.t) || (a.peer < b.peer ? -1 : 1)).slice(0, 8); },
  host() { return this.humans()[0] || null; },
  isHost() { const h = this.host(); return !!(h && h.isMe && h.sameTab); },
  me() { return this.peers().find(p => p.isMe && p.sameTab) || null; },
  async join(code, nick, ci) {
    if (!this.room) throw new Error('sin sala');
    code = String(code).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    if (!code) throw new Error('código vacío');
    if (this.r) await this.leave();
    this.r = await this.room.join('dt-' + code); this.code = code; this.joinT = Date.now();
    await this.r.presence({ nick: String(nick || 'Piloto').slice(0, 16), ci, t: this.joinT, ph: 'lobby', cfg: { tr: 0, cc: 1, ai: true } });
    this.r.onPeers(() => { renderLobby(); this.checkStart(); }, () => { this.r = null; renderLobby(); });
    renderLobby();
  },
  async leave() { if (this.r) { try { await this.r.leave(); } catch (e) { } } this.r = null; this.code = ''; renderLobby(); },
  setMe(patch) { if (this.r) this.r.presence(patch).catch(() => { }); },
  // ---- arranque de carrera (anfitrión) ----
  startRace() {
    if (!this.isHost()) return;
    const me = this.me(), cfg = me.presence.cfg || { tr: 0, cc: 1, ai: true };
    const hum = this.humans(); const seats = hum.map(p => [p.peer, clamp(p.presence.ci | 0, 0, CHARS.length - 1)]);
    if (cfg.ai) { const used = new Set(seats.map(s => s[1])); const free = CHARS.map((c, i) => i).filter(i => !used.has(i)); while (seats.length < 8) seats.push(['', free.length ? free.splice((Math.random() * free.length) | 0, 1)[0] : (Math.random() * CHARS.length) | 0]); }
    this.setMe({ race: { id: Date.now().toString(36), tr: cfg.tr, cc: cfg.cc, seats } });
  },
  checkStart() {
    const h = this.host(); if (!h || !h.presence.race) return;
    const race = h.presence.race; if (race.id === this.lastRid) return;
    const me = this.me(); if (!me || me.presence.ph !== 'lobby') return;
    const mySeat = race.seats.findIndex(s => s[0] === me.peer); if (mySeat < 0) return; // entró tarde: espera a la próxima
    this.lastRid = race.id;
    this.hits = []; this.rms = []; this.seenHits.clear(); this.removedTraps.clear(); this.remoteTraps.clear(); this.ghosts.clear();
    this.setMe({ ph: 'race', rid: race.id, s: null, a: null, pr: [], tp: [], hit: [], rm: [] });
    if (this.onStart) this.onStart({ track: clamp(race.tr | 0, 0, TRACKS.length - 1), cc: clamp(race.cc | 0, 0, 2), seats: race.seats, mySeat, hostPeer: h.peer, isHost: h.isMe && h.sameTab, rid: race.id });
  },
  backToLobby() { this.setMe({ ph: 'lobby', s: null, a: null, pr: [], tp: [], hit: [], rm: [] }); renderLobby(); },

  // ---- en carrera ----
  sendHit(k, kind) { const id = ++this.hitSeq; this.hits.push([k.netKey, kind, id]); if (this.hits.length > 8) this.hits.shift(); },
  packKart(k) {
    const f = (k.grounded ? 1 : 0) | (k.drift > 0 ? 2 : 0) | (k.drift < 0 ? 4 : 0) | (k.finished ? 8 : 0) | (k.hitFlash > 0 ? 16 : 0) | (k.trickT > 0 ? 32 : 0) | (k.surf === 'off' ? 64 : 0);
    return [r2(k.pos.x), r2(k.pos.y), r2(k.pos.z), Math.round(k.heading * 1000) / 1000, r2(k.vel.x), r2(k.vel.z), r2(k.vel.y), r2(k.s), f, k.driftLvl | 0,
      Math.round(k.prog), r2(k.ftime || 0), r2(Math.max(0, k.starT)), r2(Math.max(0, k.shield)), r2(Math.max(0, k.boostT)), r2(k.spinA || 0), r2(k.boostPow || 1.4), r2(k.steerVis || 0)];
  },
  send(G, now) {
    if (!this.r || now - this.sendT < 50) return; this.sendT = now;
    const P = G.player, it = G.items;
    const patch = { s: this.packKart(P), hit: this.hits, rm: this.rms,
      pr: it.proj.filter(p => !p.remoteGhost).slice(0, 10).map(p => [p.type, r2(p.x), r2(p.y), r2(p.z), p.id]),
      tp: it.traps.slice(-12).map(t => [r2(t.x), r2(t.z), t.id]) };
    if (G.netHost) patch.a = G.karts.map((k, i) => (k.ai && !k.remote && !k.isPlayer) ? [i, ...this.packKart(k)] : null).filter(Boolean);
    this.setMe(patch);
  },
  // aplica a los karts remotos la presencia recibida; golpes; objetos remotos
  apply(G, dt) {
    if (!this.r) return;
    const T = G.T, byPeer = new Map(this.peers().map(p => [p.peer, p]));
    const host = byPeer.get(G.netHostPeer);
    for (const k of G.karts) {
      if (!k.remote) continue;
      let st = null;
      if (k.netKey[0] === 'a') { const arr = host && host.presence.a; if (arr) { const e = arr.find(x => x[0] === +k.netKey.slice(1)); if (e) st = e.slice(1); } }
      else { const p = byPeer.get(k.netKey); st = p && p.presence.ph === 'race' && p.presence.rid === G.netRid ? p.presence.s : null; if (!p) k.netGone = true; }
      ghostStep(k, st, T, dt);
    }
    // golpes dirigidos a mí (o a la IA si soy anfitrión)
    for (const p of byPeer.values()) {
      if (p.isMe && p.sameTab) continue; const hl = p.presence.hit; if (!Array.isArray(hl)) continue;
      for (const h of hl) {
        if (!Array.isArray(h)) continue; const key = p.peer + ':' + h[2]; if (this.seenHits.has(key)) continue; this.seenHits.add(key);
        const tgt = G.karts.find(k => !k.remote && k.netKey === h[0]); if (!tgt) continue;
        const kind = ['g', 'r', 'rayo', 'star', 'aceite'].includes(h[1]) ? h[1] : 'g';
        if (hitKart(tgt, kind)) { if (kind === 'rayo') tgt.shrinkT = 1.5; if (tgt.isPlayer) G.sfx('hit', tgt.pos, true); }
      }
      // manchas mías que otro pisó
      const rm = p.presence.rm; if (Array.isArray(rm)) for (const [owner, id] of rm) { const me = this.me(); if (me && owner === me.peer) { const m = G.items.traps.findIndex(t => t.id === id); if (m >= 0) G.items.removeTrap(m); } }
    }
    syncRemoteObjects(G, byPeer, dt);
  },
};

// ---------- transporte WebSocket (misma interfaz mínima que la capacidad `room`) ----------
function wsRoomFactory() {
  return {
    join(name) {
      return new Promise((resolve, reject) => {
        let ws; try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { reject(e); return; }
        let me = null, mine = {}, cur = Object.freeze([]), pend = false, lastSend = 0, sendTimer = null, done = false;
        const peers = new Map(), subs = new Set(), errs = new Set();
        const snap = () => { cur = Object.freeze([...peers].map(([peer, pr]) => Object.freeze({ peer, by: null, isMe: peer === me, sameTab: peer === me, kind: 'viewer', guest: false, presence: pr, updatedAt: Date.now() }))); };
        const notify = () => { snap(); if (pend) return; pend = true; setTimeout(() => { pend = false; const ch = { peers: cur, joined: [], left: [], updated: [] }; for (const f of subs) f(ch); }, 16); };
        const flush = () => { sendTimer = null; lastSend = performance.now(); if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'p', pr: mine })); };
        const R = {
          name,
          presence(patch) { mine = { ...mine }; for (const k in patch) { if (patch[k] === null) delete mine[k]; else mine[k] = patch[k]; } if (me) peers.set(me, mine); notify();
            const wait = 40 - (performance.now() - lastSend); if (wait <= 0) flush(); else if (!sendTimer) sendTimer = setTimeout(flush, wait); return Promise.resolve(); },
          peers() { return cur; },
          onPeers(f, onErr) { subs.add(f); if (onErr) errs.add(onErr); setTimeout(() => f({ peers: cur, joined: cur, left: [], updated: [] }), 0); return () => { subs.delete(f); errs.delete(onErr); }; },
          emit() { return Promise.resolve(); }, on() { return () => { }; }, connected() { return ws.readyState === 1; }, onConnection(f) { setTimeout(() => f(ws.readyState === 1), 0); return () => { }; },
          leave() { done = true; try { ws.send(JSON.stringify({ t: 'leave' })); ws.close(); } catch (e) { } return Promise.resolve(); },
        };
        ws.onopen = () => ws.send(JSON.stringify({ t: 'join', room: name }));
        ws.onmessage = e => {
          let m; try { m = JSON.parse(e.data); } catch (er) { return; }
          if (m.t === 'joined') { me = m.peer; for (const p of m.peers || []) peers.set(p.peer, p.pr || {}); peers.set(me, mine); notify(); resolve(R); }
          else if (m.t === 'p') { peers.set(m.peer, m.pr || {}); notify(); }
          else if (m.t === 'left') { peers.delete(m.peer); notify(); }
          else if (m.t === 'error') { const er = new Error(m.code); er.code = m.code; reject(er); }
        };
        ws.onerror = () => { if (!me) { const er = new Error('sin conexión con el servidor'); er.code = 'upstream_error'; reject(er); } };
        ws.onclose = () => { if (!done) for (const f of errs) f({ code: 'upstream_error', message: 'desconectado' }); };
      });
    },
  };
}

// ---------- karts fantasma: suavizado hacia el último estado recibido ----------
const _n = new THREE.Vector3();
function ghostStep(k, st, T, dt) {
  if (st && st.length >= 18) {
    const [x, y, z, h, vx, vz, vy, s, f, dl, prog, ft, star, sh, boost, spinA, bp, steer] = st;
    if (!k.netInit) { k.pos.set(x, y, z); k.heading = h; k.netInit = true; }
    k.vel.set(vx, vy, vz);
    // extrapolar con la velocidad y corregir hacia el dato
    k.pos.x += vx * dt; k.pos.z += vz * dt;
    const c = Math.min(1, dt * 8); k.pos.x = lerp(k.pos.x, x, c); k.pos.y = lerp(k.pos.y, y, Math.min(1, dt * 12)); k.pos.z = lerp(k.pos.z, z, c);
    if (Math.hypot(k.pos.x - x, k.pos.z - z) > 12) k.pos.set(x, y, z);
    k.heading = wrapA(k.heading + wrapA(h - k.heading) * Math.min(1, dt * 12));
    k.s = s; k.grounded = !!(f & 1); k.drift = f & 2 ? 1 : f & 4 ? -1 : 0; k.driftLvl = dl;
    if ((f & 8) && !k.finished) { k.finished = true; k.ftime = ft; }
    k.hitFlash = f & 16 ? 0.2 : 0; k.trickT = f & 32 ? 0.3 : 0; k.surf = f & 64 ? 'off' : 'road';
    k.prog = prog; k.starT = star; k.shield = sh; k.boostT = boost; k.boostPow = bp; k.spinA = spinA; k.steerVis = steer;
    k.netAge = 0;
  } else k.netAge = (k.netAge || 0) + dt;
  const sf = T.surfaceAt(k.pos.x, k.pos.z, k.idx); k.idx = sf.i; k.lat = sf.lat;
  k.normal.lerp(k.grounded ? sf.normal : _n.set(0, 1, 0), Math.min(1, dt * 10)).normalize();
  const lap = Math.floor(k.prog / T.N) + 1; if (lap > k.lap) k.lap = lap;
}

// ---------- proyectiles y manchas de los demás (sólo visuales; las manchas me afectan) ----------
function syncRemoteObjects(G, byPeer, dt) {
  const N = Net, seen = new Set(), me = N.me();
  for (const p of byPeer.values()) {
    if (p.isMe && p.sameTab) continue;
    if (p.presence.rid !== G.netRid) continue;
    const pr = p.presence.pr; if (Array.isArray(pr)) for (const e of pr) {
      const key = 'p' + p.peer + e[4]; seen.add(key); let g = N.ghosts.get(key);
      if (!g) { g = makeProjectile(e[0] === 'r' ? 'r' : 'g'); g.group.position.set(e[1], e[2] + 0.5, e[3]); G.scene.add(g.group); N.ghosts.set(key, g); }
      g.group.position.lerp(_n.set(e[1], e[2] + 0.5, e[3]), Math.min(1, dt * 15)); g.update(dt, G.time);
    }
    const tp = p.presence.tp; if (Array.isArray(tp)) for (const e of tp) {
      const key = 't' + p.peer + e[2]; if (N.removedTraps.has(key)) continue; seen.add(key); let g = N.remoteTraps.get(key);
      if (!g) { g = makeTrap(); const s = G.T.surfaceAt(e[0], e[1], G.player.idx); g.group.position.set(e[0], s.h, e[1]); g.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), s.normal); G.scene.add(g.group); N.remoteTraps.set(key, g); g.x = e[0]; g.z = e[1]; g.owner = p.peer; g.tid = e[2]; }
      // ¿la piso yo (o una IA que simulo)?
      for (const k of G.karts) {
        if (k.remote || !k.grounded) continue;
        if ((k.pos.x - g.x) ** 2 + (k.pos.z - g.z) ** 2 < 1.8 * 1.8) {
          if (hitKart(k, 'aceite') && k.isPlayer) G.sfx('hit', k.pos, true);
          N.removedTraps.add(key); N.rms.push([g.owner, g.tid]); if (N.rms.length > 10) N.rms.shift();
          G.scene.remove(g.group); g.dispose(); N.remoteTraps.delete(key); break;
        }
      }
    }
  }
  for (const [key, g] of N.ghosts) if (!seen.has(key)) { G.fx.emit('explosion', g.group.position, { color: '#ffaa55' }); G.scene.remove(g.group); g.dispose(); N.ghosts.delete(key); }
  for (const [key, g] of N.remoteTraps) if (!seen.has(key)) { G.scene.remove(g.group); g.dispose(); N.remoteTraps.delete(key); }
}
export function clearNetObjects(scene) {
  for (const g of Net.ghosts.values()) { scene.remove(g.group); g.dispose(); } Net.ghosts.clear();
  for (const g of Net.remoteTraps.values()) { scene.remove(g.group); g.dispose(); } Net.remoteTraps.clear();
}

// ---------- pantalla de sala (DOM propio) ----------
let lobbyCfg = null;
export function mountLobby(cfg, handlers) {
  lobbyCfg = { cfg, h: handlers };
  if ($('#scr-online')) return;
  const d = document.createElement('div'); d.id = 'scr-online'; d.className = 'screen hidden';
  d.innerHTML = '<div class="online-panel" id="online-panel"></div>';
  document.body.appendChild(d);
  const st = document.createElement('style');
  st.textContent = `.online-panel{background:rgba(10,10,30,.88);border:3px solid #fff;border-radius:18px;padding:18px 22px;min-width:min(560px,92vw);max-width:94vw;display:flex;flex-direction:column;gap:12px;align-items:stretch}
.online-panel h2{margin:0}.online-panel .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:center}
.online-panel input{font:inherit;font-size:18px;padding:9px 12px;border-radius:10px;border:2px solid #fff;background:#111433;color:#fff;width:11em;text-transform:none}
.online-panel input.code{text-transform:uppercase;letter-spacing:3px;width:7em;text-align:center}
.online-panel .code-big{font-size:42px;letter-spacing:8px;color:#ffd23f;text-align:center;text-shadow:0 3px 0 #000}
.online-panel .pl{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.08);border-radius:10px;padding:6px 10px;font-size:16px}
.online-panel .pl .dot{width:16px;height:16px;border-radius:50%;border:2px solid #fff}.online-panel .pl .tag{margin-left:auto;font-size:12px;opacity:.85}
.online-panel .note{font-family:system-ui,sans-serif;font-size:13px;opacity:.85;line-height:1.45;text-align:center}
.online-panel button{background:linear-gradient(180deg,#3a3f6e,#24284a);border:2px solid #fff;border-radius:12px;padding:9px 16px;color:#fff;font:inherit;cursor:pointer}.online-panel button.primary{background:linear-gradient(180deg,#ff6a3d,#e8402a)}.online-panel button:disabled{opacity:.55;cursor:default}
.online-panel button.sel{background:linear-gradient(180deg,#ffd23f,#f0a500);color:#1a1200}
.online-panel button.small{font-size:14px;padding:7px 12px}`;
  document.head.appendChild(st);
}
function nickDefault() { try { return localStorage.getItem('dt3_nick') || ''; } catch (e) { return ''; } }
export function renderLobby() {
  const el = $('#online-panel'); if (!el || !lobbyCfg) return;
  const scr = $('#scr-online'); if (scr && scr.classList.contains('hidden') && Net.inRoom()) return; // en carrera: no redibujar
  const { cfg, h } = lobbyCfg, N = Net;
  if (!N.ready) { el.innerHTML = '<h2>Online</h2><div class="note">Conectando…</div>'; return; }
  if (!N.room) {
    el.innerHTML = `<h2>Online</h2><div class="note">El modo online no está disponible en esta vista.<br>Para jugar con amigos, abre el juego en <b>claude.ai</b> con tu cuenta y compártelo desde el menú <b>Compartir</b> invitando a tus amigos (también necesitan cuenta de Claude). Los enlaces públicos no pueden conectarse a una sala.</div><div class="row"><button data-x="back">◀ Volver</button></div>`;
  } else if (!N.inRoom()) {
    el.innerHTML = `<h2>Jugar online</h2>
      <div class="row"><span>Tu nombre</span><input id="on-nick" maxlength="16" placeholder="${esc(CHARS[cfg.char].name)}" value="${esc(nickDefault())}"></div>
      <div class="row"><button class="primary" data-x="create">Crear sala</button></div>
      <div class="row"><input class="code" id="on-code" maxlength="6" placeholder="CÓDIGO"><button data-x="join">Unirse</button></div>
      <div class="note">Comparte el código con tus amigos: tienen que abrir esta misma página y unirse con él.</div>
      <div class="row"><button data-x="back">◀ Volver</button></div><div class="note" id="on-err"></div>`;
  } else {
    const hum = N.humans(), host = N.host(), isHost = N.isHost(), me = N.me();
    const hc = (host && host.presence.cfg) || { tr: 0, cc: 1, ai: true };
    const list = hum.map(p => { const c = CHARS[clamp(p.presence.ci | 0, 0, CHARS.length - 1)]; const tag = [p === host ? 'Anfitrión' : '', p.isMe && p.sameTab ? 'Tú' : '', p.presence.ph === 'race' ? 'En carrera' : ''].filter(Boolean).join(' · ');
      return `<div class="pl"><span class="dot" style="background:${c.body}"></span><b>${esc(p.presence.nick || 'Piloto')}</b><span style="opacity:.8">${esc(c.name)}</span><span class="tag">${esc(tag)}</span></div>`; }).join('');
    const tr = TRACKS.map((t, i) => `<button class="small ${hc.tr === i ? 'sel' : ''}" data-tr="${i}" ${isHost ? '' : 'disabled'}>${esc(t.name)}</button>`).join('');
    const cc = CC.map((c, i) => `<button class="small ${hc.cc === i ? 'sel' : ''}" data-cc="${i}" ${isHost ? '' : 'disabled'}>${c.name}</button>`).join('');
    el.innerHTML = `<h2>Sala</h2><div class="code-big">${esc(N.code.toUpperCase())}</div>
      <div style="display:flex;flex-direction:column;gap:6px">${list || '<div class="note">Conectando…</div>'}</div>
      <div class="row">${tr}</div><div class="row">${cc}<button class="small ${hc.ai ? 'sel' : ''}" data-ai="1" ${isHost ? '' : 'disabled'}>IA: ${hc.ai ? 'sí' : 'no'}</button></div>
      <div class="row">${isHost ? `<button class="primary" data-x="start">¡Empezar carrera! (${hum.length} ${hum.length === 1 ? 'jugador' : 'jugadores'})</button>` : `<div class="note">Esperando a que el anfitrión empiece…</div>`}<button data-x="leave">Salir de la sala</button></div>
      <div class="note">Máximo 8 jugadores. Quien entra durante una carrera juega la siguiente.</div>`;
    if (me && me.presence.ci !== cfg.char) N.setMe({ ci: cfg.char });
  }
  el.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => {
    const x = b.dataset.x;
    if (x === 'back') { h.back(); return; }
    if (x === 'leave') { await N.leave(); return; }
    if (x === 'start') { N.startRace(); return; }
    const nick = ($('#on-nick') && $('#on-nick').value.trim()) || CHARS[cfg.char].name; try { localStorage.setItem('dt3_nick', nick); } catch (e) { }
    const code = x === 'create' ? Math.random().toString(36).slice(2, 6) : ($('#on-code') && $('#on-code').value) || '';
    try { await N.join(code, nick, cfg.char); } catch (e) { const er = $('#on-err'); if (er) er.textContent = 'No se pudo entrar en la sala (' + (e.code || e.message || 'error') + ').'; }
  });
  const setCfg = patch => { const m = N.me(); if (!m) return; N.setMe({ cfg: { ...(m.presence.cfg || { tr: 0, cc: 1, ai: true }), ...patch } }); setTimeout(renderLobby, 60); };
  el.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => setCfg({ tr: +b.dataset.tr }));
  el.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => setCfg({ cc: +b.dataset.cc }));
  el.querySelectorAll('[data-ai]').forEach(b => b.onclick = () => setCfg({ ai: !((N.me().presence.cfg || {}).ai) }));
}
