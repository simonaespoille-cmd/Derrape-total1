// =====================================================================
// fx_particles.js — POOL DE PARTÍCULAS GPU (InstancedBufferGeometry + billboard shader)
// new ParticlePool(capacity, atlasTexture, renderOrder) → .mesh (añadir a la escena)
//   i = pool.spawn(x,y,z)   devuelve índice con valores por defecto (reutiliza huecos; si está lleno
//                           recicla el más antiguo). Después se escriben los arrays SoA directamente.
//   pool.update(dt)         integra y sube atributos (una sola draw call por pool)
//   pool.clear()
// Simulación CPU en Float32Array (sin asignaciones por frame). Render: quads billboard en espacio
// de vista; si el eje (ax,ay,az) no es nulo, el quad se estira a lo largo del eje proyectado
// (chispas con estela, llamas). Mezcla premultiplicada: add=1 aditivo, add=0 alfa normal.
// Colores en lineal y pueden ser HDR (>1) para que el bloom brille.
// Flags: F_ONEFRAME (vive 1 frame: sprites pegados al kart), F_FLIP (confeti que voltea),
//        F_VSTRETCH (eje = velocidad*stretch), F_BOUNCE (rebota contra floor), F_FIXAXIS (eje fijo).
// =====================================================================
import * as THREE from 'three';

export const F_ONEFRAME = 1, F_FLIP = 2, F_VSTRETCH = 4, F_BOUNCE = 8, F_FIXAXIS = 16, F_SPINUP = 32;

