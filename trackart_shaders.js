// =====================================================================
// trackart_shaders.js — MATERIALES DE PISTA (propiedad: especialista de pista)
// Uso interno de trackArt.js: materiales PBR de three con inyección de shader
// (onBeforeCompile) para pintura, juntas, derrapes, charcos, escarcha, arena, neón…
//   roadMaterial(T, theme, key, tex, U)   U = uniforms compartidos { uTime }
//   groundMaterial(theme, key, tex, U)
//   padMaterial(U), rampMaterial(U, key), neonWallMaterial(U)
// =====================================================================
import * as THREE from 'three';

const THEME_DEF = { valle: 'TH_VALLE', dunas: 'TH_DUNAS', pico: 'TH_PICO', neon: 'TH_NEON' };

function inject(mat, uniforms, defs, vHead, vBody, fHead, fChunks) {
  mat.defines = Object.assign(mat.defines || {}, defs);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = vHead + '\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vBody);
    sh.fragmentShader = fHead + '\n' + sh.fragmentShader;
    for (const [k, code] of Object.entries(fChunks)) sh.fragmentShader = sh.fragmentShader.replace(`#include <${k}>`, `#include <${k}>\n${code}`);
  };
  mat.customProgramCacheKey = () => JSON.stringify(defs) + (vBody.length + fHead.length);
  return mat;
}

