// =====================================================================
// fx.js — EFECTOS VISUALES / PARTÍCULAS (propiedad: especialista VFX)
// class FX { constructor(scene, camera); emit(type, pos:Vector3, opts); update(dt, time); clear() }
// Tipos que main.js/items.js emiten (opts entre llaves):
//   'driftSpark'  {color:'#4ab0ff'|..., level 0..3, dir:Vector3 (hacia atrás)}  (muchas por segundo, 2 ruedas)
//   'boostFlame'  {dir:Vector3, power}       llamas del escape durante turbo
//   'dust'        {color}                     fuera de pista: hierba (briznas) / arena / nieve / neón según color
//   'smoke'       {}                          humo de neumáticos
//   'landing'     {power}                     impacto al aterrizar
//   'explosion'   {color}                     impacto de proyectil
//   'boxBreak'    {}                          romper caja de objeto (confeti/fragmentos)
//   'sparkHit'    {}                          choque contra muro
//   'starTrail'   {}                          supercarga (fuego dorado/naranja + chispas, sin arcoíris)
//   'shockwave'   {radius}                    onda de choque azul eléctrica (objeto "rayo"): pulso expansivo plano
//   'zap'         {}                          descarga eléctrica breve sobre un kart alcanzado por la onda
//   'confetti'    {}                          meta / podio
//   'padBoost'    {}                          al pisar placa turbo
//   'miniturbo'   {level}                     destello al soltar derrape
//   'projTrail'   {color, dir}                chispas cortas tras bala/buscador (continuo, lo llama itemsArt)
// Opcional en cualquier tipo: {vel:Vector3} velocidad del emisor (si falta, se toma la del kart más
// cercano vía window.__game() para que los efectos "pegados" acompañen al kart).
// Emisión por tasa: los tipos continuos (driftSpark, boostFlame, dust, smoke, starTrail) escalan con
// el dt del frame, así que llamarlos cada frame da la misma densidad a 30, 60 o 144 FPS.
// Implementación: 2 pools de partículas instanciadas (fx_particles.js, 1 draw call cada uno) con
// atlas procedural (fx_atlas.js) + pool de anillos de choque planos (fx_rings.js).
// Colores HDR (>1) en los núcleos para que el bloom los haga brillar.
// =====================================================================
import * as THREE from 'three';
import { getAtlas, SPR } from './fx_atlas.js';
import { ParticlePool, F_ONEFRAME, F_FLIP, F_VSTRETCH, F_BOUNCE, F_FIXAXIS } from './fx_particles.js';
import { RingPool } from './fx_rings.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const DRIFT = [
  { core: '#ffffff', edge: '#b4ccff', k: 1.2 },
  { core: '#bfe9ff', edge: '#1a6dff', k: 2.0 },
  { core: '#ffe08a', edge: '#ff5a00', k: 2.2 },
  { core: '#ffc4ff', edge: '#a832ff', k: 2.5 },
];
const CONFETTI = ['#ff3b5c', '#ffd23f', '#3fd0ff', '#5bff6a', '#b36bff', '#ff8a1f', '#ffffff', '#ff6ad5'];

