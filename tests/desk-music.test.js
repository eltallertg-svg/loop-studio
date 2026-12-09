import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mtof, noteName, isBlack, rowsToNotes, fitRange, stepAt, lengthBetween, defaultOctave } from '../js/desk/music.js';

test('mtof: La4 = 440 Hz y una octava duplica', () => {
  assert.equal(mtof(69), 440);
  assert.ok(Math.abs(mtof(81) - 880) < 1e-9);
  assert.ok(Math.abs(mtof(60) - 261.6256) < 1e-3);
});

test('noteName en español con octava', () => {
  assert.equal(noteName(60), 'Do4');
  assert.equal(noteName(69), 'La4');
  assert.equal(noteName(61), 'Do#4');
  assert.equal(noteName(36), 'Do2');
});

test('isBlack marca los sostenidos', () => {
  assert.deepEqual([60,61,62,63,64,65,66,67,68,69,70,71].map(isBlack),
    [false,true,false,true,false,false,true,false,true,false,true,false]);
});

test('rowsToNotes alarga cada nota hasta la siguiente, máximo 4 pasos', () => {
  const M = [45,43,40,38,36,33];
  assert.deepEqual(rowsToNotes([5,-1,-1,5,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1], M),
    [{ s:0, m:33, l:3 }, { s:3, m:33, l:4 }]);
});

test('fitRange deja la vista si todas las notas caben', () => {
  assert.equal(fitRange([{ s:0, m:50, l:1 }], 48, 24), 48);
  assert.equal(fitRange([], 48, 24), 48);
});

test('fitRange mueve la vista para que quepan todas las notas', () => {
  const low = fitRange([{ s:0, m:53, l:1 }, { s:0, m:64, l:1 }], 40, 24);
  assert.ok(low <= 53 && 64 < low + 24);
});

test('stepAt redondea al paso más cercano dentro del compás', () => {
  assert.equal(stepAt(0.4), 0);
  assert.equal(stepAt(0.6), 1);
  assert.equal(stepAt(15.7), 0);
  assert.equal(stepAt(33.2), 1);
  assert.equal(stepAt(-0.2), 0);
});

test('lengthBetween da al menos 1 paso y como mucho 16', () => {
  assert.equal(lengthBetween(3, 3.1), 1);
  assert.equal(lengthBetween(3, 6.2), 3);
  assert.equal(lengthBetween(0, 40), 16);
});

test('defaultOctave: los bajos tocan una octava más grave', () => {
  assert.equal(defaultOctave({ low:48, cat:'Teclados' }), 60);
  assert.equal(defaultOctave({ low:28, cat:'Bajos' }), 36);
});
