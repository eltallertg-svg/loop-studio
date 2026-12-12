// Separar un audio en pistas: batería, bajo, voz (centro de la mezcla) y resto.
// Se hace con procesado de señal, sin inteligencia artificial ni descargas:
//  · lo que es golpe (percusivo) frente a lo que se sostiene (armónico), con filtros de mediana en el espectrograma;
//  · el bajo, lo armónico por debajo de ~150 Hz;
//  · la voz, lo armónico que está en el centro del estéreo y en la zona de la voz (solo en audios estéreo).
// Las máscaras suman 1, así que las pistas juntas vuelven a dar el audio original.
import { fft, ifft, hann } from './analysis.js';

const N = 2048, HOP = 512, BINS = N / 2 + 1;

function stft(x) {
  const frames = Math.ceil((x.length + N) / HOP), w = hann(N), re = new Float32Array(frames * BINS), im = new Float32Array(frames * BINS);
  const fr = new Float64Array(N), fi = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    const o = f * HOP - N / 2;
    for (let i = 0; i < N; i++) { const j = o + i; fr[i] = j >= 0 && j < x.length ? x[j] * w[i] : 0; fi[i] = 0; }
    fft(fr, fi);
    re.set(fr.subarray(0, BINS), f * BINS); im.set(fi.subarray(0, BINS), f * BINS);
  }
  return { re, im, frames };
}

function istft(re, im, frames, len) {
  const w = hann(N), out = new Float32Array(len), norm = new Float32Array(len);
  const fr = new Float64Array(N), fi = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < BINS; k++) { fr[k] = re[f * BINS + k]; fi[k] = im[f * BINS + k]; }
    for (let k = BINS; k < N; k++) { fr[k] = fr[N - k]; fi[k] = -fi[N - k]; }
    ifft(fr, fi);
    const o = f * HOP - N / 2;
    for (let i = 0; i < N; i++) { const j = o + i; if (j >= 0 && j < len) { out[j] += fr[i] * w[i]; norm[j] += w[i] * w[i]; } }
  }
  for (let j = 0; j < len; j++) if (norm[j] > 1e-6) out[j] /= norm[j];
  return out;
}

/** Mediana deslizante de `n` valores a lo largo de un eje (stride). */
function medianFilter(src, count, len, stride, step, n) {
  const out = new Float32Array(src.length), buf = new Float32Array(n), h = n >> 1;
  for (let c = 0; c < count; c++) {
    const base = c * stride;
    for (let i = 0; i < len; i++) {
      let m = 0;
      for (let k = i - h; k <= i + h; k++) if (k >= 0 && k < len) {
        const v = src[base + k * step]; let p = m++;
        while (p > 0 && buf[p - 1] > v) { buf[p] = buf[p - 1]; p--; }
        buf[p] = v;
      }
      out[base + i * step] = buf[m >> 1];
    }
  }
  return out;
}
const ramp = (f, a, b) => f <= a ? 0 : f >= b ? 1 : (f - a) / (b - a);
const tick = () => new Promise(r => setTimeout(r, 0));

/**
 * channels: [Float32Array] (1 o 2). Devuelve [{key, name, channels}] con las pistas separadas.
 * En mono no se puede aislar la voz: salen Batería, Bajo y Armonía.
 */