export class FX {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    const atlas = getAtlas();
    this.S = new ParticlePool(2600, atlas, 9);   // humo, polvo, confeti, fragmentos (alfa)
    this.G = new ParticlePool(4200, atlas, 10);  // chispas, llamas, brillos (aditivo)
    this.R = new RingPool(10);
    scene.add(this.S.mesh, this.G.mesh, this.R.group);
    this.dtF = 1 / 60; this.clock = 0;
    this._c = new Map(); this._tmp = new THREE.Color(); this._tmp2 = new THREE.Color(); this._hsl = new THREE.Color(); this._hot = new THREE.Color();
    this._kv = new THREE.Vector3(); this._fw = new THREE.Vector3(); this._sd = new THREE.Vector3(); this._q = new THREE.Vector3();
    this._land = new WeakMap(); this._near = null;
    this.bursts = []; for (let i = 0; i < 6; i++) this.bursts.push({ t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
  }
  col(hex) { let c = this._c.get(hex); if (!c) { c = new THREE.Color(hex); this._c.set(hex, c); } return c; }
  hue(h, s = 1, l = 0.55) { return this._hsl.setHSL(((h % 1) + 1) % 1, s, l); }
  _n(rate) { const x = rate * this.dtF; let n = Math.floor(x); if (Math.random() < x - n) n++; return n; }
  // velocidad del emisor (kart más cercano) → this._kv ; dirección de avance → this._fw
  _vel(pos, o) {
    const v = this._kv.set(0, 0, 0);
    if (o && o.vel) v.copy(o.vel);
    else {
      try {
        const g = window.__game && window.__game(); let best = 9;
        this._near = null;
        if (g && g.karts) for (const k of g.karts) { const dx = k.pos.x - pos.x, dz = k.pos.z - pos.z, dy = k.pos.y - pos.y; const d = dx * dx + dz * dz + dy * dy * 0.3; if (d < best) { best = d; v.copy(k.vel); this._near = k; } }
      } catch (e) { }
    }
    const sp = Math.hypot(v.x, v.z);
    if (sp > 0.5) this._fw.set(v.x / sp, 0, v.z / sp); else if (o && o.dir) this._fw.set(-o.dir.x, 0, -o.dir.z).normalize(); else this._fw.set(0, 0, 1);
    this._sd.set(this._fw.z, 0, -this._fw.x);
    return v;
  }

  emit(type, pos, o = {}) {
    const f = this['_' + type]; if (f) f.call(this, pos, o);
  }

  // ------------------------------------------------------------------ continuos
  _driftSpark(pos, o) {
    const L = clamp(o.level | 0, 0, 3), pal = DRIFT[L], G = this.G;
    const core = this.col(pal.core), edge = this.col(pal.edge), k = pal.k;
    const kv = this._vel(pos, o), dir = o.dir || this._q.copy(this._fw).negate();
    const sx = -dir.z, sz = dir.x;
    // chispas con estela
    const n = this._n([55, 95, 135, 175][L]);
    for (let j = 0; j < n; j++) {
      const i = G.spawn(pos.x + rnd(-0.08, 0.08), pos.y + rnd(0, 0.06), pos.z + rnd(-0.08, 0.08));
      const sp = rnd(2.5, 6.5) * (1 + L * 0.12), lat = rnd(-2.6, 2.6);
      G.vx[i] = dir.x * sp + sx * lat; G.vz[i] = dir.z * sp + sz * lat; G.vy[i] = rnd(1.4, 4.6) * (0.8 + L * 0.12);
      G.bx[i] = kv.x * 0.82; G.bz[i] = kv.z * 0.82; G.by[i] = kv.y * 0.5;
      G.life[i] = rnd(0.18, 0.38) * (1 + L * 0.15); G.s0[i] = 0.12 + 0.025 * L; G.s1[i] = 0.04;
      G.stretch[i] = 0.05 + L * 0.006; G.grav[i] = 15; G.drag[i] = 1.2; G.floor[i] = pos.y - 0.1;
      G.flags[i] = F_VSTRETCH | F_BOUNCE; G.spr[i] = SPR.SPARK; G.fo[i] = 0.55;
      G.color(i, this._tmp.copy(edge).lerp(core, 0.45), k * 1.4, edge, k);
    }
    // núcleo luminoso pegado a la rueda
    const fl = 0.8 + Math.random() * 0.45;
    let i = G.spawn(pos.x, pos.y + 0.06, pos.z); G.flags[i] = F_ONEFRAME; G.spr[i] = SPR.GLOW;
    G.s0[i] = G.s1[i] = (L ? 0.75 + 0.25 * L : 0.6) * fl; G.color(i, edge, L ? k * 0.55 : 1.4); G.a0[i] = L ? 0.9 : 0.75;
    {
      i = G.spawn(pos.x, pos.y + 0.08, pos.z); G.flags[i] = F_ONEFRAME; G.spr[i] = SPR.STAR4; G.rot[i] = Math.random() * 1.6;
      G.s0[i] = G.s1[i] = (0.75 + 0.3 * L) * fl; G.color(i, edge, L ? k * 0.9 : 1.5);
      i = G.spawn(pos.x, pos.y + 0.07, pos.z); G.flags[i] = F_ONEFRAME; G.spr[i] = SPR.GLOW;
      G.s0[i] = G.s1[i] = 0.16 + 0.04 * L; G.color(i, core, 3);
    }
    // destellos sueltos (niveles altos)
    if (L >= 2) {
      const m = this._n(14 + 10 * L);
      for (let j = 0; j < m; j++) {
        i = G.spawn(pos.x, pos.y + 0.1, pos.z); G.spr[i] = SPR.SPARKLE; G.rot[i] = Math.random() * 3; G.rotV[i] = rnd(-6, 6);
        G.vx[i] = dir.x * rnd(1, 3) + rnd(-1.5, 1.5); G.vz[i] = dir.z * rnd(1, 3) + rnd(-1.5, 1.5); G.vy[i] = rnd(1.5, 3.5);
        G.bx[i] = kv.x * 0.8; G.bz[i] = kv.z * 0.8; G.grav[i] = 5; G.drag[i] = 2;
        G.life[i] = rnd(0.25, 0.45); G.s0[i] = rnd(0.22, 0.34); G.s1[i] = 0.02; G.color(i, core, k, edge, k);
      }
    }
  }

  _boostFlame(pos, o) {
    const G = this.G, pw = clamp(o.power || 1.3, 0.6, 2.2);
    const kv = this._vel(pos, o), dir = o.dir || this._q.copy(this._fw).negate();
    const sx = -dir.z * 0.27, sz = dir.x * 0.27;
    const orange = this.col('#ff6a12'), yellow = this.col('#ffe9a0'), hot = this.col('#ffd27a'), red = this.col('#ff3000');
    for (let s = -1; s <= 1; s += 2) {
      const x = pos.x + sx * s, y = pos.y, z = pos.z + sz * s, f = 0.78 + Math.random() * 0.45;
      const len = 1.5 * f * Math.sqrt(pw);
      let i = G.spawn(x, y, z); G.flags[i] = F_ONEFRAME | F_FIXAXIS; G.spr[i] = SPR.FLAME; G.anchor[i] = 1;
      G.ax[i] = dir.x * len; G.ay[i] = 0.12 * len; G.az[i] = dir.z * len; G.s0[i] = G.s1[i] = 0.74 * Math.sqrt(pw) * (0.9 + 0.2 * f); G.color(i, orange, 3.2);
      i = G.spawn(x, y, z); G.flags[i] = F_ONEFRAME | F_FIXAXIS; G.spr[i] = SPR.FLAME; G.anchor[i] = 1;
      G.ax[i] = dir.x * len * 0.55; G.ay[i] = 0.06 * len; G.az[i] = dir.z * len * 0.55; G.s0[i] = G.s1[i] = 0.34 * f; G.color(i, yellow, 5);
      i = G.spawn(x, y, z); G.flags[i] = F_ONEFRAME; G.spr[i] = SPR.GLOW; G.s0[i] = G.s1[i] = 0.95 * f; G.color(i, hot, 2.2); G.a0[i] = 0.8;
      i = G.spawn(x, y, z); G.flags[i] = F_ONEFRAME; G.spr[i] = SPR.STAR4; G.rot[i] = Math.random() * 3; G.s0[i] = G.s1[i] = 0.9 * f; G.color(i, yellow, 2.5); G.a0[i] = 0.7;
    }
    // estela de bolas de fuego
    const n = this._n(80 * pw);
    for (let j = 0; j < n; j++) {
      const s = Math.random() < 0.5 ? -1 : 1, i = G.spawn(pos.x + sx * s + dir.x * 0.4, pos.y + rnd(-0.05, 0.08), pos.z + sz * s + dir.z * 0.4);
      const sp = rnd(3, 7.5);
      G.vx[i] = dir.x * sp + rnd(-0.8, 0.8); G.vz[i] = dir.z * sp + rnd(-0.8, 0.8); G.vy[i] = rnd(0, 1.2);
      G.bx[i] = kv.x * 0.6; G.bz[i] = kv.z * 0.6; G.by[i] = kv.y * 0.5; G.drag[i] = 1.5;
      G.life[i] = rnd(0.2, 0.34); G.s0[i] = rnd(0.42, 0.6) * Math.sqrt(pw); G.s1[i] = 0.12; G.spr[i] = SPR.GLOW; G.rot[i] = Math.random() * 6;
      G.color(i, hot, 4, red, 1.4); G.fo[i] = 0.25;
    }
    // ascuas
    const m = this._n(45 * pw);
    for (let j = 0; j < m; j++) {
      const i = G.spawn(pos.x, pos.y, pos.z);
      const sp = rnd(4, 9); G.vx[i] = dir.x * sp + rnd(-2, 2); G.vz[i] = dir.z * sp + rnd(-2, 2); G.vy[i] = rnd(0.5, 3);
      G.bx[i] = kv.x * 0.6; G.bz[i] = kv.z * 0.6; G.grav[i] = 5; G.drag[i] = 1;
      G.life[i] = rnd(0.25, 0.45); G.s0[i] = 0.05; G.s1[i] = 0.02; G.stretch[i] = 0.03; G.flags[i] = F_VSTRETCH; G.spr[i] = SPR.SPARK;
      G.color(i, yellow, 4, orange, 2.5);
    }
  }

  _dust(pos, o) {
    const S = this.S, G = this.G, c = this.col(o.color || '#c8b08a');
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const kv = this._vel(pos, o);
    const snowy = lum > 0.7, dark = lum < 0.05;
    if (!snowy && !dark && c.g > c.r * 1.25 && c.g > c.b * 1.25) return this._grass(pos, c, kv);
    const light = this._tmp.copy(c).lerp(this.col('#ffffff'), snowy ? 0.2 : 0.3), light2 = this._tmp2.copy(c).lerp(this.col('#ffffff'), 0.55);
    const n = this._n(48);
    for (let j = 0; j < n; j++) {
      if (dark) { // pista nocturna: polvo de neón luminoso
        const i = G.spawn(pos.x + rnd(-0.4, 0.4), pos.y + 0.15, pos.z + rnd(-0.4, 0.4));
        G.vx[i] = rnd(-1.5, 1.5); G.vz[i] = rnd(-1.5, 1.5); G.vy[i] = rnd(0.6, 1.8); G.bx[i] = kv.x * 0.45; G.bz[i] = kv.z * 0.45;
        G.drag[i] = 2.5; G.grav[i] = -0.3; G.life[i] = rnd(0.5, 0.8); G.s0[i] = 0.3; G.s1[i] = rnd(0.9, 1.4); G.spr[i] = SPR.SMOKE;
        G.color(i, this.col(Math.random() < 0.5 ? '#7a4dff' : '#ff3fd2'), 1.4); G.a0[i] = 0.7; G.fi[i] = 0.1; G.fo[i] = 0.3;
        continue;
      }
      const i = S.spawn(pos.x + rnd(-0.45, 0.45), pos.y + 0.12, pos.z + rnd(-0.45, 0.45));
      S.vx[i] = rnd(-1.6, 1.6); S.vz[i] = rnd(-1.6, 1.6); S.vy[i] = rnd(0.8, 2.3); S.bx[i] = kv.x * 0.25; S.bz[i] = kv.z * 0.25;
      S.drag[i] = 2.2; S.grav[i] = -0.8; S.life[i] = rnd(0.6, 1.0); S.s0[i] = 0.45; S.s1[i] = rnd(1.8, 2.6);
      S.spr[i] = SPR.SMOKE; S.add[i] = 0; S.rot[i] = Math.random() * 6; S.rotV[i] = rnd(-1.2, 1.2);
      S.color(i, light, snowy ? 1.15 : 1.1, light2, 1.1); S.a0[i] = snowy ? 0.42 : 0.32; S.fi[i] = 0.18; S.fo[i] = 0.55;
    }
    const m = this._n(30);
    for (let j = 0; j < m; j++) { // granos / copos
      const pool = snowy ? G : S, i = pool.spawn(pos.x + rnd(-0.3, 0.3), pos.y + 0.1, pos.z + rnd(-0.3, 0.3));
      pool.vx[i] = rnd(-2, 2); pool.vz[i] = rnd(-2, 2); pool.vy[i] = rnd(2, 4.8); pool.bx[i] = kv.x * 0.3; pool.bz[i] = kv.z * 0.3;
      pool.grav[i] = snowy ? 6 : 14; pool.flags[i] = F_BOUNCE; pool.floor[i] = pos.y; pool.life[i] = rnd(0.4, 0.65);
      if (snowy) { pool.spr[i] = j % 2 ? SPR.FLAKE : SPR.SPARKLE; pool.s0[i] = 0.16; pool.s1[i] = 0.08; pool.rotV[i] = rnd(-5, 5); pool.color(i, this.col('#e8f4ff'), 2.2); }
      else { pool.spr[i] = SPR.DISK; pool.add[i] = 0; pool.s0[i] = rnd(0.06, 0.11); pool.s1[i] = 0.05; pool.color(i, c, 0.62); }
    }
  }

  // hierba: briznas opacas que saltan + polvo de tierra claro y bajo (nunca nubes verdes translúcidas)
  _grass(pos, c, kv) {
    const S = this.S, fw = this._fw, sd = this._sd;
    const dirt = this.col('#d8c7a0'), clod = this.col('#7a5634'), hi = this._tmp2.copy(c).lerp(this.col('#f4ffb0'), 0.35);
    const n = this._n(130);
    for (let j = 0; j < n; j++) {
      const i = S.spawn(pos.x + rnd(-0.5, 0.5), pos.y + 0.08, pos.z + rnd(-0.5, 0.5));
      const back = rnd(1, 3.5), lat = rnd(-2.2, 2.2);
      S.vx[i] = -fw.x * back + sd.x * lat; S.vz[i] = -fw.z * back + sd.z * lat; S.vy[i] = rnd(2.4, 5.2);
      S.bx[i] = kv.x * 0.78; S.bz[i] = kv.z * 0.78; S.grav[i] = 11; S.drag[i] = 1.6;
      S.flags[i] = F_FLIP | F_BOUNCE; S.flip[i] = Math.random() * 6; S.floor[i] = pos.y + 0.02;
      S.life[i] = rnd(0.45, 0.8); S.s0[i] = S.s1[i] = rnd(0.2, 0.34); S.spr[i] = SPR.LEAF; S.add[i] = 0;
      S.rot[i] = Math.random() * 6; S.rotV[i] = rnd(-12, 12);
      const k = rnd(0.75, 1.15); S.color(i, Math.random() < 0.35 ? hi : c, k); S.a0[i] = 1; S.fo[i] = 0.65;
    }
    const m = this._n(16);
    for (let j = 0; j < m; j++) { // polvo de tierra, pequeño y pegado al suelo
      const i = S.spawn(pos.x + rnd(-0.4, 0.4), pos.y + 0.1, pos.z + rnd(-0.4, 0.4));
      S.vx[i] = rnd(-1.2, 1.2) - fw.x; S.vz[i] = rnd(-1.2, 1.2) - fw.z; S.vy[i] = rnd(0.4, 1.2); S.bx[i] = kv.x * 0.6; S.bz[i] = kv.z * 0.6;
      S.drag[i] = 3; S.grav[i] = -0.6; S.life[i] = rnd(0.45, 0.7); S.s0[i] = 0.35; S.s1[i] = rnd(1.1, 1.5);
      S.spr[i] = SPR.SMOKE; S.add[i] = 0; S.rot[i] = Math.random() * 6; S.rotV[i] = rnd(-1, 1);
      S.color(i, dirt, 1.1); S.a0[i] = 0.3; S.fi[i] = 0.15; S.fo[i] = 0.5;
    }
    const q = this._n(10);
    for (let j = 0; j < q; j++) { // terrones
      const i = S.spawn(pos.x + rnd(-0.3, 0.3), pos.y + 0.1, pos.z + rnd(-0.3, 0.3));
      S.vx[i] = rnd(-1.5, 1.5) - fw.x * 1.5; S.vz[i] = rnd(-1.5, 1.5) - fw.z * 1.5; S.vy[i] = rnd(2.5, 4.5); S.bx[i] = kv.x * 0.75; S.bz[i] = kv.z * 0.75;
      S.grav[i] = 14; S.flags[i] = F_BOUNCE; S.floor[i] = pos.y; S.life[i] = rnd(0.35, 0.55);
      S.spr[i] = SPR.DISK; S.add[i] = 0; S.s0[i] = rnd(0.07, 0.12); S.s1[i] = 0.05; S.color(i, clod, 1);
    }
  }

  _smoke(pos, o) {
    // humo de neumático: blanco cálido, muy translúcido, sube y crece mientras se disipa (nunca "piedras" en el suelo)
    const S = this.S, kv = this._vel(pos, o), n = this._n(6), c = this.col('#fffaf2');
    for (let j = 0; j < n; j++) {
      const i = S.spawn(pos.x + rnd(-0.15, 0.15), pos.y + 0.2, pos.z + rnd(-0.15, 0.15));
      S.vx[i] = rnd(-0.6, 0.6); S.vz[i] = rnd(-0.6, 0.6); S.vy[i] = rnd(0.9, 1.7); S.bx[i] = kv.x * 0.2; S.bz[i] = kv.z * 0.2;
      S.drag[i] = 1.5; S.grav[i] = -0.9; S.life[i] = rnd(0.7, 1.05); S.s0[i] = 0.35; S.s1[i] = rnd(1.05, 1.45);
      S.spr[i] = SPR.SMOKE; S.add[i] = 0; S.rot[i] = Math.random() * 6; S.rotV[i] = rnd(-0.8, 0.8);
      S.color(i, c, 1.15); S.a0[i] = 0.15; S.fi[i] = 0.25; S.fo[i] = 0.6;
    }
  }

  _starTrail(pos, o) {
    const G = this.G, kv = this._vel(pos, o), fw = this._fw;
    // lenguas de fuego cortas desde la zaga (0,6–1 m) + brasas doradas (sin cinta/estela continua)
    const sd = this._sd, gold = this.col('#ffd060'), org = this.col('#ff7a1a');
    for (let s2 = -1; s2 <= 1; s2 += 2) {
      const x = pos.x - fw.x * 0.95 + sd.x * s2 * 0.24, y = pos.y + 0.42, z = pos.z - fw.z * 0.95 + sd.z * s2 * 0.24, f = 0.75 + Math.random() * 0.45;
      let i = G.spawn(x, y, z); G.flags[i] = F_ONEFRAME | F_FIXAXIS; G.spr[i] = SPR.FLAME; G.anchor[i] = 1;
      G.ax[i] = -fw.x * 0.85 * f; G.ay[i] = 0.18 * f; G.az[i] = -fw.z * 0.85 * f; G.s0[i] = G.s1[i] = 0.42 * f; G.color(i, org, 2.6);
      i = G.spawn(x, y, z); G.flags[i] = F_ONEFRAME | F_FIXAXIS; G.spr[i] = SPR.FLAME; G.anchor[i] = 1;
      G.ax[i] = -fw.x * 0.45 * f; G.ay[i] = 0.1 * f; G.az[i] = -fw.z * 0.45 * f; G.s0[i] = G.s1[i] = 0.22 * f; G.color(i, gold, 4);
    }
    const m = this._n(40);
    for (let j = 0; j < m; j++) {
      const s2 = Math.random() < 0.5 ? -1 : 1, i = G.spawn(pos.x - fw.x * 1.0 + sd.x * s2 * 0.24, pos.y + 0.45, pos.z - fw.z * 1.0 + sd.z * s2 * 0.24);
      G.vx[i] = -fw.x * rnd(2, 5) + rnd(-1, 1); G.vz[i] = -fw.z * rnd(2, 5) + rnd(-1, 1); G.vy[i] = rnd(0.5, 2.5);
      G.bx[i] = kv.x * 0.7; G.bz[i] = kv.z * 0.7; G.grav[i] = 3; G.drag[i] = 1.5; G.life[i] = rnd(0.25, 0.45);
      G.s0[i] = 0.07; G.s1[i] = 0.02; G.stretch[i] = 0.03; G.flags[i] = F_VSTRETCH; G.spr[i] = SPR.SPARK; G.color(i, gold, 4, org, 2.5);
    }
    // destellos alrededor
    const n = this._n(45);
    for (let j = 0; j < n; j++) {
      const a = Math.random() * 6.283, r = rnd(0.5, 1.2);
      const i = G.spawn(pos.x + Math.cos(a) * r, pos.y + rnd(0.15, 1.5), pos.z + Math.sin(a) * r);
      G.vx[i] = Math.cos(a) * rnd(0.3, 1.5); G.vz[i] = Math.sin(a) * rnd(0.3, 1.5); G.vy[i] = rnd(0.5, 2);
      G.bx[i] = kv.x * 0.55; G.bz[i] = kv.z * 0.55; G.by[i] = kv.y * 0.5; G.drag[i] = 1.5;
      G.spr[i] = j % 3 ? SPR.SPARKLE : SPR.STAR4; G.rot[i] = Math.random() * 3; G.rotV[i] = rnd(-4, 4);
      G.life[i] = rnd(0.35, 0.6); G.s0[i] = rnd(0.3, 0.5); G.s1[i] = 0.02; G.color(i, Math.random() < 0.5 ? this.col('#ffd060') : this.col('#ff7a1a'), 3);
    }
    // halo de suelo
    const i = G.spawn(pos.x, pos.y + 0.7, pos.z); G.flags[i] = F_ONEFRAME; G.spr[i] = SPR.GLOW; G.s0[i] = G.s1[i] = 2.6; G.color(i, this.col('#ff9a2a'), 0.7); G.a0[i] = 0.45;
  }

  // ------------------------------------------------------------------ puntuales
  _landing(pos, o) {
    const S = this.S, G = this.G, p = clamp(o.power ?? 0.5, 0.2, 1.5), c = this.col('#f6f1e8');
    this._near = null; const kv = this._vel(pos, o);
    // los micro-aterrizajes (bordillos, baches) se repiten muchísimo: limita por kart para no dejar un reguero de nubes
    const kn = this._near || this;
    if (p < 0.6) { const t0 = this._land.get(kn); if (t0 !== undefined && this.clock - t0 < 0.6) return; this._land.set(kn, this.clock); }
    const n = p < 0.6 ? 5 : Math.round(8 + 12 * p);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.283 + rnd(-0.2, 0.2), sp = (3 + 4.5 * p) * rnd(0.8, 1.2);
      const i = S.spawn(pos.x + Math.cos(a) * 0.5, pos.y + 0.15, pos.z + Math.sin(a) * 0.5);
      S.vx[i] = Math.cos(a) * sp; S.vz[i] = Math.sin(a) * sp; S.vy[i] = rnd(0.7, 1.6); S.bx[i] = kv.x * 0.45; S.bz[i] = kv.z * 0.45;
      S.drag[i] = 3.5; S.grav[i] = -0.8; S.life[i] = rnd(0.55, 0.85) * (p < 0.6 ? 0.7 : 1); S.s0[i] = 0.4; S.s1[i] = p < 0.6 ? 1.1 : 1.6 + 0.7 * p;
      S.spr[i] = SPR.SMOKE; S.add[i] = 0; S.rot[i] = Math.random() * 6; S.color(i, c, 1.12); S.a0[i] = p < 0.6 ? 0.22 : 0.4; S.fi[i] = 0.12; S.fo[i] = 0.55;
    }
    if (p > 0.6) {
      this.R.spawn(pos.x, pos.y, pos.z, this.col('#ffffff'), 2.6 * p, 0.38, 1.3, kv, 0.4);
      const y = this.col('#fff2b0'), org = this.col('#ffa040');
      for (let j = 0; j < 16; j++) {
        const a = Math.random() * 6.283, sp = rnd(5, 10), i = G.spawn(pos.x, pos.y + 0.1, pos.z);
        G.vx[i] = Math.cos(a) * sp; G.vz[i] = Math.sin(a) * sp; G.vy[i] = rnd(1, 3.5); G.bx[i] = kv.x * 0.5; G.bz[i] = kv.z * 0.5;
        G.grav[i] = 14; G.drag[i] = 1; G.flags[i] = F_VSTRETCH | F_BOUNCE; G.floor[i] = pos.y; G.stretch[i] = 0.03;
        G.life[i] = rnd(0.25, 0.45); G.s0[i] = 0.06; G.s1[i] = 0.02; G.spr[i] = SPR.SPARK; G.color(i, y, 4, org, 2.5);
      }
    }
  }

