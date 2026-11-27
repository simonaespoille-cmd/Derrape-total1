// =====================================================================
// render_sky.js — CIELO PROCEDURAL (propiedad: especialista de render)
// Uso interno de renderer.js.
//   createSky(opts) → { mesh, material, setPreset(P), update(time, camPos) }
//   createSkyMaterial({ env, octaves }) → ShaderMaterial (cúpula: gradiente, sol/luna,
//   halo, nubes estilizadas en movimiento, bancos de cúmulos, estrellas, aurora,
//   silueta de montañas/mesetas/picos/skyline urbano con ventanas, contaminación lumínica).
// Todo en espacio lineal HDR (el tone mapping lo hace el OutputPass).
// =====================================================================
import * as THREE from 'three';

const VS = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // siempre en el plano lejano
}`;

const FS = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform float uTime, uEnv;
uniform vec3 uZenith, uMid, uHorizon, uGround, uSunDir, uSunColor, uFogSun;
uniform float uSunSize, uSunInt, uHalo, uGlow, uMoon;
uniform float uCloudCov, uCloudAmt, uCloudSoft;
uniform vec3 uCloudLit, uCloudShade;
uniform float uBank;           // bancos de cúmulos en el horizonte
uniform float uStars, uAurora, uCity;
uniform vec3 uCityGlow;
uniform float uKind;           // 0 colinas+montañas, 1 mesetas, 2 picos nevados, 3 skyline
uniform vec3 uMtnFar, uMtnNear, uMtnLit, uSnow;
uniform float uMtnScale, uHazeFar, uHazeNear;

float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float h13(vec3 p3){ p3 = fract(p3*.1031); p3 += dot(p3, p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(h12(i),h12(i+vec2(1,0)),u.x), mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<OCT;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.3); a*=.5; } return s; }
float fbm3(vec2 p){ float a=.5,s=0.; for(int i=0;i<3;i++){ s+=a*vn(p); p=p*2.07+vec2(5.1,1.3); a*=.5; } return s; }
// ruido periódico en azimut: muestrea sobre un círculo
float ridgeN(float az, float f, float seed){ vec2 c = vec2(cos(az), sin(az))*f + seed; return fbm(c); }

// perfil de altura (seno de elevación) de una capa de montañas
float mtnH(float az, float layer){
  float k = uKind;
  if (k < 0.5) { // colinas suaves (cerca) y cordillera azul (lejos)
    if (layer < 0.5) { float n = ridgeN(az, 2.2, 3.0); return (0.018 + 0.085*n*n) * uMtnScale; }
    float n = fbm3(vec2(cos(az), sin(az))*3.0 + 11.0); return (0.006 + 0.03*n) * uMtnScale;
  } else if (k < 1.5) { // mesetas: cimas planas
    if (layer < 0.5) { float n = ridgeN(az, 2.6, 7.0); float m = smoothstep(0.47, 0.52, n); return (0.012 + 0.05*m + 0.008*n) * uMtnScale; }
    float n = ridgeN(az, 4.0, 19.0); float m = smoothstep(0.5, 0.54, n); return (0.004 + 0.032*m + 0.004*n) * uMtnScale;
  } else if (k < 2.5) { // picos afilados
    if (layer < 0.5) { float n = ridgeN(az, 2.0, 5.0); float r = 1. - abs(2.*fbm(vec2(cos(az), sin(az))*5.0 + 2.0) - 1.); return (0.02 + 0.11*n*n + 0.05*r*r*n) * uMtnScale; }
    float n = ridgeN(az, 3.2, 23.0); float r = 1. - abs(2.*n - 1.); return (0.01 + 0.06*r*r) * uMtnScale;
  }
  return 0.;
}

vec3 skyColor(vec3 d){
  float y = d.y;
  float t = clamp(y, 0., 1.);
  float sd = dot(d, uSunDir), sdp = max(sd, 0.);
  // gradiente en 3 tonos
  vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.22, t));
  c = mix(c, uZenith, smoothstep(0.15, 0.85, t));
  // brillo del horizonte hacia el sol + dispersión
  c += uFogSun * pow(sdp, 6.0) * (1. - smoothstep(0.0, 0.5, t));
  c += uSunColor * uGlow * pow(sdp, 3.0) * (1. - t) * 0.6;
  if (y < 0.0) c = mix(c, uGround, smoothstep(0.0, -0.08, y));
  return c;
}

void main(){
  vec3 d = normalize(vDir);
  float y = d.y, t = clamp(y, 0., 1.);
  float az = atan(d.z, d.x);
  float sd = dot(d, uSunDir), sdp = max(sd, 0.);
  vec3 c = skyColor(d);

  // ---------- estrellas ----------
  if (uStars > 0.0 && y > 0.0) {
    vec3 sp = d * (uEnv > 0.5 ? 90.0 : 260.0);
    vec3 ci = floor(sp); float h = h13(ci);
    if (h > 0.985) {
      vec3 f = fract(sp) - 0.5 - (vec3(h13(ci+1.3), h13(ci+2.7), h13(ci+4.1)) - 0.5)*0.5;
      float s = smoothstep(0.16, 0.0, length(f));
      float tw = 0.55 + 0.45*sin(uTime*(2.0+h*40.0) + h*600.0);
      vec3 sc = mix(vec3(0.75,0.85,1.2), vec3(1.2,1.0,0.8), h13(ci+9.0));
      c += sc * s * tw * uStars * (h > 0.997 ? 6.0 : 2.0) * smoothstep(0.02, 0.25, y);
    }
    // vía láctea tenue
    float mw = fbm(d.xz/(d.y+0.4)*2.0 + 4.0);
    c += vec3(0.25,0.22,0.4) * uStars * 0.05 * smoothstep(0.45, 0.8, mw) * smoothstep(0.1, 0.5, y);
  }

  // ---------- aurora: cortinas por capas (planos apilados → rayos verticales) ----------
  if (uAurora > 0.0 && y > 0.03) {
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 7; i++) {
      float fi = float(i) / 6.0;
      vec2 p = d.xz / (y + 0.06) * (0.55 + fi*0.22);           // plano a altura creciente
      float w = p.x*0.42 + uTime*0.01;
      float curve = sin(w*1.3 + uTime*0.035)*0.9 + sin(w*2.9 - uTime*0.025)*0.35 + (fbm3(vec2(w*0.9, 3.0 + uTime*0.01)) - 0.5)*1.6;
      float v = p.y*0.5 - 0.9 - curve;
      float band = exp(-v*v*7.0);
      float rays = 0.35 + 0.65*vn(vec2(w*22.0, uTime*0.25));
      vec3 col = mix(vec3(0.1, 1.0, 0.55), vec3(0.75, 0.25, 1.0), smoothstep(0.15, 0.95, fi));
      acc += col * band * rays * (1.0 - fi*0.6);
    }
    c += acc * (0.22 * uAurora) * smoothstep(0.05, 0.3, y) * (1.0 - smoothstep(0.7, 1.0, y));
  }

  // ---------- sol / luna ----------
  float cosS = cos(uSunSize);
  if (uMoon > 0.5) {
    float m = smoothstep(cosS - 0.00004, cosS + 0.00002, sd);
    if (m > 0.0) {
      vec3 lp = d - uSunDir*sd;
      float cr = fbm(lp.xz*900.0 + lp.y*300.0);
      vec3 mc = vec3(1.0,0.97,0.9) * (0.75 + 0.35*cr) * uSunInt;
      c = mix(c, mc, m);
    }
    c += uSunColor * uHalo * (pow(sdp, 400.0)*0.6 + pow(sdp, 40.0)*0.12 + pow(sdp, 6.0)*0.05);
  } else {
    float disc = smoothstep(cosS - 0.00008, cosS + 0.00003, sd);
    c += uSunColor * uSunInt * disc;
    c += uSunColor * uHalo * (pow(sdp, 900.0)*2.0 + pow(sdp, 90.0)*0.5 + pow(sdp, 14.0)*0.18);
  }

  // ---------- nubes altas (capa plana proyectada) ----------
  if (uCloudAmt > 0.0 && y > 0.0) {
    vec2 cp = d.xz / (y + 0.09) * 0.55 + vec2(uTime*0.006, uTime*0.0025);
    float n = fbm(cp);
    float cov = smoothstep(uCloudCov, uCloudCov + uCloudSoft, n);
    if (cov > 0.0) {
      float n2 = fbm(cp + uSunDir.xz*0.12);
      float lit = clamp((n - n2)*5.0 + 0.55, 0.0, 1.0);
      float dens = smoothstep(uCloudCov, uCloudCov + 0.35, n);
      vec3 cc = mix(uCloudShade, uCloudLit, lit);
      cc = mix(cc, uCloudShade*0.9, dens*0.35);
      // borde plateado a contraluz
      cc += uSunColor * pow(sdp, 8.0) * (1.0 - dens) * 1.6;
      float fade = smoothstep(0.0, 0.16, y);
      // perspectiva aérea
      cc = mix(cc, skyColor(d), (1.0 - smoothstep(0.0, 0.3, y))*0.55);
      c = mix(c, cc, cov * fade * uCloudAmt);
    }
  }

  // ---------- bancos de cúmulos en el horizonte (estilo cartoon) ----------
  if (uBank > 0.0 && y > -0.02 && y < 0.3) {
    vec2 ci = vec2(cos(az), sin(az));
    float drift = uTime*0.004;
    float az2 = az + drift;
    vec2 cw = vec2(cos(az2), sin(az2));
    float base = 0.012 + 0.11*smoothstep(0.35, 0.8, fbm(cw*2.3 + 31.0));
    // contorno abultado: suma de "bolas"
    float bump = fbm(vec2(az2*9.0, y*12.0) + 3.0)*0.06 + fbm(vec2(az2*22.0, y*26.0))*0.025;
    float top = base + bump - 0.035;
    float inside = smoothstep(top, top - 0.012, y);
    if (inside > 0.0 && base > 0.03) {
      float hgt = clamp(y / max(top, 0.001), 0.0, 1.0);
      float puff = fbm(vec2(az2*30.0, y*60.0));
      float sunSide = 0.5 + 0.5*dot(normalize(vec2(d.x,d.z)), normalize(uSunDir.xz + 1e-4));
      vec3 cc = mix(uCloudShade, uCloudLit, clamp(hgt*0.9 + puff*0.4 - 0.1 + sunSide*0.2, 0.0, 1.0));
      cc += uSunColor * pow(sdp, 6.0) * 1.2 * (1.0 - inside*0.5);
      cc = mix(cc, skyColor(d), 0.35 + 0.35*(1.0 - smoothstep(0.0, 0.06, y)));
      c = mix(c, cc, inside * uBank * smoothstep(0.03, 0.06, base));
    }
  }

  // ---------- montañas / skyline ----------
  if (uKind < 2.5) {
    // lejana
    float h0 = mtnH(az, 0.0);
    if (y < h0 + 0.002) {
      float e = 0.01; float slope = (mtnH(az + e, 0.0) - mtnH(az - e, 0.0)) / (2.0*e);
      vec2 hd = normalize(vec2(d.x, d.z)); vec2 sh = normalize(uSunDir.xz + 1e-4);
      vec2 tang = vec2(-hd.y, hd.x);
      float face = clamp(0.5 - slope*12.0*dot(tang, sh) + 0.25*(-dot(hd, sh)), 0.0, 1.0);
      float tex = fbm(vec2(az*60.0, y*160.0));
      vec3 mc = mix(uMtnFar, uMtnLit, face*0.8 + tex*0.15);
      if (uKind > 1.5 || uKind < 0.5) {
        float snowLine = h0*(uKind > 1.5 ? 0.45 : 0.72) + (tex - 0.5)*0.02;
        float sn = smoothstep(snowLine, snowLine + 0.004, y);
        mc = mix(mc, uSnow * (0.65 + 0.55*face), sn * (uKind > 1.5 ? 1.0 : 0.85) * step(0.05*uMtnScale, h0));
      }
      if (uKind > 0.5 && uKind < 1.5) mc *= 0.9 + 0.12*sin(y*900.0 + tex*3.0);
      float haze = uHazeFar - 0.3*smoothstep(0.0, h0, y);
      mc = mix(mc, skyColor(vec3(d.x, 0.0, d.z)), clamp(haze, 0.0, 1.0));
      float a = smoothstep(h0 + 0.002, h0 - 0.0005, y);
      c = mix(c, mc, a);
    }
    // cercana
    float h1 = mtnH(az, 1.0);
    if (y < h1 + 0.002) {
      float tex = fbm(vec2(az*90.0, y*220.0));
      vec2 hd = normalize(vec2(d.x, d.z)); vec2 sh = normalize(uSunDir.xz + 1e-4);
      float face = 0.55 - 0.3*dot(hd, sh) + (tex - 0.5)*0.4;
      vec3 mc = mix(uMtnNear, uMtnLit*0.9 + uMtnNear*0.3, clamp(face, 0.0, 1.0)*0.6);
      if (uKind > 1.5) { float sn = smoothstep(h1*0.35, h1*0.35 + 0.004, y + (tex-0.5)*0.01); mc = mix(mc, uSnow*(0.7+0.4*face), sn); }
      if (uKind > 0.5 && uKind < 1.5) mc *= 0.9 + 0.12*sin(y*1400.0 + tex*3.0);
      float haze = uHazeNear - 0.18*smoothstep(0.0, h1, y);
      mc = mix(mc, skyColor(vec3(d.x, 0.0, d.z)), clamp(haze, 0.0, 1.0));
      float a = smoothstep(h1 + 0.0015, h1 - 0.0005, y);
      c = mix(c, mc, a);
    }
  } else {
    // ---------- skyline urbano ----------
    // reflectores
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float baz = fi*2.1 + 0.6 + sin(uTime*0.25 + fi*1.7)*0.35;
      float tilt = 0.35 + 0.25*sin(uTime*0.31 + fi*2.3);
      vec2 bd = vec2(cos(baz), sin(baz));
      float along = dot(normalize(d.xz + 1e-4), bd);
      float off = abs(atan(d.z, d.x) - baz);
      off = min(off, 6.2831853 - off);
      float beamC = (off - y*tilt*0.0); // haz recto inclinado
      float w = 0.012 + y*0.04;
      float beam = exp(-pow((off - y*tilt)/w, 2.0)) * smoothstep(0.0, 0.05, y) * (1.0 - smoothstep(0.1, 0.7, y));
      c += mix(vec3(0.5,0.6,1.0), vec3(1.0,0.4,0.9), fi*0.5) * beam * 0.35 * uCity;
    }
    for (int L = 0; L < 2; L++) {
      float fl = float(L);
      float NC = fl < 0.5 ? 140.0 : 90.0;
      float u = (az + 3.14159265) / 6.2831853 * NC;
      float cell = floor(u);
      float hr = h12(vec2(cell, 3.0 + fl*11.0));
      float tall = fl < 0.5 ? (0.012 + 0.055*pow(hr, 2.2)) : (0.006 + 0.03*pow(hr, 1.6));
      float fu = fract(u);
      float gap = step(0.06, fu) * step(fu, 0.94);
      // remates escalonados
      float step2 = (h12(vec2(cell, 7.0)) > 0.6 && (fu < 0.25 || fu > 0.75)) ? tall*0.85 : tall;
      float spire = (h12(vec2(cell, 9.0)) > 0.85 && abs(fu - 0.5) < 0.04) ? tall + 0.02 : 0.0;
      float topH = max(step2, spire) * uMtnScale;
      if (y < topH && gap > 0.5) {
        vec3 bc = (fl < 0.5 ? uMtnFar : uMtnNear);
        // ventanas
        float wu = floor(fu * (fl < 0.5 ? 6.0 : 9.0)), wv = floor(y * (fl < 0.5 ? 900.0 : 1200.0));
        float fwu = fract(fu * (fl < 0.5 ? 6.0 : 9.0)), fwv = fract(y * (fl < 0.5 ? 900.0 : 1200.0));
        float wh = h13(vec3(cell, wu, wv) + fl*31.0);
        float win = step(0.2, fwu)*step(fwu, 0.8)*step(0.25, fwv)*step(fwv, 0.75);
        float on = step(0.62, wh) * win * step(y, topH - 0.002);
        vec3 wc = mix(vec3(1.0, 0.7, 0.35), mix(vec3(0.3, 0.9, 1.0), vec3(1.0, 0.35, 0.85), step(0.5, h12(vec2(cell, 1.0)))), step(0.8, wh));
        bc += wc * on * (fl < 0.5 ? 0.55 : 1.1) * (0.8 + 0.2*sin(uTime*0.5 + wh*50.0));
        // luz roja de antena
        if (spire > 0.0 && y > topH - 0.003) bc += vec3(3.0, 0.2, 0.15) * step(0.5, fract(uTime*0.7 + hr));
        // borde iluminado por neón en la cornisa
        bc += uCityGlow * smoothstep(topH - 0.003, topH, y) * 0.8;
        bc = mix(bc, skyColor(vec3(d.x, 0.0, d.z)), fl < 0.5 ? 0.35 : 0.1);
        c = bc;
      }
    }
    // contaminación lumínica sobre la ciudad
    c += uCityGlow * uCity * exp(-max(y, 0.0)*9.0) * 0.55;
  }

  // ---------- suelo (bajo el horizonte) ----------
  if (y < -0.004) c = mix(c, uGround, smoothstep(-0.004, -0.06, y));

  // dither para evitar bandas en el gradiente
  c += (h12(gl_FragCoord.xy + fract(uTime)*17.0) - 0.5) / 255.0 * (1.0 - uEnv);
  gl_FragColor = vec4(max(c, 0.0), 1.0);
}`;

