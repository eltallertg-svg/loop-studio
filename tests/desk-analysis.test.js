import test from 'node:test';
import assert from 'node:assert/strict';
import { fft, ifft, chroma, matchChord, notesChords, audioChords, detectKey, notesChroma, keyName, keyLong, scalePcs } from '../js/desk/analysis.js';

const SR = 22050, mtof = m => 440 * 2 ** ((m - 69) / 12);
const chordAudio = (ms, secs = 1) => Float32Array.from({ length: SR * secs }, (_, i) => ms.reduce((a, m) => a + Math.sin(2 * Math.PI * mtof(m) * i / SR), 0) * .2);

test('FFT de ida y vuelta devuelve la señal', () => {
  const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i * .7) + (i % 5) * .1), im = new Float64Array(64), orig = re.slice();
  fft(re, im);
  // un seno puro tiene su energía en su bin
  const s = Float64Array.from({ length: 64 }, (_, i) => Math.cos(2 * Math.PI * 4 * i / 64)), si = new Float64Array(64);
  fft(s, si); assert.ok(Math.abs(s[4] - 32) < 1e-9);
  ifft(re, im);
  re.forEach((v, i) => assert.ok(Math.abs(v - orig[i]) < 1e-9));
});

test('cromagrama: La, Do y Mi destacan en un acorde de La menor', () => {
  const c = chroma(chordAudio([57, 60, 64]), SR);
  const top = [...c.keys()].sort((a, b) => c[b] - c[a]).slice(0, 3).sort((a, b) => a - b);
  assert.deepEqual(top, [0, 4, 9]);
});

test('reconoce acordes por sus notas', () => {
  const ch = (...pcs) => { const a = new Float64Array(12); pcs.forEach(p => a[p] = 1); return a; };
  assert.equal(matchChord(ch(9, 0, 4)).name, 'La m');
  assert.equal(matchChord(ch(5, 9, 0)).name, 'Fa');
  assert.equal(matchChord(ch(7, 11, 2, 5)).name, 'Sol 7');
  assert.equal(matchChord(new Float64Array(12)), null);
});

test('acordes de un loop de notas, juntando tiempos iguales', () => {
  const am = [57, 60, 64].map(m => ({ s: 0, m, l: 8 })), f = [53, 57, 60].map(m => ({ s: 8, m, l: 8 }));
  assert.deepEqual(notesChords([...am, ...f]), [{ s: 0, l: 8, name: 'La m' }, { s: 8, l: 8, name: 'Fa' }]);
  assert.deepEqual(notesChords([{ s: 0, m: 60, l: 16 }]), [], 'una nota sola no es un acorde');
});

test('acordes de un audio', () => {
  const a = chordAudio([57, 60, 64], 1), b = chordAudio([53, 57, 60], 1), d = new Float32Array(SR * 2);
  d.set(a); d.set(b, SR);
  assert.deepEqual(audioChords(d, SR, 1).map(x => [x.s, x.l, x.name]), [[0, 8, 'La m'], [8, 8, 'Fa']]);
});

test('tonalidad', () => {
  const cMajor = [60, 62, 64, 65, 67, 69, 71, 72, 64, 67, 60].map((m, i) => ({ s: i, m, l: m % 12 === 0 || m % 12 === 7 ? 3 : 1 }));
  assert.deepEqual(detectKey(notesChroma(cMajor)), { root: 0, minor: false });
  const aMinor = [57, 60, 64, 57, 60, 64, 53, 57, 60, 52, 56, 59, 57].map((m, i) => ({ s: i, m, l: m % 12 === 9 ? 3 : 1 }));
  assert.deepEqual(detectKey(notesChroma(aMinor)), { root: 9, minor: true });
  assert.equal(detectKey(new Float64Array(12)), null);
  assert.equal(keyName({ root: 9, minor: true }), 'La m'); assert.equal(keyLong({ root: 7, minor: false }), 'Sol mayor');
  assert.deepEqual(scalePcs({ root: 9, minor: true }), [9, 11, 0, 2, 4, 5, 7]);
});

test('la nota más grave decide entre acordes con las mismas notas (La m7 frente a Do 6)', () => {
  const d = chordAudio([45, 57, 60, 64, 67], 1);
  assert.equal(audioChords(d, SR, 1)[0].name, 'La m7');
});
