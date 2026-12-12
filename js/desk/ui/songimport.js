// Importar una canción entera (por ejemplo, de Suno): tempo, tonalidad, pista propia y vista Canción.
import { $, $$, esc, toast, drawMini } from './controls.js';
import { addAudioTrack, addPadsTrack, LIBRARY } from '../model.js';
import { songCell, placeSong, sliceBars, refitBars, cellBar, twinsOf } from '../songaudio.js';
import { barSec } from '../audio/loops.js';
import { replaceSound } from '../launchpad.js';
import { detectTempo } from '../tempo.js';
import { chroma, detectKey, keyLong } from '../analysis.js';

export const SONG_MIN_SECS = 30;

/** Mezcla a mono un trozo [from, to) del audio, en muestras. */
function monoPart(buf, from, to) {
  const n = Math.max(0, to - from), out = new Float32Array(n), chs = buf.numberOfChannels;
  for (let c = 0; c < chs; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[from + i] / chs; }
  return out;
}

export function setupSongImport(app) {
  const { session, engine } = app;

  /** Analiza el audio y lo pone como canción en una pista nueva. */
  app.importSongBuffer = async (name, buf) => {
    toast('Analizando «' + name + '»: tempo y tonalidad…');
    await new Promise(r => setTimeout(r, 30)); // que se vea el aviso antes del cálculo
    const sr = buf.sampleRate;
    // Partes de una misma canción (por ejemplo, las que descarga Suno): misma duración → mismo tempo e inicio.
    const twin = twinsOf(session, { buf })[0];
    const tempo = twin ? { bpm: twin.bpm, off: twin.off || 0, confidence: 1 } : detectTempo(monoPart(buf, 0, Math.min(buf.length, sr * 90)), sr);
    const mid = Math.floor(buf.length / 2), half = Math.min(buf.length / 2, sr * 30);
    const key = detectKey(chroma(monoPart(buf, Math.floor(mid - half), Math.floor(mid + half)), sr));
    if (engine.isPlaying()) app.stop();
    const t = addAudioTrack(session, name, session.tracks.at(-1));
    const cell = songCell(name, buf, tempo);
    t.cells[0] = cell;
    placeSong(session.song, t, 0, cell.bars);
    app.setBpm(tempo.bpm);
    if (key) session.key = { root: key.root, minor: key.minor };
    app.sel = { t: session.tracks.indexOf(t), s: 0 }; app.dirty = true;
    app.renderKey && app.renderKey();
    app.setView('song');
    toast(`«${name}»: ${cell.bars} compases · ${session.bpm} BPM${twin ? ` · encaja con «${twin.name}»` : ''}${tempo.confidence < .3 ? ' (tempo aproximado)' : ''}${key ? ' · ' + keyLong(session.key) : ''}`);
    return t;
  };

  /** Desde un archivo (menú del proyecto o «Mis audios»). */
  app.importSong = async file => {
    let buf;
    try { buf = await engine.decode(await file.arrayBuffer()); }
    catch { toast('No se pudo leer ' + file.name); return null; }
    return app.importSongBuffer(file.name.replace(/\.[^.]+$/, ''), buf);
  };

  /* ---------- Editor de la canción ---------- */
  const fmt = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const MAX_LOOP = 8, MAX_PAD = 8;
  let pick = null; // { cell, from, count }

  /** Copia [start, end) segundos del audio en un audio nuevo. */
  function cut(buf, start, end) {
    const sr = buf.sampleRate, a = Math.floor(start * sr), n = Math.max(1, Math.floor(end * sr) - a);
    const out = new AudioBuffer({ length: n, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
    for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(a, a + n), c);
    return out;
  }
  /** Compases que caben en el audio con el tempo e inicio de la celda. */
  const barsOf = c => Math.max(1, Math.ceil((c.buf.duration - (c.off || 0)) / barSec(c.bpm) - 1e-6));
  /** Cambia tempo o inicio de la canción y de todas sus partes separadas, para que sigan juntas. */
  function retime(t, c, change) {
    const bpm0 = c.bpm, off0 = c.off || 0;
    change();
    const bpm = c.bpm, off = c.off || 0;
    session.tracks.forEach(tk => tk.cells.forEach((x, si) => {
      if (!x || !twinsOf(session, c).includes(x)) return;
      const old = x.bars;
      if (x !== c && x.bpm === bpm0 && (x.off || 0) === off0) { x.bpm = bpm; x.off = off; }
      if (x.bpm !== bpm || (x.off || 0) !== off) return; // otra versión con su propio tempo
      x.bars = barsOf(x); x._chords = null;
      if (x.bars !== old) refitBars(session.song, tk, si, old, x.bars);
    }));
    pick = null; app.dirty = true;
    app.renderEditor();
    if (app.view === 'song') app.renderSong();
  }

  app.songPanel = (main, t, c, col) => {
    if (!pick || pick.cell !== c) pick = null;
    const dur = c.buf.duration, barLen = barSec(c.bpm), x = s => (s / dur * 100).toFixed(3) + '%';
    const n = pick ? pick.count : 0, secs = n * barLen;
    const ticks = Array.from({ length: c.bars + 1 }, (_, b) => {
      const at = (c.off || 0) + b * barLen; if (at > dur) return '';
      return `<i class="${b % 4 === 0 ? 'big' : ''}" style="left:${x(at)}">${b % 4 === 0 && b < c.bars ? `<b>${b + 1}</b>` : ''}</i>`;
    }).join('');
    main.insertAdjacentHTML('beforeend', `<div class="sg-ed">
      <div class="sg-wave" title="Arrastra para elegir compases"><canvas></canvas><div class="sg-ticks">${ticks}</div><div class="sg-sel" hidden></div><span class="ph"></span></div>
      <div class="sg-row">
        <span class="sg-info"><b>${c.bars}</b> compases · <b>${fmt(dur)}</b></span>
        <label class="sg-num">Tempo <input id="sgBpm" type="number" min="40" max="240" step="0.1" value="${(+c.bpm).toFixed(1)}"> BPM</label>
        <button class="pill" id="sgHalf" title="La mitad de rápido">½×</button><button class="pill" id="sgDbl" title="El doble de rápido">2×</button>
        ${Math.round(c.bpm) !== session.bpm ? `<button class="pill on" id="sgUse">Usar ${Math.round(c.bpm)} BPM en el proyecto</button>` : ''}
        <span class="sg-num">Inicio <button class="pill" id="sgL" aria-label="Antes">−</button><b>${Math.round((c.off || 0) * 1000)} ms</b><button class="pill" id="sgR" aria-label="Después">+</button></span>
      </div>
      <div class="sg-row">
        <span class="sg-pick">${n ? `Compases <b>${pick.from + 1}–${pick.from + n}</b> · ${secs.toFixed(1)} s` : 'Arrastra sobre la onda para elegir compases'}</span>
        <button class="pill" id="sgLoop"${n && n <= MAX_LOOP ? '' : ' disabled'} title="Añade estos compases a Mis audios como loop">${n > MAX_LOOP ? 'Crear loop (máximo 8 compases)' : 'Crear loop'}</button>
        <button class="pill" id="sgPad"${n ? '' : ' disabled'} title="Pone estos compases en el primer pad vacío del Launchpad (hasta 8 s)">Al Launchpad</button>
      </div>
      <p class="sg-note">Si cambias el tempo del proyecto, la canción cambia de velocidad y de tono, como un tocadiscos.</p></div>`);
    const wv = $('.sg-wave', main), cv = $('canvas', wv), box = $('.sg-sel', wv);
    requestAnimationFrame(() => { if (cv.isConnected) drawMini(cv, c, 'audio', col); });
    const showSel = () => {
      if (!pick) { box.hidden = true; return; }
      const r = sliceBars(c, pick.from, pick.count);
      box.hidden = false; box.style.left = x(r.start); box.style.width = ((r.end - r.start) / dur * 100) + '%';
    };
    showSel();
    const barAt = ev => {
      const r = wv.getBoundingClientRect(), sec = (ev.clientX - r.left) / r.width * dur;
      return Math.max(0, Math.min(c.bars - 1, Math.floor((sec - (c.off || 0)) / barLen)));
    };
    wv.onpointerdown = e => {
      if (e.button !== 0) return;
      try { wv.setPointerCapture(e.pointerId); } catch {}
      const a = barAt(e);
      pick = { cell: c, from: a, count: 1 }; showSel();
      wv.onpointermove = ev => { const b = barAt(ev); pick.from = Math.min(a, b); pick.count = Math.abs(b - a) + 1; showSel(); };
      wv.onpointerup = wv.onpointercancel = () => { wv.onpointermove = null; app.renderEditor(); };
    };
    const bpmIn = $('#sgBpm', main);
    bpmIn.onchange = () => { const v = +bpmIn.value; if (v >= 40 && v <= 240) retime(t, c, () => { c.bpm = v; }); else bpmIn.value = (+c.bpm).toFixed(1); };
    $('#sgHalf', main).onclick = () => { if (c.bpm / 2 >= 40) retime(t, c, () => { c.bpm /= 2; }); };
    $('#sgDbl', main).onclick = () => { if (c.bpm * 2 <= 240) retime(t, c, () => { c.bpm *= 2; }); };
    $('#sgL', main).onclick = () => retime(t, c, () => { c.off = Math.max(0, (c.off || 0) - .01); });
    $('#sgR', main).onclick = () => retime(t, c, () => { c.off = Math.min(barLen, (c.off || 0) + .01); });
    const use = $('#sgUse', main);
    if (use) use.onclick = () => { app.setBpm(c.bpm); app.dirty = true; app.renderEditor(); toast(`Tempo del proyecto: ${session.bpm} BPM`); };
    $('#sgLoop', main).onclick = () => {
      if (!pick || pick.count > MAX_LOOP) return;
      const r = sliceBars(c, pick.from, pick.count), name = `${c.name} · c.${pick.from + 1}`;
      LIBRARY.audio.push({ name, buf: cut(c.buf, r.start, r.end), bpm: c.bpm, bars: pick.count });
      app.libTab = 'loops'; app.renderLib();
      toast(`«${name}» está en Mis audios: arrástralo a una pista`);
    };
    $('#sgPad', main).onclick = () => {
      if (!pick) return;
      const r = sliceBars(c, pick.from, pick.count), end = Math.min(r.end, r.start + MAX_PAD);
      let lp = session.tracks.find(x => x.type === 'pads');
      if (!lp) { lp = addPadsTrack(session, session.tracks.at(-1)); engine.ensureTrack(lp); }
      const flat = lp.banks.flat(), pad = flat.find(p => !p.buf && !p.gen);
      if (!pad) { toast('El Launchpad está lleno: borra un pad y vuelve a probar'); return; }
      const i = flat.indexOf(pad), name = `${c.name} · c.${pick.from + 1}`;
      replaceSound(pad, { buf: cut(c.buf, r.start, end), name, c: pad.c });
      app.dirty = true;
      toast(`«${name}» en el pad ${'ABCD'[Math.floor(i / 16)]}${i % 16 + 1} del Launchpad${end < r.end ? ' (los primeros 8 s)' : ''}`);
    };
  };

  /** Línea de reproducción sobre la onda de la canción. */
  app.songPanelStep = (t, s, b) => {
    const c = t.cells[app.sel.s], ph = $('#edMain .sg-wave .ph');
    if (!c || !c.long || !ph) return;
    const k = session.mode === 'song' ? cellBar(session.song, t, b) : Math.max(0, (t._k || 1) - 1) % c.bars;
    ph.style.left = (((c.off || 0) + (k + s / 16) * barSec(c.bpm)) / c.buf.duration * 100) + '%';
  };
}
