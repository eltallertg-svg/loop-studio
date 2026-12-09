import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INSTRUMENTS, LIBRARY, createSession, placeLoop, moveLoop, toggleStep, toggleNoteAt, resizeNote,
  recordNote, setInstrument, addTrack, queueCell, launchScene, commitQueued, isAudible, emptyLoop, findInstrument,
} from '../js/desk/model.js';

const byId = (s, id) => s.tracks.find(t => t.id === id);

test('hay 16 instrumentos (con el sampler), 3 de ellos kits', () => {
  assert.equal(INSTRUMENTS.length, 16);
  assert.equal(INSTRUMENTS.filter(i => i.kit).length, 3);
});

test('la sesión nueva trae batería, bajo, synth, piano, audio y entrada', () => {
  const s = createSession();
  assert.deepEqual(s.tracks.map(t => t.type), ['drums','inst','inst','inst','audio','audio']);
  assert.equal(s.tracks.at(-1).input, true);
  assert.equal(s.scenes.length, 5);
  s.tracks.forEach(t => assert.equal(t.cells.length, 5));
});

test('placeLoop solo acepta loops del mismo tipo y copia los datos', () => {
  const s = createSession(), drums = byId(s, 'drums');
  const item = LIBRARY.drums[0];
  assert.equal(placeLoop(s, 0, 4, 'drums', item), true);
  drums.cells[4].lanes.kick[1] = 1;
  assert.equal(item.lanes.kick[1], 0, 'la biblioteca no cambia');
  assert.equal(placeLoop(s, 0, 4, 'inst', LIBRARY.notes[0]), false);
});

test('moveLoop mueve o copia dentro del mismo tipo', () => {
  const s = createSession();
  const name = s.tracks[1].cells[1].name;
  assert.equal(moveLoop(s, { t:1, s:1 }, { t:1, s:4 }, false), true);
  assert.equal(s.tracks[1].cells[1], null);
  assert.equal(s.tracks[1].cells[4].name, name);
  assert.equal(moveLoop(s, { t:1, s:4 }, { t:2, s:1 }, true), true);
  assert.ok(s.tracks[1].cells[4] && s.tracks[2].cells[1]);
  assert.notEqual(s.tracks[1].cells[4], s.tracks[2].cells[1]);
  assert.equal(moveLoop(s, { t:1, s:4 }, { t:0, s:4 }, false), false, 'notas no van a batería');
});

test('toggleStep alterna un paso', () => {
  const c = emptyLoop('drums');
  toggleStep(c, 'snare', 4); assert.equal(c.lanes.snare[4], 1);
  toggleStep(c, 'snare', 4); assert.equal(c.lanes.snare[4], 0);
});

test('toggleNoteAt añade, y quita la nota que cubre esa casilla', () => {
  const c = emptyLoop('inst');
  assert.equal(toggleNoteAt(c, 2, 60), 'added');
  resizeNote(c.notes[0], 5);
  assert.deepEqual(c.notes[0], { s:2, m:60, l:4 });
  assert.equal(toggleNoteAt(c, 4, 60), 'removed');
  assert.equal(c.notes.length, 0);
});

test('resizeNote no pasa del final del compás', () => {
  const n = { s:14, m:60, l:1 };
  resizeNote(n, 40); assert.equal(n.l, 2);
  resizeNote(n, 3); assert.equal(n.l, 1);
});

test('recordNote cuantiza y sustituye la misma nota en el mismo paso', () => {
  const c = emptyLoop('inst');
  recordNote(c, 16 * 3 + 4.2, 16 * 3 + 6.1, 62);
  assert.deepEqual(c.notes, [{ s:4, m:62, l:2 }]);
  recordNote(c, 4, 5, 62);
  assert.deepEqual(c.notes, [{ s:4, m:62, l:1 }]);
});

test('setInstrument respeta el tipo de pista', () => {
  const s = createSession();
  assert.equal(setInstrument(byId(s, 'drums'), findInstrument('piano')), false);
  assert.equal(setInstrument(byId(s, 'drums'), findInstrument('kit_808')), true);
  assert.equal(byId(s, 'drums').sound.kit, '808');
  const bass = byId(s, 'bass');
  assert.equal(setInstrument(bass, findInstrument('ebass')), true);
  assert.equal(bass.inst, 'ebass');
  assert.equal(setInstrument(byId(s, 'keys'), findInstrument('piano')), false, 'pista de audio');
});

test('addTrack crea la pista antes de la de entrada', () => {
  const s = createSession();
  const t = addTrack(s, findInstrument('strings'));
  assert.equal(s.tracks.at(-1).input, true);
  assert.equal(s.tracks.at(-2), t);
  assert.equal(t.type, 'inst');
  assert.equal(addTrack(s, findInstrument('kit_ac')).type, 'drums');
});

test('queueCell: parado arranca; sonando pone en cola o prepara la parada', () => {
  const s = createSession(), t = s.tracks[0];
  assert.equal(queueCell(s, 0, 1, false), 'start'); assert.equal(t.queued, 1);
  commitQueued(s); assert.equal(t.playing, 1);
  queueCell(s, 0, 2, true); assert.equal(t.queued, 2);
  queueCell(s, 0, 1, true); assert.equal(t.queued, -1, 'pulsar la que suena la para');
  queueCell(s, 0, 1, true); assert.equal(t.queued, null, 'otra vez: cancela la parada');
  assert.equal(queueCell(s, 0, 4, true), 'empty');
});

test('launchScene pone en cola la columna y para las pistas sin loop', () => {
  const s = createSession();
  s.tracks.forEach(t => { t.playing = 0; });
  launchScene(s, 1);
  commitQueued(s);
  s.tracks.forEach(t => assert.equal(t.playing, t.cells[1] ? 1 : -1));
});

test('isAudible: mute y solo', () => {
  const s = createSession();
  s.tracks[1].mute = true;
  assert.equal(isAudible(s, s.tracks[1]), false);
  assert.equal(isAudible(s, s.tracks[0]), true);
  s.tracks[2].solo = true;
  assert.equal(isAudible(s, s.tracks[0]), false);
  assert.equal(isAudible(s, s.tracks[2]), true);
});
