// =====================================================================
// config.js — DATOS COMPARTIDOS (propiedad: integrador). No editar sin coordinar.
// Unidades: metros, segundos. Eje Y hacia arriba. Rumbo θ: forward = (sin θ, 0, cos θ).
// =====================================================================
export const LAPS = 3;
export const SAMPLE = 2.0;          // separación entre muestras de la pista (m)
export const GRAVITY = 26;          // m/s² (arcade)
export const BASE_MAX = 30;         // m/s velocidad punta base (150cc, stats medias) ≈ 108 km/h
export const TRACK_SCALE = 1.0;          // escala x,z de los cp (los trazados ya están en metros)

export const CC = [
  { name: '50cc', mul: 0.78, ai: 0.9 },
  { name: '100cc', mul: 0.89, ai: 0.95 },
  { name: '150cc', mul: 1.0, ai: 0.985 },
];

// Pilotos originales (no hay personajes de Nintendo). st = [velocidad, aceleración, manejo, peso] 1..5
export const CHARS = [
  { id: 'lola', name: 'Lola Llamas', body: '#e8402a', accent: '#ffd23f', suit: '#ff8a1f', helmet: '#ffd23f', skin: '#f2b48a', hair: '#7a2a12', st: [3, 3, 3, 3], desc: 'Equilibrada' },
  { id: 'max', name: 'Max Voltio', body: '#2f6fe0', accent: '#ffe14d', suit: '#1d3f8f', helmet: '#f5f5f5', skin: '#e9b08a', hair: '#222222', st: [4, 2, 3, 4], desc: 'Velocidad punta' },
  { id: 'pipa', name: 'Pipa Pistón', body: '#ff6fb5', accent: '#ffffff', suit: '#ffffff', helmet: '#ff2e8a', skin: '#ffd0b0', hair: '#ff9ed1', st: [2, 5, 4, 1], desc: 'Arranque explosivo' },
  { id: 'bruno', name: 'Bruno Bólido', body: '#7a4f2e', accent: '#ffb347', suit: '#d9822b', helmet: '#3a2a1a', skin: '#c98b62', hair: '#3a2210', st: [5, 1, 2, 5], desc: 'Peso pesado' },
  { id: 'nina', name: 'Nina Nébula', body: '#8a3ff0', accent: '#2de2e6', suit: '#2de2e6', helmet: '#d6b3ff', skin: '#f0c8a8', hair: '#3a1a6a', st: [3, 3, 5, 2], desc: 'Manejo de seda' },
  { id: 'coco', name: 'Coco Cactus', body: '#2fae4a', accent: '#f2e14b', suit: '#f2e14b', helmet: '#7be36b', skin: '#a8d870', hair: '#1f6a2a', st: [3, 4, 3, 2], desc: 'Ágil y rápido' },
  { id: 'iker', name: 'Iker Iceberg', body: '#3ccbe8', accent: '#ffffff', suit: '#ffffff', helmet: '#a8eeff', skin: '#f3d2bd', hair: '#e8f6ff', st: [4, 3, 2, 3], desc: 'Frío y veloz' },
  { id: 'sombra', name: 'Sombra', body: '#22252b', accent: '#18d6a3', suit: '#18d6a3', helmet: '#3b3f48', skin: '#8a8fa0', hair: '#111111', st: [4, 2, 3, 4], desc: 'Misterioso' },
];
for (const c of CHARS) {
  c.spd = 0.965 + (c.st[0] - 1) * 0.018;
  c.acc = 0.75 + (c.st[1] - 1) * 0.14;
  c.hand = 0.86 + (c.st[2] - 1) * 0.07;
  c.wt = c.st[3];
}

// Temas visuales. Los módulos de arte (trackArt, props, renderer) leen de aquí y pueden
// AÑADIR campos propios dentro de theme.art (objeto libre para cada especialista).
export const THEMES = {
  valle: { name: 'Valle Verde', time: 'day', sky: ['#3d8be8', '#bfe4ff'], fog: '#cfe8ff', sun: [0.45, 0.8, 0.35], sunColor: '#fff4e0',
    road: '#5d5f66', off: '#5fae3e', outside: '#3f8a2f', curb: ['#ffffff', '#e2262a'], wall: '#d62828', grip: 1.0, art: {} },
  dunas: { name: 'Dunas Doradas', time: 'sunset', sky: ['#ff8a3d', '#ffe3a6'], fog: '#ffd9a0', sun: [-0.6, 0.35, 0.5], sunColor: '#ffd29a',
    road: '#7d6a5c', off: '#e8b96f', outside: '#d99a4d', curb: ['#ffffff', '#ff7b00'], wall: '#b8401c', grip: 0.96, art: {} },
  pico: { name: 'Pico Helado', time: 'dusk', sky: ['#0a1640', '#f2b36a'], fog: '#7f8fb8', sun: [0.3, 0.25, -0.7], sunColor: '#ffd0e0',
    road: '#8ea6c6', off: '#f2f7ff', outside: '#e4eefc', curb: ['#ffffff', '#2f6fe0'], wall: '#3a7ad9', grip: 0.62, art: {} },
  neon: { name: 'Neón City', time: 'night', sky: ['#05010f', '#3a0c58'], fog: '#2a0a45', sun: [0.2, 0.6, 0.3], sunColor: '#9a8cff',
    road: '#26262f', off: '#1e1238', outside: '#0d0a22', curb: ['#18f0ff', '#ff2bd6'], wall: '#ff2bd6', grip: 1.0, art: {} },
};

