// =====================================================================
// itemsArt.js — MODELOS 3D DE OBJETOS (propiedad: especialista VFX/objetos)
// Cada fábrica devuelve { group, update(dt, time), dispose() }.
//   makeItemBox()          caja de objeto flotante giratoria (cristal iridiscente con símbolo animado)
//   makeProjectile(type)   'g' bala verde (rebota) | 'r' buscador (persigue)  — con estela propia y halo;
//                          emite fx 'projTrail' vía window.__game().fx si existe
//   makeGlow(color, size, opacity, core, pull) → Mesh  halo aditivo de borde suave adelantado hacia la cámara
//   makeTrap()             mancha de aceite iridiscente en el suelo
//   makeShield()           burbuja de escudo alrededor del kart (radio ~1.6 m, fresnel + hexágonos)
//   makeStarAura()         aura de supercarga (núcleo de energía dorado/naranja con lenguas de fuego, sin arcoíris)
//   makeHeldItem(type)     objeto que el kart lleva detrás (opcional; aún devuelve null)
//   drawItemIcon(ctx2d, type, x, y, size)  icono 2D para el HUD (canvas). 'estrella' = supercarga (orbe-núcleo
//                          dorado con rayos de energía), 'rayo' = onda de choque azul (pulso expansivo)
// Notas: geometrías/materiales/texturas compartidos entre instancias (se crean una vez); dispose() solo
// libera lo propio de la instancia (estelas). Sin asignaciones por frame. Colores HDR (>1) → bloom.
// Diseños originales (nada de objetos de otras sagas): caja "prisma" con chispa de 4 puntas, bala =
// disco de energía verde con núcleo y 3 aletas, buscador = mini-cohete rojo con anillo-sensor y LED.
// =====================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const _wp = new THREE.Vector3();
const now = () => performance.now() / 1000;
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
const IRI = /* glsl */`vec3 iri(float t){ return 0.5 + 0.5 * cos(6.2832 * (t + vec3(0.0, 0.33, 0.67))); }`;
const NOISE = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }`;
const TAIL = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

// ---------------------------------------------------------------- texturas de canvas compartidas
let _glowTex = null, _symTex = null;
function glowTex() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c); return _glowTex;
}
// símbolo de la caja: chispa de 4 puntas dentro de un anillo, con halo (canal R = forma, G = halo, B = anillo)
function symTex() {
  if (_symTex) return _symTex;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  // halo (G)
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 126);
  gr.addColorStop(0, 'rgba(0,255,0,1)'); gr.addColorStop(0.35, 'rgba(0,150,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  // anillo (B)
  g.strokeStyle = 'rgb(0,0,255)'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 100, 0, TAU); g.stroke();
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; g.fillStyle = 'rgb(0,0,255)'; g.beginPath(); g.arc(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100, 9, 0, TAU); g.fill(); }
  // chispa (R): 4 puntas cóncavas + 4 secundarias
  const star = (ro, ri, rot) => { g.beginPath(); for (let i = 0; i < 8; i++) { const a = rot + i * Math.PI / 4, r = i % 2 ? ri : ro; const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r; if (!i) g.moveTo(x, y); else { const am = rot + (i - 0.5) * Math.PI / 4; g.quadraticCurveTo(128 + Math.cos(am) * ri * 0.55, 128 + Math.sin(am) * ri * 0.55, x, y); } } const a0 = rot, am = rot - 0.5 * Math.PI / 4; g.quadraticCurveTo(128 + Math.cos(am) * ri * 0.55, 128 + Math.sin(am) * ri * 0.55, 128 + Math.cos(a0) * ro, 128 + Math.sin(a0) * ro); g.fill(); };
  g.fillStyle = 'rgb(255,0,0)'; star(78, 24, -Math.PI / 2);
  g.fillStyle = 'rgb(130,0,0)'; star(44, 16, -Math.PI / 4);
  _symTex = new THREE.CanvasTexture(c); return _symTex;
}

// ================================================================ CAJA DE OBJETO
let BOX = null;
function boxRes() {
  if (BOX) return BOX;
  const geo = new RoundedBoxGeometry(1.35, 1.35, 1.35, 3, 0.2);
  const mat = new THREE.ShaderMaterial({
    ...PREMUL, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW;
      void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW;
      ${IRI}
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float back = gl_FrontFacing ? 1.0 : 0.0; if (!gl_FrontFacing) N = -N;
        float nv = abs(dot(N, V)), fres = pow(1.0 - nv, 2.2);
        vec3 a = smoothstep(0.5, 0.64, abs(vP));
        float edge = max(a.x * a.y, max(a.y * a.z, a.x * a.z));
        // película fina: el tono depende del ángulo, de la posición y del tiempo
        // bandas arcoíris saturadas (pow → menos blanco; de día no deben verse pálidas)
        vec3 film = pow(iri(fres * 0.9 + dot(vP, vec3(0.35, 0.55, 0.25)) + uTime * 0.22), vec3(2.2));
        vec3 film2 = pow(iri(fres * 0.6 - dot(vP, vec3(0.2, 0.3, 0.5)) + uTime * 0.17 + 0.4), vec3(2.2));
        vec3 film3 = pow(iri(vP.y * 0.7 + uTime * 0.3), vec3(2.0));
        vec3 col = mix(film, film2, 0.5) * (0.35 + 1.5 * fres) + film3 * 0.6;
        // aristas luminosas tipo cristal tallado (coloreadas, no blancas)
        col += edge * mix(vec3(1.0), film3, 0.8) * (1.3 + 0.6 * back);
        // destellos especulares (dos luces ficticias)
        vec3 R = reflect(-V, N);
        float sp = pow(max(dot(R, normalize(vec3(0.4, 0.8, 0.45))), 0.0), 48.0) * 4.0 + pow(max(dot(R, normalize(vec3(-0.7, 0.3, -0.2))), 0.0), 24.0) * 1.2;
        col += sp * vec3(1.0, 0.98, 0.95);
        // banda brillante que recorre la caja
        float sweep = smoothstep(0.08, 0.0, abs(fract(vW.y * 0.35 + vW.x * 0.12 - uTime * 0.45) - 0.5)) * 0.9;
        col += sweep * film * (0.6 + edge);
        float al = clamp(0.42 + 0.55 * fres + edge * 0.75 + sp * 0.3 + sweep * 0.25, 0.0, 1.0) * (0.6 + 0.4 * back);
        gl_FragColor = vec4(col * al * 1.35, al);
        ${TAIL}
      }`,
  });
  const symGeo = new THREE.PlaneGeometry(1, 1);
  const symMat = new THREE.ShaderMaterial({
    ...PREMUL, depthTest: true,
    uniforms: { uMap: { value: symTex() }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      uniform float uTime; varying vec2 vUv; varying float vSeed;
      void main(){
        vSeed = modelMatrix[3].x * 0.37 + modelMatrix[3].z * 0.21;
        float s = 1.05 + 0.08 * sin(uTime * 5.0 + vSeed * 6.0);
        float r = uTime * 1.3 + vSeed;
        vec2 q = position.xy * s; q = vec2(cos(r) * q.x - sin(r) * q.y, sin(r) * q.x + cos(r) * q.y);
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mv.xy += q;
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap; uniform float uTime; varying vec2 vUv; varying float vSeed;
      ${IRI}
      void main(){
        vec3 t = texture2D(uMap, vUv).rgb;
        vec2 d = vUv - 0.5; float ang = atan(d.y, d.x);
        vec3 rb = iri(ang / 6.2832 + uTime * 0.4 + vSeed);
        float pulse = 0.85 + 0.15 * sin(uTime * 6.0 + vSeed * 3.0);
        vec3 col = vec3(1.0, 0.97, 0.9) * t.r * 3.2 * pulse + rb * t.b * 2.2 + mix(vec3(1.0), rb, 0.6) * t.g * 0.55;
        float a = clamp(t.r + t.b * 0.9 + t.g * 0.35, 0.0, 1.0);
        gl_FragColor = vec4(col * a, a * 0.85);
        ${TAIL}
      }`,
  });
  BOX = { geo, mat, symGeo, symMat };
  return BOX;
}
export function makeItemBox() {
  const R = boxRes(), g = new THREE.Group();
  const spin = new THREE.Group(); g.add(spin);
  const cube = new THREE.Mesh(R.geo, R.mat); cube.renderOrder = 6; spin.add(cube);
  const sym = new THREE.Mesh(R.symGeo, R.symMat); sym.renderOrder = 7; sym.frustumCulled = false; g.add(sym);
  cube.rotation.set(0.62, 0, 0.62);
  // halo interior luminoso (se lee a 50 m como "objetivo") — sprite aditivo compartido
  if (!R.core) R.core = makeGlow(new THREE.Color(1.5, 0.85, 0.5), 1, 0.9, 0.9, 0.8); // núcleo cálido: se lee de día contra asfalto y cielo
  const core = new THREE.Mesh(R.core.geometry, R.core.material); core.scale.setScalar(2.2); core.renderOrder = 5; core.frustumCulled = false; g.add(core);
  return {
    group: g,
    update(dt, t) {
      R.mat.uniforms.uTime.value = t; R.symMat.uniforms.uTime.value = t;
      spin.rotation.y = t * 1.1; spin.rotation.x = Math.sin(t * 0.7) * 0.25;
      const b = Math.sin(t * 2.2) * 0.14; spin.position.y = b; sym.position.y = b; core.position.y = b;
    },
    dispose() { },
  };
}

// ================================================================ ESTELA (cinta orientada a cámara)
// Puntos en espacio local del grupo padre (el grupo solo se traslada). Cabeza = posición actual.
const TRAIL_VS = /* glsl */`
attribute float aSide; attribute float aT; attribute vec3 aDir;
uniform float uWidth; uniform float uCnt; varying float vT; varying float vS; varying float vZ;
void main(){
  vT = min(aT / max(uCnt - 1.0, 1.0), 1.0); vS = aSide;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 d = (modelViewMatrix * vec4(aDir, 0.0)).xyz;
  vec3 side = cross(d, normalize(mv.xyz)); float L = length(side);
  side = L > 1e-5 ? side / L : vec3(1.0, 0.0, 0.0);
  float w = uWidth * (1.0 - vT * 0.85) * (0.4 + 0.6 * (1.0 - vT));
  mv.xyz += side * aSide * w; vZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const TRAIL_FS = /* glsl */`
uniform vec3 uA; uniform vec3 uB; uniform float uAlpha; varying float vT; varying float vS; varying float vZ;
void main(){
  float core = 1.0 - abs(vS); core = smoothstep(0.0, 1.0, core);
  float a = core * pow(1.0 - vT, 1.3) * uAlpha * smoothstep(0.6, 3.0, vZ); // sin manchas pegadas a la cámara
  vec3 c = mix(uA, uB, smoothstep(0.0, 0.7, vT)) * (0.7 + 0.8 * core * core);
  gl_FragColor = vec4(c * a, a * 0.6);
  ${TAIL}
}`;
class Trail {
  constructor(n, width, a, b, alpha = 1) {
    this.n = n; this.pts = new Float32Array(n * 3); this.cnt = 0; this.minStep = 0.22;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3); this.pos.setUsage(THREE.DynamicDrawUsage);
    this.dir = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3); this.dir.setUsage(THREE.DynamicDrawUsage);
    const side = new Float32Array(n * 2), tt = new Float32Array(n * 2), idx = [];
    for (let i = 0; i < n; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; tt[i * 2] = tt[i * 2 + 1] = i; if (i < n - 1) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    g.setAttribute('position', this.pos); g.setAttribute('aDir', this.dir);
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); g.setAttribute('aT', new THREE.BufferAttribute(tt, 1)); g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({ ...PREMUL, side: THREE.DoubleSide, uniforms: { uCnt: { value: 1 }, uWidth: { value: width }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uAlpha: { value: alpha } }, vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9;
  }
  setColors(a, ka, b, kb) { this.mat.uniforms.uA.value.copy(a).multiplyScalar(ka); this.mat.uniforms.uB.value.copy(b).multiplyScalar(kb); }
  // wx,wy,wz = posición mundial de la cabeza; ox,oy,oz = origen del grupo (para pasar a local)
  push(wx, wy, wz, ox, oy, oz) {
    const P = this.pts, n = this.n;
    if (this.cnt === 0) { P[0] = wx; P[1] = wy; P[2] = wz; this.cnt = 1; }
    // P[0] es la cabeza (se mueve); cuando se separa lo bastante de P[1], se desplaza la historia
    const dx = wx - P[3], dy = wy - P[4], dz = wz - P[5];
    if (this.cnt < 2 || dx * dx + dy * dy + dz * dz > this.minStep * this.minStep) {
      for (let i = Math.min(this.cnt, n - 1); i > 0; i--) { P[i * 3] = P[i * 3 - 3]; P[i * 3 + 1] = P[i * 3 - 2]; P[i * 3 + 2] = P[i * 3 - 1]; }
      if (this.cnt < n) this.cnt++;
    }
    P[0] = wx; P[1] = wy; P[2] = wz;
    const A = this.pos.array, D = this.dir.array, c = this.cnt;
    for (let i = 0; i < c; i++) {
      const j = i * 3, k = Math.min(i + 1, c - 1) * 3, m = Math.max(i - 1, 0) * 3;
      const x = P[j] - ox, y = P[j + 1] - oy, z = P[j + 2] - oz;
      A[j * 2] = A[j * 2 + 3] = x; A[j * 2 + 1] = A[j * 2 + 4] = y; A[j * 2 + 2] = A[j * 2 + 5] = z;
      const tx = P[m] - P[k], ty = P[m + 1] - P[k + 1], tz = P[m + 2] - P[k + 2];
      D[j * 2] = D[j * 2 + 3] = tx; D[j * 2 + 1] = D[j * 2 + 4] = ty; D[j * 2 + 2] = D[j * 2 + 5] = tz;
    }
    // la cola sobrante se pega al último punto
    this.pos.needsUpdate = true; this.dir.needsUpdate = true;
    this.mat.uniforms.uCnt.value = c;
    this.geo.setDrawRange(0, Math.max(0, c - 1) * 6);
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ================================================================ HALO BILLBOARD (bordes suaves, sin cortes con el suelo)
// Quad orientado a cámara con caída radial analítica (llega a 0 antes del borde) que se adelanta hacia la cámara
// la mitad de su tamaño: el suelo o la carrocería ya no lo recortan en línea recta. Aditivo. Escala = tamaño (m).
const GLOW_VS = /* glsl */`
uniform float uPull; varying vec2 vUv; varying float vZ;
void main(){
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float sz = length(modelMatrix[0].xyz);
  mv.xy += position.xy * sz; mv.z += min(sz * 0.5, uPull);
  vUv = uv; vZ = -mv.z; gl_Position = projectionMatrix * mv;
}`;
const GLOW_FS = /* glsl */`
uniform vec3 uColor; uniform float uOpacity; uniform float uCore; varying vec2 vUv; varying float vZ;
void main(){
  float r = length(vUv - 0.5) * 2.0; if (r >= 1.0) discard;
  float halo = pow(1.0 - r, 2.2) * 0.55 + exp(-r * r * 14.0) * uCore;
  float a = halo * uOpacity * smoothstep(0.8, 3.5, vZ);
  gl_FragColor = vec4(uColor * a, 0.0);
  ${TAIL}
}`;
let _glowGeo = null;
export function makeGlow(color = 0xffffff, size = 1, opacity = 1, core = 0.6, pull = 1.5) {
  if (!_glowGeo) _glowGeo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.ShaderMaterial({ ...PREMUL, depthTest: true, uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uCore: { value: core }, uPull: { value: pull } }, vertexShader: GLOW_VS, fragmentShader: GLOW_FS });
  const m = new THREE.Mesh(_glowGeo, mat); m.scale.setScalar(size); m.frustumCulled = false; m.renderOrder = 9;
  return m;
}

// ================================================================ PROYECTILES
// Diseños propios: bala = "disco de energía" lenticular verde con núcleo luminoso y 3 aletas en flecha que giran;
// buscador = mini-cohete rojo con anillo-sensor de cristal ahumado y LED, antena y aletas (sin ojos ni caras).
let PRJ = null;
function prjRes() {
  if (PRJ) return PRJ;
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf0f4fa, metalness: 1, roughness: 0.2, envMapIntensity: 1.4 });
  const ink = new THREE.MeshBasicMaterial({ color: 0x0a1a10, side: THREE.BackSide });       // contorno (casco invertido)
  // --- bala: disco + núcleo + banda + aletas
  const discG = new THREE.SphereGeometry(0.5, 32, 16); discG.scale(1, 0.3, 1);
  const discMat = new THREE.MeshPhysicalMaterial({ color: 0x22c83c, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x0d6a1a, emissiveIntensity: 0.9 });
  const coreG = new THREE.SphereGeometry(0.25, 20, 14);
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb8ffb0).multiplyScalar(2.6), toneMapped: false });
  const bandG = new THREE.TorusGeometry(0.47, 0.045, 8, 40); bandG.rotateX(Math.PI / 2);
  const bandMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7dff5a).multiplyScalar(3.0), toneMapped: false });
  const finS = new THREE.Shape(); finS.moveTo(0, -0.05); finS.lineTo(0.3, -0.16); finS.quadraticCurveTo(0.26, 0, 0.36, 0.14); finS.lineTo(0, 0.07); finS.closePath();
  const fin1 = new THREE.ExtrudeGeometry(finS, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 });
  fin1.rotateX(-Math.PI / 2); fin1.translate(0.4, 0.0, 0);
  const fins = []; for (let i = 0; i < 3; i++) fins.push(fin1.clone().rotateY(i * TAU / 3));
  const discFinG = mergeGeometries(fins);
  const finMatG = new THREE.MeshPhysicalMaterial({ color: 0xeefff0, roughness: 0.25, clearcoat: 1, emissive: 0x335533, emissiveIntensity: 0.4 });
  // --- buscador: cohete
  const bodyG = new THREE.CapsuleGeometry(0.27, 0.62, 8, 20); bodyG.rotateX(Math.PI / 2); // eje Z
  const redMat = new THREE.MeshPhysicalMaterial({ color: 0xe8202a, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0x5a0008, emissiveIntensity: 0.7 });
  const stripeG = new THREE.CylinderGeometry(0.285, 0.285, 0.1, 24, 1, true); stripeG.rotateX(Math.PI / 2);
  const ambMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb020).multiplyScalar(2.6), toneMapped: false, side: THREE.DoubleSide });
  const noseG = new THREE.ConeGeometry(0.12, 0.26, 16); noseG.rotateX(Math.PI / 2); noseG.translate(0, 0, 0.66);
  const visorG = new THREE.TorusGeometry(0.235, 0.07, 10, 28); visorG.translate(0, 0, 0.42);
  const visorMat = new THREE.MeshPhysicalMaterial({ color: 0x15181f, roughness: 0.05, metalness: 0.3, clearcoat: 1 });
  const ledG = new THREE.SphereGeometry(0.045, 8, 6);
  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3020).multiplyScalar(4), toneMapped: false });
  const antG = new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6); antG.translate(0, 0.38, -0.1);
  const finShape = new THREE.Shape(); finShape.moveTo(0, 0); finShape.lineTo(0.34, -0.1); finShape.lineTo(0.36, -0.34); finShape.lineTo(0, -0.22); finShape.closePath();
  const fin = new THREE.ExtrudeGeometry(finShape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 });
  fin.translate(0.22, 0.1, -0.025); fin.rotateY(-Math.PI / 2);
  const rf = []; for (let i = 0; i < 4; i++) { const f = fin.clone(); f.rotateY(Math.PI / 2); f.rotateZ(i * Math.PI / 2 + Math.PI / 4); rf.push(f); }
  const finG = mergeGeometries(rf); finG.translate(0, 0, -0.2);
  const finMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 0.8 });
  const nozzleG = new THREE.CylinderGeometry(0.17, 0.22, 0.16, 18, 1, true); nozzleG.rotateX(Math.PI / 2); nozzleG.translate(0, 0, -0.66);
  PRJ = { chrome, ink, discG, discMat, coreG, coreMat, bandG, bandMat, discFinG, finMatG, bodyG, redMat, stripeG, ambMat, noseG, visorG, visorMat, ledG, ledMat, antG, finG, finMat, nozzleG };
  return PRJ;
}
const _fxp = new THREE.Vector3();
export function makeProjectile(type) {
  const R = prjRes(), g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const last = new THREE.Vector3(), dirv = new THREE.Vector3(0, 0, 1);
  let first = true, spinA = 0, trail, trail2, halo, halo2, spinner, led;
  if (type === 'r') {
    body.scale.setScalar(1.8); body.position.y = 0.22;
    const m = new THREE.Mesh(R.bodyG, R.redMat); m.castShadow = true; body.add(m);
    const ol = new THREE.Mesh(R.bodyG, R.ink); ol.scale.setScalar(1.07); body.add(ol);
    for (const z of [0.12, -0.3]) { const st = new THREE.Mesh(R.stripeG, R.ambMat); st.position.z = z; body.add(st); }
    body.add(new THREE.Mesh(R.noseG, R.chrome), new THREE.Mesh(R.visorG, R.visorMat), new THREE.Mesh(R.antG, R.chrome));
    led = new THREE.Mesh(R.ledG, R.ledMat); led.position.set(0, 0.4, -0.1); body.add(led);
    const fm = new THREE.Mesh(R.finG, R.finMat); fm.castShadow = true; body.add(fm);
    body.add(new THREE.Mesh(R.nozzleG, R.chrome));
    halo = makeGlow(new THREE.Color(1.6, 0.35, 0.2), 2.3, 1, 0.5); body.add(halo);                  // halo rojo del cuerpo
    halo2 = makeGlow(new THREE.Color(3.2, 1.5, 0.4), 1.2, 1, 1.0); halo2.position.z = -0.8; body.add(halo2); // llama del motor
    trail = new Trail(9, 1.25, '#fff', '#fff', 1); trail.setColors(new THREE.Color('#ffd27a'), 3, new THREE.Color('#ff3a10'), 1.6);
    trail2 = new Trail(7, 2.4, '#fff', '#fff', 0.5); trail2.setColors(new THREE.Color('#ff7040'), 1.3, new THREE.Color('#7a1020'), 0.5); trail2.minStep = 0.3;
  } else {
    body.scale.setScalar(1.55); body.position.y = 0.12;
    spinner = new THREE.Group(); body.add(spinner);
    const d = new THREE.Mesh(R.discG, R.discMat); d.castShadow = true; spinner.add(d);
    const ol = new THREE.Mesh(R.discG, R.ink); ol.scale.set(1.07, 1.12, 1.07); spinner.add(ol);
    spinner.add(new THREE.Mesh(R.coreG, R.coreMat), new THREE.Mesh(R.bandG, R.bandMat));
    const f = new THREE.Mesh(R.discFinG, R.finMatG); f.castShadow = true; spinner.add(f);
    halo = makeGlow(new THREE.Color(0.5, 2.0, 0.6), 2.6, 1, 0.7); body.add(halo);
    trail = new Trail(9, 1.3, '#fff', '#fff', 1); trail.setColors(new THREE.Color('#d8ffb0'), 2.6, new THREE.Color('#1fbf3a'), 1.3);
    trail2 = new Trail(7, 2.4, '#fff', '#fff', 0.5); trail2.setColors(new THREE.Color('#8dff9a'), 1.2, new THREE.Color('#0a6a28'), 0.45); trail2.minStep = 0.3;
  }
  g.add(trail.mesh, trail2.mesh);
  const tail = new THREE.Vector3();
  return {
    group: g,
    update(dt, t) {
      const p = g.position;
      if (first) { last.copy(p); first = false; }
      const dx = p.x - last.x, dz = p.z - last.z, d = Math.hypot(dx, dz);
      if (d > 1e-4) { dirv.set(dx / d, 0, dz / d); }
      last.copy(p);
      body.rotation.y = Math.atan2(dirv.x, dirv.z);
      let by;
      if (type === 'r') {
        spinA += dt * 9; body.rotation.z = spinA * 0.4; by = 0.22 + Math.sin(t * 9) * 0.05; body.position.y = by;
        const fl = 1 + Math.sin(t * 60) * 0.15 + Math.sin(t * 37) * 0.1; halo2.scale.setScalar(1.2 * fl);
        led.visible = Math.sin(t * 18) > -0.2;
        tail.set(p.x - dirv.x * 1.4, p.y + by, p.z - dirv.z * 1.4);
      } else {
        spinA += dt * 14;
        spinner.rotation.set(0.32 + Math.sin(t * 5) * 0.06, spinA, Math.sin(t * 3.3) * 0.08); // morro abajo: la cámara ve la cara superior
        by = 0.12 + Math.abs(Math.sin(t * 7)) * 0.08; body.position.y = by;
        halo.material.uniforms.uOpacity.value = 0.85 + 0.15 * Math.sin(t * 20);
        tail.set(p.x - dirv.x * 0.5, p.y + by, p.z - dirv.z * 0.5);
      }
      trail.push(tail.x, tail.y, tail.z, p.x, p.y, p.z);
      trail2.push(tail.x, tail.y, tail.z, p.x, p.y, p.z);
      // chispas cortas detrás (si hay FX en la partida)
      const G = window.__game && window.__game(); if (G && G.fx && dt > 0) { _fxp.copy(tail); G.fx.emit('projTrail', _fxp, { color: type === 'r' ? '#ffb040' : '#9dff6a', dir: dirv }); }
    },
    dispose() { trail.dispose(); trail2.dispose(); halo.material.dispose(); if (halo2) halo2.material.dispose(); },
  };
}

