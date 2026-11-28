// Escalas, mapeos de mandos (0–1 → parámetros de audio) y formatos de texto.
const MINUS = '−';

export const BASS_ROWS = [
  { name: 'La', hz: 110 }, { name: 'Sol', hz: 98 }, { name: 'Mi', hz: 82.41 },
  { name: 'Re', hz: 73.42 }, { name: 'Do', hz: 65.41 }, { name: 'La', hz: 55 },
];
export const SYNTH_ROWS = [
  { name: 'La', hz: 880 }, { name: 'Sol', hz: 784 }, { name: 'Mi', hz: 659.25 },
  { name: 'Re', hz: 587.33 }, { name: 'Do', hz: 523.25 }, { name: 'La', hz: 440 },
];

export const tuneRatio = v => 2 ** ((v - .5) * 2);
export const decayMult = v => .3 + v * 1.4;
export const toneHz = v => 200 * 100 ** v;
export const cutoffHz = (v, kind) => kind === 'bass' ? 200 + v * v * 4000 : 300 + v * v * 7000;
export const resQ = (v, kind) => kind === 'bass' ? .5 + v * 18 : .3 + v * 15;
export const panValue = v => (v - .5) * 2;
export const gainToDb = v => v <= .001 ? -Infinity : 20 * Math.log10(v);

export function formatDb(db) {
  if (db === -Infinity) return MINUS + '∞';
  const s = Math.abs(db).toFixed(1);
  return (db < 0 && s !== '0.0' ? MINUS : '') + s;
}

export function formatKnob(path, v) {
  if (path.endsWith('.pan')) {
    const x = Math.round((v - .5) * 200);
    return x === 0 ? 'C' : (x < 0 ? 'I ' : 'D ') + Math.abs(x);
  }
  if (path.endsWith('.tune')) {
    const st = Math.round((v - .5) * 24);
    return (st > 0 ? '+' : st < 0 ? MINUS : '') + Math.abs(st) + ' st';
  }
  return Math.round(v * 100) + '%';
}
