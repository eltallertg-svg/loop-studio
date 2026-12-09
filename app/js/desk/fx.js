// Efectos y mastering: valores y cálculos sin Web Audio (probados con node --test).

export const defaultFx = () => ({
  eq: { on: true, low: .5, mid: .5, high: .5 },
  sat: { on: false, drive: .4, style: 'calida' },
  comp: { on: false, amount: .4 },
  delay: 0,
});

/** Rueda 0..1 → ganancia del ecualizador en dB (−12..+12). */
export const eqDb = v => Math.round((v - .5) * 24 * 10) / 10;
export const EQ_BANDS = [['low', 'Graves', 'lowshelf', 120], ['mid', 'Medios', 'peaking', 1000], ['high', 'Agudos', 'highshelf', 8000]];

export const SAT_STYLES = [['calida', 'Cálida'], ['valvula', 'Válvula'], ['cinta', 'Cinta']];
/** Curva de saturación para un WaveShaper. */
export function satCurve(drive, style, n = 2049) {
  const c = new Float32Array(n), k = 1 + drive * 9;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * 2 - 1;
    let y;
    if (style === 'valvula') y = Math.tanh(k * (x + .25 * x * x)) - Math.tanh(k * .25 * x * x) * .5;
    else if (style === 'cinta') y = Math.sign(x) * (1 - Math.exp(-k * Math.abs(x) * .8));
    else y = Math.tanh(k * x);
    c[i] = y;
  }
  const peak = Math.max(...c.map(Math.abs)) || 1;
  const mid = c[(n - 1) / 2] || 0;
  for (let i = 0; i < n; i++) c[i] = (c[i] - mid) / (peak + Math.abs(mid));
  return c;
}

/** Eco a corchea con puntillo. */
export const delayTime = bpm => 60 / bpm * .75;

export const compSettings = a => ({ threshold: -6 - a * 30, ratio: 1.5 + a * 6.5, makeup: 1 + a * 1.6, attack: .003 + (1 - a) * .02, release: .18 });

/** Energía media (dB) de un espectro de getFloatFrequencyData en graves, medios y agudos. */
export function bandDb(spec, sampleRate) {
  const hz = sampleRate / 2 / spec.length, acc = { low: [0, 0], mid: [0, 0], high: [0, 0] };
  for (let i = 1; i < spec.length; i++) {
    const f = i * hz; if (f < 30 || f > 16000) continue;
    const b = f < 250 ? 'low' : f < 4000 ? 'mid' : 'high';
    acc[b][0] += 10 ** (spec[i] / 10); acc[b][1]++;
  }
  const db = ([s, n]) => n ? 10 * Math.log10(s / n + 1e-12) : -120;
  return { low: db(acc.low), mid: db(acc.mid), high: db(acc.high) };
}

// Equilibrio deseado: graves y agudos respecto a los medios (dB, media por banda de frecuencia lineal)
// y nivel medio (dBFS RMS). Salen de una pendiente de espectro f^-a típica de música mezclada:
// a = 1,6 cálido · 1,4 equilibrado · 1,2 brillante; potente lleva más graves y más volumen.
export const MASTER_STYLES = {
  calido:      { name: 'Cálido',      low: 17.3, high: -13.8, rms: -15.5 },
  equilibrado: { name: 'Equilibrado', low: 15.3, high: -11.8, rms: -14.5 },
  brillante:   { name: 'Brillante',   low: 13.3, high: -9.9,  rms: -14.5 },
  potente:     { name: 'Potente',     low: 17.5, high: -11.5, rms: -12 },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Ajustes de mastering para acercar la mezcla al estilo: {low, mid, high, gain} en dB. */
export function computeMastering(an, styleId, strength = 1) {
  const st = MASTER_STYLES[styleId] || MASTER_STYLES.equilibrado;
  const low = clamp((st.low - (an.low - an.mid)) * .6, -6, 6) * strength;
  const high = clamp((st.high - (an.high - an.mid)) * .6, -6, 6) * strength;
  const mid = clamp(-(low + high) / 4, -3, 3) * strength;
  const gain = clamp(st.rms - an.rms, -6, 12) * strength;
  const z = v => v + 0 || 0;
  return { low: z(low), mid: z(mid), high: z(high), gain: z(gain) };
}
