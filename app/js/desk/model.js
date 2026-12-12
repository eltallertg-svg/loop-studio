// Modelo de la versión de escritorio: pistas × escenas, cada casilla guarda un loop de 1 compás.
// Funciones puras sobre objetos simples; el audio y la interfaz leen de aquí.
import { newBanks, emptyPattern } from './launchpad.js';
import { STEPS, rowsToNotes, defaultOctave, stepAt, lengthBetween } from './music.js';
import { defaultFx } from './fx.js';

export const DRUM_LANES = [['kick', 'Bombo'], ['snare', 'Caja'], ['hat', 'Hi-hat'], ['perc', 'Perc']];
export const SCENES = ['Intro', 'Estrofa', 'Estribillo', 'Final', ''];

export const INSTRUMENTS = [
  { id: 'piano',    name: 'Piano de cola',      cat: 'Teclados',  low: 48 },
  { id: 'epiano',   name: 'Piano eléctrico',    cat: 'Teclados',  low: 48 },
  { id: 'organ',    name: 'Órgano',             cat: 'Teclados',  low: 48 },
  { id: 'strings',  name: 'Cuerdas',            cat: 'Cuerdas',   low: 48 },
  { id: 'pizz',     name: 'Pizzicato',          cat: 'Cuerdas',   low: 55 },
  { id: 'acgtr',    name: 'Guitarra acústica',  cat: 'Guitarras', low: 40 },
  { id: 'elgtr',    name: 'Guitarra eléctrica', cat: 'Guitarras', low: 40 },
  { id: 'ebass',    name: 'Bajo eléctrico',     cat: 'Bajos',     low: 28 },
  { id: 'sbass',    name: 'Bajo synth',         cat: 'Bajos',     low: 28 },
  { id: 'lead',     name: 'Synth lead',         cat: 'Synths',    low: 60 },
  { id: 'pad',      name: 'Pad',                cat: 'Synths',    low: 48 },
  { id: 'pluck',    name: 'Pluck',              cat: 'Synths',    low: 60 },
  { id: 'sampler',  name: 'Sampler',            cat: 'Sampler',   low: 48 },
  { id: 'kit_elec', name: 'Kit electrónico',    cat: 'Baterías',  kit: 'elec' },
  { id: 'kit_808',  name: 'Kit 808',            cat: 'Baterías',  kit: '808' },
  { id: 'kit_ac',   name: 'Kit acústico',       cat: 'Baterías',  kit: 'ac' },
];
export const findInstrument = id => INSTRUMENTS.find(i => i.id === id);
export const CAT_ICON = { Teclados: 'keys', Cuerdas: 'strings', Guitarras: 'guitar', Bajos: 'bass', Synths: 'synth', Sampler: 'sampler', Baterías: 'drums' };
export const CAT_COLOR = { Teclados: '--perc', Cuerdas: '--bass', Guitarras: '--kick', Bajos: '--bass', Synths: '--synth', Sampler: '--hat', Baterías: '--kick' };

const S = str => str.split('').map(Number);
const chord = (ms, s, l) => ms.map(m => ({ s, m, l }));
const BASS_M = [45, 43, 40, 38, 36, 33], SYN_M = [81, 79, 76, 74, 72, 69];
const AM = [57, 60, 64], F = [53, 57, 60], G = [55, 59, 62];

export const LIBRARY = {
  drums: [
    { name: 'Groove 112', lanes: { kick: S('1000000110100000'), snare: S('0000100000001001'), hat: S('1010101110101010'), perc: S('0000001000000100') } },
    { name: 'Cuatro al suelo', lanes: { kick: S('1000100010001000'), snare: S('0000100000001000'), hat: S('0010001000100010'), perc: S('0000000000000001') } },
    { name: 'Breakbeat', lanes: { kick: S('1000001000100000'), snare: S('0000100100001000'), hat: S('1011101010111010'), perc: S('0001000000000100') } },
    { name: 'Trap lento', lanes: { kick: S('1000000000100000'), snare: S('0000000010000000'), hat: S('1111101011111111'), perc: S('0000000000000010') } },
    { name: 'Solo hi-hat', lanes: { kick: S('0000000000000000'), snare: S('0000000000000000'), hat: S('1010101010101011'), perc: S('0000000000000000') } },
  ],
  notes: [
    { name: 'Bajo demo', inst: 'sbass', notes: rowsToNotes([5,-1,-1,5,-1,-1,3,-1,5,-1,-1,2,-1,-1,1,-1], BASS_M) },
    { name: 'Octavas', inst: 'sbass', notes: rowsToNotes([5,0,5,0,5,0,5,0,4,1,4,1,4,1,4,1], BASS_M) },
    { name: 'Sincopado', inst: 'sbass', notes: rowsToNotes([5,-1,-1,5,-1,-1,5,-1,-1,-1,3,-1,-1,2,-1,-1], BASS_M) },
    { name: 'Melodía demo', inst: 'lead', notes: rowsToNotes([-1,-1,2,-1,-1,-1,-1,-1,-1,-1,1,-1,-1,3,-1,-1], SYN_M) },
    { name: 'Arpegio', inst: 'lead', notes: rowsToNotes([5,2,0,2,5,2,0,2,4,2,1,2,4,2,1,2], SYN_M) },
    { name: 'Notas largas', inst: 'lead', notes: rowsToNotes([2,-1,-1,-1,-1,-1,-1,-1,1,-1,-1,-1,-1,-1,-1,-1], SYN_M) },
    { name: 'Acordes La m – Fa', inst: 'piano', notes: [...chord(AM, 0, 8), ...chord(F, 8, 8)] },
    { name: 'Acordes rítmicos', inst: 'piano', notes: [...chord(AM, 0, 2), ...chord(AM, 3, 1), ...chord(AM, 6, 2), ...chord(F, 8, 2), ...chord(F, 11, 1), ...chord(G, 14, 2)] },
  ],
  audio: [{ name: 'Acordes eléctricos', gen: 'chords' }, { name: 'Pad cálido', gen: 'pad' }, { name: 'Pluck', gen: 'pluck' }],
};