const VS = /* glsl */`
attribute vec4 iPos; attribute vec4 iAxis; attribute vec4 iCol; attribute vec4 iMisc;
varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main(){
  float size = iPos.w;
  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
  vec2 q = position.xy;
  vec2 off;
  vec3 ax = (viewMatrix * vec4(iAxis.xyz, 0.0)).xyz;
  float L = length(ax.xy);
  if (L > 1e-4) {
    vec2 X = ax.xy / L; vec2 Y = vec2(-X.y, X.x);
    float len = size + L;
    off = X * (q.x * len + iAxis.w * L * 0.5) + Y * (q.y * size);
  } else {
    float c = cos(iMisc.x), s = sin(iMisc.x);
    vec2 qq = vec2(q.x * iMisc.w, q.y) * size;
    off = vec2(c * qq.x - s * qq.y, s * qq.x + c * qq.y);
  }
  mv.xy += off;
  // empuja un poco hacia la cámara para evitar cortes con el suelo
  mv.z += min(size * 0.5, 1.3);
  gl_Position = projectionMatrix * mv;
  if (size <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float sp = iMisc.y;
  vec2 cell = vec2(mod(sp, 4.0), floor(sp / 4.0 + 0.01));
  vUv = vec2(cell.x + q.x + 0.5, cell.y + 0.5 - q.y) * 0.25;
  vCol = iCol; vAdd = iMisc.z;
  // fundido cerca de la cámara: evita manchas enormes de humo/polvo pegadas al objetivo
  float dz = -mv.z;
  vCol.a *= smoothstep(0.5 + size * 0.9, 1.5 + size * 2.0, dz);
}`;
const FS = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main(){
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vCol.a;
  if (a < 0.002) discard;
  gl_FragColor = vec4(t.rgb * vCol.rgb * a, a * (1.0 - vAdd));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class ParticlePool {
  constructor(cap, map, renderOrder = 10) {
    this.cap = cap; this.hw = 0; this.cursor = 0;
    const F = (n = 1) => new Float32Array(cap * n);
    this.px = F(); this.py = F(); this.pz = F(); this.vx = F(); this.vy = F(); this.vz = F();
    this.bx = F(); this.by = F(); this.bz = F(); // velocidad heredada (sin rozamiento)
    this.age = F(); this.life = F(); this.s0 = F(); this.s1 = F();
    this.r0 = F(); this.g0 = F(); this.b0 = F(); this.r1 = F(); this.g1 = F(); this.b1 = F();
    this.a0 = F(); this.fi = F(); this.fo = F(); this.rot = F(); this.rotV = F(); this.spr = F(); this.add = F();
    this.drag = F(); this.grav = F(); this.stretch = F(); this.anchor = F(); this.floor = F();
    this.ax = F(); this.ay = F(); this.az = F(); this.flip = F(); this.flags = new Uint8Array(cap); this.seen = new Uint8Array(cap);
    this.free = new Int32Array(cap); this.nFree = 0;
    // geometría instanciada
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = name => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.aPos = mk('iPos'); this.aAxis = mk('iAxis'); this.aCol = mk('iCol'); this.aMisc = mk('iMisc');
    g.instanceCount = 0;
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map } }, vertexShader: VS, fragmentShader: FS,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = renderOrder; this.mesh.matrixAutoUpdate = false;
  }
  spawn(x, y, z) {
    let i;
    if (this.nFree > 0) i = this.free[--this.nFree];
    else if (this.hw < this.cap) i = this.hw++;
    else { i = this.cursor; this.cursor = (this.cursor + 1) % this.cap; }
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = this.vy[i] = this.vz[i] = 0; this.bx[i] = this.by[i] = this.bz[i] = 0;
    this.age[i] = 0; this.life[i] = 1; this.s0[i] = 0.3; this.s1[i] = 0.3;
    this.r0[i] = this.g0[i] = this.b0[i] = 1; this.r1[i] = this.g1[i] = this.b1[i] = 1;
    this.a0[i] = 1; this.fi[i] = 0.0; this.fo[i] = 0.6; this.rot[i] = 0; this.rotV[i] = 0; this.spr[i] = 0; this.add[i] = 1;
    this.drag[i] = 0; this.grav[i] = 0; this.stretch[i] = 0; this.anchor[i] = 0; this.floor[i] = -1e9;
    this.ax[i] = this.ay[i] = this.az[i] = 0; this.flip[i] = 0; this.flags[i] = 0; this.seen[i] = 0;
    return i;
  }
  // utilidades de configuración
  color(i, c, k = 1, c2 = null, k2 = k) {
    this.r0[i] = c.r * k; this.g0[i] = c.g * k; this.b0[i] = c.b * k;
    const e = c2 || c; this.r1[i] = e.r * k2; this.g1[i] = e.g * k2; this.b1[i] = e.b * k2;
  }
  kill(i) { if (this.life[i] > 0) { this.life[i] = 0; this.free[this.nFree++] = i; } }
  clear() { this.hw = 0; this.nFree = 0; this.cursor = 0; this.geo.instanceCount = 0; this.life.fill(0); }
  update(dt) {
    const n = this.hw; const P = this.aPos.array, A = this.aAxis.array, Cc = this.aCol.array, M = this.aMisc.array;
    let top = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      if (this.life[i] <= 0) { P[o + 3] = 0; continue; }
      const fl = this.flags[i];
      if (fl & F_ONEFRAME) { if (this.seen[i]) { this.kill(i); P[o + 3] = 0; continue; } this.seen[i] = 1; }
      else {
        this.age[i] += dt;
        if (this.age[i] >= this.life[i]) { this.kill(i); P[o + 3] = 0; continue; }
        const d = this.drag[i]; if (d > 0) { const f = 1 / (1 + d * dt); this.vx[i] *= f; this.vy[i] *= f; this.vz[i] *= f; }
        this.vy[i] -= this.grav[i] * dt;
        this.px[i] += (this.vx[i] + this.bx[i]) * dt; this.py[i] += (this.vy[i] + this.by[i]) * dt; this.pz[i] += (this.vz[i] + this.bz[i]) * dt;
        if ((fl & F_BOUNCE) && this.py[i] < this.floor[i]) { this.py[i] = this.floor[i]; if (this.vy[i] < 0) this.vy[i] *= -0.42; this.vx[i] *= 0.7; this.vz[i] *= 0.7; }
        this.rot[i] += this.rotV[i] * dt;
      }
      top = i + 1;
      const t = fl & F_ONEFRAME ? 0.5 : this.age[i] / this.life[i];
      const e = 1 - (1 - t) * (1 - t);
      const size = this.s0[i] + (this.s1[i] - this.s0[i]) * e;
      const fi = this.fi[i], fo = this.fo[i];
      let a = this.a0[i];
      if (fi > 0 && t < fi) a *= t / fi;
      if (t > fo) a *= 1 - (t - fo) / (1 - fo);
      P[o] = this.px[i]; P[o + 1] = this.py[i]; P[o + 2] = this.pz[i]; P[o + 3] = size;
      if (fl & F_VSTRETCH) { const s = this.stretch[i]; A[o] = (this.vx[i] + this.bx[i] * 0.15) * s; A[o + 1] = this.vy[i] * s; A[o + 2] = (this.vz[i] + this.bz[i] * 0.15) * s; A[o + 3] = -1; }
      else if (fl & F_FIXAXIS) { A[o] = this.ax[i]; A[o + 1] = this.ay[i]; A[o + 2] = this.az[i]; A[o + 3] = this.anchor[i]; }
      else { A[o] = A[o + 1] = A[o + 2] = 0; A[o + 3] = 0; }
      Cc[o] = this.r0[i] + (this.r1[i] - this.r0[i]) * t; Cc[o + 1] = this.g0[i] + (this.g1[i] - this.g0[i]) * t; Cc[o + 2] = this.b0[i] + (this.b1[i] - this.b0[i]) * t; Cc[o + 3] = a;
      M[o] = this.rot[i]; M[o + 1] = this.spr[i]; M[o + 2] = this.add[i];
      M[o + 3] = fl & F_FLIP ? Math.cos(this.flip[i] + this.age[i] * 9) : 1;
    }
    // compacta la marca de agua si el final está vacío
    if (top < this.hw && this.nFree > 0) {
      let w = 0; for (let k = 0; k < this.nFree; k++) if (this.free[k] < top) this.free[w++] = this.free[k];
      this.nFree = w; this.hw = top; if (this.cursor >= top) this.cursor = 0;
    }
    this.geo.instanceCount = this.hw;
    const cnt = this.hw * 4;
    for (const at of [this.aPos, this.aAxis, this.aCol, this.aMisc]) { at.clearUpdateRanges(); at.addUpdateRange(0, Math.max(4, cnt)); at.needsUpdate = true; }
  }
}
