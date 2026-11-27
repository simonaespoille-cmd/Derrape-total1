// =====================================================================
// ui_preview.js — escenas 3D pequeñas para los menús (propiedad: especialista UI)
// Un único WebGLRenderer propio (alpha) que se mueve entre contenedores:
//   preview.showChar(hostEl, ch)      piloto en su kart sobre el plató (3/4 frontal, oscila ±35°)
//   preview.cheer()                   gesto del piloto del plató (al confirmar / elegir)
//   preview.title(hostEl, [ch...])    2 karts junto al logo + 2 karts cruzando la franja libre bajo el menú (título)
//   preview.hero(hostEl, ch, happy|puesto)  piloto del jugador en un foco (resultados): 1–3 celebra, 4+ se lamenta
//   preview.podium(hostEl, [ch1,ch2,ch3])  ceremonia de podio con los 3 primeros y confeti
//   preview.stop()                     detiene el bucle (se detiene solo si el host se oculta)
//   preview.portrait(ch, 'card'|'head') → dataURL (cacheado): 'card' = primer plano de la cara 3/4,
//                                         'head' = cara de frente pequeña (HUD / tablas)
//   preview.trackShot(def, theme, w, h) → canvas 2D (cacheado): maqueta 3D del circuito real
//                                         (trazado con relieve, bordillos, decorado del tema), fondo transparente
// Usa createKartModel(ch) de kart.js con un estado k ficticio.
// =====================================================================
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createKartModel } from './kart.js';
import { trackShape } from './ui_art.js';
import { rng } from './config.js';

let R = null, scene, camera, host = null, mode = null, raf = 0, t0 = 0, last = 0, key;
const models = new Map();       // ch.id → {m, k, holder}
let charRoot, podRoot, titleRoot, heroRoot, platform, confetti, charCur = null, pop = 0, cheerT = 0;

function fakeK(ch) {
  return { ch, ci: 0, isPlayer: false, pos: new THREE.Vector3(), heading: 0, vel: new THREE.Vector3(), s: 0, grounded: true, normal: new THREE.Vector3(0, 1, 0),
    steerVis: 0, drift: 0, driftT: 0, driftLvl: 0, boostT: 0, boostPow: 1.4, spinT: 0, spinA: 0, shield: 0, starT: 0, item: null, itemN: 0, roul: 0, roulItem: null,
    surf: 'road', lat: 0, idx: 0, prog: 0, lap: 1, finished: false, ftime: 0, place: 1, lapTimes: [], airT: 0, trick: false, trickT: 0, hitFlash: 0, events: [], wrongT: 0, slip: 0, groundH: 0 };
}
let blobTex = null;
function blob() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.65)'); gr.addColorStop(0.6, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); blobTex = new THREE.CanvasTexture(c); return blobTex;
}
function blobMesh(sx, sz) { const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.01; m.renderOrder = -1; return m; }

function ensure() {
  if (R) return true;
  try {
    R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
  } catch (e) { R = null; return false; }
  R.setPixelRatio(Math.min(devicePixelRatio, 1.5)); R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.1;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.setClearColor(0x000000, 0);
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6a4a3a, 0.9));
  key = new THREE.DirectionalLight(0xfff2dd, 2.6); key.position.set(4, 7, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 }); key.shadow.bias = -0.0005; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc8ff, 1.6); rim.position.set(-5, 3, -5); scene.add(rim);
  // plataforma (selección de piloto)
  charRoot = new THREE.Group(); scene.add(charRoot);
  const pg = new THREE.CylinderGeometry(1.9, 2.05, 0.28, 64);
  platform = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0x2a2060, roughness: 0.25, metalness: 0.4 })); platform.position.y = -0.14; platform.receiveShadow = true; charRoot.add(platform);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.98, 0.05, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffd23f })); ring.rotation.x = Math.PI / 2; charRoot.add(ring);
  const top = new THREE.Mesh(new THREE.CircleGeometry(1.88, 64), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.1 })); top.rotation.x = -Math.PI / 2; top.position.y = 0.005; top.receiveShadow = true; charRoot.add(top);
  podRoot = new THREE.Group(); scene.add(podRoot); podRoot.visible = false;
  titleRoot = new THREE.Group(); scene.add(titleRoot); titleRoot.visible = false;
  heroRoot = new THREE.Group(); scene.add(heroRoot); heroRoot.visible = false;
  return true;
}
function getModel(ch) {
  let e = models.get(ch.id);
  if (!e) { const m = createKartModel(ch); const k = fakeK(ch); m.group.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    const holder = new THREE.Group(); holder.add(m.group); e = { m, k, holder }; models.set(ch.id, e); }
  return e;
}
function detachAll() { for (const [, e] of models) if (e.holder.parent) e.holder.parent.remove(e.holder); }
function setMode(m) { mode = m; charRoot.visible = m === 'char'; podRoot.visible = m === 'podium'; titleRoot.visible = m === 'title'; heroRoot.visible = m === 'hero'; }
function attach(el) { host = el; if (R.domElement.parentNode !== el) el.appendChild(R.domElement); resize(); }
function resize() {
  if (!host) return; const w = host.clientWidth || 300, h = host.clientHeight || 200;
  R.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
function visible() { return host && host.offsetParent !== null && host.isConnected; }
function loop(now) {
  raf = 0; if (!visible() || !mode) { mode = null; return; }
  const dt = Math.max(0.001, Math.min(0.05, (now - last) / 1000 || 0.016)); last = Math.max(last, now); const t = (now - t0) / 1000;
  const pr = R.getPixelRatio();
  if (host.clientWidth && (Math.abs(host.clientWidth - R.domElement.width / pr) > 2 || Math.abs(host.clientHeight - R.domElement.height / pr) > 2)) resize();
  if (mode === 'char') stepChar(dt, t); else if (mode === 'podium') stepPodium(dt, t); else if (mode === 'title') stepTitle(dt, t); else if (mode === 'hero') stepHero(dt, t);
  R.render(scene, camera);
  raf = requestAnimationFrame(loop);
}
function run() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }
function shadowBox(s) { Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s }); key.shadow.camera.updateProjectionMatrix(); }
const easeOut = x => 1 - Math.pow(1 - x, 3);

