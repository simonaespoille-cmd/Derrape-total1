// =====================================================================
// audio.js — SONIDO Y MÚSICA (propiedad: especialista UI/audio). 100% WebAudio procedural.
// A.init()                      crea/reanuda el AudioContext (llamar tras un gesto del usuario)
// A.sfx(name)                   efectos: count, go, box, roul, got, boost, mini, mini1..3, hit, bump,
//                               throw, shield, star, zap, lap, final, finish, hop, select, move, back,
//                               land, bigLand, trick, pad, wrong, pause
// A.engineStart() / A.engineSet(spd01, drifting, boost) / A.engineStop()
// A.setDriftLevel(0..3)         nivel de mini-turbo (chisporroteo de chispas mientras derrapa)
// A.duck(bool)                  silencia el motor (pausa)
// A.toggleMute() → bool         silencio persistente (localStorage 'dt3_mute'); A.muted
// Music.start(root, tempo, seed, style?)  música por pista (style se deduce de seed si falta)
// Music.menu()                  música del menú (idempotente)   Music.results(win)  bucle de resultados
// Music.setFast(bool)           acelera la música (vuelta final)   Music.stop()   Music.playing
// Compatibilidad: Music.start(64,120,7) (la llamada del menú en main.js) usa el estilo 'menu'.
// =====================================================================
import { rng } from './config.js';

let storedMute = false; try { storedMute = localStorage.getItem('dt3_mute') === '1'; } catch (e) { }
const MASTER_VOL = 0.85;

