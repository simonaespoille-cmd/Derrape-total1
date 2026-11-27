// =====================================================================
// renderer.js — RENDER, LUCES, CIELO, POSTPROCESO (propiedad: especialista de render)
// createRenderer(container) → R:
//   R.renderer (WebGLRenderer), R.scene, R.camera (PerspectiveCamera, la mueve main.js),
//   R.setTheme(theme, T)  — cielo, niebla, luces, entorno (IBL) para el tema/pista
//   R.follow(targetVec3)  — centra la caja de sombras en el jugador cada frame
//   R.setSpeedFX(v)       — 0..1 intensidad de efectos de velocidad (blur radial, aberración…)
//   R.render(dt)          — dibuja (con postproceso si lo hay)
//   R.resize()
//   R.quality             — 'high' | 'medium' | 'low' (autoajuste según FPS permitido)
// Objetivo de rendimiento: 60 FPS en una portátil con gráficos integrados Intel a 1080p
// (usar pixelRatio adaptativo; sombras 2048 máx; bloom a media resolución).
//
// Extras (no obligatorios para otros módulos):
//   R.sun, R.hemi            luces (por si alguien quiere leer su color/dirección)
//   R.sunDir (Vector3)       dirección HACIA el sol/luna (normalizada)
//   R.preset                 parámetros de iluminación activos del tema
//   R.time                   tiempo acumulado del renderer (s)
//   R.stats()                {fps, pixelRatio, quality, calls, tris}
// Notas para otros especialistas:
//   - Postproceso en HDR lineal + bloom por umbral: para que algo BRILLE (neón, turbo,
//     faros, chispas) usa emissive con emissiveIntensity ≥ 2 (o MeshBasic con color > 1
//     vía color.multiplyScalar). El bloom arranca en luminancia ≈ preset.bloomThreshold.
//   - scene.environment es un PMREM del cielo del tema: MeshStandard/Physical reflejan
//     el cielo automáticamente (coches: metalness 0.3-0.6, roughness 0.2-0.35, clearcoat).
//   - La niebla tiene tinte de sol y atenuación por altura (parche global de ShaderChunk).
//   - Calidad: URL ?q=high|medium|low fuerza calidad; ?pr=1.25 fuerza pixelRatio.
// =====================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { createSky, createSkyMaterial, applySkyPreset } from './render_sky.js';
import { GradeShader } from './render_post.js';

