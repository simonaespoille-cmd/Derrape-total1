// =====================================================================
// input.js — ENTRADA (teclado, mando, táctil). Propiedad: integrador.
// input.poll() → {up, down, steer, drift, driftPressed, item, itemPressed, pausePressed}
// touchState se rellena desde ui.js (botones táctiles).
// =====================================================================
const keys = {}; const edges = {};
const MAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'drift', ShiftLeft: 'drift', ShiftRight: 'drift', KeyJ: 'drift', KeyX: 'item', KeyE: 'item', KeyK: 'item', KeyP: 'pause', Escape: 'pause' };
export const touchState = { up: 0, down: 0, left: 0, right: 0, drift: 0, item: 0 };
addEventListener('keydown', e => { const a = MAP[e.code]; if (!a) return; if (!keys[e.code]) edges[a] = 1; keys[e.code] = 1; if (e.target === document.body || !e.target.closest('input,textarea')) e.preventDefault(); });
addEventListener('keyup', e => { const a = MAP[e.code]; if (a) keys[e.code] = 0; });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
const held = a => { for (const c in MAP) if (MAP[c] === a && keys[c]) return true; return !!touchState[a]; };
let padPrev = {};
export function pressEdge(a) { edges[a] = 1; }
export function poll() {
  let up = held('up'), down = held('down'), left = held('left'), right = held('right'), drift = held('drift'), item = held('item');
  let steerA = 0;
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g) : null;
  if (gp) {
    const b = i => gp.buttons[i] && gp.buttons[i].pressed;
    steerA = Math.abs(gp.axes[0]) > 0.15 ? gp.axes[0] : 0;
    up = up || b(0) || b(7); down = down || b(2) || b(6); drift = drift || b(5) || b(4); item = item || b(1) || b(3);
    if (b(9) && !padPrev.start) edges.pause = 1;
    if ((b(5) || b(4)) && !padPrev.drift) edges.drift = 1;
    if ((b(1) || b(3)) && !padPrev.item) edges.item = 1;
    padPrev = { start: b(9), drift: b(5) || b(4), item: b(1) || b(3) };
  }
  const steer = steerA || ((right ? 1 : 0) - (left ? 1 : 0));
  const r = { up: up ? 1 : 0, down: down ? 1 : 0, steer, drift: !!drift, driftPressed: !!edges.drift, item: !!item, itemPressed: !!edges.item, pausePressed: !!edges.pause };
  for (const k in edges) edges[k] = 0;
  return r;
}