// ================================================================ MANCHA DE ACEITE
let TRAP = null;
function trapRes() {
  if (TRAP) return TRAP;
  // contorno orgánico + gotas satélite
  const blob = (r, k, seed, seg = 48) => {
    const s = new THREE.Shape();
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      const rr = r * (1 + 0.13 * Math.sin(a * 3 + seed) + 0.08 * Math.sin(a * 5 + seed * 2.3) + 0.05 * Math.sin(a * 9 + seed * 0.7) * k);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr; i ? s.lineTo(x, y) : s.moveTo(x, y);
    }
    return new THREE.ShapeGeometry(s, 1);
  };
  const parts = [blob(1.45, 1, 1.3)];
  for (const [a, d, r] of [[0.4, 1.85, 0.22], [1.9, 1.75, 0.16], [3.3, 1.9, 0.25], [4.6, 1.7, 0.14], [5.5, 2.05, 0.11]]) parts.push(blob(r, 0.3, a * 3, 16).translate(Math.cos(a) * d, Math.sin(a) * d, 0));
  const geo = mergeGeometries(parts); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vL; varying vec3 vV; varying vec3 vWN;
      void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vV = cameraPosition - w.xyz;
        vWN = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0)); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec3 vL; varying vec3 vV; varying vec3 vWN;
      ${IRI}
      ${NOISE}
      void main(){
        vec2 p = vL.xz;
        float r = length(p);
        float n = vnoise(p * 1.1 + vec2(uTime * 0.06, -uTime * 0.05));
        vec3 N = normalize(vWN + vec3(n - 0.5, 0.0, 0.5 - n) * 0.12);
        vec3 V = normalize(vV);
        float nv = max(dot(N, V), 0.0), fres = pow(1.0 - nv, 3.0);
        // charco limpio: centro negro-azulado brillante, bandas iridiscentes suaves y concéntricas cerca del borde
        vec3 base = vec3(0.02, 0.022, 0.04);
        float ring = smoothstep(0.55, 1.05, r);
        vec3 film = iri(r * 0.9 + n * 0.35 + uTime * 0.04);
        vec3 col = base + film * ring * (0.14 + 0.22 * fres);
        // reflejo de cielo + gran brillo especular blanco (forma gráfica de "mancha brillante")
        vec3 Rf = reflect(-V, N);
        col += vec3(0.3, 0.38, 0.52) * smoothstep(0.1, 1.0, Rf.y) * (0.25 + 0.75 * fres);
        col += vec3(1.0) * pow(max(dot(Rf, normalize(vec3(0.3, 0.9, 0.2))), 0.0), 60.0) * 3.0;
        vec2 hp = p - vec2(-0.45, 0.35);
        col += vec3(0.9, 0.95, 1.0) * smoothstep(0.42, 0.18, length(hp * vec2(1.0, 1.8))) * 0.55;
        col += vec3(0.9) * smoothstep(0.12, 0.04, length(p - vec2(0.2, 0.62))) * 0.6;
        // borde oscuro definido (contorno de cartoon)
        col *= mix(1.0, 0.25, smoothstep(1.25, 1.42, r));
        gl_FragColor = vec4(col, 0.96);
        ${TAIL}
      }`,
  });
  TRAP = { geo, mat };
  return TRAP;
}
export function makeTrap() {
  const R = trapRes(), g = new THREE.Group();
  const m = new THREE.Mesh(R.geo, R.mat); m.position.y = 0.05; m.rotation.y = Math.random() * TAU; m.renderOrder = 3; m.receiveShadow = false;
  // items.js no llama a update() para las trampas: el tiempo se avanza al dibujar
  m.onBeforeRender = () => { R.mat.uniforms.uTime.value = now(); };
  g.add(m);
  return { group: g, update(dt, t) { R.mat.uniforms.uTime.value = t; }, dispose() { } };
}

// ================================================================ ESCUDO
let SHD = null;
function shieldRes() {
  if (SHD) return SHD;
  const geo = new THREE.SphereGeometry(1, 48, 32);
  const mat = new THREE.ShaderMaterial({
    ...PREMUL, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vCam;
      void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz; vCam = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vCam;
      // distancia al borde de celda hexagonal
      float hexEdge(vec2 p){
        const vec2 s = vec2(1.0, 1.7320508);
        vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
        vec2 h = dot(a, a) < dot(b, b) ? a : b;
        h = abs(h); return 0.5 - max(dot(h, s * 0.5), h.x);
      }
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float front = gl_FrontFacing ? 1.0 : 0.0; if (!gl_FrontFacing) N = -N;
        float fres = pow(1.0 - abs(dot(N, V)), 2.5);
        vec3 P = normalize(vP);
        vec2 uv = vec2(atan(P.z, P.x) * 2.2, P.y * 3.6);
        float e = hexEdge(uv * 1.6);
        float line = smoothstep(0.07, 0.0, e);
        // barrido de energía que sube + pulsos por celda
        float sweep = smoothstep(0.35, 0.0, abs(fract(P.y * 0.5 - uTime * 0.55) - 0.5) - 0.12);
        float cell = fract(sin(dot(floor(uv * 1.6), vec2(12.9, 78.2))) * 4375.5);
        float flick = smoothstep(0.92, 1.0, sin(uTime * 3.0 + cell * 40.0)) * 0.6;
        vec3 cA = vec3(0.25, 0.75, 1.0), cB = vec3(0.75, 0.95, 1.0);
        vec3 col = cA * (0.10 + fres * 1.6) + cB * line * (0.35 + 1.4 * fres + sweep * 1.4) + cA * flick * (1.0 - line) * 0.5;
        col += vec3(1.0) * pow(fres, 6.0) * 1.5 * front;
        float a = clamp(0.06 + fres * 0.75 + line * (0.25 + sweep * 0.5) + flick * 0.2, 0.0, 1.0) * (0.45 + 0.55 * front);
        // se desvanece si la cámara está muy cerca/dentro
        a *= smoothstep(0.6, 2.0, vCam);
        gl_FragColor = vec4(col * a * 1.3, a * 0.7);
        ${TAIL}
      }`,
  });
  SHD = { geo, mat };
  return SHD;
}
export function makeShield() {
  const R = shieldRes(), g = new THREE.Group();
  const m = new THREE.Mesh(R.geo, R.mat); m.position.y = 0.72; m.scale.set(1.45, 1.12, 1.75); m.renderOrder = 8; g.add(m);
  // la burbuja sigue al kart pero no gira con él (items.js solo copia la posición) → orientada al rumbo vía update
  const lastP = new THREE.Vector3(); let yaw = 0, init = false;
  return {
    group: g,
    update(dt, t) {
      R.mat.uniforms.uTime.value = t;
      const p = g.position; if (!init) { lastP.copy(p); init = true; }
      const dx = p.x - lastP.x, dz = p.z - lastP.z; if (dx * dx + dz * dz > 1e-4) { const w = Math.atan2(dx, dz); let d = w - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * Math.min(1, dt * 10); }
      lastP.copy(p); g.rotation.y = yaw;
      const s = 1 + Math.sin(t * 6) * 0.025; m.scale.set(1.45 * s, 1.12 / s, 1.75 * s);
    },
    dispose() { },
  };
}

