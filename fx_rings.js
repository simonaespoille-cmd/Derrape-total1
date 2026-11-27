// =====================================================================
// fx_rings.js — ANILLOS DE CHOQUE PLANOS (horizontales, sobre el suelo) para aterrizajes,
// explosiones y placas turbo. new RingPool(n) → .group ; spawn(x,y,z,color,radius,life,intensity,vel,inherit)
// Pool fijo de mallas (sin asignaciones por frame); las inactivas están ocultas (0 draw calls).
// =====================================================================
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const FS = `
uniform vec3 uColor; uniform float uT;
varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float w = mix(0.16, 0.03, uT);
  float ring = smoothstep(w, 0.0, abs(r - 0.86)) ;
  float fill = (1.0 - smoothstep(0.0, 0.9, r)) * 0.18 * (1.0 - uT);
  float a = (ring + fill) * pow(1.0 - uT, 1.4) * step(r, 1.0);
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor * a, 0.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class RingPool {
  constructor(n = 10) {
    this.group = new THREE.Group(); this.items = [];
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const base = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color() }, uT: { value: 0 } }, vertexShader: VS, fragmentShader: FS,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide,
    });
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, base.clone()); m.material.uniforms = { uColor: { value: new THREE.Color() }, uT: { value: 0 } };
      m.visible = false; m.renderOrder = 8; m.frustumCulled = false; this.group.add(m);
      this.items.push({ m, t: 0, life: 1, r: 1, vx: 0, vz: 0 });
    }
    this.next = 0;
  }
  spawn(x, y, z, color, radius, life, k = 1.5, vel = null, inherit = 0) {
    const it = this.items[this.next]; this.next = (this.next + 1) % this.items.length;
    it.m.position.set(x, y + 0.08, z); it.t = 0; it.life = life; it.r = radius;
    it.vx = vel ? vel.x * inherit : 0; it.vz = vel ? vel.z * inherit : 0;
    it.m.material.uniforms.uColor.value.copy(color).multiplyScalar(k); it.m.visible = true; it.m.scale.setScalar(0.01);
  }
  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt; const t = it.t / it.life;
      if (t >= 1) { it.m.visible = false; continue; }
      it.m.position.x += it.vx * dt; it.m.position.z += it.vz * dt;
      const e = 1 - Math.pow(1 - t, 3); it.m.scale.setScalar(Math.max(0.01, it.r * 2 * e));
      it.m.material.uniforms.uT.value = t;
    }
  }
  clear() { for (const it of this.items) it.m.visible = false; }
}
