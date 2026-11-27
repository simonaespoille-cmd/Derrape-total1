// =====================================================================
// props_common.js — elementos comunes a todos los temas (propiedad: especialista de escenario)
// buildCommon(S): arco de salida/meta con pantalla y semáforo, gradas con público animado,
//   carteles de marcas inventadas, banderolas cruzando la pista, banderas, globos aerostáticos.
// horizon(S, opts): anillo de montañas/colinas (medio o lejano) que rodea el circuito.
// PALETTES[theme]: colores de equipo por tema.
// =====================================================================
import * as THREE from 'three';
import { part, merge, xform, mat, Batch, Kind, crowdify, hangify, flagify, windify, signMat, panelGeo, brandAtlas, noise3, PU, BRANDS } from './props_lib.js';

export const PALETTES = {
  valle: ['#e8262a', '#ffd23f', '#2f6fe0', '#2fae4a', '#ffffff', '#ff8a1f'],
  dunas: ['#ff7b00', '#ffd23f', '#e8262a', '#1d9fbf', '#ffffff', '#8a3ff0'],
  pico: ['#2f6fe0', '#ffffff', '#e8262a', '#3ccbe8', '#ffd23f', '#ff6fb5'],
  neon: ['#ff2bd6', '#18f0ff', '#ffe14d', '#7bff4d', '#c16bff', '#ff5a3d'],
};
const SKIN = ['#f2c4a0', '#e0a77e', '#c98b62', '#8d5a3b', '#f7d7bf', '#a86d48'];
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, s = 8) => new THREE.CylinderGeometry(a, b, h, s);

export function buildCommon(S) {
  const key = S.T.def.theme, pal = PALETTES[key] || PALETTES.valle;
  S.pal = pal;
  const solid = new Batch(mat({ roughness: 0.6 }));
  const signs = new Batch(signMat(S.night));
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  // fuentes de luz por encima del umbral de bloom de noche/anochecer (ventanas, farolas, cornisas)
  glowMat.color.setScalar({ pico: 2.6, neon: 1.7 }[key] || 1);
  const glow = new Batch(glowMat);
  S.solid = solid; S.signs = signs; S.glow = glow;
  startArch(S, solid, signs, glow);
  stands(S, solid, signs, glow);
  billboards(S, solid, signs, glow);
  bunting(S, solid, glow);
  balloons(S);
  // los temas pueden seguir añadiendo a solid/signs/glow; se cierran en finishCommon
}
export function finishCommon(S) {
  for (const b of [S.solid, S.signs, S.glow]) { const m = b.mesh(false, true); if (m) S.group.add(m); }
  // sombras: la geometría fusionada cercana (meta/gradas) proyecta sombra
}