export const A = {
  ctx: null, master: null, sfxG: null, musG: null, engG: null, rev: null, muted: storedMute, eng: null, driftLvl: 0, _lastCrackle: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext; const c = this.ctx = new C();
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2; comp.connect(c.destination);
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : MASTER_VOL; this.master.connect(comp);
      // reverb (impulso sintético)
      const len = Math.floor(c.sampleRate * 1.6), ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.5; this.rev.connect(rg); rg.connect(this.master);
      this.revSend = c.createGain(); this.revSend.gain.value = 1; this.revSend.connect(this.rev);
      this.sfxG = c.createGain(); this.sfxG.gain.value = 0.75; this.sfxG.connect(this.master);
      this.engG = c.createGain(); this.engG.gain.value = 1; this.engG.connect(this.sfxG);
      this.musG = c.createGain(); this.musG.gain.value = 0.3; this.musG.connect(this.master);
      const mr = c.createGain(); mr.gain.value = 0.35; this.musG.connect(mr); mr.connect(this.revSend);
      // eco para la melodía
      this.delay = c.createDelay(1); this.delay.delayTime.value = 0.3; const fb = c.createGain(); fb.gain.value = 0.28; const dl = c.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2500;
      this.delay.connect(dl); dl.connect(fb); fb.connect(this.delay); dl.connect(this.musG);
      this.leadBus = c.createGain(); this.leadBus.gain.value = 1; this.leadBus.connect(this.musG); const ls = c.createGain(); ls.gain.value = 0.32; this.leadBus.connect(ls); ls.connect(this.delay);
      const sr = c.createGain(); sr.gain.value = 0.18; this.sfxG.connect(sr); sr.connect(this.revSend);
      const nl = c.sampleRate * 2; this.noise = c.createBuffer(1, nl, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < nl; i++) d[i] = Math.random() * 2 - 1;
      // ruido marrón para retumbes
      this.brown = c.createBuffer(1, nl, c.sampleRate); const b = this.brown.getChannelData(0); let l = 0; for (let i = 0; i < nl; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = l * 3.5; }
      // onda "combustión" rica en armónicos
      const re = new Float32Array(24), im = new Float32Array(24); for (let i = 1; i < 24; i++) { im[i] = (i % 2 ? 1 : 0.55) / Math.pow(i, 0.9) * (i === 2 ? 1.4 : 1); }
      this.pulseWave = c.createPeriodicWave(re, im);
    } catch (e) { this.ctx = null; }
  },
  toggleMute() {
    this.muted = !this.muted; try { localStorage.setItem('dt3_mute', this.muted ? '1' : '0'); } catch (e) { }
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_VOL, this.ctx.currentTime, 0.03);
    return this.muted;
  },
  duck(on) { if (this.engG) this.engG.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.08); },
  // ---------- primitivas ----------
  tone(freq, type, t, dur, vol, dest, slideTo, opt) {
    if (!this.ctx) return; const c = this.ctx; const o = c.createOscillator(), g = c.createGain();
    if (type === 'pulse') o.setPeriodicWave(this.pulseWave); else o.type = type;
    o.frequency.setValueAtTime(freq, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    if (opt && opt.detune) o.detune.value = opt.detune;
    const at = (opt && opt.a) || 0.006;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = o;
    if (opt && opt.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(opt.lp, t); if (opt.lpTo) f.frequency.exponentialRampToValueAtTime(opt.lpTo, t + dur); f.Q.value = opt.q || 1; o.connect(f); out = f; }
    if (opt && opt.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = opt.vib; lg.gain.value = freq * (opt.vibD || 0.012); l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    out.connect(g); g.connect(dest || this.sfxG); o.start(t); o.stop(t + dur + 0.03);
  },
  noiseHit(t, dur, vol, fType, fFreq, dest, fTo, q, brown) {
    if (!this.ctx) return; const c = this.ctx; const s = c.createBufferSource(); s.buffer = brown ? this.brown : this.noise; const f = c.createBiquadFilter(); f.type = fType; f.frequency.setValueAtTime(fFreq, t); if (fTo) f.frequency.exponentialRampToValueAtTime(fTo, t + dur); if (q) f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.sfxG); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03);
  },
  arp(notes, t, step, dur, vol, type = 'square', opt) { notes.forEach((f, i) => this.tone(f, type, t + i * step, dur, vol, null, null, opt)); },
  sfx(name) {
    if (!this.ctx) return; const t = this.ctx.currentTime + 0.005; const m = midi;
    switch (name) {
      case 'count': this.tone(m(69), 'square', t, 0.32, 0.12, null, null, { lp: 3000 }); this.tone(m(57), 'triangle', t, 0.32, 0.12); break;
      case 'go': this.tone(m(81), 'square', t, 0.9, 0.13, null, null, { lp: 4000, vib: 6 }); this.tone(m(69), 'sawtooth', t, 0.9, 0.06, null, null, { lp: 2500 }); this.tone(m(57), 'triangle', t, 0.9, 0.12); this.noiseHit(t, 0.5, 0.15, 'highpass', 3000); break;
      case 'box': this.noiseHit(t, 0.25, 0.25, 'bandpass', 2500, null, 6000, 2); this.arp([m(76), m(81), m(85), m(88), m(93)], t, 0.035, 0.18, 0.07, 'triangle'); this.tone(m(100), 'sine', t + 0.15, 0.4, 0.04, null, null, { vib: 9, vibD: 0.02 }); break;
      case 'roul': this.tone(1500 + Math.random() * 500, 'square', t, 0.025, 0.03, null, null, { lp: 4000 }); this.tone(900, 'triangle', t, 0.04, 0.04); break;
      case 'got': this.tone(m(84), 'triangle', t, 0.14, 0.13); this.tone(m(91), 'triangle', t + 0.07, 0.35, 0.13); this.tone(m(96), 'sine', t + 0.07, 0.4, 0.06, null, null, { vib: 7 }); break;
      case 'boost': this.noiseHit(t, 0.9, 0.38, 'bandpass', 300, null, 3500, 1.2); this.tone(110, 'sawtooth', t, 0.7, 0.07, null, 520, { lp: 1800 }); this.noiseHit(t, 0.25, 0.25, 'lowpass', 900, null, 120, 0, true); break;
      case 'pad': this.noiseHit(t, 0.7, 0.32, 'bandpass', 500, null, 4500, 1.5); this.arp([m(72), m(79), m(84), m(91)], t, 0.04, 0.12, 0.06, 'square', { lp: 3500 }); this.tone(140, 'sawtooth', t, 0.6, 0.06, null, 700, { lp: 2000 }); break;
      case 'mini': case 'mini1': this.noiseHit(t, 0.45, 0.28, 'bandpass', 700, null, 3000, 1.5); this.tone(m(79), 'square', t, 0.12, 0.05, null, m(86), { lp: 3000 }); break;
      case 'mini2': this.noiseHit(t, 0.6, 0.32, 'bandpass', 600, null, 3500, 1.5); this.arp([m(79), m(86)], t, 0.05, 0.14, 0.06, 'square', { lp: 3500 }); break;
      case 'mini3': this.noiseHit(t, 0.8, 0.36, 'bandpass', 500, null, 4000, 1.5); this.arp([m(79), m(86), m(91)], t, 0.05, 0.16, 0.06, 'square', { lp: 4000 }); break;
      case 'hit': this.noiseHit(t, 0.5, 0.55, 'lowpass', 2500, null, 150); this.noiseHit(t, 0.4, 0.5, 'lowpass', 400, null, 60, 0, true); this.tone(700, 'square', t + 0.05, 0.7, 0.06, null, 120, { lp: 2500, vib: 14, vibD: 0.08 }); break;
      case 'bump': this.noiseHit(t, 0.18, 0.4, 'lowpass', 700, null, 120, 0, true); this.tone(90, 'sine', t, 0.15, 0.25, null, 50); this.noiseHit(t, 0.06, 0.12, 'highpass', 3000); break;
      case 'land': this.tone(70, 'sine', t, 0.16, 0.3, null, 40); this.noiseHit(t, 0.14, 0.3, 'lowpass', 500, null, 100, 0, true); this.noiseHit(t + 0.02, 0.12, 0.05, 'bandpass', 2800, null, 1800, 6); break;
      case 'bigLand': this.tone(60, 'sine', t, 0.3, 0.45, null, 30); this.noiseHit(t, 0.3, 0.45, 'lowpass', 600, null, 80, 0, true); this.noiseHit(t, 0.2, 0.15, 'bandpass', 1200, null, 400); break;
      case 'trick': this.noiseHit(t, 0.35, 0.2, 'bandpass', 800, null, 3500, 2); this.arp([m(79), m(83), m(86), m(91)], t + 0.03, 0.05, 0.12, 0.06, 'triangle'); this.tone(m(98), 'sine', t + 0.2, 0.3, 0.04, null, null, { vib: 10 }); break;
      case 'throw': this.noiseHit(t, 0.25, 0.25, 'bandpass', 600, null, 2500, 2); this.tone(260, 'square', t, 0.15, 0.06, null, 800, { lp: 2500 }); break;
      case 'shield': this.tone(400, 'sine', t, 0.5, 0.12, null, 1300, { vib: 12, vibD: 0.03 }); this.tone(600, 'triangle', t + 0.05, 0.45, 0.06, null, 1800); this.noiseHit(t, 0.4, 0.08, 'highpass', 5000); break;
      case 'star': this.arp([m(72), m(76), m(79), m(84), m(88), m(91), m(96)], t, 0.05, 0.16, 0.07, 'square', { lp: 4000 }); this.arp([m(60), m(67), m(72)], t, 0.1, 0.3, 0.08, 'sawtooth', { lp: 1500 }); break;
      case 'zap': this.noiseHit(t, 1.2, 0.55, 'lowpass', 6000, null, 100); this.noiseHit(t, 0.9, 0.5, 'lowpass', 300, null, 40, 0, true); this.tone(1800, 'sawtooth', t, 0.5, 0.1, null, 60, { lp: 5000 }); break;
      case 'lap': this.arp([m(76), m(81), m(85), m(88)], t, 0.08, 0.2, 0.09, 'square', { lp: 3500 }); this.tone(m(64), 'triangle', t, 0.5, 0.1); break;
      case 'final': [[72, 0], [76, 0.1], [79, 0.2], [84, 0.3], [79, 0.45], [84, 0.55]].forEach(([n, d]) => this.tone(m(n), 'square', t + d, 0.22, 0.09, null, null, { lp: 3500 })); this.tone(m(48), 'sawtooth', t, 0.8, 0.07, null, null, { lp: 1200 }); break;
      case 'finish': [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36], [88, 0.6]].forEach(([n, d], i) => this.tone(m(n), 'square', t + d, i === 4 ? 1.1 : 0.3, 0.1, null, null, { lp: 4000, vib: i === 4 ? 6 : 0 })); [48, 55, 60].forEach(n => this.tone(m(n), 'sawtooth', t + 0.6, 1.2, 0.05, null, null, { lp: 1500 })); this.noiseHit(t + 0.6, 1.0, 0.12, 'highpass', 6000); break;
      case 'hop': this.tone(220, 'sine', t, 0.12, 0.14, null, 420); this.noiseHit(t, 0.06, 0.08, 'lowpass', 400, null, 0, 0, true); break;
      case 'select': this.tone(m(84), 'square', t, 0.06, 0.06, null, null, { lp: 3000 }); this.tone(m(91), 'square', t + 0.05, 0.12, 0.06, null, null, { lp: 3000 }); break;
      case 'move': this.tone(m(88), 'triangle', t, 0.05, 0.06); break;
      case 'back': this.tone(m(79), 'square', t, 0.06, 0.05, null, null, { lp: 2500 }); this.tone(m(72), 'square', t + 0.05, 0.1, 0.05, null, null, { lp: 2500 }); break;
      case 'pause': this.arp([m(76), m(72)], t, 0.07, 0.12, 0.06, 'triangle'); break;
      case 'wrong': this.tone(330, 'square', t, 0.15, 0.06, null, null, { lp: 1500 }); this.tone(330, 'square', t + 0.2, 0.15, 0.06, null, null, { lp: 1500 }); break;
    }
  },
  // ---------- motor (5 capas) ----------
  engineStart() {
    if (!this.ctx || this.eng) return; const c = this.ctx, out = this.engG;
    const bus = c.createGain(); bus.gain.value = 0.0001; bus.connect(out);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 2; f.connect(bus);
    const o1 = c.createOscillator(); o1.setPeriodicWave(this.pulseWave); const g1 = c.createGain(); g1.gain.value = 0.55; o1.connect(g1); g1.connect(f);     // combustión
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; const g2 = c.createGain(); g2.gain.value = 0.35; o2.connect(g2); g2.connect(f);                     // cuerpo
    const o3 = c.createOscillator(); o3.type = 'square'; const g3 = c.createGain(); g3.gain.value = 0.3; o3.connect(g3); g3.connect(f);                      // sub
    // modulación de amplitud (petardeo)
    const am = c.createOscillator(); am.type = 'sine'; const amg = c.createGain(); amg.gain.value = 0.25; am.connect(amg); amg.connect(g1.gain);
    // silbido (turbo / transmisión)
    const o4 = c.createOscillator(); o4.type = 'triangle'; const g4 = c.createGain(); g4.gain.value = 0; o4.connect(g4); g4.connect(out);
    // ruido de rodadura
    const nz = c.createBufferSource(); nz.buffer = this.brown; nz.loop = true; const nzf = c.createBiquadFilter(); nzf.type = 'lowpass'; nzf.frequency.value = 300; const nzg = c.createGain(); nzg.gain.value = 0; nz.connect(nzf); nzf.connect(nzg); nzg.connect(out);
    // chirrido de derrape: ruido en banda + seno con vibrato
    const sk = c.createBufferSource(); sk.buffer = this.noise; sk.loop = true; const skf = c.createBiquadFilter(); skf.type = 'bandpass'; skf.frequency.value = 2400; skf.Q.value = 6; const skg = c.createGain(); skg.gain.value = 0; sk.connect(skf); skf.connect(skg); skg.connect(out);
    const sq = c.createOscillator(); sq.type = 'sine'; sq.frequency.value = 1750; const sql = c.createOscillator(); sql.frequency.value = 9; const sqlg = c.createGain(); sqlg.gain.value = 60; sql.connect(sqlg); sqlg.connect(sq.frequency); const sqg = c.createGain(); sqg.gain.value = 0; sq.connect(sqg); sqg.connect(out);
    // soplido del turbo
    const bw = c.createBufferSource(); bw.buffer = this.noise; bw.loop = true; const bwf = c.createBiquadFilter(); bwf.type = 'bandpass'; bwf.frequency.value = 900; bwf.Q.value = 0.7; const bwg = c.createGain(); bwg.gain.value = 0; bw.connect(bwf); bwf.connect(bwg); bwg.connect(out);
    for (const n of [o1, o2, o3, o4, am, nz, sk, sq, sql, bw]) n.start();
    this.eng = { bus, f, o1, o2, o3, o4, g4, am, nzg, nzf, skg, skf, sqg, sq, bwg, bwf, all: [o1, o2, o3, o4, am, nz, sk, sq, sql, bw], rpm: 0.2, last: c.currentTime };
    this.duck(false);
  },
  setDriftLevel(l) { this.driftLvl = l | 0; },
  engineSet(spd, drift, boost) {
    const e = this.eng; if (!e) return; const c = this.ctx, t = c.currentTime; const dt = Math.min(0.1, t - e.last); e.last = t;
    spd = Math.max(0, spd);
    // pseudo-marchas: 3 tramos, las revoluciones suben y caen ligeramente al cambiar
    const gears = [0, 0.38, 0.75, 1.5]; let gi = 0; while (gi < 2 && spd > gears[gi + 1]) gi++;
    const frac = (spd - gears[gi]) / (gears[gi + 1] - gears[gi]);
    let target = 0.25 + Math.min(1, frac) * 0.55 + gi * 0.12 + (boost ? 0.15 : 0) + (drift ? 0.06 : 0);
    if (spd < 0.03) target = 0.2;
    e.rpm += (target - e.rpm) * Math.min(1, dt * 7);
    const fq = 38 + e.rpm * 150;
    e.o1.frequency.setTargetAtTime(fq, t, 0.03); e.o2.frequency.setTargetAtTime(fq * 1.005, t, 0.03); e.o3.frequency.setTargetAtTime(fq * 0.5, t, 0.03);
    e.am.frequency.setTargetAtTime(fq * 0.25, t, 0.03);
    e.o4.frequency.setTargetAtTime(600 + spd * 1400 + (boost ? 500 : 0), t, 0.08); e.g4.gain.setTargetAtTime(0.004 + spd * 0.012 + (boost ? 0.012 : 0), t, 0.1);
    e.bus.gain.setTargetAtTime(0.07 + e.rpm * 0.06, t, 0.08); e.f.frequency.setTargetAtTime(380 + e.rpm * 1800 + (boost ? 900 : 0), t, 0.06);
    e.nzg.gain.setTargetAtTime(Math.min(1, spd) * 0.12, t, 0.1); e.nzf.frequency.setTargetAtTime(160 + spd * 500, t, 0.1);
    const sk = drift ? 1 : 0;
    e.skg.gain.setTargetAtTime(sk * 0.05, t, 0.04); e.sqg.gain.setTargetAtTime(sk * 0.012, t, 0.05);
    e.skf.frequency.setTargetAtTime(2100 + spd * 900 + this.driftLvl * 250, t, 0.1); e.sq.frequency.setTargetAtTime(1600 + this.driftLvl * 180, t, 0.1);
    e.bwg.gain.setTargetAtTime(boost ? 0.13 : 0, t, boost ? 0.03 : 0.15); e.bwf.frequency.setTargetAtTime(boost ? 1400 : 600, t, 0.2);
    // chisporroteo de mini-turbo
    if (drift && this.driftLvl > 0 && !this.muted) {
      const rate = [0, 14, 22, 32][this.driftLvl];
      if (Math.random() < rate * dt) { const fc = [0, 4500, 3200, 5500][this.driftLvl]; this.noiseHit(t, 0.04 + Math.random() * 0.03, 0.06 + this.driftLvl * 0.02, 'bandpass', fc * (0.8 + Math.random() * 0.5), this.engG, null, 4); }
    }
  },
  engineStop() {
    const e = this.eng; if (!e) return; this.eng = null; const t = this.ctx.currentTime;
    e.bus.gain.setTargetAtTime(0.0001, t, 0.1); e.skg.gain.setTargetAtTime(0, t, 0.05); e.sqg.gain.setTargetAtTime(0, t, 0.05); e.nzg.gain.setTargetAtTime(0, t, 0.1); e.bwg.gain.setTargetAtTime(0, t, 0.05); e.g4.gain.setTargetAtTime(0, t, 0.05);
    for (const n of e.all) try { n.stop(t + 0.5); } catch (err) { }
  },
};
export const midi = m => 440 * Math.pow(2, (m - 69) / 12);

