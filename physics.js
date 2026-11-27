// =====================================================================
// physics.js — FÍSICA DEL KART (propiedad: especialista de jugabilidad)
//
// createKart(char, slot, track, isPlayer) → estado k (objeto plano; otros módulos lo LEEN):
//   pos:Vector3, heading θ (forward=(sinθ,0,cosθ)), vel:Vector3 (m/s, horizontal en x/z + vy en y),
//   s (velocidad motor m/s, con signo), grounded, normal:Vector3 (normal del suelo suavizada),
//   steerVis (-1..1 suavizado para animar ruedas), drift (-1|0|1), driftT, driftLvl (0..3),
//   boostT, boostPow, spinT, spinA, shield, starT, item, itemN, roul, roulItem,
//   surf ('road'|'off'|'wall'), lat, idx, prog (muestras recorridas), lap, finished, ftime, place,
//   airT, trick (bool), trickT, hitFlash, ch (piloto), ci, isPlayer, events[] (se vacía cada frame)
//   — campos añadidos (v2) —
//   draftT     s de rebufo cargado (0..DRAFT_FULL); draftOn true mientras está en la estela de otro kart
//   draftFrac  0..1 carga de rebufo (para líneas de viento / sonido)
//   shrinkT    s restantes de chisporroteo azul tras la onda de choque (sólo visual)
//   invT       s de invulnerabilidad tras un golpe (el modelo ya parpadea con hitFlash)
//   airKind    'hop'|'ramp'|'crest'|null — tipo de vuelo actual
//   trickDir   -1|0|1 dirección de la pirueta (para animarla: 0 = mortal hacia delante)
//   wallT      s desde el último choque contra muro (0 = ahora mismo)
//   steerIn    dirección suavizada que usa la física (−1..1)
//   slip       ángulo de deslizamiento × velocidad (m/s) — para chirridos/humo
//   gvy        (v3) velocidad vertical del suelo bajo el kart, suavizada (m/s). grounded sigue true si el kart
//              flota < 0.32 m sobre una cresta suave (sin micro-saltos); airKind 'crest' = despegue en loma (T.crests)
//   Mini-turbo v3: carga 0.7 / 1.5 / 2.5 s (×0.7–1.3 según abras/cierres); DRIFT_BASE/DRIFT_RANGE exportados (IA)
// stepKart(k, ctl, T, dt, opts) — ctl = {up, down, steer(-1..1), drift(bool), driftPressed(bool)}
//   opts = {maxMul, cc, raceOn}
// Eventos que emite en k.events (strings): 'hop','land','bigLand','bump','wall','miniturbo1..3',
//   'pad','trick','trickBoost','offroad'
//   — nuevos — 'slipstream' (turbo de rebufo), 'driftLvl1..3' (cambia el color de las chispas),
//   'kartBump','hit','shieldPop'
// collideKarts(karts)  (llamar 1 vez por paso de 1/60 s; además calcula el rebufo), hitKart(k, kind) → bool
// =====================================================================
import * as THREE from 'three';
import { BASE_MAX, GRAVITY, CC, clamp, lerp, wrapA, rand } from './config.js';
import { OFF } from './track.js';

export const KART_R = 1.05;   // radio de colisión del kart (m)
export const DRAFT_FULL = 1.4; // s detrás de otro kart para ganar el turbo de rebufo

// ---- constantes de manejo ----
const STEER_RATE = 2.2;           // rad/s de giro normal (manejo medio, baja velocidad)
export const DRIFT_BASE = 1.24, DRIFT_RANGE = 0.9; // derrape: giro = base ± rango según abras/cierres (rad/s)
const HOP_VY = 4.4;
const MT_LVL = [0, 0.7, 1.5, 2.5];               // carga necesaria para cada nivel de mini-turbo (azul / naranja / morado)
const MT_TIME = [0, 0.55, 1.0, 1.55], MT_POW = [0, 1.30, 1.33, 1.37];
const PAD_TIME = 1.15, PAD_POW = 1.42;
const FLOAT_GAP = 0.32;           // holgura máx. sobre el suelo que aún cuenta como "en suelo" (crestas suaves)

