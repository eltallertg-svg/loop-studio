import test from 'node:test';
import assert from 'node:assert/strict';
import { separate } from '../js/desk/separate.js';

const SR = 22050, LEN = SR;
const energy = a => a.reduce((s, v) => s + v * v, 0);
function mix() {
  // un bajo sostenido (55 Hz), un acorde sostenido (440/550 Hz) y cuatro golpes de ruido
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  const bass = new Float32Array(LEN), harm = new Float32Array(LEN), drums = new Float32Array(LEN);
  for (let i = 0; i < LEN; i++) { bass[i] = .4 * Math.sin(2 * Math.PI * 55 * i / SR); harm[i] = .2 * Math.sin(2 * Math.PI * 440 * i / SR) + .15 * Math.sin(2 * Math.PI * 550 * i / SR); }
  [.1, .35, .6, .85].forEach(p => { const o = Math.round(p * LEN); for (let i = 0; i < 1500; i++) drums[o + i] += rnd() * Math.exp(-i / 250) * .8; });
  return { bass, harm, drums, all: Float32Array.from(bass, (v, i) => v + harm[i] + drums[i]) };
}

test('en mono salen batería, bajo y armonía, y juntas suenan como el original', async () => {
  const m = mix(), stems = await separate([m.all], SR);
  assert.deepEqual(stems.map(s => s.name), ['Batería', 'Bajo', 'Armonía']);
  const sum = new Float32Array(LEN); stems.forEach(s => s.channels[0].forEach((v, i) => sum[i] += v));
  let err = 0; for (let i = 0; i < LEN; i++) err += (sum[i] - m.all[i]) ** 2;
  assert.ok(err / energy(m.all) < 1e-4, 'reconstrucción ' + err / energy(m.all));
});

test('cada sonido va sobre todo a su pista', async () => {
  const m = mix(), [drums, bass, other] = await separate([m.all], SR);
  const share = (stem, ref) => { let s = 0; for (let i = 0; i < LEN; i++) s += stem.channels[0][i] * ref[i]; return s / energy(ref); };
  assert.ok(share(bass, m.bass) > .85, 'bajo en Bajo ' + share(bass, m.bass));
  assert.ok(share(other, m.harm) > .8, 'acorde en Armonía ' + share(other, m.harm));
  assert.ok(share(drums, m.drums) > .6, 'golpes en Batería ' + share(drums, m.drums));
  assert.ok(share(drums, m.harm) < .15, 'poco acorde en Batería ' + share(drums, m.harm));
});

test('en estéreo, lo que está en el centro va a Voz y lo de los lados a Resto', async () => {
  const voice = Float32Array.from({ length: LEN }, (_, i) => .3 * Math.sin(2 * Math.PI * 330 * i / SR));
  const wide = Float32Array.from({ length: LEN }, (_, i) => .3 * Math.sin(2 * Math.PI * 880 * i / SR));
  const L = Float32Array.from(voice, (v, i) => v + wide[i]), R = Float32Array.from(voice, (v, i) => v - wide[i]);
  const stems = await separate([L, R], SR);
  assert.deepEqual(stems.map(s => s.name), ['Batería', 'Bajo', 'Voz', 'Resto']);
  const v = stems[2], r = stems[3];
  const share = (st, ref) => { let s = 0; for (let i = 0; i < LEN; i++) s += (st.channels[0][i] + st.channels[1][i]) / 2 * ref[i]; return s / energy(ref); };
  assert.ok(share(v, voice) > .8, 'voz ' + share(v, voice));
  assert.ok(share(r, voice) < .15, 'poca voz en Resto ' + share(r, voice));
});

test('un estéreo con los dos canales iguales se trata como mono (sin pista de Voz)', async () => {
  const x = Float32Array.from({ length: LEN }, (_, i) => .3 * Math.sin(2 * Math.PI * 330 * i / SR));
  const stems = await separate([x, x.slice()], SR);
  assert.deepEqual(stems.map(s => s.name), ['Batería', 'Bajo', 'Armonía']);
  assert.equal(stems[0].channels.length, 2);
});

import { separateLong } from '../js/desk/separate.js';
test('separateLong keeps length and sums back', async () => {
  const sr = 8000, n = sr * 50;
  let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { const c = .3 * Math.sin(2 * Math.PI * 220 * i / sr), w = .2 * Math.sin(2 * Math.PI * 660 * i / sr); L[i] = c + w; R[i] = c - w; }
  for (let t = .25; t < 50; t += .5) { const o = Math.round(t * sr); for (let i = 0; i < 400 && o + i < n; i++) { const v = rnd() * Math.exp(-i / 80) * .5; L[o + i] += v; R[o + i] += v; } }
  let calls = 0;
  const stems = await separateLong([L, R], sr, () => calls++, { win: 20, overlap: 2 });
  assert.deepEqual(stems.map(s => s.name), ['Batería', 'Bajo', 'Voz', 'Resto']);
  stems.forEach(s => s.channels.forEach(ch => assert.equal(ch.length, n)));
  for (const sec of [5, 19, 19.5, 20, 37, 45]) {
    let err = 0;
    for (let i = Math.round(sec * sr) - 200; i < Math.round(sec * sr) + 200; i++)
      for (const c of [0, 1]) err = Math.max(err, Math.abs(stems.reduce((s, st) => s + st.channels[c][i], 0) - [L, R][c][i]));
    assert.ok(err < 1e-3, `suma en ${sec}s: ${err}`);
  }
  assert.ok(calls >= 3);
});
