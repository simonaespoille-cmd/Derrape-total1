// =====================================================================
// items.js — LÓGICA DE OBJETOS (propiedad: especialista de jugabilidad)
// new Items(game) ; items.update(dt, time) ; items.use(k, back) ; items.dispose()
// game = { scene, T, karts, player, fx, sfx(name, pos), place(k) }
// Visuales vienen de itemsArt.js
// Campos públicos: items.boxes [{i, lat, pos, t, v}], items.proj [{type 'g'|'r', x, y, z, vx, vz, owner, target, ...}],
//   items.traps [{x, z, v, fly}] (fly>0 mientras el aceite va por el aire: aún no hace daño)
// rollItem(place, k?, game?) — sorteo por puesto y distancia al líder ; kartAhead(game, k)
// Comportamientos:
//   turbo / turbo3: acelerón 1.3 s (triple: 3 usos) · bala (verde): recta, rebota en muros (5), dura 8 s
//   (bala y buscador salen del morro a velocidad baja y se arman a los 0.2 s: impacto justo pero visible)
//   buscador (rojo): sigue la trazada de la pista y al acercarse persigue al kart de delante; muere al chocar
//   aceite: el jugador lo lanza en parábola hacia delante (atrás si pulsa atrás); la IA lo deja detrás
//   escudo: absorbe un impacto (14 s) · estrella (supercarga): 7 s invencible, rápido, ignora la hierba
//   rayo (onda de choque): trompo a todos los rivales + chisporroteo azul (k.shrinkT, sólo visual)
// =====================================================================
import * as THREE from 'three';
import { ITEM_TABLE, clamp, wrapA, lerp } from './config.js';
import { hitKart } from './physics.js';
import { OFF } from './track.js';
import { makeItemBox, makeProjectile, makeTrap, makeShield, makeStarAura } from './itemsArt.js';

let rayoCD = 0;   // evita rayos encadenados
export function rollItem(place, k, game) {
  let tier = place === 1 ? 0 : place <= 3 ? 1 : place <= 6 ? 2 : 3;
  if (k && game && place > 1) {
    // distancia al líder (m): la posición sola es injusta en un pelotón apretado o muy estirado
    let lead = -1e9; for (const o of game.karts) if (!o.finished) lead = Math.max(lead, o.prog);
    const gap = (lead - k.prog) * 2;
    const td = gap < 18 ? 1 : gap < 60 ? 2 : 3;
    tier = clamp(Math.round((tier + td) / 2 + 0.01), 1, 3);
  }
  let tb = ITEM_TABLE[tier];
  if (rayoCD > 0) tb = tb.filter(e => e[0] !== 'rayo');
  let r = Math.random() * tb.reduce((a, b) => a + b[1], 0);
  for (const [n, w] of tb) if ((r -= w) < 0) return n; return tb[0][0];
}
export function kartAhead(game, k) { let best = null, bp = 1e9; for (const o of game.karts) { if (o === k || o.finished) continue; const d = o.prog - k.prog; if (d > 0 && d < bp) { bp = d; best = o; } } return best; }
const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const MAX_TRAPS = 14;
const ARM_T = 0.2;   // s: el proyectil no impacta a otros karts hasta armarse (se queda pegado detrás si lo alcanza)
const _up = new THREE.Vector3(0, 1, 0);

