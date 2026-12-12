// Motor de audio de escritorio: cadenas por pista, reverb compartida, salida protegida,
// programador con margen, notas en vivo y grabación de la entrada de audio.
import { createInstruments } from './instruments.js';
import { generateLoop, generateSample, barSec, GEN_BPM } from './loops.js';
import { DRUM_LANES, commitQueued, isAudible } from '../model.js';
import { hitsAt } from '../launchpad.js';
import { audioSlice, cellBar, loopBar } from '../songaudio.js';
import { STEPS } from '../music.js';
import { songLength, sceneAt, recordBar } from '../song.js';
import { newSample } from '../sampler.js';
import { softClipCurve } from '../../music.js';
import { defaultFx, eqDb, EQ_BANDS, satCurve, delayTime, compSettings, bandDb } from '../fx.js';

export function createEngine(session, hooks = {}, opts = {}) {
  let ctx = null, inst = null, master, revIn, dlyIn, dly, outAn = [], playing = false, mEq = [], mGain, preAn;
  let step = 0, bar = 0, nextT = 0, startT = 0, timer = null;
  const stepDur = () => 60 / session.bpm / 4;

  /** Crea el contexto. Llamar dentro de un gesto del usuario. */
  function init() {
    if (ctx) { if (!opts.ctx && ctx.state !== 'running') ctx.resume(); return ctx; }
    ctx = opts.ctx || new AudioContext({ latencyHint: 'interactive' });
    inst = createInstruments(ctx);
    master = ctx.createGain(); master.gain.value = .7;
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -14; glue.ratio.value = 3; glue.attack.value = .01; glue.release.value = .2;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -4; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = .002; limit.release.value = .1;
    const clip = ctx.createWaveShaper(); clip.curve = new Float32Array(softClipCurve()); clip.oversample = '2x';
    // Mastering: ecualizador de 3 bandas y ganancia antes del compresor y el limitador.
    mEq = EQ_BANDS.map(([, , type, f]) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = .7; return b; });
    mGain = ctx.createGain();
    preAn = ctx.createAnalyser(); preAn.fftSize = 4096; preAn.smoothingTimeConstant = 0; master.connect(preAn);
    master.connect(mEq[0]); mEq[0].connect(mEq[1]); mEq[1].connect(mEq[2]); mEq[2].connect(mGain);
    mGain.connect(glue); glue.connect(limit); limit.connect(clip); clip.connect(ctx.destination);
    const split = ctx.createChannelSplitter(2); clip.connect(split);
    outAn = [0, 1].map(ch => { const a = ctx.createAnalyser(); a.fftSize = 512; split.connect(a, ch); return a; });
    // Reverb compartida
    const conv = ctx.createConvolver(), len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    conv.buffer = ir; revIn = ctx.createGain();
    const rg = ctx.createGain(); rg.gain.value = .5;
    revIn.connect(conv); conv.connect(rg); rg.connect(master);
    // Eco compartido a tempo, con realimentación filtrada.
    dlyIn = ctx.createGain(); dly = ctx.createDelay(2);
    const fb = ctx.createGain(); fb.gain.value = .38;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250;
    const lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = 4500;
    const dw = ctx.createGain(); dw.gain.value = .6;
    dlyIn.connect(dly); dly.connect(hp); hp.connect(lpf); lpf.connect(fb); fb.connect(dly); lpf.connect(dw); dw.connect(master);
    session.tracks.forEach(ensureTrack);
    applyMix();
    return ctx;
  }

  const nodes = new Map();
  function ensureTrack(t) {
    if (!ctx || nodes.has(t.id)) return nodes.get(t.id);
    const g = () => ctx.createGain();
    const n = { in: g(), g: g(), p: ctx.createStereoPanner(), send: g(), dsend: g(), an: ctx.createAnalyser(),
      eq: EQ_BANDS.map(([, , type, f]) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = .8; return b; }),
      satDry: g(), satPre: g(), sat: ctx.createWaveShaper(), satTone: ctx.createBiquadFilter(), satWet: g(),
      post: g(), comp: ctx.createDynamicsCompressor(), makeup: g(), satLinked: false, compLinked: false };
    n.an.fftSize = 256; n.sat.oversample = '2x'; n.satTone.type = 'lowpass';
    // entrada → EQ → saturación (seca / mojada) → compresor → volumen → panorama → salida.
    // La saturación y el compresor solo se conectan cuando están encendidos (apagados no gastan CPU).
    n.in.connect(n.eq[0]); n.eq[0].connect(n.eq[1]); n.eq[1].connect(n.eq[2]);
    n.eq[2].connect(n.satDry); n.satPre.connect(n.sat); n.sat.connect(n.satTone); n.satTone.connect(n.satWet);
    n.satDry.connect(n.post); n.satWet.connect(n.post); n.comp.connect(n.makeup); n.makeup.connect(n.g);
    n.post.connect(n.g);
    n.g.connect(n.p); n.p.connect(master); n.p.connect(n.an); n.g.connect(n.send); n.send.connect(revIn); n.g.connect(n.dsend); n.dsend.connect(dlyIn);
    nodes.set(t.id, n);
    return n;
  }
  function applyMix() {
    if (!ctx) return;
    const now = ctx.currentTime;
    master.gain.setTargetAtTime((session.master ?? .7) ** 2 * 1.43, now, .015);
    session.tracks.forEach(t => {
      const n = ensureTrack(t);
      n.g.gain.setTargetAtTime(isAudible(session, t) ? t.vol ** 2 * 1.4 : 0, now, .015);
      n.p.pan.setTargetAtTime(t.pan, now, .015);
      n.send.gain.setTargetAtTime(t.sound.rev ?? 0, now, .02);
      applyFx(t, n, now);
    });
    dly.delayTime.setTargetAtTime(delayTime(session.bpm), now, .05);
    applyMastering();
  }

  function applyFx(t, n, now) {
    const fx = t.fx ??= defaultFx();
    EQ_BANDS.forEach(([k], i) => n.eq[i].gain.setTargetAtTime(fx.eq.on ? eqDb(fx.eq[k]) : 0, now, .02));
    if (fx.sat.on !== n.satLinked) {
      if (fx.sat.on) n.eq[2].connect(n.satPre); else n.eq[2].disconnect(n.satPre);
      n.satLinked = fx.sat.on;
    }
    if (fx.comp.on !== n.compLinked) {
      n.post.disconnect();
      n.post.connect(fx.comp.on ? n.comp : n.g);
      n.compLinked = fx.comp.on;
    }
    const key = fx.sat.style + fx.sat.drive.toFixed(3);
    if (n.satKey !== key) { n.sat.curve = satCurve(fx.sat.drive, fx.sat.style); n.satKey = key; }
    n.satTone.frequency.setTargetAtTime(fx.sat.style === 'cinta' ? 7000 : 18000, now, .02);
    n.satPre.gain.setTargetAtTime(1 + fx.sat.drive * 2, now, .02);
    n.satWet.gain.setTargetAtTime(fx.sat.on ? .9 / (1 + fx.sat.drive) : 0, now, .02);
    n.satDry.gain.setTargetAtTime(fx.sat.on ? .25 : 1, now, .02);
    const c = compSettings(fx.comp.amount);
    n.comp.threshold.setTargetAtTime(fx.comp.on ? c.threshold : 0, now, .02);
    n.comp.ratio.setTargetAtTime(fx.comp.on ? c.ratio : 1, now, .02);
    n.comp.attack.setTargetAtTime(c.attack, now, .02); n.comp.release.setTargetAtTime(c.release, now, .02);
    n.makeup.gain.setTargetAtTime(fx.comp.on ? c.makeup : 1, now, .02);
    n.dsend.gain.setTargetAtTime(fx.delay, now, .02);
  }

  function applyMastering() {
    if (!ctx) return;
    const m = session.mastering, r = m && m.on && m.result, now = ctx.currentTime;
    ['low', 'mid', 'high'].forEach((k, i) => mEq[i].gain.setTargetAtTime(r ? r[k] : 0, now, .05));
    mGain.gain.setTargetAtTime(r ? 10 ** (r.gain / 20) : 1, now, .05);
  }

  /** Escucha la mezcla unos segundos y mide graves, medios, agudos y nivel medio. */
  function analyseMix(seconds = 6, onProgress) {
    init();
    const bins = preAn.frequencyBinCount, spec = new Float32Array(bins), acc = new Float64Array(bins), wave = new Float32Array(preAn.fftSize);
    let frames = 0, sq = 0, count = 0;
    return new Promise(resolve => {
      const t0 = performance.now();
      const iv = setInterval(() => {
        preAn.getFloatFrequencyData(spec);
        for (let i = 0; i < bins; i++) acc[i] += 10 ** (Math.max(-160, spec[i]) / 10);
        preAn.getFloatTimeDomainData(wave);
        for (let i = 0; i < wave.length; i++) sq += wave[i] * wave[i];
        count += wave.length; frames++;
        const p = (performance.now() - t0) / (seconds * 1000);
        onProgress && onProgress(Math.min(1, p));
        if (p >= 1) {
          clearInterval(iv);
          const avg = new Float32Array(bins); for (let i = 0; i < bins; i++) avg[i] = 10 * Math.log10(acc[i] / frames + 1e-16);
          resolve({ ...bandDb(avg, ctx.sampleRate), rms: 10 * Math.log10(sq / count + 1e-12) });
        }
      }, 100);
    });
  }

  /** Respuesta en dB de un ecualizador de 3 bandas con ganancias {low, mid, high} (dB). */
  let probe = null;
  function eqResponse(gains, freqs) {
    if (!ctx) return null;
    probe ??= EQ_BANDS.map(([, , type, f]) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = .8; return b; });
    const f = new Float32Array(freqs), out = new Float32Array(freqs.length), mag = new Float32Array(freqs.length), ph = new Float32Array(freqs.length);
    EQ_BANDS.forEach(([k], i) => {
      probe[i].gain.value = gains[k];
      probe[i].getFrequencyResponse(f, mag, ph);
      for (let j = 0; j < out.length; j++) out[j] += 20 * Math.log10(mag[j]);
    });
    return out;
  }

  /* ---- Programador ---- */
  function schedule() {
    const ahead = document.hidden ? 1.2 : .12;
    while (nextT < ctx.currentTime + ahead) {
      playStep(step, nextT);
      const s = step, t = nextT, b = bar;
      setTimeout(() => playing && hooks.onStep && hooks.onStep(s, b), Math.max(0, (t - ctx.currentTime) * 1000));
      nextT += stepDur();
      step = (step + 1) % STEPS;
      if (step === 0) bar++;
    }
  }
  function playStep(st, t) {
    if (st === 0) {
      const before = session.tracks.map(x => x.playing).join();
      if (session.mode === 'song') {
        const len = songLength(session.song);
        if (bar >= len) bar = len && session.loopSong !== false ? 0 : bar;
        session.tracks.forEach(tk => { tk.queued = null; tk.playing = sceneAt(session.song, tk, bar); });
        if (!len || bar >= len) setTimeout(() => hooks.onSongEnd && hooks.onSongEnd(), Math.max(0, (t - ctx.currentTime) * 1000));
      } else {
        commitQueued(session);
        if (session.arrRec) recordBar(session.song, session.tracks, session.arrRec.bar++);
      }
      session.tracks.forEach(tk => { if (tk.pendingRec != null && tk.inOn) { const cell = tk.pendingRec; tk.pendingRec = null; startCapture(tk, cell, t); } });
      if (!opts.ctx && session.tracks.map(x => x.playing).join() !== before) setTimeout(() => hooks.onLaunch && hooks.onLaunch(), Math.max(0, (t - ctx.currentTime) * 1000));
    }
    session.tracks.forEach(tk => {
      const lk = st === 0 && session.mode !== 'song' ? loopBar(tk) : 0;
      if (tk.playing < 0) return;
      const c = tk.cells[tk.playing]; if (!c) return;
      const out = ensureTrack(tk).in;
      if (tk.type === 'drums') DRUM_LANES.forEach(([k]) => { if (c.lanes[k][st]) drum(tk, k, t, out, k === 'hat' && st % 4 === 0); });
      else if (tk.type === 'inst') c.notes.forEach(n => { if (n.s === st) inst.note(tk.inst, t, n.m, stepDur() * n.l * .95, tk.sound, out, tk.sample, session.bpm); });
      else if (tk.type === 'pads') hitsAt(c, st).forEach(h => { const pad = tk.banks[h.b] && tk.banks[h.b][h.p]; if (pad) inst.padHit(pad, t, h.semis || 0, out); });
      else if (tk.type === 'audio' && st === 0 && c.buf) {
        // Audios de varios compases y canciones: cada compás toca su trozo.
        let k = 0;
        if (session.mode === 'song') k = cellBar(session.song, tk, bar);
        else k = lk;
        const sl = audioSlice(c, k, session.bpm);
        if (sl) {
          const src = ctx.createBufferSource(); src.buffer = c.buf; src.playbackRate.value = sl.rate;
          src.connect(out); src.start(t, sl.offset, sl.dur); src.stop(t + sl.dur / sl.rate + .01);
        }
      }
    });
  }
  function play() {
    init();
    if (playing) return;
    playing = true; step = 0; bar = session.mode === 'song' ? (session.songPos || 0) : 0;
    session.tracks.forEach(x => { x._kFor = undefined; });
    nextT = startT = ctx.currentTime + .06;
    timer = setInterval(schedule, 25); schedule();
  }
  function stop() {
    playing = false; clearInterval(timer); timer = null; step = 0;
  }
  /** Posición en pasos (con decimales) desde que empezó a sonar. */
  const posSteps = () => ctx ? (ctx.currentTime - startT) / stepDur() : 0;

  /** Programa de golpe `steps` pasos de la canción (para renderizar sin conexión). */
  function scheduleAll(steps, t0, from = 0) {
    init(); playing = true;
    for (let i = from; i < steps; i++) { bar = Math.floor(i / STEPS); playStep(i % STEPS, t0 + i * stepDur()); }
    playing = false;
  }

  /** Un golpe de batería: la muestra del pad si la tiene, si no el sonido del kit. */
  function drum(tk, k, t, out, accent) {
    const pad = tk.pads && tk.pads[k];
    if (pad && pad.buf) inst.drumSample(pad, t, tk.sound, out, accent);
    else inst.drums[k](t, tk.sound, out, accent);
  }

  /* ---- Tocar en vivo ---- */
  function hit(t, lane, accent = true) {
    init();
    drum(t, lane, ctx.currentTime + .005, ensureTrack(t).in, accent);
  }
  /** Toca un pad del Launchpad ahora mismo. */
  function padOn(t, b, p, semis = 0) {
    init();
    const pad = t.banks[b] && t.banks[b][p];
    return pad ? inst.padHit(pad, ctx.currentTime + .005, semis, ensureTrack(t).in) : { off() {} };
  }
  function noteOn(t, m) {
    init();
    const g = ctx.createGain(); g.connect(ensureTrack(t).in);
    inst.note(t.inst, ctx.currentTime + .005, m, 30, t.sound, g, t.sample, session.bpm);
    // En «Una vez» y «Trocear» la muestra suena entera aunque sueltes la tecla.
    const free = t.inst === 'sampler' && t.sample && t.sample.mode !== 'classic';
    return { off() { if (!free) g.gain.setTargetAtTime(0, ctx.currentTime, .06); setTimeout(() => g.disconnect(), free ? 20000 : 2500); } };
  }
  /** Toca una muestra suelta (para escucharla en el editor del sampler). */
  function previewSample(smp, m, sound = {}) {
    init();
    inst.note('sampler', ctx.currentTime + .01, m, smp.mode === 'classic' ? Math.min(2, smp.buf.duration) : 1, { cut: 1, res: 0, decay: .3, ...sound }, master, smp, session.bpm);
  }

  /** Graba del micrófono o la interfaz hasta que se llame a stop(); devuelve un AudioBuffer. */
  async function recordSample(maxSecs = 10, onLevel) {
    init();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(2048, 1, 1), sink = ctx.createGain(); sink.gain.value = 0;
    const chunks = []; let n = 0, done;
    const finished = new Promise(r => { done = r; });
    const finish = () => {
      if (!proc.onaudioprocess) return;
      proc.onaudioprocess = null; src.disconnect(); proc.disconnect(); stream.getTracks().forEach(x => x.stop());
      const out = ctx.createBuffer(1, Math.max(1, n), ctx.sampleRate), d = out.getChannelData(0);
      let o = 0; chunks.forEach(c => { d.set(c, o); o += c.length; });
      done(out);
    };
    proc.onaudioprocess = e => {
      const c = new Float32Array(e.inputBuffer.getChannelData(0)); chunks.push(c); n += c.length;
      if (onLevel) { let p = 0; for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i])); onLevel(p, n / ctx.sampleRate); }
      if (n >= maxSecs * ctx.sampleRate) finish();
    };
    src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
    return { stop() { finish(); return finished; }, finished };
  }
  /** Escucha un loop de la biblioteca o un instrumento, por la salida general. */
  async function audition(type, item, sound) {
    init();
    const t0 = ctx.currentTime + .05, sd = stepDur();
    if (type === 'audio') { const buf = item.buf || await generateLoop(item.gen); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(master); s.start(t0); return; }
    if (type === 'drums') { for (let i = 0; i < STEPS; i++) DRUM_LANES.forEach(([k]) => item.lanes[k][i] && inst.drums[k](t0 + i * sd, sound, master, k === 'hat' && i % 4 === 0)); return; }
    item.notes.forEach(n => inst.note(item.inst, t0 + n.s * sd, n.m, sd * n.l * .95, sound, master));
  }
  function demoInstrument(I, base) {
    init();
    const t0 = ctx.currentTime + .05, sd = .16;
    if (I.kit) {
      const s = { tune: .5, decay: .5, tone: .6, kit: I.kit };
      [['kick', 0], ['hat', 1], ['snare', 2], ['hat', 3], ['kick', 4], ['kick', 5], ['snare', 6], ['perc', 7]].forEach(([k, i]) => inst.drums[k](t0 + i * sd, s, master, true));
      return;
    }
    const s = { cut: .6, res: .3, decay: .5 };
    if (I.id === 'sampler') {
      generateSample().then(buf => {
        const smp = newSample('', { buf, loop: true, loopStart: .25, loopEnd: .8 }), t1 = ctx.currentTime + .05, s2 = { ...s, cut: 1, res: 0, decay: .35 };
        [0, 4, 7, 12].forEach((d, i) => inst.note('sampler', t1 + i * sd, 60 + d, sd * .9, s2, master, smp));
        [0, 4, 7].forEach(d => inst.note('sampler', t1 + 4 * sd, 60 + d, .9, s2, master, smp));
      });
      return;
    }
    [0, 4, 7, 12].forEach((d, i) => inst.note(I.id, t0 + i * sd, base + d, sd * .9, s, master));
    [0, 4, 7].forEach(d => inst.note(I.id, t0 + 4 * sd, base + d, .9, s, master));
  }

  /* ---- Entrada de audio (guitarra / micrófono) ---- */
  async function enableInput(t) {
    init();
    if (t.inOn) { t.stream.getTracks().forEach(x => x.stop()); t.inOn = false; t.monitor = false; return false; }
    t.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const src = ctx.createMediaStreamSource(t.stream);
    t.inAn = ctx.createAnalyser(); t.inAn.fftSize = 512; src.connect(t.inAn);
    t.monG = ctx.createGain(); t.monG.gain.value = 0; src.connect(t.monG); t.monG.connect(ensureTrack(t).in);
    const proc = ctx.createScriptProcessor(2048, 1, 1), sink = ctx.createGain(); sink.gain.value = 0;
    src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
    proc.onaudioprocess = e => { if (t.capturing) t.chunks.push({ t0: e.playbackTime, data: new Float32Array(e.inputBuffer.getChannelData(0)) }); };
    t.inOn = true;
    return true;
  }
  function setMonitor(t, on) { t.monitor = on; if (t.monG) t.monG.gain.value = on ? 1 : 0; }
  function startCapture(t, cell, when) {
    t.chunks = []; t.capturing = true; t.recCell = cell;
    const dur = barSec(session.bpm), bpmAt = session.bpm;
    setTimeout(() => hooks.onCaptureStart && hooks.onCaptureStart(t), Math.max(0, (when - ctx.currentTime) * 1000));
    setTimeout(() => {
      t.capturing = false;
      const sr = ctx.sampleRate, len = Math.round(dur * sr), out = ctx.createBuffer(1, len, sr), od = out.getChannelData(0);
      t.chunks.forEach(ch => {
        const off = Math.round((ch.t0 - when) * sr);
        for (let i = 0; i < ch.data.length; i++) { const j = off + i; if (j >= 0 && j < len) od[j] = ch.data[i]; }
      });
      t.chunks = []; t.recCell = null;
      hooks.onCaptured && hooks.onCaptured(t, cell, out, bpmAt);
    }, (when - ctx.currentTime + dur) * 1000 + 250);
  }

  /* ---- Medidores ---- */
  const tmp = new Float32Array(512);
  function peak(an) {
    if (!an) return 0;
    const a = tmp.subarray(0, an.fftSize); an.getFloatTimeDomainData(a);
    let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
    return m;
  }

  return {
    init, scheduleAll, ensureTrack, applyMix, applyMastering, analyseMix, eqResponse, play, stop, posSteps, hit, padOn, noteOn, previewSample, recordSample, audition, demoInstrument,
    enableInput, setMonitor,
    get ctx() { return ctx; },
    isPlaying: () => playing,
    reduction: t => { const c = nodes.get(t.id)?.comp; return c ? (typeof c.reduction === 'number' ? c.reduction : c.reduction.value) : 0; },
    level: t => peak(nodes.get(t.id)?.an),
    inputLevel: t => peak(t.inAn),
    outLevels: () => outAn.map(peak),
    decode: async ab => { init(); return ctx.decodeAudioData(ab); },
    generateLoop, generateSample,
  };
}