// ---------- arco de salida/meta ----------
function startArch(S, solid, signs, glow) {
  const T = S.T, hw = T.hw, i = 0, y0 = T.py[0], ry = T.heading[0];
  const cx = T.px[0], cz = T.pz[0], pal = S.pal;
  const parts = [], sg = [], gl = [];
  const tx = hw + 2.8, H = 14;
  for (const sd of [-1, 1]) {
    const x = sd * tx;
    parts.push(part(box(2.6, H + 4, 2.6), '#2b2f3a', x, y0 + H / 2 - 2, 0));
    for (let k = 0; k < 4; k++) parts.push(part(box(2.75, 0.7, 2.75), k % 2 ? pal[1] : pal[0], x, y0 + 2 + k * 3, 0));
    parts.push(part(box(3.4, 1.0, 3.4), '#1c1f27', x, y0 + 0.5, 0));
    parts.push(part(cyl(0.12, 0.12, 5, 6), '#dddddd', x, y0 + H + 2.5, 0));
    // pantallas laterales en las torres
    sg.push(xform(panelGeo(2.4, 4.8, sd < 0 ? 0 : 1), x, y0 + 8.5, -1.32, Math.PI, 1));
    sg.push(xform(panelGeo(2.4, 4.8, sd < 0 ? 2 : 3), x, y0 + 8.5, 1.32, 0, 1));
    S.collide(cx - T.rx[0] * x, cz - T.rz[0] * x, 1.9);   // local x = -lat
    S.take(cx - T.rx[0] * x, cz - T.rz[0] * x, 3);
  }
  // viga en celosía
  const bw = 2 * tx + 2.6;
  parts.push(part(box(bw, 3.2, 2.4), '#2b2f3a', 0, y0 + H - 2.2, 0));
  parts.push(part(box(bw + 0.4, 0.4, 2.8), pal[0], 0, y0 + H - 3.9, 0));
  parts.push(part(box(bw + 0.4, 0.4, 2.8), pal[0], 0, y0 + H - 0.5, 0));
  for (const fz of [-1, 1]) {
    sg.push(xform(panelGeo(15, 2.6, 8), 0, y0 + H - 2.2, fz * 1.22, fz < 0 ? Math.PI : 0, 1));
    for (const sx of [-1, 1]) sg.push(xform(panelGeo(5, 2.6, 12), sx * (bw / 2 - 3.2), y0 + H - 2.2, fz * 1.22, fz < 0 ? Math.PI : 0, 1));
  }
  // marco de la pantalla superior
  parts.push(part(box(11.4, 6.4, 1.2), '#1c1f27', 0, y0 + H + 3.2, 0));
  parts.push(part(box(0.5, 2.0, 0.5), '#1c1f27', -3, y0 + H - 0.2, 0));
  parts.push(part(box(0.5, 2.0, 0.5), '#1c1f27', 3, y0 + H - 0.2, 0));
  // luces de borde
  for (let k = 0; k < 14; k++) gl.push(part(new THREE.SphereGeometry(0.16, 6, 4), k % 2 ? '#fff6c0' : pal[1], -bw / 2 + 0.6 + k * (bw - 1.2) / 13, y0 + H - 4.2, -1.45));
  // pantalla animada (shader)
  const scr = new THREE.ShaderMaterial({
    uniforms: { uTime: PU.uTime, map: { value: brandAtlas() } }, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform sampler2D map; varying vec2 vUv;
      vec3 cellCol(float ci, vec2 uv){ vec2 o = vec2(mod(ci,4.0)*0.25, 1.0 - (floor(ci/4.0)+1.0)*0.25); return texture2D(map, o + clamp(uv,0.002,0.998)*0.25).rgb; }
      void main(){
        float t = uTime; float seg = floor(t / 3.0); float f = fract(t / 3.0);
        float a = mod(seg, 5.0), b = mod(seg + 1.0, 5.0);
        float ca = a < 0.5 ? 8.0 : a < 1.5 ? 13.0 : a < 2.5 ? 1.0 : a < 3.5 ? 5.0 : 0.0;
        float cb = b < 0.5 ? 8.0 : b < 1.5 ? 13.0 : b < 2.5 ? 1.0 : b < 3.5 ? 5.0 : 0.0;
        float w = smoothstep(0.85, 1.0, f);
        vec2 uv = vUv; uv.y = (uv.y - 0.5) * 2.0 + 0.5;
        vec3 col = mix(cellCol(ca, uv - vec2(w, 0.0)), cellCol(cb, uv + vec2(1.0 - w, 0.0)), step(1.0 - w, uv.x) );
        if (uv.y < 0.0 || uv.y > 1.0) { float k = vUv.x * 12.0 + t * 2.0; col = 0.5 + 0.5 * cos(6.28 * (k * 0.1 + vec3(0.0, 0.33, 0.67))); col *= step(0.5, fract(vUv.x * 40.0 - t * 3.0)) * 0.6 + 0.4; }
        vec2 px = fract(vUv * vec2(220.0, 110.0)); col *= 0.75 + 0.25 * step(0.2, px.x) * step(0.2, px.y);
        gl_FragColor = vec4(col * 1.25, 1.0); }`,
  });
  const scrG = merge([part(new THREE.PlaneGeometry(10.6, 5.6), '#fff', 0, y0 + H + 3.2, -0.62, 0, Math.PI, 0), part(new THREE.PlaneGeometry(10.6, 5.6), '#fff', 0, y0 + H + 3.2, 0.62)]);
  const sm = new THREE.Mesh(scrG, scr); sm.position.set(cx, 0, cz); sm.rotation.y = ry; S.group.add(sm);
  // semáforo (5 luces) bajo la viga
  const lampG = new THREE.SphereGeometry(0.45, 12, 8);
  const lampM = new THREE.MeshBasicMaterial({ toneMapped: false });
  const lamps = new THREE.InstancedMesh(lampG, lampM, 10);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  for (let k = 0; k < 10; k++) {
    const lx = (k % 5 - 2) * 1.3, lz = k < 5 ? -1.35 : 1.35;
    v.set(lx, y0 + H - 5.0, lz).applyQuaternion(q).add(new THREE.Vector3(cx, 0, cz));
    m4.compose(v, q, one); lamps.setMatrixAt(k, m4); lamps.setColorAt(k, new THREE.Color('#330000'));
    parts.push(part(box(1.1, 1.1, 0.4), '#111', lx, y0 + H - 5.0, lz * 0.9));
  }
  parts.push(part(box(7.2, 0.3, 3.2), '#111', 0, y0 + H - 4.3, 0));
  S.group.add(lamps);
  const cR = new THREE.Color('#ff2a1a'), cG = new THREE.Color('#2aff4a'), cOff = new THREE.Color('#3a0a08'), cY = new THREE.Color('#ffd23f');
  S.updaters.push((dt, t) => {
    const g = window.__game && window.__game(); let n = 0, green = false;
    if (g && g.state === 'count') n = Math.max(0, Math.min(5, Math.floor((3.6 - g.count) / 0.72) + 1)); else if (g && g.time < 3) green = true;
    for (let k = 0; k < 10; k++) {
      const c = k % 5; lamps.setColorAt(k, green ? cG : (g && g.state === 'count') ? (c < n ? cR : cOff) : (Math.sin(t * 4 + c) > 0.3 ? cY : cOff));
    }
    lamps.instanceColor.needsUpdate = true;
  });
  // fusionar en el mundo
  const toW = g => { g.rotateY(ry); g.translate(cx, 0, cz); return g; };
  solid.push(toW(merge(parts))); signs.push(toW(merge(sg))); glow.push(toW(merge(gl)));
  // banderas sobre las torres
  S._flags = S._flags || [];
  for (const sd of [-1, 1]) { const x = sd * tx; S._flags.push([cx - T.rx[0] * x, y0 + H + 4.6, cz - T.rz[0] * x, ry + Math.PI / 2, 1.4]); }
}

// ---------- gradas con público ----------
function standModule(L, rows, pal, ci) {
  const P = [];
  for (let k = 0; k < rows; k++) {
    const h = 0.5 + k * 0.7, z = 0.8 + k * 1.4;
    P.push(part(box(L, h + 3, 1.4), k % 2 ? '#d9dde6' : '#c4c9d4', 0, h / 2 - 1.5, z));
    P.push(part(box(L, 0.18, 0.12), pal[(k + ci) % 3], 0, h + 0.05, z - 0.65));
  }
  const D = rows * 1.4 + 0.8, Hb = 0.5 + rows * 0.7;
  P.push(part(box(L + 0.6, Hb + 6, 0.5), '#9aa1b0', 0, Hb / 2 + 1.5, D));
  P.push(part(box(0.5, Hb + 6.5, D + 0.6), '#9aa1b0', -L / 2 - 0.25, Hb / 2 + 1.5, D / 2));
  P.push(part(box(0.5, Hb + 6.5, D + 0.6), '#9aa1b0', L / 2 + 0.25, Hb / 2 + 1.5, D / 2));
  // tejado a rayas sobre postes
  const roofY = Hb + 4.6;
  for (let s = 0; s < 8; s++) P.push(part(box(L / 8, 0.3, D + 2.4), s % 2 ? '#ffffff' : pal[ci % pal.length], -L / 2 + L / 16 + s * L / 8, roofY, D / 2 - 0.6, -0.12, 0, 0));
  for (const px of [-L / 2 + 0.3, 0, L / 2 - 0.3]) P.push(part(cyl(0.15, 0.15, roofY + 2, 6), '#555b66', px, roofY / 2 - 1, -0.3));
  // frontal con barandilla
  P.push(part(box(L, 1.0, 0.25), pal[(ci + 1) % pal.length], 0, 0.5, 0));
  return { geo: merge(P), D, Hb, roofY };
}
function stands(S, solid, signs, glow) {
  const T = S.T, e = S.e, pal = S.pal;
  const person = merge([
    part(cyl(0.22, 0.3, 0.75, 7), '#ffffff', 0, 0.45, 0),
    part(new THREE.SphereGeometry(0.21, 8, 6), '#f2c4a0', 0, 1.06, 0),
    part(box(0.12, 0.5, 0.12), '#f2c4a0', -0.3, 1.25, 0, 0, 0, 0.35),
    part(box(0.12, 0.5, 0.12), '#f2c4a0', 0.3, 1.25, 0, 0, 0, -0.35),
    part(new THREE.CylinderGeometry(0.23, 0.23, 0.08, 8), '#ffffff', 0, 0.84, 0),
  ]);
  const crowd = new Kind(person, crowdify(mat({ roughness: 0.7 })), { shadow: false });
  S.crowd = crowd;
  const L = 16, rows = 7;
  const mods = [];
  for (const s of [-1, 1]) for (const di of [-34, -25, -16, 13, 22, 31, -43, 40]) {
    const i = (di + T.N) % T.N, lat = s * (e + 2.4);
    const p = S.at(i, lat), dx = s * T.rx[i], dz = s * T.rz[i], tx = T.tx[i], tz = T.tz[i];
    const D = rows * 1.4 + 1.5; let ok = true;
    for (const u of [-L / 2, 0, L / 2]) for (const w of [0, D / 2, D]) { const x = p.x + tx * u + dx * w, z = p.z + tz * u + dz * w; if (S.F.dist(x, z) < e + 1.2 || !S.free(x, z, 0.5)) ok = false; }
    if (!ok) continue;
    mods.push({ p, dx, dz, tx, tz, s, i });
    for (const u of [-L / 2, 0, L / 2]) for (const w of [D * 0.3, D * 0.8]) S.take(p.x + tx * u + dx * w, p.z + tz * u + dz * w, 5);
  }
  mods.forEach((M, n) => {
    const ci = n % 3, mod = standModule(L, rows, pal, ci);
    const ry = S.face(M.dx, M.dz), y = S.gy(M.p.x, M.p.z);
    solid.push(xform(mod.geo, M.p.x, y, M.p.z, ry, 1)); mod.geo.dispose();
    // cartel en la fachada trasera y en el frontal
    signs.push(xform(panelGeo(L - 1, 1.6, (n * 5 + 3) % 12), M.p.x, y + mod.roofY + 1.3, M.p.z, ry + Math.PI, 1));
    const fr = panelGeo(L - 0.4, 0.95, (n * 3 + 1) % 12); fr.translate(0, 0.5, 0.14); signs.push(xform(fr, M.p.x, y, M.p.z, ry + Math.PI, 1));
    // público
    for (let k = 0; k < rows; k++) {
      const h = 0.5 + k * 0.7, z = 0.8 + k * 1.4;
      for (let u = -L / 2 + 0.5; u < L / 2 - 0.3; u += 0.78) {
        if (S.r() < 0.1) continue;
        const uu = u + (S.r() - 0.5) * 0.2;
        const x = M.p.x + M.tx * uu * 1 + M.dx * z, zz = M.p.z + M.tz * uu + M.dz * z;
        // el +z local del módulo apunta hacia fuera: el público mira hacia la pista
        crowd.add(x, y + h, zz, ry + Math.PI + (S.r() - 0.5) * 0.5, 0.95 + S.r() * 0.15, S.pick(pal.concat(['#3a3f4a', '#ffffff', '#7a4f2e', '#2de2e6', '#ff6fb5'])));
      }
    }
    // banderas sobre el tejado
    for (const u of [-L / 2 + 1, L / 2 - 1]) S._flags.push([M.p.x + M.tx * u + M.dx * (rows * 1.4 + 0.8), y + mod.roofY + 3.2, M.p.z + M.tz * u + M.dz * (rows * 1.4 + 0.8), ry + Math.PI / 2, 1.2]);
  });
  // gente de pie junto a la valla en algunas zonas (instancias extra)
  S.scatterOut(70, 0.6, 3.5, 0.4, (x, z, d, i, s) => {
    if (!(i < 70 || i > T.N - 70)) return;
    crowd.add(x, S.gy(x, z), z, S.face(-s * T.rx[i], -s * T.rz[i]) + (S.r() - 0.5), 1, S.pick(pal));
  }, 4);
}
export function buildCrowdAndFlags(S) {
  const crowd = S.crowd; if (crowd) crowd.build(S.group);
  // banderas con mástil (instanciadas, ondean con shader)
  const L = S._flags || []; if (!L.length) return;
  const poles = new Kind(part(cyl(0.08, 0.1, 4.2, 6), '#e8e8e8', 0, -2.1, 0), mat({ metalness: 0.4, roughness: 0.4 }), { shadow: false });
  const fg = new THREE.PlaneGeometry(2.6, 1.6, 10, 4); fg.translate(1.3, -0.8, 0);
  const flags = new Kind(part(fg, '#ffffff'), flagify(mat({ side: THREE.DoubleSide, roughness: 0.8 }), 2.6, 0.35), { shadow: false });
  L.forEach(([x, y, z, ry, s], n) => { poles.add(x, y, z, 0, s); flags.add(x, y, z, ry + (S.r() - 0.5) * 0.4, s, S.pal[n % S.pal.length]); });
  poles.build(S.group); flags.build(S.group);
}

// ---------- carteles publicitarios ----------
function billboards(S, solid, signs, glow) {
  const T = S.T, e = S.e, step = 26;
  let n = 0;
  for (let i = 10; i < T.N - 10; i += step + ((S.r() * 10) | 0)) {
    const s = (n++ % 2) ? 1 : -1; let si = s;
    if (Math.abs(T.curv[i]) > 0.003) si = T.curv[i] > 0 ? 1 : -1;  // exterior de la curva: se ve mejor
    const lat = si * (e + 2.6), p = S.at(i, lat);
    if (!S.okOut(p.x, p.z, 4.6, 0.6)) continue;
    S.take(p.x, p.z, 4.6);
    const tw = Math.atan2(-si * T.rx[i] * 0.85 - T.tx[i] * 0.55, -si * T.rz[i] * 0.85 - T.tz[i] * 0.55);
    const y = S.gy(p.x, p.z), cell = S.pick([0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 14, 15]);
    const big = S.r() < 0.35, w = big ? 12 : 8.4, h = w / 2, hb = big ? 3.2 : 2.4;
    const P = [part(box(w + 0.6, h + 0.6, 0.4), '#2b2f3a', 0, hb + h / 2, -0.15)];
    for (const sx of [-w / 3, w / 3]) P.push(part(cyl(0.18, 0.22, hb + 1, 6), '#555b66', sx, (hb + 1) / 2 - 0.5, -0.3));
    P.push(part(box(w + 0.8, 0.25, 0.8), S.pal[n % S.pal.length], 0, hb + h + 0.35, 0));
    solid.push(xform(merge(P), p.x, y, p.z, tw, 1));
    signs.push(xform(panelGeo(w, h, cell), p.x, y + hb + h / 2, p.z, tw, 1).translate(0, 0, 0));
    const back = panelGeo(w, h, (cell + 5) % 12); back.rotateY(Math.PI); back.translate(0, 0, -0.36);
    signs.push(xform(back, p.x, y + hb + h / 2, p.z, tw, 1));
    if (S.night) for (let k = 0; k < 3; k++) glow.push(xform(part(new THREE.SphereGeometry(0.18, 6, 4), '#fff2c0', -w / 3 + k * w / 3, hb + h + 0.6, 0.5), p.x, y, p.z, tw, 1));
  }
}

// ---------- banderolas cruzando la pista ----------
function bunting(S, solid, glow) {
  const T = S.T, e = S.e, pal = S.pal;
  const neon = S.T.def.theme === 'neon';
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute([-0.32, 0, 0, 0.32, 0, 0, 0, -0.85, 0], 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); pg.computeVertexNormals();
  const pennants = new Kind(part(pg, '#ffffff'), hangify(mat({ side: THREE.DoubleSide, roughness: 0.8, emissive: neon ? '#ffffff' : '#000000', emissiveIntensity: neon ? 0.15 : 0 }), 0.35), { shadow: false });
  const bulbs = [];
  const count = Math.max(5, Math.round(T.len / 190));
  for (let c = 0; c < count; c++) {
    const i = Math.round((c + 0.55) * T.N / count) % T.N;
    if (i < 25 || i > T.N - 25) continue;
    const a = S.at(i, -(e + 1.8)), b = S.at(i, e + 1.8);
    if (S.F.dist(a.x, a.z) < e + 0.8 || S.F.dist(b.x, b.z) < e + 0.8) continue;
    const ya = S.gy(a.x, a.z), yb = S.gy(b.x, b.z), top = Math.max(ya, yb, T.py[i]) + 11.5;
    for (const p of [[a, ya], [b, yb]]) {
      const h = top - p[1] + 0.5;
      solid.push(part(cyl(0.22, 0.3, h, 8), '#e8e8e8', p[0].x, p[1] + h / 2, p[0].z));
      solid.push(part(new THREE.SphereGeometry(0.35, 8, 6), pal[0], p[0].x, top + 0.5, p[0].z));
      S.take(p[0].x, p[0].z, 1);
    }
    for (const [oi, off] of [[0, 0], [1, -1.6]]) {
      const pts = [], M = 40;
      for (let k = 0; k <= M; k++) { const u = k / M; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * u, top + off - 2.4 * 4 * u * (1 - u) + (ya - yb) * 0, a.z + (b.z - a.z) * u)); }
      const curve = new THREE.CatmullRomCurve3(pts);
      solid.push(part(new THREE.TubeGeometry(curve, 30, 0.05, 4), '#333'));
      const ry = Math.atan2(T.tx[i], T.tz[i]);
      const nP = Math.floor(2 * (e + 1.8) / 0.9);
      for (let k = 1; k < nP; k++) {
        const u = k / nP, P = curve.getPoint(u);
        if (neon) { if (k % 2 === 0) glow.push(part(new THREE.SphereGeometry(0.16, 6, 4), pal[(k / 2 + c) % pal.length | 0], P.x, P.y - 0.15, P.z)); else pennants.add(P.x, P.y, P.z, ry, 0.8, pal[(k + c + oi) % pal.length]); }
        else pennants.add(P.x, P.y, P.z, ry, 1, pal[(k + c * 2 + oi * 3) % pal.length]);
      }
    }
  }
  S._pennants = pennants;
}

// ---------- globos aerostáticos ----------
function balloonGeo(c1, c2, c3) {
  const prof = [];
  for (let k = 0; k <= 14; k++) { const t = k / 14, a = -Math.PI / 2 + t * Math.PI; const r = Math.cos(a) * (t < 0.5 ? 0.55 + t * 0.9 : 1) * 5; prof.push(new THREE.Vector2(Math.max(0.6, r), Math.sin(a) * 6 + (t < 0.4 ? -1.2 * (0.4 - t) : 0))); }
  const lg = new THREE.LatheGeometry(prof, 16);
  const col = new THREE.Color(), A = new THREE.Color(c1), B = new THREE.Color(c2), C = new THREE.Color(c3);
  const env = part(lg, (x, y, z) => { const seg = Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 16 + 0.5) % 16; if (y < -3.6 && y > -4.6) return col.copy(C); return col.copy(seg % 2 ? A : B); }, 0, 0, 0);
  const P = [env, part(box(1.4, 1.1, 1.4), '#8a5a2b', 0, -8.6, 0), part(cyl(0.75, 0.6, 0.35, 8), '#333', 0, -6.3, 0)];
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) P.push(part(cyl(0.03, 0.03, 2.4, 3), '#444', x, -7.3, z));
  return merge(P);
}
function balloons(S) {
  const pal = S.pal, list = [];
  const variants = [[pal[0], pal[1], '#ffffff'], [pal[2], '#ffffff', pal[0]], [pal[3], pal[1], pal[2]]];
  const geos = variants.map(v => balloonGeo(...v));
  const m = mat({ roughness: 0.55, emissive: S.night ? '#ff9a40' : '#000000', emissiveIntensity: S.night ? 0.12 : 0 });
  const n = S.T.def.theme === 'neon' ? 0 : 7;
  for (let k = 0; k < n * 20 && list.length < n; k++) {
    const x = S.F.x0 - 60 + S.r() * (S.F.x1 - S.F.x0 + 120), z = S.F.z0 - 60 + S.r() * (S.F.z1 - S.F.z0 + 120);
    if (S.F.dist(x, z) < S.e + 25) continue;
    if (list.some(b => (b.x - x) ** 2 + (b.z - z) ** 2 < 70 * 70)) continue;
    list.push({ x, z, y: 38 + S.r() * 45, v: k % 3, ph: S.r() * 6.28, sp: 0.04 + S.r() * 0.05 });
  }
  const ims = geos.map((g, v) => { const c = list.filter(b => b.v === v).length; if (!c) return null; const im = new THREE.InstancedMesh(g, m, c); im.frustumCulled = false; S.group.add(im); return im; });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), ax = new THREE.Vector3(0, 1, 0);
  S.updaters.push((dt, t) => {
    const ix = [0, 0, 0];
    for (const b of list) {
      const im = ims[b.v]; if (!im) continue;
      p.set(b.x + Math.sin(t * b.sp + b.ph) * 18, b.y + Math.sin(t * 0.5 + b.ph) * 1.5, b.z + Math.cos(t * b.sp * 0.8 + b.ph) * 18);
      q.setFromAxisAngle(ax, t * 0.05 + b.ph); m4.compose(p, q, sc); im.setMatrixAt(ix[b.v]++, m4);
    }
    for (const im of ims) if (im) im.instanceMatrix.needsUpdate = true;
  });
}

// ---------- cierre: llamar al final del tema ----------
export function closeCommon(S) {
  buildCrowdAndFlags(S);
  if (S._pennants) S._pennants.build(S.group);
  finishCommon(S);
}

// ---------- horizonte: anillo de montañas ----------
// o: { gap, depth, hMin, hMax, colors:[bajo, medio, alto], snow, snowLine, seed, freq, base, ridge, A }
export function horizon(S, o) {
  const F = S.F, T = S.T, cx = F.cx, cz = F.cz, A = o.A || 200, K = o.K || 8;
  const rin = new Float32Array(A);
  for (let i = 0; i < T.N; i += 2) {
    const dx = T.px[i] - cx, dz = T.pz[i] - cz, a = Math.atan2(dz, dx), b = Math.floor((a + Math.PI) / (2 * Math.PI) * A) % A, r = Math.hypot(dx, dz) + S.e + o.gap;
    const w = Math.ceil(A * Math.atan2(S.e + o.gap, Math.hypot(dx, dz) + 1) / (2 * Math.PI)) + 1;
    for (let k = -w; k <= w; k++) { const j = (b + k + A) % A; rin[j] = Math.max(rin[j], r); }
  }
  for (let pass = 0; pass < 6; pass++) { const c = rin.slice(); for (let j = 0; j < A; j++) rin[j] = Math.max(c[j], (c[(j - 1 + A) % A] + c[j] * 2 + c[(j + 1) % A]) / 4); }
  const pos = [], col = [], idx = [], cl = o.colors.map(c => new THREE.Color(c)), snow = new THREE.Color(o.snow || '#ffffff'), tmp = new THREE.Color();
  const base = o.base !== undefined ? o.base : -4, seed = o.seed || 0, fr = o.freq || 3;
  for (let a = 0; a <= A; a++) {
    const j = a % A, ang = j / A * Math.PI * 2 - Math.PI, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let k = 0; k < K; k++) {
      const u = k / (K - 1), r = rin[j] + o.depth * u;
      let n = 0, amp = 1, f = fr, tot = 0;
      for (let oct = 0; oct < 4; oct++) { let v = noise3(ca * f + seed, sa * f - seed, u * 1.2 * (oct + 1)); if (o.ridge) v = 1 - Math.abs(2 * v - 1); n += v * amp; tot += amp; amp *= 0.5; f *= 2.1; }
      n /= tot;
      const prof = Math.min(1, Math.sin(Math.min(1, u * 1.6) * Math.PI / 2));
      let h = o.hMin + (o.hMax - o.hMin) * Math.pow(n, o.pow || 1.6);
      if (o.mesa) h = (n > 0.5 ? o.hMax * (0.75 + 0.25 * n) : o.hMin * n * 2);
      const y = base + (k === 0 ? -6 : prof * h);
      pos.push(cx + ca * r, y, cz + sa * r);
      const t = (y - base) / o.hMax;
      if (t < 0.5) tmp.copy(cl[0]).lerp(cl[1], t * 2); else tmp.copy(cl[1]).lerp(cl[2], (t - 0.5) * 2);
      if (o.snowLine && y - base > o.snowLine * o.hMax + (noise3(ca * 9, sa * 9, 3) - 0.5) * 0.15 * o.hMax) tmp.copy(snow);
      if (o.bands) { const bnd = Math.sin((y - base) * o.bands) * 0.06; tmp.offsetHSL(0, 0, bnd); }
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }
  for (let a = 0; a < A; a++) for (let k = 0; k < K - 1; k++) { const p0 = a * K + k, p1 = p0 + K; idx.push(p0, p0 + 1, p1, p1, p0 + 1, p1 + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: !!o.flat, side: THREE.DoubleSide, ...(o.mat || {}) }));
  m.matrixAutoUpdate = false; m.userData.noGround = true; S.group.add(m);
  return { mesh: m, rin };
}
