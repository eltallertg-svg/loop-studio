// Geometría del panel de EQ (frecuencia logarítmica, ganancia lineal) y límites de banda.
export const EQ_W = 340, EQ_H = 190, F_MIN = 20, F_MAX = 20000, G_MAX = 15;
export const BAND_LIMITS = [[30, 400], [200, 6000], [2000, 16000]];
const PAD = 14;

export const freqToX = f => Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN) * EQ_W;
export const xToFreq = x => F_MIN * (F_MAX / F_MIN) ** (x / EQ_W);
export const gainToY = g => EQ_H / 2 - g / G_MAX * (EQ_H / 2 - PAD);
export const yToGain = y => (EQ_H / 2 - y) / (EQ_H / 2 - PAD) * G_MAX;

export function clampBand(i, f, g) {
  const [lo, hi] = BAND_LIMITS[i];
  const gc = Math.round(Math.max(-G_MAX, Math.min(G_MAX, g)) * 2) / 2;
  return { f: Math.max(lo, Math.min(hi, f)), g: gc === 0 ? 0 : gc };
}

export const defaultEq = () => [{ f: 100, g: 0 }, { f: 1000, g: 0 }, { f: 8000, g: 0 }];