// ---------------- selección de piloto ----------------
function stepChar(dt, t) {
  pop = Math.max(0, Math.min(1, pop + dt * 3.2));
  const e = charCur; if (!e) return;
  if (cheerT > 0) { cheerT -= dt; if (cheerT <= 0) e.m.pose && e.m.pose('idle'); }
  const s = 1 + Math.sin(pop * Math.PI) * 0.12 * (1 - pop) - (1 - easeOut(pop)) * 0.35;
  // 3/4 frontal (≈30° desde el frente) oscilando ±35°: nunca de espaldas
  const k = e.k; k.heading = 0.52 + Math.sin(t * 0.55) * 0.6 - (1 - easeOut(pop)) * 0.9; k.steerVis = Math.sin(t * 1.3) * 0.5; k.s = 0;
  k.pos.set(0, Math.max(0, Math.sin(pop * Math.PI)) * 0.35 * (1 - pop * 0.5) + (cheerT > 0 ? Math.abs(Math.sin(cheerT * 9)) * 0.18 : 0), 0);
  e.m.update(k, dt, t); e.holder.scale.setScalar(Math.max(0.05, s * 1.28) || 1.28);
  platform.rotation.y = k.heading;
  camera.position.set(0, 2.0, 7.4); camera.lookAt(0, 0.85, 0);
}
function showChar(el, ch) {
  if (!ensure()) return false;
  attach(el); setMode('char'); shadowBox(4); detachAll();
  const e = getModel(ch); e.holder.position.set(0, 0, 0); e.holder.rotation.set(0, 0, 0); charRoot.add(e.holder);
  // gesto al ser elegido: saluda con el brazo en alto y da un saltito
  if (charCur !== e) { pop = 0; cheerT = 1.1; e.m.pose && e.m.pose('celebrate'); }
  charCur = e;
  platform.material.color.set(ch.body).multiplyScalar(0.55);
  run(); return true;
}
function cheer() { if (charCur && charCur.m.pose) { charCur.m.pose('celebrate'); cheerT = 1.4; } }

