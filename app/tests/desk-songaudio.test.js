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
