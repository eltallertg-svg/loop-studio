// Launchpad: 4 bancos de 16 pads con sonidos propios y patrones de 16 pasos.
export const BANKS = 4, PADS = 16;
/** Teclas del ordenador para los 16 pads, de arriba a la izquierda a abajo a la derecha. */
export const PAD_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'];
const PAD_COLORS = ['--kick', '--snare', '--hat', '--perc', '--bass', '--synth', '--blue', '--amber'];

export function newPad(o = {}) {
  return { name: 'Vacío', buf: null, c: '--kick', start: 0, end: 1, pitch: 0, vol: .8, atk: 0, dec: .05, bright: 1, rev: false, gate: false, ...o };
}
export function newBanks() {
  return Array.from({ length: BANKS }, () => Array.from({ length: PADS }, (_, i) => newPad({ c: PAD_COLORS[i % PAD_COLORS.length] })));
}
export const emptyPattern = () => ({ name: 'Nuevo patrón', len: 16, hits: [] });

const same = (h, b, p, s, semis) => h.b === b && h.p === p && h.s === s && (h.semis || 0) === (semis || 0);
/** Pone o quita un golpe; devuelve true si el golpe queda puesto. */
export function toggleHit(cell, b, p, s, semis = 0) {
  const i = cell.hits.findIndex(h => same(h, b, p, s, semis));
  if (i >= 0) { cell.hits.splice(i, 1); return false; }
  cell.hits.push(semis ? { b, p, s, semis } : { b, p, s }); return true;
}
/** Añade un golpe si no estaba (para grabar lo que tocas). */
export function addHit(cell, b, p, s, semis = 0) {
  if (!cell.hits.some(h => same(h, b, p, s, semis))) cell.hits.push(semis ? { b, p, s, semis } : { b, p, s });
}
export const hitsAt = (cell, st) => cell.hits.filter(h => h.s === st);
/** Quita los golpes de un pad en todos los patrones de la pista. */
export function clearPadHits(track, b, p) {
  track.cells.forEach(c => { if (c && c.hits) c.hits = c.hits.filter(h => !(h.b === b && h.p === p)); });
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
/** Semitonos (desde la tónica) de cada pad en modo Notas: abajo a la izquierda empieza una octava por debajo. */
export function notesLayout(key) {
  const sc = key && key.minor ? MINOR : MAJOR, out = Array(PADS);
  for (let deg = 0; deg < PADS; deg++) {
    const row = Math.floor(deg / 4), col = deg % 4, idx = (3 - row) * 4 + col;
    out[idx] = Math.floor(deg / 7) * 12 + sc[deg % 7] - 12;
  }
  return out;
}
export const midiToPad = m => (m >= 36 && m <= 51 ? m - 36 : -1);
export const quantize = (pos, len = 16) => ((Math.round(pos) % len) + len) % len;

/** Cómo suena un pad: velocidad, trozo del audio y envolvente (en segundos reales). null si está vacío. */
export function padVoice(pad, semis = 0) {
  if (!pad || !pad.buf) return null;
  const dur = pad.buf.duration, rate = 2 ** ((pad.pitch + semis) / 12);
  const length = Math.max(.005, (pad.end - pad.start) * dur / rate);
  return {
    rate, length, vol: pad.vol, rev: !!pad.rev,
    offset: (pad.rev ? 1 - pad.end : pad.start) * dur,
    atk: Math.max(.002, pad.atk * length), rel: Math.max(.005, pad.dec * length),
    cutoff: 180 * 2 ** (pad.bright * 6.8),
  };
}

/** ¿La grabación es (casi) silencio? */
export function isSilent(data, thr = .01) {
  for (let i = 0; i < data.length; i++) if (Math.abs(data[i]) > thr) return false;
  return true;
}

/** Pone un sonido nuevo en un pad (deja de ser de ejemplo: así su audio se guarda). Conserva el color. */
export function replaceSound(pad, o = {}) {
  const c = pad.c;
  for (const k of Object.keys(pad)) Reflect.deleteProperty(pad, k);
  return Object.assign(pad, newPad({ c, ...o }));
}
