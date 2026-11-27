// =====================================================================
// Derrape Total 3D — servidor Express para Render.com (o cualquier host Node)
//  - Sirve el juego: index.html, style.css, /src (módulos del juego), /vendor (Three.js), /audio
//  - Relé de salas online por WebSocket en /ws (modo "Online" del juego)
// =====================================================================
'use strict';
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;

const app = express();
app.disable('x-powered-by');

// Comprobación de salud para Render
app.get('/healthz', (req, res) => res.type('text').send('ok'));

// Archivos del juego (sólo estas rutas: no se exponen server.js ni package.json)
app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/style.css', (req, res) => res.sendFile(path.join(ROOT, 'style.css')));
app.use('/src', express.static(path.join(ROOT, 'src'), { maxAge: '1h' }));
app.use('/vendor', express.static(path.join(ROOT, 'vendor'), { maxAge: '7d', immutable: true }));
app.use('/audio', express.static(path.join(ROOT, 'audio'), { maxAge: '7d' }));
app.use((req, res) => res.status(404).type('text').send('No encontrado'));

const server = http.createServer(app);

// =====================================================================
// Salas online. Protocolo JSON (el cliente está en src/net.js):
//  cliente -> servidor: {t:'join', room}  {t:'p', pr:{...presencia}}  {t:'leave'}
//  servidor -> cliente: {t:'joined', room, peer, peers:[{peer, pr}]}
//                       {t:'p', peer, pr}   {t:'left', peer}   {t:'error', code}
// Cada jugador publica su propio estado ~20 veces por segundo; el servidor lo reenvía al resto.
// =====================================================================
const MAX_PER_ROOM = 16;
const ROOM_RE = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
const rooms = new Map(); // nombre de sala -> Map(peer -> cliente)

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

function send(c, obj) {
  if (c.ws.readyState === 1) { try { c.ws.send(JSON.stringify(obj)); } catch (e) { /* ignorar */ } }
}
function roomList(name) {
  const r = rooms.get(name);
  return r ? [...r.values()].map(c => ({ peer: c.peer, pr: c.pr })) : [];
}
function broadcast(name, obj, except) {
  const r = rooms.get(name); if (!r) return;
  const data = JSON.stringify(obj);
  for (const c of r.values()) if (c !== except && c.ws.readyState === 1) { try { c.ws.send(data); } catch (e) { /* ignorar */ } }
}
function leaveRoom(c) {
  if (!c.room) return;
  const name = c.room, r = rooms.get(name); c.room = null;
  if (!r) return;
  r.delete(c.peer);
  if (r.size === 0) rooms.delete(name); else broadcast(name, { t: 'left', peer: c.peer });
}

wss.on('connection', ws => {
  const c = { ws, peer: crypto.randomBytes(6).toString('hex'), room: null, pr: {}, alive: true };
  ws.client = c;
  ws.on('pong', () => { c.alive = true; });
  ws.on('message', raw => {
    if (raw.length > 6000) return; // la presencia del juego ocupa < 4 KB
    let m; try { m = JSON.parse(raw.toString('utf8')); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join' && typeof m.room === 'string' && ROOM_RE.test(m.room)) {
      leaveRoom(c);
      let r = rooms.get(m.room);
      if (!r) rooms.set(m.room, r = new Map());
      if (r.size >= MAX_PER_ROOM) { send(c, { t: 'error', code: 'room_full' }); return; }
      c.room = m.room; c.pr = {}; r.set(c.peer, c);
      send(c, { t: 'joined', room: m.room, peer: c.peer, peers: roomList(m.room) });
      broadcast(m.room, { t: 'p', peer: c.peer, pr: c.pr }, c);
    } else if (m.t === 'p' && c.room && m.pr && typeof m.pr === 'object') {
      c.pr = m.pr;
      broadcast(c.room, { t: 'p', peer: c.peer, pr: c.pr }, c);
    } else if (m.t === 'leave') {
      leaveRoom(c);
    }
  });
  ws.on('close', () => leaveRoom(c));
  ws.on('error', () => leaveRoom(c));
});

// Latido: cierra conexiones muertas (Render corta las inactivas)
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    const c = ws.client;
    if (!c) continue;
    if (!c.alive) { ws.terminate(); continue; }
    c.alive = false;
    try { ws.ping(); } catch (e) { /* ignorar */ }
  }
}, 25000);
wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Derrape Total 3D escuchando en el puerto ${PORT}`);
});
