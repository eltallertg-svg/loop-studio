// Detección de tempo y del primer compás de una canción.
import { fft, hann } from './analysis.js';

const N = 1024, HOP = 128, FINE = 64;

function decimate(data, sr) {
  const q = Math.max(1, Math.round(sr / 11025)), out = new Float32Array(Math.floor(data.length / q));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let k = 0; k < q; k++) s += data[i * q + k]; out[i] = s / q; }
  return { x: out, sr: sr / q };
}
/** Envolvente de ataques (flujo espectral) para buscar el tempo. */
function spectralFlux(x) {
  const w = hann(N), frames = Math.max(0, Math.floor((x.length - N) / HOP) + 1), env = new Float32Array(frames);
  const re = new Float64Array(N), im = new Float64Array(N), prev = new Float64Array(N / 2);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * HOP + i] * w[i]; im[i] = 0; }
    fft(re, im);
    let s = 0;
    for (let b = 1; b < N / 2; b++) { const m = Math.log1p(10 * Math.hypot(re[b], im[b])), d = m - prev[b]; if (d > 0) s += d; prev[b] = m; }
    env[f] = f ? s : 0;
  }
  return detrend(env, 22);
}
/** Quita la media local y deja solo lo que sobresale. */
function detrend(env, half) {
  const out = new Float32Array(env.length);
  let acc = 0, a = 0, b = 0;
  for (let i = 0; i < env.length; i++) {
    while (b < env.length && b <= i + half) acc += env[b++];
    while (a < i - half) acc -= env[a++];
    out[i] = Math.max(0, env[i] - acc / (b - a));
  }
  return out;
}
/** Envolvente fina (bloques de 64 muestras) de energía, total y grave, para colocar los tiempos. */
function fineEnvs(x, sr) {
  const n = Math.floor(x.length / FINE), all = new Float32Array(n), low = new Float32Array(n);
  const a = Math.exp(-2 * Math.PI * 200 / sr); let lp = 0, pa = 0, pl = 0;
  for (let j = 0; j < n; j++) {
    let ea = 0, el = 0;
    for (let i = 0; i < FINE; i++) { const v = x[j * FINE + i]; lp = (1 - a) * v + a * lp; ea += v * v; el += lp * lp; }
    const la = Math.log1p(1000 * ea), ll = Math.log1p(1000 * el);
    all[j] = Math.max(0, la - pa); low[j] = Math.max(0, ll - pl); pa = la; pl = ll;
  }
  return { all, low };
}
const at = (env, p) => { const i = Math.round(p); return i >= 0 && i < env.length ? Math.max(env[i], env[i - 1] || 0, env[i + 1] || 0) : 0; };

/** Tempo (60–180 BPM), segundos hasta el primer tiempo de compás y confianza (0–1). */
export function detectTempo(data, sr) {
  const { x, sr: s2 } = decimate(data, sr), env = spectralFlux(x), fr = s2 / HOP;
  // sin la media: un ruido o un sonido continuo no se parecen a sí mismos «a tempo»
  let mean = 0; for (const v of env) mean += v; mean /= env.length || 1;
  for (let i = 0; i < env.length; i++) env[i] -= mean;
  const lo = Math.floor(fr * 60 / 180), hi = Math.ceil(fr * 60 / 60);
  const ac = new Float64Array(hi + 2);
  for (let L = 0; L <= hi + 1; L++) { let s = 0; for (let i = 0; i + L < env.length; i++) s += env[i] * env[i + L]; ac[L] = s / Math.max(1, env.length - L); }
  if (!(ac[0] > 1e-9)) return { bpm: 120, off: 0, confidence: 0 };
  let best = -1, bestL = lo;
  for (let L = lo; L <= hi; L++) {
    const bpm = 60 * fr / L, w = Math.exp(-.5 * (Math.log2(bpm / 115) / .9) ** 2), v = ac[L] * w;
    if (v > best) { best = v; bestL = L; }
  }
  // afinar el periodo con una parábola
  const y0 = ac[bestL - 1], y1 = ac[bestL], y2 = ac[bestL + 1], den = y0 - 2 * y1 + y2;
  const Lf = bestL + (den ? Math.max(-.5, Math.min(.5, .5 * (y0 - y2) / den)) : 0);
  const bpm = Math.min(180, Math.max(60, 60 * fr / Lf));
  // casi sin ataques (un sonido continuo): poca confianza aunque se repita
  const confidence = Math.max(0, Math.min(1, ac[bestL] / ac[0])) * Math.min(1, ac[0] / .05);
  // fase del pulso y primer tiempo de compás sobre la envolvente fina
  const { all, low } = fineEnvs(x, s2), P = 60 / bpm * s2 / FINE;
  let phase = 0, ps = -1;
  for (let f = 0; f < P; f++) { let s = 0; for (let p = f; p < all.length; p += P) s += at(all, p); if (s > ps) { ps = s; phase = f; } }
  let m = 0, ms = -1;
  for (let k = 0; k < 4; k++) { let s = 0; for (let p = phase + k * P; p < low.length; p += 4 * P) s += at(low, p); if (s > ms) { ms = s; m = k; } }
  const off = (phase + m * P) * FINE / s2;
  return { bpm, off, confidence };
}