  _explosion(pos, o) {
    // bola de fuego real (amarillo → naranja → rojo) + humo oscuro cartoon que perdura + anillo plano completo.
    // o.color (color del proyectil) solo tiñe chispas y estrellitas.
    const S = this.S, G = this.G, c = this.col(o.color || '#ffaa33'), kv = this._vel(pos, o), ib = 0.35;
    const white = this.col('#ffffff'), fireW = this.col('#fff0b0'), fireY = this.col('#ffb428'), fireR = this.col('#ff3a08'), smk = this.col('#4a4048');
    const y0 = pos.y + 0.2;
    let i = G.spawn(pos.x, y0 + 0.4, pos.z); G.spr[i] = SPR.FLARE; G.life[i] = 0.1; G.s0[i] = 2.4; G.s1[i] = 3.2; G.color(i, fireW, 1.4); G.fo[i] = 0.05; G.rot[i] = Math.random();
    G.bx[i] = kv.x * ib; G.bz[i] = kv.z * ib;
    // anillo de suelo: horizontal, a ras del suelo pero por encima (sin media luna)
    this.R.spawn(pos.x, pos.y - 0.32, pos.z, this._hot.copy(fireY).lerp(c, 0.25), 4.2, 0.45, 1.8, kv, ib);
    // núcleo: 5 bolas grandes que se hinchan en ~0,25 s
    for (let j = 0; j < 5; j++) {
      const u = Math.random() * 6.283, r = j ? rnd(0.35, 0.7) : 0;
      i = G.spawn(pos.x + Math.cos(u) * r, y0 + 0.35 + rnd(0, 0.5), pos.z + Math.sin(u) * r);
      G.vx[i] = Math.cos(u) * 0.8; G.vz[i] = Math.sin(u) * 0.8; G.vy[i] = rnd(0.8, 2.2); G.bx[i] = kv.x * ib; G.bz[i] = kv.z * ib; G.drag[i] = 2;
      G.life[i] = rnd(0.3, 0.42); G.s0[i] = rnd(1.1, 1.5); G.s1[i] = rnd(2.4, 3.0); G.spr[i] = SPR.GLOW; G.color(i, fireW, 2.2, fireR, 0.9); G.fo[i] = 0.35; G.a0[i] = 0.95;
    }
    for (let j = 0; j < 12; j++) { // lenguas de fuego que salen despedidas
      const u = Math.random() * 6.283, v = Math.acos(rnd(0.0, 1)), sp = rnd(3, 7);
      i = G.spawn(pos.x, y0 + 0.4, pos.z);
      G.vx[i] = Math.sin(v) * Math.cos(u) * sp; G.vz[i] = Math.sin(v) * Math.sin(u) * sp; G.vy[i] = Math.cos(v) * sp;
      G.bx[i] = kv.x * ib; G.bz[i] = kv.z * ib; G.drag[i] = 4; G.grav[i] = -1;
      G.life[i] = rnd(0.3, 0.5); G.s0[i] = rnd(0.7, 1.0); G.s1[i] = rnd(1.1, 1.5); G.spr[i] = SPR.GLOW; G.color(i, fireY, 1.8, fireR, 0.7); G.fo[i] = 0.3;
    }
    for (let j = 0; j < 26; j++) { // chispas
      const u = Math.random() * 6.283, v = Math.acos(rnd(-0.2, 1)), sp = rnd(8, 16);
      i = G.spawn(pos.x, y0 + 0.3, pos.z);
      G.vx[i] = Math.sin(v) * Math.cos(u) * sp; G.vz[i] = Math.sin(v) * Math.sin(u) * sp; G.vy[i] = Math.cos(v) * sp;
      G.bx[i] = kv.x * ib; G.bz[i] = kv.z * ib; G.grav[i] = 15; G.drag[i] = 1.4; G.flags[i] = F_VSTRETCH | F_BOUNCE; G.floor[i] = pos.y - 0.45; G.stretch[i] = 0.03;
      G.life[i] = rnd(0.35, 0.6); G.s0[i] = 0.09; G.s1[i] = 0.03; G.spr[i] = SPR.SPARK; G.color(i, j % 2 ? fireW : this._tmp.copy(c).lerp(white, 0.3), 5, j % 2 ? fireY : c, 3);
    }
    for (let j = 0; j < 8; j++) { // estrellitas cartoon del color del objeto
      const u = Math.random() * 6.283, sp = rnd(4, 8);
      i = S.spawn(pos.x, y0 + 0.4, pos.z);
      S.vx[i] = Math.cos(u) * sp; S.vz[i] = Math.sin(u) * sp; S.vy[i] = rnd(4, 9); S.bx[i] = kv.x * ib; S.bz[i] = kv.z * ib;
      S.grav[i] = 13; S.drag[i] = 0.8; S.flags[i] = F_BOUNCE | F_FLIP; S.flip[i] = Math.random() * 6; S.floor[i] = pos.y - 0.4;
      S.life[i] = rnd(0.7, 1.0); S.s0[i] = 0.42; S.s1[i] = 0.28; S.spr[i] = SPR.STAR5; S.add[i] = 0.25; S.rot[i] = Math.random() * 6; S.rotV[i] = rnd(-8, 8);
      S.color(i, this._tmp2.copy(c).lerp(white, 0.25), 1.6); S.fo[i] = 0.7;
    }
    for (let j = 0; j < 8; j++) { // humo oscuro cartoon que aparece tras el fuego y sube ~1 s
      const u = Math.random() * 6.283, sp = rnd(0.8, 2.4);
      i = S.spawn(pos.x + Math.cos(u) * 0.5, y0 + 0.6 + rnd(0, 0.5), pos.z + Math.sin(u) * 0.5);
      S.vx[i] = Math.cos(u) * sp; S.vz[i] = Math.sin(u) * sp; S.vy[i] = rnd(1.2, 2.6); S.bx[i] = kv.x * ib * 0.5; S.bz[i] = kv.z * ib * 0.5;
      S.drag[i] = 2; S.grav[i] = -1.0; S.life[i] = rnd(1.0, 1.3); S.s0[i] = 0.9; S.s1[i] = rnd(1.9, 2.4);
      S.spr[i] = SPR.PUFF; S.add[i] = 0; S.rot[i] = Math.random() * 6; S.rotV[i] = rnd(-1, 1); S.color(i, smk, 1.0, this.col('#7a7078'), 1.0); S.a0[i] = 0.85; S.fi[i] = 0.18; S.fo[i] = 0.55;
    }
  }