// Circuitos. cp = puntos de control [x, z, altura] en metros (spline Catmull-Rom cerrada).
// Las coordenadas x,z se multiplican por TRACK_SCALE.
// ramps = [fracción de vuelta, largo m, altura m]; pads = [fracción, lateral m]; boxes = fracciones.
// crests = [fracción, largo m, altura m] lomas suaves en la rasante (despegue + pirueta a alta velocidad).
export const TRACKS = [
  { id: 'valle', name: 'Valle Verde', theme: 'valle', hw: 9, sc: 0.66, seed: 11, music: { root: 60, tempo: 150 },
    cp: [[-170, -210, 0], [40, -215, 0], [175, -200, 2], [235, -140, 5], [240, -50, 9], [200, 10, 13], [130, 15, 15], [90, -50, 15], [30, -80, 13], [-30, -40, 11], [-20, 40, 10],
         [60, 90, 12], [170, 110, 15], [235, 170, 13], [200, 235, 9], [60, 240, 5], [-80, 220, 2], [-160, 140, 0], [-140, 50, 0], [-200, -10, 1], [-255, -90, 1], [-240, -175, 0]],
    ramps: [[0.625, 12, 2.2]], crests: [[0.045, 28, 2.0]], pads: [[0.13, 0], [0.7, 4], [0.775, 12.5, 1]], cuts: [[0.77, 0.81, 13]], boxes: [0.08, 0.36, 0.6, 0.86] },
  { id: 'dunas', name: 'Dunas Doradas', theme: 'dunas', hw: 9, sc: 1, seed: 22, music: { root: 57, tempo: 140 },
    cp: [[-150, -158, 0], [0, -158, 0], [90, -150, 2], [150, -115, 7], [172, -50, 13], [140, 0, 6], [170, 55, 11], [140, 105, 4], [160, 160, 7], [115, 195, 9], [60, 170, 11], [0, 165, 15], [-70, 190, 6], [-150, 185, 2], [-195, 130, 0], [-160, 70, 3], [-180, 10, 8], [-205, -55, 3], [-212, -115, 0], [-190, -150, 0]],
    ramps: [[0.07, 12, 2.0], [0.592, 12, 2.2]], crests: [[0.782, 28, 2.2], [0.82, 26, 1.8]], pads: [[0.24, 0], [0.265, 12.5, 1], [0.7, -4], [0.7, 4]], cuts: [[0.26, 0.295, 13]], boxes: [0.035, 0.34, 0.62, 0.86] },
  { id: 'pico', name: 'Pico Helado', theme: 'pico', hw: 9.5, sc: 0.82, seed: 33, music: { root: 62, tempo: 132 },
    cp: [[-180, -120, 0], [-180, 40, 2], [-150, 105, 5], [-80, 118, 8], [60, 105, 12], [108, 113, 14], [118, 140, 15], [104, 166, 16], [60, 174, 17], [-50, 179, 20], [-90, 188, 21], [-98, 212, 22], [-80, 236, 23], [-40, 242, 24], [80, 238, 28], [170, 210, 26], [200, 140, 22], [205, 40, 16], [190, -60, 10], [200, -130, 6], [150, -180, 3], [20, -172, 1], [-140, -185, 0]],
    ramps: [[0.66, 12, 2.4]], crests: [[0.45, 28, 2.0], [0.815, 28, 2.0]], pads: [[0.225, 12.5, 1], [0.41, 0], [0.86, -4], [0.86, 4]], cuts: [[0.22, 0.255, 13.5]], boxes: [0.08, 0.33, 0.58, 0.8] },
  { id: 'neon', name: 'Neón City', theme: 'neon', hw: 10, sc: 0.93, seed: 44, music: { root: 55, tempo: 160 },
    cp: [[-150, -170, 0], [0, -172, 0], [90, -170, 0], [150, -150, 2], [165, -90, 5], [165, -10, 14], [165, 60, 14], [150, 125, 11], [100, 150, 9], [78, 140, 7], [60, 90, 5], [58, 30, 4], [42, -8, 4], [8, -8, 4], [-10, 30, 4], [-12, 90, 5], [-25, 140, 7], [-60, 155, 9], [-130, 155, 7], [-170, 120, 5], [-155, 60, 4], [-175, 0, 4], [-155, -60, 2], [-180, -130, 0]],
    ramps: [[0.27, 12, 2.0], [0.664, 12, 2.0]], crests: [[0.215, 30, 1.7]], pads: [[0.1, 0], [0.5, 13, 1], [0.86, -5], [0.86, 5]], cuts: [[0.495, 0.535, 14]], boxes: [0.06, 0.36, 0.6, 0.8] },
];

// Objetos. Tablas por posición (1º, 2-3º, 4-6º, 7-8º)
export const ITEM_NAMES = { turbo: 'Turbo', turbo3: 'Triple turbo', bala: 'Bala verde', buscador: 'Buscador', aceite: 'Aceite', escudo: 'Escudo', estrella: 'Supercarga', rayo: 'Rayo' };
export const ITEM_TABLE = [
  [['aceite', 35], ['bala', 35], ['escudo', 22], ['turbo', 8]],
  [['aceite', 20], ['bala', 28], ['buscador', 20], ['escudo', 15], ['turbo', 17]],
  [['bala', 14], ['buscador', 28], ['turbo', 24], ['turbo3', 16], ['escudo', 10], ['estrella', 8]],
  [['buscador', 22], ['turbo3', 30], ['estrella', 26], ['rayo', 10], ['turbo', 12]],
];
export const POINTS = [15, 12, 10, 8, 6, 4, 2, 1];

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapA = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
export const rand = (a, b) => a + Math.random() * (b - a);
export function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function fmtTime(t) { if (!isFinite(t)) return '--:--.---'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3); }
