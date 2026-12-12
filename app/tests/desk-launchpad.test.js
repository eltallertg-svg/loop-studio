import test from 'node:test';
import assert from 'node:assert/strict';
import { newBanks, emptyPattern, toggleHit, hitsAt, clearPadHits, notesLayout, midiToPad, quantize, PAD_KEYS } from '../js/desk/launchpad.js';
import { createSession, addPadsTrack, emptyLoop } from '../js/desk/model.js';

test('newBanks has 4×16 empty pads', () => {
  const b = newBanks();
  assert.equal(b.length, 4); assert.equal(b[3].length, 16); assert.equal(b[0][0].buf, null);
  assert.equal(PAD_KEYS.length, 16);
});

test('toggleHit adds then removes', () => {
  const c = emptyPattern();
  assert.equal(toggleHit(c, 0, 1, 4), true); assert.equal(c.hits.length, 1);
  assert.equal(toggleHit(c, 0, 1, 4), false); assert.equal(c.hits.length, 0);
});

test('hitsAt returns hits of all banks', () => {
  const c = emptyPattern();
  toggleHit(c, 0, 1, 4); toggleHit(c, 2, 5, 4); toggleHit(c, 0, 1, 5);
  assert.equal(hitsAt(c, 4).length, 2);
});

test('clearPadHits removes from every cell', () => {
  const a = emptyPattern(), b = emptyPattern();
  toggleHit(a, 0, 3, 0); toggleHit(a, 0, 4, 1); toggleHit(b, 0, 3, 2); toggleHit(b, 0, 4, 3);
  const t = { cells: [a, null, b] };
  clearPadHits(t, 0, 3);
  assert.deepEqual([...a.hits, ...b.hits].map(h => h.p), [4, 4]);
});

test('notesLayout La menor', () => {
  const n = notesLayout({ root: 9, minor: true });
  assert.deepEqual([n[12], n[13], n[14], n[15], n[8], n[9], n[10], n[11]], [-12, -10, -9, -7, -5, -4, -2, 0]);
  const M = notesLayout({ root: 0, minor: false });
  assert.deepEqual([M[12], M[13], M[14]], [-12, -10, -8]);
});

test('midiToPad', () => {
  assert.equal(midiToPad(36), 0); assert.equal(midiToPad(51), 15);
  assert.equal(midiToPad(35), -1); assert.equal(midiToPad(52), -1);
});

test('quantize', () => {
  assert.equal(quantize(3.4), 3); assert.equal(quantize(15.6), 0); assert.equal(quantize(-0.3), 0);
});

test('addPadsTrack inserts after', () => {
  const s = createSession(), after = s.tracks[1];
  const t = addPadsTrack(s, after);
  assert.equal(s.tracks[2], t); assert.equal(t.type, 'pads'); assert.equal(t.cells.length, s.scenes.length);
  assert.equal(t.banks.length, 4);
  assert.deepEqual(emptyLoop('pads').hits, []);
});

import { DEMO_PADS, seedDemo, demoPattern } from '../js/desk/audio/padsounds.js';
test('seedDemo names', () => {
  const t = { banks: newBanks() };
  seedDemo(t);
  assert.deepEqual(t.banks[0].slice(0, 8).map(p => p.name), ['Bombo', 'Caja', 'Charles', 'Palmada', 'Bajo', 'Pluck', 'Campana', 'Voz «aa»']);
  assert.equal(t.banks[0][0].gen, 'kick'); assert.equal(t.banks[0][8].gen, undefined);
  assert.equal(DEMO_PADS.length, 8);
  assert.equal(demoPattern().hits.length, 20);
});

import { padVoice, newPad } from '../js/desk/launchpad.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
test('padVoice null for empty pad', () => { assert.equal(padVoice(newPad()), null); });
test('padVoice pitch', () => {
  const v = padVoice(newPad({ buf: { duration: 1 }, pitch: 12 }));
  near(v.rate, 2); near(v.length, .5);
  near(padVoice(newPad({ buf: { duration: 1 } }), 12).rate, 2);
});
test('padVoice reverse offset', () => { near(padVoice(newPad({ buf: { duration: 1 }, start: .2, end: .8, rev: true })).offset, .2); });
test('padVoice trim length', () => { near(padVoice(newPad({ buf: { duration: 1 }, start: .25, end: .75 })).length, .5); });

import { isSilent } from '../js/desk/launchpad.js';
test('isSilent', () => {
  assert.equal(isSilent(new Float32Array(1000)), true);
  assert.equal(isSilent(Float32Array.from({ length: 1000 }, (_, i) => .5 * Math.sin(i / 5))), false);
});
