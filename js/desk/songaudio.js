// Audios de varios compases y canciones importadas: qué trozo del audio suena en cada compás.
import { barSec, GEN_BPM } from './audio/loops.js';
import { regions, paint } from './song.js';

/** Trozo del audio para el compás k de la celda (o null si la canción ya se acabó). */
export function audioSlice(cell, k, projectBpm) {
  const bpm = cell.bpm || GEN_BPM, bars = cell.bars || 1, barLen = barSec(bpm);
  if (cell.long && k >= bars) return null; // la canción ya terminó: no vuelve a empezar
  const offset = (cell.off || 0) + (((k % bars) + bars) % bars) * barLen;
  if (offset >= cell.buf.duration) return null;
  return { offset, dur: barLen, rate: projectBpm / bpm };
}

/** En la vista Canción: qué compás del bloque pintado es `bar` (0 = el primero del bloque). */
export function cellBar(song, track, bar) {
  const r = regions(song, track).find(r => bar >= r.start && bar < r.start + r.len);
  return r ? bar - r.start : 0;
}

/** Compases (1–8) de un audio corto importado como loop. */
export const loopBars = (duration, bpm) => Math.max(1, Math.min(8, Math.round(duration / barSec(bpm))));

/** Celda de una canción importada: todos sus compases desde el primer tiempo detectado. */
export function songCell(name, buf, tempo) {
  const off = Math.max(0, tempo.off || 0);
  return { name, buf, bpm: tempo.bpm, off, bars: Math.max(1, Math.ceil((buf.duration - off) / barSec(tempo.bpm) - 1e-6)), long: true };
}
/** Pinta la canción en la vista Canción desde el compás 1. */
export function placeSong(song, track, scene, bars) {
  for (let b = 0; b < bars; b++) paint(song, track, b, scene);
}

/** Segundos [start, end) de `count` compases desde el compás `from` de la celda, dentro del audio. */
export function sliceBars(cell, from, count) {
  const barLen = barSec(cell.bpm || GEN_BPM), d = cell.buf.duration, at = s => Math.min(d, Math.max(0, s));
  const start = (cell.off || 0) + from * barLen;
  return { start: at(start), end: at(start + count * barLen) };
}

/** Al cambiar los compases de una canción, ajusta los bloques que la tenían entera. */
export function refitBars(song, track, scene, oldBars, newBars) {
  regions(song, track).filter(r => r.scene === scene && r.len === oldBars).forEach(r => {
    for (let b = r.start + newBars; b < r.start + oldBars; b++) paint(song, track, b, -1);
    for (let b = r.start; b < r.start + newBars; b++) paint(song, track, b, scene);
  });
}

/** Compás del loop que toca ahora en la vista Loops (vuelve a 0 al relanzarlo, también tras pararlo). */
export function loopBar(tk) {
  if (tk.playing < 0) { tk._kFor = undefined; return -1; }
  if (tk._kFor !== tk.playing) { tk._kFor = tk.playing; tk._k = 0; }
  return tk._k++;
}
/** Canciones con la misma duración (partes de un mismo tema): se corrigen juntas. */
export const twinsOf = (session, cell) => session.tracks.flatMap(t => t.cells)
  .filter(c => c && c.long && c.buf && Math.abs(c.buf.duration - cell.buf.duration) < .05);