/** Copia profunda de un loop; el búfer de audio (si lo hay) se comparte. */
export function cloneLoop(item) {
  const { buf, orig, ...all } = item;
  const c = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith('_')))));
  if (buf) c.buf = buf;
  if (orig) c.orig = orig;
  return c;
}
export function emptyLoop(type) {
  if (type === 'pads') return emptyPattern();
  if (type === 'drums') return { name: 'Nuevo ritmo', lanes: Object.fromEntries(DRUM_LANES.map(([k]) => [k, Array(STEPS).fill(0)])) };
  return { name: 'Nueva línea', notes: [] };
}
const lib = (k, name) => cloneLoop(LIBRARY[k].find(x => x.name === name));

let nextId = 1;
export function makeTrack(o) {
  const num = /^t(\d+)$/.exec(o.id || ''); if (num) nextId = Math.max(nextId, +num[1] + 1);
  const t = { id: o.id || 't' + nextId++, vol: .7, pan: 0, mute: false, solo: false, playing: -1, queued: null, cells: Array(SCENES.length).fill(null), fx: defaultFx(), ...o };
  if (t.type === 'inst') { const I = findInstrument(t.inst); t.low ??= I.low; t.oct ??= defaultOctave(I); }
  return t;
}

export function createSession() {
  return {
    bpm: 112,
    key: { root: 9, minor: true },
    scenes: [...SCENES],
    tracks: [
      makeTrack({ id: 'drums', type: 'drums', inst: 'kit_elec', c: '--kick', vol: .8, sound: { tune: .5, decay: .5, tone: .6, rev: .15, kit: 'elec' },
        cells: [lib('drums', 'Solo hi-hat'), lib('drums', 'Groove 112'), lib('drums', 'Cuatro al suelo'), lib('drums', 'Breakbeat'), null] }),
      makeTrack({ id: 'bass', type: 'inst', inst: 'sbass', c: '--bass', vol: .72, sound: { cut: .45, res: .35, decay: .5, rev: 0 },
        cells: [null, lib('notes', 'Bajo demo'), lib('notes', 'Octavas'), lib('notes', 'Sincopado'), null] }),
      makeTrack({ id: 'synth', type: 'inst', inst: 'lead', c: '--synth', vol: .5, pan: .15, sound: { cut: .55, res: .2, decay: .5, rev: .4 },
        cells: [lib('notes', 'Notas largas'), null, lib('notes', 'Melodía demo'), lib('notes', 'Arpegio'), null] }),
      makeTrack({ id: 'piano', type: 'inst', inst: 'piano', c: '--perc', vol: .62, pan: -.1, sound: { cut: .6, res: .4, decay: .5, rev: .3 },
        cells: [lib('notes', 'Acordes La m – Fa'), null, lib('notes', 'Acordes rítmicos'), lib('notes', 'Acordes La m – Fa'), null] }),
      makeTrack({ id: 'keys', name: 'Loop de audio', type: 'audio', c: '--snare', vol: .55, pan: -.15, sound: { rev: .25 },
        cells: [null, null, lib('audio', 'Acordes eléctricos'), lib('audio', 'Pad cálido'), null] }),
      makeTrack({ id: 'live', name: 'Guitarra / Micro', type: 'audio', input: true, c: '--hat', vol: .75, sound: { rev: .2 } }),
    ],
  };
}

export const trackName = t => t.name || findInstrument(t.inst).name;
export const trackIcon = t => t.type === 'audio' ? 'audio' : t.type === 'pads' ? 'pads' : CAT_ICON[findInstrument(t.inst).cat];