// ---------------------------------------------------------------------
// Presets de iluminación por momento del día (theme.time)
// ---------------------------------------------------------------------
const PRESETS = {
  day: {
    zenith: '#1a5ad0', mid: '#4f9cf0', horizon: '#c4e2ff', ground: '#6f9a58',
    sunColor: '#fff1d6', fogSun: '#fff0c8', fogSunAmt: 0.22, sunSize: 0.03, sunInt: 40, halo: 1.1, glow: 0.2, moon: false,
    cloudCov: 0.5, cloudAmt: 1, cloudSoft: 0.16, cloudLit: '#ffffff', cloudShade: '#9fb6da', bank: 1,
    stars: 0, aurora: 0, city: 0, cityGlow: '#000000',
    kind: 0, mtnFar: '#6f92c8', mtnNear: '#5a9a48', mtnLit: '#b4cff0', snow: '#ffffff', mtnScale: 1, hazeFar: 0.48, hazeNear: 0.22,
    sunI: 3.3, sunLight: '#fff0d8', hemiSky: '#bcd6ff', hemiGround: '#6a8a45', hemiI: 0.7, envI: 0.85,
    exposure: 0.93, fogNear: 170, fogFar: 1250, fogColor: '#a9cdf5', fogHeight: 0.012,
    bloom: 0.2, bloomRadius: 0.4, bloomThreshold: 1.6,
    sat: 1.14, contrast: 1.1, tint: '#fff8ee', shadowTint: '#2a4aa8', vig: 0.2, vigColor: '#1a1030',
    flare: 0.55, skyElev: null,
  },
  sunset: {
    zenith: '#3462c4', mid: '#c49cb4', horizon: '#ffd49a', ground: '#c98a4a',
    sunColor: '#ffbe70', fogSun: '#ffae55', fogSunAmt: 0.45, sunSize: 0.045, sunInt: 24, halo: 1.5, glow: 0.6, moon: false,
    cloudCov: 0.56, cloudAmt: 1, cloudSoft: 0.15, cloudLit: '#ffdcae', cloudShade: '#9a78a6', bank: 1,
    stars: 0, aurora: 0, city: 0, cityGlow: '#000000',
    kind: 1, mtnFar: '#b48478', mtnNear: '#a05a36', mtnLit: '#ffbe86', snow: '#ffffff', mtnScale: 1, hazeFar: 0.42, hazeNear: 0.2,
    sunI: 3.0, sunLight: '#ffdcaa', hemiSky: '#8ea4f4', hemiGround: '#7a5a96', hemiI: 1.1, envI: 0.95,
    exposure: 0.9, fogNear: 150, fogFar: 1050, fogHeight: 0.012,
    bloom: 0.26, bloomRadius: 0.45, bloomThreshold: 1.5,
    sat: 1.04, contrast: 1.1, tint: '#f8f4f4', shadowTint: '#6a3ab8', vig: 0.22, vigColor: '#301018',
    flare: 0.9, skyElev: null,
  },
  dusk: {
    // anochecer frío: azul profundo arriba, franja cálida ámbar en el horizonte; luz de relleno azul,
    // el calor lo aportan farolas/ventanas (emisivos) — nada de tinte lila general
    zenith: '#0a1640', mid: '#2a4a96', horizon: '#ffb47a', ground: '#9fb4dc',
    sunColor: '#ffb070', fogSun: '#ff9a50', fogSunAmt: 0.5, sunSize: 0.04, sunInt: 12, halo: 1.0, glow: 0.5, moon: false,
    cloudCov: 0.55, cloudAmt: 0.7, cloudSoft: 0.15, cloudLit: '#ffc89a', cloudShade: '#3e4f8e', bank: 0.7,
    stars: 0.8, aurora: 0.3, city: 0, cityGlow: '#000000',
    kind: 2, mtnFar: '#3c5490', mtnNear: '#2c3c6e', mtnLit: '#ffbf90', snow: '#e8f0ff', mtnScale: 1.25, hazeFar: 0.42, hazeNear: 0.2,
    sunI: 2.2, sunLight: '#ffcfa0', hemiSky: '#6f90e0', hemiGround: '#a8bce0', hemiI: 0.75, envI: 0.8,
    exposure: 0.86, fogNear: 120, fogFar: 820, fogHeight: 0.01, fogColor: '#7c90c8',
    bloom: 0.34, bloomRadius: 0.45, bloomThreshold: 1.6,
    sat: 1.06, contrast: 1.14, tint: '#f0f5ff', shadowTint: '#1c3aa8', vig: 0.24, vigColor: '#0a1030',
    flare: 0.5, skyElev: null,
  },
  night: {
    zenith: '#03020d', mid: '#140a32', horizon: '#3c1658', ground: '#0a0618',
    sunColor: '#c8c4ff', fogSun: '#6a50c0', fogSunAmt: 0.12, sunSize: 0.035, sunInt: 4, halo: 1.0, glow: 0.1, moon: true,
    cloudCov: 0.6, cloudAmt: 0.6, cloudSoft: 0.2, cloudLit: '#5a3a80', cloudShade: '#1c1034', bank: 0,
    stars: 0.7, aurora: 0, city: 1, cityGlow: '#ff3aa8',
    kind: 3, mtnFar: '#160d2c', mtnNear: '#0c0820', mtnLit: '#3a2a6a', snow: '#ffffff', mtnScale: 1, hazeFar: 0.35, hazeNear: 0.1,
    sunI: 1.0, sunLight: '#9aa0ff', hemiSky: '#5a40a8', hemiGround: '#24102e', hemiI: 0.8, envI: 0.9,
    exposure: 1.0, fogNear: 110, fogFar: 760, fogHeight: 0.01,
    bloom: 0.5, bloomRadius: 0.42, bloomThreshold: 1.35,
    sat: 1.12, contrast: 1.12, tint: '#f6f0ff', shadowTint: '#3018a0', vig: 0.3, vigColor: '#0a0418',
    flare: 0, skyElev: 0.38,
  },
};

