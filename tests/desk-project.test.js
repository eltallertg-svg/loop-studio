import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, makeTrack } from '../js/desk/model.js';
import { createSong, paint } from '../js/desk/song.js';
import { toProject, fromProject, emptyProjectSession } from '../js/desk/project.js';
import { encodeWav } from '../js/desk/wav.js';
import { flashback } from '../js/desk/flashback.js';

const fakeBuf = (v = .5) => ({ sampleRate: 44100, numberOfChannels: 1, length: 4, getChannelData: () => new Float32Array([v, v, v, v]) });

function demo() {
  const s = createSession();
  s.song = createSong(s.tracks); paint(s.song, s.tracks[0], 2, 1);
  s.master = .6; s.mastering = { on: true, style: 'potente', strength: .5, analysis: { low: 1, mid: 2, high: 3, rms: -14 }, result: { low: 1, mid: 0, high: 2, gain: 3 }, busy: true };
  const live = s.tracks.at(-1);
  live.cells[0] = { name: 'Toma 1', buf: fakeBuf(), bpm: 112 };
  live.cells[1] = live.cells[0];
  live._lvl = {}; live.stream = {}; live.inOn = true; live.playing = 2;
  s.tracks[1].fx.comp.on = true;
  return s;
}

test('toProject guarda lo necesario y comparte los audios repetidos', () => {
  const { doc, audios } = toProject(demo(), [{ name: 'Mío', bpm: 90, buf: fakeBuf(.2) }]);
  const json = JSON.parse(JSON.stringify(doc));
  assert.equal(json.version, 1);
  assert.equal(audios.size, 2);
  const live = json.tracks.at(-1);
  assert.equal(live.cells[0].audio, live.cells[1].audio);
  assert.equal(live._lvl, undefined); assert.equal(live.stream, undefined); assert.equal(live.inOn, undefined); assert.equal(live.playing, undefined);
  assert.equal(json.tracks[4].cells[2].gen, 'chords', 'los loops generados guardan solo cómo generarse');
  assert.equal(json.tracks[4].cells[2].audio, undefined);
  assert.equal(json.mastering.busy, undefined);
  assert.equal(json.myAudio[0].name, 'Mío');
});

test('fromProject devuelve una sesión equivalente', () => {
  const s = demo(), { doc, audios } = toProject(s, [{ name: 'Mío', bpm: 90, buf: fakeBuf(.2) }]);
  const { session, myAudio } = fromProject(JSON.parse(JSON.stringify(doc)), audios);
  assert.equal(session.tracks.length, s.tracks.length);
  assert.equal(session.tracks.at(-1).cells[0].buf, s.tracks.at(-1).cells[0].buf);
  assert.equal(session.tracks.at(-1).playing, -1);
  assert.equal(session.tracks[1].fx.comp.on, true);
  assert.equal(session.song.lanes.drums[2], 1);
  assert.equal(session.master, .6);
  assert.equal(session.mastering.style, 'potente');
  assert.ok(Math.abs(myAudio[0].buf.getChannelData()[0] - .2) < 1e-6);
});

test('los ids cargados no chocan con pistas nuevas', () => {
  const { doc, audios } = toProject(demo());
  doc.tracks[0].id = 't900';
  fromProject(doc, audios);
  assert.notEqual(makeTrack({ type: 'inst', inst: 'piano' }).id, 't900');
});

test('emptyProjectSession: mismas pistas, sin loops ni canción', () => {
  const s = emptyProjectSession();
  assert.equal(s.tracks.length, 6);
  assert.ok(s.tracks.every(t => t.cells.every(c => c === null)));
  assert.ok(Object.values(s.song.lanes).every(l => l.every(v => v === -1)));
});

test('encodeWav escribe una cabecera RIFF correcta y muestras de 16 bits', () => {
  const ab = encodeWav([new Float32Array([0, 1, -1, .5]), new Float32Array([0, 0, 0, 0])], 48000, 16, false);
  const v = new DataView(ab), str = (o, n) => String.fromCharCode(...new Uint8Array(ab, o, n));
  assert.equal(str(0, 4), 'RIFF'); assert.equal(str(8, 4), 'WAVE'); assert.equal(str(36, 4), 'data');
  assert.equal(v.getUint16(22, true), 2); assert.equal(v.getUint32(24, true), 48000); assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), 4 * 2 * 2);
  assert.equal(ab.byteLength, 44 + 16);
  assert.deepEqual([v.getInt16(44, true), v.getInt16(48, true), v.getInt16(52, true), v.getInt16(56, true)], [0, 32767, -32767, 16384]);
});