export function createKart(ch, ci, slot, T, isPlayer) {
  const g = T.gridSlot(slot);
  const s = T.surfaceAt(g.pos.x, g.pos.z, g.i);
  return {
    ch, ci, isPlayer, pos: new THREE.Vector3(g.pos.x, s.h, g.pos.z), heading: g.heading, vel: new THREE.Vector3(), s: 0,
    grounded: true, normal: s.normal.clone(), steerVis: 0, drift: 0, driftT: 0, driftLvl: 0, boostT: 0, boostPow: 1.4,
    spinT: 0, spinA: 0, shield: 0, starT: 0, item: null, itemN: 0, roul: 0, roulItem: null,
    surf: 'road', lat: g.lat, idx: g.i, prog: g.prog, lap: 0, finished: false, ftime: 0, place: slot + 1, lapTimes: [], lastLapT: 0,
    airT: 0, trick: false, trickT: 0, trickDir: 0, hitFlash: 0, bumpCD: 0, hopLock: false, startHeld: 0, early: false,
    events: [], wrongT: 0, stuckT: 0, exitCD: 0, slip: 0, groundH: s.h, gvy: 0,
    // v2
    steerIn: 0, draftT: 0, draftOn: false, draftFrac: 0, shrinkT: 0, invT: 0, airKind: null, wallT: 9,
    hopAir: false, jumpBuf: 0, sincePress: 9, launchT: 9, driftGrace: 0, extX: 0, extZ: 0, offT: 0,
    ai: { off: rand(-4, 4), offT: rand(1, 3), itemT: rand(1, 4), skill: isPlayer ? 1 : rand(0.97, 1.0) },
  };
}

const _f = new THREE.Vector3();
const NOCTL = { up: 0, down: 0, steer: 0, drift: false, driftPressed: false };

function endDrift(k, give) {
  const ev = k.events;
  if (give && k.driftLvl > 0 && k.spinT <= 0) {
    const L = k.driftLvl; k.boostPow = Math.max(k.boostT > 0 ? k.boostPow : 0, MT_POW[L]); k.boostT = Math.max(k.boostT, MT_TIME[L]);
    ev.push('miniturbo' + L);
  }
  k.drift = 0; k.driftT = 0; k.driftLvl = 0;
}

