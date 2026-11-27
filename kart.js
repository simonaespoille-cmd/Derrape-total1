// =====================================================================
// kart.js — MODELOS DE KART Y PILOTO (propiedad: especialista de personajes)
// createKartModel(ch) → { group: THREE.Group, update(k, dt, time, camDist?), dispose(), pose(name), driver, kart }
//   group: se añade a la escena tal cual. update() coloca y orienta el modelo a partir del
//   estado físico k (ver physics.js): k.pos (punto de contacto con el suelo), k.heading,
//   k.normal (inclinación), k.steerVis, k.s (giro de ruedas), k.drift (derrape: el modelo gira
//   ~20-30° hacia dentro), k.spinA (trompo), k.grounded, k.vel.y, k.boostT, k.starT, k.hitFlash,
//   k.trickT (pirueta en el aire), k.shield, k.finished (celebra), k.driftLvl.
//   camDist (opcional, m): distancia a la cámara. < ~2.8 m ⇒ el modelo se vuelve semitransparente
//   (no tapa la vista); > 28 / > 60 m ⇒ LOD (sin sombras de piezas pequeñas, sin cara/volante).
//   Golpe (k.hitFlash pasa a 1): voltereta lateral con salto + estrellitas girando sobre la cabeza
//   (sin tinte ni parpadeo). Ya NO hay encogimiento (k.shrinkT se ignora).
//   Todos los campos son opcionales salvo pos (sirve un estado ficticio, ver fakeKartState()).
//   Escala: kart ≈ 1.9 m de largo, 1.3 m de ancho. Forward del modelo = +Z local.
//   pose('race'|'idle'|'celebrate') — pose del piloto para menús/podio ('race' = por defecto).
// celebrate(model, t)      — atajo: pone la pose de celebración (t opcional, reinicia la animación).
// fakeKartState(x,y,z,heading) → estado mínimo válido para update() en menús/podio.
// Rendimiento: 13 mallas por kart (todas comparten 1 material-paleta salvo la llama), sombras proyectadas.
// =====================================================================
import * as THREE from 'three';
import { Palette, Builder, xf, sph, ell, cap, cyl, cone, rbox, tor, tube } from './kart_parts.js';
import { BODY_TYPES, buildWheel, emblem } from './kart_bodies.js';
import { buildDriver, DRIVERS } from './kart_drivers.js';

// ---------------------------------------------------------------- diseño de cada kart
const KART_DESIGN = {
  lola: { type: 'classic', accent2: '#ffd23f', seat: '#2a2a30', rim: '#ffd23f' },
  max: { type: 'formula', accent2: '#ffe14d', seat: '#1b2333', rim: '#e8ecf2' },
  pipa: { type: 'bubble', accent2: '#ff2e8a', seat: '#ffffff', rim: '#ff2e8a' },
  bruno: { type: 'muscle', accent2: '#ffb347', seat: '#5a3418', rim: '#ffb347' },
  nina: { type: 'future', accent2: '#2de2e6', seat: '#2a1648', rim: '#d6b3ff', body2: '#5a22b0' },
  coco: { type: 'buggy', accent2: '#ff5aa5', seat: '#6b4223', rim: '#f2e14b', cage: '#f2e14b' },
  iker: { type: 'formula', ice: true, accent2: '#3ccbe8', seat: '#20304a', rim: '#ffffff', bodyKind: 'candy' },
  sombra: { type: 'future', dark: true, bodyCol: '#363c4a', accent2: '#18d6a3', seat: '#111216', rim: '#18d6a3', body2: '#3b3f48' },
};

// ---------------------------------------------------------------- entorno de reflejos de reserva
let _fallbackEnv = null;
function fallbackEnv() {
  if (_fallbackEnv) return _fallbackEnv;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#6aa8ff'); gr.addColorStop(0.45, '#e8f4ff'); gr.addColorStop(0.5, '#fff8ea'); gr.addColorStop(0.56, '#8a8478'); gr.addColorStop(1, '#3a3a3a');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#ffffff'; for (const [x, y, w, h] of [[30, 18, 50, 16], [150, 24, 60, 12], [100, 40, 30, 8], [210, 8, 30, 10]]) g.fillRect(x, y, w, h);
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return (_fallbackEnv = t);
}

