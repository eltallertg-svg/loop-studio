// Herramientas de análisis: tonalidad del proyecto, acordes, separar pistas y corrección de afinación.
import { PC_NAMES, chroma, notesChroma, detectKey, keyName, keyLong, scalePcs, notesChords, audioChords } from '../analysis.js';
import { separate, separateLong } from '../separate.js';
import { SONG_MIN_SECS } from './songimport.js';
import { lane } from '../song.js';
import { pitchTrack, correctionCurve, correctPitch, toMidi, HOP } from '../pitchfix.js';
import { addAudioTrack } from '../model.js';
import { noteName } from '../music.js';
import { barSec, GEN_BPM } from '../audio/loops.js';
import { $, $$, cssv, esc, icon, toast } from './controls.js';

const channelsOf = buf => Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
const toBuffer = (chs, sr) => {
  const b = new AudioBuffer({ length: chs[0].length, numberOfChannels: chs.length, sampleRate: sr });
  chs.forEach((c, i) => b.copyToChannel(c, i));
  return b;
};
const monoOf = buf => buf.numberOfChannels > 1 ? Float32Array.from(buf.getChannelData(0), (v, i) => (v + buf.getChannelData(1)[i]) / 2) : buf.getChannelData(0);
const STEM_COLOR = { drums: '--kick', bass: '--bass', vocals: '--perc', other: '--synth' };

