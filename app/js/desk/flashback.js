// Flashback: la app recuerda lo que tocas aunque no estés grabando.
// Cada evento es {track, m, from, to} (notas) o {track, lane, from} (batería), con posiciones en pasos.
import { STEPS, lengthBetween } from './music.js';

export const FLASH_KEEP = STEPS * 8;

/** Convierte el último compás tocado en notas o golpes de un loop de 1 compás. */
export function flashback(events) {
  if (!events.length) return null;
  const last = events.reduce((a, e) => (e.from >= a.from ? e : a));
  const track = last.track, bar = Math.floor(Math.round(last.from) / STEPS);
  const inBar = events.filter(e => e.track === track && Math.floor(Math.round(e.from) / STEPS) === bar)
    .sort((a, b) => a.from - b.from);
  const s = e => Math.round(e.from) - bar * STEPS;
  if (last.lane) return { track, hits: inBar.filter(e => e.lane).map(e => ({ lane: e.lane, s: s(e) })) };
  return { track, notes: inBar.filter(e => e.m != null).map(e => ({ s: s(e), m: e.m, l: Math.min(STEPS - s(e), lengthBetween(e.from, e.to ?? e.from + 1)) })) };
}