const QUALITY = {
  high: { shadow: 2048, aa: 'smaa', bloomScale: 1.0, octaves: 5, taps: 8, prMax: 1.5, prMin: 0.85 },
  medium: { shadow: 1024, aa: 'fxaa', bloomScale: 0.5, octaves: 4, taps: 4, prMax: 0.9, prMin: 0.7 },
  low: { shadow: 1024, aa: 'fxaa', bloomScale: 0.4, octaves: 3, taps: 2, prMax: 0.7, prMin: 0.55 },
};

// ---------------------------------------------------------------------
// Niebla mejorada (global): tinte hacia el sol + atenuación con la altura.
// Uniformes compartidos por referencia (objetos planos {x,y,z}: UniformsUtils.clone
// no los copia, así que todos los materiales ven los mismos valores).
// ---------------------------------------------------------------------
const FOG_U = {
  fogSunDir: { value: { x: 0, y: 1, z: 0 } },
  fogSunCol: { value: { x: 0, y: 0, z: 0 } },
  fogExtra: { value: { x: 0.01, y: 0, z: 1 } }, // x: caída por altura, y: altura de referencia, z: máximo
};
let fogPatched = false;
function patchFog() {
  if (fogPatched) return; fogPatched = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec3 vFogView;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n\tvFogView = mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogView;
	uniform vec3 fogSunDir;
	uniform vec3 fogSunCol;
	uniform vec3 fogExtra;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		fogFactor = fogFactor * fogFactor * ( 3.0 - 2.0 * fogFactor ) * 0.35 + fogFactor * 0.65;
	#endif
	vec3 fogW = ( vec4( vFogView, 0.0 ) * viewMatrix ).xyz;
	float fogWy = cameraPosition.y + fogW.y;
	fogFactor *= exp( - max( fogWy - fogExtra.y, 0.0 ) * fogExtra.x );
	fogFactor = min( fogFactor, fogExtra.z );
	vec3 fogDirN = fogW / max( length( fogW ), 1e-4 );
	float fogSun = pow( max( dot( fogDirN, fogSunDir ), 0.0 ), 6.0 );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor + fogSunCol * fogSun, fogFactor );
#endif`;
  Object.assign(THREE.UniformsLib.fog, FOG_U);
  for (const k in THREE.ShaderLib) { const s = THREE.ShaderLib[k]; if (s.uniforms && s.uniforms.fogColor) Object.assign(s.uniforms, FOG_U); }
}

