// Proyecto (datos planos), store con suscripción y acciones que mutan el proyecto.
import { clampBand, defaultEq } from './eq.js';

export const CHANNELS = ['kick', 'snare', 'hat', 'perc', 'bass', 'synth'];
export const DRUMS = ['kick', 'snare', 'hat', 'perc'];
export const PATTERN_IDS = ['A', 'B', 'C', 'D'];

const bools = a => a.map(Boolean);
const emptyPattern = () => ({
  drums: Object.fromEntries(DRUMS.map(d => [d, Array(16).fill(false)])),
  bass: Array(16).fill(-1),
  synth: Array(16).fill(-1),
});

export function createProject() {
  const patterns = Object.fromEntries(PATTERN_IDS.map(id => [id, emptyPattern()]));
  patterns.A = {
    drums: {
      kick: bools([1,0,0,0, 0,0,0,1, 1,0,1,0, 0,0,0,0]),
      snare: bools([0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1]),
      hat: bools([1,0,1,0, 1,0,1,1, 1,0,1,0, 1,0,1,0]),
      perc: bools([0,0,0,0, 0,0,1,0, 0,0,0,0, 0,1,0,0]),
    },
    bass: [5,-1,-1,5,-1,-1,3,-1,5,-1,-1,2,-1,-1,1,-1],
    synth: [-1,-1,2,-1,-1,-1,-1,-1,-1,-1,1,-1,-1,3,-1,-1],
  };
  const vol = { kick: .85, snare: .7, hat: .5, perc: .6, bass: .7, synth: .45 };
  const pan = { kick: .5, snare: .5, hat: .62, perc: .38, bass: .5, synth: .5 };
  const rev = { kick: 0, snare: .25, hat: .1, perc: .3, bass: 0, synth: .4 };
  return {
    version: 1, name: 'Mi primera pista', bpm: 112, swing: 0, current: 'A', queued: null,
    patterns,
    sound: {
      ...Object.fromEntries(DRUMS.map(d => [d, { tune: .5, decay: .5, tone: 1 }])),
      bass: { cut: .45, res: .35, decay: .5 },
      synth: { cut: .55, res: .2, decay: .5 },
    },
    mix: Object.fromEntries(CHANNELS.map(c => [c, {
      vol: vol[c], pan: pan[c], rev: rev[c], mute: false, solo: false, eq: defaultEq(),
    }])),
  };
}

export function createStore(project) {
  const subs = new Set();
  return {
    get: () => project,
    update(fn, tag) { fn(project); subs.forEach(cb => cb(project, tag)); },
    subscribe(cb) { subs.add(cb); return () => subs.delete(cb); },
  };
}

const clamp01 = v => Math.max(0, Math.min(1, v));
const cur = p => p.patterns[p.current];

export function toggleStep(p, inst, i) { const a = cur(p).drums[inst]; a[i] = !a[i]; }
export function setNote(p, track, i, row) { const a = cur(p)[track]; a[i] = a[i] === row ? -1 : row; }
export function setBpm(p, v) { p.bpm = Math.max(60, Math.min(200, Math.round(v))); }
export function setParam(p, path, v) {
  const keys = path.split('.'); const last = keys.pop();
  keys.reduce((o, k) => o[k], p)[last] = clamp01(v);
}
export function setEqBand(p, ch, i, f, g) { p.mix[ch].eq[i] = clampBand(i, f, g); }
export function resetEq(p, ch) { p.mix[ch].eq = defaultEq(); }
export function toggleMute(p, ch) { p.mix[ch].mute = !p.mix[ch].mute; }
export function toggleSolo(p, ch) { p.mix[ch].solo = !p.mix[ch].solo; }
export function queuePattern(p, id) { p.queued = id === p.current ? null : id; }
export function commitQueuedPattern(p) { if (p.queued) { p.current = p.queued; p.queued = null; } }

export function isAudible(p, ch) {
  const m = p.mix[ch];
  if (m.mute) return false;
  const anySolo = CHANNELS.some(c => p.mix[c].solo);
  return !anySolo || m.solo;
}
