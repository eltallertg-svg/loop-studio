// Sonidos de ejemplo del Launchpad: se generan al momento, así no ocupan sitio en el proyecto.
import { newPad, emptyPattern } from '../launchpad.js';

export const DEMO_PADS = [
  { gen: 'kick', name: 'Bombo' }, { gen: 'snare', name: 'Caja' }, { gen: 'hat', name: 'Charles' }, { gen: 'clap', name: 'Palmada' },
  { gen: 'bass', name: 'Bajo' }, { gen: 'pluck', name: 'Pluck' }, { gen: 'bell', name: 'Campana' }, { gen: 'vox', name: 'Voz «aa»' },
];

function noise(oc, dur) {
  const sr = oc.sampleRate, b = oc.createBuffer(1, Math.ceil(sr * dur), sr), d = b.getChannelData(0);
  let x = 1; for (let i = 0; i < d.length; i++) { x = (x * 16807) % 2147483647; d[i] = x / 1073741823.5 - 1; } // siempre igual
  const s = oc.createBufferSource(); s.buffer = b; return s;
}
function env(g, a, d, peak = 1) { g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(peak, a); g.gain.exponentialRampToValueAtTime(.001, a + d); }

const RECIPES = {
  kick: [.5, oc => { const o = oc.createOscillator(), g = oc.createGain(); o.frequency.setValueAtTime(150, 0); o.frequency.exponentialRampToValueAtTime(45, .3); env(g, .003, .45); o.connect(g).connect(oc.destination); o.start(); }],
  snare: [.3, oc => { const n = noise(oc, .3), f = oc.createBiquadFilter(), g = oc.createGain(), o = oc.createOscillator(), g2 = oc.createGain(); f.type = 'highpass'; f.frequency.value = 1500; env(g, .002, .2, .7); n.connect(f).connect(g).connect(oc.destination); o.type = 'triangle'; o.frequency.value = 190; env(g2, .002, .1, .6); o.connect(g2).connect(oc.destination); n.start(); o.start(); }],
  hat: [.12, oc => { const n = noise(oc, .12), f = oc.createBiquadFilter(), g = oc.createGain(); f.type = 'highpass'; f.frequency.value = 7000; env(g, .001, .06, .6); n.connect(f).connect(g).connect(oc.destination); n.start(); }],
  clap: [.35, oc => { const n = noise(oc, .35), f = oc.createBiquadFilter(), g = oc.createGain(); f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 1.2; [0, .012, .024].forEach(t => { g.gain.setValueAtTime(.9, t); g.gain.exponentialRampToValueAtTime(.05, t + .01); }); g.gain.setValueAtTime(.8, .036); g.gain.exponentialRampToValueAtTime(.001, .3); n.connect(f).connect(g).connect(oc.destination); n.start(); }],
  bass: [.7, oc => { const o = oc.createOscillator(), f = oc.createBiquadFilter(), g = oc.createGain(); o.type = 'sawtooth'; o.frequency.value = 55; f.frequency.value = 600; env(g, .005, .6, .7); o.connect(f).connect(g).connect(oc.destination); o.start(); }],
  pluck: [.5, oc => { const o = oc.createOscillator(), f = oc.createBiquadFilter(), g = oc.createGain(); o.type = 'square'; o.frequency.value = 440; f.frequency.setValueAtTime(4000, 0); f.frequency.exponentialRampToValueAtTime(300, .3); env(g, .003, .4, .4); o.connect(f).connect(g).connect(oc.destination); o.start(); }],
  bell: [1.4, oc => { [[880, .4], [2428, .15], [1320, .12]].forEach(([fr, v]) => { const o = oc.createOscillator(), g = oc.createGain(); o.frequency.value = fr; env(g, .002, 1.3, v); o.connect(g).connect(oc.destination); o.start(); }); }],
  vox: [.8, oc => { const o = oc.createOscillator(), g = oc.createGain(); o.type = 'sawtooth'; o.frequency.value = 220; g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(.5, .05); g.gain.setValueAtTime(.5, .6); g.gain.linearRampToValueAtTime(0, .78); [[800, .9], [1150, .5], [2900, .2]].forEach(([fr, v]) => { const f = oc.createBiquadFilter(), fg = oc.createGain(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = 8; fg.gain.value = v * 3; o.connect(f).connect(fg).connect(g); }); g.connect(oc.destination); o.start(); }],
};

const cache = new Map();
/** Genera el sonido de ejemplo `gen` (siempre el mismo búfer para el mismo nombre). */
export function renderDemo(gen, sr = 44100) {
  if (!cache.has(gen)) {
    const [dur, fn] = RECIPES[gen], oc = new OfflineAudioContext(1, Math.ceil(sr * dur), sr);
    fn(oc); cache.set(gen, oc.startRendering());
  }
  return cache.get(gen);
}
/** Pone los 8 sonidos de ejemplo en el banco A. */
export function seedDemo(track) {
  DEMO_PADS.forEach((d, i) => { track.banks[0][i] = newPad({ ...d, c: track.banks[0][i].c }); });
}
/** Rellena el audio de los pads de ejemplo que aún no lo tienen. */
export async function fillDemoBuffers(track) {
  const todo = track.banks.flat().filter(p => p.gen && !p.buf && RECIPES[p.gen]);
  await Promise.all(todo.map(async p => { p.buf = await renderDemo(p.gen); }));
}
/** Patrón de partida: bombo, caja, charles, palmada y bajo. */
export function demoPattern() {
  const c = { ...emptyPattern(), name: 'Primer ritmo' };
  [[0, [0, 4, 8, 12]], [1, [4, 12]], [2, [0, 2, 4, 6, 8, 10, 12, 14]], [3, [12, 15]], [4, [0, 3, 6, 10]]]
    .forEach(([p, ss]) => ss.forEach(s => c.hits.push({ b: 0, p, s })));
  return c;
}