// ================================================================ AURA DE SUPERCARGA (arcoíris)
let AUR = null;
function auraRes() {
  if (AUR) return AUR;
  const geo = new THREE.SphereGeometry(1, 40, 28);
  const mat = new THREE.ShaderMaterial({
    ...PREMUL, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */`
      uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vCam;
      void main(){
        vec3 p = position;
        // lenguas de energía hacia arriba
        float w = sin(atan(p.z, p.x) * 7.0 + uTime * 9.0) * 0.5 + 0.5;
        p += normal * w * max(p.y, 0.0) * 0.18;
        p.y += max(p.y, 0.0) * w * 0.25;
        vP = position; vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz; vCam = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vCam;
      ${IRI}
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float front = gl_FrontFacing ? 1.0 : 0.0; if (!gl_FrontFacing) N = -N;
        float fres = pow(1.0 - abs(dot(N, V)), 1.8);
        float ang = atan(vP.z, vP.x);
        float hgt = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);
        float fl = 0.5 + 0.5 * sin(ang * 5.0 - vP.y * 4.0 + uTime * 10.0);
        vec3 rb = mix(vec3(1.0, 0.85, 0.35), vec3(1.0, 0.32, 0.04), clamp(hgt * 0.8 + fl * 0.35, 0.0, 1.0));
        float streak = pow(0.5 + 0.5 * sin(ang * 9.0 - vP.y * 5.0 + uTime * 12.0), 4.0);
        float bottom = smoothstep(-0.9, -0.3, vP.y);
        float a = (fres * 1.1 + streak * 0.35 * fres + 0.04) * bottom * (0.5 + 0.5 * front);
        a *= smoothstep(0.6, 2.0, vCam);
        vec3 col = (rb * 1.9 + vec3(0.25, 0.15, 0.0)) * a * 1.5;
        gl_FragColor = vec4(col, 0.0);
        ${TAIL}
      }`,
  });
  AUR = { geo, mat };
  return AUR;
}
export function makeStarAura() {
  const R = auraRes(), g = new THREE.Group();
  const m = new THREE.Mesh(R.geo, R.mat); m.position.y = 0.7; m.scale.set(1.55, 1.25, 1.9); m.renderOrder = 8; g.add(m);
  const halo = makeGlow(0xffffff, 3.4, 1, 0.25, 2.0); halo.position.y = 0.7; g.add(halo);
  const lastP = new THREE.Vector3(); let yaw = 0, init = false;
  return {
    group: g,
    update(dt, t) {
      R.mat.uniforms.uTime.value = t;
      halo.material.uniforms.uColor.value.setRGB(1, 0.62, 0.18).multiplyScalar(0.55 + 0.15 * Math.sin(t * 9));
      const p = g.position; if (!init) { lastP.copy(p); init = true; }
      const dx = p.x - lastP.x, dz = p.z - lastP.z; if (dx * dx + dz * dz > 1e-4) yaw = Math.atan2(dx, dz);
      lastP.copy(p); g.rotation.y = yaw;
      const s = 1 + Math.sin(t * 14) * 0.04; m.scale.set(1.55 * s, 1.25 * s, 1.9 * s);
    },
    dispose() { halo.material.dispose(); },
  };
}