  // onda de choque (objeto "rayo"): pulso azul eléctrico que se expande en el suelo + destello y arcos
  _shockwave(pos, o) {
    const G = this.G, kv = this._vel(pos, o), blue = this.col('#4aa8ff'), ice = this.col('#c8f0ff'), rad = o.radius || 14;
    this.R.spawn(pos.x, pos.y + 0.05, pos.z, blue, rad, 0.7, 2.2, kv, 0.6);
    this.R.spawn(pos.x, pos.y + 0.08, pos.z, ice, rad * 0.6, 0.5, 2.6, kv, 0.6);
    let i = G.spawn(pos.x, pos.y + 0.8, pos.z); G.spr[i] = SPR.SHOCK; G.life[i] = 0.35; G.s0[i] = 1; G.s1[i] = 7; G.color(i, blue, 1.6); G.fo[i] = 0.4; G.bx[i] = kv.x * 0.6; G.bz[i] = kv.z * 0.6;
    i = G.spawn(pos.x, pos.y + 0.8, pos.z); G.spr[i] = SPR.GLOW; G.life[i] = 0.2; G.s0[i] = 2.5; G.s1[i] = 3.5; G.color(i, ice, 1.2); G.fo[i] = 0.2; G.bx[i] = kv.x * 0.6; G.bz[i] = kv.z * 0.6;
    for (let j = 0; j < 40; j++) { const a = Math.random() * 6.283, sp = rnd(8, 16); i = G.spawn(pos.x, pos.y + 0.4, pos.z);
      G.vx[i] = Math.cos(a) * sp; G.vz[i] = Math.sin(a) * sp; G.vy[i] = rnd(0.5, 3); G.bx[i] = kv.x * 0.6; G.bz[i] = kv.z * 0.6; G.drag[i] = 1.2; G.grav[i] = 4;
      G.life[i] = rnd(0.3, 0.55); G.s0[i] = 0.12; G.s1[i] = 0.03; G.stretch[i] = 0.05; G.flags[i] = F_VSTRETCH; G.spr[i] = SPR.SPARK; G.color(i, ice, 4, blue, 2.5); }
  }
  _zap(pos, o) {
    const G = this.G, kv = this._vel(pos, o), blue = this.col('#4aa8ff'), ice = this.col('#e0f6ff');
    for (let j = 0; j < 22; j++) { const a = Math.random() * 6.283, i = G.spawn(pos.x + Math.cos(a) * 0.5, pos.y + rnd(0.3, 1.4), pos.z + Math.sin(a) * 0.5);
      G.vx[i] = Math.cos(a) * rnd(2, 5); G.vz[i] = Math.sin(a) * rnd(2, 5); G.vy[i] = rnd(-1, 3); G.bx[i] = kv.x * 0.9; G.bz[i] = kv.z * 0.9; G.drag[i] = 3;
      G.life[i] = rnd(0.15, 0.35); G.s0[i] = 0.1; G.s1[i] = 0.03; G.stretch[i] = 0.06; G.flags[i] = F_VSTRETCH; G.spr[i] = SPR.SPARK; G.color(i, ice, 4, blue, 2.5); }
    const i = G.spawn(pos.x, pos.y + 0.8, pos.z); G.spr[i] = SPR.SPARKLE; G.life[i] = 0.25; G.s0[i] = 2.2; G.s1[i] = 1; G.rotV[i] = 8; G.color(i, blue, 2); G.bx[i] = kv.x; G.bz[i] = kv.z;
  }