// ------------------------------------------------------------------ CALZADA
export function roadMaterial(T, theme, key, tex, U) {
  const A = tex.asphalt;
  for (const t of [A.map, A.normal, A.rough]) t.repeat.set(0.25, 0.25);
  const rough = { valle: 0.95, dunas: 1.0, pico: 0.55, neon: 0.55 }[key];
  const mat = new THREE.MeshStandardMaterial({
    map: A.map, normalMap: A.normal, roughnessMap: A.rough, roughness: rough, metalness: 0,
    normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: { valle: 0.7, dunas: 0.7, pico: 0.7, neon: 1.3 }[key],
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const slots = []; for (let s = 0; s < 8; s++) { const g = T.gridSlot(s); slots.push(new THREE.Vector2(-(T.N - g.i) * T.len / T.N, g.lat)); }
  const col = (c) => new THREE.Color(c);
  const uni = {
    uHW: { value: T.hw }, uLen: { value: T.len }, uTime: U.uTime, uNoise: { value: tex.noise }, uSkid: { value: tex.skid },
    uGround: { value: tex.ground.map }, uGScale: { value: tex.ground.scale },
    uSlots: { value: slots },
    uPaint: { value: col({ valle: '#ffffff', dunas: '#fff4dc', pico: '#ffffff', neon: '#b8f8ff' }[key]) },
    uEdgeCol: { value: col({ valle: '#6b5a44', dunas: '#d8b884', pico: '#dfe9f7', neon: '#0a0812' }[key]) },
    uNeonA: { value: col(theme.curb[0]) }, uNeonB: { value: col(theme.curb[1]) },
    uWarm: { value: col({ valle: '#fff2e2', dunas: '#fff0dc', pico: '#f2f6ff', neon: '#ffffff' }[key]) },
  };
  const vHead = 'attribute float aCurv; varying vec2 vRd; varying float vCurv;';
  const vBody = 'vRd = uv; vCurv = aCurv;';
  const fHead = `uniform float uHW, uLen, uTime, uGScale; uniform sampler2D uNoise, uSkid, uGround; uniform vec2 uSlots[8];
uniform vec3 uPaint, uEdgeCol, uNeonA, uNeonB, uWarm; varying vec2 vRd; varying float vCurv;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }`;
  const mapC = `
  float lat = vRd.x, al = vRd.y, alat = abs(lat);
  float aw = al > uLen*0.5 ? al - uLen : al;
  vec3 nM = texture2D(uNoise, vRd*vec2(0.031, 0.0071)).rgb;
  vec3 nS = texture2D(uNoise, vRd*vec2(0.12, 0.05)).rgb;
  vec3 nF = texture2D(uNoise, vRd*0.55).rgb;
  float flatN = 0.0, rMul = 1.0, rSet = -1.0; vec3 rdEmis = vec3(0.0);
  // variación de tono a gran escala
  diffuseColor.rgb *= 0.86 + 0.28*nM.r + 0.14*(nS.g-0.5);
  // trazada pulida (más oscura y lisa por el paso de ruedas)
  float wear = 1.0 - smoothstep(0.0, uHW*0.5, abs(lat + (nM.g-0.5)*7.0 - clamp(vCurv*180.0, -1.0, 1.0)*uHW*0.35));
  diffuseColor.rgb *= 1.0 - wear*0.09; rMul -= wear*0.12;
  // parches de reasfaltado
  #if defined(TH_VALLE) || defined(TH_DUNAS) || defined(TH_PICO)
  // parches de reasfaltado: rectángulos de tamaño variable, unos más oscuros (nuevos) y otros más claros (gastados)
  for (int pk = 0; pk < 2; pk++) {
    float cw = pk == 0 ? 5.5 : 3.2, cl = pk == 0 ? 14.0 : 7.0;
    vec2 q = vec2((lat + uHW) / cw, al / cl + float(pk) * 0.37); vec2 cid = floor(q); float hc = h21(cid + float(pk) * 13.1);
    if (hc > (pk == 0 ? 0.8 : 0.86)) { vec2 f = fract(q); float e = min(min(f.x,1.0-f.x)*cw, min(f.y,1.0-f.y)*cl);
      float inP = smoothstep(0.35 + 0.3*nF.r, 0.45 + 0.3*nF.r, e);
      float tone = hc > 0.93 ? 1.12 + 0.06*nS.r : 0.8 + 0.08*nS.g;
      diffuseColor.rgb *= mix(1.0, tone, inP);
      diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 0.08, abs(e - 0.4 - 0.3*nF.r))) * 0.28; rMul -= inP*0.08; } }
  #endif
  // marcas de goma oscuras en la trazada de las curvas (pares de rodadas, más densas en el vértice)
  { float cA = smoothstep(0.004, 0.014, abs(vCurv));
    float cl = clamp(vCurv*180.0, -1.0, 1.0)*uHW*0.42 + (nM.r - 0.5)*3.0;
    float rl = lat - cl;
    float tr = (1.0 - smoothstep(0.18, 0.5, abs(abs(rl) - 0.8))) + (1.0 - smoothstep(0.2, 0.6, abs(abs(rl - 1.7) - 0.8)))*0.6;
    float streak = smoothstep(0.35, 0.75, texture2D(uNoise, vec2(lat*0.21, al*0.0035)).g);
    float rub = clamp(tr, 0.0, 1.0) * streak * cA;
    #ifdef TH_PICO
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*0.7, rub*0.6);
    #else
    diffuseColor.rgb *= 1.0 - rub*0.42;
    #endif
    rMul -= rub*0.12; }
  diffuseColor.rgb *= uWarm;
  // marcas de derrape (más en curvas y en la salida)
  float sk = texture2D(uSkid, vec2(lat/(2.0*uHW) + 0.5, al/64.0)).r;
  float skA = clamp(abs(vCurv)*80.0 - 0.3, 0.0, 1.0) * smoothstep(0.25, 0.6, nM.b);
  skA = max(skA, (1.0 - smoothstep(0.0, 26.0, abs(aw + 6.0)))*0.9);
  #ifdef TH_PICO
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*0.72 + vec3(0.0,0.02,0.06), sk*skA*0.8);
  #else
  diffuseColor.rgb *= 1.0 - sk*skA*0.55;
  #endif
  rMul -= sk*skA*0.15;
  // juntas transversales con sellado irregular
  float jf = fract(al/22.0); float jd = min(jf, 1.0-jf)*22.0 + (nF.r-0.5)*0.06;
  float joint = 1.0 - smoothstep(0.025, 0.06, jd);
  float jf2 = abs(lat - (nS.r-0.5)*0.3); float joint2 = (1.0 - smoothstep(0.02, 0.05, jf2)) * step(0.45, nM.g);
  diffuseColor.rgb *= 1.0 - max(joint, joint2)*0.35;
  // borde de calzada: suciedad / polvo
  float edgeD = smoothstep(uHW-2.4, uHW-0.2, alat + (nS.b-0.5)*1.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, uEdgeCol, edgeD*0.35);
  // ---- tema
  #ifdef TH_DUNAS
  { float sm1 = smoothstep(uHW-3.2, uHW-0.6, alat + (nM.g-0.5)*4.0 + (nF.b-0.5)*1.2);
    float streak = smoothstep(0.62, 0.78, texture2D(uNoise, vec2(lat*0.035 + al*0.012, al*0.0045)).g) * 0.8;
    float sand = clamp(max(sm1, streak*smoothstep(0.3,0.7,nF.g)), 0.0, 1.0);
    vec3 sc = texture2D(uGround, vRd/uGScale).rgb * 1.05;
    diffuseColor.rgb = mix(diffuseColor.rgb, sc, sand); rSet = mix(rSet, 1.0, sand); flatN = sand*0.7; }
  #endif
  #ifdef TH_PICO
  // placas de hielo: pocas, pequeñas y alargadas (hielo translúcido oscuro que refleja el cielo)
  float iceS = texture2D(uNoise, vec2(lat*0.11 + nM.r*0.3, al*0.021)).b;
  float iceP = smoothstep(0.74, 0.79, iceS*0.72 + nS.g*0.28) * (1.0 - smoothstep(uHW-2.5, uHW-1.2, alat));
  float iceRim = iceP * (1.0 - smoothstep(0.0, 0.35, iceP)) ;
  // escarcha: grano fino y tenue, más cerca de los bordes
  float frost = smoothstep(0.62, 0.9, nF.g*0.7 + nS.r*0.3) * (0.25 + 0.75*smoothstep(uHW*0.45, uHW, alat));
  // nieve acumulada sólo junto al borde: transición mullida (ruido fino) + lenguas que entran hacia dentro
  float drift = smoothstep(0.55, 0.85, nM.g*0.6 + nS.b*0.4) * 1.6;
  float edgeN = alat + (nS.g-0.5)*0.9 + (nF.b-0.5)*0.45 + drift;
  float snowE = smoothstep(uHW-1.9, uHW-1.1, edgeN);
  float dust = smoothstep(uHW-4.0, uHW-1.6, edgeN) * (1.0 - snowE) * smoothstep(0.35, 0.75, nF.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.55,0.68,0.85), iceP*0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9,0.95,1.0), iceRim*0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86,0.92,1.0), frost*0.22 + dust*0.45);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96,0.98,1.0), snowE);
  rSet = mix(0.6, 0.05, iceP); rSet = mix(rSet, 0.85, max(dust*0.8, snowE)); flatN = max(iceP*0.9, snowE*0.5);
  // destellos de la nieve dependientes de la vista
  { vec2 gc = floor(vRd*vec2(9.0, 9.0)); vec3 vd = normalize(vViewPosition);
    float g = h21(gc + floor(vd.xz*18.0 + vd.y*7.0));
    float glint = step(0.93, g) * (1.0 - smoothstep(0.05, 0.25, length(fract(vRd*9.0) - 0.5)));
    rdEmis += vec3(0.8, 0.9, 1.0) * glint * max(snowE, dust) * 1.6; }
  #endif
  #ifdef TH_NEON
  float pud = smoothstep(0.5, 0.68, nM.g*0.62 + nS.b*0.26 + nF.r*0.12);
  diffuseColor.rgb *= 1.0 - pud*0.5; rSet = mix(0.16, 0.07, pud); flatN = pud*0.85;
  #endif
  #ifdef TH_VALLE
  float pud = smoothstep(0.80, 0.84, nM.b*0.85 + nS.g*0.15) * (1.0 - edgeD);
  diffuseColor.rgb *= 1.0 - pud*0.35; rSet = mix(-1.0, 0.05, pud); flatN = pud;
  #endif
  // ---- pintura: líneas laterales, parrilla
  float aa = fwidth(lat)*0.8 + 0.01;
  float lc = uHW - 1.35;
  float line = 1.0 - smoothstep(0.17 - aa, 0.17 + aa, abs(alat - lc));
  float grid = 0.0;
  for (int k = 0; k < 8; k++) { vec2 sl = uSlots[k]; float da = aw - sl.x, dl = lat - sl.y;
    float bar = (1.0 - smoothstep(0.14, 0.14+aa, abs(da - 1.6))) * step(abs(dl), 1.5);
    float tick = (1.0 - smoothstep(0.14, 0.14+aa, abs(abs(dl) - 1.36))) * step(abs(da - 0.9), 0.8);
    grid = max(grid, max(bar, tick)); }
  float paintW = 0.72 + 0.28*smoothstep(0.3, 0.55, nF.g*0.7 + nS.r*0.3);
  float paint = max(line, grid);
  #ifdef TH_NEON
  float dash = (1.0 - smoothstep(0.12, 0.12+aa, alat)) * step(fract(al/10.0), 0.42);
  paint = max(paint, dash);
  float pulse = 0.8 + 0.8*pow(0.5 + 0.5*sin(al*0.12 - uTime*7.0), 10.0);
  vec3 nc = mix(uNeonA, uNeonB, step(0.0, lat)); nc = mix(nc, vec3(0.85,0.75,1.0), dash);
  rdEmis += nc * paint * 1.05 * pulse;
  // reflejo falso del neón de los muros en charcos / asfalto mojado
  rdEmis += mix(uNeonA, uNeonB, step(0.0, lat)) * pud * pow(smoothstep(uHW*0.25, uHW+1.0, alat), 2.0) * (0.18 + 0.12*sin(al*0.7));
  diffuseColor.rgb = mix(diffuseColor.rgb, nc*0.6, paint);
  #else
  diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, paint*paintW);
  rSet = mix(rSet, 0.55, paint);
  #endif
  flatN = max(flatN, paint*0.8);
  // línea de meta a cuadros
  float chk = step(abs(aw), 1.5) * step(alat, uHW);
  float cq = mod(floor((lat+uHW)/0.75) + floor((aw+1.5)/0.75), 2.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, cq > 0.5 ? vec3(0.92) : vec3(0.035), chk);
  float wl = (1.0 - smoothstep(0.12, 0.12+aa, abs(abs(aw) - 1.62))) * step(alat, uHW);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), wl);
  flatN = max(flatN, chk*0.8);
  #ifdef TH_NEON
  rdEmis += vec3(0.6) * chk * (cq > 0.5 ? 1.0 : 0.0) * 0.3;
  #endif
  `;
  const roughC = `roughnessFactor *= clamp(rMul, 0.3, 1.0); if (rSet >= 0.0) roughnessFactor = mix(roughnessFactor, rSet, 0.85);`;
  const normC = `normal = normalize(mix(normal, nonPerturbedNormal, clamp(flatN, 0.0, 1.0)));`;
  const emisC = `totalEmissiveRadiance += rdEmis;`;
  return inject(mat, uni, { [THEME_DEF[key]]: '' }, vHead, vBody, fHead,
    { map_fragment: mapC, roughnessmap_fragment: roughC, normal_fragment_maps: normC, emissivemap_fragment: emisC });
}

// ------------------------------------------------------------------ SUELO (fuera de pista + terreno)
export function groundMaterial(theme, key, tex, U) {
  const G = tex.ground;
  const mat = new THREE.MeshStandardMaterial({ map: G.map, normalMap: G.normal, roughnessMap: G.rough, roughness: 1, metalness: 0, vertexColors: true,
    normalScale: new THREE.Vector2(1, 1) });
  if (G.emis) { mat.emissiveMap = G.emis; mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = 0.45; }
  const c = (x) => new THREE.Color(x);
  const tints = {
    valle: ['#d8f0b0', '#8ccf5a', '#7a5c3c'], dunas: ['#fff4dc', '#f0d6a4', '#c9a06a'],
    pico: ['#ffffff', '#c9dcff', '#b9cde8'], neon: ['#ffffff', '#c8b8ff', '#1a1430'],
  }[key];
  const uni = { uNoise: { value: tex.noise }, uTA: { value: c(tints[0]) }, uTB: { value: c(tints[1]) }, uEdgeC: { value: c(tints[2]) }, uTime: U.uTime };
  const vHead = 'attribute vec2 aMisc; varying vec2 vMisc; varying vec2 vWXZ;';
  const vBody = 'vMisc = aMisc; vWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;';
  const fHead = 'uniform sampler2D uNoise; uniform vec3 uTA, uTB, uEdgeC; uniform float uTime; varying vec2 vMisc; varying vec2 vWXZ;';
  const mapC = `
  vec3 gM = texture2D(uNoise, vWXZ/173.0).rgb; vec3 gS = texture2D(uNoise, vWXZ/31.0).rgb; vec3 gF = texture2D(uNoise, vWXZ/5.3).rgb;
  diffuseColor.rgb *= mix(uTB, uTA, smoothstep(0.25, 0.75, gM.r*0.7 + gS.g*0.3)) * (0.88 + 0.24*gS.b);
  #ifdef TH_VALLE
  { float sx = dot(vWXZ, vec2(0.7071, 0.7071))*0.42; float sw = fwidth(sx);
    float st = clamp(sin(sx) / max(sw*1.5, 0.05), -1.0, 1.0) * (1.0 - smoothstep(0.6, 1.4, sw));
    diffuseColor.rgb *= 1.0 + 0.05*st; }
  #endif
  float eM = smoothstep(0.4, 0.62, vMisc.x + (gF.b - 0.5)*0.55 + (gS.r-0.5)*0.35);
  vec3 ec = uEdgeC * (0.85 + 0.3*gF.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, ec, eM);
  float gFlat = eM*0.4;
  `;
  const normC = `normal = normalize(mix(normal, nonPerturbedNormal, gFlat));`;
  const emisC = key === 'neon' ? `totalEmissiveRadiance *= vMisc.y * (0.55 + 0.45*sin(uTime*1.5 + vWXZ.x*0.05 + vWXZ.y*0.03));` : '';
  return inject(mat, uni, { [THEME_DEF[key]]: '' }, vHead, vBody, fHead, { map_fragment: mapC, normal_fragment_maps: normC, emissivemap_fragment: emisC });
}

// ------------------------------------------------------------------ PLACAS TURBO
// uv.x ∈ [-1,1] a lo ancho, uv.y = metros hacia delante (0..L)
// Fondo azul noche casi negro, chevrons ámbar/blanco MUY emisivos (por encima de cualquier umbral de
// bloom, incluso el 2.6 del anochecer) que avanzan, franjas laterales cian con pulso.
export function padMaterial(U, L, key = 'valle') {
  const mat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.25, metalness: 0.2, envMapIntensity: 0.6, emissive: 0xffffff, emissiveIntensity: 1,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  // color de chevron (A=borde, B=núcleo) y de franja lateral por tema
  const PC = { valle: [[1, 0.55, 0.04], [1, 0.86, 0.32], [0.1, 0.85, 1]], dunas: [[1, 0.34, 0.02], [1, 0.7, 0.2], [0.15, 1, 0.75]],
    pico: [[0.05, 0.6, 1], [0.7, 0.95, 1], [1, 0.6, 0.15]], neon: [[1, 0.1, 0.8], [1, 0.6, 0.95], [0.1, 0.95, 1]] }[key] || [[1, 0.55, 0.04], [1, 0.86, 0.32], [0.1, 0.85, 1]];
  const uni = { uTime: U.uTime, uL: { value: L }, uPA: { value: new THREE.Vector3(...PC[0]) }, uPB: { value: new THREE.Vector3(...PC[1]) }, uPC: { value: new THREE.Vector3(...PC[2]) } };
  const fHead = 'uniform float uTime, uL; uniform vec3 uPA, uPB, uPC; varying vec2 vPd;';
  const mapC = `
  float px = vPd.x, py = vPd.y; float ax = abs(px);
  float aa = fwidth(py) * 1.2 + 0.01;
  float side = smoothstep(0.80, 0.80 + aa*0.4, ax);                 // franja lateral de luz
  float endz = 1.0 - smoothstep(0.18, 0.18 + aa, min(py, uL - py));  // remates delantero/trasero
  float d = py - ax * 1.25;
  float ph = d / 1.6 - uTime * 3.4;
  float ch = fract(ph);
  float arrow = smoothstep(0.0, aa*0.6, ch) * (1.0 - smoothstep(0.34, 0.34 + aa*0.6, ch));
  float core = smoothstep(0.06, 0.12, ch) * (1.0 - smoothstep(0.22, 0.28, ch));
  float inner = (1.0 - side) * (1.0 - endz);
  arrow *= inner;
  float fadeIn = 0.55 + 0.45 * smoothstep(0.0, uL, py);
  // estela tenue detrás de cada chevron (da sensación de movimiento)
  float trail = (1.0 - smoothstep(0.34, 0.95, ch)) * step(0.34, ch) * inner;
  vec3 amber = uPA, gold = uPB, cyan = uPC;
  vec3 base = vec3(0.015, 0.03, 0.07) + cyan * 0.05 * (1.0 - side);
  vec3 col = base;
  col = mix(col, amber * 0.5, trail * 0.35);
  col = mix(col, mix(amber, gold, core), arrow);
  float pulse = 0.65 + 0.35 * sin(uTime * 9.0 - py * 1.4);
  col = mix(col, cyan, side * (1.0 - endz));
  col = mix(col, vec3(0.6, 0.62, 0.68), endz);
  diffuseColor.rgb = col;
  vec3 padEmis = (mix(amber, gold * 1.2, core) * arrow * 5.0 + amber * trail * 0.45) * fadeIn
               + cyan * side * (1.0 - endz) * 3.2 * pulse;
  `;
  return inject(mat, uni, { PADM: '' }, 'varying vec2 vPd;', 'vPd = uv;', fHead,
    { map_fragment: mapC, emissivemap_fragment: 'totalEmissiveRadiance = padEmis;' });
}

// ------------------------------------------------------------------ RAMPAS
// uv.x = lat (m), uv.y = metros desde el inicio de la rampa (<0 → cara frontal vertical)
// Acabado temático: tablones (valle), sillares de arenisca (dunas), hielo con escarcha (pico),
// chapa con tiras LED (neón). Carril central de chevrons emisivos, labio y cantos luminosos.
export function rampMaterial(U, edge, L, key = 'valle') {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.1, envMapIntensity: 0.6, emissive: 0xffffff, emissiveIntensity: 1,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const glowC = { valle: [1.0, 0.62, 0.08], dunas: [0.1, 0.95, 0.85], pico: [0.25, 0.8, 1.0], neon: [1.0, 0.17, 0.85] }[key];
  const glow2 = { valle: [1.0, 0.9, 0.4], dunas: [1.0, 0.75, 0.3], pico: [0.9, 0.97, 1.0], neon: [0.1, 0.94, 1.0] }[key];
  const uni = { uTime: U.uTime, uEdge: { value: edge }, uRL: { value: L }, uG1: { value: new THREE.Vector3(...glowC) }, uG2: { value: new THREE.Vector3(...glow2) } };
  const fHead = `uniform float uTime, uEdge, uRL; uniform vec3 uG1, uG2; varying vec2 vRp;
  float rh1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float rvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(rh1(i), rh1(i+vec2(1,0)), f.x), mix(rh1(i+vec2(0,1)), rh1(i+vec2(1,1)), f.x), f.y); }`;
  const mapC = `
  float rx = vRp.x, ry = vRp.y, ax = abs(rx); vec3 col; vec3 rEm = vec3(0.0); float rRough = 0.5, rMetal = 0.1;
  float aa = fwidth(ry) + fwidth(rx) + 0.004;
  float side = smoothstep(uEdge - 0.05, uEdge + 0.05, ax);   // faldón lateral inclinado
  float u = ry / uRL;
  if (ry < 0.0) { // cara frontal (caída): estructura temática + franja de peligro arriba
    float yy = -ry;
    #if defined(RT_VALLE)
      float bm = step(0.5, fract(rx / 1.6)); col = mix(vec3(0.36, 0.22, 0.11), vec3(0.45, 0.29, 0.15), bm) * (0.8 + 0.3*rvn(vec2(rx*0.5, yy*6.0)));
    #elif defined(RT_DUNAS)
      vec2 bq = vec2(rx / 1.4 + step(0.5, fract(yy / 1.2)) * 0.5, yy / 0.6); vec2 bf = fract(bq);
      col = vec3(0.78, 0.52, 0.30) * (0.85 + 0.2*rh1(floor(bq))) * (0.7 + 0.3*smoothstep(0.0, 0.08, min(min(bf.x, 1.0-bf.x), min(bf.y, 1.0-bf.y))));
    #elif defined(RT_PICO)
      col = mix(vec3(0.55, 0.75, 0.95), vec3(0.85, 0.95, 1.0), rvn(vec2(rx*0.8, yy*3.0))); rRough = 0.15;
    #else
      col = vec3(0.07, 0.07, 0.11) * (0.8 + 0.4*step(0.5, fract(rx / 0.8))); rMetal = 0.7; rRough = 0.3;
      rEm += uG2 * 2.2 * (1.0 - smoothstep(0.03, 0.06, abs(fract(rx / 2.0) - 0.5)));
    #endif
    float hz = step(0.5, fract((rx + yy) / 0.9)) * (1.0 - smoothstep(0.32, 0.36, yy));
    col = mix(col, mix(vec3(0.04), vec3(1.0, 0.78, 0.08), hz), 1.0 - smoothstep(0.32, 0.36, yy));
    rEm += vec3(1.0, 0.7, 0.1) * hz * 0.8;
  } else {
    // ---- material base temático
    #if defined(RT_VALLE)
      float pid = floor(ry / 0.42); float pf = fract(ry / 0.42);
      float ph = rh1(vec2(pid, floor((rx + rh1(vec2(pid, 3.0))*3.0) / 3.0)));
      float grain = rvn(vec2(rx * 1.5 + pid * 7.0, pf * 2.0 + pid)) * 0.5 + rvn(vec2(rx * 6.0, ry * 30.0)) * 0.5;
      col = mix(vec3(0.55, 0.34, 0.17), vec3(0.78, 0.55, 0.30), ph * 0.6 + grain * 0.4);
      col *= 1.0 - (1.0 - smoothstep(0.0, 0.07, min(pf, 1.0 - pf))) * 0.6;          // juntas
      float nail = 1.0 - smoothstep(0.03, 0.05, length(vec2(fract(rx / 1.5) - 0.5, (pf - 0.5) * 0.42) * vec2(1.5, 1.0)));
      col = mix(col, vec3(0.25), nail * 0.7); rRough = 0.75;
      vec3 sideC = mix(vec3(0.92, 0.92, 0.9), vec3(0.85, 0.12, 0.1), step(0.5, fract((ry - ax) / 1.0)));
    #elif defined(RT_DUNAS)
      vec2 bq = vec2(rx / 1.6 + step(0.5, fract(ry / 1.8)) * 0.5, ry / 0.9); vec2 bf = fract(bq);
      float bh = rh1(floor(bq));
      float groove = smoothstep(0.0, 0.06, min(min(bf.x, 1.0-bf.x)*1.6, min(bf.y, 1.0-bf.y)*0.9));
      col = mix(vec3(0.80, 0.55, 0.32), vec3(0.95, 0.76, 0.50), bh * 0.7 + rvn(vec2(rx*3.0, ry*3.0)) * 0.3) * (0.62 + 0.38 * groove);
      rRough = 0.85;
      vec3 sideC = mix(vec3(0.62, 0.36, 0.2), vec3(0.85, 0.6, 0.35), step(0.5, fract((ry - ax) / 1.2)));
    #elif defined(RT_PICO)
      float fr = rvn(vec2(rx * 1.2, ry * 0.8)) * 0.6 + rvn(vec2(rx * 5.0, ry * 4.0)) * 0.4;
      col = mix(vec3(0.42, 0.66, 0.92), vec3(0.86, 0.95, 1.0), smoothstep(0.35, 0.8, fr));
      float crack = 1.0 - smoothstep(0.0, 0.03, abs(rvn(vec2(rx * 0.7, ry * 0.7)) - 0.5));
      col = mix(col, vec3(1.0), crack * 0.5); rRough = mix(0.08, 0.5, smoothstep(0.5, 0.85, fr)); rMetal = 0.15;
      vec3 sideC = mix(vec3(0.85, 0.9, 1.0), vec3(0.15, 0.35, 0.85), step(0.5, fract((ry - ax) / 1.0)));
    #else
      vec2 pq = vec2(rx / 2.0, ry / 1.5); vec2 pf2 = fract(pq);
      col = vec3(0.09, 0.09, 0.14) * (0.85 + 0.3 * rh1(floor(pq)));
      col *= 0.75 + 0.25 * smoothstep(0.0, 0.03, min(min(pf2.x, 1.0-pf2.x), min(pf2.y, 1.0-pf2.y)));
      float riv = 1.0 - smoothstep(0.03, 0.05, length((pf2 - 0.08) * vec2(2.0, 1.5)));
      col += riv * 0.12; rMetal = 0.75; rRough = 0.28;
      vec3 sideC = vec3(0.05, 0.05, 0.08);
      rEm += uG2 * 2.5 * (1.0 - smoothstep(0.04, 0.08, abs(fract(ry / 1.5) - 0.5) * 1.5)) * side;
    #endif
    // ---- carril central de chevrons emisivos animados
    float lane = 1.0 - smoothstep(uEdge * 0.62, uEdge * 0.62 + 0.15, ax);
    float d = ry - ax * 0.9; float ch = fract(d / 2.2 - uTime * 1.6);
    #if defined(RT_DUNAS)
      // cadena de rombos tallados (glifo del desierto) que avanzan
      float dq = fract(ry / 2.0 - uTime * 0.8) - 0.5; float dm = abs(dq) * 2.0 * 1.8 + ax / max(uEdge * 0.5, 0.1);
      float chev = (1.0 - smoothstep(0.62, 0.68, dm)) * smoothstep(0.32, 0.38, dm) * lane + (1.0 - smoothstep(0.16, 0.22, dm)) * lane;
    #elif defined(RT_PICO)
      // flechas dobles finas de cristal (contorno), como escarcha grabada
      float c1 = abs(ch - 0.18), c2 = abs(ch - 0.4);
      float chev = ((1.0 - smoothstep(0.035, 0.06, c1)) + (1.0 - smoothstep(0.025, 0.045, c2)) * 0.8) * lane;
    #elif defined(RT_NEON)
      // chevrons de matriz de LEDs (puntos)
      vec2 dg = fract(vec2(rx, ry) / 0.32) - 0.5; float dot0 = 1.0 - smoothstep(0.22, 0.3, length(dg));
      float chev = smoothstep(0.0, 0.05, ch) * (1.0 - smoothstep(0.42, 0.48, ch)) * lane * dot0;
    #else
      // flechas pintadas con borde blanco (tablero de feria)
      float chev = smoothstep(0.0, 0.05, ch) * (1.0 - smoothstep(0.30, 0.36, ch)) * lane;
      float chevB = (smoothstep(0.36, 0.38, ch) * (1.0 - smoothstep(0.42, 0.44, ch))) * lane;
      col = mix(col, vec3(0.95), chevB);
    #endif
    float laneEdge = (1.0 - smoothstep(0.05, 0.1 + aa, abs(ax - uEdge * 0.62 - 0.07))) * (1.0 - side);
    col = mix(col, uG1 * 0.9 + 0.1, chev);
    col = mix(col, uG2, laneEdge);
    // ---- labio superior (borde de despegue) y cantos laterales luminosos
    float lip = smoothstep(uRL - 0.55, uRL - 0.45, ry);
    float rim = (1.0 - smoothstep(0.06, 0.12 + aa, abs(ax - uEdge)));
    col = mix(col, sideC, side);
    col = mix(col, uG2, max(lip, rim));
    float pulse = 0.75 + 0.25 * sin(uTime * 8.0 - ry * 0.8);
    rEm += uG1 * chev * 3.2 * (0.55 + 0.45 * u) + uG2 * (lip * 3.5 + rim * 2.2 + laneEdge * 1.6) * pulse;
  }
  diffuseColor.rgb = col;
  `;
  const def = { valle: 'RT_VALLE', dunas: 'RT_DUNAS', pico: 'RT_PICO', neon: 'RT_NEON' }[key] || 'RT_VALLE';
  return inject(mat, uni, { RAMPM: '', [def]: '' }, 'varying vec2 vRp;', 'vRp = uv;', fHead,
    { map_fragment: mapC, roughnessmap_fragment: 'roughnessFactor = rRough;', metalnessmap_fragment: 'metalnessFactor = rMetal;', emissivemap_fragment: 'totalEmissiveRadiance = rEm;' });
}

// ------------------------------------------------------------------ MURO NEÓN (franjas animadas)
// uv.x = metros a lo largo, uv.y = altura (m); aMisc.x = 1 en la cara interior; color = color neón
export function neonWallMaterial(U, envMap) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x241a3e, roughness: 0.28, metalness: 0.7, emissive: 0xffffff, vertexColors: false, envMapIntensity: 1.2 });
  const uni = { uTime: U.uTime };
  const vHead = 'attribute vec2 aMisc; attribute vec3 aNeon; varying vec2 vMisc; varying vec2 vWU; varying vec3 vNeon;';
  const vBody = 'vMisc = aMisc; vWU = uv; vNeon = aNeon;';
  const fHead = 'uniform float uTime; varying vec2 vMisc; varying vec2 vWU; varying vec3 vNeon;';
  const mapC = `
  float y = vWU.y, al = vWU.x;
  float inner = vMisc.x;
  float top = (1.0 - smoothstep(0.03, 0.06, abs(y - 1.22))) ;
  float band = step(0.42, y) * step(y, 0.86);
  float cv = fract((al - abs(y - 0.64)*2.2)/2.6 - uTime*1.4);
  float chev = band * smoothstep(0.0, 0.05, cv) * (1.0 - smoothstep(0.38, 0.44, cv));
  float bandEdge = (1.0 - smoothstep(0.015, 0.035, abs(y - 0.4))) + (1.0 - smoothstep(0.015, 0.035, abs(y - 0.88)));
  float seg = step(0.04, fract(al/6.0));
  float glow = (top*1.5 + chev*1.3 + bandEdge*0.9) * inner * seg + vMisc.y*1.1;
  diffuseColor.rgb = mix(diffuseColor.rgb, vNeon*0.5, clamp(glow, 0.0, 1.0));
  vec3 wEm = vNeon * glow;
  `;
  return inject(mat, uni, { NEONW: '' }, vHead, vBody, fHead, { map_fragment: mapC, emissivemap_fragment: 'totalEmissiveRadiance = wEm;' });
}