// ---------------- título: karts junto al logo y carrera por la franja inferior ----------------
// Dos karts "héroe" en el hueco lateral del logo (nunca bajo las tarjetas del menú) y dos karts que cruzan la
// pantalla de lado a lado, persiguiéndose, por la franja libre bajo el menú (o sobre el logo si no hay sitio).
let titleK = [], tLay = null, tLayT = -1;
function title(el, chs) {
  if (!ensure()) return false;
  attach(el); setMode('title'); detachAll(); titleRoot.clear(); titleK = []; tLay = null; tLayT = -1;
  chs.slice(0, 4).forEach((ch, i) => {
    const e = getModel(ch); e.m.pose && e.m.pose(i === 0 ? 'celebrate' : 'idle');
    const sh = blobMesh(2.6, 3.4); e.holder.add(sh); e.holder.userData.sh = sh;
    titleRoot.add(e.holder); titleK.push({ e, i, ph: i * 1.7, enter: 0.25 + i * 0.18, side: i % 2 ? 1 : -1, run: i >= 2 });
  });
  shadowBox(9); t0 = performance.now(); run(); return true;
}
function titleLayout() {
  const hr = host.getBoundingClientRect(), Wp = hr.width || 600, Hp = hr.height || 400;
  const lg = document.querySelector('#scr-title .logo-wrap'), mn = document.querySelector('#title-menu');
  const L = lg ? lg.getBoundingClientRect() : { left: Wp * 0.25, right: Wp * 0.75, top: Hp * 0.05, bottom: Hp * 0.45 };
  const M = mn ? mn.getBoundingClientRect() : { top: Hp * 0.5, bottom: Hp * 0.8 };
  const side = Math.max(40, Math.min(L.left - hr.left, hr.right - L.right));
  const below = Hp - (M.bottom - hr.top) - 6, above = L.top - hr.top - 4;
  // franja de la carrera: bajo el menú si cabe, si no sobre el logo
  const lane = below >= Math.max(54, above) ? { y0: M.bottom - hr.top + 4, h: below } : { y0: 2, h: Math.max(40, above) };
  return { Wp, Hp, side, logoY: (L.top + L.bottom) / 2 - hr.top, logoH: L.bottom - L.top, lane };
}
const KH = 1.7;   // alto aproximado kart+piloto (m) a escala 1
function stepTitle(dt, t) {
  camera.fov = 30; camera.position.set(0, 1.2, 14); camera.lookAt(0, 1.2, 0); camera.updateProjectionMatrix();
  if (!tLay || t - tLayT > 0.4) { tLay = titleLayout(); tLayT = t; }
  const { Wp, Hp, side, logoY, logoH, lane } = tLay, th = Math.tan(THREE.MathUtils.degToRad(15)), asp = camera.aspect;
  const px2w = (d) => 2 * th * d / Hp;                                // metros por píxel a la distancia d
  const toW = (xp, yp, d) => [(xp / Wp * 2 - 1) * th * asp * d, 1.2 - (yp / Hp * 2 - 1) * th * d];
  for (const q of titleK) {
    const e = q.e, k = e.k; let x, y, z, sc;
    if (!q.run) {
      // héroe junto al logo: "conduce" en el sitio (ruedas girando, cabeceo, vaivén) y da acelerones con turbo
      z = 1; const d = 14 - z, sizePx = Math.min(side * 0.82, logoH * 0.95, Wp * 0.2);
      sc = sizePx * px2w(d) / 2.3;
      const u = Math.min(1, Math.max(0, (t - q.enter) / 0.9)), ein = easeOut(u);
      const burst = Math.max(0, Math.sin(t * 0.9 + q.ph * 2)) ** 6;
      const cxp = q.side < 0 ? side / 2 : Wp - side / 2, cyp = logoY - sizePx * 0.05;
      [x, y] = toW(cxp + q.side * Math.sin(t * 0.7 + q.ph) * side * 0.05 - q.side * burst * side * 0.06, cyp, d);
      x += q.side * (1 - ein) * 10; y -= 0.55 * sc * KH;
      k.heading = -q.side * (0.9 + Math.sin(t * 0.6 + q.ph) * 0.18); k.steerVis = Math.sin(t * 1.1 + q.ph) * 0.45;
      k.s = 14 + burst * 16; k.boostT = burst > 0.35 ? 0.3 : 0; k.boostPow = 1.6;
      k.pos.set(0, Math.abs(Math.sin(t * 9 + q.ph)) * 0.03 + burst * 0.06, 0);
    } else {
      // carrera de lado a lado por la franja libre (se persiguen, con turbo y adelantamiento)
      z = -1; const d = 14 - z, sizePx = Math.max(34, Math.min(lane.h * 0.86, Hp * 0.2));
      sc = sizePx * px2w(d) / KH;
      const per = 7.5, lt = ((t - 0.8 + (q.i - 2) * 0.55) % per + per) % per, span = Wp + sizePx * 3.2;
      const prog = lt / 4.6, xp = -sizePx * 1.6 + span * (prog + Math.sin(prog * 6 + q.i) * 0.03) * (q.i === 3 ? 1.0 + 0.06 * Math.max(0, prog - 0.5) : 1);
      const dir = Math.floor((t - 0.8) / per) % 2 ? -1 : 1;    // una vuelta hacia la derecha, otra hacia la izquierda
      const xx = dir > 0 ? xp : Wp - xp;
      [x, y] = toW(xx, lane.y0 + lane.h * 0.5 + sizePx * 0.5, d); y += (q.i === 3 ? 0 : -0.02);
      z += q.i === 3 ? -0.8 : 0.6;
      k.heading = dir * (Math.PI / 2) - dir * 0.38; k.steerVis = Math.sin(t * 2 + q.i) * 0.25; k.s = 28; k.boostT = q.i === 3 && prog > 0.45 ? 0.3 : 0; k.boostPow = 1.8;
      k.pos.set(0, Math.abs(Math.sin(t * 13 + q.i)) * 0.03, 0);
      e.holder.visible = prog < 1.05;
    }
    e.m.update(k, dt, t + q.ph);
    e.holder.position.set(x, y, z); e.holder.scale.setScalar(sc);
  }
}

