// Audios de varios compases y canciones importadas: qué trozo del audio suena en cada compás.
import { barSec, GEN_BPM } from './audio/loops.js';
import { regions, paint } from './song.js';

/** Trozo del audio para el compás k de la celda (o null si la canción ya se acabó). */
export function audioSlice(cell, k, projectBpm) {
  const bpm = cell.bpm || GEN_BPM, bars = cell.bars || 1, barLen = barSec(bpm);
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