export function setupTools(app) {
  const { session, engine } = app;
  session.key ??= { root: 9, minor: true };

  /* ---------- Tonalidad ---------- */
  const btn = $('#keyBtn'), pop = $('#keyPop');
  app.renderKey = () => { $('#keyName').textContent = keyName(session.key); btn.title = 'Tonalidad: ' + keyLong(session.key) + ' · clic para cambiarla o detectarla'; };
  function detectProjectKey() {
    const ch = new Float64Array(12);
    session.tracks.forEach(t => t.cells.forEach(c => {
      if (!c) return;
      if (t.type === 'inst' && !(t.inst === 'sampler' && t.sample && t.sample.mode === 'slice')) notesChroma(c.notes || [], ch);
      else if (t.type === 'audio' && c.buf) {
        const a = chroma(monoOf(c.buf), c.buf.sampleRate, 0, Math.min(c.buf.length, c.buf.sampleRate * 4), 4096), tot = a.reduce((x, y) => x + y, 0);
        if (tot) a.forEach((v, i) => { ch[i] += v / tot * 16; });
      }
    }));
    return detectKey(ch);
  }
  function renderPop() {
    const k = session.key;
    pop.innerHTML = `<p class="kp-h">TONALIDAD DEL PROYECTO</p>
      <button class="pill on kp-detect" id="kpDetect">Detectar en mi canción</button>
      ${[false, true].map(minor => `<p class="kp-sub">${minor ? 'Menor' : 'Mayor'}</p><div class="kp-grid">${PC_NAMES.map((n, r) =>
        `<button class="${k.root === r && k.minor === minor ? 'on' : ''}" data-r="${r}" data-m="${minor ? 1 : 0}">${n}${minor ? ' m' : ''}</button>`).join('')}</div>`).join('')}
      <p class="kp-note">Se usa para afinar las voces y como guía. No cambia lo que ya has tocado.</p>`;
    $$('.kp-grid button', pop).forEach(b => b.onclick = () => { session.key = { root: +b.dataset.r, minor: b.dataset.m === '1' }; app.dirty = true; app.renderKey(); renderPop(); app.renderEditor(); });
    $('#kpDetect', pop).onclick = () => {
      const k2 = detectProjectKey();
      if (!k2) { toast('Aún no hay notas ni audios para detectar la tonalidad'); return; }
      session.key = k2; app.dirty = true; app.renderKey(); renderPop(); app.renderEditor(); toast('Tonalidad detectada: ' + keyLong(k2));
    };
  }
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  document.body.appendChild(pop); // fuera de la pantalla superior, que recorta lo que sobresale
  btn.onclick = () => {
    if (!pop.hidden) { close(); return; }
    const r = btn.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(innerWidth - 338, r.left + r.width / 2 - 165)) + 'px'; pop.style.top = (r.bottom + 12) + 'px';
    pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); renderPop();
  };
  document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) close(); });
  app.renderKey();

  /* ---------- Acordes ---------- */
  function chordsOf(t, c) {
    if (!c) return [];
    if (t.type === 'audio') {
      if (!c.buf) return [];
      if (!c._chords) {
        const bar = Math.min(c.buf.length, Math.round(barSec(c.bpm || GEN_BPM) * c.buf.sampleRate));
        c._chords = audioChords(monoOf(c.buf).subarray(0, bar), c.buf.sampleRate, 1);
      }
      return c._chords;
    }
    if (t.type === 'inst' && c.notes && !(t.inst === 'sampler' && t.sample && t.sample.mode === 'slice')) return notesChords(c.notes);
    return [];
  }
  /** Tira de acordes encima del editor de notas o debajo de la onda. */
  app.chordStrip = (t, c) => {
    const list = chordsOf(t, c);
    return `<div class="chords" aria-label="Acordes"><span class="ch-lab">ACORDES</span>${list.length
      ? list.map(x => `<span class="ch" style="grid-column:${x.s + 2} / span ${x.l}">${esc(x.name)}</span>`).join('')
      : `<span class="ch-none">${t.type === 'audio' ? 'No se distinguen acordes en este audio' : 'Toca dos o más notas a la vez para ver el acorde'}</span>`}</div>`;
  };
  app.updateChords = () => {
    const el = $('#edMain .chords'); if (!el) return;
    const t = session.tracks[app.sel.t], c = t.cells[app.sel.s];
    el.outerHTML = app.chordStrip(t, c);
  };

  /* ---------- Separar pistas ---------- */
  app.separateCell = async (t, c) => {
    if (app.separating) return;
    app.separating = true;
    const si = app.sel.s;
    try {
      const buf = c.buf || await engine.generateLoop(c.gen);
      toast('Separando pistas…');
      let last = 0;
      const long = c.long || buf.duration > SONG_MIN_SECS, step = long ? 10 : 20;
      const stems = await (long ? separateLong : separate)(channelsOf(buf), buf.sampleRate, p => { const pc = Math.round(p * 100); if (pc - last >= step) { last = pc; toast(`Separando pistas… ${pc}%`); } });
      let after = t, n = 0;
      for (const st of stems) {
        let e = 0; const d = st.channels[0]; for (let i = 0; i < d.length; i += 8) e += d[i] * d[i];
        if (Math.sqrt(e / (d.length / 8)) < 2e-3) continue; // casi vacía: no se crea
        const nt = addAudioTrack(session, `${st.name} · ${c.name}`, after, { c: STEM_COLOR[st.key], pan: t.pan });
        nt.cells[si] = { name: st.name, buf: toBuffer(st.channels, buf.sampleRate), bpm: c.bpm || GEN_BPM };
        ['bars', 'off', 'long'].forEach(k => { if (c[k] !== undefined) nt.cells[si][k] = c[k]; });
        session.song.lanes[nt.id] = lane(session.song, t).slice(); // suena donde suena la original
        if (t.playing === si) nt.playing = si;
        engine.ensureTrack(nt); after = nt; n++;
      }
      t.mute = true; engine.applyMix();
      app.sel = { t: session.tracks.indexOf(t) + 1, s: si }; app.dirty = true;
      app.render();
      toast(`${n} pistas nuevas (${stems.map(s => s.name).join(', ')}). La original queda silenciada (M).`);
    } catch (e) { console.error(e); toast('No se pudo separar este audio'); }
    finally { app.separating = false; }
  };

  /* ---------- Corrección de afinación ---------- */
  let pending = 0;
  app.tunePanel = (main, t, c) => {
    const src = c.orig || c.buf;
    if (!src) { main.insertAdjacentHTML('beforeend', '<div class="ed-empty"><div>Cargando el audio…</div></div>'); return; }
    if (!c._f0 || c._f0src !== src) { c._f0 = pitchTrack(monoOf(src), src.sampleRate); c._f0src = src; }
    const f0 = c._f0, voiced = f0.filter(Boolean).length;
    const tune = c.tune || { amount: .8, speed: .35, scale: 'key' };
    const col = cssv(t.c), k = session.key;
    const box = document.createElement('div'); box.className = 'tune';
    if (voiced < f0.length * .05) {
      box.innerHTML = `<div class="ed-empty"><div><b>No encuentro una melodía clara</b><br>La corrección funciona con voces o instrumentos que tocan una sola nota cada vez.<br>Graba tu voz en la pista «Guitarra / Micro» y vuelve aquí.</div></div>`;
      main.appendChild(box); return;
    }
    box.innerHTML = `<div class="smp-bar">
        <div class="seg sm" id="tnScale"><button data-s="key" class="${tune.scale === 'key' ? 'on' : ''}" title="Solo las notas de ${keyLong(k)}">Escala: ${keyName(k)}</button><button data-s="chrom" class="${tune.scale === 'chrom' ? 'on' : ''}" title="Las 12 notas">Cromática</button></div>
        <label class="smp-sens">Intensidad<input type="range" min="0" max="1" step=".01" value="${tune.amount}" id="tnAmt"><b id="tnAmtV">${Math.round(tune.amount * 100)}%</b></label>
        <label class="smp-sens">Robot<input type="range" min="0" max="1" step=".01" value="${tune.speed}" id="tnSpd">Natural</label>
        <span class="smp-sep"></span>
        ${c.orig ? `<span class="smp-sens">Escuchar</span><button class="pill" id="tnOrig" title="Escuchar como lo grabaste">${icon.ear} Original</button><button class="pill" id="tnFix" title="Escuchar con la corrección">${icon.ear} Corregido</button><button class="pill" id="tnOff" title="Volver al audio original">Quitar</button>`
          : '<button class="pill on" id="tnApply">Corregir afinación</button>'}
      </div>
      <div class="smp-wave tune-view"><canvas></canvas></div>
      <div class="smp-info"><span>Línea gris: cómo lo cantaste · línea de color: ${c.orig ? 'cómo suena ahora' : 'cómo sonará'}</span><span>Las bandas claras son las notas de ${keyLong(k)}</span></div>`;
    main.appendChild(box);
    const cv = $('canvas', box);
    const opts = () => ({ scale: tune.scale === 'key' ? scalePcs(k) : null, amount: tune.amount, speed: tune.speed });
    function draw() {
      const shifts = correctionCurve(f0, src.sampleRate, opts());
      const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      const g = cv.getContext('2d'); g.scale(dpr, dpr);
      let lo = 127, hi = 0;
      f0.forEach(v => { if (v) { const m = toMidi(v); lo = Math.min(lo, m); hi = Math.max(hi, m); } });
      lo = Math.floor(lo) - 2; hi = Math.ceil(hi) + 2; if (hi - lo < 10) { const mid = (hi + lo) / 2; lo = Math.floor(mid - 5); hi = Math.ceil(mid + 5); }
      const y = m => h - (m - lo + .5) / (hi - lo + 1) * h, rowH = h / (hi - lo + 1), pcs = scalePcs(k), ink = cssv('--ink'), muted = cssv('--muted');
      g.font = '700 9.5px Urbanist, sans-serif'; g.textBaseline = 'middle';
      for (let m = lo; m <= hi; m++) {
        const inScale = pcs.includes(((m % 12) + 12) % 12);
        if (!inScale) continue;
        g.fillStyle = ink + '0f'; g.fillRect(0, y(m) - rowH / 2, w, rowH);
        const pc = ((m % 12) + 12) % 12, deg = pcs.indexOf(pc);
        if (rowH >= 16 || deg === 0 || deg === 2 || deg === 4) { g.fillStyle = deg === 0 ? ink : muted; g.fillText(noteName(m), 6, y(m)); }
      }
      const X = f => 36 + f / f0.length * (w - 40);
      const line = (val, color, width) => {
        g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.beginPath(); let on = false;
        for (let f = 0; f < f0.length; f++) {
          if (!f0[f]) { on = false; continue; }
          const yy = y(val(f));
          if (on) g.lineTo(X(f), yy); else { g.moveTo(X(f), yy); on = true; }
        }
        g.stroke();
      };
      line(f => toMidi(f0[f]), muted, 1.5);
      line(f => toMidi(f0[f]) + shifts[f], col, 2.5);
    }
    requestAnimationFrame(draw);

    function apply() {
      const base = c.orig || c.buf, r = correctPitch(channelsOf(base), base.sampleRate, opts());
      c.orig = base; c.buf = toBuffer(r.channels, base.sampleRate); c.tune = { ...tune }; delete c.gen; c._chords = null;
      app.redrawClips(t); app.dirty = true;
    }
    const later = () => { draw(); if (!c.orig) return; clearTimeout(pending); pending = setTimeout(apply, 180); };
    $$('#tnScale button', box).forEach(b => b.onclick = () => { tune.scale = b.dataset.s; c.tune = { ...tune }; $$('#tnScale button', box).forEach(x => x.classList.toggle('on', x === b)); later(); });
    const amt = $('#tnAmt', box), spd = $('#tnSpd', box);
    amt.addEventListener('input', () => { tune.amount = +amt.value; $('#tnAmtV', box).textContent = Math.round(tune.amount * 100) + '%'; later(); });
    spd.addEventListener('input', () => { tune.speed = +spd.value; later(); });
    const ap = $('#tnApply', box);
    if (ap) ap.onclick = () => { apply(); app.renderEditor(); toast('Afinación corregida · mueve los controles para ajustarla'); };
    const listen = buf => engine.audition('audio', { buf });
    const o = $('#tnOrig', box); if (o) o.onclick = () => listen(c.orig);
    const fx = $('#tnFix', box); if (fx) fx.onclick = () => listen(c.buf);
    const off = $('#tnOff', box);
    if (off) off.onclick = () => { c.buf = c.orig; delete c.orig; delete c.tune; c._chords = null; app.redrawClips(t); app.dirty = true; app.renderEditor(); toast('Corrección quitada: vuelve el audio original'); };
  };
}