export function createSkyMaterial({ env = false, octaves = 5 } = {}) {
  const v3 = () => new THREE.Vector3();
  const col = () => new THREE.Color();
  return new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS,
    defines: { OCT: env ? 4 : octaves },
    uniforms: {
      uTime: { value: 0 }, uEnv: { value: env ? 1 : 0 },
      uZenith: { value: col() }, uMid: { value: col() }, uHorizon: { value: col() }, uGround: { value: col() },
      uSunDir: { value: v3() }, uSunColor: { value: col() }, uFogSun: { value: col() },
      uSunSize: { value: 0.02 }, uSunInt: { value: 20 }, uHalo: { value: 1 }, uGlow: { value: 0.3 }, uMoon: { value: 0 },
      uCloudCov: { value: 0.55 }, uCloudAmt: { value: 1 }, uCloudSoft: { value: 0.12 },
      uCloudLit: { value: col() }, uCloudShade: { value: col() }, uBank: { value: 1 },
      uStars: { value: 0 }, uAurora: { value: 0 }, uCity: { value: 0 }, uCityGlow: { value: col() },
      uKind: { value: 0 }, uMtnFar: { value: col() }, uMtnNear: { value: col() }, uMtnLit: { value: col() }, uSnow: { value: col() },
      uMtnScale: { value: 1 }, uHazeFar: { value: 0.5 }, uHazeNear: { value: 0.25 },
    },
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: true,
  });
}

