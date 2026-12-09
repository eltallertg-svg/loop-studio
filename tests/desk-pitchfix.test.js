import test from 'node:test';
import assert from 'node:assert/strict';
import { pitchTrack, correctionCurve, correctPitch, toMidi } from '../js/desk/pitchfix.js';

const SR = 22050;
const tone = (hz, secs = 1) => Float32Array.from({ length: SR * secs }, (_, i) => .5 * Math.sin(2 * Math.PI * hz * i / SR) + .2 * Math.sin(4 * Math.PI * hz * i / SR));
const median = a => { const v = [...a].filter(Boolean).sort((x, y) => x - y); return v[v.length >> 1]; };
const midHz = x => median(pitchTrack(x.subarray(SR * .2, SR * .8), SR));

test('sigue el tono de una nota', () => {
  assert.ok(Math.abs(midHz(tone(220)) - 220) < 1, 'La 3');
  assert.ok(Math.abs(midHz(tone(330)) - 330) < 1.5, 'Mi 4');
  assert.ok(pitchTrack(new Float32Array(SR), SR).every(v => v === 0), 'silencio');
});

test('una nota desafinada va a la nota más cercana (cromática)', () => {
  const out = correctPitch([tone(226)], SR, { amount: 1, speed: 0 }).channels[0];
  assert.ok(Math.abs(midHz(out) - 220) < 1.5, 'corregida ' + midHz(out));
  assert.equal(out.length, SR, 'misma duración');
});

test('con intensidad 0 no cambia; con la escala va a la nota de la escala', () => {
  const keep = correctPitch([tone(226)], SR, { amount: 0 }).channels[0];
  assert.ok(Math.abs(midHz(keep) - 226) < 1.5, 'sin corregir ' + midHz(keep));
  // 230 Hz está cerca de La# (cromática), pero en La menor La# no existe: va a La
  const chrom = correctPitch([tone(230)], SR, { amount: 1, speed: 0 }).channels[0];
  assert.ok(Math.abs(midHz(chrom) - 233.08) < 2, 'cromática ' + midHz(chrom));
  const am = correctPitch([tone(230)], SR, { amount: 1, speed: 0, scale: [9, 11, 0, 2, 4, 5, 7] }).channels[0];
  assert.ok(Math.abs(midHz(am) - 220) < 1.5, 'La menor ' + midHz(am));
});

test('la velocidad suaviza la corrección', () => {
  const f0 = new Float32Array(100).fill(226), fast = correctionCurve(f0, SR, { speed: 0 }), slow = correctionCurve(f0, SR, { speed: 1 });
  const want = 57 - toMidi(226);
  assert.ok(Math.abs(fast[1] - want) < 1e-6);
  assert.ok(Math.abs(slow[1]) < Math.abs(want) * .5, 'empieza poco a poco');
  assert.ok(Math.abs(slow[99] - want) < .05, 'y acaba llegando');
});