test('encodeWav a 24 bits', () => {
  const ab = encodeWav([new Float32Array([1, -1])], 44100, 24, false), v = new DataView(ab);
  assert.equal(v.getUint16(34, true), 24); assert.equal(ab.byteLength, 44 + 6);
  assert.equal(v.getUint8(44) | v.getUint8(45) << 8 | v.getInt8(46) << 16, 8388607);
});

test('flashback recoge las notas del último compás tocado', () => {
  const ev = [
    { track: 'piano', m: 60, from: 3, to: 4 },
    { track: 'piano', m: 62, from: 16.2, to: 18 },
    { track: 'piano', m: 64, from: 20, to: 23.9 },
    { track: 'piano', m: 67, from: 29.8, to: 33 },
  ];
  const r = flashback(ev);
  assert.equal(r.track, 'piano');
  assert.deepEqual(r.notes, [{ s: 0, m: 62, l: 2 }, { s: 4, m: 64, l: 4 }, { s: 14, m: 67, l: 2 }]);
});

test('flashback de batería', () => {
  const r = flashback([{ track: 'drums', lane: 'kick', from: 0 }, { track: 'drums', lane: 'snare', from: 4.3 }, { track: 'drums', lane: 'kick', from: 8 }]);
  assert.equal(r.track, 'drums');
  assert.deepEqual(r.hits, [{ lane: 'kick', s: 0 }, { lane: 'snare', s: 4 }, { lane: 'kick', s: 8 }]);
  assert.equal(flashback([]), null);
});

test('el sampler y los pads con muestra se guardan con su audio', () => {
  const s = demo(), b1 = fakeBuf(.3), b2 = fakeBuf(.4);
  s.tracks.splice(1, 0, makeTrack({ type: 'inst', inst: 'sampler', c: '--hat', sound: { cut: .5, res: .2, decay: .5, rev: 0 },
    sample: { name: 'Voz', buf: b1, root: 62, tune: 0, start: .1, end: .9, mode: 'slice', loop: false, loopStart: .3, loopEnd: .9, attack: .01, slices: [0, .5] } }));
  s.tracks[0].pads = { snare: { name: 'Palmada', buf: b2 } };
  const { doc, audios } = toProject(s);
  const json = JSON.parse(JSON.stringify(doc));
  assert.equal(json.tracks[1].sample.buf, undefined);
  assert.equal(audios.get(json.tracks[1].sample.audio), b1);
  assert.equal(audios.get(json.tracks[0].pads.snare.audio), b2);
  const { session } = fromProject(json, audios);
  assert.equal(session.tracks[1].sample.buf, b1);
  assert.deepEqual(session.tracks[1].sample.slices, [0, .5]);
  assert.equal(session.tracks[1].sample.root, 62);
  assert.equal(session.tracks[0].pads.snare.buf, b2);
  assert.equal(session.tracks[0].pads.snare.name, 'Palmada');
});

test('se guardan la tonalidad y el audio original de una toma afinada', () => {
  const s = demo(), orig = fakeBuf(.1), fixed = fakeBuf(.2);
  s.key = { root: 7, minor: false };
  s.tracks.at(-1).cells[2] = { name: 'Voz', buf: fixed, orig, bpm: 112, tune: { amount: .8, speed: .3, scale: 'key' }, _chords: [] };
  const { doc, audios } = toProject(s);
  const json = JSON.parse(JSON.stringify(doc)), cell = json.tracks.at(-1).cells[2];
  assert.deepEqual(json.key, { root: 7, minor: false });
  assert.equal(cell._chords, undefined); assert.equal(cell.orig, undefined);
  assert.equal(audios.get(cell.origAudio), orig);
  const { session } = fromProject(json, audios);
  assert.deepEqual(session.key, { root: 7, minor: false });
  const back = session.tracks.at(-1).cells[2];
  assert.equal(back.buf, fixed); assert.equal(back.orig, orig); assert.equal(back.tune.amount, .8);
  assert.deepEqual(emptyProjectSession().key, { root: 9, minor: true });
});

test('los datos internos de una casilla (_algo) no se guardan ni se copian', async () => {
  const { cloneLoop } = await import('../js/desk/model.js');
  const orig = fakeBuf(.1), c = { name: 'Voz', buf: fakeBuf(.2), orig, bpm: 112, _f0: new Float32Array(3), _f0src: orig, _chords: [] };
  const k = cloneLoop(c);
  assert.equal(k.orig, orig); assert.equal(k._f0, undefined); assert.equal(k._chords, undefined);
  const s = demo(); s.tracks.at(-1).cells[3] = c;
  const json = JSON.parse(JSON.stringify(toProject(s).doc)).tracks.at(-1).cells[3];
  assert.deepEqual(Object.keys(json).filter(x => x.startsWith('_')), []);
});

