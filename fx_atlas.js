// =====================================================================
// fx_atlas.js — ATLAS DE SPRITES PROCEDURALES PARA PARTÍCULAS (VFX)
// getAtlas() → THREE.CanvasTexture (1024², rejilla 4x4 de celdas 256px, flipY=false)
// SPR.{GLOW,SPARK,SMOKE,PUFF,STAR4,STAR5,RING,RECT,FLAME,SHARD,SPARKLE,SHOCK,DISK,FLARE,FLAKE,LEAF} (HEX = alias antiguo de LEAF)
// Los sprites son blancos/en escala de grises (se tiñen en el shader); el brillo de la luminancia
// sirve de "núcleo caliente" cuando se multiplican por colores HDR (>1) → bloom.
// =====================================================================
import * as THREE from 'three';

export const SPR = { GLOW: 0, SPARK: 1, SMOKE: 2, PUFF: 3, STAR4: 4, STAR5: 5, RING: 6, RECT: 7, FLAME: 8, SHARD: 9, SPARKLE: 10, SHOCK: 11, DISK: 12, FLARE: 13, FLAKE: 14, LEAF: 15, HEX: 15 };
const C = 256, N = 4;
let tex = null;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function radial(g, cx, cy, r, stops) {
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
}
function starPath(g, cx, cy, n, ro, ri, rot = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, r = i % 2 ? ri : ro; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.closePath();
}