// ---------------- resultados: piloto del jugador ----------------
let heroE = null, heroHappy = false, heroPlace = 1;
function hero(el, ch, happy) {
  // happy: booleano o puesto (1..8): 1–3 celebra, 4+ se lamenta
  if (typeof happy === 'number') { heroPlace = happy; happy = happy <= 3; } else heroPlace = happy ? 1 : 8;
  if (!ensure()) return false;
  attach(el); setMode('hero'); detachAll(); heroRoot.clear();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.3, 64), new THREE.MeshStandardMaterial({ color: new THREE.Color(ch.body).multiplyScalar(0.5), roughness: 0.3, metalness: 0.4 }));
  disc.position.y = -0.15; disc.receiveShadow = true; heroRoot.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.18, 0.06, 8, 96), new THREE.MeshBasicMaterial({ color: happy ? 0xffd23f : 0xffffff })); ring.rotation.x = Math.PI / 2; heroRoot.add(ring);
  const topm = new THREE.Mesh(new THREE.CircleGeometry(2.05, 64), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })); topm.rotation.x = -Math.PI / 2; topm.position.y = 0.006; topm.receiveShadow = true; heroRoot.add(topm);
  heroE = getModel(ch); heroE.holder.position.set(0, 0, 0); heroE.holder.scale.setScalar(1.3); heroRoot.add(heroE.holder); heroHappy = happy;
  heroE.m.pose && heroE.m.pose(happy ? 'celebrate' : 'idle');
  shadowBox(4); t0 = performance.now(); run(); return true;
}
function stepHero(dt, t) {
  const k = heroE.k, u = easeOut(Math.min(1, t / 0.8)), m = heroE.m;
  if (heroHappy) {
    // celebra: brazos en alto, saltitos (más altos si es el 1º) y giro de lucimiento
    k.heading = 0.45 + Math.sin(t * 0.5) * 0.35 - (1 - u) * 2.5; k.steerVis = Math.sin(t * 1.2) * 0.4; k.s = 0;
    k.pos.set(0, Math.max(0, Math.sin(t * 3.2)) * (heroPlace === 1 ? 0.22 : 0.12), 0);
    m.update(k, dt, t);
  } else {
    // se lamenta (no hay pose 'sad' en kart.js): cabizbajo, hombros caídos, niega despacio con la cabeza y suspira
    k.heading = 0.5 + Math.sin(t * 0.3) * 0.12 - (1 - u) * 2.5; k.steerVis = Math.sin(t * 0.7) * 0.15; k.s = 0; k.pos.set(0, 0, 0);
    m.update(k, dt, t);
    const sigh = Math.max(0, Math.sin(t * 1.1)) ** 2;
    m.driver.head.rotation.x += 0.42 + sigh * 0.12; m.driver.head.rotation.y = Math.sin(t * 1.6) * 0.32 * (0.4 + 0.6 * Math.max(0, Math.sin(t * 0.55)));
    m.driver.head.rotation.z += 0.08;
    m.driver.torso.rotation.x += 0.22 + sigh * 0.08; m.driver.torso.position.y -= 0.035 + sigh * 0.02;
  }
  camera.fov = 30; camera.position.set(0, 2.4, 9.6 - u * 0.6); camera.lookAt(0, 0.8, 0); camera.updateProjectionMatrix();
}

// ---------------- podio ----------------
let podK = [];
function blockTex(n) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const cols = { 1: ['#fff27a', '#ffb000'], 2: ['#ffffff', '#9fb0c8'], 3: ['#ffd0a8', '#c8682a'] }[n];
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, cols[0]); gr.addColorStop(1, cols[1]); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 0, 256, 18);
  g.font = '900 150px "Russo One", "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 16; g.strokeStyle = '#170a2c'; g.strokeText(n, 128, 140); g.fillStyle = '#fff'; g.fillText(n, 128, 140);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}
function buildPodium(chs) {
  podRoot.clear(); podK = [];
  const H = { 1: 1.5, 2: 1.0, 3: 0.65 }, X = { 1: 0, 2: -2.3, 3: 2.3 };
  for (const n of [1, 2, 3]) {
    const tex = blockTex(n);
    const side = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3, metalness: 0.2 });
    const topm = new THREE.MeshStandardMaterial({ color: n === 1 ? 0xffd23f : n === 2 ? 0xdfe7f2 : 0xe8935a, roughness: 0.3, metalness: 0.3 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.1, H[n], 2.1), [side, side, topm, topm, side, side]); b.position.set(X[n], H[n] / 2 - 1.2, 0); b.receiveShadow = true; b.castShadow = true; podRoot.add(b);
    const ch = chs[n - 1]; if (!ch) continue;
    const e = getModel(ch); podRoot.add(e.holder); e.holder.position.set(0, 0, 0); e.holder.scale.setScalar(1.1); e.m.pose && e.m.pose('celebrate'); podK.push({ e, n, base: H[n] - 1.2, x: X[n] });
  }
  // suelo: escenario circular con anillo luminoso
  const st = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.3, 72), new THREE.MeshStandardMaterial({ color: 0x2a1d6e, roughness: 0.25, metalness: 0.5 })); st.position.y = -1.35; st.receiveShadow = true; podRoot.add(st);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.07, 8, 120), new THREE.MeshBasicMaterial({ color: 0xffd23f })); rg.rotation.x = Math.PI / 2; rg.position.y = -1.2; podRoot.add(rg);
    
  // confeti
  const N = 320, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), pal = [0xffd23f, 0xff3b4e, 0x3ce0ff, 0x5bff8a, 0xc64bff, 0xffffff].map(c => new THREE.Color(c));
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 12; pos[i * 3 + 1] = Math.random() * 8; pos[i * 3 + 2] = (Math.random() - 0.5) * 6; const c = pal[i % pal.length]; col.set([c.r, c.g, c.b], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  confetti = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.16, vertexColors: true })); podRoot.add(confetti);
}
function stepPodium(dt, t) {
  for (const p of podK) {
    const j = Math.max(0, Math.sin(t * 3 + p.n)) * (p.n === 1 ? 0.35 : 0.15);
    const u = easeOut(Math.min(1, Math.max(0, (t - (4 - p.n) * 0.35) / 0.6)));    // entran 3º, 2º y 1º
    p.e.k.pos.set(p.x / 1.1, (p.base + j + (1 - u) * 6) / 1.1, 0); p.e.k.heading = Math.sin(t * 0.8 + p.n) * 0.35; p.e.k.steerVis = Math.sin(t * 2 + p.n) * 0.6;
    p.e.m.update(p.e.k, dt, t);
  }
  if (confetti) { const a = confetti.geometry.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * (1.2 + (i % 5) * 0.25); if (y < -1.2) y = 8; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(t * 2 + i) * dt * 0.3); } a.needsUpdate = true; }
  // cámara: acercamiento inicial y vaivén suave; encuadre según el aspecto del contenedor
  const ang = Math.sin(t * 0.25) * 0.3, z0 = easeOut(Math.min(1, t / 2.2));
  const fitD = camera.aspect < 1.25 ? 13.5 / Math.max(0.75, camera.aspect) * 0.95 : 10.2;
  const d = fitD + (1 - z0) * 6;
  camera.fov = 32; camera.updateProjectionMatrix();
  camera.position.set(Math.sin(ang) * d, 3.2 + (1 - z0) * 2, Math.cos(ang) * d); camera.lookAt(0, 0.1, 0);
}
function podium(el, chs) {
  if (!ensure()) return false;
  attach(el); setMode('podium'); detachAll(); shadowBox(6);
  buildPodium(chs); t0 = performance.now(); run(); return true;
}