import { addPadsTrack } from '../js/desk/model.js';
import { seedDemo, demoPattern } from '../js/desk/audio/padsounds.js';
test('pads track round-trips', () => {
  const s = createSession(), t = addPadsTrack(s, s.tracks.at(-1)), rec = { duration: 1, tag: 'mic' };
  seedDemo(t); t.banks[0][0].buf = { duration: .5, tag: 'demo' };
  Object.assign(t.banks[2][7], { buf: rec, name: 'Grabación 8', pitch: 3, _tmp: 1 });
  t.cells[1] = demoPattern();
  const { doc, audios } = toProject(s);
  assert.equal(audios.size, 1);
  const dt = doc.tracks.find(x => x.type === 'pads');
  assert.equal(dt.banks[0][0].audio, undefined); assert.equal(dt.banks[2][7]._tmp, undefined);
  const back = fromProject(doc, audios).session.tracks.find(x => x.type === 'pads');
  assert.equal(back.banks[2][7].buf, rec); assert.equal(back.banks[2][7].pitch, 3);
  assert.equal(back.banks[0][0].gen, 'kick'); assert.equal(back.banks[0][0].buf, undefined);
  assert.deepEqual(back.cells[1].hits, t.cells[1].hits);
});
test('old project without pads loads', () => {
  const s = createSession(), { doc, audios } = toProject(s);
  const back = fromProject(doc, audios).session;
  assert.ok(back.tracks.every(x => x.banks === undefined));
});

import { replaceSound } from '../js/desk/launchpad.js';
test('recording into a demo pad survives save and reload', () => {
  const s = createSession(), t = addPadsTrack(s, s.tracks.at(-1)), rec = { duration: 1, tag: 'mic' };
  seedDemo(t);
  replaceSound(t.banks[0][0], { buf: rec, name: 'Grabación 1' });
  const { doc, audios } = toProject(s);
  const back = fromProject(doc, audios).session.tracks.find(x => x.type === 'pads');
  assert.equal(back.banks[0][0].buf, rec); assert.equal(back.banks[0][0].gen, undefined); assert.equal(back.banks[0][0].c, t.banks[0][0].c);
});

test('una canción importada y un loop de varios compases se guardan enteros', () => {
  const s = demo(), t = makeTrack({ type: 'audio', name: 'Mi tema', c: '--blue' });
  t.cells[0] = { name: 'Mi tema', buf: fakeBuf(.3), bpm: 95.9, off: .383, bars: 72, long: true };
  t.cells[1] = { name: 'Loop', buf: fakeBuf(.1), bpm: 120, bars: 4 };
  s.tracks.push(t); s.song.lanes[t.id] = Array(s.song.bars).fill(-1); paint(s.song, t, 0, 0); paint(s.song, t, 1, 0);
  const { doc, audios } = toProject(s, [{ name: 'Mío', bpm: 90, bars: 3, buf: fakeBuf(.2) }]);
  const { session, myAudio } = fromProject(JSON.parse(JSON.stringify(doc)), audios);
  const n = session.tracks.at(-1);
  assert.deepEqual({ ...n.cells[0], buf: 0 }, { name: 'Mi tema', buf: 0, bpm: 95.9, off: .383, bars: 72, long: true });
  assert.equal(n.cells[1].bars, 4);
  assert.ok(Math.abs(n.cells[0].buf.getChannelData()[0] - .3) < 1e-6);
  assert.deepEqual(session.song.lanes[n.id].slice(0, 3), [0, 0, -1]);
  assert.equal(myAudio[0].bars, 3);
});

test('multi-bar loops saved before «bars» existed get their bars back', () => {
  const s = demo(), t = makeTrack({ type: 'audio', name: 'Viejo', c: '--blue' });
  const buf = { ...fakeBuf(.3), duration: 8 };
  t.cells[0] = { name: 'Viejo', buf, bpm: 120 }; // 8 s a 120 BPM = 4 compases
  t.cells[1] = { name: 'Uno', buf: { ...fakeBuf(.3), duration: 240 / 112 }, bpm: 112 };
  s.tracks.push(t);
  const { doc, audios } = toProject(s, [{ name: 'Mío', bpm: 60, buf: { ...fakeBuf(.2), duration: 16 } }]);
  audios.forEach((v, k) => audios.set(k, { ...v, duration: v === undefined ? 0 : v.duration }));
  const { session, myAudio } = fromProject(JSON.parse(JSON.stringify(doc)), audios);
  const n = session.tracks.at(-1);
  assert.equal(n.cells[0].bars, 4); assert.equal(n.cells[1].bars ?? 1, 1); assert.equal(myAudio[0].bars, 4);
});