function detectGPU(renderer) {
  try {
    const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch (e) { return ''; }
}

const _c = new THREE.Color();
function lin(hex) { _c.set(hex); return { x: _c.r, y: _c.g, z: _c.b }; }

export function createRenderer(container) {
  patchFog();
  const params = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMappingExposure = 1;
  renderer.info.autoReset = false;
  container.appendChild(renderer.domElement);

  const gpu = detectGPU(renderer);
  const isSoft = /swiftshader|llvmpipe|software/i.test(gpu);
  const isIntel = /intel|mesa dri|iris|uhd|hd graphics/i.test(gpu) && !/nvidia|radeon|amd|geforce|apple/i.test(gpu);
  const isMobile = /mali|adreno|powervr|apple gpu/i.test(gpu) || (matchMedia && matchMedia('(pointer:coarse)').matches);
  let qName = params.get('q') || (isSoft ? 'high' : (isIntel || isMobile) ? 'medium' : 'high');
  if (!QUALITY[qName]) qName = 'high';
  let Q = QUALITY[qName];
  const forcedPR = params.get('pr') ? parseFloat(params.get('pr')) : null;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let pixelRatio = forcedPR || (isSoft ? 1 : Math.min(dpr, Q.prMax));
  // a 1080p+ en GPUs modestas no pasar de 1.0
  if (!forcedPR && (isIntel || isMobile) && innerWidth * dpr >= 1600) pixelRatio = Math.min(pixelRatio, 1.0);
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 2600);

  // ---------------- luces ----------------
  const hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 0.8); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  const SH = 48; // semi-tamaño de la caja de sombras (m)
  const sc = sun.shadow.camera; sc.left = -SH; sc.right = SH; sc.top = SH; sc.bottom = -SH; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
  scene.add(sun); scene.add(sun.target);
  const sunDir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
  const skySunDir = sunDir.clone();

  // ---------------- cielo ----------------
  const sky = createSky(Q.octaves); scene.add(sky.mesh);
  // escena para el IBL: cielo + paneles brillantes (neón) / suelo
  const envScene = new THREE.Scene();
  const envSkyMat = createSkyMaterial({ env: true });
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), envSkyMat); envScene.add(envSky);
  const envExtras = new THREE.Group(); envScene.add(envExtras);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  // ---------------- postproceso ----------------
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio); composer.setSize(innerWidth, innerHeight);
  const renderPass = new RenderPass(scene, camera); composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.3, 0.5, 1.0);
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(Math.max(64, Math.round(w * Q.bloomScale)), Math.max(64, Math.round(h * Q.bloomScale)));
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader); grade.material.defines = { TAPS: Q.taps }; composer.addPass(grade);
  const output = new OutputPass(); composer.addPass(output);
  const smaa = new SMAAPass(innerWidth * pixelRatio, innerHeight * pixelRatio); composer.addPass(smaa);
  const fxaa = new ShaderPass(FXAAShader); composer.addPass(fxaa);
  function applyAA() { smaa.enabled = Q.aa === 'smaa'; fxaa.enabled = Q.aa === 'fxaa'; }
  applyAA();

  let preset = PRESETS.day, time = 0, speedFX = 0, speedTarget = 0;
  const camFwd = new THREE.Vector3(), tmpV = new THREE.Vector3(), sunNDC = new THREE.Vector3();
  const lx = new THREE.Vector3(), ly = new THREE.Vector3();

  function buildEnv(P) {
    // extras para reflejos: en la noche, paneles de neón alrededor; de día, nada (cielo+suelo)
    for (const c of envExtras.children.slice()) { envExtras.remove(c); c.geometry.dispose(); c.material.dispose(); }
    if (P.city) {
      const cols = ['#ff2bd6', '#18f0ff', '#ffb020', '#7a5cff', '#ff2bd6', '#18f0ff', '#ff5a3a', '#30ff9a'];
      // tiras verticales estrechas (no paneles anchos): en el asfalto mojado dan reflejos alargados
      // tipo neón en vez de bloques rectangulares
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2 + 0.2;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9 + (i % 3) * 0.5, 7 + (i % 4) * 2.5),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(cols[i % 8]).multiplyScalar(2.6), side: THREE.DoubleSide, fog: false }));
        m.position.set(Math.cos(a) * 28, 5 + (i % 3) * 2.5, Math.sin(a) * 28); m.lookAt(0, m.position.y, 0); envExtras.add(m);
      }
      // farolas cálidas cenitales
      const top = new THREE.Mesh(new THREE.RingGeometry(18, 22, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a0').multiplyScalar(0.8), side: THREE.DoubleSide }));
      top.rotation.x = Math.PI / 2; top.position.y = 30; envExtras.add(top);
    } else {
      // tira brillante tipo "softbox" para dar un reflejo limpio y nítido en carrocerías
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(40, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(1.2), side: THREE.DoubleSide }));
      strip.position.set(0, 30, 0); strip.rotation.x = Math.PI / 2; strip.rotation.z = 0.6; envExtras.add(strip);
    }
    applySkyPreset(envSkyMat, P, skySunDir, true);
    envSkyMat.uniforms.uTime.value = 7.0;
    // escala de intensidad del entorno: multiplicamos por envI via exposición del cielo de entorno
    const u = envSkyMat.uniforms;
    for (const k of ['uZenith', 'uMid', 'uHorizon', 'uGround', 'uCloudLit', 'uCloudShade', 'uMtnFar', 'uMtnNear', 'uMtnLit', 'uSnow', 'uCityGlow']) u[k].value.multiplyScalar(P.envI);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0.0, 0.1, 200);
    scene.environment = envRT.texture;
  }

  function applyPreset(P) {
    preset = P;
    applySkyPreset(sky.material, P, skySunDir, false);
    sun.color.set(P.sunLight); sun.intensity = P.sunI;
    hemi.color.set(P.hemiSky); hemi.groundColor.set(P.hemiGround); hemi.intensity = P.hemiI;
    scene.fog = new THREE.Fog(P.fogColor || P.horizon, P.fogNear, P.fogFar);
    scene.background = null;
    renderer.setClearColor(P.horizon);
    Object.assign(FOG_U.fogSunDir.value, { x: skySunDir.x, y: skySunDir.y, z: skySunDir.z });
    const fs = lin(P.fogSun); Object.assign(FOG_U.fogSunCol.value, { x: fs.x * P.fogSunAmt, y: fs.y * P.fogSunAmt, z: fs.z * P.fogSunAmt });
    Object.assign(FOG_U.fogExtra.value, { x: P.fogHeight, y: 2.0, z: 1.0 });
    renderer.toneMappingExposure = P.exposure;
    bloom.strength = P.bloom; bloom.radius = P.bloomRadius; bloom.threshold = P.bloomThreshold;
    bloom.highPassUniforms.smoothWidth.value = P.bloomThreshold * 0.5; // rodilla suave: sin parpadeos
    const gu = grade.uniforms;
    gu.uSat.value = P.sat; gu.uContrast.value = P.contrast; gu.uTint.value.set(P.tint); gu.uShadowTint.value.set(P.shadowTint);
    gu.uVig.value = P.vig; gu.uVigColor.value.set(P.vigColor); gu.uSunCol.value.set(P.sunColor);
    buildEnv(P);
  }

  function setQuality(name) {
    if (!QUALITY[name]) return;
    qName = name; Q = QUALITY[name];
    if (sun.shadow.mapSize.x !== Q.shadow) {
      sun.shadow.mapSize.set(Q.shadow, Q.shadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    sky.material.defines.OCT = Q.octaves; sky.material.needsUpdate = true;
    grade.material.defines.TAPS = Q.taps; grade.material.needsUpdate = true;
    applyAA();
    pixelRatio = Math.max(Q.prMin, Math.min(pixelRatio, Q.prMax));
    R.resize();
    if (R.onQuality) R.onQuality(name);
  }

  // ---------------- calidad adaptativa ----------------
  const perf = { last: performance.now(), acc: 0, n: 0, ema: 16.7, fps: 60, goodT: 0, cool: 3, adaptive: !isSoft && !params.get('q') && !forcedPR };
  function adapt(nowMs) {
    const ft = nowMs - perf.last; perf.last = nowMs;
    if (ft <= 0 || ft > 250) return; // pestaña oculta / pausa
    perf.ema += (ft - perf.ema) * 0.05; perf.fps = 1000 / perf.ema;
    perf.acc += ft; perf.n++;
    if (perf.cool > 0) { perf.cool -= ft / 1000; return; }
    if (!perf.adaptive || perf.acc < 1500) return;
    const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
    if (avg > 19.5) { // < ~51 fps → bajar
      perf.goodT = 0;
      if (pixelRatio > Q.prMin + 0.01) { pixelRatio = Math.max(Q.prMin, pixelRatio - (avg > 28 ? 0.3 : 0.15)); R.resize(); perf.cool = 3; }
      else if (qName === 'high') { setQuality('medium'); perf.cool = 2.5; }
      else if (qName === 'medium') { setQuality('low'); perf.cool = 2.5; }
      perf.noRaiseUntil = nowMs + 25000;
    } else if (avg < 17.6) { // va holgado (o limitado por vsync): subir con cautela
      perf.goodT += 1.5;
      if (perf.goodT > 6 && !(perf.noRaiseUntil > nowMs) && !R.racing) { // nunca subir en plena carrera (cada cambio provoca un tirón)
        perf.goodT = 0;
        const cap = Math.min(dpr, Q.prMax);
        if (pixelRatio < cap - 0.01) { pixelRatio = Math.min(cap, pixelRatio + 0.1); R.resize(); perf.cool = 1.5; }
      }
    } else perf.goodT = 0;
  }

  const R = {
    renderer, scene, camera, sun, hemi, sunDir: skySunDir, composer,
    get quality() { return qName; },
    set quality(v) { setQuality(v); },
    setManualQuality(v) { perf.adaptive = false; setQuality(v); },
    racing: false,
    get preset() { return preset; },
    get time() { return time; },
    setTheme(theme) {
      const base = PRESETS[theme.time] || PRESETS.day;
      const P = Object.assign({}, base, theme.art && theme.art.render || {});
      sunDir.set(...theme.sun).normalize();
      skySunDir.copy(sunDir);
      // la luz que proyecta sombras no baja de ~30°: sombras largas pero sin tapar media pista
      const minY = P.lightMinY ?? 0.5;
      if (sunDir.y < minY) { const h = Math.hypot(sunDir.x, sunDir.z) || 1, ch = Math.sqrt(1 - minY * minY); sunDir.set(sunDir.x / h * ch, minY, sunDir.z / h * ch); }
      if (P.skyElev != null) { // luna/sol del cielo a una altura visible, mismo azimut
        const h = Math.hypot(sunDir.x, sunDir.z) || 1;
        skySunDir.set(sunDir.x / h * Math.cos(P.skyElev), Math.sin(P.skyElev), sunDir.z / h * Math.cos(P.skyElev));
      }
      applyPreset(P);
    },
    follow(p) {
      // centrar la caja de sombras algo por delante de la cámara
      camera.getWorldDirection(camFwd); camFwd.y = 0;
      if (camFwd.lengthSq() > 1e-6) camFwd.normalize();
      tmpV.copy(p).addScaledVector(camFwd, SH * 0.45);
      // ajustar a texel en espacio de luz para evitar parpadeo de sombras
      lx.crossVectors(THREE.Object3D.DEFAULT_UP, sunDir).normalize(); ly.crossVectors(sunDir, lx);
      const texel = (2 * SH) / sun.shadow.mapSize.x;
      const cx = Math.round(tmpV.dot(lx) / texel) * texel, cy = Math.round(tmpV.dot(ly) / texel) * texel, cz = tmpV.dot(sunDir);
      tmpV.copy(lx).multiplyScalar(cx).addScaledVector(ly, cy).addScaledVector(sunDir, cz);
      sun.target.position.copy(tmpV);
      sun.position.copy(tmpV).addScaledVector(sunDir, 200);
      sun.target.updateMatrixWorld();
    },
    setSpeedFX(v) { speedTarget = Math.max(0, Math.min(1, v || 0)); },
    render(dt = 1 / 60) {
      const now = performance.now();
      adapt(now);
      renderer.info.reset();
      time += dt;
      speedFX += (speedTarget - speedFX) * Math.min(1, dt * (speedTarget > speedFX ? 6 : 3));
      sky.update(time, camera.position);
      const gu = grade.uniforms;
      gu.uSpeed.value = speedFX; gu.uTime.value = time % 100;
      // destello del sol: posición en pantalla
      if (preset.flare > 0) {
        camera.getWorldDirection(camFwd);
        const facing = camFwd.dot(skySunDir);
        sunNDC.copy(camera.position).addScaledVector(skySunDir, 1000).project(camera);
        const on = facing > 0 && Math.abs(sunNDC.x) < 1.3 && Math.abs(sunNDC.y) < 1.3;
        const edge = on ? Math.max(0, 1 - Math.max(Math.abs(sunNDC.x), Math.abs(sunNDC.y)) / 1.3) : 0;
        gu.uSunUV.value.set(sunNDC.x * 0.5 + 0.5, sunNDC.y * 0.5 + 0.5, preset.flare * edge * Math.min(1, facing * 2));
      } else gu.uSunUV.value.z = 0;
      composer.render(dt);
    },
    resize() {
      const w = innerWidth, h = innerHeight;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h);
      composer.setPixelRatio(pixelRatio); composer.setSize(w, h);
      fxaa.material.uniforms.resolution.value.set(1 / (w * pixelRatio), 1 / (h * pixelRatio));
      grade.uniforms.uRes.value.set(w * pixelRatio, h * pixelRatio);
    },
    stats() { const i = renderer.info.render; return { fps: +perf.fps.toFixed(1), pixelRatio, quality: qName, gpu, calls: i.calls, tris: i.triangles }; },
  };
  addEventListener('resize', () => R.resize());
  R.resize();
  window.__R = R;
  return R;
}