  _boxBreak(pos, o) {
    // cristal que estalla: destello blanco de 0,1 s + 18 esquirlas iridiscentes que giran en 3D + chispas
    const S = this.S, G = this.G, white = this.col('#ffffff'), floor = pos.y - 1.3, kv = this._vel(pos, o);
    let i = G.spawn(pos.x, pos.y, pos.z); G.spr[i] = SPR.FLARE; G.life[i] = 0.1; G.s0[i] = 2.6; G.s1[i] = 3.4; G.color(i, white, 2.5); G.fo[i] = 0.05;
    G.bx[i] = kv.x * 0.5; G.bz[i] = kv.z * 0.5;
    i = G.spawn(pos.x, pos.y, pos.z); G.spr[i] = SPR.GLOW; G.life[i] = 0.16; G.s0[i] = 1.8; G.s1[i] = 2.6; G.color(i, this.col('#e0f4ff'), 1.6); G.fo[i] = 0.1;
    G.bx[i] = kv.x * 0.5; G.bz[i] = kv.z * 0.5;
    const h0 = Math.random();
    for (let j = 0; j < 18; j++) { // esquirlas de cristal (volteo = giro 3D)
      const u = Math.random() * 6.283, v = Math.acos(rnd(-0.4, 1)), sp = rnd(4, 8.5);
      i = S.spawn(pos.x + Math.sin(v) * Math.cos(u) * 0.4, pos.y + Math.cos(v) * 0.4, pos.z + Math.sin(v) * Math.sin(u) * 0.4);
      S.vx[i] = Math.sin(v) * Math.cos(u) * sp; S.vz[i] = Math.sin(v) * Math.sin(u) * sp; S.vy[i] = Math.cos(v) * sp + 2.5;
      S.bx[i] = kv.x * 0.3; S.bz[i] = kv.z * 0.3;
      S.grav[i] = 14; S.drag[i] = 0.7; S.flags[i] = F_BOUNCE | F_FLIP; S.flip[i] = Math.random() * 6; S.floor[i] = floor + 0.05;
      S.life[i] = rnd(0.75, 1.1); S.s0[i] = rnd(0.38, 0.62); S.s1[i] = 0.25; S.spr[i] = SPR.SHARD; S.add[i] = 0.45;
      S.rot[i] = Math.random() * 6; S.rotV[i] = rnd(-12, 12); S.color(i, this.hue(h0 + j / 18, 0.85, 0.7), 1.7); S.fo[i] = 0.6;
    }
    for (let j = 0; j < 16; j++) { // destellos de luz en los cantos
      const u = Math.random() * 6.283, v = Math.acos(rnd(-0.6, 1)), sp = rnd(2, 6);
      i = G.spawn(pos.x, pos.y, pos.z);
      G.vx[i] = Math.sin(v) * Math.cos(u) * sp; G.vz[i] = Math.sin(v) * Math.sin(u) * sp; G.vy[i] = Math.cos(v) * sp;
      G.bx[i] = kv.x * 0.3; G.bz[i] = kv.z * 0.3;
      G.drag[i] = 2.5; G.life[i] = rnd(0.35, 0.65); G.s0[i] = rnd(0.3, 0.55); G.s1[i] = 0.02; G.spr[i] = SPR.SPARKLE;
      G.rot[i] = Math.random() * 3; G.rotV[i] = rnd(-5, 5); G.color(i, this.hue(h0 + j / 16, 1, 0.7), 3);
    }
    for (let j = 0; j < 24; j++) { // chispas finas
      const u = Math.random() * 6.283, v = Math.acos(rnd(-0.3, 1)), sp = rnd(6, 12);
      i = G.spawn(pos.x, pos.y, pos.z);
      G.vx[i] = Math.sin(v) * Math.cos(u) * sp; G.vz[i] = Math.sin(v) * Math.sin(u) * sp; G.vy[i] = Math.cos(v) * sp;
      G.bx[i] = kv.x * 0.3; G.bz[i] = kv.z * 0.3; G.grav[i] = 10; G.drag[i] = 1.5; G.flags[i] = F_VSTRETCH; G.stretch[i] = 0.03;
      G.life[i] = rnd(0.25, 0.45); G.s0[i] = 0.07; G.s1[i] = 0.02; G.spr[i] = SPR.SPARK; G.color(i, white, 4, this.hue(h0 + j / 24, 1, 0.6), 3);
    }
  }