// ---------------- retratos ----------------
const portraits = {};
function portrait(ch, kind = 'card') {
  const key2 = ch.id + ':' + kind; if (portraits[key2]) return portraits[key2];
  if (!ensure()) return null;
  const prevHost = host, prevMode = mode; const sz = kind === 'head' ? 96 : 256;
  const vis = scene.children.map(o => o.visible);
  charRoot.visible = podRoot.visible = titleRoot.visible = heroRoot.visible = false;
  const e = getModel(ch); const par = e.holder.parent; const oPos = e.holder.position.clone(), oSc = e.holder.scale.x;
  scene.add(e.holder); e.holder.position.set(0, 0, 0); e.holder.scale.setScalar(1); e.m.pose && e.m.pose('race');
  const k = e.k; k.pos.set(0, 0, 0); k.heading = kind === 'head' ? Math.PI + 0.2 : Math.PI + 0.42; k.steerVis = 0; k.s = 0; k.boostT = 0;
  for (let i = 0; i < 40; i++) e.m.update(k, 0.05, i * 0.05);
  e.m.driver.head.rotation.set(0, 0, 0);
  e.holder.updateMatrixWorld(true);
  // encuadre de retrato: centro real de la cabeza (origen de la malla) y radio ≈ la menor dimensión de su caja
  const hm = e.m.driver.head.children.find(o => o.isMesh) || e.m.driver.head; const hb = new THREE.Box3().setFromObject(hm), hs = hb.getSize(new THREE.Vector3());
  const hc = hm.getWorldPosition(new THREE.Vector3());
  const R0 = Math.min(hs.x, hs.y, hs.z) / 2, top = hb.max.y - hc.y;
  const oldAspect = camera.aspect, oldFov = camera.fov; camera.aspect = 1; camera.fov = 24; camera.updateProjectionMatrix();
  const tanH = Math.tan(THREE.MathUtils.degToRad(12));
  if (kind === 'head') { const d = R0 * 1.25 / tanH; camera.position.set(hc.x + d * 0.1, hc.y + R0 * 0.1, hc.z - d); camera.lookAt(hc.x, hc.y, hc.z); }
  else {
    // la cara ocupa ~65% de la tarjeta: se ve el pelo/casco completo y un poco de hombros
    const cy = hc.y + Math.min(top, R0 * 1.5) * 0.18 - R0 * 0.3, half = Math.max(R0 * 1.6, (Math.min(top, R0 * 1.7) + R0 * 1.25) * 0.66);
    const d = half / tanH; camera.position.set(hc.x + d * 0.06, cy + d * 0.07, hc.z - d); camera.lookAt(hc.x, cy, hc.z);
  }
  const ow = R.domElement.width, oh = R.domElement.height, opr = R.getPixelRatio();
  R.setPixelRatio(1); R.setSize(sz, sz, false); R.render(scene, camera);
  let url = null; try { url = R.domElement.toDataURL('image/png'); } catch (err) { }
  R.setPixelRatio(opr); R.setSize(ow / opr, oh / opr, false);
  camera.aspect = oldAspect; camera.fov = oldFov; camera.updateProjectionMatrix();
  scene.remove(e.holder); e.holder.position.copy(oPos); e.holder.scale.setScalar(oSc); if (par) par.add(e.holder);
  e.m.pose && e.m.pose('idle');
  scene.children.forEach((o, i) => { if (vis[i] !== undefined) o.visible = vis[i]; });
  host = prevHost; mode = prevMode;
  return (portraits[key2] = url);
}

