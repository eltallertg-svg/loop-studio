// Análisis musical: FFT, cromagrama, acordes y tonalidad. Sin dependencias; se prueba con node --test.
import { STEPS } from './music.js';

export const PC_NAMES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

/* ---------- FFT ---------- */
const twiddle = new Map();
/** FFT compleja en el sitio (radix 2). `re` e `im` de longitud potencia de 2. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  let tw = twiddle.get(n);
  if (!tw) {
    tw = { c: new Float64Array(n / 2), s: new Float64Array(n / 2) };
    for (let k = 0; k < n / 2; k++) { tw.c[k] = Math.cos(-2 * Math.PI * k / n); tw.s[k] = Math.sin(-2 * Math.PI * k / n); }
    twiddle.set(n, tw);
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const c = tw.c[k * step], s = tw.s[k * step], a = i + k, b = a + half;
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}
export function ifft(re, im) {
  for (let i = 0; i < im.length; i++) im[i] = -im[i];
  fft(re, im);
  const n = re.length;
  for (let i = 0; i < n; i++) { re[i] /= n; im[i] = -im[i] / n; }
}
export const hann = n => Float32Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));

/* ---------- Cromagrama ---------- */
/** Energía de cada una de las 12 notas en un trozo de audio (de `from` a `to` muestras). */
export function chroma(data, sr, from = 0, to = data.length, N = 8192, fLo = 55, fHi = 2000) {
  const out = new Float64Array(12), w = hann(N), hop = N / 2;
  const re = new Float64Array(N), im = new Float64Array(N);
  const bins = [];
  for (let k = 1; k < N / 2; k++) {
    const f = k * sr / N;
    if (f < fLo || f > fHi) continue;
    bins.push([k, ((Math.round(12 * Math.log2(f / 440) + 69) % 12) + 12) % 12, Math.abs(12 * Math.log2(f / 440) - Math.round(12 * Math.log2(f / 440)))]);
  }
  for (let o = from; o < Math.max(from + 1, to - N / 4); o += hop) {
    for (let i = 0; i < N; i++) { const j = o + i; re[i] = (j < to ? data[j] || 0 : 0) * w[i]; im[i] = 0; }
    fft(re, im);
    for (const [k, pc, dev] of bins) if (dev < .35) out[pc] += Math.hypot(re[k], im[k]);
  }
  return out;
}

/* ---------- Acordes ---------- */
const TEMPLATES = [['', [0, 4, 7], 1], [' m', [0, 3, 7], 1], [' 7', [0, 4, 7, 10], .93], [' m7', [0, 3, 7, 10], .93], [' maj7', [0, 4, 7, 11], .9], [' dim', [0, 3, 6], .9], [' sus4', [0, 5, 7], .88], [' sus2', [0, 2, 7], .86]];

/** El acorde que mejor encaja con un cromagrama, o null si casi no suena nada. */
export function matchChord(ch, bass = -1) {
  const total = ch.reduce((a, b) => a + b, 0);
  if (total < 1e-9) return null;
  const norm = Math.hypot(...ch);
  let best = null;
  for (let root = 0; root < 12; root++) {
    for (const [suffix, ivs, weight] of TEMPLATES) {
      let dot = 0;
      ivs.forEach(i => { dot += ch[(root + i) % 12]; });
      let score = dot / (norm * Math.sqrt(ivs.length)) * weight;
      if (root === bass) score *= 1.08;
      if (!best || score > best.score) best = { root, suffix, score, name: PC_NAMES[root] + suffix };
    }
  }
  return best.score > .5 ? best : null;
}

/** Une tiempos seguidos con el mismo acorde: [{s, l, name}] en pasos. */
function merge(perBeat, beatSteps) {
  const out = [];
  perBeat.forEach((c, i) => {
    const name = c ? c.name : null, last = out.at(-1);
    if (last && last.name === name) last.l += beatSteps;
    else out.push({ s: i * beatSteps, l: beatSteps, name });
  });
  return out.filter(x => x.name);
}

/** Acordes de un loop de notas, tiempo a tiempo. */
export function notesChords(notes, steps = STEPS) {
  const beats = steps / 4, per = [];
  for (let b = 0; b < beats; b++) {
    const a = b * 4, z = a + 4, ch = new Float64Array(12); let bass = -1, low = 999;
    notes.forEach(n => {
      const ov = Math.min(z, n.s + n.l) - Math.max(a, n.s);
      if (ov <= 0) return;
      ch[((n.m % 12) + 12) % 12] += ov;
      if (n.m < low) { low = n.m; bass = ((n.m % 12) + 12) % 12; }
    });
    const nz = ch.filter(Boolean).length;
    per.push(nz >= 2 ? matchChord(ch, bass) : null);
  }
  return merge(per, 4);
}

/** Acordes de un audio de `bars` compases, tiempo a tiempo. */
export function audioChords(data, sr, bars = 1) {
  const beats = bars * 4, len = data.length / beats, per = [];
  for (let b = 0; b < beats; b++) {
    const a = Math.floor(b * len), z = Math.floor((b + 1) * len);
    let e = 0; for (let i = a; i < z; i += 16) e += data[i] * data[i];
    if (e / ((z - a) / 16) < 1e-6) { per.push(null); continue; }
    const low = chroma(data, sr, a, z, 4096, 40, 250), lowTot = low.reduce((x, y) => x + y, 0);
    let bass = -1; if (lowTot > 0) { bass = low.indexOf(Math.max(...low)); if (low[bass] < lowTot * .35) bass = -1; }
    per.push(matchChord(chroma(data, sr, a, z, 4096), bass));
  }
  return merge(per, 4);
}

/* ---------- Tonalidad ---------- */
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) {
  const ma = a.reduce((x, y) => x + y) / 12, mb = b.reduce((x, y) => x + y) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? n / Math.sqrt(da * db) : 0;
}
/** Tonalidad a partir de la energía de cada nota: {root, minor} o null. */
export function detectKey(ch) {
  if (!ch.some(Boolean)) return null;
  let best = null;
  for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
    const prof = minor ? MINOR : MAJOR, rot = Array.from({ length: 12 }, (_, i) => prof[(i - r + 12) % 12]);
    const c = corr(ch, rot);
    if (!best || c > best.c) best = { root: r, minor, c };
  }
  return { root: best.root, minor: best.minor };
}
/** Energía por nota de un loop de notas (para detectar la tonalidad). */
export function notesChroma(notes, out = new Float64Array(12)) {
  notes.forEach(n => { out[((n.m % 12) + 12) % 12] += n.l; });
  return out;
}
export const keyName = k => PC_NAMES[k.root] + (k.minor ? ' m' : '');
export const keyLong = k => PC_NAMES[k.root] + (k.minor ? ' menor' : ' mayor');
/** Las 7 notas (clases 0-11) de la escala de una tonalidad. */
export const scalePcs = k => (k.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map(i => (i + k.root) % 12);
