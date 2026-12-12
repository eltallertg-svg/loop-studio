// Proyecto guardado: un documento JSON y, aparte, los audios grabados o importados (por referencia).
import { createSession, makeTrack, SCENES } from './model.js';
import { createSong } from './song.js';

const TRACK_KEYS = ['id', 'type', 'inst', 'name', 'c', 'vol', 'pan', 'mute', 'solo', 'sound', 'fx', 'input', 'low', 'oct', 'takes', 'brush'];
const withAudio = (o, ref) => { if (!o) return o; const { buf, ...rest } = o, c = clone(rest); if (buf) c.audio = ref(buf); return c; };
/** Loops de varios compases guardados antes de que existiera `bars`: se calculan con su tempo. */
const oldBars = o => {
  if (o && o.buf && o.bpm && !o.bars && o.buf.duration) { const b = Math.round(o.buf.duration * o.bpm / 240); if (b > 1) o.bars = Math.min(8, b); }
  return o;
};
const withBuf = (o, audios) => { if (!o) return o; const { audio, ...rest } = o; return audio && audios.get(audio) ? { ...rest, buf: audios.get(audio) } : rest; };
const clone = o => JSON.parse(JSON.stringify(o));
const noTmp = o => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_')));
/** Un pad del Launchpad: los sonidos de ejemplo (gen) se regeneran al abrir, no se guarda su audio. */
const padDoc = (p, ref) => { const q = noTmp(p); if (q.gen) delete q.buf; return withAudio(q, ref); };

/** Convierte la sesión en {doc, audios}: doc es JSON puro; audios es un Map id → AudioBuffer. */
export function toProject(session, myAudio = []) {
  const audios = new Map();
  const ref = buf => {
    for (const [k, b] of audios) if (b === buf) return k;
    const k = 'a' + audios.size; audios.set(k, buf); return k;
  };
  const cell = c => {
    if (!c) return null;
    const { buf, orig, ...all } = c, rest = Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith('_'))), o = clone(rest);
    if (buf && !c.gen) o.audio = ref(buf);
    if (orig) o.origAudio = ref(orig);
    return o;
  };
  const m = session.mastering || {};
  const doc = {
    version: 1,
    bpm: session.bpm, key: session.key || { root: 9, minor: true }, master: session.master ?? .7, songPos: session.songPos || 0, loopSong: session.loopSong !== false,
    scenes: [...session.scenes],
    mastering: { on: !!m.on, style: m.style || 'equilibrado', strength: m.strength ?? .8, analysis: m.analysis || null, result: m.result || null },
    song: clone(session.song || createSong(session.tracks)),
    tracks: session.tracks.map(t => {
      const o = {};
      TRACK_KEYS.forEach(k => { if (t[k] !== undefined) o[k] = clone(t[k]); });
      o.cells = t.cells.map(cell);
      if (t.sample) o.sample = withAudio(t.sample, ref);
      if (t.banks) o.banks = t.banks.map(bank => bank.map(p => padDoc(p, ref)));
      if (t.pads) o.pads = Object.fromEntries(Object.entries(t.pads).filter(([, p]) => p && p.buf).map(([k, p]) => [k, withAudio(p, ref)]));
      return o;
    }),
    myAudio: myAudio.map(a => ({ name: a.name, bpm: a.bpm, ...(a.bars ? { bars: a.bars } : {}), audio: ref(a.buf) })),
  };
  return { doc, audios };
}

/** Reconstruye la sesión desde un documento y sus audios. */
export function fromProject(doc, audios) {
  const cell = c => {
    if (!c) return c;
    const { audio, origAudio, ...rest } = c, o = { ...rest };
    if (audio) o.buf = audios.get(audio);
    if (origAudio && audios.get(origAudio)) o.orig = audios.get(origAudio);
    return oldBars(o);
  };
  const tracks = doc.tracks.map(t => {
    const o = { ...clone(t), cells: t.cells.map(cell) };
    if (t.sample) o.sample = withBuf(t.sample, audios);
    if (t.banks) o.banks = t.banks.map(bank => bank.map(p => withBuf(p, audios)));
    if (t.pads) o.pads = Object.fromEntries(Object.entries(t.pads).map(([k, p]) => [k, withBuf(p, audios)]).filter(([, p]) => p.buf));
    return makeTrack(o);
  });
  const session = {
    bpm: doc.bpm, key: doc.key || { root: 9, minor: true }, master: doc.master, songPos: doc.songPos || 0, loopSong: doc.loopSong !== false,
    scenes: doc.scenes || [...SCENES], tracks, mode: 'loops',
    mastering: { ...doc.mastering, busy: false },
    song: doc.song,
  };
  const myAudio = (doc.myAudio || []).map(a => ({ name: a.name, bpm: a.bpm, ...(a.bars ? { bars: a.bars } : {}), buf: audios.get(a.audio) })).filter(a => a.buf).map(oldBars);
  return { session, myAudio };
}

/** Proyecto nuevo: las mismas pistas, sin loops ni canción. */
export function emptyProjectSession() {
  const s = createSession();
  s.tracks.forEach(t => t.cells.fill(null));
  s.song = createSong(s.tracks);
  s.key = { root: 9, minor: true }; s.master = .7; s.songPos = 0; s.loopSong = true; s.mode = 'loops';
  s.mastering = { on: false, style: 'equilibrado', strength: .8, analysis: null, result: null };
  return s;
}
