import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject, createStore, setBpm, setNote, setParam, toggleStep, toggleMute, toggleSolo,
  isAudible, queuePattern, commitQueuedPattern, setEqBand, resetEq, CHANNELS } from '../js/state.js';

const b = a => a.map(Boolean);

test('createProject: patrón A de ejemplo', () => {
  const p = createProject();
  const A = p.patterns.A;
  assert.deepEqual(A.drums.kick, b([1,0,0,0, 0,0,0,1, 1,0,1,0, 0,0,0,0]));
  assert.deepEqual(A.drums.snare, b([0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1]));
  assert.deepEqual(A.drums.hat, b([1,0,1,0, 1,0,1,1, 1,0,1,0, 1,0,1,0]));
  assert.deepEqual(A.drums.perc, b([0,0,0,0, 0,0,1,0, 0,0,0,0, 0,1,0,0]));
  assert.deepEqual(A.bass, [5,-1,-1,5,-1,-1,3,-1,5,-1,-1,2,-1,-1,1,-1]);
  assert.deepEqual(A.synth, [-1,-1,2,-1,-1,-1,-1,-1,-1,-1,1,-1,-1,3,-1,-1]);
  for (const id of ['B', 'C', 'D']) {
    const P = p.patterns[id];
    for (const d of Object.values(P.drums)) assert.deepEqual(d, Array(16).fill(false));
    assert.deepEqual(P.bass, Array(16).fill(-1));
    assert.deepEqual(P.synth, Array(16).fill(-1));
  }
  assert.equal(p.bpm, 112);
  assert.equal(p.current, 'A');
  assert.equal(p.queued, null);
});

test('createProject: mezcla inicial', () => {
  const { mix } = createProject();
  assert.deepEqual(CHANNELS.map(c => mix[c].vol), [.85, .7, .5, .6, .7, .45]);
  assert.deepEqual(CHANNELS.map(c => mix[c].pan), [.5, .5, .62, .38, .5, .5]);
  assert.deepEqual(CHANNELS.map(c => mix[c].rev), [0, .25, .1, .3, 0, .4]);
  for (const c of CHANNELS) assert.deepEqual(mix[c].eq, [{ f: 100, g: 0 }, { f: 1000, g: 0 }, { f: 8000, g: 0 }]);
});

test('createProject: sonido inicial', () => {
  const { sound } = createProject();
  for (const d of ['kick', 'snare', 'hat', 'perc']) assert.deepEqual(sound[d], { tune: .5, decay: .5, tone: 1 });
  assert.deepEqual(sound.bass, { cut: .45, res: .35, decay: .5 });
  assert.deepEqual(sound.synth, { cut: .55, res: .2, decay: .5 });
});

test('createProject no comparte referencias', () => {
  const a = createProject(), c = createProject();
  toggleStep(a, 'kick', 1);
  assert.equal(c.patterns.A.drums.kick[1], false);
  assert.notEqual(a.patterns.B.bass, a.patterns.C.bass);
});

test('setBpm acota y redondea', () => {
  const p = createProject();
  setBpm(p, 250); assert.equal(p.bpm, 200);
  setBpm(p, 30); assert.equal(p.bpm, 60);
  setBpm(p, 120.6); assert.equal(p.bpm, 121);
});

test('toggleStep actúa sobre el patrón actual', () => {
  const p = createProject();
  toggleStep(p, 'kick', 1);
  assert.equal(p.patterns.A.drums.kick[1], true);
  toggleStep(p, 'kick', 1);
  assert.equal(p.patterns.A.drums.kick[1], false);
});

test('setNote alterna', () => {
  const p = createProject();
  setNote(p, 'bass', 1, 4); assert.equal(p.patterns.A.bass[1], 4);
  setNote(p, 'bass', 1, 4); assert.equal(p.patterns.A.bass[1], -1);
});

test('setParam acota', () => {
  const p = createProject();
  setParam(p, 'mix.kick.pan', 1.4); assert.equal(p.mix.kick.pan, 1);
  setParam(p, 'mix.kick.pan', -1); assert.equal(p.mix.kick.pan, 0);
  setParam(p, 'swing', .3); assert.equal(p.swing, .3);
});

test('setEqBand y resetEq', () => {
  const p = createProject();
  setEqBand(p, 'bass', 1, 9000, -3.3);
  assert.deepEqual(p.mix.bass.eq[1], { f: 6000, g: -3.5 });
  resetEq(p, 'bass');
  assert.deepEqual(p.mix.bass.eq[1], { f: 1000, g: 0 });
});

test('isAudible: mute sin solos', () => {
  const p = createProject();
  toggleMute(p, 'kick');
  assert.equal(isAudible(p, 'kick'), false);
  assert.equal(isAudible(p, 'snare'), true);
});

test('isAudible: varios solos', () => {
  const p = createProject();
  toggleSolo(p, 'snare'); toggleSolo(p, 'hat');
  assert.deepEqual(CHANNELS.filter(c => isAudible(p, c)), ['snare', 'hat']);
});

test('isAudible: solo y mute a la vez no suena', () => {
  const p = createProject();
  toggleSolo(p, 'snare'); toggleMute(p, 'snare');
  assert.equal(isAudible(p, 'snare'), false);
});

test('queuePattern + commitQueuedPattern', () => {
  const p = createProject();
  queuePattern(p, 'B');
  assert.equal(p.current, 'A');
  commitQueuedPattern(p);
  assert.equal(p.current, 'B');
  assert.equal(p.queued, null);
});

test('store.update notifica y se puede desuscribir', () => {
  const s = createStore(createProject());
  const calls = [];
  const off = s.subscribe((p, tag) => calls.push(tag));
  s.update(p => setBpm(p, 100), 'bpm');
  assert.deepEqual(calls, ['bpm']);
  assert.equal(s.get().bpm, 100);
  off();
  s.update(p => setBpm(p, 90), 'bpm');
  assert.deepEqual(calls, ['bpm']);
});
