import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../js/desk/model.js';
import { createSong, paint, sceneAt, songLength, regions, appendSection, recordBar, eraseRegion, demoSong } from '../js/desk/song.js';

const setup = () => { const s = createSession(); s.song = createSong(s.tracks); return s; };

test('una canción nueva está vacía', () => {
  const s = setup();
  assert.equal(songLength(s.song), 0);
  assert.equal(sceneAt(s.song, s.tracks[0], 0), -1);
});

test('paint pone un loop existente en un compás y -1 lo borra', () => {
  const s = setup(), drums = s.tracks[0];
  assert.equal(paint(s.song, drums, 3, 1), true);
  assert.equal(sceneAt(s.song, drums, 3), 1);
  assert.equal(songLength(s.song), 4);
  assert.equal(paint(s.song, drums, 3, 4), false, 'la casilla 4 de batería está vacía');
  paint(s.song, drums, 3, -1);
  assert.equal(songLength(s.song), 0);
});

test('paint amplía la canción si hace falta', () => {
  const s = setup();
  paint(s.song, s.tracks[0], s.song.bars + 3, 0);
  assert.ok(s.song.bars >= 36);
});

test('sceneAt ignora loops que ya no existen', () => {
  const s = setup(), bass = s.tracks[1];
  paint(s.song, bass, 0, 1);
  bass.cells[1] = null;
  assert.equal(sceneAt(s.song, bass, 0), -1);
});

test('regions junta compases seguidos del mismo loop', () => {
  const s = setup(), d = s.tracks[0];
  [0, 1, 2].forEach(b => paint(s.song, d, b, 1));
  paint(s.song, d, 3, 2); paint(s.song, d, 5, 2);
  assert.deepEqual(regions(s.song, d), [{ start: 0, len: 3, scene: 1 }, { start: 3, len: 1, scene: 2 }, { start: 5, len: 1, scene: 2 }]);
});

test('appendSection añade una escena al final, solo en pistas con loop', () => {
  const s = setup();
  assert.equal(appendSection(s.song, s.tracks, 1, 4), 0);
  assert.equal(appendSection(s.song, s.tracks, 2, 8), 4);
  assert.equal(songLength(s.song), 12);
  assert.equal(sceneAt(s.song, s.tracks[0], 11), 2);
  assert.equal(sceneAt(s.song, s.tracks[4], 0), -1, 'el audio no tiene loop en Estrofa');
});

test('eraseRegion borra la región entera que toca ese compás', () => {
  const s = setup(), d = s.tracks[0];
  [0, 1, 2, 3].forEach(b => paint(s.song, d, b, 1)); paint(s.song, d, 4, 2);
  eraseRegion(s.song, d, 2);
  assert.deepEqual(regions(s.song, d), [{ start: 4, len: 1, scene: 2 }]);
});

test('recordBar copia lo que suena en el modo Loops', () => {
  const s = setup();
  s.tracks.forEach(t => { t.playing = -1; });
  s.tracks[0].playing = 2; s.tracks[1].playing = 2;
  recordBar(s.song, s.tracks, 6);
  assert.equal(sceneAt(s.song, s.tracks[0], 6), 2);
  assert.equal(sceneAt(s.song, s.tracks[1], 6), 2);
  assert.equal(sceneAt(s.song, s.tracks[2], 6), -1);
});

test('demoSong arma Intro, Estrofa, Estribillo y Final', () => {
  const s = createSession(); s.song = demoSong(s.tracks);
  assert.equal(songLength(s.song), 24);
  assert.equal(sceneAt(s.song, s.tracks[0], 0), 0);
  assert.equal(sceneAt(s.song, s.tracks[0], 23), 3);
});
