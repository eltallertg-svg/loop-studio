import test from 'node:test';
import assert from 'node:assert/strict';
import { audioSlice, cellBar, loopBars } from '../js/desk/songaudio.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);

test('audioSlice bar k', () => {
  const v = audioSlice({ buf: { duration: 20 }, bpm: 120, bars: 8, off: .5 }, 3, 120);
  near(v.offset, 6.5); near(v.dur, 2); near(v.rate, 1);
});
test('audioSlice wraps', () => {
  const c = { buf: { duration: 20 }, bpm: 120, bars: 4 };
  near(audioSlice(c, 5, 120).offset, audioSlice(c, 1, 120).offset);
});
test('audioSlice past end', () => {
  assert.equal(audioSlice({ buf: { duration: 3 }, bpm: 120, bars: 4 }, 2, 120), null);
});
test('audioSlice default single bar', () => {
  const v = audioSlice({ buf: { duration: 2.14 }, bpm: 112 }, 7, 100);
  near(v.offset, 0); near(v.rate, 100 / 112);
});
test('cellBar mid-region', () => {
  const t = { id: 'a', cells: [{}] }, song = { bars: 8, lanes: { a: [-1, 0, 0, 0, 0, -1, 0, 0] } };
  assert.equal(cellBar(song, t, 3), 2); assert.equal(cellBar(song, t, 7), 1); assert.equal(cellBar(song, t, 0), 0);
});
test('loopBars', () => {
  assert.equal(loopBars(8, 120), 4); assert.equal(loopBars(100, 120), 8); assert.equal(loopBars(.5, 120), 1);
});

import { songCell, placeSong } from '../js/desk/songaudio.js';
import { createSong } from '../js/desk/song.js';
test('songCell bars', () => {
  const c = songCell('Mi tema', { duration: 61 }, { bpm: 120, off: .5 });
  assert.equal(c.bars, 31); assert.equal(c.long, true); assert.equal(c.bpm, 120); assert.equal(c.off, .5); assert.equal(c.name, 'Mi tema');
});
test('placeSong paints', () => {
  const t = { id: 'x', cells: [{ name: 's' }] }, song = createSong([t]);
  placeSong(song, t, 0, 31);
  assert.ok(song.bars >= 31); assert.ok(song.lanes.x.slice(0, 31).every(v => v === 0)); assert.equal(song.lanes.x[31] ?? -1, -1);
});

import { sliceBars } from '../js/desk/songaudio.js';
test('sliceBars', () => {
  const c = { buf: { duration: 30 }, bpm: 120, off: .5 };
  assert.deepEqual(sliceBars(c, 3, 2), { start: 6.5, end: 10.5 });
  assert.deepEqual(sliceBars(c, 14, 4), { start: 28.5, end: 30 });
  assert.deepEqual(sliceBars(c, 20, 1), { start: 30, end: 30 });
});

import { refitBars } from '../js/desk/songaudio.js';
test('a long song does not wrap past its end', () => {
  assert.equal(audioSlice({ buf: { duration: 100 }, bpm: 120, bars: 4, long: true }, 5, 120), null);
});
test('refitBars resizes the regions that were the whole song', () => {
  const t = { id: 'x', cells: [{}] }, song = createSong([t], 16);
  placeSong(song, t, 0, 6); placeSong(song, t, 0, 2); // 0..5
  for (let b = 10; b < 12; b++) song.lanes.x[b] = 0;    // un trozo de 2 compases aparte
  refitBars(song, t, 0, 6, 8);
  assert.equal(song.lanes.x.slice(0, 12).join(','), '0,0,0,0,0,0,0,0,-1,-1,0,0');
  refitBars(song, t, 0, 8, 3);
  assert.equal(song.lanes.x.slice(0, 12).join(','), '0,0,0,-1,-1,-1,-1,-1,-1,-1,0,0');
});

import { loopBar, twinsOf } from '../js/desk/songaudio.js';
test('loopBar restarts when the same cell is relaunched after stopping', () => {
  const tk = { playing: 2 };
  assert.deepEqual([loopBar(tk), loopBar(tk), loopBar(tk)], [0, 1, 2]);
  tk.playing = -1; assert.equal(loopBar(tk), -1);
  tk.playing = 2; assert.equal(loopBar(tk), 0);
  tk.playing = 3; assert.equal(loopBar(tk), 0);
});
test('twinsOf finds the parts of the same song', () => {
  const a = { long: true, buf: { duration: 40 } }, b = { long: true, buf: { duration: 40.02 } }, c = { long: true, buf: { duration: 60 } }, d = { buf: { duration: 40 } };
  const s = { tracks: [{ cells: [a, null] }, { cells: [b] }, { cells: [c, d] }] };
  assert.deepEqual(twinsOf(s, a), [a, b]);
});