export class Items {
  constructor(game) {
    this.g = game; const T = game.T; rayoCD = 0;
    this.boxes = T.boxes.map(b => { const v = makeItemBox(); v.group.position.copy(b.pos).y += 1.3; game.scene.add(v.group); return { ...b, v, t: 0 }; });
    this.proj = []; this.traps = []; this.nid = 0;
    this.auras = game.karts.map(k => { const sh = makeShield(), st = makeStarAura(); sh.group.visible = st.group.visible = false; game.scene.add(sh.group, st.group); return { sh, st }; });
  }
  use(k, back) {
    if (!k.item || k.roul > 0) return; const g = this.g, T = g.T, it = k.item;
    let fx = Math.sin(k.heading), fz = Math.cos(k.heading);
    if (it === 'turbo' || it === 'turbo3') { k.boostPow = Math.max(k.boostT > 0 ? k.boostPow : 0, 1.45); k.boostT = Math.max(k.boostT, 1.3); k.events.push('pad'); }
    else if (it === 'bala' || it === 'buscador') {
      const dirS = back ? -1 : 1;
      const type = it === 'bala' || back ? 'g' : 'r';
      const sp = type === 'g' ? (back ? 30 : Math.max(k.s + 22, 48)) : 50;
      const v = makeProjectile(type); g.scene.add(v.group);
      const tg = type === 'r' ? kartAhead(g, k) : null;
      // aparece en el morro (1.7 m) a poca velocidad relativa y acelera en ARM_T: se ve salir del kart
      // antes de impactar aunque haya un rival pegado delante (antes explotaba a los ~4 frames).
      const sp0 = back ? sp : Math.min(sp, Math.max(0, k.s) + 9);
      // el buscador sale en la dirección de marcha (no la del morro: en pleno derrape apuntaría al muro)
      if (type === 'r' && !back) { const vm = Math.hypot(k.vel.x, k.vel.z); if (vm > 5) { fx = k.vel.x / vm; fz = k.vel.z / vm; } }
      this.proj.push({ type, x: k.pos.x + fx * 1.7 * dirS, z: k.pos.z + fz * 1.7 * dirS, y: k.pos.y, vx: fx * sp0 * dirS, vz: fz * sp0 * dirS, sp, sp0, idx: k.idx, lat: k.lat,
        life: type === 'g' ? 8 : 9, owner: k, age: 0, bounces: 0, target: tg, v, id: ++this.nid });
      g.sfx('throw', k.pos);
    } else if (it === 'aceite') {
      let x, z, fly = 0;
      if (back || !k.isPlayer) { x = k.pos.x - fx * 2.8; z = k.pos.z - fz * 2.8; }
      else { const p = T.pointAt(k.idx + 10 + Math.round(Math.max(0, k.s) * 0.25), clamp(k.lat, -T.hw + 1, T.hw - 1)); x = p.x; z = p.z; fly = 0.55; }
      const s = T.surfaceAt(x, z, k.idx); const v = makeTrap(); v.group.position.set(x, s.h, z);
      v.group.quaternion.setFromUnitVectors(_up, s.normal); g.scene.add(v.group);
      const tr = { x, z, v, fly, fly0: fly, sx: k.pos.x, sz: k.pos.z, sy: k.pos.y + 1, h: s.h, id: ++this.nid };
      if (fly > 0) v.group.position.set(tr.sx, tr.sy, tr.sz);
      this.traps.push(tr); if (this.traps.length > MAX_TRAPS) this.removeTrap(0);
      g.sfx('throw', k.pos);
    } else if (it === 'escudo') { k.shield = 14; g.sfx('shield', k.pos); }
    else if (it === 'estrella') { k.starT = 7; g.sfx('star', k.pos); }
    else if (it === 'rayo') {
      g.fx.emit('shockwave', k.pos, {});
      for (const o of g.karts) if (o !== k && !o.finished) { if (o.remote) { g.net && g.net.sendHit(o, 'rayo'); g.fx.emit('zap', o.pos, {}); } else if (hitKart(o, 'rayo')) { o.shrinkT = 1.5; g.fx.emit('zap', o.pos, {}); } }
      g.flash = 0.6; g.sfx('zap', k.pos, true); rayoCD = 25;
    }
    k.itemN--; if (k.itemN <= 0) { k.item = null; k.itemN = 0; }
  }
  update(dt, time) {
    const g = this.g, T = g.T, N = T.N;
    if (rayoCD > 0) rayoCD -= dt;
    for (const b of this.boxes) {
      if (b.t > 0) { b.t -= dt; b.v.group.visible = b.t <= 0; b.v.group.scale.setScalar(b.t <= 0 ? 0.2 : 1); continue; }
      const sc = b.v.group.scale.x; if (sc < 1) b.v.group.scale.setScalar(Math.min(1, sc + dt * 3));
      b.v.update(dt, time + b.lat);
      for (const k of g.karts) {
        if ((k.pos.x - b.pos.x) ** 2 + (k.pos.z - b.pos.z) ** 2 < 2.2 * 2.2 && Math.abs(k.pos.y + 0.6 - b.pos.y - 1.3) < 2) {
          b.t = 2.5; b.v.group.visible = false; g.fx.emit('boxBreak', b.v.group.position, {});
          if (!k.remote && !k.item && k.roul <= 0) { k.roul = k.isPlayer ? 1.3 : 0.6; k.roulItem = rollItem(k.place, k, g); if (k.isPlayer) g.sfx('box', k.pos); }
          break;
        }
      }
    }
    for (const k of g.karts) if (k.roul > 0) { k.roul -= dt; if (k.roul <= 0) { k.item = k.roulItem; k.itemN = k.item === 'turbo3' ? 3 : 1; k.ai.itemT = 0.6 + Math.random() * 2.4; if (k.isPlayer) g.sfx('got', k.pos); } }
    // proyectiles
    for (let n = this.proj.length - 1; n >= 0; n--) {
      const p = this.proj[n]; p.life -= dt; p.age += dt;
      if (p.sp0 < p.sp && p.type === 'g' && p.bounces === 0) {   // rampa de velocidad de salida
        const cs = Math.hypot(p.vx, p.vz) || 1, ns = lerp(p.sp0, p.sp, clamp(p.age / ARM_T, 0, 1));
        p.vx *= ns / cs; p.vz *= ns / cs;
      }
      if (p.type === 'r') {
        const tg = p.target && !p.target.finished ? p.target : null;
        let ax, az, rate = 5;
        const close = tg && d2(p, tg.pos) < 24 * 24;
        if (close) { ax = tg.pos.x; az = tg.pos.z; rate = 7 + Math.max(0, 3 - p.life) * 4; }
        else {
          // seguir la pista, acercándose al carril del objetivo
          const wantLat = tg ? clamp(tg.lat, -T.hw + 1, T.hw - 1) : (T.line ? T.line[p.idx] : 0);
          p.lat = lerp(p.lat, wantLat, Math.min(1, dt * 1.5));
          const pt = T.pointAt(p.idx + 5, clamp(p.lat, -T.hw + 1, T.hw - 1)); ax = pt.x; az = pt.z; rate = 9;
        }
        const cur = Math.atan2(p.vx, p.vz), want = Math.atan2(ax - p.x, az - p.z); const na = cur + clamp(wrapA(want - cur), -rate * dt, rate * dt);
        let sp = close ? Math.max(p.sp, tg.s + 14) : p.sp;
        if (p.age < ARM_T) sp = lerp(p.sp0, sp, p.age / ARM_T);
        p.vx = Math.sin(na) * sp; p.vz = Math.cos(na) * sp;
      }
      p.x += p.vx * dt; p.z += p.vz * dt;
      const s = T.surfaceAt(p.x, p.z, p.idx); p.idx = s.i; p.y = lerp(p.y, s.h, Math.min(1, dt * 20));
      const lim = T.hw + OFF - 0.8;
      if (Math.abs(s.lat) > lim) {
        if (p.type === 'r') p.life = 0;
        else {
          const sg = Math.sign(s.lat), wx = T.rx[s.i] * sg, wz = T.rz[s.i] * sg; p.x -= wx * (Math.abs(s.lat) - lim); p.z -= wz * (Math.abs(s.lat) - lim);
          const vn = p.vx * wx + p.vz * wz; if (vn > 0) { p.vx -= 2 * vn * wx; p.vz -= 2 * vn * wz; p.bounces++; }
        }
      }
      let dead = p.life <= 0 || p.bounces > 5;
      if (!dead) for (const o of T.colliders) {
        const dx = p.x - o.x, dz = p.z - o.z, rr = o.r + 0.5; if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
        const d = Math.hypot(dx, dz); if (d >= rr) continue;
        if (p.type === 'r') { dead = true; break; }
        const nx = dx / d, nz = dz / d, vn = p.vx * nx + p.vz * nz; if (vn < 0) { p.vx -= 2 * vn * nx; p.vz -= 2 * vn * nz; p.bounces++; }
        p.x = o.x + nx * rr; p.z = o.z + nz * rr;
      }
      if (!dead) for (const k of g.karts) {
        if (k === p.owner && p.age < 0.7) continue; const r = 1.8;
        if (d2(p, k.pos) < r * r && Math.abs(k.pos.y - p.y) < 1.6) {
          if (p.age < ARM_T) {   // aún sin armar: no lo atraviesa, se pega detrás a su velocidad
            const dx = p.x - k.pos.x, dz = p.z - k.pos.z, d = Math.hypot(dx, dz) || 1;
            p.x = k.pos.x + dx / d * r; p.z = k.pos.z + dz / d * r; continue;
          }
          if (k.remote) { g.net && g.net.sendHit(k, p.type); g.sfx('hit', k.pos); } else if (hitKart(k, p.type)) g.sfx('hit', k.pos); dead = true; break;
        }
      }
      if (!dead) for (let m = this.traps.length - 1; m >= 0; m--) if (this.traps[m].fly <= 0 && d2(p, this.traps[m]) < 1.8 * 1.8) { this.removeTrap(m); dead = true; break; }
      if (!dead) for (const q of this.proj) if (q !== p && q.life > 0 && d2(p, q) < 1.4 * 1.4) { q.life = 0; dead = true; break; }
      p.v.group.position.set(p.x, p.y + 0.5, p.z); p.v.update(dt, time);
      if (dead) { g.fx.emit('explosion', p.v.group.position, { color: p.type === 'g' ? '#5bff6a' : '#ff5b5b' }); g.scene.remove(p.v.group); p.v.dispose(); this.proj.splice(n, 1); }
    }
    for (let m = this.traps.length - 1; m >= 0; m--) {
      const tr = this.traps[m];
      if (tr.fly > 0) {
        tr.fly -= dt; const u = clamp(1 - tr.fly / tr.fly0, 0, 1);
        tr.v.group.position.set(lerp(tr.sx, tr.x, u), lerp(tr.sy, tr.h, u) + Math.sin(u * Math.PI) * 4, lerp(tr.sz, tr.z, u));
        if (tr.fly <= 0) tr.v.group.position.set(tr.x, tr.h, tr.z);
        continue;
      }
      for (const k of g.karts) if (!k.remote && d2(tr, k.pos) < 1.8 * 1.8 && k.grounded) { if (hitKart(k, 'aceite')) g.sfx('hit', k.pos); this.removeTrap(m); break; }
    }
    // auras
    g.karts.forEach((k, i) => { const a = this.auras[i]; a.sh.group.visible = k.shield > 0; a.st.group.visible = k.starT > 0; if (k.shield > 0) { a.sh.group.position.copy(k.pos); a.sh.update(dt, time); } if (k.starT > 0) { a.st.group.position.copy(k.pos); a.st.update(dt, time); } });
  }
  removeTrap(m) { const tr = this.traps[m]; this.g.scene.remove(tr.v.group); tr.v.dispose(); this.traps.splice(m, 1); }
  dispose() { for (const b of this.boxes) this.g.scene.remove(b.v.group); for (const p of this.proj) this.g.scene.remove(p.v.group); for (const t of this.traps) this.g.scene.remove(t.v.group); for (const a of this.auras) this.g.scene.remove(a.sh.group, a.st.group); }
}
