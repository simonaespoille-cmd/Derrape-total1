// =====================================================================
// props.js — ESCENARIO / DECORADO (propiedad: especialista de escenario)
// buildProps(T, theme, R, art?) → { group, update(dt, time, camera) }
//   AÑADE a T.colliders los obstáculos sólidos alcanzables ({x, z, r}) — solo los que están en la
//   zona exterior (hw < |lat| < hw+OFF). Nunca sobre la calzada. Lo que hay tras el muro es decorado.
//   Altura del terreno: usa T.groundAt(x,z) si trackArt lo expone; si se pasa `art` (4º arg) rasteriza su
//   geometría; si no, en el primer update() rasteriza los meshes hermanos del grupo y reconstruye.
// Archivos: props_lib.js (utilidades), props_common.js (meta, gradas, carteles, banderolas, globos,
//   horizonte), props_valle.js, props_dunas.js, props_pico.js, props_neon.js.
// Rendimiento: InstancedMesh + geometría fusionada; ~40–70 draw calls por pista; sombras solo cerca.
// =====================================================================
import * as THREE from 'three';
import { OFF } from './track.js';
import { rng } from './config.js';
import { PU, buildField, Ground } from './props_lib.js';
import { buildCommon } from './props_common.js';
import { buildValle } from './props_valle.js';
import { buildDunas } from './props_dunas.js';
import { buildPico } from './props_pico.js';
import { buildNeon } from './props_neon.js';

const THEME_BUILD = { valle: buildValle, dunas: buildDunas, pico: buildPico, neon: buildNeon };

// contexto de colocación compartido por los constructores temáticos
function makeCtx(T, theme, F, G, group, addColliders) {
  const e = T.hw + OFF, r = rng(T.def.seed * 13 + 7);
  const occ = new Map(), CELL = 8;
  const key = (a, b) => a * 73856093 ^ b * 19349663;
  const S = {
    T, theme, F, G, group, e, r, OFF, updaters: [], night: theme.time === 'night' || theme.time === 'dusk',
    rand: (a, b) => a + r() * (b - a), pick: (arr) => arr[(r() * arr.length) | 0],
    hills: [],
    gy(x, z) { let h = G.at(x, z); for (const H of S.hills) { const d2 = ((x - H.x) ** 2 + (z - H.z) ** 2) / (H.r * H.r); if (d2 < 1) h += H.h * (1 - d2) * (1 - d2); } return h; },
    free(x, z, rad) {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), n = Math.ceil(rad / CELL) + 2;
      for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const L = occ.get(key(cx + a, cz + b)); if (L) for (const o of L) if ((o[0] - x) ** 2 + (o[1] - z) ** 2 < (o[2] + rad) ** 2) return false; }
      return true;
    },
    take(x, z, rad) { const k = key(Math.floor(x / CELL), Math.floor(z / CELL)); let L = occ.get(k); if (!L) occ.set(k, L = []); L.push([x, z, rad]); },
    // ¿cabe un objeto de radio rad tras el muro, separado al menos m del muro?
    okOut(x, z, rad, m = 1.5) { return S.F.dist(x, z) > e + m + rad && S.free(x, z, rad); },
    // ¿cabe en la zona exterior alcanzable (fuera de la calzada y lejos del muro)?
    okOff(x, z, rad) { const d = S.F.dist(x, z); return d > T.hw + 2.2 + rad && d < e - 0.8 - rad && S.free(x, z, rad); },
    collide(x, z, rad) { if (addColliders) T.colliders.push({ x, z, r: rad }); },
    // punto a lateral lat del índice i
    at(i, lat) { i = ((i % T.N) + T.N) % T.N; return { x: T.px[i] + T.rx[i] * lat, z: T.pz[i] + T.rz[i] * lat, i }; },
    // rotación Y para que el +z local mire hacia (dx, dz)
    face: (dx, dz) => Math.atan2(dx, dz),
    near: (x, z) => S.F.dist(x, z) < e + 32,
    // muestreo tras el muro: distancia al muro entre d0 y d1
    scatterOut(n, d0, d1, rad, fn, tries = 6) {
      let placed = 0;
      for (let k = 0; k < n * tries && placed < n; k++) {
        const i = (r() * T.N) | 0, s = r() < 0.5 ? -1 : 1, lat = s * (e + d0 + rad + r() * (d1 - d0));
        const p = S.at(i, lat); if (!S.okOut(p.x, p.z, rad, d0)) continue;
        S.take(p.x, p.z, rad); fn(p.x, p.z, S.F.dist(p.x, p.z), i, s); placed++;
      }
      return placed;
    },
    // muestreo libre en un rectángulo (interiores / lejos)
    scatterBox(n, dmin, dmax, rad, fn, tries = 8, pad = 0) {
      let placed = 0; const x0 = F.x0 - pad, z0 = F.z0 - pad, w = F.x1 - F.x0 + 2 * pad, h = F.z1 - F.z0 + 2 * pad;
      for (let k = 0; k < n * tries && placed < n; k++) {
        const x = x0 + r() * w, z = z0 + r() * h, d = S.F.dist(x, z);
        if (d < e + dmin + rad || d > e + dmax || !S.free(x, z, rad)) continue;
        S.take(x, z, rad); fn(x, z, d); placed++;
      }
      return placed;
    },
    // obstáculos sólidos en la zona exterior (con collider)
    scatterOff(n, rad, fn, avoidStart = 40) {
      let placed = 0;
      for (let k = 0; k < n * 10 && placed < n; k++) {
        const i = (r() * T.N) | 0; if (i < avoidStart / 2 || i > T.N - avoidStart) continue;
        if (T.ramps.some(R => ((i - R.i0 + T.N) % T.N) < 30)) continue;
        // preferir el exterior de las curvas (donde se sale el piloto) pero no siempre
        let s = r() < 0.5 ? -1 : 1; if (Math.abs(T.curv[i]) > 0.004 && r() < 0.6) s = T.curv[i] > 0 ? 1 : -1;
        const lat = s * (T.hw + 3.5 + rad + r() * (OFF - 5.5 - 2 * rad));
        const p = S.at(i, lat); if (!S.okOff(p.x, p.z, rad)) continue;
        S.take(p.x, p.z, rad + 2); S.collide(p.x, p.z, rad); fn(p.x, p.z, i, s); placed++;
      }
      return placed;
    },
  };
  return S;
}

export function buildProps(T, theme, R, art) {
  const group = new THREE.Group(); group.name = 'props';
  const F = buildField(T), G = new Ground(T, F);
  let content = null, rebuilt = !!T.groundAt;
  const themeKey = THEME_BUILD[T.def.theme] ? T.def.theme : 'valle';
  function construct(addColliders) {
    if (content) { group.remove(content.group); content.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const g = new THREE.Group(); const S = makeCtx(T, theme, F, G, g, addColliders);
    buildCommon(S);             // meta, gradas, carteles, banderolas, globos (reservan su espacio primero)
    THEME_BUILD[themeKey](S);   // decorado temático + horizonte (llama a closeCommon)
    group.add(g); content = { group: g, S };
  }
  if (art && art.group && !T.groundAt) { G.raster([art.group], o => false); rebuilt = true; }
  construct(true);
  let last = 0;
  return {
    group,
    update(dt, time, camera) {
      if (!rebuilt && group.parent) {
        rebuilt = true;
        const sib = group.parent.children.filter(c => c !== group);
        const n = G.raster(sib, o => o.userData && o.userData.isKart);
        if (n > 0) construct(false);
      }
      PU.uTime.value = time;
      const S = content.S; for (const u of S.updaters) u(dt, time, camera);
    },
  };
}
