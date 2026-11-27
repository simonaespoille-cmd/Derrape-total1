// =====================================================================
// ai.js — PILOTOS CONTROLADOS POR LA MÁQUINA (propiedad: especialista de jugabilidad)
// aiControl(k, game, dt) → ctl {up, down, steer, drift, driftPressed, item, itemBack}
//
// Conduce sobre la trazada ideal de la pista (T.line, mínima curvatura) con persecución pura
// invirtiendo el modelo de giro de physics.js → trazadas limpias por el vértice. Derrapa de verdad
// (salto + derrape + mini-turbo) en las curvas con suficiente longitud, adelanta esquivando, evita
// trampas, recoge cajas, usa atajos con turbo y gasta objetos con criterio. Dificultad por cilindrada.
// También lo usa el piloto automático del jugador (window.__autopilot).
// =====================================================================
import { clamp, wrapA, BASE_MAX, rand } from './config.js';
import { kartAhead } from './items.js';
import { OFF } from './track.js';
import { DRIFT_BASE, DRIFT_RANGE } from './physics.js';

// parámetros por cilindrada: [nivel máx. de mini-turbo, umbral de curvatura para derrapar, ruido de dirección, prob. atajo, reacción objetos]
const DIFF = [
  { lvl: 1, thr: 0.03, noise: 0.10, cut: 0.15, react: 1.6, look: 1.15, trick: 0.55 },
  { lvl: 2, thr: 0.024, noise: 0.06, cut: 0.4, react: 1.0, look: 1.05, trick: 0.8 },
  { lvl: 3, thr: 0.02, noise: 0.03, cut: 0.75, react: 0.6, look: 1.0, trick: 0.95 },
];

function initAI(k, game) {
  const ai = k.ai;
  ai.init = true;
  ai.pref = rand(-1, 1) * 2.2;      // preferencia lateral propia (que no vayan en fila india)
  ai.offCur = 0; ai.avoid = 0; ai.avoidT = 0;
  ai.dState = 0;                    // 0 nada, 1 saltando, 2 derrapando
  ai.dDir = 0; ai.relT = 0; ai.tgtLvl = 0; ai.noiseT = 0; ai.noise = 0; ai.cut = null; ai.cutRoll = -1;
  ai.mistakeT = rand(8, 20);
  ai.useCut = Math.random();
}

function turnModel(k) {
  const as = Math.abs(k.s);
  return clamp(as / 6, 0, 1) * (1 - 0.26 * clamp(as / (BASE_MAX * 1.25), 0, 1));
}