// ---------------------------------------------------------------- llama de escape
let _flameGeo = null;
function flameGeo() {
  if (_flameGeo) return _flameGeo;
  const mk = (r, h, c0, c1) => {
    const g = new THREE.ConeGeometry(r, h, 12, 4, true); g.translate(0, h / 2, 0); g.rotateX(Math.PI / 2); // base en z = 0, punta en z = +h
    const p = g.attributes.position, col = new Float32Array(p.count * 3), a = new THREE.Color(c0), b = new THREE.Color(c1), t = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const f = Math.min(1, Math.max(0, p.getZ(i) / h)); t.copy(a).lerp(b, f).multiplyScalar(Math.min(1, 0.2 + f * 4) * Math.pow(1 - f, 1.3)); col.set([t.r, t.g, t.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); return g;
  };
  // forma: la punta del cono está en +Z (z = h), base en z = 0
  const outer = mk(1, 1, '#ff9a2a', '#ff2a00'), inner = mk(0.55, 0.7, '#fff6c0', '#ffc040');
  { const c = outer.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 1.6, c.getY(i) * 1.3, c.getZ(i)); }
  const merge = (gs) => { const pos = [], col = [], idx = []; let o = 0; for (const g of gs) { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(c.getX(i), c.getY(i), c.getZ(i)); } const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i] + o); o += p.count; } const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); m.setIndex(idx); return m; };
  return (_flameGeo = merge([outer, inner]));
}

// ---------------------------------------------------------------- estrellitas de mareo
let _starGeo = null, _starMat = null;
function starGeo() {
  if (_starGeo) return _starGeo;
  const sh = new THREE.Shape(), N = 4;
  for (let i = 0; i <= N * 2; i++) { const a = i / (N * 2) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.05 : 0.15; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1 }); g.translate(0, 0, -0.015);
  return (_starGeo = g);
}
function starMat() { return _starMat || (_starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.0, 0.45), toneMapped: false })); }

// ---------------------------------------------------------------- volante
function buildSteeringWheel(pal, C) {
  const b = new Builder(pal);
  b.add(tor(0.15, 0.024, 8, 28), C.grip);
  for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 3 + Math.PI; const g = rbox(0.03, 0.14, 0.018, 0.008, 1); g.translate(0, 0.07, 0); g.rotateZ(a); b.add(g, C.dark); }
  b.add(cyl(0.05, 0.055, 0.04, 16), C.accent, 0, 0, 0.0, Math.PI / 2, 0, 0);
  b.add(ell(0.035, 0.035, 0.012, 12, 8), C.chrome, 0, 0, -0.022);
  b.add(cyl(0.022, 0.022, 0.08, 8), C.chrome, 0, 0, 0.05, Math.PI / 2, 0, 0);
  return b.build();
}

// ---------------------------------------------------------------- creación
const _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _n = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1), _s3 = new THREE.Vector3(1, 1, 1);