  // chispas cortas detrás de un proyectil (bala/buscador), llamado cada frame por itemsArt
  _projTrail(pos, o) {
    const G = this.G, c = this.col(o.color || '#9dff6a'), d = o.dir, n = this._n(45);
    for (let j = 0; j < n; j++) {
      const i = G.spawn(pos.x + rnd(-0.15, 0.15), pos.y + rnd(-0.1, 0.2), pos.z + rnd(-0.15, 0.15));
      const sp = rnd(1, 3.5); G.vx[i] = (d ? -d.x : 0) * sp + rnd(-1.5, 1.5); G.vz[i] = (d ? -d.z : 0) * sp + rnd(-1.5, 1.5); G.vy[i] = rnd(0.5, 2.5);
      G.grav[i] = 6; G.drag[i] = 2; G.life[i] = rnd(0.2, 0.4); G.s0[i] = rnd(0.22, 0.34); G.s1[i] = 0.02;
      G.spr[i] = j % 2 ? SPR.SPARKLE : SPR.SPARK; G.rot[i] = Math.random() * 3; G.color(i, c, 3.5);
    }
  }

  _sparkHit(pos, o) {
    const G = this.G, kv = this._vel(pos, o), white = this.col('#fff6d0'), org = this.col('#ff7a00');
    const y = pos.y + 0.4;
    let i = G.spawn(pos.x, y, pos.z); G.spr[i] = SPR.FLARE; G.life[i] = 0.14; G.s0[i] = 2; G.s1[i] = 2.6; G.color(i, white, 4); G.fo[i] = 0.1; G.bx[i] = kv.x * 0.6; G.bz[i] = kv.z * 0.6; G.rot[i] = Math.random();
    for (let j = 0; j < 3; j++) { i = G.spawn(pos.x + rnd(-0.6, 0.6), y + rnd(-0.2, 0.4), pos.z + rnd(-0.6, 0.6)); G.spr[i] = SPR.STAR4; G.life[i] = rnd(0.12, 0.22); G.s0[i] = rnd(0.8, 1.3); G.s1[i] = 0.2; G.rot[i] = Math.random() * 2; G.color(i, white, 4); G.bx[i] = kv.x * 0.6; G.bz[i] = kv.z * 0.6; }
    for (let j = 0; j < 30; j++) {
      const u = Math.random() * 6.283, v = Math.acos(rnd(0, 1)), sp = rnd(6, 13);
      i = G.spawn(pos.x, y, pos.z);
      G.vx[i] = Math.sin(v) * Math.cos(u) * sp; G.vz[i] = Math.sin(v) * Math.sin(u) * sp; G.vy[i] = Math.cos(v) * sp * 0.8;
      G.bx[i] = kv.x * 0.5; G.bz[i] = kv.z * 0.5; G.grav[i] = 18; G.drag[i] = 1; G.flags[i] = F_VSTRETCH | F_BOUNCE; G.floor[i] = pos.y; G.stretch[i] = 0.035;
      G.life[i] = rnd(0.3, 0.55); G.s0[i] = 0.075; G.s1[i] = 0.025; G.spr[i] = SPR.SPARK; G.color(i, white, 5, org, 2.5);
    }
  }

