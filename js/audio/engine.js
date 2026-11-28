// Motor: canales Tone (EQ, filtro, pan, envío a reverb), transporte con swing, desbloqueo en iPhone y medidores.
import { CHANNELS, DRUMS, isAudible, commitQueuedPattern } from '../state.js';
import { BASS_ROWS, SYNTH_ROWS, toneHz, panValue, softClipCurve } from '../music.js';
import { createVoices } from './voices.js';

const RAMP = .02;

function silentWavBlob() {
  const rate = 8000, n = rate / 2, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  return new Blob([buf], { type: 'audio/wav' });
}

export function createEngine(store) {
  const T = window.Tone;
  let built = false, unlocked = false, playing = false, pos = -1, silentEl = null;
  const chans = {}, meters = {}, stepCbs = [];
  let voices, master, peakAn;

  function build() {
    if (built) return;
    built = true;
    // Margen en el maestro + compresor + recorte suave final: la salida nunca supera 0 dBFS.
    const clip = new T.WaveShaper(softClipCurve(), 4096).toDestination();
    const limiter = new T.Limiter(-6).connect(clip);
    master = new T.Gain(.5).connect(limiter);
    meters.master = new T.Meter({ normalRange: true });
    clip.connect(meters.master);
    peakAn = T.getContext().rawContext.createAnalyser();
    peakAn.fftSize = 2048;
    T.connect(clip, peakAn);
    const reverb = new T.Reverb({ decay: 2.4, wet: 1 }).connect(master);
    for (const ch of CHANNELS) {
      const gain = new T.Gain(0);
      const eq = [new T.Filter({ type: 'lowshelf' }), new T.Filter({ type: 'peaking', Q: 1.1 }), new T.Filter({ type: 'highshelf' })];
      const lp = new T.Filter({ type: 'lowpass', frequency: 20000 });
      const pan = new T.Panner(0), send = new T.Gain(0);
      meters[ch] = new T.Meter({ normalRange: true });
      gain.chain(...eq, lp, pan, master);
      pan.connect(send); send.connect(reverb); pan.connect(meters[ch]);
      chans[ch] = { gain, eq, lp, pan, send };
    }
    voices = createVoices(Object.fromEntries(CHANNELS.map(c => [c, chans[c].gain.input])));
    T.getTransport().scheduleRepeat(tick, '16n', 0);
    apply(store.get());
  }

  function apply(p) {
    if (!built) return;
    for (const ch of CHANNELS) {
      const c = chans[ch], m = p.mix[ch];
      c.gain.gain.rampTo(isAudible(p, ch) ? m.vol : 0, RAMP);
      c.pan.pan.rampTo(panValue(m.pan), RAMP);
      c.send.gain.rampTo(m.rev * .9, RAMP);
      m.eq.forEach((b, i) => { c.eq[i].frequency.rampTo(b.f, RAMP); c.eq[i].gain.rampTo(b.g, RAMP); });
      c.lp.frequency.rampTo(DRUMS.includes(ch) ? toneHz(p.sound[ch].tone) : 20000, RAMP);
    }
    const tr = T.getTransport();
    if (tr.bpm.value !== p.bpm) tr.bpm.value = p.bpm;
    tr.swingSubdivision = '16n';
    tr.swing = p.swing;
  }

  function tick(time) {
    const p = store.get();
    pos = (pos + 1) % 16;
    const s = pos;
    if (s === 0 && p.queued) {
      commitQueuedPattern(p);
      T.getDraw().schedule(() => store.update(() => {}, 'pattern'), time);
    }
    const P = p.patterns[p.current], sixteenth = 60 / p.bpm / 4;
    for (const d of DRUMS) if (P.drums[d][s]) voices[d](time, p.sound[d], s % 4 === 2);
    if (P.bass[s] >= 0) voices.bass(time, BASS_ROWS[P.bass[s]].hz, sixteenth * 1.6, p.sound.bass);
    if (P.synth[s] >= 0) voices.synth(time, SYNTH_ROWS[P.synth[s]].hz, sixteenth * 1.5, p.sound.synth);
    T.getDraw().schedule(() => { if (playing) stepCbs.forEach(cb => cb(s)); }, time);
  }

  // Debe llamarse desde un gesto del usuario. Lo síncrono va primero: iOS solo concede el permiso
  // de audio dentro del propio gesto (touchend/pointerup/click).
  function unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* no soportado */ }
    if (!silentEl) {
      silentEl = document.createElement('audio');
      silentEl.src = URL.createObjectURL(silentWavBlob());
      silentEl.loop = true;
      silentEl.setAttribute('playsinline', '');
    }
    if (silentEl.paused) silentEl.play().catch(() => {});
    const started = T.start();
    build();
    unlocked = true;
    return started.catch(() => {});
  }

  const needsUnlock = () => !unlocked || T.getContext().state !== 'running' || (silentEl && silentEl.paused);
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click']) {
    document.addEventListener(ev, () => { if (needsUnlock()) unlock(); }, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && T.getContext().state !== 'running') T.getContext().resume().catch(() => {});
  });
  store.subscribe(p => apply(p));

  return {
    unlock,
    async start() {
      await unlock();
      if (store.get().queued) store.update(p => commitQueuedPattern(p), 'pattern');
      pos = -1; playing = true;
      const tr = T.getTransport();
      tr.position = 0;
      tr.start('+0.05');
    },
    stop() {
      if (!built) return;
      playing = false;
      T.getTransport().stop();
      pos = -1;
      stepCbs.forEach(cb => cb(-1));
    },
    isPlaying: () => playing,
    peak() {
      if (!peakAn) return 0;
      const b = new Float32Array(peakAn.fftSize); peakAn.getFloatTimeDomainData(b);
      let m = 0; for (const v of b) m = Math.max(m, Math.abs(v)); return m;
    },
    onStep(cb) { stepCbs.push(cb); },
    level: ch => (meters[ch] ? Math.min(1, meters[ch].getValue()) : 0),
    async preview(ch, row) {
      await unlock();
      const p = store.get(), t = T.now() + .01;
      if (ch === 'bass') voices.bass(t, BASS_ROWS[row].hz, .3, p.sound.bass);
      else if (ch === 'synth') voices.synth(t, SYNTH_ROWS[row].hz, .3, p.sound.synth);
      else voices[ch](t, p.sound[ch], false);
    },
  };
}
