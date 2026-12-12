// Instrumentos sintetizados con Web Audio. Cada nota crea nodos de vida corta que se detienen solos.
import { mtof } from '../music.js';
import { sampleVoice } from '../sampler.js';

const KITS = {
  elec: { kd: 1, kf: 1, sn: 1, hh: 1, tonal: .5, click: 1 },
  '808': { kd: 2.6, kf: .82, sn: .75, hh: .9, tonal: .9, click: 1 },
  ac: { kd: .75, kf: 1.15, sn: 1.35, hh: 1.15, tonal: .3, click: 1.8 },
};
const tr = v => 2 ** ((v - .5) * 2), dm = v => .3 + v * 1.4;

import { padVoice } from '../launchpad.js';

export function createInstruments(ctx) {
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  function noise(t, dur, type, freq, q, gain, out) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur + .02);
  }
  const osc = (type, f, t, end) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(end); return o; };
  const lp = (f, q = .7) => { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; return b; };
  function envGain(t, a, peak, dur, rel) {
    const g = ctx.createGain(), h = t + Math.max(a, dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, h); g.gain.setTargetAtTime(0, h, rel / 4);
    return [g, h + rel + .05];
  }

  /* ---- Baterías ---- */
  const drums = {
    kick(t, s, out) {
      const K = KITS[s.kit || 'elec'], m = tr(s.tune) * K.kf, d = dm(s.decay) * K.kd, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(150 * m, t); o.frequency.exponentialRampToValueAtTime(42 * m, t + .12 * Math.min(d, 1.4));
      g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(.001, t + .45 * d);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + .5 * d + .05);
      noise(t, .02, 'highpass', 2000, .7, .375 * s.tone * K.click, out);
    },
    snare(t, s, out) {
      const K = KITS[s.kit || 'elec'], m = tr(s.tune), d = dm(s.decay);
      noise(t, .2 * d, 'bandpass', 1800 * m * K.sn * (.6 + s.tone * .8), .8, .9, out);
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle';
      o.frequency.setValueAtTime(220 * m, t); o.frequency.exponentialRampToValueAtTime(160 * m, t + .08);
      g.gain.setValueAtTime(K.tonal, t); g.gain.exponentialRampToValueAtTime(.001, t + .12 * d);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + .15 * d + .05);
    },
    hat(t, s, out, acc) {
      const K = KITS[s.kit || 'elec'], m = tr(s.tune), d = dm(s.decay);
      noise(t, (acc ? .09 : .045) * d, 'highpass', Math.min(16000, 8000 * m * K.hh * (.6 + s.tone * .8)), .5, acc ? .5 : .32, out);
    },
    perc(t, s, out) {
      const m = tr(s.tune), d = dm(s.decay);
      [0, .012, .024].forEach(x => noise(t + x, .06, 'bandpass', 1200 * m, 1.5, .7, out));
      noise(t + .03, .15 * d, 'bandpass', 1100 * m, 1.2, .5, out);
    },
  };

  /* ---- Cuerda pulsada (Karplus-Strong) con caché por nota ---- */
  const ksCache = new Map();
  function ksBuf(f, damp, bright) {
    const key = `${f.toFixed(2)}|${damp.toFixed(4)}|${bright.toFixed(2)}`;
    if (ksCache.has(key)) return ksCache.get(key);
    const sr = ctx.sampleRate, len = Math.floor(sr * 3), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    const N = Math.max(2, Math.round(sr / f)), ring = new Float32Array(N);
    let prev = 0;
    for (let i = 0; i < N; i++) { prev += bright * ((Math.random() * 2 - 1) - prev); ring[i] = prev; }
    let p = 0;
    for (let i = 0; i < len; i++) { const nx = (p + 1) % N, v = ring[p]; d[i] = v; ring[p] = damp * .5 * (v + ring[nx]); p = nx; }
    if (ksCache.size > 300) ksCache.delete(ksCache.keys().next().value);
    ksCache.set(key, b);
    return b;
  }
  function ks(t, f, dur, out, { damp, bright, gain, cut, rel = .12 }) {
    const src = ctx.createBufferSource(); src.buffer = ksBuf(f, damp, bright);
    const g = ctx.createGain(), fl = lp(cut);
    g.gain.setValueAtTime(gain, t); g.gain.setValueAtTime(gain, t + dur); g.gain.setTargetAtTime(0, t + dur, rel / 3);
    src.connect(fl); fl.connect(g); g.connect(out); src.start(t); src.stop(t + Math.min(3, dur + rel + .1));
  }

  /* ---- Instrumentos de notas: (t, frecuencia, duración, sonido, salida) ---- */
  const synths = {
    piano(t, f, dur, s, out) {
      const dec = 1 + s.decay * 3, fl = lp(1200 + s.cut ** 2 * 9000), g = ctx.createGain(), end = t + dur + .5;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.3, t + .004); g.gain.setTargetAtTime(0, t + .004, dec / 3);
      g.gain.setTargetAtTime(0, t + dur, .07);
      [[1, 1], [2, .42], [3, .2], [4, .1], [5, .05]].forEach(([h, a]) => {
        const o = osc('sine', f * h * (1 + .0005 * h * h), t, end), og = ctx.createGain();
        og.gain.setValueAtTime(a, t); og.gain.setTargetAtTime(0, t, dec / (1.5 + h));
        o.connect(og); og.connect(fl);
      });
      noise(t, .012, 'bandpass', Math.min(f * 5, 9000), 1, .05 * (.4 + s.res), fl);
      fl.connect(g); g.connect(out);
    },
    epiano(t, f, dur, s, out) {
      const end = t + dur + .9, c = osc('sine', f, t, end), m = osc('sine', f, t, end), mg = ctx.createGain(), g = ctx.createGain(), fl = lp(800 + s.cut ** 2 * 7000);
      mg.gain.setValueAtTime(f * (1 + s.res * 3), t); mg.gain.setTargetAtTime(f * .25, t, .18);
      m.connect(mg); mg.connect(c.frequency); c.connect(fl); fl.connect(g); g.connect(out);
      const dec = .8 + s.decay * 3;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.28, t + .005); g.gain.setTargetAtTime(0, t + .005, dec / 3); g.gain.setTargetAtTime(0, t + dur, .1);
    },
    organ(t, f, dur, s, out) {
      const [g, end] = envGain(t, .012, .06, dur, .08 + s.decay * .3), fl = lp(1500 + s.cut ** 2 * 6000);
      const lfo = osc('sine', 5.8, t, end), lg = ctx.createGain(); lg.gain.value = 3 + s.res * 10; lfo.connect(lg);
      [[.5, .5], [1, 1], [2, .7], [3, .35], [4, .25]].forEach(([r, a]) => {
        const o = osc('sine', f * r, t, end), og = ctx.createGain(); og.gain.value = a; lg.connect(o.detune); o.connect(og); og.connect(fl);
      });
      fl.connect(g); g.connect(out);
    },
    strings(t, f, dur, s, out) {
      const [g, end] = envGain(t, .18, .05, dur, .35 + s.decay * 1.4), fl = lp(800 + s.cut ** 2 * 5000, .5 + s.res * 3);
      [-9, -3, 4, 10].forEach(d => { const o = osc('sawtooth', f, t, end); o.detune.value = d; o.connect(fl); });
      fl.connect(g); g.connect(out);
    },
    pad(t, f, dur, s, out) {
      const [g, end] = envGain(t, .45, .045, dur, .8 + s.decay * 2.2), base = 500 + s.cut ** 2 * 3500, fl = lp(base, .5 + s.res * 6);
      [-7, 7].forEach(d => { const o = osc('sawtooth', f, t, end); o.detune.value = d; o.connect(fl); });
      osc('triangle', f / 2, t, end).connect(fl);
      fl.frequency.setValueAtTime(base * .6, t); fl.frequency.linearRampToValueAtTime(base * 1.4, t + Math.max(.5, dur));
      fl.connect(g); g.connect(out);
    },
    lead(t, f, dur, s, out) {
      const fl = lp(300 + s.cut ** 2 * 7000, .3 + s.res * 11.7), [g, end] = envGain(t, .01, .16, dur, .1 + s.decay * .9);
      [-7, 0, 7].forEach(dt => { const o = osc('sawtooth', f, t, end); o.detune.value = dt; o.connect(fl); });
      fl.connect(g); g.connect(out);
    },
    pluck(t, f, dur, s, out) {
      const top = 200 + s.cut ** 2 * 6000, fl = lp(top, 1 + s.res * 8), g = ctx.createGain(), d = .15 + s.decay * .7, end = t + Math.max(dur, d) + .3;
      fl.frequency.setValueAtTime(top, t); fl.frequency.setTargetAtTime(220, t, d / 3);
      osc('square', f, t, end).connect(fl);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2, t + .003); g.gain.setTargetAtTime(0, t + .003, d / 2); g.gain.setTargetAtTime(0, t + dur, .05);
      fl.connect(g); g.connect(out);
    },
    sbass(t, f, dur, s, out) {
      dur *= dm(s.decay);
      const end = t + dur + .1, top = 200 + s.cut ** 2 * 4000, fl = lp(top, .5 + s.res * 11.5), g = ctx.createGain();
      fl.frequency.setValueAtTime(top, t); fl.frequency.exponentialRampToValueAtTime(90 + s.cut * 120, t + dur);
      osc('sawtooth', f, t, end).connect(fl); osc('square', f / 2, t, end).connect(fl);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.5, t + .005); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      fl.connect(g); g.connect(out);
    },
    ebass(t, f, dur, s, out) {
      ks(t, f, dur, out, { damp: .996 + s.decay * .0035, bright: .35 + s.res * .4, gain: .9, cut: 500 + s.cut ** 2 * 2500, rel: .08 });
      const [g, end] = envGain(t, .005, .18, dur, .08); osc('sine', f, t, end).connect(g); g.connect(out);
    },
    acgtr(t, f, dur, s, out) {
      const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 210; body.gain.value = 5; body.Q.value = 1.2; body.connect(out);
      ks(t, f, dur, body, { damp: .994 + s.decay * .005, bright: .55 + s.res * .45, gain: .55, cut: 2500 + s.cut ** 2 * 9000, rel: .15 });
    },
    elgtr(t, f, dur, s, out) {
      const sh = ctx.createWaveShaper(), k = 1 + s.res * 25, n = 1024, curve = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; curve[i] = Math.tanh(k * x) / Math.tanh(k); }
      sh.curve = curve; const post = lp(1200 + s.cut ** 2 * 5000), g = ctx.createGain(); g.gain.value = .3 / (1 + s.res);
      sh.connect(post); post.connect(g); g.connect(out);
      ks(t, f, dur, sh, { damp: .997 + s.decay * .0025, bright: .7, gain: .5, cut: 6000, rel: .12 });
    },
    pizz(t, f, dur, s, out) {
      ks(t, f, Math.min(dur, .4), out, { damp: .975 + s.decay * .015, bright: .45 + s.res * .3, gain: .6, cut: 1500 + s.cut ** 2 * 5000, rel: .08 });
    },
  };

  /* ---- Sampler ---- */
  function playSample(smp, t, m, dur, s, out, bpm) {
    const buf = smp && smp.buf; if (!buf) return;
    const v = sampleVoice(smp, buf.duration, m, bpm); if (!v) return;
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = v.rate;
    if (v.loop) { src.loop = true; src.loopStart = v.loopStart; src.loopEnd = v.loopEnd; }
    const fl = lp(300 + (s.cut ?? 1) ** 2 * 19000, .5 + (s.res ?? 0) * 8), g = ctx.createGain();
    const a = Math.max(.002, smp.attack || 0), rel = .02 + (s.decay ?? .3) ** 2 * 2.5, peak = .9;
    const held = v.oneShot ? v.length : dur, relAt = t + Math.max(a, held);
    const natEnd = v.loop ? Infinity : t + v.length;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
    if (relAt < natEnd) { g.gain.setValueAtTime(peak, relAt); g.gain.setTargetAtTime(0, relAt, rel / 4); }
    if (natEnd < relAt + rel) g.gain.setTargetAtTime(0, Math.max(t + a, natEnd - .008), .002);
    src.connect(fl); fl.connect(g); g.connect(out);
    src.start(t, v.offset); src.stop(Math.min(natEnd + .01, relAt + rel + .05));
  }
  /** Golpe de batería con una muestra en lugar del sonido sintetizado. */
  function drumSample(pad, t, s, out, accent) {
    const buf = pad.buf, rate = tr(s.tune ?? .5), src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const off = (pad.start || 0) * buf.duration, len = Math.min((buf.duration - off) / rate, .08 + (s.decay ?? .5) ** 1.5 * 3);
    const fl = lp(1500 + (s.tone ?? .6) ** 2 * 18500), g = ctx.createGain(), vol = accent === false ? .75 : 1;
    g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + len * .7); g.gain.linearRampToValueAtTime(0, t + len);
    src.connect(fl); fl.connect(g); g.connect(out); src.start(t, off); src.stop(t + len + .02);
  }

  /** Un pad del Launchpad. off() lo corta (solo si el pad es «Mientras pulsas»). */
  const reversed = new WeakMap();
  function padHit(pad, t, semis, out) {
    const v = padVoice(pad, semis); if (!v) return { off() {} };
    let buf = pad.buf;
    if (v.rev) {
      if (!reversed.has(buf)) {
        const r = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
        for (let ch = 0; ch < buf.numberOfChannels; ch++) { const s = buf.getChannelData(ch), d = r.getChannelData(ch); for (let i = 0, n = s.length; i < n; i++) d[i] = s[n - 1 - i]; }
        reversed.set(buf, r);
      }
      buf = reversed.get(buf);
    }
    const src = ctx.createBufferSource(), fl = lp(v.cutoff), g = ctx.createGain(), end = t + v.length;
    src.buffer = buf; src.playbackRate.value = v.rate;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v.vol, t + Math.min(v.atk, v.length * .9));
    g.gain.setValueAtTime(v.vol, Math.max(t + Math.min(v.atk, v.length * .9), end - v.rel)); g.gain.linearRampToValueAtTime(0, end);
    src.connect(fl); fl.connect(g); g.connect(out); src.start(t, v.offset, v.length * v.rate); src.stop(end + .02);
    return { off() { if (!pad.gate) return; const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0, n + .04); try { src.stop(n + .05); } catch {} } };
  }

  return {
    drums, drumSample, padHit,
    /** Toca una nota MIDI con un instrumento (el sampler usa la muestra de la pista). */
    note(inst, when, m, dur, sound, out, smp, bpm) {
      if (inst === 'sampler') { playSample(smp, when, m, dur, sound, out, bpm); return; }
      (synths[inst] || synths.lead)(when, mtof(m), dur, sound, out);
    },
  };
}
