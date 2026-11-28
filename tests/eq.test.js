import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freqToX, xToFreq, gainToY, yToGain, clampBand, defaultEq } from '../js/eq.js';

test('freqToX y xToFreq', () => {
  assert.equal(freqToX(20), 0);
  assert.ok(Math.abs(freqToX(20000) - 340) < 1e-9);
  assert.ok(Math.abs(xToFreq(freqToX(1000)) - 1000) < .01);
});
test('gainToY y yToGain', () => {
  assert.equal(gainToY(0), 95);
  assert.ok(Math.abs(yToGain(gainToY(7.5)) - 7.5) < 1e-9);
});
test('clampBand acota y redondea', () => {
  assert.deepEqual(clampBand(0, 10, 20), { f: 30, g: 15 });
  assert.deepEqual(clampBand(1, 9000, -3.3), { f: 6000, g: -3.5 });
  assert.deepEqual(clampBand(2, 1000, 0.2), { f: 2000, g: 0 });
});
test('defaultEq', () => {
  assert.deepEqual(defaultEq(), [{ f: 100, g: 0 }, { f: 1000, g: 0 }, { f: 8000, g: 0 }]);
});
