import test from 'node:test';
import assert from 'node:assert/strict';
import { newSample, sampleVoice, findTransients, equalSlices, detectPitch, autoTrim, sliceNotes, SLICE_BASE } from '../js/desk/sampler.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);

test('modo clásico: la nota base suena a su velocidad y una octava arriba al doble', () => {
  const s = newSample('x', { root: 60 });
  const v = sampleVoice(s, 2, 60);
  assert.equal(v.rate, 1); assert.equal(v.offset, 0); assert.equal(v.length, 2); assert.equal(v.oneShot, false); assert.equal(v.loop, false);
  const up = sampleVoice(s, 2, 72);
  assert.equal(up.rate, 2); assert.equal(up.length, 1);
  near(sampleVoice({ ...s, tune: 12 }, 2, 60).rate, 2, 1e-9);
});

test('inicio, fin y bucle se respetan dentro de la región', () => {
  const s = newSample('x', { start: .25, end: .75, loop: true, loopStart: .1, loopEnd: .5 });
  const v = sampleVoice(s, 4, 60);
  assert.equal(v.offset, 1); assert.equal(v.length, 2);
  assert.equal(v.loop, true); assert.equal(v.loopStart, 1); assert.equal(v.loopEnd, 2);
  assert.equal(sampleVoice({ ...s, mode: 'oneshot' }, 4, 60).loop, false);
  assert.equal(sampleVoice({ ...s, mode: 'oneshot' }, 4, 60).oneShot, true);
});

test('modo trocear: cada nota desde Do 1 toca un trozo, sin cambiar el tono', () => {
  const s = newSample('x', { mode: 'slice', slices: [0, .25, .5, .75] });
  const v = sampleVoice(s, 2, SLICE_BASE + 1);
  assert.deepEqual([v.rate, v.offset, v.length, v.oneShot], [1, .5, .5, true]);
  assert.equal(sampleVoice(s, 2, SLICE_BASE + 3).length, .5);
  assert.equal(sampleVoice(s, 2, SLICE_BASE + 4), null);
  assert.equal(sampleVoice(s, 2, SLICE_BASE - 1), null);
  // sigue el tempo si la muestra viene de un loop
  assert.equal(sampleVoice({ ...s, bpm: 100 }, 2, SLICE_BASE, 120).rate, 1.2);
});

function hits(sr, secs, at) {
  const d = new Float32Array(sr * secs); let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  at.forEach(p => { const o = Math.round(p * sr); for (let i = 0; i < sr * .15 && o + i < d.length; i++) d[o + i] += rnd() * Math.exp(-i / (sr * .03)); });
  return d;
}

test('detecta los golpes de un ritmo', () => {
  const sr = 22050, at = [0, .25, .5, .75], d = hits(sr, 1, at);
  const sl = findTransients(d, sr);
  assert.equal(sl.length, 4);
  sl.forEach((f, i) => near(f, at[i], .02));
  assert.equal(findTransients(d, sr, { max: 2 }).length, 2);
  assert.deepEqual(findTransients(new Float32Array(4000), sr), [0]);
});

test('detecta golpes que no empiezan en 0', () => {
  const sr = 22050, d = hits(sr, 1, [.1, .6]);
  const sl = findTransients(d, sr);
  assert.equal(sl[0], 0); assert.equal(sl.length, 3);
  near(sl[1], .1, .02); near(sl[2], .6, .02);
});

test('trozos iguales', () => assert.deepEqual(equalSlices(4), [0, .25, .5, .75]));

test('detecta la nota de un tono', () => {
  const sr = 22050, tone = f => Float32Array.from({ length: sr }, (_, i) => Math.sin(2 * Math.PI * f * i / sr) * .5 + .2 * Math.sin(4 * Math.PI * f * i / sr));
  assert.equal(detectPitch(tone(220), sr), 57);
  assert.equal(detectPitch(tone(261.63), sr), 60);
  assert.equal(detectPitch(tone(98), sr), 43);
  assert.equal(detectPitch(new Float32Array(sr), sr), null);
});

test('recorta el silencio', () => {
  const d = new Float32Array(1000); for (let i = 200; i < 600; i++) d[i] = .5;
  const r = autoTrim(d);
  near(r.start, .2, .005); near(r.end, .6, .005);
  assert.deepEqual(autoTrim(new Float32Array(10)), { start: 0, end: 1 });
});

test('patrón de trozos: una nota por trozo en su paso', () => {
  assert.deepEqual(sliceNotes([0, .25, .5, .75]), [
    { s: 0, m: SLICE_BASE, l: 4 }, { s: 4, m: SLICE_BASE + 1, l: 4 }, { s: 8, m: SLICE_BASE + 2, l: 4 }, { s: 12, m: SLICE_BASE + 3, l: 4 }]);
  assert.deepEqual(sliceNotes([0, .25, .5, .75], 2), [{ s: 0, m: SLICE_BASE, l: 8 }, { s: 8, m: SLICE_BASE + 1, l: 8 }], 'muestra de 2 compases: solo cabe el primero');
  assert.deepEqual(sliceNotes([0, .02, .5]), [{ s: 0, m: SLICE_BASE, l: 8 }, { s: 8, m: SLICE_BASE + 2, l: 8 }]);
});