export function stepKart(k, c, T, dt, opts) {
  const cc = CC[opts.cc];
  const ev = k.events;
  if (k.spinT > 0) { k.spinT -= dt; k.spinA += dt * 13; c = NOCTL; if (k.spinT <= 0) { k.spinT = 0; k.spinA = 0; } }
  if (k.hitFlash > 0) k.hitFlash -= dt;
  if (k.bumpCD > 0) k.bumpCD -= dt;
  if (k.shield > 0) k.shield -= dt;
  if (k.invT > 0) k.invT -= dt;
  if (k.shrinkT > 0) k.shrinkT -= dt;
  if (k.trickT > 0) k.trickT -= dt;
  k.wallT += dt; k.sincePress += dt; k.launchT += dt;
  if (k.jumpBuf > 0) k.jumpBuf -= dt;
  if (k.driftGrace > 0) k.driftGrace -= dt;
  if (c.driftPressed) { k.jumpBuf = 0.14; k.sincePress = 0; }

  // ---- dirección suavizada (precisa pero sin tirones con teclado) ----
  const tgt = c.steer || 0;
  const rate = (tgt * k.steerIn < 0 ? 16 : 9) * dt;
  k.steerIn += clamp(tgt - k.steerIn, -rate, rate);
  if (Math.abs(tgt - k.steerIn) < 0.02) k.steerIn = tgt;
  const steer = k.steerIn;

  // ---- velocidad máxima efectiva ----
  let maxS = BASE_MAX * cc.mul * k.ch.spd * (opts.maxMul || 1);
  const off = k.surf === 'off' && k.grounded;
  if (off) {
    k.offT += dt;
    if (k.starT > 0) maxS *= 1; else if (k.boostT > 0) maxS *= 0.9; else maxS *= 0.52 + 0.04 * (k.ch.wt - 3) * 0.5;
  } else k.offT = 0;
  if (k.starT > 0) { maxS *= 1.12; k.starT -= dt; }
  if (k.draftOn) maxS *= 1.035;
  if (k.boostT > 0) { maxS *= k.boostPow; k.boostT -= dt; if (k.boostT < 0) k.boostT = 0; }

  // ---- motor ----
  if (k.grounded) {
    const r = k.s / maxS;
    if (c.up && k.s < maxS) {
      // curva de par: fuerte desde parado, se suaviza al acercarse a la punta (~2.6 s a 95%)
      k.s += maxS * 0.95 * k.ch.acc * Math.pow(Math.max(0, 1 - r), 0.62) * dt;
      if (k.s > maxS) k.s = maxS;
    } else if (c.down) k.s -= (k.s > 0.5 ? 30 : 12) * dt;
    else if (!c.up) k.s -= (k.s * 0.55 + Math.sign(k.s) * 1.5) * dt;
    if (k.s > maxS) k.s -= (k.s - maxS) * (off ? 3.2 : 1.25) * dt;
    if (k.boostT > 0 && k.s < maxS) k.s += (maxS - k.s) * 7 * dt;
    // pendiente: cuesta abajo acelera un poco, cuesta arriba frena un poco
    k.s -= T.grade[k.idx] * GRAVITY * 0.3 * dt * (k.s >= 0 ? 1 : -1);
  }
  k.s = clamp(k.s, -9, 75);

  // ---- salto / derrape / piruetas ----
  if (k.jumpBuf > 0 && k.grounded && k.drift === 0 && k.spinT <= 0 && k.launchT > 0.05) {
    k.vel.y = HOP_VY; k.grounded = false; k.hopLock = true; k.hopAir = true; k.airKind = 'hop'; k.airT = 0; k.jumpBuf = 0;
    k.driftGrace = 0; ev.push('hop');
  }
  // pirueta: pulsar salto justo al despegar de rampa / cresta (o al saltar en el borde)
  if (!k.grounded && !k.trick && k.airKind && k.airKind !== 'hop' && k.launchT < 0.4 && k.sincePress < 0.28 && k.spinT <= 0) {
    k.trick = true; k.trickT = 0.55; k.trickDir = steer > 0.4 ? 1 : steer < -0.4 ? -1 : 0; ev.push('trick');
  }
  const canDrift = c.drift && k.s > 10 && k.spinT <= 0 && Math.abs(c.steer) > 0.2;
  if (k.drift === 0 && canDrift && ((!k.grounded && k.hopAir) || k.driftGrace > 0)) {
    k.drift = Math.sign(c.steer); k.driftT = 0; k.driftLvl = 0; k.driftGrace = 0;
  }
  if (k.drift !== 0) {
    if (!c.drift || k.s < 8 || k.spinT > 0) endDrift(k, true);
    else if (k.grounded) {
      const rel = clamp(steer * k.drift, -1, 1);
      // carga: cerrar el derrape carga más rápido, abrirlo más lento (nunca se para salvo en hierba)
      if (!off) k.driftT += dt * (1 + 0.3 * rel);
      const lvl = k.driftT > MT_LVL[3] ? 3 : k.driftT > MT_LVL[2] ? 2 : k.driftT > MT_LVL[1] ? 1 : 0;
      if (lvl > k.driftLvl) ev.push('driftLvl' + lvl);
      k.driftLvl = lvl;
    }
  }

  // ---- giro ----
  const as = Math.abs(k.s);
  const sfac = clamp(as / 6, 0, 1) * (1 - 0.26 * clamp(as / (BASE_MAX * 1.25), 0, 1));
  const dir = k.s >= 0 ? 1 : -1;
  let turn;
  if (k.drift !== 0) turn = k.drift * (DRIFT_BASE + DRIFT_RANGE * clamp(steer * k.drift, -1, 1)) * (0.75 + 0.25 * k.ch.hand) * sfac;
  else turn = steer * STEER_RATE * k.ch.hand * sfac * dir;
  if (!k.grounded) turn *= k.airKind === 'hop' ? 1.0 : 0.3;
  if (k.spinT > 0) turn = 0;
  k.heading = wrapA(k.heading - turn * dt);   // steer>0 (derecha) ⇒ θ disminuye
  k.steerVis = lerp(k.steerVis, c.steer || 0, Math.min(1, dt * 10));

  // ---- velocidad horizontal: dirección con agarre, módulo sin pérdidas raras ----
  {
    const vx = k.vel.x, vz = k.vel.z; let mag = Math.hypot(vx, vz);
    const fwdA = k.s >= 0 ? k.heading : k.heading + Math.PI;
    let ang = mag > 0.5 ? Math.atan2(vx, vz) : fwdA;
    let gr;
    if (!k.grounded) gr = k.airKind === 'hop' ? 6 : 0.8;
    else if (k.spinT > 0) gr = 1.6;
    else if (k.drift !== 0) gr = 5.2 * (T.grip < 1 ? 0.85 : 1);
    else gr = (off ? 7 : 11) * T.grip;
    const da = wrapA(fwdA - ang);
    ang += da * Math.min(1, gr * dt);
    const target = Math.abs(k.s) * Math.max(0.25, Math.cos(Math.min(1.4, Math.abs(wrapA(fwdA - ang)))) * 0.15 + 0.85);
    if (k.grounded) mag += (target - mag) * Math.min(1, 10 * dt);
    else mag += (target - mag) * Math.min(1, 0.8 * dt);
    k.vel.x = Math.sin(ang) * mag; k.vel.z = Math.cos(ang) * mag;
    k.slip = Math.abs(wrapA(fwdA - ang)) * mag;
    if (!k.grounded) k.s = lerp(k.s, Math.sign(k.s) * mag, Math.min(1, dt * 2)); // conservar el impulso del salto
  }
  // empujones externos (colisiones kart-kart): se disipan solos
  k.pos.x += (k.vel.x + k.extX) * dt; k.pos.z += (k.vel.z + k.extZ) * dt;
  const ed = Math.exp(-5.5 * dt); k.extX *= ed; k.extZ *= ed;

  // ---- pista: índice, progreso, muros ----
  const prev = k.idx;
  let sf = T.surfaceAt(k.pos.x, k.pos.z, k.idx);
  k.idx = sf.i;
  let dI = k.idx - prev; if (dI > T.N / 2) dI -= T.N; if (dI < -T.N / 2) dI += T.N; k.prog += dI;
  const lim = T.hw + OFF - 1.0;
  if (Math.abs(sf.lat) > lim) {
    const sg = Math.sign(sf.lat), wx = T.rx[sf.i] * sg, wz = T.rz[sf.i] * sg, pen = Math.abs(sf.lat) - lim;
    k.pos.x -= wx * pen; k.pos.z -= wz * pen;
    const vn = k.vel.x * wx + k.vel.z * wz, mag = Math.hypot(k.vel.x, k.vel.z) || 1;
    const en = k.extX * wx + k.extZ * wz; if (en > 0) { k.extX -= wx * en * 1.3; k.extZ -= wz * en * 1.3; }
    if (vn > 0) {
      const impact = clamp(vn / mag, 0, 1);    // seno del ángulo de choque
      k.vel.x -= wx * vn * 1.25; k.vel.z -= wz * vn * 1.25;   // pequeño rebote
      if (vn > 3.5) {
        k.s *= 1 - 0.5 * impact * impact - 0.08 * impact;   // rozar = casi nada; de frente = duele
        if (k.bumpCD <= 0) { k.bumpCD = 0.3; ev.push('wall'); k.wallT = 0; }
        if (impact > 0.55 && k.drift) endDrift(k, false);
      }
      // reorientar suavemente el morro hacia la pista (anti-frustración)
      const da = wrapA(T.heading[sf.i] - k.heading);
      if (Math.abs(da) < 1.7 && k.s >= 0) k.heading = wrapA(k.heading + da * Math.min(1, (2 + 7 * impact) * dt));
    }
    sf = T.surfaceAt(k.pos.x, k.pos.z, k.idx);
  }
  // obstáculos (props)
  for (const o of T.colliders) {
    const ox = k.pos.x - o.x, oz = k.pos.z - o.z, rr = o.r + KART_R; if (Math.abs(ox) > rr || Math.abs(oz) > rr) continue;
    const d = Math.hypot(ox, oz);
    if (d < rr && d > 1e-4) {
      const nx = ox / d, nz = oz / d; k.pos.x += nx * (rr - d); k.pos.z += nz * (rr - d);
      const vn = k.vel.x * nx + k.vel.z * nz, mag = Math.hypot(k.vel.x, k.vel.z) || 1;
      if (vn < 0) {
        const impact = clamp(-vn / mag, 0, 1);
        k.vel.x -= nx * vn * 1.4; k.vel.z -= nz * vn * 1.4;
        if (-vn > 3) { k.s *= 1 - 0.55 * impact; if (k.bumpCD <= 0) { k.bumpCD = 0.4; ev.push('bump'); k.wallT = 0; } }
      }
    }
  }
  k.lat = sf.lat; k.surf = sf.type;

  // ---- vertical: seguir el suelo, despegar en crestas y rampas ----
  // En suelo, vel.y = velocidad vertical del suelo bajo el kart (suavizada). Si el suelo "se aleja" más rápido
  // que la gravedad (cresta pronunciada / borde de rampa) el kart sigue su parábola: mientras la holgura sea
  // pequeña (< FLOAT_GAP) cuenta como en suelo (sin micro-saltos que corten el derrape) y si crece, despega.
  const h = sf.h;
  const wasG = k.grounded;
  const g = GRAVITY * (k.airKind === 'hop' ? 1.0 : k.vel.y > 0 ? 0.82 : 0.95);
  k.vel.y -= g * dt;
  let ny = k.pos.y + k.vel.y * dt;
  const rampEdge = T.rampH[sf.i] === 0 && T.rampH[(sf.i - 1 + T.N) % T.N] > 0;
  if (ny <= h) {
    if (!wasG) {
      const impact = -k.vel.y;
      const wasHop = k.airKind === 'hop';
      if (!wasHop || k.airT > 0.45) ev.push(impact > 10 ? 'bigLand' : 'land');
      if (k.trick) { k.trick = false; k.boostT = Math.max(k.boostT, 1.0); k.boostPow = Math.max(k.boostPow, 1.38); ev.push('trickBoost'); }
      if (wasHop) k.driftGrace = 0.16;          // permite iniciar el derrape justo al aterrizar
      // aterrizaje suave: un golpe fuerte sólo frena un pelín (nada si hiciste pirueta)
      if (impact > 14 && !k.trickT) k.s *= 0.97;
      k.airT = 0; k.hopAir = false; k.airKind = null; k.trickDir = 0; k.gvy = 0;
      // aterriza con dirección y derrape pulsados → arranca el derrape
      if (wasHop && k.drift === 0 && canDrift) { k.drift = Math.sign(c.steer); k.driftT = 0; k.driftLvl = 0; k.driftGrace = 0; }
    }
    const raw = clamp((h - k.groundH) / dt, -25, 16);
    k.gvy += (raw - k.gvy) * Math.min(1, dt * 30);
    k.vel.y = k.gvy;
    ny = h; k.grounded = true;
  } else if (wasG && !rampEdge && ny - h < FLOAT_GAP && k.airKind !== 'hop') {
    k.grounded = true;                       // flotando unos cm sobre una cresta suave: sigue en suelo
    const raw = clamp((h - k.groundH) / dt, -25, 16);
    k.gvy += (raw - k.gvy) * Math.min(1, dt * 30);
  } else {
    if (wasG) { k.airKind = rampEdge || T.rampH[sf.i] > 0 ? 'ramp' : 'crest'; k.launchT = 0; k.airT = 0; }
    // salto pulsado en el borde: el suelo cae bajo el kart → cuenta como despegue (permite pirueta)
    if (k.airKind === 'hop' && ny - h > 1.1) { k.airKind = 'ramp'; k.launchT = 0; }
    k.grounded = false; k.airT += dt;
  }
  k.pos.y = ny; k.groundH = h;
  // normal suavizada (para inclinar el modelo)
  const nt = Math.min(1, dt * (k.grounded ? 12 : 2));
  k.normal.lerp(k.grounded ? sf.normal : _f.set(0, 1, 0), nt).normalize();

  // turbo de suelo
  for (const p of T.pads) {
    const ox = k.pos.x - p.pos.x, oz = k.pos.z - p.pos.z;
    if (ox * ox + oz * oz > 40) continue;
    const al = ox * Math.sin(p.heading) + oz * Math.cos(p.heading), ac = ox * T.rx[p.i] + oz * T.rz[p.i];
    if (Math.abs(al) < 3.3 && Math.abs(ac) < 2.6 && k.pos.y - h < 0.8) { if (k.boostT < PAD_TIME - 0.2) ev.push('pad'); k.boostT = Math.max(k.boostT, PAD_TIME); k.boostPow = PAD_POW; }
  }
  if (off && Math.abs(k.s) > 6) ev.push('offroad');
}

