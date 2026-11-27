// =====================================================================
// render_post.js — PASES DE POSTPROCESO (propiedad: especialista de render)
// Uso interno de renderer.js.
//   GradeShader: en HDR lineal (antes del OutputPass/ACES): velocidad (desenfoque radial
//   + aberración cromática sólo en bordes), contraste/saturación/temperatura, tinte de
//   sombras/altas luces, viñeta, destello anamórfico suave del sol.
// =====================================================================
import * as THREE from 'three';

export const GradeShader = {
  name: 'KartGrade',
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1280, 720) },
    uSpeed: { value: 0 },
    uTime: { value: 0 },
    uSat: { value: 1.15 },
    uContrast: { value: 1.06 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uShadowTint: { value: new THREE.Color(0, 0, 0) },
    uVig: { value: 0.22 },
    uVigColor: { value: new THREE.Color(0, 0, 0) },
    uSunUV: { value: new THREE.Vector3(0.5, 0.5, 0) }, // xy en pantalla, z = intensidad (0 si fuera)
    uSunCol: { value: new THREE.Color(1, 1, 1) },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uSpeed, uTime, uSat, uContrast, uVig;
    uniform vec3 uTint, uShadowTint, uVigColor, uSunUV, uSunCol;
    varying vec2 vUv;
    float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
    void main(){
      vec2 uv = vUv;
      vec2 d = uv - 0.5;
      float aspect = uRes.x / uRes.y;
      float r = length(d * vec2(aspect, 1.0)) / (0.5 * length(vec2(aspect, 1.0))); // 0 centro .. 1 esquina
      vec3 c = texture2D(tDiffuse, uv).rgb;
      // ----- efecto de velocidad: desenfoque radial + aberración (sólo bordes) -----
      float m = uSpeed * smoothstep(0.5, 1.05, r); // sólo bordes: el centro (kart) queda nítido
      if (m > 0.004) {
        float j = h12(gl_FragCoord.xy + uTime);
        vec3 acc = c; float wsum = 1.0;
        for (int i = 1; i <= TAPS; i++) {
          float f = (float(i) + j) / float(TAPS);
          float s = f * 0.055 * m;
          float w = 1.0 - f*0.5;
          vec2 o = d * s;
          acc.r += texture2D(tDiffuse, uv - o * 1.03).r * w;
          acc.g += texture2D(tDiffuse, uv - o).g * w;
          acc.b += texture2D(tDiffuse, uv - o * 0.97).b * w;
          wsum += w;
        }
        c = acc / wsum;
        // aberración extra en el borde
        float ca = 0.002 * m;
        c.r = mix(c.r, texture2D(tDiffuse, uv + d*ca).r, 0.5);
        c.b = mix(c.b, texture2D(tDiffuse, uv - d*ca).b, 0.5);
        // ligero aumento de brillo en el borde (sensación de túnel)
        c *= 1.0 + 0.08*m;
      }
      // ----- destello suave alrededor del sol (sin oclusión: muy sutil) -----
      if (uSunUV.z > 0.0) {
        vec2 sv = (uv - uSunUV.xy) * vec2(aspect, 1.0);
        float sdist = length(sv);
        float streak = exp(-abs(sv.y) * 120.0) * exp(-abs(sv.x) * 2.2);
        float ghost = 0.0;
        vec2 gp = (vec2(1.0) - uSunUV.xy);
        for (int g = 1; g <= 3; g++) {
          vec2 gc = mix(uSunUV.xy, gp, float(g) * 0.45);
          float gd = length((uv - gc) * vec2(aspect, 1.0));
          ghost += smoothstep(0.05 + float(g)*0.02, 0.0, gd) * (0.18 / float(g));
        }
        c += uSunCol * uSunUV.z * (streak * 0.35 + ghost * 0.25 + exp(-sdist*7.0)*0.08);
      }
      // ----- gradación de color (HDR lineal, antes de ACES) -----
      c *= uTint;
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c += uShadowTint * (1.0 - smoothstep(0.0, 0.25, lum)) * 0.04;
      c = max(c, 0.0);
      // contraste en espacio log alrededor del gris medio
      c = 0.18 * pow(c / 0.18 + 1e-5, vec3(uContrast));
      lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(lum), c, uSat), 0.0);
      // viñeta
      float v = smoothstep(0.45, 1.15, r);
      c = mix(c, c * uVigColor, v * uVig);
      gl_FragColor = vec4(c, 1.0);
    }`,
};