/** Coloca una copia de un loop de la biblioteca en una casilla, si el tipo encaja. */
export function placeLoop(session, ti, si, type, item) {
  const t = session.tracks[ti];
  if (!t || t.type !== type) return false;
  t.cells[si] = cloneLoop(item);
  return true;
}

/** Mueve (o copia) un loop entre casillas de pistas del mismo tipo. */
export function moveLoop(session, from, to, copy) {
  const a = session.tracks[from.t], b = session.tracks[to.t];
  const c = a && a.cells[from.s];
  if (!c || !b || a.type !== b.type || (from.t === to.t && from.s === to.s)) return false;
  b.cells[to.s] = cloneLoop(c);
  if (!copy) {
    a.cells[from.s] = null;
    if (a.playing === from.s) { a.queued = -1; }
  }
  return true;
}

export const toggleStep = (cell, lane, i) => { cell.lanes[lane][i] ^= 1; return cell.lanes[lane][i]; };

/** Pone una nota de 1 paso, o quita la nota que ocupa esa casilla. */
export function toggleNoteAt(cell, i, m) {
  const hit = cell.notes.find(n => n.m === m && i >= n.s && i < n.s + n.l);
  if (hit) { cell.notes.splice(cell.notes.indexOf(hit), 1); return 'removed'; }
  cell.notes.push({ s: i, m, l: 1 });
  return 'added';
}
export function resizeNote(note, toIndex) {
  note.l = Math.min(STEPS - note.s, Math.max(1, toIndex - note.s + 1));
  return note;
}

/** Guarda una nota tocada en vivo, cuantizada al paso más cercano. */
export function recordNote(cell, fromPos, toPos, m) {
  const s = stepAt(fromPos), l = Math.min(STEPS - s, lengthBetween(fromPos, toPos));
  cell.notes = cell.notes.filter(n => !(n.m === m && n.s === s));
  cell.notes.push({ s, m, l });
}

export function setInstrument(track, I) {
  if (!I) return false;
  if (I.kit) {
    if (track.type !== 'drums') return false;
    track.inst = I.id; track.sound.kit = I.kit;
    return true;
  }
  if (track.type !== 'inst') return false;
  track.inst = I.id; track.low = I.low; track.oct = defaultOctave(I);
  track.cells.forEach(c => c && (c._fit = false));
  return true;
}

const NEW_COLORS = ['--snare', '--hat', '--perc', '--synth', '--bass', '--kick'];
export function addTrack(session, I) {
  const c = NEW_COLORS[session.tracks.length % NEW_COLORS.length];
  const t = I.kit
    ? makeTrack({ type: 'drums', inst: I.id, c, sound: { tune: .5, decay: .5, tone: .6, rev: .15, kit: I.kit } })
    : makeTrack({ type: 'inst', inst: I.id, c, sound: { cut: .6, res: .3, decay: .5, rev: .25 } });
  t.cells = Array(session.scenes.length).fill(null);
  const live = session.tracks.findIndex(x => x.input);
  session.tracks.splice(live < 0 ? session.tracks.length : live, 0, t);
  return t;
}

/** Pulsar una casilla. Devuelve 'start' si hay que arrancar el transporte, 'empty' si no hay loop. */
export function queueCell(session, ti, si, playing) {
  const t = session.tracks[ti];
  if (!t.cells[si]) return 'empty';
  if (!playing) { t.playing = -1; t.queued = si; return 'start'; }
  if (t.playing === si) t.queued = t.queued === -1 ? null : -1;
  else t.queued = si;
  return 'queued';
}
export function launchScene(session, si) {
  session.tracks.forEach(t => { t.queued = t.cells[si] ? si : -1; });
}
export function commitQueued(session) {
  session.tracks.forEach(t => {
    if (t.queued !== null) { t.playing = t.queued; t.queued = null; }
  });
}
export const isAudible = (session, t) => !t.mute && (!session.tracks.some(x => x.solo) || t.solo);

/** Pista de audio nueva justo después de `after` (para las pistas separadas). */
/** Pista Launchpad nueva (64 pads vacíos), justo después de `after`. */
export function addPadsTrack(session, after) {
  const t = makeTrack({ type: 'pads', name: 'Launchpad', banks: newBanks(), c: '--perc', vol: .75, sound: { rev: .1 } });
  t.cells = Array(session.scenes.length).fill(null);
  session.tracks.splice(session.tracks.indexOf(after) + 1, 0, t);
  return t;
}
export function addAudioTrack(session, name, after, o = {}) {
  const c = NEW_COLORS[session.tracks.length % NEW_COLORS.length];
  const t = makeTrack({ type: 'audio', name, c, vol: .7, sound: { rev: 0 }, ...o });
  t.cells = Array(session.scenes.length).fill(null);
  session.tracks.splice(session.tracks.indexOf(after) + 1, 0, t);
  return t;
}