export async function separate(channels, sr, onProgress = () => {}, opts = {}) {
  const len = channels[0].length;
  // estéreo de verdad: los dos canales no son (casi) iguales
  let mid = 0, side = 0;
  if (channels.length > 1) for (let i = 0; i < len; i += 4) { const l = channels[0][i], r = channels[1][i]; mid += (l + r) ** 2; side += (l - r) ** 2; }
  const stereo = channels.length > 1 && (opts.stereo ?? side > mid * .01);
  const mono = stereo ? Float32Array.from(channels[0], (v, i) => (v + channels[1][i]) / 2) : channels[0];
  onProgress(.05); await tick();
  const specs = channels.map(stft), M = stft(mono), F = M.frames;
  onProgress(.3); await tick();
  const mag = new Float32Array(F * BINS);
  for (let i = 0; i < mag.length; i++) mag[i] = Math.hypot(M.re[i], M.im[i]);
  const H = medianFilter(mag, BINS, F, 1, BINS, 17);  // a lo largo del tiempo: lo que se sostiene
  onProgress(.5); await tick();
  const P = medianFilter(mag, F, BINS, BINS, 1, 17);  // a lo largo de la frecuencia: los golpes
  onProgress(.65); await tick();

  const keys = stereo ? ['drums', 'bass', 'vocals', 'other'] : ['drums', 'bass', 'other'];
  const masks = Object.fromEntries(keys.map(k => [k, new Float32Array(F * BINS)]));
  const binHz = sr / N;
  for (let f = 0; f < F; f++) {
    for (let k = 0; k < BINS; k++) {
      const i = f * BINS + k, h2 = H[i] * H[i], p2 = P[i] * P[i], s = h2 + p2;
      const harm = s > 1e-20 ? h2 / s : .5, hz = k * binHz;
      const low = 1 - ramp(hz, 120, 220);
      masks.drums[i] = 1 - harm;
      masks.bass[i] = harm * low;
      let rest = harm * (1 - low);
      if (stereo) {
        const l = specs[0], r = specs[1];
        const mid = Math.hypot(l.re[i] + r.re[i], l.im[i] + r.im[i]), side = Math.hypot(l.re[i] - r.re[i], l.im[i] - r.im[i]);
        const center = mid + side > 1e-12 ? Math.max(0, (mid - side) / (mid + side)) : 0;
        const v = center * center * ramp(hz, 150, 300) * (1 - ramp(hz, 6000, 9000));
        masks.vocals[i] = rest * v; rest *= 1 - v;
      }
      masks.other[i] = rest;
    }
  }
  onProgress(.75); await tick();
  const names = { drums: 'Batería', bass: 'Bajo', vocals: 'Voz', other: stereo ? 'Resto' : 'Armonía' };
  const out = [];
  for (const key of keys) {
    const mk = masks[key];
    const chans = specs.map(sp => {
      const re = new Float32Array(sp.re.length), im = new Float32Array(sp.im.length);
      for (let i = 0; i < re.length; i++) { re[i] = sp.re[i] * mk[i]; im[i] = sp.im[i] * mk[i]; }
      return istft(re, im, sp.frames, len);
    });
    out.push({ key, name: names[key], channels: chans });
    onProgress(.75 + .25 * out.length / keys.length); await tick();
  }
  return out;
}

/** ¿Estéreo de verdad? (los dos canales no son casi iguales) */
function isStereo(channels) {
  if (channels.length < 2) return false;
  let mid = 0, side = 0;
  for (let i = 0; i < channels[0].length; i += 4) { const l = channels[0][i], r = channels[1][i]; mid += (l + r) ** 2; side += (l - r) ** 2; }
  return side > mid * .01;
}

/** Separa una canción larga por trozos de `win` segundos que se solapan `overlap` y se funden. */
export async function separateLong(channels, sr, onProgress = () => {}, { win = 10, overlap = 1 } = {}) {
  const len = channels[0].length, W = Math.round(win * sr), O = Math.round(overlap * sr), step = W - O;
  if (len <= W) return separate(channels, sr, onProgress);
  const stereo = isStereo(channels), count = Math.ceil((len - O) / step);
  let out = null;
  for (let w = 0; w < count; w++) {
    const a = w * step, b = Math.min(len, a + W);
    const part = await separate(channels.map(c => c.subarray(a, b)), sr, p => onProgress((w + p) / count), { stereo });
    if (!out) out = part.map(st => ({ ...st, channels: st.channels.map(() => new Float32Array(len)) }));
    part.forEach((st, k) => st.channels.forEach((d, c) => {
      const dst = out[k].channels[c];
      for (let i = 0; i < d.length; i++) {
        let g = 1;
        if (w > 0 && i < O) g = i / O;                                // entra fundiéndose
        if (w < count - 1 && i >= d.length - O) g = (d.length - i) / O; // sale fundiéndose
        dst[a + i] += d[i] * g;
      }
    }));
  }
  onProgress(1);
  return out;
}
