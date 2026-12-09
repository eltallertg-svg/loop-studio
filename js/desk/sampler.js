// Sampler: una muestra de audio que se toca con el teclado.
// Modos: «classic» (la muestra cambia de tono con cada nota y puede repetirse en bucle mientras la mantienes),
// «oneshot» (suena entera, sin importar cuánto dure la nota) y «slice» (la muestra se trocea y cada nota toca un trozo).
// Las posiciones (inicio, fin, bucle, cortes) son fracciones de la duración de la muestra, de 0 a 1.
import { STEPS } from './music.js';

export const SLICE_BASE = 36; // Do 1: la primera nota que toca el primer trozo
export const SAMPLE_MODES = [['classic', 'Clásico'], ['oneshot', 'Una vez'], ['slice', 'Trocear']];

export function newSample(name, o = {}) {
  return { name, root: 60, tune: 0, start: 0, end: 1, mode: 'classic', loop: false, loopStart: .3, loopEnd: .9, attack: .005, slices: [0], ...o };
}

/** Qué tiene que sonar al tocar la nota `m`: velocidad, desde dónde y cuánto (en segundos reales). */
export function sampleVoice(smp, dur, m, bpm) {
  const start = smp.start * dur, end = Math.max(smp.start + .001, smp.end) * dur;
  if (smp.mode === 'slice') {
    const i = m - SLICE_BASE, sl = smp.slices;
    if (i < 0 || i >= sl.length) return null;
    const a = Math.max(sl[i], smp.start) * dur, b = Math.min(sl[i + 1] ?? smp.end, smp.end) * dur;
    if (b <= a) return null;
    const rate = 2 ** (smp.tune / 12) * (smp.bpm && bpm ? bpm / smp.bpm : 1);
    return { rate, offset: a, length: (b - a) / rate, oneShot: true, loop: false };
  }
  const rate = 2 ** ((m - smp.root + smp.tune) / 12);
  const v = { rate, offset: start, length: (end - start) / rate, oneShot: smp.mode === 'oneshot', loop: false };
  if (smp.mode === 'classic' && smp.loop) {
    const ls = Math.max(smp.start, Math.min(smp.loopStart, smp.loopEnd)), le = Math.min(smp.end, Math.max(smp.loopStart, smp.loopEnd));
    if (le - ls > .001) Object.assign(v, { loop: true, loopStart: ls * dur, loopEnd: le * dur });
  }
  return v;
}

/** Busca los golpes (transitorios) de un audio. Devuelve los cortes como fracciones, empezando por 0. */
export function findTransients(data, sr, { sensitivity = .5, max = 32, minGap = .07 } = {}) {
  const hop = 256, win = 1024, n = Math.floor((data.length - win) / hop) + 1;
  if (n < 3) return [0];
  const e = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0; const o = f * hop;
    for (let i = 0; i < win; i++) { const x = data[o + i]; s += x * x; }
    e[f] = Math.sqrt(s / win);
  }
  let peak = 0; for (let f = 0; f < n; f++) peak = Math.max(peak, e[f]);
  if (!peak) return [0];
  const flux = new Float32Array(n);
  for (let f = 1; f < n; f++) flux[f] = Math.max(0, e[f] - e[f - 1]) / peak;
  const thr = .3 - sensitivity * .26, cand = [];
  for (let f = 1; f < n; f++) {
    if (flux[f] < thr) continue;
    let isMax = true;
    for (let k = Math.max(1, f - 3); k <= Math.min(n - 1, f + 3); k++) if (flux[k] > flux[f] || (flux[k] === flux[f] && k < f)) { isMax = false; break; }
    if (isMax) cand.push({ pos: Math.max(0, f * hop + win - hop - Math.round(sr * .004)), v: flux[f] });
  }
  cand.sort((a, b) => b.v - a.v);
  const gap = minGap * sr, picked = [0];
  for (const c of cand) {
    if (picked.length >= max) break;
    if (picked.every(p => Math.abs(p - c.pos) >= gap)) picked.push(c.pos);
  }
  return picked.sort((a, b) => a - b).map(p => p / data.length);
}

export const equalSlices = n => Array.from({ length: n }, (_, i) => i / n);

/** Nota de un audio (número MIDI), o null si no tiene un tono claro. */
export function detectPitch(data, sr) {
  const W = Math.min(2048, data.length >> 1);
  if (W < 256) return null;
  // la ventana más fuerte
  let best = 0, bestE = -1;
  for (let o = 0; o + 2 * W <= data.length; o += W >> 1) {
    let s = 0; for (let i = 0; i < W; i++) s += data[o + i] * data[o + i];
    if (s > bestE) { bestE = s; best = o; }
  }
  if (bestE / W < 1e-6) return null;
  const minLag = Math.floor(sr / 1000), maxLag = Math.min(W - 1, Math.ceil(sr / 50));
  const d = new Float32Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0; for (let i = 0; i < W; i++) { const x = data[best + i] - data[best + i + lag]; s += x * x; }
    d[lag] = s;
  }
  // diferencia normalizada (YIN)
  let run = 0; const cm = new Float32Array(maxLag + 1); cm[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) { run += d[lag]; cm[lag] = run ? d[lag] * lag / run : 1; }
  let lag = -1;
  for (let l = minLag; l <= maxLag; l++) if (cm[l] < .15) { while (l + 1 <= maxLag && cm[l + 1] < cm[l]) l++; lag = l; break; }
  if (lag < 0) return null;
  const a = cm[lag - 1] ?? cm[lag], b = cm[lag], c = cm[lag + 1] ?? cm[lag], den = a - 2 * b + c;
  const exact = den ? lag + (a - c) / (2 * den) : lag;
  return Math.round(69 + 12 * Math.log2(sr / exact / 440));
}

/** Recorta el silencio del principio y del final. */
export function autoTrim(data, thr = .02) {
  let peak = 0; for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  if (!peak) return { start: 0, end: 1 };
  const lim = peak * thr; let a = 0, b = data.length - 1;
  while (a < b && Math.abs(data[a]) < lim) a++;
  while (b > a && Math.abs(data[b]) < lim) b--;
  const pad = Math.round(data.length * .002);
  return { start: Math.max(0, a - pad) / data.length, end: Math.min(data.length, b + 1 + pad) / data.length };
}

/** Un loop de 1 compás que toca los trozos en su sitio (para una muestra que dura 1 compás). */
export function sliceNotes(slices, bars = 1) {
  const notes = [];
  slices.forEach((f, i) => {
    const s = Math.round(f * STEPS * bars);
    if (s < STEPS && !notes.some(n => n.s === s)) notes.push({ s, m: SLICE_BASE + i, l: 1 });
  });
  notes.sort((a, b) => a.s - b.s).forEach((n, i) => { n.l = Math.max(1, (notes[i + 1]?.s ?? STEPS) - n.s); });
  return notes;
}