// Aplica un preset (ver renderer.js PRESETS) a un material de cielo.
export function applySkyPreset(mat, P, sunDir, env = false) {
  const u = mat.uniforms;
  u.uZenith.value.set(P.zenith); u.uMid.value.set(P.mid); u.uHorizon.value.set(P.horizon); u.uGround.value.set(P.ground);
  u.uSunDir.value.copy(sunDir); u.uSunColor.value.set(P.sunColor).multiplyScalar(1);
  u.uFogSun.value.set(P.fogSun).multiplyScalar(P.fogSunAmt);
  u.uSunSize.value = env ? P.sunSize * 3 : P.sunSize;
  u.uSunInt.value = env ? Math.min(P.sunInt, 12) * 0.25 : P.sunInt;
  u.uHalo.value = P.halo; u.uGlow.value = P.glow; u.uMoon.value = P.moon ? 1 : 0;
  u.uCloudCov.value = P.cloudCov; u.uCloudAmt.value = P.cloudAmt; u.uCloudSoft.value = P.cloudSoft;
  u.uCloudLit.value.set(P.cloudLit); u.uCloudShade.value.set(P.cloudShade); u.uBank.value = P.bank;
  u.uStars.value = P.stars; u.uAurora.value = P.aurora; u.uCity.value = P.city; u.uCityGlow.value.set(P.cityGlow);
  u.uKind.value = P.kind; u.uMtnFar.value.set(P.mtnFar); u.uMtnNear.value.set(P.mtnNear); u.uMtnLit.value.set(P.mtnLit); u.uSnow.value.set(P.snow);
  u.uMtnScale.value = P.mtnScale; u.uHazeFar.value = P.hazeFar ?? 0.5; u.uHazeNear.value = P.hazeNear ?? 0.25;
}

export function createSky(octaves) {
  const material = createSkyMaterial({ octaves });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), material);
  mesh.scale.setScalar(2000); mesh.frustumCulled = false; mesh.renderOrder = 1000; mesh.matrixAutoUpdate = true; // tras los opacos: el early-z descarta píxeles tapados
  mesh.name = 'sky';
  return {
    mesh, material,
    update(time, camPos) { material.uniforms.uTime.value = time; mesh.position.copy(camPos); },
  };
}