  _confetti(pos, o) {
    const kv = this._vel(pos, o);
    this._confettiBurst(pos.x, pos.y + 1.2, pos.z, kv, 170, true);
    const b = this.bursts.find(b => b.t <= 0) || this.bursts[0];
    b.t = 1.8; b.x = pos.x; b.y = pos.y + 1.2; b.z = pos.z; b.vx = kv.x * 0.85; b.vy = 0; b.vz = kv.z * 0.85;
  }
  _confettiBurst(x, y, z, kv, n, big) {
    const S = this.S, G = this.G;
    for (let j = 0; j < n; j++) {
      const a = Math.random() * 6.283, h = rnd(1.5, big ? 6 : 4);
      const i = S.spawn(x + rnd(-0.5, 0.5), y + rnd(-0.3, 0.3), z + rnd(-0.5, 0.5));
      S.vx[i] = Math.cos(a) * h; S.vz[i] = Math.sin(a) * h; S.vy[i] = rnd(6, big ? 13 : 10);
      S.bx[i] = kv.x * 0.85; S.bz[i] = kv.z * 0.85; S.drag[i] = 1.7; S.grav[i] = 5.5;
      S.life[i] = rnd(2.4, 3.6); S.s0[i] = S.s1[i] = rnd(0.2, 0.3); S.flags[i] = F_FLIP; S.flip[i] = Math.random() * 6;
      S.spr[i] = Math.random() < 0.72 ? SPR.RECT : SPR.STAR5; S.add[i] = 0; S.rot[i] = Math.random() * 6; S.rotV[i] = rnd(-6, 6);
      S.color(i, this.col(CONFETTI[(Math.random() * CONFETTI.length) | 0]), 1.25); S.fo[i] = 0.8;
    }
    for (let j = 0; j < n / 4; j++) {
      const a = Math.random() * 6.283, h = rnd(1, 5);
      const i = G.spawn(x, y, z);
      G.vx[i] = Math.cos(a) * h; G.vz[i] = Math.sin(a) * h; G.vy[i] = rnd(5, 12); G.bx[i] = kv.x * 0.85; G.bz[i] = kv.z * 0.85;
      G.drag[i] = 1.8; G.grav[i] = 4; G.life[i] = rnd(1, 1.8); G.s0[i] = 0.3; G.s1[i] = 0.05; G.spr[i] = SPR.SPARKLE; G.rotV[i] = rnd(-5, 5);
      G.color(i, this.hue(Math.random(), 1, 0.65), 3);
    }
  }