const DRAW = {
  [SPR.GLOW](g) { // brillo radial con núcleo caliente
    radial(g, 128, 128, 126, [[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(255,255,255,0.95)'], [0.3, 'rgba(200,200,200,0.55)'], [0.6, 'rgba(120,120,120,0.16)'], [1, 'rgba(60,60,60,0)']]);
  },
  [SPR.SPARK](g) { // punto de chispa duro (se estira a lo largo de la velocidad)
    radial(g, 128, 128, 126, [[0, 'rgba(255,255,255,1)'], [0.22, 'rgba(255,255,255,1)'], [0.4, 'rgba(210,210,210,0.6)'], [0.7, 'rgba(120,120,120,0.12)'], [1, 'rgba(0,0,0,0)']]);
  },
  [SPR.SMOKE](g) { // humo suave con grumos
    const r = rng(7);
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.28, d = r() * 50, rr = 50 + r() * 40, v = 200 + r() * 55 | 0;
      radial(g, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, rr, [[0, `rgba(${v},${v},${v},0.32)`], [0.6, `rgba(${v},${v},${v},0.12)`], [1, `rgba(${v},${v},${v},0)`]]);
    }
    // máscara radial: el borde de la celda queda a alfa 0 (sin cantos rectos ni poligonales)
    g.globalCompositeOperation = 'destination-in';
    radial(g, 128, 128, 126, [[0, 'rgba(0,0,0,1)'], [0.55, 'rgba(0,0,0,1)'], [1, 'rgba(0,0,0,0)']]);
    g.globalCompositeOperation = 'source-over';
  },
  [SPR.PUFF](g) { // nube cartoon: bolas con sombreado (luz arriba-izq.)
    const r = rng(21), balls = [];
    for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = 20 + r() * 42; balls.push([128 + Math.cos(a) * d, 132 + Math.sin(a) * d * 0.85, 34 + r() * 22]); }
    balls.push([128, 130, 58]);
    // sombra / masa
    for (const [x, y, rr] of balls) radial(g, x, y, rr * 1.08, [[0, 'rgba(170,170,180,1)'], [0.82, 'rgba(165,165,175,1)'], [1, 'rgba(165,165,175,0)']]);
    // luz
    for (const [x, y, rr] of balls) radial(g, x - rr * 0.28, y - rr * 0.32, rr * 0.82, [[0, 'rgba(255,255,255,1)'], [0.6, 'rgba(248,248,250,0.9)'], [1, 'rgba(235,235,240,0)']]);
    // bordes suaves
    g.globalCompositeOperation = 'destination-in';
    radial(g, 128, 128, 127, [[0, 'rgba(0,0,0,1)'], [0.72, 'rgba(0,0,0,1)'], [1, 'rgba(0,0,0,0)']]);
    g.globalCompositeOperation = 'source-over';
  },
  [SPR.STAR4](g) { // destello de 4 puntas con halo
    radial(g, 128, 128, 90, [[0, 'rgba(255,255,255,0.9)'], [0.25, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
    for (const [w, l, a] of [[18, 124, 1], [8, 92, 0.8]]) {
      g.save(); g.translate(128, 128); if (a < 1) g.rotate(Math.PI / 4);
      for (let k = 0; k < 2; k++) {
        const gr = g.createLinearGradient(-l, 0, l, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -w, l, 0); g.quadraticCurveTo(0, w, -l, 0); g.fill(); g.rotate(Math.PI / 2);
      }
      g.restore();
    }
    radial(g, 128, 128, 26, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
  },
  [SPR.STAR5](g) { // estrella cartoon redondeada con brillo
    g.save(); g.shadowColor = 'rgba(255,255,255,0.7)'; g.shadowBlur = 14;
    starPath(g, 128, 134, 5, 110, 50); g.lineJoin = 'round'; g.lineWidth = 26; g.strokeStyle = '#d8d8d8'; g.fillStyle = '#d8d8d8'; g.stroke(); g.fill(); g.restore();
    starPath(g, 122, 126, 5, 70, 30); g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.stroke(); g.fill();
  },
  [SPR.RING](g) { // anillo fino brillante
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 126);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.68, 'rgba(255,255,255,0.0)'); gr.addColorStop(0.8, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.86, 'rgba(255,255,255,1)');
    gr.addColorStop(0.92, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, C, C);
  },
  [SPR.RECT](g) { // confeti: rectángulo redondeado con brillo
    g.fillStyle = '#e6e6e6'; g.beginPath(); g.roundRect(64, 28, 128, 200, 24); g.fill();
    const gr = g.createLinearGradient(64, 0, 192, 0); gr.addColorStop(0, 'rgba(255,255,255,0.0)'); gr.addColorStop(0.35, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.0)');
    g.fillStyle = gr; g.beginPath(); g.roundRect(64, 28, 128, 200, 24); g.fill();
  },
  [SPR.FLAME](g) { // llama: base redonda a la izquierda (u=0), punta a la derecha (u=1)
    const shape = (s, a) => {
      g.beginPath(); g.moveTo(40, 128); g.bezierCurveTo(40, 128 - 70 * s, 120, 128 - 64 * s, 250, 128); g.bezierCurveTo(120, 128 + 64 * s, 40, 128 + 70 * s, 40, 128); g.closePath();
      g.fillStyle = a; g.fill();
    };
    g.filter = 'blur(10px)';
    shape(1.25, 'rgba(110,110,110,0.55)'); shape(0.95, 'rgba(170,170,170,0.85)'); shape(0.62, 'rgba(225,225,225,1)'); shape(0.3, 'rgba(255,255,255,1)');
    g.filter = 'none';
    radial(g, 62, 128, 40, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
  },
  [SPR.SHARD](g) { // fragmento triangular facetado (cristal de caja)
    g.beginPath(); g.moveTo(128, 18); g.lineTo(232, 200); g.lineTo(40, 222); g.closePath(); g.fillStyle = '#b8b8c0'; g.fill();
    g.beginPath(); g.moveTo(128, 18); g.lineTo(150, 150); g.lineTo(40, 222); g.closePath(); g.fillStyle = '#ffffff'; g.fill();
    g.beginPath(); g.moveTo(150, 150); g.lineTo(232, 200); g.lineTo(40, 222); g.closePath(); g.fillStyle = '#8e8e98'; g.fill();
    g.lineWidth = 6; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(128, 18); g.lineTo(232, 200); g.lineTo(40, 222); g.closePath(); g.stroke();
  },
  [SPR.SPARKLE](g) { // destello pequeño y nítido (cruz fina + punto)
    radial(g, 128, 128, 60, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']]);
    g.save(); g.translate(128, 128);
    for (let k = 0; k < 4; k++) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -6); g.lineTo(120, 0); g.lineTo(0, 6); g.closePath(); g.globalAlpha = 0.9; g.fill(); g.rotate(Math.PI / 2); }
    g.restore();
  },
  [SPR.SHOCK](g) { // onda de choque: anillo grueso degradado
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 126);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.05)'); gr.addColorStop(0.82, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.9, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, C, C);
  },
  [SPR.DISK](g) { // disco sólido de borde suave (granos, gotas)
    radial(g, 128, 128, 120, [[0, 'rgba(255,255,255,1)'], [0.7, 'rgba(240,240,240,1)'], [1, 'rgba(220,220,220,0)']]);
    radial(g, 105, 100, 40, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
  },
  [SPR.FLARE](g) { // gran destello: halo + 8 rayos
    radial(g, 128, 128, 126, [[0, 'rgba(255,255,255,1)'], [0.1, 'rgba(255,255,255,0.9)'], [0.3, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']]);
    g.save(); g.translate(128, 128);
    for (let k = 0; k < 8; k++) {
      const l = k % 2 ? 90 : 126, w = k % 2 ? 5 : 9;
      const gr = g.createLinearGradient(0, 0, l, 0); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, -w); g.lineTo(l, 0); g.lineTo(0, w); g.closePath(); g.fill(); g.rotate(Math.PI / 4);
    }
    g.restore();
  },
  [SPR.FLAKE](g) { // copo de nieve suave
    radial(g, 128, 128, 70, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.7)'], [1, 'rgba(255,255,255,0)']]);
    g.save(); g.translate(128, 128); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 10; g.lineCap = 'round';
    for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -100); g.moveTo(0, -60); g.lineTo(-22, -82); g.moveTo(0, -60); g.lineTo(22, -82); g.stroke(); g.rotate(Math.PI / 3); }
    g.restore();
  },
  [SPR.LEAF](g) { // brizna de hierba / hoja (blanco con sombreado: se tiñe con el color de la partícula)
    g.save(); g.translate(128, 128); g.rotate(0.35);
    const blade = (w, h, bend) => { g.beginPath(); g.moveTo(-w, 100); g.quadraticCurveTo(-w * 0.6 + bend * 0.4, 0, bend, -h); g.quadraticCurveTo(w * 0.6 + bend * 0.4, 0, w, 100); g.closePath(); };
    blade(34, 112, 22); const gr = g.createLinearGradient(-34, 0, 34, 0); gr.addColorStop(0, '#d6d6d6'); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(1, '#a8a8a8'); g.fillStyle = gr; g.fill();
    g.beginPath(); g.moveTo(0, 96); g.quadraticCurveTo(8, 0, 20, -100); g.lineWidth = 5; g.strokeStyle = 'rgba(150,150,150,0.8)'; g.stroke();
    g.restore();
  },
};

export function getAtlas() {
  if (tex) return tex;
  const cv = document.createElement('canvas'); cv.width = cv.height = C * N;
  const g = cv.getContext('2d');
  for (let i = 0; i < 16; i++) {
    g.save(); g.translate((i % N) * C, Math.floor(i / N) * C);
    g.beginPath(); g.rect(0, 0, C, C); g.clip();
    // margen de 4px para evitar sangrado entre celdas con mipmaps
    g.translate(4, 4); g.scale((C - 8) / C, (C - 8) / C);
    DRAW[i] && DRAW[i](g);
    g.restore();
  }
  tex = new THREE.CanvasTexture(cv);
  tex.flipY = false; tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
  tex.anisotropy = 2;
  return tex;
}
