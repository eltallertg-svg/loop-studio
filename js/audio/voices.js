// Sonidos sintetizados (portados de la maqueta). Cada golpe crea nodos de corta vida que se detienen solos.
import { tuneRatio, decayMult, cutoffHz, resQ } from '../music.js';

export function createVoices(inputs) {
  const ctx = window.Tone.getContext().rawContext;
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  function noise(t, dur, type, freq, q, gain, out) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t); s.stop(t + dur + .02);
  }
  function osc(type, out) { const o = ctx.createOscillator(); o.type = type; return o; }

  return {
    kick(t, s) {
      const m = tuneRatio(s.tune), d = decayMult(s.decay);
      const o = osc('sine'), g = ctx.createGain();
      o.frequency.setValueAtTime(150 * m, t); o.frequency.exponentialRampToValueAtTime(42 * m, t + .12 * d);
      g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(.001, t + .45 * d);
      o.connect(g); g.connect(inputs.kick); o.start(t); o.stop(t + .5 * d + .05);
      noise(t, .02, 'highpass', 2000, .7, .25, inputs.kick);
    },
    snare(t, s) {
      const m = tuneRatio(s.tune), d = decayMult(s.decay);
      noise(t, .2 * d, 'bandpass', 1800 * m, .8, .9, inputs.snare);
      const o = osc('triangle'), g = ctx.createGain();
      o.frequency.setValueAtTime(220 * m, t); o.frequency.exponentialRampToValueAtTime(160 * m, t + .08);
      g.gain.setValueAtTime(.5, t); g.gain.exponentialRampToValueAtTime(.001, t + .12 * d);
      o.connect(g); g.connect(inputs.snare); o.start(t); o.stop(t + .15 * d + .05);
    },
    hat(t, s, accent) {
      const m = tuneRatio(s.tune), d = decayMult(s.decay);
      noise(t, (accent ? .09 : .045) * d, 'highpass', Math.min(16000, 8000 * m), .5, accent ? .5 : .32, inputs.hat);
    },
    perc(t, s) {
      const m = tuneRatio(s.tune), d = decayMult(s.decay);
      [0, .012, .024].forEach(x => noise(t + x, .06, 'bandpass', 1200 * m, 1.5, .7, inputs.perc));
      noise(t + .03, .15 * d, 'bandpass', 1100 * m, 1.2, .5, inputs.perc);
    },
    bass(t, hz, dur, s) {
      dur *= decayMult(s.decay);
      const o = osc('sawtooth'), o2 = osc('square'), fl = ctx.createBiquadFilter(), g = ctx.createGain();
      o.frequency.value = hz; o2.frequency.value = hz / 2;
      fl.type = 'lowpass'; fl.Q.value = resQ(s.res, 'bass');
      fl.frequency.setValueAtTime(cutoffHz(s.cut, 'bass'), t);
      fl.frequency.exponentialRampToValueAtTime(90 + s.cut * 120, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .005);
      g.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(inputs.bass);
      o.start(t); o2.start(t); o.stop(t + dur + .05); o2.stop(t + dur + .05);
    },
    synth(t, hz, dur, s) {
      const rel = .1 + s.decay * .9;
      const g = ctx.createGain(), fl = ctx.createBiquadFilter();
      fl.type = 'lowpass'; fl.frequency.value = cutoffHz(s.cut, 'synth'); fl.Q.value = resQ(s.res, 'synth');
      for (const dt of [-7, 0, 7]) {
        const o = osc('sawtooth'); o.frequency.value = hz; o.detune.value = dt;
        o.connect(fl); o.start(t); o.stop(t + dur + rel + .05);
      }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .01);
      g.gain.exponentialRampToValueAtTime(.001, t + dur + rel);
      fl.connect(g); g.connect(inputs.synth);
    },
  };
}
