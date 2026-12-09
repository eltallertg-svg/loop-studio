// Loops de audio de ejemplo, generados una vez sin conexión (en lugar de archivos descargados).
export const GEN_BPM = 112;
export const barSec = bpm => 240 / bpm;

const cache = {};
export async function generateLoop(kind) {
  if (cache[kind]) return cache[kind];
  const sr = 44100, len = Math.ceil(barSec(GEN_BPM) * sr), oc = new OfflineAudioContext(2, len, sr);
  const st = barSec(GEN_BPM) / 16, out = oc.createGain(); out.connect(oc.destination);
  const chords = [[220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63]];
  const tone = (f, t, dur, type, vol, cut) => {
    const o = oc.createOscillator(), g = oc.createGain(), fl = oc.createBiquadFilter();
    o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = cut;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .02);
  };
  if (kind === 'chords') [0, 3, 6, 8, 11, 14].forEach(s => chords[s < 8 ? 0 : 1].forEach(f => tone(f, s * st, st * 2.4, 'sawtooth', .07, 1800)));
  if (kind === 'pad') chords.forEach((c, h) => c.forEach(f => [-6, 6].forEach(d => {
    const t = h * st * 8, o = oc.createOscillator(), g = oc.createGain(), fl = oc.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; fl.type = 'lowpass'; fl.frequency.value = 1100;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.045, t + st * 3); g.gain.linearRampToValueAtTime(0, t + st * 8);
    o.connect(fl); fl.connect(g); g.connect(out); o.start(t); o.stop(t + st * 8 + .02);
  })));
  if (kind === 'pluck') [440, 523.25, 659.25, 880, 659.25, 523.25, 440, 392, 349.23, 440, 523.25, 698.46, 523.25, 440, 349.23, 329.63]
    .forEach((f, i) => tone(f, i * st, st * 1.6, 'triangle', .22, 3500));
  cache[kind] = await oc.startRendering();
  return cache[kind];
}

/** Muestra de ejemplo para el sampler: un coro sintético en Do 4, de 2 segundos. */
let voz = null;
export function generateSample() {
  return voz ??= (async () => {
    const sr = 44100, secs = 2, oc = new OfflineAudioContext(1, sr * secs, sr), f = 261.63;
    const g = oc.createGain(), lpf = oc.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = 3800;
    g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(.55, .12); g.gain.setValueAtTime(.55, secs - .3); g.gain.linearRampToValueAtTime(0, secs);
    const vib = oc.createOscillator(), vg = oc.createGain(); vib.frequency.value = 5.2; vg.gain.value = 9; vib.connect(vg); vib.start(0);
    [[800, 6, 1], [1150, 8, .6], [2900, 10, .25]].forEach(([ff, q, a]) => {
      const bp = oc.createBiquadFilter(), bg = oc.createGain(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q; bg.gain.value = a * 3;
      [-8, 0, 9].forEach(d => { const o = oc.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; vg.connect(o.detune); o.connect(bp); o.start(0); });
      bp.connect(bg); bg.connect(lpf);
    });
    lpf.connect(g); g.connect(oc.destination);
    return oc.startRendering();
  })();
}
