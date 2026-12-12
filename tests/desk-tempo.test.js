import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTempo } from '../js/desk/tempo.js';

const SR = 22050;
/** Pista de clics: ruido corto en cada tiempo y un bombo grave en el primero de cada compás. */
function clicks(bpm, secs, first) {
  const d = new Float32Array(SR * secs), beat = 60 / bpm;
  let x = 7;
  const rnd = () => { x = (x * 16807) % 2147483647; return x / 1073741823.5 - 1; };
  for (let b = 0, t = first; t < secs - .2; b++, t = first + b * beat) {
    const i0 = Math.round(t * SR);
    for (let i = 0; i < SR * .01; i++) d[i0 + i] += rnd() * .4 * (1 - i / (SR * .01));
    if (b % 4 === 0) for (let i = 0; i < SR * .15; i++) d[i0 + i] += Math.sin(2 * Math.PI * 60 * i / SR) * .8 * Math.exp(-i / (SR * .05));
  }
  return d;
}

test('clicks at 96 BPM', () => {
  const r = detectTempo(clicks(96, 20, .3), SR);
  assert.ok(Math.abs(r.bpm - 96) <= 1, `bpm ${r.bpm}`);
  assert.ok(Math.abs(r.off - .3) <= .03, `off ${r.off}`);
  assert.ok(r.confidence >= .3, `conf ${r.confidence}`);
});
test('clicks at 140 BPM', () => {
  const r = detectTempo(clicks(140, 20, .1), SR);
  assert.ok(Math.abs(r.bpm - 140) <= 1.5, `bpm ${r.bpm}`);
});
test('silence', () => {
  const r = detectTempo(new Float32Array(SR * 10), SR);
  assert.ok(r.confidence < .3); assert.ok(r.bpm >= 60 && r.bpm <= 180);
});
test('noise and a steady drone give low confidence', () => {
  let x = 9; const rnd = () => { x = (x * 16807) % 2147483647; return x / 1073741823.5 - 1; };
  const noise = Float32Array.from({ length: SR * 15 }, () => rnd() * .3);
  const drone = Float32Array.from({ length: SR * 15 }, (_, i) => .3 * Math.sin(2 * Math.PI * 220 * i / SR));
  for (const [n, d] of [['noise', noise], ['drone', drone]]) { const r = detectTempo(d, SR); assert.ok(r.confidence < .3, `${n} ${r.confidence}`); assert.ok(r.bpm >= 60 && r.bpm <= 180); }
});