export function makeHeldItem() { return null; }

// ================================================================ ICONOS HUD (canvas 2D)
// Todo en un espacio de 100x100 centrado, escalado a `s`. Estilo: formas con gradiente, contorno
// oscuro grueso, brillo especular blanco y sombra; legible a 48 px.
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function outline(g, w = 7, c = 'rgba(20,10,30,0.95)') { g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
function lin(g, x0, y0, x1, y1, stops) { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); return gr; }
function rad(g, x, y, r0, r1, stops, fx = x, fy = y) { const gr = g.createRadialGradient(fx, fy, r0, x, y, r1); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); return gr; }
function gloss(g, x, y, rx, ry, rot = -0.5, a = 0.85) { g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = rad(g, 0, 0, 0, Math.max(rx, ry), [`rgba(255,255,255,${a})`, `rgba(255,255,255,${a * 0.6})`, 'rgba(255,255,255,0)']); g.scale(1, ry / rx); g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore(); }
function sparkle(g, x, y, r, c = '#fff') { g.save(); g.fillStyle = c; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr2 = i % 2 ? r * 0.22 : r; const px = x + Math.cos(a - Math.PI / 2) * rr2, py = y + Math.sin(a - Math.PI / 2) * rr2; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); g.fill(); g.restore(); }
function shadowed(g, fn) { g.save(); g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 6; g.shadowOffsetY = 4; fn(); g.restore(); }