  _padBoost(pos, o) {
    const G = this.G, kv = this._vel(pos, o), fw = this._fw, sd = this._sd;
    const y = this.col('#fff2a8'), org = this.col('#ff9a10');
    let i = G.spawn(pos.x + fw.x * 0.5, pos.y + 0.5, pos.z + fw.z * 0.5); G.spr[i] = SPR.FLARE; G.life[i] = 0.2; G.s0[i] = 2.8; G.s1[i] = 3.6; G.color(i, y, 4); G.fo[i] = 0.1;
    G.bx[i] = kv.x * 0.95; G.bz[i] = kv.z * 0.95;
    this.R.spawn(pos.x, pos.y, pos.z, org, 4.2, 0.4, 2, kv, 0.5);
    for (let j = 0; j < 30; j++) { // líneas de velocidad
      const l = rnd(-1, 1), i2 = G.spawn(pos.x + sd.x * l, pos.y + rnd(0.1, 1.1), pos.z + sd.z * l);
      const sp = rnd(9, 18);
      G.vx[i2] = -fw.x * sp + sd.x * l * 2; G.vz[i2] = -fw.z * sp + sd.z * l * 2; G.vy[i2] = rnd(0, 2);
      G.bx[i2] = kv.x * 0.9; G.bz[i2] = kv.z * 0.9; G.drag[i2] = 2; G.flags[i2] = F_VSTRETCH; G.stretch[i2] = 0.045;
      G.life[i2] = rnd(0.22, 0.4); G.s0[i2] = 0.08; G.s1[i2] = 0.03; G.spr[i2] = SPR.SPARK; G.color(i2, y, 4.5, org, 2.5);
    }
    for (let j = 0; j < 8; j++) {
      i = G.spawn(pos.x + rnd(-1, 1), pos.y + rnd(0.2, 1.2), pos.z + rnd(-1, 1)); G.spr[i] = SPR.STAR4; G.life[i] = rnd(0.25, 0.4); G.s0[i] = rnd(0.6, 1); G.s1[i] = 0.05;
      G.bx[i] = kv.x * 0.9; G.bz[i] = kv.z * 0.9; G.rot[i] = Math.random() * 2; G.rotV[i] = rnd(-4, 4); G.color(i, y, 3.5);
    }
  }

  _miniturbo(pos, o) {
    const G = this.G, L = clamp(o.level | 0, 1, 3), pal = DRIFT[L], core = this.col(pal.core), edge = this.col(pal.edge), k = pal.k;
    const kv = this._vel(pos, o), fw = this._fw;
    const x = pos.x - fw.x * 0.85, y = pos.y + 0.35, z = pos.z - fw.z * 0.85;
    let i = G.spawn(x, y, z); G.spr[i] = SPR.FLARE; G.life[i] = 0.24; G.s0[i] = 1.8 + 0.6 * L; G.s1[i] = 2.6 + 0.8 * L; G.color(i, core, k * 1.4, edge, k); G.fo[i] = 0.15; G.rot[i] = Math.random();
    G.bx[i] = kv.x; G.bz[i] = kv.z; G.by[i] = kv.y;
    i = G.spawn(x, y, z); G.spr[i] = SPR.RING; G.life[i] = 0.3; G.s0[i] = 0.4; G.s1[i] = 2.6 + 0.7 * L; G.color(i, edge, k); G.fo[i] = 0.25;
    G.bx[i] = kv.x; G.bz[i] = kv.z; G.by[i] = kv.y;
    for (let s = -1; s <= 1; s += 2) { // destellos en las ruedas traseras
      i = G.spawn(x + this._sd.x * s * 0.6, pos.y + 0.15, z + this._sd.z * s * 0.6); G.spr[i] = SPR.STAR4; G.life[i] = 0.22; G.s0[i] = 1.4 + 0.3 * L; G.s1[i] = 0.3;
      G.bx[i] = kv.x; G.bz[i] = kv.z; G.rotV[i] = 6 * s; G.color(i, core, k * 1.2);
    }
    const n = 16 + 8 * L;
    for (let j = 0; j < n; j++) {
      i = G.spawn(x, pos.y + 0.15, z);
      const sp = rnd(3, 9);
      G.vx[i] = -fw.x * sp + rnd(-3.5, 3.5); G.vz[i] = -fw.z * sp + rnd(-3.5, 3.5); G.vy[i] = rnd(1, 4.5);
      G.bx[i] = kv.x * 0.8; G.bz[i] = kv.z * 0.8; G.grav[i] = 14; G.drag[i] = 1.2; G.flags[i] = F_VSTRETCH | F_BOUNCE; G.floor[i] = pos.y; G.stretch[i] = 0.035;
      G.life[i] = rnd(0.3, 0.55); G.s0[i] = 0.08; G.s1[i] = 0.025; G.spr[i] = SPR.SPARK; G.color(i, core, k * 1.3, edge, k);
    }
  }

  update(dt, time) {
    this.dtF = clamp(dt, 1 / 240, 0.1); this.clock += dt;
    for (const b of this.bursts) if (b.t > 0) {
      b.t -= dt; b.x += b.vx * dt; b.z += b.vz * dt;
      const n = this._n(70); if (n) { this._kv.set(b.vx / 0.85, 0, b.vz / 0.85); this._confettiBurst(b.x, b.y, b.z, this._kv, n, false); }
    }
    this.S.update(dt); this.G.update(dt); this.R.update(dt);
  }
  clear() { this.S.clear(); this.G.clear(); this.R.clear(); for (const b of this.bursts) b.t = 0; }
}
