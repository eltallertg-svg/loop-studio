import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatKnob, formatDb, gainToDb, tuneRatio, toneHz, BASS_ROWS, SYNTH_ROWS, panValue, decayMult, cutoffHz, resQ } from '../js/music.js';

test('formatKnob pan', () => {
  assert.equal(formatKnob('mix.kick.pan', .5), 'C');
  assert.equal(formatKnob('mix.kick.pan', .35), 'I 30');
  assert.equal(formatKnob('mix.kick.pan', .8), 'D 60');
});
test('formatKnob afinación en semitonos', () => {
  assert.equal(formatKnob('sound.kick.tune', .75), '+6 st');
  assert.equal(formatKnob('sound.kick.tune', .25), '−6 st');
  assert.equal(formatKnob('sound.kick.tune', .5), '0 st');
});
test('formatKnob porcentaje', () => {
  assert.equal(formatKnob('sound.kick.decay', .42), '42%');
});
test('formatDb', () => {
  assert.equal(formatDb(gainToDb(0)), '−∞');
  assert.equal(formatDb(gainToDb(.7)), '−3.1');
  assert.equal(formatDb(gainToDb(1)), '0.0');
});
test('mapeos de mandos', () => {
  assert.equal(tuneRatio(1), 2);
  assert.equal(tuneRatio(0), .5);
  assert.equal(toneHz(1), 20000);
  assert.equal(panValue(0), -1);
  assert.equal(decayMult(.5), 1);
  assert.equal(cutoffHz(1, 'bass'), 4200);
  assert.equal(cutoffHz(0, 'synth'), 300);
  assert.equal(resQ(1, 'bass'), 18.5);
});
test('escalas de 6 filas', () => {
  assert.deepEqual(BASS_ROWS.map(r => r.name), ['La', 'Sol', 'Mi', 'Re', 'Do', 'La']);
  assert.equal(BASS_ROWS[0].hz, 110);
  assert.equal(SYNTH_ROWS[5].hz, 440);
});
