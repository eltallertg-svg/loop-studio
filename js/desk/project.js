// Proyecto guardado: un documento JSON y, aparte, los audios grabados o importados (por referencia).
import { createSession, makeTrack, SCENES } from './model.js';
import { createSong } from './song.js';

const TRACK_KEYS = ['id', 'type', 'inst', 'name', 'c', 'vol', 'pan', 'mute', 'solo', 'sound', 'fx', 'input', 'low', 'oct', 'takes', 'brush'];
const clone = o => JSON.parse(JSON.stringify(o));

/** Convierte la sesión en {doc, audios}: doc es JSON puro; audios es un Map id → AudioBuffer. */
export function toProject(session, myAudio = []) {
  const audios = new Map();
  const ref = buf => {
    for (const [k, b] of audios) if (b === buf) return k;
    const k = 'a' + audios.size; audios.set(k, buf); return k;
  };
  const cell = c => {
    if (!c) return null;
    const { buf, _fit, ...rest } = c, o = clone(rest);
    if (buf && !c.gen) o.audio = ref(buf);
    return o;
  };
  const m = session.mastering || {};
  const doc = {
    version: 1,
    bpm: session.bpm, master: session.master ?? .7, songPos: session.songPos || 0, loopSong: session.loopSong !== false,
    scenes: [...session.scenes],
    mastering: { on: !!m.on, style: m.style || 'equilibrado', strength: m.strength ?? .8, analysis: m.analysis || null, result: m.result || null },
    song: clone(session.song || createSong(session.tracks)),
    tracks: session.tracks.map(t => {
      const o = {};
      TRACK_KEYS.forEach(k => { if (t[k] !== undefined) o[k] = clone(t[k]); });
      o.cells = t.cells.map(cell);
      return o;
    }),
    myAudio: myAudio.map(a => ({ name: a.name, bpm: a.bpm, audio: ref(a.buf) })),
  };
  return { doc, audios };
}

/** Reconstruye la sesión desde un documento y sus audios. */
export function fromProject(doc, audios) {
  const cell = c => c && (c.audio ? { ...c, buf: audios.get(c.audio) } : { ...c });
  const tracks = doc.tracks.map(t => makeTrack({ ...clone(t), cells: t.cells.map(cell) }));
  const session = {
    bpm: doc.bpm, master: doc.master, songPos: doc.songPos || 0, loopSong: doc.loopSong !== false,
    scenes: doc.scenes || [...SCENES], tracks, mode: 'loops',
    mastering: { ...doc.mastering, busy: false },
    song: doc.song,
  };
  const myAudio = (doc.myAudio || []).map(a => ({ name: a.name, bpm: a.bpm, buf: audios.get(a.audio) })).filter(a => a.buf);
  return { session, myAudio };
}

/** Proyecto nuevo: las mismas pistas, sin loops ni canción. */
export function emptyProjectSession() {
  const s = createSession();
  s.tracks.forEach(t => t.cells.fill(null));
  s.song = createSong(s.tracks);
  s.master = .7; s.songPos = 0; s.loopSong = true; s.mode = 'loops';
  s.mastering = { on: false, style: 'equilibrado', strength: .8, analysis: null, result: null };
  return s;
}