// ====================== MÚSICA ======================
// Estilos: escala, progresión (grados en semitonos desde la tónica, acordes como intervalos), patrón de batería,
// bajo y timbres. Cada pista tiene su propio carácter.
const MAJ = [0, 4, 7], MIN = [0, 3, 7], M7 = [0, 4, 7, 11], m7 = [0, 3, 7, 10], D7 = [0, 4, 7, 10], SUS = [0, 5, 7];
const STYLES = {
  // Valle Verde: pop-rock alegre y luminoso
  valle: { scale: [0, 2, 4, 5, 7, 9, 11], progA: [[0, MAJ], [7, MAJ], [9, MIN], [5, MAJ]], progB: [[5, M7], [7, D7], [4, m7], [9, MIN], [2, m7], [7, SUS], [5, MAJ], [7, D7]],
    drums: 'rock', bass: 'octave', lead: 'square', chords: 'stab', arp: true, swing: 0 },
  // Dunas: groove arábigo-funk (frigio dominante)
  dunas: { scale: [0, 1, 4, 5, 7, 8, 10], progA: [[0, MAJ], [1, MAJ], [0, MAJ], [-2, MIN]], progB: [[5, MIN], [1, MAJ], [-2, MIN], [0, MAJ]],
    drums: 'tribal', bass: 'funk', lead: 'saw', chords: 'pad', arp: false, swing: 0.12 },
  // Pico Helado: dórico con campanas, épico
  pico: { scale: [0, 2, 3, 5, 7, 9, 10], progA: [[0, m7], [5, MAJ], [3, MAJ], [5, MAJ]], progB: [[-2, MAJ], [0, MIN], [3, M7], [5, SUS], [-4, MAJ], [-2, MAJ], [0, MIN], [5, D7]],
    drums: 'half', bass: 'pulse', lead: 'bell', chords: 'pad', arp: true, swing: 0 },
  // Neón City: synthwave nocturno
  neon: { scale: [0, 2, 3, 5, 7, 8, 10], progA: [[0, MIN], [-4, MAJ], [-7, MAJ], [-2, MAJ]], progB: [[-4, M7], [-2, MAJ], [0, MIN], [-5, m7]],
    drums: 'four', bass: 'eighth', lead: 'saw', chords: 'pad', arp: true, swing: 0 },
  // Menú: funky relajado
  menu: { scale: [0, 2, 4, 7, 9], progA: [[0, M7], [9, m7], [2, m7], [7, D7]], progB: [[5, M7], [4, m7], [2, m7], [7, SUS]],
    drums: 'funk', bass: 'funk', lead: 'square', chords: 'stab', arp: false, swing: 0.16 },
  results: { scale: [0, 2, 4, 7, 9], progA: [[0, M7], [5, M7], [2, m7], [7, D7]], progB: [[0, M7], [5, M7], [2, m7], [7, D7]],
    drums: 'half', bass: 'octave', lead: 'bell', chords: 'pad', arp: true, swing: 0.1 },
};
const STYLE_BY_SEED = { 11: 'valle', 22: 'dunas', 33: 'pico', 44: 'neon' };
const DRUMS = { // por cada 16 pasos: k=bombo s=caja h=charles o=charles abierto c=palmas t=tom
  rock: { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', o: '..............x.', c: '' },
  four: { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.', o: '', c: '....x.......x..x' },
  tribal: { k: 'x..x..x...x..x..', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx', o: '', c: '', t: '..x....x..x...x.' },
  half: { k: 'x.........x.....', s: '........x.......', h: 'x.x.x.x.x.x.x.x.', o: '', c: '' },
  funk: { k: 'x..x......x..x..', s: '....x..x.x..x...', h: 'xxxxxxxxxxxxxxxx', o: '......x.......x.', c: '' },
};
export const Music = {
  timer: null, step: 0, next: 0, root: 60, tempo: 150, style: null, mel: null, fast: false, playing: null,
  start(root, tempo, seed, style) {
    this.stop(); if (!A.ctx) return;
    if (!style) style = (root === 64 && tempo === 120 && seed === 7) ? 'menu' : STYLE_BY_SEED[seed] || ['valle', 'dunas', 'pico', 'neon'][(seed || 0) % 4];
    this.S = STYLES[style]; this.playing = style; this.root = root; this.tempo = tempo; this.step = 0; this.fast = false; this.next = A.ctx.currentTime + 0.12;
    this.compose(seed || 1);
    this.timer = setInterval(() => this.tick(), 25);
  },
  menu() { if (!A.ctx) return; if (this.playing === 'menu' && this.timer) return; this.start(64, 112, 7, 'menu'); },
  results(win) { if (!A.ctx) return; this.start(win ? 62 : 57, win ? 104 : 92, win ? 5 : 6, 'results'); },
  setFast(b) { this.fast = !!b; },
  stop() { clearInterval(this.timer); this.timer = null; this.playing = null; },
  // Compone melodía con motivos: frases de 2 compases que se repiten con variación, notas fuertes = notas del acorde
  compose(seed) {
    const r = rng(seed * 7919 + 13), S = this.S; this.mel = [];
    const rhythms = ['x.x.x...x.xx....', 'x..x..x.x.x.x...', 'x.xxx.x...x.x.x.', 'x...x.x.x..xx...', 'x.x...x.xx.x....'];
    const motifs = []; for (let m = 0; m < 3; m++) { const rh = rhythms[(r() * rhythms.length) | 0] + rhythms[(r() * rhythms.length) | 0]; const contour = []; let p = 2 + ((r() * 3) | 0); for (let i = 0; i < 32; i++) { if (rh[i] === 'x') { p += [-2, -1, -1, 0, 1, 1, 2, 3][(r() * 8) | 0]; p = Math.max(0, Math.min(9, p)); contour.push(p); } else contour.push(null); } motifs.push(contour); }
    // forma: A A' B A (A' = variación con final distinto) para 8 compases (4 frases de 2 compases) × 2 secciones
    this.form = [0, 0, 1, 2, 0, 0, 1, 0]; this.motifs = motifs; this.r = r;
    this.chordOf = (st) => { const bar = Math.floor(st / 16) % 16; const sec = bar < 8 ? S.progA : S.progB; return sec[(bar % 8) % sec.length]; };
  },
  tick() { const c = A.ctx; if (!c) return; const spb = 60 / (this.tempo * (this.fast ? 1.12 : 1)) / 4; while (this.next < c.currentTime + 0.12) { const sw = (this.step % 2 === 1) ? spb * this.S.swing : 0; this.play(this.step, this.next + sw, spb); this.next += spb; this.step++; } },
  play(st, t, spb) {
    const S = this.S, M = A.musG, root = this.root + (this.fast ? 1 : 0); const s = st % 16, bar = Math.floor(st / 16), barIn = bar % 16, intro = bar < 2;
    const [deg, ch] = this.chordOf(st); const cr = root + deg;
    const D = DRUMS[S.drums]; const fill = (barIn % 8 === 7) && s >= 12;
    // --- batería ---
    if (!intro || s % 4 === 0) {
      if (D.k[s] === 'x') { A.tone(150, 'sine', t, 0.22, 0.42, M, 42); A.noiseHit(t, 0.02, 0.12, 'lowpass', 2500, M); }
      if (!intro && D.s[s] === 'x' && !fill) { A.noiseHit(t, 0.16, 0.24, 'bandpass', 1900, M, 1200, 0.8); A.tone(200, 'triangle', t, 0.08, 0.12, M, 140); }
      if (!intro && D.h[s] === 'x') A.noiseHit(t, 0.035, s % 4 === 0 ? 0.07 : 0.045, 'highpass', 8000, M);
      if (!intro && D.o && D.o[s] === 'x') A.noiseHit(t, 0.18, 0.06, 'highpass', 7000, M);
      if (!intro && D.c && D.c[s] === 'x') { A.noiseHit(t, 0.08, 0.14, 'bandpass', 1300, M, null, 2); A.noiseHit(t + 0.012, 0.08, 0.1, 'bandpass', 1500, M, null, 2); }
      if (!intro && D.t && D.t[s] === 'x') A.tone(midi(root - 12 + (s % 3) * 3), 'sine', t, 0.18, 0.2, M, midi(root - 19));
      if (fill && s % 1 === 0 && !intro) A.tone(midi(root - 5 - (s - 12) * 3), 'sine', t, 0.14, 0.22, M, midi(root - 17 - (s - 12) * 3)), A.noiseHit(t, 0.1, 0.1, 'bandpass', 1500, M);
      if (barIn % 8 === 0 && s === 0 && bar > 0) A.noiseHit(t, 1.2, 0.09, 'highpass', 5000, M, 3000); // platillo
    }
    // --- bajo ---
    const bp = S.bass, bn = cr - 24 + (deg > 6 ? -12 : 0);
    let bnote = null, bdur = spb * 1.6;
    if (bp === 'octave') { if (s % 2 === 0) bnote = bn + (s % 4 === 2 ? 12 : 0); }
    else if (bp === 'eighth') { if (s % 2 === 0) bnote = bn + (s === 14 ? 7 : 0); bdur = spb * 1.4; }
    else if (bp === 'funk') { const pat = 'x..x..x.x.x..xx.'; if (pat[s] === 'x') bnote = bn + [0, 0, 12, 0, 7, 10, 12, 0][(s * 3 + bar) % 8]; }
    else if (bp === 'pulse') { if (s % 4 === 0 || s === 6 || s === 14) bnote = bn + (s === 14 ? ch[1] : 0); bdur = spb * 3; }
    if (bnote !== null) { A.tone(midi(bnote), 'sawtooth', t, bdur, 0.12, M, null, { lp: 500 + (s === 0 ? 400 : 0), lpTo: 220, q: 4 }); A.tone(midi(bnote), 'sine', t, bdur, 0.14, M); }
    // --- acordes ---
    if (S.chords === 'stab') {
      if (!intro && (s === 2 || s === 6 || s === 10 || s === 14 || (s === 7 && bar % 2))) for (const iv of ch) A.tone(midi(cr + iv), 'sawtooth', t, spb * 1.2, 0.022, M, null, { lp: 2400, lpTo: 900, detune: 7 });
    } else if (s === 0) for (const iv of ch) { A.tone(midi(cr + iv), 'sawtooth', t, spb * 16, 0.016, M, null, { lp: 1100, a: 0.25, detune: -9 }); A.tone(midi(cr + iv), 'sawtooth', t, spb * 16, 0.016, M, null, { lp: 1100, a: 0.25, detune: 9 }); }
    // --- arpegio ---
    if (S.arp && !intro && s % 2 === 1) { const n = ch[((s - 1) / 2) % ch.length] + (s >= 8 ? 12 : 0); A.tone(midi(cr + 12 + n), S.lead === 'bell' ? 'sine' : 'square', t, spb * 0.9, 0.022, M, null, { lp: 3000 }); }
    // --- melodía ---
    if (bar >= 2) {
      const phrase = Math.floor(barIn / 2) % 8, mi = this.form[phrase], pos = (barIn % 2) * 16 + s; const p = this.motifs[mi][pos];
      if (p !== null) {
        let len = 1; while (pos + len < 32 && this.motifs[mi][pos + len] === null && len < 4) len++;
        // escala, ajustada a nota del acorde en tiempos fuertes
        const sc = S.scale; let semi = sc[p % sc.length] + 12 * Math.floor(p / sc.length);
        if (s % 4 === 0) { let best = semi, bd = 99; for (const iv of ch) for (const o of [-12, 0, 12]) { const cand = deg + iv + o; const d = Math.abs(cand - semi); if (d < bd) { bd = d; best = cand; } } semi = best; }
        if (phrase === 3 && pos >= 28) semi = 0; // resolución
        const f = midi(root + 12 + semi), dur = spb * len * 0.95, L = A.leadBus;
        if (S.lead === 'bell') { A.tone(f, 'sine', t, dur + 0.4, 0.07, L); A.tone(f * 2.01, 'sine', t, 0.35, 0.03, L); A.tone(f * 3.98, 'sine', t, 0.12, 0.012, L); }
        else if (S.lead === 'saw') { A.tone(f, 'sawtooth', t, dur, 0.045, L, null, { lp: 2600, vib: 5.5, vibD: 0.006, detune: -6 }); A.tone(f, 'sawtooth', t, dur, 0.035, L, null, { lp: 2600, detune: 8 }); }
        else { A.tone(f, 'square', t, dur, 0.045, L, null, { lp: 3200, vib: 5.5, vibD: 0.005 }); A.tone(f / 2, 'triangle', t, dur, 0.04, L); }
      }
    }
  },
};