// ---------------- maqueta 3D del circuito (tarjetas de circuito) ----------------
const shots = {};
function ribbon(S, l0, l1, yOff, colorFn, step = 1) {
  const T = S.T, N = T.N, pos = [], col = [], idx = []; const c = new THREE.Color();
  for (let j = 0, i = 0; i <= N; i += step, j++) {
    const k = i % N;
    for (const l of [l0, l1]) { pos.push(T.px[k] + T.rx[k] * l, T.py[k] + yOff + (T.bank ? T.bank[k] * l : 0), T.pz[k] + T.rz[k] * l); colorFn(j, c); col.push(c.r, c.g, c.b); }
    if (j) { const a = (j - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Neón City: rascacielos con ventanas iluminadas, aristas y coronas de neón, farolas con halo y carteles
let winTex = null, glowTex = null;
function windowsTex() {
  if (winTex) return winTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), r = rng(77);
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128);
  const pal = ['#ffe9a8', '#9ff6ff', '#ff9ae6', '#fff6d8', '#7fb8ff'];
  for (let y = 4; y < 128; y += 10) for (let x = 4; x < 64; x += 10) { if (r() < 0.42) continue; g.fillStyle = pal[(r() * pal.length) | 0]; g.globalAlpha = 0.55 + r() * 0.45; g.fillRect(x, y, 6, 6); }
  g.globalAlpha = 1; winTex = new THREE.CanvasTexture(c); winTex.colorSpace = THREE.SRGBColorSpace; winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping; return winTex;
}
function haloTex() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); glowTex = new THREE.CanvasTexture(c); return glowTex;
}
function neonDecor(root, S, W, def, mats, M, cx, cz, ext) {
  const T = S.T, N = T.N, r = rng(def.seed * 3 + 5), NEON = ['#18f0ff', '#ff2bd6', '#ffe14a', '#8a5cff', '#3dff8a'];
  // parcelas a ambos lados de la pista, en hileras (calles), que dejan ver las fachadas
  const lots = [];
  for (let i = 0; i < N; i += 4) for (const sd of [-1, 1]) {
    if (r() < 0.25) continue;
    const off = W + 16 + r() * 10 + (r() < 0.45 ? 22 + r() * 20 : 0);
    const x = T.px[i] + T.rx[i] * sd * off, z = T.pz[i] + T.rz[i] * sd * off;
    let md = 1e9; for (let j = 0; j < N; j += 3) md = Math.min(md, (T.px[j] - x) ** 2 + (T.pz[j] - z) ** 2);
    if (Math.sqrt(md) < W + 12) continue;
    if (lots.some(l => (l[0] - x) ** 2 + (l[1] - z) ** 2 < 15 * 15)) continue;
    lots.push([x, z, T.py[i], Math.atan2(T.rx[i], T.rz[i])]);
  }
  const buckets = [[10, 22], [22, 40], [40, 70]];
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const glowPts = [], glowCol = [];
  buckets.forEach(([h0, h1], bi) => {
    const L = lots.filter((l, i) => i % 3 === bi); if (!L.length) return;
    const hAvg = (h0 + h1) / 2, tx = windowsTex().clone(); tx.needsUpdate = true; tx.repeat.set(1.4, hAvg / 12);
    const bm = M({ color: 0x1a1236, roughness: 0.5, metalness: 0.3, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 1.25 });
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bm, L.length);
    const rim = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), L.length * 3); mats.push(rim.material);
    let n = 0;
    L.forEach(([x, z, y, a], i) => {
      const w = 9 + r() * 6, d = 9 + r() * 6, hh = h0 + r() * (h1 - h0);
      dummy.position.set(x, y + hh / 2 - 0.5, z); dummy.rotation.set(0, a, 0); dummy.scale.set(w, hh, d); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      const nc = NEON[(i + bi) % NEON.length]; col.set(nc);
      // corona de neón y franja horizontal a media altura, aristas verticales
      for (const [yy, sy] of [[hh + 0.2, 0.7], [hh * (0.35 + r() * 0.3), 0.45]]) {
        dummy.position.set(x, y + yy, z); dummy.scale.set(w + 0.6, sy, d + 0.6); dummy.updateMatrix(); rim.setMatrixAt(n, dummy.matrix); rim.setColorAt(n, col); n++;
      }
      dummy.position.set(x, y + hh / 2, z); dummy.scale.set(w + 0.5, hh, 0.5); dummy.updateMatrix(); rim.setMatrixAt(n, dummy.matrix); rim.setColorAt(n, col.set(NEON[(i + bi + 2) % NEON.length])); n++;
      glowPts.push(x, y + hh + 1.5, z); col.set(nc); glowCol.push(col.r, col.g, col.b);
    });
    rim.count = n; root.add(im, rim);
  });
  // farolas con halo a lo largo de la pista + carteles flotantes
  const poleM = M({ color: 0x2a2440, roughness: 0.4, metalness: 0.6 });
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.45, 9, 6), poleM, Math.ceil(N / 6) * 2); let pn = 0;
  const signs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.ceil(N / 24) * 2); mats.push(signs.material); let sn = 0;
  for (let i = 0; i < N; i += 6) for (const sd of [-1, 1]) {
    const off = W + 6.5, x = T.px[i] + T.rx[i] * sd * off, z = T.pz[i] + T.rz[i] * sd * off, y = T.py[i];
    dummy.position.set(x, y + 4.5, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); poles.setMatrixAt(pn++, dummy.matrix);
    col.set(sd < 0 ? '#18f0ff' : '#ff2bd6'); glowPts.push(x, y + 9.4, z); glowCol.push(col.r, col.g, col.b);
    if (i % 24 === 0 && sn < signs.count) {
      dummy.position.set(x + T.rx[i] * sd * 3, y + 14, z + T.rz[i] * sd * 3); dummy.rotation.set(0, Math.atan2(T.rx[i], T.rz[i]) + Math.PI / 2, 0); dummy.scale.set(11, 4, 0.6); dummy.updateMatrix();
      signs.setMatrixAt(sn, dummy.matrix); signs.setColorAt(sn, col.set(NEON[sn % NEON.length])); sn++;
      glowPts.push(dummy.position.x, dummy.position.y, dummy.position.z); glowCol.push(col.r * 0.8, col.g * 0.8, col.b * 0.8);
    }
  }
  poles.count = pn; signs.count = sn; root.add(poles, signs);
  // halos aditivos (sustituyen al bloom en la miniatura)
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(glowCol, 3));
  const gm = new THREE.PointsMaterial({ size: ext * 0.07, map: haloTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }); mats.push(gm);
  root.add(new THREE.Points(gg, gm));
  // resplandor rosado de la ciudad sobre el suelo
  const pool = new THREE.Mesh(new THREE.CircleGeometry(ext * 1.2, 48), new THREE.MeshBasicMaterial({ map: haloTex(), color: 0x6a1a9a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  mats.push(pool.material); pool.rotation.x = -Math.PI / 2; pool.position.set(cx, Math.min(...T.py.slice(0, 1)) - 0.4, cz); root.add(pool);
}
function trackShot(def, theme, w = 480, h = 300) {
  const key3 = def.id + w + 'x' + h; if (shots[key3]) return shots[key3];
  if (!ensure()) return null;
  const S = trackShape(def), T = S.T, N = T.N, hw = T.hw, night = theme.time === 'night', dusk = theme.time === 'dusk';
  const sc = new THREE.Scene(); const root = new THREE.Group(); sc.add(root);
  sc.environment = scene.environment;
  // límites
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9, ymin = 1e9; for (let i = 0; i < N; i++) { a = Math.min(a, T.px[i]); b = Math.max(b, T.px[i]); c = Math.min(c, T.pz[i]); d = Math.max(d, T.pz[i]); ymin = Math.min(ymin, T.py[i]); }
  const cx = (a + b) / 2, cz = (c + d) / 2, ext = Math.max(b - a, d - c);
  const W = hw * 1.9;    // calzada exagerada para que se lea a este tamaño
  const mats = [];
  const M = (o) => { const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8, side: THREE.DoubleSide }, o)); mats.push(m); return m; };
  // suelo con un borde suave
  const ground = new THREE.Mesh(new THREE.CircleGeometry(ext * 1.6, 64), M({ color: theme.off })); ground.rotation.x = -Math.PI / 2; ground.position.set(cx, ymin - 0.6, cz); ground.receiveShadow = true; root.add(ground);
  const outer = new THREE.Mesh(new THREE.RingGeometry(ext * 1.6, ext * 2.6, 64), M({ color: theme.outside })); outer.rotation.x = -Math.PI / 2; outer.position.set(cx, ymin - 0.65, cz); root.add(outer);
  // relleno bajo la pista (terraplén) y calzada
  const embank = ribbon(S, -W - 9, W + 9, -0.25, (j, col) => col.set(theme.outside).lerp(new THREE.Color(theme.off), 0.4), 2);
  root.add(new THREE.Mesh(embank, M({ vertexColors: true })));
  const road = new THREE.Mesh(ribbon(S, -W, W, 0.15, (j, col) => col.set(theme.road), 2), M({ vertexColors: true, roughness: 0.55 })); road.receiveShadow = true; root.add(road);
  const c0 = new THREE.Color(theme.curb[0]), c1 = new THREE.Color(theme.curb[1]);
  const curbF = (j, col) => col.copy((j >> 1) % 2 ? c0 : c1);
  const curbM = M({ vertexColors: true, roughness: 0.4, emissive: night ? 0xffffff : 0x000000, emissiveIntensity: night ? 0.0 : 0 });
  for (const s of [-1, 1]) { const g = ribbon(S, s * W, s * (W + 4.5), 0.3, curbF, 2); const m = new THREE.Mesh(g, night ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) : curbM); root.add(m); }
  // línea central discontinua
  const dash = new THREE.Mesh(ribbon(S, -0.9, 0.9, 0.32, (j, col) => col.set((j >> 2) % 2 ? theme.road : '#ffffff'), 2), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, side: THREE.DoubleSide })); root.add(dash);
  // salida a cuadros + arco
  { const i0 = 0, cv = document.createElement('canvas'); cv.width = 64; cv.height = 16; const g = cv.getContext('2d'); for (let x = 0; x < 8; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
    const tx = new THREE.CanvasTexture(cv); tx.magFilter = THREE.NearestFilter;
    const sl = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 7), new THREE.MeshBasicMaterial({ map: tx })); sl.rotation.x = -Math.PI / 2; sl.rotation.z = Math.atan2(T.rx[i0], T.rz[i0]) - Math.PI / 2; sl.position.set(T.px[i0], T.py[i0] + 0.4, T.pz[i0]); root.add(sl);
    const archM = M({ color: theme.curb[1], roughness: 0.4, emissive: night ? theme.curb[1] : 0x000000, emissiveIntensity: night ? 1 : 0 });
    const arch = new THREE.Group(); for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(3, 18, 3), archM); p.position.set(s * (W + 4), 9, 0); p.castShadow = true; arch.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 11, 4, 3), M({ color: 0xffffff, roughness: 0.4 })); beam.position.y = 18; beam.castShadow = true; arch.add(beam);
    arch.position.set(T.px[i0], T.py[i0], T.pz[i0]); arch.rotation.y = Math.atan2(T.rx[i0], T.rz[i0]); root.add(arch); }
  // decorado del tema (instanciado), fuera de la pista
  const r = rng(def.seed * 7 + 1), pts = [];
  for (let tries = 0; tries < 2600 && pts.length < 170; tries++) {
    const x = cx + (r() - 0.5) * ext * 1.9, z = cz + (r() - 0.5) * ext * 1.9; if (Math.hypot(x - cx, z - cz) > ext * 1.25) continue;
    let md = 1e9, mi = 0; for (let i = 0; i < N; i += 3) { const dd = (T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2; if (dd < md) { md = dd; mi = i; } }
    md = Math.sqrt(md); if (md < W + 14 || md > W + 90) continue; pts.push([x, z, T.py[mi], md]);
  }
  const dummy = new THREE.Object3D(); const kind = def.theme;
  if (kind === 'neon') neonDecor(root, S, W, def, mats, M, cx, cz, ext);
  const parts = kind === 'valle' ? [[new THREE.CylinderGeometry(1.2, 1.6, 7, 6), '#7a4a26', 3.5, 1], [new THREE.IcosahedronGeometry(6, 1), null, 10, 1]]
    : kind === 'dunas' ? [[new THREE.CylinderGeometry(1.8, 2.2, 14, 8), '#2f9a45', 7, 1], [new THREE.DodecahedronGeometry(5, 0), '#c8743a', 1.5, 0.6]]
    : kind === 'pico' ? [[new THREE.ConeGeometry(5.5, 16, 7), '#1f6a5e', 9, 1], [new THREE.ConeGeometry(3, 6, 7), '#ffffff', 15, 1]]
    : [[new THREE.BoxGeometry(12, 1, 12), '#1a0d3a', 0, 1], [new THREE.BoxGeometry(12.4, 1.2, 12.4), null, 0, 1]];
  const leaf = ['#3fa63a', '#2f8a2a', '#ff8fbf', '#5fc04a'];
  if (kind !== 'neon') parts.forEach(([geo, colr, yOff, prob], pi) => {
    const im = new THREE.InstancedMesh(geo, M({ color: 0xffffff, roughness: 0.7, emissive: kind === 'neon' && pi === 1 ? 0xffffff : 0x000000, emissiveIntensity: kind === 'neon' && pi === 1 ? 0.9 : 0 }), pts.length);
    im.castShadow = true; let n = 0; const cc = new THREE.Color(); const rr = rng(def.seed + pi * 13);
    for (const [x, z, y] of pts) {
      const s = 0.8 + rr() * 0.7, hh = kind === 'neon' ? 12 + rr() * 50 : 1; if (rr() > prob && pi > 0) { continue; }
      if (kind === 'neon') { dummy.position.set(x, y + (pi === 0 ? hh / 2 : hh + 0.6), z); dummy.scale.set(s, pi === 0 ? hh : 1, s); }
      else { dummy.position.set(x, y - 0.5 + yOff * s, z); dummy.scale.setScalar(s); }
      dummy.rotation.y = rr() * 6; dummy.updateMatrix(); im.setMatrixAt(n, dummy.matrix);
      cc.set(colr || (kind === 'neon' ? ['#18f0ff', '#ff2bd6', '#ffe14a'][n % 3] : leaf[n % 4])); im.setColorAt(n, cc); n++;
    }
    im.count = n; root.add(im);
  });
  // luces del tema
  const sun = new THREE.Vector3(...theme.sun).normalize();
  const hemi = new THREE.HemisphereLight(night ? 0x8a5cff : theme.sky[1], night ? 0x2a1050 : theme.outside, night ? 1.1 : dusk ? 0.9 : 1.2); sc.add(hemi);
  const dl = new THREE.DirectionalLight(theme.sunColor, night ? 0.8 : 2.4); dl.position.copy(sun).multiplyScalar(ext); dl.position.x += cx; dl.position.z += cz; dl.target.position.set(cx, 0, cz); sc.add(dl, dl.target);
  dl.castShadow = true; dl.shadow.mapSize.set(1024, 1024); Object.assign(dl.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: ext * 3 }); dl.shadow.bias = -0.001;
  sc.fog = new THREE.Fog(theme.fog, ext * 1.9, ext * 4.5);
  // cámara oblicua desde la esquina de salida
  const cam = new THREE.PerspectiveCamera(30, w / h, 1, ext * 8);
  const ang = Math.atan2(T.px[0] - cx, T.pz[0] - cz) + 0.5;
  const dist = ext * (night ? 1.02 : 1.25); cam.position.set(cx + Math.sin(ang) * dist, ext * (night ? 0.3 : 0.46), cz + Math.cos(ang) * dist); cam.lookAt(cx, ymin - ext * (night ? 0.02 : 0.12), cz);
  const ow = R.domElement.width, oh = R.domElement.height, opr = R.getPixelRatio();
  R.setPixelRatio(1); R.setSize(w, h, false); R.render(sc, cam);
  const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').drawImage(R.domElement, 0, 0);
  R.setPixelRatio(opr); R.setSize(ow / opr, oh / opr, false);
  dl.shadow.map && dl.shadow.map.dispose();
  root.traverse(o => { if (o.geometry) o.geometry.dispose(); }); mats.forEach(m => m.dispose());
  return (shots[key3] = out);
}

export const preview = { showChar, cheer, title, hero, podium, portrait, trackShot, stop() { mode = null; if (raf) cancelAnimationFrame(raf); raf = 0; }, get ok() { return ensure(); } };
window.__pv = () => ({ scene, camera, charCur, R, mode });