export function hitKart(k, kind) {
  if (k.starT > 0) return false;
  if (kind !== 'rayo' && k.invT > 0) return false;
  if (k.shield > 0) { k.shield = 0; k.invT = 0.4; k.events.push('shieldPop'); return false; }
  const oil = kind === 'aceite';
  k.spinT = oil ? 0.8 : kind === 'rayo' ? 0.7 : kind === 'star' ? 0.9 : 1.15;
  k.s *= oil ? 0.6 : kind === 'rayo' ? 0.5 : 0.35;
  k.drift = 0; k.driftT = 0; k.driftLvl = 0; k.boostT = 0; k.hitFlash = 1; k.trick = false;
  k.invT = k.spinT + 0.9;
  if (!oil) { k.vel.y = kind === 'rayo' ? 3 : 6.5; k.grounded = false; k.airKind = 'hop'; }
  k.events.push('hit');
  return true;
}

const DT = 1 / 60;
export function collideKarts(ks) {
  // ---- choques kart-kart con peso ----
  for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) {
    const A = ks[a], B = ks[b]; const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z; const d2 = dx * dx + dz * dz;
    const RA = KART_R, RB = KART_R, R = RA + RB;
    if (d2 > R * R || d2 < 1e-6 || Math.abs(A.pos.y - B.pos.y) > 1.2) continue;
    if (A.starT > 0 && B.starT <= 0) { hitKart(B, 'star'); continue; }
    if (B.starT > 0 && A.starT <= 0) { hitKart(A, 'star'); continue; }
    // gigante contra encogido: lo aplasta
    const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, ov = R - d;
    const wa = A.ch.wt + 2 + (A.boostT > 0 ? 1.5 : 0), wb = B.ch.wt + 2 + (B.boostT > 0 ? 1.5 : 0), tot = wa + wb;
    A.pos.x -= nx * ov * wb / tot; A.pos.z -= nz * ov * wb / tot; B.pos.x += nx * ov * wa / tot; B.pos.z += nz * ov * wa / tot;
    const rv = (B.vel.x + B.extX - A.vel.x - A.extX) * nx + (B.vel.z + B.extZ - A.vel.z - A.extZ) * nz;
    if (rv < 0) {
      const j = -(1 + 0.9) * rv / (1 / wa + 1 / wb) + 6;  // + empujón mínimo para que se note
      A.extX -= j / wa * nx; A.extZ -= j / wa * nz; B.extX += j / wb * nx; B.extZ += j / wb * nz;
      // el impacto frontal/trasero reparte velocidad del motor
      const fa = Math.abs(Math.sin(A.heading) * nx + Math.cos(A.heading) * nz), fb = Math.abs(Math.sin(B.heading) * nx + Math.cos(B.heading) * nz);
      A.s *= 1 - 0.12 * fa * wb / tot; B.s *= 1 - 0.12 * fb * wa / tot;
      if (-rv > 3 && A.bumpCD <= 0) { A.events.push('kartBump'); A.bumpCD = 0.25; }
      if (-rv > 3 && B.bumpCD <= 0) { B.events.push('kartBump'); B.bumpCD = 0.25; }
    }
  }
  // ---- rebufo: ir en la estela de otro kart carga un turbo ----
  for (const A of ks) {
    let on = false;
    if (A.grounded && A.s > 17 && A.spinT <= 0 && A.boostT <= 0) {
      const fx = Math.sin(A.heading), fz = Math.cos(A.heading);
      for (const B of ks) {
        if (B === A || B.s < 14) continue;
        const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z;
        const al = dx * fx + dz * fz; if (al < 2.6 || al > 22) continue;
        const lt = Math.abs(dx * fz - dz * fx); if (lt > 1.5 + al * 0.05) continue;
        if (Math.cos(B.heading - A.heading) < 0.85) continue;
        on = true; break;
      }
    }
    A.draftOn = on;
    if (on) {
      A.draftT += DT;
      if (A.draftT >= DRAFT_FULL) { A.draftT = 0; A.boostPow = Math.max(1.32, A.boostT > 0 ? A.boostPow : 0); A.boostT = Math.max(A.boostT, 1.1); A.events.push('slipstream'); }
    } else A.draftT = Math.max(0, A.draftT - DT * 1.5);
    A.draftFrac = A.draftT / DRAFT_FULL;
  }
}