export function aiControl(k, game, dt) {
  const T = game.T, N = T.N, ai = k.ai;
  if (!ai.init) initAI(k, game);
  const D = DIFF[clamp(game.cc | 0, 0, 2)];
  const line = T.line, lc = T.lineCurv;
  const v = Math.max(4, Math.hypot(k.vel.x, k.vel.z));

  // ---------- curva que viene ----------
  let cSign = 0, cLen = 0, cMax = 0, cStart = -1;
  for (let j = 2; j < 40; j++) {
    const c = lc[(k.idx + j) % N];
    if (cStart < 0) { if (Math.abs(c) > D.thr) { cStart = j; cSign = Math.sign(c); cMax = Math.abs(c); cLen = 1; } else if (j > 10) break; }
    else { if (c * cSign > D.thr * 0.45) { cLen++; cMax = Math.max(cMax, Math.abs(c)); } else break; }
  }
  const cornerNear = cStart >= 0 && cStart < 8;

  // ---------- atajo ----------
  if (!ai.cut) for (const sc of T.shortcuts) {
    let d = sc.i0 - k.idx; if (d < 0) d += N;
    if (d > 3 && d < 30) {
      const hasT = k.item === 'turbo' || k.item === 'turbo3' || k.item === 'estrella' || k.boostT > 0.6;
      if (ai.cutRoll !== sc.i0) { ai.cutRoll = sc.i0; ai.cutGo = hasT || Math.random() < D.cut; }
      if (ai.cutGo) ai.cut = sc;
      break;
    }
  }
  if (ai.cut) { let d = k.idx - ai.cut.i1; if (d < 0) d += N; if (d < N / 2 && d >= 0 && d < 60) ai.cut = null; }
  const inCut = (i) => { if (!ai.cut) return false; const a = ai.cut.i0, b = ai.cut.i1; return a <= b ? i >= a && i <= b : i >= a || i <= b; };

  // ---------- desplazamiento lateral: adelantar, esquivar trampas, cajas ----------
  const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
  let avoid = 0;
  for (const o of game.karts) {
    if (o === k) continue;
    const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z;
    const al = dx * fx + dz * fz; if (al < 0.5 || al > 16) continue;
    const lt = dx * fz - dz * fx;            // >0 = a la izquierda del kart
    const closing = k.s - o.s * Math.cos(o.heading - k.heading);
    if (Math.abs(lt) < 2.8 && (closing > -1 || al < 4)) {
      // pasar por el lado con más sitio
      const myLat = k.lat, room = (T.hw - 1.5);
      let side = lt > 0 ? -1 : 1;             // ir al lado contrario
      if (myLat + side * 3 > room) side = -1; if (myLat + side * 3 < -room) side = 1;
      avoid = side * 3.4 * (1 - al / 20);
      break;
    }
  }
  if (avoid !== 0) { ai.avoid = avoid; ai.avoidT = 0.8; } else if ((ai.avoidT -= dt) <= 0) ai.avoid *= Math.exp(-2 * dt);
  // ojo: 'avoid' está en coordenadas del kart (izq>0) → lateral de pista (der>0) es -avoid
  let offTgt = -ai.avoid + ai.pref * (cornerNear ? 0.25 : 1);
  ai.offCur += clamp(offTgt - ai.offCur, -5 * dt, 5 * dt);

  // ---------- punto objetivo (persecución pura) ----------
  const Ld = clamp((5 + 0.42 * v) * D.look, 8, 26);
  const ti = (k.idx + Math.round(Ld / 2)) % N;
  let tLat;
  if (inCut(ti) || (ai.cut && inCut((k.idx + 2) % N))) tLat = ai.cut.lat;
  else {
    tLat = line[ti] + ai.offCur;
    // trampas en la trazada
    for (const tr of game.items.traps) {
      const dx = tr.x - k.pos.x, dz = tr.z - k.pos.z; if (dx * dx + dz * dz > 34 * 34 || dx * fx + dz * fz < 0) continue;
      const tl = (tr.x - T.px[ti]) * T.rx[ti] + (tr.z - T.pz[ti]) * T.rz[ti];
      if (Math.abs(tl - tLat) < 2.6) tLat = tl + (tl > tLat ? -3.2 : 3.2);
    }
    // cajas de objetos
    if (!k.item && k.roul <= 0) {
      let best = null, bd = 5.5;
      for (const b of game.items.boxes) { if (b.t > 0) continue; let d = b.i - k.idx; if (d < 0) d += N; if (d > 2 && d < 16) { const e = Math.abs(b.lat - tLat); if (e < bd) { bd = e; best = b; } } }
      if (best) tLat = best.lat;
    }
    tLat = clamp(tLat, -T.hw + 1.4, T.hw - 1.4);
  }
  const p = T.pointAt(ti, tLat);
  const travel = v > 3 ? Math.atan2(k.vel.x, k.vel.z) : k.heading;
  const toT = Math.atan2(p.x - k.pos.x, p.z - k.pos.z);
  const alpha = wrapA(toT - travel);
  const dist = Math.max(4, Math.hypot(p.x - k.pos.x, p.z - k.pos.z));
  let turnCmd = -2 * Math.sin(alpha) / dist * v;    // >0 = derecha (θ decrece), unidades rad/s
  // amortiguar la diferencia morro/velocidad fuera del derrape (evita oscilación)
  if (k.drift === 0) turnCmd += wrapA(k.heading - travel) * 1.2;
  const sfac = Math.max(0.15, turnModel(k));

  // ---------- derrape ----------
  let drift = false, driftPressed = false, steer;
  if (ai.mistakeT > 0) ai.mistakeT -= dt;
  const racing = game.state === 'race' || game.state === 'done';
  const hfac0 = 0.75 + 0.25 * k.ch.hand;
  const driftFits = v * cMax > (DRIFT_BASE - 0.5 * DRIFT_RANGE) * hfac0 * sfac;   // curva lo bastante cerrada para derrapar
  if (ai.dState === 0 && k.drift === 0 && k.grounded && racing && k.s > 17 && k.spinT <= 0 && cStart >= 0 && cStart <= 5 && cLen * 2 > 26 + (3 - D.lvl) * 8 && driftFits && !ai.cut && k.surf === 'road') {
    ai.dState = 1; ai.dDir = -cSign; driftPressed = true; ai.relT = 0;
    // nivel objetivo según longitud de la curva y dificultad
    const len = cLen * 2;
    ai.tgtLvl = Math.min(D.lvl, len > 90 ? 3 : len > 55 ? 2 : 1);
    if (ai.mistakeT <= 0 && Math.random() < 0.25 * (3 - game.cc) / 3 + 0.04) { ai.tgtLvl = 0; ai.mistakeT = rand(10, 25); }
  }
  if (ai.dState === 1) {
    drift = true;
    if (k.drift !== 0) ai.dState = 2;
    else if (k.grounded && ai.relT > 0.25) { ai.dState = 0; drift = false; }
    ai.relT += dt;
    steer = ai.dDir;                              // fija la dirección del derrape en el salto
  }
  if (ai.dState === 2) {
    drift = true;
    if (k.drift === 0) { ai.dState = 0; drift = false; }
    else {
      const hfac = 0.75 + 0.25 * k.ch.hand;
      const want = turnCmd * k.drift / (hfac * sfac);    // giro deseado en el sentido del derrape
      let rel = (want - DRIFT_BASE) / DRIFT_RANGE;
      steer = clamp(rel, -1, 1) * k.drift;
      // soltar: la curva termina (habría que abrir más de lo posible) o ya hay nivel y se endereza
      const ending = rel < -1.05 || (cStart < 0 || cStart > 3 || -cSign !== k.drift);
      if (ending) ai.relT += dt; else ai.relT = 0;
      const enough = k.driftLvl >= ai.tgtLvl;
      // aguanta el derrape hasta el nivel buscado; suelta al salir de la curva (o si se abre demasiado / se sale)
      const minT = k.driftT > 0.35;
      if (minT && ending && ai.relT > 0.08 && (enough || rel < -1.5 || ai.relT > 0.6)) { drift = false; ai.dState = 0; }
      if (Math.abs(k.lat) > T.hw + 0.5) { drift = false; ai.dState = 0; }
    }
  }
  if (steer === undefined) steer = clamp(turnCmd / (2.2 * k.ch.hand * sfac), -1, 1);

  // pirueta al despegar de rampa / cresta (turbo al aterrizar)
  if (k.grounded) ai.tricked = false;
  else if (!ai.tricked && k.airKind && k.airKind !== 'hop' && k.launchT > 0.03 && k.launchT < 0.2 && k.spinT <= 0) {
    ai.tricked = true; if (Math.random() < D.trick) { driftPressed = true; drift = false; ai.dState = 0; }
  }

  // mirando hacia atrás (tras un trompo/choque): girar hacia la pista
  const tdir = wrapA(T.heading[k.idx] - k.heading);
  if (Math.abs(tdir) > 1.6) { steer = tdir > 0 ? -1 : 1; drift = false; ai.dState = 0; }

  // ruido humano (más en cilindradas bajas)
  if ((ai.noiseT -= dt) <= 0) { ai.noiseT = rand(0.3, 0.9); ai.noise = rand(-1, 1) * D.noise; }
  if (k.drift === 0) steer = clamp(steer + ai.noise, -1, 1);

  // ---------- acelerador / freno ----------
  let up = 1, down = 0;
  if (cStart >= 0 && k.drift === 0 && ai.dState === 0) {
    const hfac = 0.75 + 0.25 * k.ch.hand;
    const wmax = (DRIFT_BASE + DRIFT_RANGE) * hfac * sfac * Math.sqrt(T.grip);
    const vmax = wmax / Math.max(cMax, 1e-3);
    if (k.s > vmax * 1.12 && cStart < 10) up = 0;
    if (k.s > vmax * 1.3 && cStart < 6) down = 1;
  }
  if (Math.abs(tdir) > 1.6 && k.s > 8) up = 0;

  // ---------- objetos ----------
  let item = 0, itemBack = false;
  if (k.item && k.roul <= 0 && racing) {
    ai.itemT -= dt; const it = k.item;
    const ready = ai.itemT <= 0;
    if (it === 'escudo') {
      let threat = false; for (const q of game.items.proj) { if (q.owner !== k && (q.target === k || (q.x - k.pos.x) ** 2 + (q.z - k.pos.z) ** 2 < 18 * 18)) threat = true; }
      if (threat || ai.itemT < -6 || (ready && k.place > 1)) item = 1;
    } else if (it === 'estrella') {
      let prey = false; for (const o of game.karts) if (o !== k && (o.pos.x - k.pos.x) ** 2 + (o.pos.z - k.pos.z) ** 2 < 14 * 14) prey = true;
      if (ready && (prey || k.place > 3 || ai.itemT < -3 || inCut(k.idx))) item = 1;
    } else if (it === 'rayo') { if (ready) item = 1; }
    else if (it === 'turbo' || it === 'turbo3') {
      const straight = Math.abs(lc[(k.idx + 6) % N]) < 0.012 && Math.abs(lc[(k.idx + 14) % N]) < 0.012;
      const cutNow = ai.cut && (inCut(k.idx) || inCut((k.idx + 2) % N));
      if (cutNow && k.boostT < 0.3) item = 1;
      else if (ready && straight && !ai.cut && k.boostT <= 0) { item = 1; ai.itemT = 1.4; }
    } else if (it === 'buscador') { if (ready && kartAhead(game, k)) item = 1; }
    else if (it === 'bala') {
      for (const o of game.karts) {
        if (o === k) continue; const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z, dd = Math.hypot(dx, dz);
        if (dd < 40 && dd > 4) {
          const a = Math.abs(wrapA(Math.atan2(dx, dz) - k.heading));
          if (a < 0.09 + 1.2 / dd && ready) item = 1;
          if (a > Math.PI - 0.25 && dd < 15 && ready) { item = 1; itemBack = true; }
        }
      }
      if (ai.itemT < -9) item = 1;
    } else if (it === 'aceite') {
      for (const o of game.karts) { if (o === k) continue; const d = k.prog - o.prog; if (d > 1 && d < 12 && Math.abs(o.lat - k.lat) < 4) item = 1; }
      if (ai.itemT < -10 && cornerNear) item = 1;
    }
    if (item) ai.itemT = (it === 'turbo3' ? 0.5 : rand(0.6, 2.4)) * D.react;
  }
  return { up, down, steer, drift, driftPressed, item, itemBack };
}