// bote de turbo: cápsula naranja con chevrones y llama trasera
function canister(g, cx, cy, sc = 1, rot = -0.6) {
  g.save(); g.translate(cx, cy); g.rotate(rot); g.scale(sc, sc);
  // llama
  g.save(); g.translate(-30, 0);
  g.beginPath(); g.moveTo(4, -15); g.bezierCurveTo(-14, -18, -22, -6, -36, 0); g.bezierCurveTo(-22, 6, -14, 18, 4, 15); g.closePath();
  g.fillStyle = lin(g, 4, 0, -36, 0, ['#fff6c0', '#ffc021', '#ff5a00', 'rgba(255,40,0,0.0)']); g.fill();
  g.beginPath(); g.moveTo(2, -8); g.bezierCurveTo(-8, -9, -12, -3, -20, 0); g.bezierCurveTo(-12, 3, -8, 9, 2, 8); g.closePath(); g.fillStyle = '#fffbe8'; g.fill();
  g.restore();
  // cuerpo
  rr(g, -30, -17, 58, 34, 15);
  outline(g, 8);
  g.fillStyle = lin(g, 0, -17, 0, 17, ['#ffd27a', '#ff8a12', '#e0420a', '#a8260a']); g.fill();
  // tapa / boquilla
  rr(g, -36, -12, 10, 24, 4); outline(g, 6); g.fillStyle = lin(g, 0, -12, 0, 12, ['#f4f6fa', '#9aa3b2', '#5d6575']); g.fill();
  // chevrones
  g.fillStyle = '#fff';
  for (const ox of [-12, 4]) { g.beginPath(); g.moveTo(ox, -10); g.lineTo(ox + 10, 0); g.lineTo(ox, 10); g.lineTo(ox - 5, 10); g.lineTo(ox + 4, 0); g.lineTo(ox - 5, -10); g.closePath(); g.fill(); }
  gloss(g, -4, -10, 20, 4.5, 0, 0.75);
  g.restore();
}
const ICON = {
  turbo(g) { shadowed(g, () => canister(g, 6, 2, 1.25)); },
  turbo3(g) { shadowed(g, () => { canister(g, -14, 16, 0.82, -0.9); canister(g, 18, 18, 0.82, -0.3); canister(g, 4, -12, 0.9, -0.6); }); },
  bala(g) {
    shadowed(g, () => {
      // anillo trasero
      g.save(); g.rotate(-0.45); g.beginPath(); g.ellipse(0, 0, 40, 13, 0, Math.PI, TAU); g.lineWidth = 13; g.strokeStyle = '#1b1426'; g.stroke(); g.lineWidth = 6; g.strokeStyle = lin(g, -40, 0, 40, 0, ['#8a93a5', '#ffffff', '#8a93a5']); g.stroke(); g.restore();
      // orbe
      g.beginPath(); g.arc(0, 0, 29, 0, TAU); outline(g, 8);
      g.fillStyle = rad(g, 0, 0, 2, 31, ['#d6ffb8', '#4ee35f', '#139a35', '#07501b'], -10, -12); g.fill();
      // banda luminosa
      g.save(); g.beginPath(); g.arc(0, 0, 29, 0, TAU); g.clip(); g.beginPath(); g.ellipse(0, 2, 32, 7, 0.15, 0, TAU); g.fillStyle = 'rgba(200,255,150,0.95)'; g.fill(); g.restore();
      gloss(g, -9, -14, 13, 7, -0.6, 0.9);
      // anillo delantero
      g.save(); g.rotate(-0.45); g.beginPath(); g.ellipse(0, 0, 40, 13, 0, 0, Math.PI); g.lineWidth = 13; g.strokeStyle = '#1b1426'; g.stroke(); g.lineWidth = 6; g.strokeStyle = lin(g, -40, 0, 40, 0, ['#8a93a5', '#ffffff', '#8a93a5']); g.stroke();
      for (const sx of [-40, 40]) { g.beginPath(); g.arc(sx, 0, 6, 0, TAU); outline(g, 5); g.fillStyle = '#e8edf5'; g.fill(); }
      g.restore();
    });
  },
  buscador(g) {
    shadowed(g, () => {
      g.save(); g.rotate(-0.62);
      // llama de escape
      g.beginPath(); g.moveTo(-34, -9); g.bezierCurveTo(-46, -10, -52, -3, -60, 0); g.bezierCurveTo(-52, 3, -46, 10, -34, 9); g.closePath(); g.fillStyle = lin(g, -34, 0, -60, 0, ['#fff4b0', '#ff9a10', 'rgba(255,40,0,0)']); g.fill();
      // aletas
      for (const sy of [-1, 1]) { g.beginPath(); g.moveTo(-18, sy * 10); g.lineTo(-38, sy * 30); g.lineTo(-40, sy * 12); g.lineTo(-30, sy * 8); g.closePath(); outline(g, 7); g.fillStyle = lin(g, 0, 0, 0, sy * 30, ['#b8121e', '#6a0610']); g.fill(); }
      // cuerpo
      g.beginPath(); g.moveTo(-34, -14); g.lineTo(14, -16); g.bezierCurveTo(34, -16, 44, -6, 46, 0); g.bezierCurveTo(44, 6, 34, 16, 14, 16); g.lineTo(-34, 14); g.closePath(); outline(g, 8);
      g.fillStyle = lin(g, 0, -16, 0, 16, ['#ff8a8a', '#f0222c', '#b80d18', '#7a0610']); g.fill();
      // franjas blancas
      g.save(); g.clip(); g.fillStyle = '#ffffff'; g.fillRect(-22, -20, 6, 40); g.fillRect(-10, -20, 4, 40); g.restore();
      // tobera
      rr(g, -40, -10, 8, 20, 3); outline(g, 5); g.fillStyle = lin(g, 0, -10, 0, 10, ['#f4f6fa', '#8a93a5']); g.fill();
      // ojo-sensor
      g.beginPath(); g.arc(28, 0, 10, 0, TAU); outline(g, 5); g.fillStyle = rad(g, 28, 0, 1, 10, ['#ffffff', '#ffe066', '#ff9a00']); g.fill();
      g.beginPath(); g.arc(31, 0, 3.6, 0, TAU); g.fillStyle = '#1b1426'; g.fill();
      gloss(g, 0, -9, 26, 3.5, 0, 0.8);
      g.restore();
    });
  },
  aceite(g) {
    shadowed(g, () => {
      // charco
      g.beginPath(); const n = 40;
      for (let i = 0; i <= n; i++) { const a = i / n * TAU, r = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5 + 2); const x = Math.cos(a) * 42 * r, y = 24 + Math.sin(a) * 15 * r; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); outline(g, 7); g.fillStyle = '#16121e'; g.fill();
      g.save(); g.clip();
      const rb = ['#ff4fd8', '#6a5cff', '#2fd8ff', '#5bff8a', '#ffe14f', '#ff7a2f'];
      rb.forEach((c, i) => { g.beginPath(); g.ellipse(-8 + i * 2, 22 - i * 1.2, 34 - i * 4.5, 9 - i * 1.1, -0.08, 0, TAU); g.lineWidth = 2.6; g.strokeStyle = c; g.globalAlpha = 0.85; g.stroke(); });
      g.globalAlpha = 1; g.restore();
      // gota
      g.beginPath(); g.moveTo(0, -46); g.bezierCurveTo(8, -30, 24, -16, 24, 0); g.bezierCurveTo(24, 14, 13, 22, 0, 22); g.bezierCurveTo(-13, 22, -24, 14, -24, 0); g.bezierCurveTo(-24, -16, -8, -30, 0, -46); g.closePath();
      outline(g, 8); g.fillStyle = rad(g, -6, -4, 2, 30, ['#4a3a66', '#1f1830', '#0a0812'], -8, -8); g.fill();
      g.save(); g.clip();
      g.fillStyle = lin(g, -24, 10, 24, -10, ['rgba(255,80,220,0)', 'rgba(255,80,220,0.55)', 'rgba(80,200,255,0.55)', 'rgba(120,255,140,0.45)', 'rgba(255,230,80,0)']);
      g.beginPath(); g.ellipse(4, 8, 22, 9, -0.5, 0, TAU); g.fill(); g.restore();
      gloss(g, -9, -8, 6, 11, 0.35, 0.95);
      g.beginPath(); g.arc(9, 10, 2.6, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fill();
    });
  },
  escudo(g) {
    shadowed(g, () => {
      g.beginPath(); g.arc(0, 0, 40, 0, TAU); outline(g, 8, 'rgba(10,30,70,0.95)');
      g.fillStyle = rad(g, 0, 0, 10, 41, ['rgba(120,220,255,0.35)', 'rgba(60,160,255,0.55)', 'rgba(170,240,255,0.95)'], 0, 4); g.fill();
      g.save(); g.beginPath(); g.arc(0, 0, 38, 0, TAU); g.clip();
      // panal hexagonal curvado
      g.strokeStyle = 'rgba(220,250,255,0.85)'; g.lineWidth = 2.2;
      const hr = 9.5;
      for (let row = -5; row <= 5; row++) for (let col = -5; col <= 5; col++) {
        let x = col * hr * 1.732 + (row & 1 ? hr * 0.866 : 0), y = row * hr * 1.5;
        const d = Math.hypot(x, y) / 40; if (d > 1.05) continue;
        const k = 1 + 0.35 * d * d; x *= k; y *= k; const r = hr * (1.05 - 0.35 * d);
        g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); g.stroke();
        if ((row * 7 + col * 3) % 5 === 0) { g.fillStyle = 'rgba(160,240,255,0.35)'; g.fill(); }
      }
      g.restore();
      gloss(g, -14, -18, 16, 8, -0.6, 0.95);
      sparkle(g, 22, -22, 9);
    });
  },
  estrella(g) {
    // SUPERCARGA: núcleo de energía dorado con rayos de energía y anillo orbital (nada de estrella de puntas)
    g.fillStyle = rad(g, 0, 0, 6, 50, ['rgba(255,190,60,0.75)', 'rgba(255,120,20,0.25)', 'rgba(255,120,20,0)']); g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.fill();
    shadowed(g, () => {
      for (let i = 0; i < 12; i++) { // rayos finos de energía (cuñas cortas alrededor del orbe)
        const a = i * TAU / 12 + 0.13, L = i % 2 ? 40 : 47, w = i % 2 ? 0.1 : 0.14;
        g.beginPath(); g.moveTo(Math.cos(a - w) * 24, Math.sin(a - w) * 24); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.lineTo(Math.cos(a + w) * 24, Math.sin(a + w) * 24); g.closePath();
        outline(g, 5, '#5a2200'); g.fillStyle = i % 2 ? '#ffb02e' : '#ffe27a'; g.fill();
      }
      g.beginPath(); g.arc(0, 0, 27, 0, TAU); outline(g, 9, '#4a1a00');
      g.fillStyle = rad(g, 0, 0, 2, 27, ['#ffffff', '#fff2a0', '#ffc22e', '#ff7a0e', '#d8400a'], -7, -8); g.fill();
      // remolinos de energía dentro del núcleo (lo distinguen del orbe-bala)
      g.save(); g.beginPath(); g.arc(0, 0, 26, 0, TAU); g.clip(); g.lineCap = 'round';
      for (const [r, a0, w, c] of [[18, 0.2, 4, 'rgba(255,255,255,0.75)'], [12, 2.4, 3.5, 'rgba(255,250,210,0.8)'], [21, 3.9, 3, 'rgba(255,120,20,0.7)']]) { g.beginPath(); g.arc(3, 3, r, a0, a0 + 2.0); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
      g.restore();
      gloss(g, -9, -10, 9, 5, -0.8, 0.9);
    });
    sparkle(g, 34, -30, 8, '#fff6c0'); sparkle(g, -34, 30, 6, '#fff6c0');
  },
  rayo(g) {
    // ONDA DE CHOQUE: pulso eléctrico azul que se expande en anillos (sin rayo en zigzag)
    g.fillStyle = rad(g, 0, 0, 4, 50, ['rgba(140,210,255,0.7)', 'rgba(60,120,255,0.22)', 'rgba(60,120,255,0)']); g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.fill();
    shadowed(g, () => {
      for (const [r, w, c] of [[43, 6, '#3a7bff'], [32, 7, '#5fb4ff'], [21, 8, '#a8e4ff']]) {
        g.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU, j = (i % 2 ? 1 : -1) * (r > 40 ? 2.2 : 1.4); const x = Math.cos(a) * (r + j), y = Math.sin(a) * (r + j) * 0.82; i ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.closePath(); g.lineWidth = w + 6; g.strokeStyle = '#0a1a4a'; g.lineJoin = 'round'; g.stroke(); g.lineWidth = w; g.strokeStyle = c; g.stroke();
      }
      g.beginPath(); g.arc(0, 0, 12, 0, TAU); outline(g, 7, '#0a1a4a'); g.fillStyle = rad(g, 0, 0, 1, 12, ['#ffffff', '#c8f0ff', '#4aa8ff'], -3, -3); g.fill();
    });
    g.strokeStyle = 'rgba(230,248,255,0.95)'; g.lineWidth = 2.5; g.lineCap = 'round';
    for (const a of [0.4, 2.3, 4.1]) { const x = Math.cos(a) * 47, y = Math.sin(a) * 39; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 6 + 3, y + Math.sin(a) * 6 - 3); g.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11); g.stroke(); }
    sparkle(g, 30, -32, 8, '#e8f8ff');
  },
};
export function drawItemIcon(g, type, x, y, s) {
  const f = ICON[type];
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  if (f) f(g);
  else { g.beginPath(); g.arc(0, 0, 36, 0, TAU); g.fillStyle = '#888'; g.fill(); }
  if (type === 'turbo3') { // insignia ×3: distingue turbo×3 de turbo también en tamaño pequeño
    g.beginPath(); g.arc(30, 30, 19, 0, TAU); g.fillStyle = '#ff3b5c'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#1a0a14'; g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 24px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('×3', 30, 31);
  }
  g.restore();
}
