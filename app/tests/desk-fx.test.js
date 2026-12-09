import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultFx, eqDb, satCurve, delayTime, compSettings, computeMastering, MASTER_STYLES, bandDb } from '../js/desk/fx.js';

test('los efectos empiezan apagados y neutros', () => {
  const f = defaultFx();
  assert.deepEqual(f.eq, { on: true, low: .5, mid: .5, high: .5 });
  assert.equal(f.sat.on, false); assert.equal(f.comp.on, false); assert.equal(f.delay, 0);
});

test('eqDb: 0,5 es 0 dB, los extremos ±12 dB', () => {
  assert.equal(eqDb(.5), 0); assert.equal(eqDb(0), -12); assert.equal(eqDb(1), 12);
});

test('satCurve es simétrica salvo en válvula y nunca pasa de 1', () => {
  for (const style of ['calida', 'valvula', 'cinta']) {
    const c = satCurve(.8, style, 257);
    assert.equal(c.length, 257);
    assert.ok(c.every(v => Math.abs(v) <= 1));
    assert.ok(Math.abs(c[128]) < 1e-6, 'el centro es silencio');
  }
  const w = satCurve(.8, 'calida', 257), v = satCurve(.8, 'valvula', 257);
  assert.ok(Math.abs(w[0] + w[256]) < 1e-6);
  assert.ok(Math.abs(v[0] + v[256]) > .01, 'la válvula es asimétrica');
});

test('delayTime: corchea con puntillo', () => {
  assert.ok(Math.abs(delayTime(120) - .375) < 1e-9);
});

test('compSettings: más cantidad, más compresión y más ganancia de compensación', () => {
  const a = compSettings(.2), b = compSettings(.9);
  assert.ok(b.threshold < a.threshold && b.ratio > a.ratio && b.makeup > a.makeup);
});

test('bandDb promedia la energía de cada banda', () => {
  const spec = new Float32Array(1024).fill(-60);
  for (let i = 0; i < 10; i++) spec[i] = -20;
  const b = bandDb(spec, 44100);
  assert.ok(b.low > b.mid && b.mid >= b.high - 1);
});

test('computeMastering corrige hacia el estilo y respeta los límites', () => {
  const style = MASTER_STYLES.equilibrado;
  const flat = computeMastering({ low: style.low, mid: 0, high: style.high, rms: style.rms }, 'equilibrado');
  assert.deepEqual([flat.low, flat.mid, flat.high, flat.gain].map(v => Math.round(v * 10) / 10), [0, 0, 0, 0]);
  const dull = computeMastering({ low: style.low + 10, mid: 0, high: style.high - 10, rms: -40 }, 'equilibrado');
  assert.ok(dull.low < 0 && dull.high > 0);
  assert.ok(dull.low >= -6 && dull.high <= 6 && dull.gain <= 12);
  assert.ok(computeMastering({ low: 0, mid: 0, high: 0, rms: -20 }, 'potente').gain > computeMastering({ low: 0, mid: 0, high: 0, rms: -20 }, 'calido').gain);
});
