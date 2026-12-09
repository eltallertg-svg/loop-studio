// Corrección de afinación para voces e instrumentos de una sola nota a la vez.
// 1) se sigue el tono del audio (YIN), 2) se calcula cuánto mover cada momento hacia la nota buena
//    (de la escala o cromática), 3) se cambia el tono sin cambiar la duración (PSOLA).
export const HOP = 256;

/** Tono (Hz) cada HOP muestras; 0 donde no hay una nota clara. */
export function pitchTrack(x, sr) {
  const d = Math.max(1, Math.floor(sr / 11025)), srd = sr / d, n = Math.floor(x.length / d);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < d; k++) s += x[i * d + k]; y[i] = s / d; }
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(y[i]));
  const W = 512, minLag = Math.floor(srd / 1000), maxLag = Math.ceil(srd / 70), frames = Math.ceil(x.length / HOP);
  const out = new Float32Array(frames), df = new Float32Array(maxLag + 2);
  for (let f = 0; f < frames; f++) {
    const c = Math.floor(f * HOP / d), o = c - (W >> 1);
    if (o < 0 || o + W + maxLag + 1 >= n) continue;
    let e = 0; for (let i = 0; i < W; i++) e += y[o + i] * y[o + i];
    if (Math.sqrt(e / W) < peak * .04) continue;
    let run = 0, lag = -1;
    for (let t = 1; t <= maxLag + 1; t++) {
      let s = 0; for (let i = 0; i < W; i++) { const v = y[o + i] - y[o + i + t]; s += v * v; }
      run += s; df[t] = run ? s * t / run : 1;
    }
    for (let t = minLag; t <= maxLag; t++) if (df[t] < .12) { while (t < maxLag && df[t + 1] < df[t]) t++; lag = t; break; }
    if (lag < 0) continue;
    const a = df[lag - 1], b = df[lag], cc = df[lag + 1], den = a - 2 * b + cc;
    out[f] = srd / (den ? lag + (a - cc) / (2 * den) : lag);
  }
  // quita huecos y saltos sueltos de un solo cuadro
  for (let f = 1; f < frames - 1; f++) if (!out[f] && out[f - 1] && out[f + 1]) out[f] = (out[f - 1] + out[f + 1]) / 2;
  return out;
}

export const toMidi = hz => 69 + 12 * Math.log2(hz / 440);

/**
 * Cuántos semitonos mover cada cuadro. scale: clases de nota permitidas (0-11) o null para cromática.
 * amount 0-1: cuánto se corrige. speed 0-1: 0 = instantáneo (efecto robot), 1 = lento y natural.
 */
export function correctionCurve(f0, sr, { scale = null, amount = 1, speed = .3 } = {}) {
  const allowed = scale ? new Set(scale) : null, out = new Float32Array(f0.length);
  const tau = speed * .25, k = tau > 0 ? 1 - Math.exp(-(HOP / sr) / tau) : 1;
  let target = null, shift = 0;
  const nearest = m => {
    let best = Math.round(m);
    if (allowed) { let bd = 99; for (let n = Math.floor(m) - 2; n <= Math.ceil(m) + 2; n++) if (allowed.has(((n % 12) + 12) % 12) && Math.abs(n - m) < bd) { bd = Math.abs(n - m); best = n; } }
    return best;
  };
  for (let f = 0; f < f0.length; f++) {
    if (!f0[f]) { target = null; shift = 0; continue; }
    const m = toMidi(f0[f]), cand = nearest(m);
    if (target == null || (cand !== target && Math.abs(m - target) > .62)) target = cand;
    const want = (target - m) * amount;
    shift += (want - shift) * k; // al empezar una nota, shift parte de 0
    out[f] = shift;
  }
  return out;
}

/** Cambia el tono de cada momento según `shifts` (semitonos por cuadro), sin cambiar la duración. */
export function psola(channels, sr, f0, shifts) {
  const len = channels[0].length, frameAt = t => Math.min(f0.length - 1, Math.max(0, Math.round(t / HOP)));
  // marcas de análisis: una por periodo donde hay nota, cada HOP donde no
  const marks = [];
  for (let t = 0; t < len;) {
    const hz = f0[frameAt(t)], P = hz ? sr / hz : HOP;
    marks.push({ pos: Math.round(t), P }); t += P;
  }
  const near = t => { let lo = 0, hi = marks.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (marks[mid].pos < t) lo = mid; else hi = mid; } return Math.abs(marks[lo].pos - t) <= Math.abs(marks[hi].pos - t) ? marks[lo] : marks[hi]; };
  const outs = channels.map(() => new Float32Array(len)), wsum = new Float32Array(len);
  for (let t = 0; t < len;) {
    const fr = frameAt(t), mk = near(t), P = Math.max(16, Math.round(mk.P)), r = f0[fr] ? 2 ** (shifts[fr] / 12) : 1;
    for (let i = -P; i < P; i++) {
      const src = mk.pos + i, dst = Math.round(t) + i;
      if (dst < 0 || dst >= len) continue;
      const w = .5 + .5 * Math.cos(Math.PI * i / P);
      wsum[dst] += w;
      if (src >= 0 && src < len) for (let c = 0; c < channels.length; c++) outs[c][dst] += channels[c][src] * w;
    }
    t += mk.P / r;
  }
  for (let i = 0; i < len; i++) if (wsum[i] > 1e-3) for (const o of outs) o[i] /= wsum[i];
  return outs;
}

/** Todo junto: devuelve los canales corregidos y las curvas (para dibujarlas). */
export function correctPitch(channels, sr, opts) {
  const mono = channels.length > 1 ? Float32Array.from(channels[0], (v, i) => (v + channels[1][i]) / 2) : channels[0];
  const f0 = pitchTrack(mono, sr), shifts = correctionCurve(f0, sr, opts);
  return { channels: psola(channels, sr, f0, shifts), f0, shifts };
}