export function createKartModel(ch) {
  const design = KART_DESIGN[ch.id] || KART_DESIGN.lola;
  const pal = new Palette();
  const C = {
    body: pal.c(design.bodyCol || ch.body, design.bodyKind || 'candy'), body2: pal.c(design.body2 || ch.body, 'paint'), accent: pal.c(ch.accent, 'paint'), accent2: pal.c(design.accent2, 'paint'),
    white: pal.c('#f6f6f6', 'gloss'), chrome: pal.c('#e8ecf2', 'chrome'), dark: pal.c('#26282e', 'plastic'), metal: pal.c('#8a9099', 'metal'), black: pal.c('#0c0c0e', 'matte'),
    seat: pal.c(design.seat, 'leather'), seatTrim: pal.c(ch.accent, 'leather'), light: pal.c('#fff6d8', 'glow'), glow: pal.c(design.accent2 || ch.accent, 'glow'),
    ice: pal.c('#c8f4ff', 'glass'), cage: pal.c(design.cage || '#e8ecf2', design.cage ? 'paint' : 'chrome'), ivory: pal.c('#f4ead0', 'gloss'), grip: pal.c('#1e1f24', 'rubber'),
  };
  if (design.type === 'future') C.glow = pal.c(design.accent2, 'glow');
  const drv = buildDriver(pal, ch);
  const emb = (DRIVERS[ch.id] || DRIVERS.lola).emblem;

  // chasis
  const cb = new Builder(pal);
  const spec = BODY_TYPES[design.type](cb, C, { emblem: emb, ice: design.ice, dark: design.dark });
  // pilotos traseros (luz roja con bisel cromado), posición por tipo de carrocería
  const TAIL = { classic: [0.28, 0.3, -0.875, 0.13], formula: [0.25, 0.3, -0.855, 0.1], bubble: [0.27, 0.36, -0.79, 0.12], muscle: [0.38, 0.36, -0.915, 0.18], future: [0.3, 0.3, -0.895, 0.16], buggy: [0.27, 0.34, -0.815, 0.11] }[design.type];
  if (TAIL) {
    const tail = pal.c('#ff2a1e', 'glow');
    // busca la superficie trasera real de la carrocería alrededor de (x, y)
    let zMin = TAIL[2];
    for (const g of cb.list) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i); if (Math.abs(x - TAIL[0]) < TAIL[3] * 0.5 && Math.abs(y - TAIL[1]) < 0.04 && z < zMin && z > -1.15) zMin = z; } }
    const shape = { classic: 'round', formula: 'bar', bubble: 'round', muscle: 'triple', future: 'strip', buggy: 'round' }[design.type];
    if (shape === 'strip') { // tira LED continua de lado a lado
      cb.add(rbox(TAIL[0] * 2 + TAIL[3] + 0.04, 0.06, 0.04, 0.02, 2), C.dark, 0, TAIL[1], zMin + 0.01);
      cb.add(rbox(TAIL[0] * 2 + TAIL[3], 0.03, 0.04, 0.012, 2), tail, 0, TAIL[1], zMin - 0.006);
    } else for (const sx of [-1, 1]) {
      if (shape === 'round') {
        cb.add(cyl(0.062, 0.062, 0.04, 18), C.chrome, sx * TAIL[0], TAIL[1], zMin + 0.01, Math.PI / 2, 0, 0);
        cb.add(ell(0.048, 0.048, 0.022, 14, 8), tail, sx * TAIL[0], TAIL[1], zMin - 0.012);
      } else if (shape === 'triple') {
        cb.add(rbox(TAIL[3] + 0.04, 0.085, 0.04, 0.015, 2), C.chrome, sx * TAIL[0], TAIL[1], zMin + 0.012);
        for (let j = -1; j <= 1; j++) cb.add(rbox(TAIL[3] * 0.28, 0.05, 0.04, 0.012, 1), j ? tail : pal.c('#ffb020', 'glow'), sx * (TAIL[0] + j * TAIL[3] * 0.33), TAIL[1], zMin - 0.004);
      } else {
        cb.add(rbox(TAIL[3] + 0.035, 0.06, 0.04, 0.015, 2), C.chrome, sx * TAIL[0], TAIL[1], zMin + 0.012);
        cb.add(rbox(TAIL[3], 0.032, 0.04, 0.012, 2), tail, sx * TAIL[0], TAIL[1], zMin - 0.004);
      }
    }
    // placa trasera con el emblema del piloto (el detalle que se ve el 95 % del tiempo) + difusor
    cb.add(rbox(0.25, 0.15, 0.03, 0.03, 2), C.accent2, 0, TAIL[1] - 0.06, zMin - 0.004);
    emblem(cb, C.body, emb, 0, TAIL[1] - 0.06, zMin - 0.022, 0, Math.PI, 0, 0.09);
    for (let j = -2; j <= 2; j++) cb.add(rbox(0.022, 0.07, 0.14, 0.008, 1), C.dark, j * 0.11, 0.16, zMin + 0.07);
    cb.add(rbox(0.6, 0.025, 0.18, 0.01, 1), C.dark, 0, 0.11, zMin + 0.06);
    // franja de color de acento en la trasera
    cb.add(rbox(TAIL[0] * 2 - TAIL[3] - 0.08, 0.025, 0.03, 0.01, 1), C.accent, 0, TAIL[1] + 0.07, zMin - 0.002);
  }
  const seatY = 0.42 + (design.type === 'bubble' || design.type === 'buggy' ? 0.04 : 0), seatZ = design.type === 'muscle' ? -0.34 : -0.3;
  drv.legs(cb, seatY, seatZ);
  const W = spec.wheels;
  const wheelF = buildWheel(pal, { r: W.fr, w: W.fw, style: W.style, rim: pal.c(design.rim, 'paint'), rimStyle: W.rimStyle, accent: W.accent });
  const wheelR = W.rr === W.fr && W.rw === W.fw ? wheelF : buildWheel(pal, { r: W.rr, w: W.rw, style: W.style, rim: pal.c(design.rim, 'paint'), rimStyle: W.rimStyle, accent: W.accent });
  const steerGeo = buildSteeringWheel(pal, C);
  const chassisGeo = cb.build();
  const mat = pal.material();
  // tinte emisivo global (destello blanco de golpe / chisporroteo de la onda; la supercarga solo da un rim dorado leve) sin recompilar shaders
  const tintU = { value: new THREE.Color(0, 0, 0) }, rimU = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTint = tintU; sh.uniforms.uRim = rimU;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 uTint; uniform float uRim;\nvoid main() {')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\tfloat kFr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);\n\ttotalEmissiveRadiance += uTint * mix(0.35 + 0.65 * diffuseColor.rgb, vec3(kFr * 1.8), uRim);');
  };
  mat.customProgramCacheKey = () => 'kart-tint';
  const flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });

  const mk = (geo, parent, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = cast; parent.add(m); return m; };
  const detail = [], smallCast = [];
  const group = new THREE.Group(); group.name = 'kart-' + ch.id;
  const kart = new THREE.Group(); group.add(kart);                 // trucos, squash
  const COM = 0.45;                                                 // altura del centro de masas (pivote de piruetas)
  const spin = new THREE.Group(); spin.position.y = COM; kart.add(spin); // piruetas alrededor del centro de masas
  const body = new THREE.Group(); body.position.y = -COM; spin.add(body);
  const chassis = new THREE.Group(); body.add(chassis);            // suspensión, balanceo
  mk(chassisGeo, chassis);
  // ruedas
  const wheels = [];
  for (const [x, z, front] of [[W.fx, W.fz, 1], [-W.fx, W.fz, 1], [W.rx, W.rz, 0], [-W.rx, W.rz, 0]]) {
    const r = front ? W.fr : W.rr, piv = new THREE.Object3D(); piv.position.set(x, r, z); body.add(piv);
    const m = mk(front ? wheelF : wheelR, piv); m.receiveShadow = false; if (x < 0) m.rotation.y = Math.PI;
    wheels.push({ piv, m, r, front, x });
  }
  // volante
  const steerPivot = new THREE.Object3D(); steerPivot.position.set(...spec.steer.p); steerPivot.rotation.x = Math.abs(spec.steer.tilt); chassis.add(steerPivot);
  const steerMesh = mk(steerGeo, steerPivot, false);
  // piloto
  const torsoPivot = new THREE.Object3D(); torsoPivot.position.set(0, seatY + 0.02, seatZ + 0.02); chassis.add(torsoPivot);
  const torso = mk(drv.torso, torsoPivot);
  const headPivot = new THREE.Object3D(); headPivot.position.set(...drv.neck); torsoPivot.add(headPivot);
  const head = mk(drv.head, headPivot); head.position.y = drv.headY;
  const eyes = mk(drv.eyes, headPivot, false); eyes.position.y = drv.headY;
  const eyeCenter = drv.R * 0.9 * Math.sin(0.04);
  eyes.geometry.translate(0, -eyeCenter, 0); eyes.position.y += eyeCenter; // pivote de parpadeo en la altura de los ojos
  let mouth = null;
  if (drv.mouth) { mouth = mk(drv.mouth, headPivot, false); mouth.position.set(drv.mouthPos[0], drv.headY + drv.mouthPos[1], drv.mouthPos[2]); }
  // pelo / cintas dinámicos
  let dynM = null; const dynPiv = new THREE.Object3D();
  if (drv.dyn) { dynPiv.position.set(drv.dynPos[0], drv.headY + drv.dynPos[1], drv.dynPos[2]); headPivot.add(dynPiv); dynM = mk(drv.dyn, dynPiv); }
  // estrellitas de mareo (golpe): 4 instancias de una estrella de 4 puntas, sin sombra
  const stars = new THREE.InstancedMesh(starGeo(), starMat(), 4); stars.frustumCulled = false; stars.visible = false; kart.add(stars);
  const starY = seatY + 0.02 + drv.neck[1] + drv.headY + drv.R * 0.85, starZ = seatZ + 0.02;
  // brazos (en espacio del chasis)
  const handLocal = [new THREE.Vector3(0.15, 0.03, -0.03), new THREE.Vector3(-0.15, 0.03, -0.03)];
  const shoulderLocal = drv.shoulders.map(s => new THREE.Vector3(...s));
  const sh = new THREE.Vector3(), hd = new THREE.Vector3();
  const armPos = (i, outS, outH) => { outS.copy(shoulderLocal[i]).applyMatrix4(torsoPivot.matrix); outH.copy(handLocal[i]).applyMatrix4(steerMesh.matrix).applyMatrix4(steerPivot.matrix); };
  torsoPivot.updateMatrix(); steerPivot.updateMatrix(); steerMesh.updateMatrix();
  armPos(0, sh, hd); const armL = sh.distanceTo(hd);
  const armGeo = drv.arm(armL);
  const arms = [mk(armGeo, chassis), mk(armGeo, chassis)];
  arms[1].scale.x = -1; // espejo (el material es FrontSide: invertimos winding con una copia)
  const armGeoM = armGeo.clone(); { const p = armGeoM.attributes.position, n = armGeoM.attributes.normal; for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); } const ix = armGeoM.index; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a); } }
  arms[1].geometry = armGeoM; arms[1].scale.x = 1;
  // llamas
  const ex = spec.exhausts;
  const flame = new THREE.InstancedMesh(flameGeo(), flameMat, ex.length); flame.frustumCulled = false; flame.visible = false; chassis.add(flame);
  const exQ = ex.map(e => new THREE.Quaternion().setFromUnitVectors(_Z, new THREE.Vector3(...e.d).normalize()));
  const exP = ex.map(e => new THREE.Vector3(...e.p));
  detail.push(eyes, steerMesh); if (mouth) detail.push(mouth);
  smallCast.push(...arms, head, ...wheels.map(w => w.m)); if (dynM) smallCast.push(dynM);

  // ---------------------------------------------------------- estado de animación
  const A = {
    suspY: 0, suspV: 0, sq: 0, sqV: 0, roll: 0, pitch: 0, dYaw: 0, lean: 0, look: 0, wheelA: 0, steerA: 0,
    prevG: true, prevVy: 0, prevS: 0, prevTrick: 0, trickT: 1, trickType: 0, trickDir: 1, blinkT: 2 + Math.random() * 3, blink: 0,
    celebT: 0, hitT: 1, hitDir: 1, hitBig: 1, prevHF: 0, dizzy: 0, dynX: 0, dynXV: 0, dynZ: 0, dynZV: 0, prevG2: true, prevVy2: 0, lod: -1, fade: 1, pose: 'race', time: 0, envT: 0, mouthO: 0, boostGlow: 0, armUp: 0, armUp2: 0,
  };
  const eyesBaseY = eyes.position.y;

  function checkEnv() {
    let o = group; while (o.parent) o = o.parent;
    const want = (o.isScene && o.environment) ? null : fallbackEnv();
    if (mat.envMap !== want) { mat.envMap = want; mat.needsUpdate = true; }
  }

  // transparencia cuando la cámara está encima del kart + LOD por distancia
  function applyCam(d) {
    if (d == null) return;
    const f = d < 3.6 ? Math.max(0.25, (d - 1.4) / 2.2) : 1;
    if (f !== A.fade) {
      const tr = f < 0.999; if (mat.transparent !== tr) { mat.transparent = tr; mat.depthWrite = true; } // sin needsUpdate: evita recompilar (tirones)
      mat.opacity = f; A.fade = f;
    }
    const lod = d > 60 ? 2 : d > 28 ? 1 : 0;
    if (lod !== A.lod) { A.lod = lod; for (const o of detail) o.visible = lod < 2; for (const o of smallCast) o.castShadow = lod === 0; }
  }

  function update(k, dt = 0, time, camDist) {
    dt = Math.min(dt || 0, 0.05); A.time = time != null ? time : A.time + dt; const t = A.time;
    if ((A.envT -= dt) <= 0) { A.envT = 1; checkEnv(); }
    const s = k.s || 0, steer = k.steerVis || 0, drift = k.drift || 0, grounded = k.grounded !== false;
    const vy = k.vel ? k.vel.y : 0, spd = Math.min(1.4, Math.abs(s) / 30);
    const fast = Math.min(1, dt * 10);

    // --- colocación base
    group.position.copy(k.pos);
    applyCam(camDist);
    _q.setFromUnitVectors(_up, k.normal || _up);
    A.dYaw += ((drift ? -drift * 0.44 : 0) - A.dYaw) * Math.min(1, dt * 7);
    const wob = drift ? Math.sin(t * 17) * 0.025 + Math.sin(t * 5.3) * 0.02 : 0;
    _q2.setFromAxisAngle(_up, (k.heading || 0) + (k.spinA || 0) + A.dYaw + wob);
    group.quaternion.copy(_q).multiply(_q2);

    // --- suspensión (muelle amortiguado) y squash & stretch
    if (grounded && !A.prevG) { const imp = Math.min(1.6, Math.max(0.15, -A.prevVy * 0.09)); A.suspV -= imp * 1.6; A.sqV += imp * 3.2; }
    let fy = -A.suspY * 260 - A.suspV * 16;
    if (grounded && k.surf === 'off' && spd > 0.15) fy += (Math.sin(t * 61) + Math.sin(t * 37)) * 40 * spd;
    if (grounded) fy += Math.sin(t * 43) * 3 * (0.3 + spd); // vibración del motor
    A.suspV += fy * dt; A.suspY += A.suspV * dt; A.suspY = Math.max(-0.12, Math.min(0.1, A.suspY));
    const sqTarget = grounded ? 0 : (vy > 2 ? -0.07 : vy < -4 ? -0.03 : 0);
    A.sqV += ((sqTarget - A.sq) * 220 - A.sqV * 13) * dt; A.sq += A.sqV * dt; A.sq = Math.max(-0.15, Math.min(0.28, A.sq));
    kart.scale.set(1 + A.sq * 0.45, 1 - A.sq, 1 + A.sq * 0.45);
    A.prevG = grounded; A.prevVy = vy;

    // --- balanceo y cabeceo del chasis
    const acc = dt > 0 ? (s - A.prevS) / dt : 0; A.prevS = s;
    const rollT = (drift ? -drift * 0.09 : -steer * 0.07 * spd);
    A.roll += (rollT - A.roll) * Math.min(1, dt * 6);
    A.pitch += (Math.max(-0.07, Math.min(0.07, -acc * 0.004)) - A.pitch) * Math.min(1, dt * 5);
    chassis.position.y = A.suspY; chassis.rotation.set(A.pitch, 0, A.roll);

    // --- golpe: voltereta lateral con salto (independiente de la física, siempre termina plano)
    const hf = k.hitFlash || 0;
    if (hf > 0.9 && A.prevHF <= 0.9) { A.hitT = 0; A.hitDir = Math.random() < 0.5 ? -1 : 1; A.hitBig = grounded ? 0.55 : 1; A.dizzy = 1.9; A.trickT = 1; }
    A.prevHF = hf;
    // --- pirueta en el aire: giros con estilo que nunca dejan el kart de pie ni volcado
    const tr = k.trickT || 0;
    if (tr > 0 && A.prevTrick <= 0 && A.hitT >= 1) {
      A.trickT = 0;
      if (k.trickDir != null) { A.trickType = k.trickDir === 0 ? 2 : (Math.random() < 0.5 ? 0 : 1); A.trickDir = k.trickDir || (Math.random() < 0.5 ? -1 : 1); }
      else { A.trickType = (Math.random() * 3) | 0; A.trickDir = Math.random() < 0.5 ? -1 : 1; }
    }
    A.prevTrick = tr;
    spin.rotation.set(0, 0, 0); spin.position.y = COM;
    if (A.hitT < 1) {
      A.hitT = Math.min(1, A.hitT + dt / (0.5 + 0.3 * A.hitBig));
      const e = A.hitT, ease = e < 0.5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2;
      const big = A.hitBig > 0.9;
      spin.rotation.z = big ? ease * Math.PI * 2 * A.hitDir : Math.sin(e * Math.PI * 3) * 0.3 * (1 - e) * A.hitDir;
      // golpe leve en el suelo: salto + trompo propio (si la física no está ya girando el kart)
      if (!big && !(k.spinA)) spin.rotation.y = ease * Math.PI * 2.5 * A.hitDir;
      spin.rotation.x = Math.sin(e * Math.PI) * -0.3;
      spin.position.y = COM + Math.sin(e * Math.PI) * (big ? 0.95 : 0.5);
      if (A.hitT >= 1) A.sqV += 2.4; // squash al caer
    } else if (A.trickT < 1) {
      A.trickT = Math.min(1, A.trickT + dt / 0.62);
      const e = A.trickT, bell = Math.sin(e * Math.PI), ease = 1 - Math.pow(1 - e, 3);
      const back = Math.sin(Math.min(1, e * 1.25) * Math.PI); // llega antes al máximo, vuelve con suavidad
      if (A.trickType === 0) { spin.rotation.z = A.trickDir * 0.8 * back; spin.rotation.y = -A.trickDir * 0.45 * back; }      // inclinación lateral con estilo
      else if (A.trickType === 1) { spin.rotation.y = -ease * Math.PI * 2 * A.trickDir; spin.rotation.z = A.trickDir * 0.22 * bell; } // giro plano 360°
      else { spin.rotation.x = -0.5 * back; spin.rotation.z = Math.sin(e * Math.PI * 2) * 0.12; }                                // caballito
      spin.position.y = COM + bell * 0.35;
    }
    // estrellitas de mareo
    if (A.dizzy > 0) {
      // estrellitas que orbitan alrededor de la cabeza (r ≈ 0,38 m, ~1,5 vueltas/s, órbita algo inclinada)
      A.dizzy -= dt; const n = 4, a0 = t * 9.4, rr = 0.42, hy = starY + (A.hitT < 1 ? spin.position.y - COM : 0), sc = 1.3 * Math.min(1, A.dizzy * 2.5, (1.9 - A.dizzy) * 6);
      for (let i = 0; i < n; i++) { const a = a0 + i * Math.PI * 2 / n; _v.set(Math.cos(a) * rr, hy + Math.sin(a) * 0.09, Math.sin(a) * rr + starZ); _q.setFromAxisAngle(_Y, -a + Math.PI / 2); _s3.setScalar(sc * (0.9 + 0.2 * Math.sin(t * 13 + i))); _m4.compose(_v, _q, _s3); stars.setMatrixAt(i, _m4); }
      stars.instanceMatrix.needsUpdate = true; stars.visible = true;
    } else stars.visible = false;

    // --- ruedas
    A.wheelA += s * dt;
    const wyaw = -steer * 0.42 + (drift ? drift * 0.32 : 0);
    for (const w of wheels) {
      w.m.rotation.x = A.wheelA / w.r;
      if (w.front) w.piv.rotation.y = wyaw;
      // las ruedas siguen al chasis en vertical sólo un poco (el chasis "flota" sobre la suspensión)
      w.piv.position.y = w.r + Math.min(0, A.suspY) * 0.15;
    }
    // --- volante
    const steerT = steer * 0.95 + (drift ? drift * 0.5 : 0);
    A.steerA += (steerT - A.steerA) * fast;
    steerMesh.rotation.z = A.steerA;

    // --- piloto
    const celeb = A.pose === 'celebrate' || (A.pose === 'race' && k.finished);
    if (celeb) A.celebT += dt; else A.celebT = 0;
    const idle = A.pose === 'idle';
    const leanT = celeb ? Math.sin(A.celebT * 6) * 0.12 : (drift ? drift * 0.3 : steer * 0.2 * (0.4 + spd));
    A.lean += (leanT - A.lean) * Math.min(1, dt * 8);
    torsoPivot.rotation.z = A.lean;
    torsoPivot.rotation.x = (k.boostT > 0 ? 0.12 : 0.04) + (celeb ? -0.15 : 0) + (idle ? Math.sin(t * 2) * 0.03 : 0);
    torsoPivot.position.y = seatY + 0.02 + (celeb ? Math.abs(Math.sin(A.celebT * 6)) * 0.06 : 0) + (idle ? Math.sin(t * 2) * 0.008 : 0);
    const lookT = celeb ? Math.sin(A.celebT * 3) * 0.3 : idle ? Math.sin(t * 0.7) * 0.35 : -(steer * 0.4 + (drift ? drift * 0.35 : 0));
    A.look += (lookT - A.look) * Math.min(1, dt * 6);
    headPivot.rotation.y = A.look;
    headPivot.rotation.z = -A.lean * 0.4 + (celeb ? Math.sin(A.celebT * 6 + 1) * 0.12 : 0);
    const trk = A.trickT < 1 ? Math.sin(A.trickT * Math.PI) : 0;
    headPivot.rotation.x = -0.35 * trk + (celeb ? -0.2 : 0) + (A.dizzy > 0 ? Math.sin(t * 9) * 0.12 : 0);
    if (A.dizzy > 0) headPivot.rotation.z += Math.sin(t * 7) * 0.18;
    torsoPivot.rotation.x -= 0.28 * trk; torsoPivot.rotation.z += (A.trickType === 0 ? -A.trickDir * 0.35 : 0) * trk;
    // pelo/cintas dinámicos: se levantan con la velocidad, se balancean con giros y saltos
    if (dynM) {
      const lift = Math.min(0.55, spd * 0.4) + (grounded ? 0 : 0.15) + Math.sin(t * 11) * 0.03 * spd;
      A.dynXV += ((lift - A.dynX) * 60 - A.dynXV * 6) * dt - (grounded && !A.prevG2 ? 3 : 0) + (vy - A.prevVy2) * 0.25; A.dynX += A.dynXV * dt;
      A.dynZV += ((-A.lean * 1.2 - A.look * 0.5 - A.dynZ) * 50 - A.dynZV * 5) * dt; A.dynZ += A.dynZV * dt;
      dynPiv.rotation.set(Math.max(-0.4, Math.min(0.9, A.dynX)), 0, Math.max(-0.6, Math.min(0.6, A.dynZ)));
    }
    A.prevG2 = grounded; A.prevVy2 = vy;
    // parpadeo / expresiones
    A.blinkT -= dt; if (A.blinkT < 0) { A.blink = 0.14; A.blinkT = 1.8 + Math.random() * 3.5; }
    if (A.blink > 0) A.blink -= dt;
    const hit = (k.hitFlash || 0) > 0 || (k.spinA || 0) !== 0 || A.dizzy > 0;
    let eyeS = A.blink > 0 ? 0.12 : 1;
    if (hit) eyeS = 0.3; else if (celeb) eyeS = 0.55 + Math.abs(Math.sin(A.celebT * 3)) * 0.2;
    eyes.scale.y = eyeS;
    const mo = hit ? 1 : celeb ? 0.6 + Math.abs(Math.sin(A.celebT * 6)) * 0.4 : (k.boostT > 0 || A.trickT < 1) ? 0.6 : 0;
    A.mouthO += (mo - A.mouthO) * fast;
    if (mouth) mouth.scale.set(0.88 + A.mouthO * 0.12 - (hit ? 0.3 : 0) * A.mouthO, 0.62 + A.mouthO * 0.85, 1);

    // --- brazos
    torsoPivot.updateMatrix(); steerPivot.updateMatrix(); steerMesh.updateMatrix();
    const up1 = celeb ? 1 : (A.trickT < 1 ? Math.sin(A.trickT * Math.PI) : 0);
    const up2 = celeb ? (Math.sin(A.celebT * 2.2) > -0.2 ? 1 : 0) : 0;
    A.armUp += (up1 - A.armUp) * Math.min(1, dt * 12); A.armUp2 += (up2 - A.armUp2) * Math.min(1, dt * 10);
    for (let i = 0; i < 2; i++) {
      armPos(i, sh, hd);
      const u = i === 0 ? A.armUp2 : A.armUp;
      if (u > 0.001) { // mano en alto (saludo)
        const sgn = i === 0 ? 1 : -1, wave = Math.sin((celeb ? A.celebT : t) * 12 + i) * 0.12;
        _v2.set(sh.x + sgn * (0.3 + wave), sh.y + armL * 0.88, sh.z + 0.16);
        hd.lerp(_v2, u);
      }
      _v.subVectors(hd, sh).normalize();
      arms[i].position.copy(sh); arms[i].quaternion.setFromUnitVectors(_Y, _v);
    }

    // --- llama de turbo y brillo
    const boost = (k.boostT || 0) > 0;
    flame.visible = boost || (k.driftLvl || 0) > 1;
    if (flame.visible) {
      const pow = boost ? (k.boostPow || 1.4) : 0.6, lvl = boost ? 1 : 0.4;
      for (let i = 0; i < ex.length; i++) {
        const fl = 0.8 + Math.random() * 0.4, r = Math.max(0.08, ex[i].r * 1.7) * (0.7 + lvl * 0.5);
        _v.set(r * fl, r * fl, (0.18 + pow * 0.32 * lvl) * (0.7 + Math.random() * 0.6) * (ex.length > 2 ? 0.75 : 1));
        _m4.compose(exP[i], exQ[i], _v); flame.setMatrixAt(i, _m4);
      }
      flame.instanceMatrix.needsUpdate = true;
    }
    A.boostGlow += ((boost ? 3.2 : 1.6) - A.boostGlow) * Math.min(1, dt * 6);
    mat.emissiveIntensity = A.boostGlow;
    rimU.value = 0;
    if ((k.starT || 0) > 0) { const fade = Math.min(1, k.starT / 0.8), p = 0.5 + 0.5 * Math.sin(t * 9); rimU.value = 1; tintU.value.setRGB(1, 0.66, 0.2).multiplyScalar((0.1 + 0.08 * p) * fade); } // supercarga: solo rim dorado (el piloto conserva sus colores)
    else if (hf > 0.88) tintU.value.setRGB(1, 1, 1).multiplyScalar((hf - 0.88) * 2.5); // destello blanco de ~0,1 s
    else if ((k.shrinkT || 0) > 0 && hf > 0.3) tintU.value.setRGB(0.25, 0.6, 1).multiplyScalar((Math.sin(t * 47) > 0.2 ? 0.55 : 0.08) * hf); // alcanzado por la onda de choque: chisporroteo azul
    else tintU.value.setRGB(0, 0, 0);
  }

  const model = {
    group, kart, chassis, driver: { torso: torsoPivot, head: headPivot },
    update,
    pose(name) { A.pose = name || 'race'; A.celebT = 0; return model; },
    dispose() {
      const seen = new Set();
      group.traverse(o => { if (o.geometry && o.geometry !== _flameGeo && o.geometry !== _starGeo && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); } });
      for (const tx of [mat.map, mat.roughnessMap, mat.emissiveMap]) tx && tx.dispose();
      mat.dispose(); flameMat.dispose(); flame.dispose(); stars.dispose();
    },
  };
  return model;
}

export function celebrate(model, t) { model.pose('celebrate'); return model; }

export function fakeKartState(x = 0, y = 0, z = 0, heading = 0) {
  return {
    pos: new THREE.Vector3(x, y, z), heading, normal: new THREE.Vector3(0, 1, 0), vel: new THREE.Vector3(), s: 0, steerVis: 0, drift: 0,
    spinA: 0, grounded: true, boostT: 0, boostPow: 1.4, starT: 0, hitFlash: 0, trickT: 0, shield: 0, driftLvl: 0, surf: 'road', finished: false,
  };
}
