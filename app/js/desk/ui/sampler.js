// Editor del sampler (forma de onda con marcas que se arrastran) y muestras en los pads de batería.
import { newSample, sampleVoice, findTransients, equalSlices, detectPitch, autoTrim, sliceNotes, SLICE_BASE, SAMPLE_MODES } from '../sampler.js';
import { findInstrument } from '../model.js';
import { noteName } from '../music.js';
import { barSec, GEN_BPM } from '../audio/loops.js';
import { $, $$, cssv, esc, icon, toast } from './controls.js';

const peaksCache = new WeakMap();
function peaks(buf, w) {
  let byW = peaksCache.get(buf); if (!byW) peaksCache.set(buf, byW = new Map());
  if (byW.has(w)) return byW.get(w);
  const d = buf.getChannelData(0), per = d.length / w, out = new Float32Array(w * 2);
  for (let x = 0; x < w; x++) {
    let lo = 0, hi = 0; const a = Math.floor(x * per), b = Math.min(d.length, Math.floor((x + 1) * per));
    for (let i = a; i < b; i++) { const v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    out[2 * x] = lo; out[2 * x + 1] = hi;
  }
  byW.set(w, out); return out;
}

/** Obtiene un AudioBuffer de lo que se arrastra (loop de audio de la biblioteca o de la rejilla) o de archivos. */
async function bufferFrom(app, e) {
  const files = e.dataTransfer && [...e.dataTransfer.files].filter(f => /audio|\.(wav|mp3|m4a|aiff?|flac|ogg)$/i.test(f.type + f.name));
  if (files && files.length) {
    const f = files[0];
    return { buf: await app.engine.decode(await f.arrayBuffer()), name: f.name.replace(/\.[^.]+$/, '') };
  }
  const d = app.drag;
  if (d && d.type === 'audio' && d.item) {
    const buf = d.item.buf || await app.engine.generateLoop(d.item.gen);
    return { buf, name: d.item.name, bpm: d.item.bpm || GEN_BPM };
  }
  return null;
}
const acceptsDrop = (app, e) => (app.drag && app.drag.type === 'audio') || (e.dataTransfer && e.dataTransfer.types.includes('Files'));

export function setupSampler(app) {
  const { session, engine } = app;

  /** Una pista de sampler siempre tiene una muestra: si no, se le pone el coro de ejemplo. */
  app.ensureSample = async t => {
    if (!t || t.inst !== 'sampler' || t.sample) return;
    const buf = await engine.generateSample();
    if (t.sample) return; // mientras tanto ya le han puesto otra muestra
    t.sample = newSample('Coro sintético', { buf, loop: true, loopStart: .25, loopEnd: .8 });
    app.renderEditor();
  };

  /** Pone un audio en el sampler: recorta el silencio, busca la nota y, si toca, los golpes. */
  function load(t, { buf, name, bpm }) {
    const d = buf.getChannelData(0), keep = t.sample || newSample('');
    const isLoop = !!bpm, trim = isLoop ? { start: 0, end: 1 } : autoTrim(d);
    const a = Math.floor(trim.start * d.length), b = Math.ceil(trim.end * d.length);
    const root = detectPitch(d.subarray(a, b), buf.sampleRate) ?? 60;
    t.sample = newSample(name, {
      buf, root, mode: keep.mode, attack: keep.attack, start: trim.start, end: trim.end, bpm: isLoop ? bpm : undefined,
      slices: findTransients(d, buf.sampleRate), loopStart: trim.start + (trim.end - trim.start) * .3, loopEnd: trim.end,
    });
    if (t.sample.mode === 'slice') { t.oct = SLICE_BASE; t.low = SLICE_BASE; }
    app.edTab = 'sample'; app.renderEditor();
    toast(t.sample.mode === 'slice' ? `«${name}» en ${t.sample.slices.length} trozos` : `«${name}» en el sampler · nota base ${noteName(root)}`);
  }

  let rec = null, dragMark = null;

  app.samplerPanel = (main, t) => {
    const smp = t.sample, col = cssv(t.c);
    if (!smp) { main.insertAdjacentHTML('beforeend', '<div class="ed-empty"><div>Preparando la muestra…</div></div>'); app.ensureSample(t); return; }
    const mode = smp.mode, D = smp.buf.duration;
    const box = document.createElement('div'); box.className = 'smp';
    box.innerHTML = `<div class="smp-bar">
        <div class="seg sm" id="smpMode">${SAMPLE_MODES.map(([k, l]) => `<button data-m="${k}" class="${k === mode ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label class="pill smp-file">Cargar audio…<input type="file" accept="audio/*,.wav,.mp3,.m4a,.aif,.aiff" hidden></label>
        <button class="pill smp-rec${rec ? ' on' : ''}" id="smpRec">${icon.mic}<span>${rec ? 'Parar' : 'Grabar'}</span></button>
        ${mode === 'slice' ? `<span class="smp-sep"></span>
          <label class="smp-sens" title="Cuántos golpes busca">Golpes<input type="range" min="0" max="1" step=".05" value="${smp.sens ?? .5}" id="smpSens"></label>
          <button class="pill" data-eq="8">8 iguales</button><button class="pill" data-eq="16">16 iguales</button>
          <button class="pill on" id="smpPat" title="Crea un loop que toca los trozos en orden">Crear patrón</button>` : ''}
      </div>
      <div class="smp-wave" tabindex="0" aria-label="Forma de onda de la muestra"><canvas></canvas><div class="smp-drop">Suelta aquí un audio</div></div>
      <div class="smp-info">
        ${mode === 'slice'
          ? `<span><b>${smp.slices.length}</b> trozos · desde <b>${noteName(SLICE_BASE)}</b></span><span>Doble clic: añadir corte · clic derecho en un corte: quitarlo · clic: escuchar</span>`
          : `<span class="smp-step">Nota base <button data-r="-1" aria-label="Bajar nota base">−</button><b>${noteName(smp.root)}</b><button data-r="1" aria-label="Subir nota base">+</button><button class="lnk" id="smpDetect">Detectar</button></span>
             <span class="smp-step">Afinación <button data-tu="-1" aria-label="Bajar afinación">−</button><b>${smp.tune > 0 ? '+' : ''}${smp.tune} st</b><button data-tu="1" aria-label="Subir afinación">+</button></span>
             <label class="smp-sens">Ataque<input type="range" min="0" max="1" step=".01" value="${Math.sqrt(smp.attack / 1.5)}" id="smpAtk"></label>
             ${mode === 'classic' ? `<span class="smp-loop">Bucle <button class="sw${smp.loop ? ' on' : ''}" id="smpLoop" style="--c:var(--blue)" aria-pressed="${smp.loop}"><i></i></button></span>` : ''}`}
        <span class="smp-name" title="${esc(smp.name)}">${esc(smp.name)} · ${D.toFixed(2)} s</span>
      </div>`;
    main.appendChild(box);

    const cv = $('canvas', box), wave = $('.smp-wave', box);
    const W = () => cv.clientWidth;
    const marks = () => {
      const m = [['start', smp.start, 'amber'], ['end', smp.end, 'amber']];
      if (mode === 'classic' && smp.loop) m.push(['loopStart', smp.loopStart, 'blue'], ['loopEnd', smp.loopEnd, 'blue']);
      if (mode === 'slice') smp.slices.forEach((f, i) => i && m.push(['slice:' + i, f, 'ink']));
      return m;
    };
    function draw(playAt) {
      const dpr = devicePixelRatio || 1, w = Math.max(1, W()), h = Math.max(1, cv.clientHeight);
      cv.width = w * dpr; cv.height = h * dpr;
      const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
      const p = peaks(smp.buf, Math.round(w)), mid = h / 2, amp = h * .44;
      const blue = cssv('--blue'), amber = cssv('--amber'), ink = cssv('--ink');
      if (mode === 'classic' && smp.loop) { g.fillStyle = blue + '26'; g.fillRect(smp.loopStart * w, 0, (smp.loopEnd - smp.loopStart) * w, h); }
      if (mode === 'slice') smp.slices.forEach((f, i) => { if (i % 2) { g.fillStyle = ink + '0d'; g.fillRect(f * w, 0, ((smp.slices[i + 1] ?? 1) - f) * w, h); } });
      for (let x = 0; x < w; x++) {
        const f = x / w, inside = f >= smp.start && f <= smp.end;
        g.fillStyle = inside ? col : ink + '33';
        const lo = p[2 * x], hi = p[2 * x + 1];
        g.fillRect(x, mid - hi * amp, 1, Math.max(1, (hi - lo) * amp));
      }
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, smp.start * w, h); g.fillRect(smp.end * w, 0, (1 - smp.end) * w, h);
      marks().forEach(([k, f, c]) => {
        const x = Math.round(f * w) + .5, color = c === 'amber' ? amber : c === 'blue' ? blue : ink;
        g.strokeStyle = color; g.lineWidth = k.startsWith('slice') ? 1 : 2; g.globalAlpha = k.startsWith('slice') ? .75 : 1;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.globalAlpha = 1;
        g.fillStyle = color;
        if (k === 'start' || k === 'loopStart') g.fillRect(x, 0, 9, 13); else if (k === 'end' || k === 'loopEnd') g.fillRect(x - 9, 0, 9, 13);
      });
      if (mode === 'slice') {
        g.font = '700 10px Urbanist, sans-serif'; g.fillStyle = ink;
        smp.slices.forEach((f, i) => { if (f < smp.end) g.fillText(String(i + 1), f * w + 4, h - 6); });
      }
      if (playAt != null) { g.fillStyle = ink; g.fillRect(playAt * w, 0, 2, h); }
    }
    requestAnimationFrame(() => draw());

    const fracAt = e => { const r = cv.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    const hitMark = e => {
      const f = fracAt(e), w = W();
      let best = null, bd = 8;
      marks().forEach(([k, v]) => { const d = Math.abs(v - f) * w; if (d < bd) { bd = d; best = k; } });
      return best;
    };
    /** Toca la parte bajo el ratón: el trozo (Trocear) o la nota base. */
    function audition(f) {
      if (mode === 'slice') {
        let i = 0; smp.slices.forEach((s, j) => { if (s <= f) i = j; });
        engine.previewSample(smp, SLICE_BASE + i, t.sound);
        const v = sampleVoice(smp, D, SLICE_BASE + i, session.bpm); if (v) animate(v.offset / D, (v.offset + v.length * v.rate) / D, v.length);
      } else {
        engine.previewSample(smp, smp.root, t.sound);
        animate(smp.start, smp.end, Math.min(2, (smp.end - smp.start) * D));
      }
    }
    let raf = 0;
    function animate(a, b, secs) {
      cancelAnimationFrame(raf); const t0 = performance.now();
      const step = () => { const k = (performance.now() - t0) / 1000 / secs; if (k >= 1 || !cv.isConnected) { draw(); return; } draw(a + (b - a) * k); raf = requestAnimationFrame(step); };
      step();
    }
    cv.addEventListener('pointermove', e => { if (!dragMark) cv.style.cursor = hitMark(e) ? 'ew-resize' : 'pointer'; });
    cv.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const k = hitMark(e);
      if (!k) { audition(fracAt(e)); return; }
      dragMark = k; try { cv.setPointerCapture(e.pointerId); } catch {}
    });
    cv.addEventListener('pointermove', e => {
      if (!dragMark) return;
      const f = fracAt(e), k = dragMark;
      if (k === 'start') smp.start = Math.min(f, smp.end - .005);
      else if (k === 'end') smp.end = Math.max(f, smp.start + .005);
      else if (k === 'loopStart') smp.loopStart = Math.min(f, smp.loopEnd - .005);
      else if (k === 'loopEnd') smp.loopEnd = Math.max(f, smp.loopStart + .005);
      else { const i = +k.split(':')[1]; smp.slices[i] = Math.min((smp.slices[i + 1] ?? 1) - .002, Math.max(smp.slices[i - 1] + .002, f)); }
      draw();
    });
    const endDrag = () => { if (dragMark) { dragMark = null; app.dirty = true; } };
    cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('dblclick', e => {
      if (mode !== 'slice' || smp.slices.length >= 48) return;
      const f = fracAt(e); if (smp.slices.some(s => Math.abs(s - f) * W() < 6)) return;
      smp.slices = [...smp.slices, f].sort((a, b) => a - b); app.renderEditor();
    });
    cv.addEventListener('contextmenu', e => {
      e.preventDefault();
      const k = hitMark(e); if (!k || !k.startsWith('slice')) return;
      smp.slices.splice(+k.split(':')[1], 1); app.renderEditor();
    });

    // Soltar un audio encima
    wave.addEventListener('dragover', e => { if (acceptsDrop(app, e)) { e.preventDefault(); wave.classList.add('over'); } });
    wave.addEventListener('dragleave', () => wave.classList.remove('over'));
    wave.addEventListener('drop', async e => {
      e.preventDefault(); wave.classList.remove('over');
      try { const r = await bufferFrom(app, e); if (r) load(t, r); } catch { toast('No se pudo leer ese audio'); }
    });
    $('.smp-file input', box).addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try { load(t, { buf: await engine.decode(await f.arrayBuffer()), name: f.name.replace(/\.[^.]+$/, '') }); } catch { toast('No se pudo leer ' + f.name); }
    });

    $$('#smpMode button', box).forEach(b => b.onclick = () => {
      app.live.releaseAll();
      smp.mode = b.dataset.m;
      if (smp.mode === 'slice') { t.oct = SLICE_BASE; t.low = SLICE_BASE; if (smp.slices.length < 2) smp.slices = findTransients(smp.buf.getChannelData(0), smp.buf.sampleRate, { sensitivity: smp.sens ?? .5 }); }
      else { const I = findInstrument('sampler'); t.oct = Math.max(36, Math.min(72, smp.root - 12)); t.low = I.low; }
      t.cells.forEach(c => c && (c._fit = false));
      app.renderEditor();
    });

    const recBtn = $('#smpRec', box);
    recBtn.onclick = async () => {
      if (rec) { const r = rec; rec = null; const buf = await r.stop(); if (buf.duration > .05) load(t, { buf, name: 'Grabación' }); else app.renderEditor(); return; }
      try {
        rec = await engine.recordSample(10, (p, secs) => {
          const b = $('#smpRec'); if (!b) return;
          b.querySelector('span').textContent = `Parar · ${secs.toFixed(1)} s`; b.style.setProperty('--lvl', Math.min(1, p * 1.4));
        });
        rec.finished.then(buf => { if (rec) { rec = null; load(t, { buf, name: 'Grabación' }); } });
        app.renderEditor();
      } catch { rec = null; toast('Sin permiso para usar el micrófono o la interfaz'); }
    };

    if (mode === 'slice') {
      const sens = $('#smpSens', box);
      sens.addEventListener('change', () => { smp.sens = +sens.value; smp.slices = findTransients(smp.buf.getChannelData(0), smp.buf.sampleRate, { sensitivity: smp.sens }); app.renderEditor(); });
      $$('[data-eq]', box).forEach(b => b.onclick = () => {
        const n = +b.dataset.eq, span = smp.end - smp.start;
        smp.slices = equalSlices(n).map(f => smp.start + f * span); app.renderEditor();
      });
      $('#smpPat', box).onclick = () => makePattern(t);
    } else {
      $$('[data-r]', box).forEach(b => b.onclick = () => { smp.root = Math.max(12, Math.min(108, smp.root + +b.dataset.r)); app.renderEditor(); engine.previewSample(smp, 60, t.sound); });
      $$('[data-tu]', box).forEach(b => b.onclick = () => { smp.tune = Math.max(-24, Math.min(24, smp.tune + +b.dataset.tu)); app.renderEditor(); engine.previewSample(smp, smp.root, t.sound); });
      $('#smpDetect', box).onclick = () => {
        const d = smp.buf.getChannelData(0), r = detectPitch(d.subarray(Math.floor(smp.start * d.length), Math.ceil(smp.end * d.length)), smp.buf.sampleRate);
        if (r == null) { toast('No encuentro una nota clara en esta muestra'); return; }
        smp.root = r; app.renderEditor(); toast(`Nota base: ${noteName(r)}`);
      };
      const atk = $('#smpAtk', box);
      atk.addEventListener('input', () => { smp.attack = (+atk.value) ** 2 * 1.5; });
      const lp = $('#smpLoop', box);
      if (lp) lp.onclick = () => { smp.loop = !smp.loop; app.renderEditor(); };
    }
  };

  /** Crea un loop que toca los trozos en su sitio (o en orden, si la muestra no es un loop). */
  function makePattern(t) {
    const smp = t.sample, bars = smp.bpm ? Math.max(1, Math.round(smp.buf.duration / barSec(smp.bpm))) : 1;
    const inside = smp.slices.filter(f => f < smp.end);
    const notes = smp.bpm ? sliceNotes(inside, bars) : inside.slice(0, 16).map((_, i, a) => ({ s: Math.floor(i * 16 / a.length), m: SLICE_BASE + i, l: Math.max(1, Math.floor(16 / a.length)) }));
    let s = t.cells[app.sel.s] ? t.cells.findIndex(c => !c) : app.sel.s;
    if (s < 0) s = app.sel.s;
    t.cells[s] = { name: 'Trozos de ' + smp.name, notes };
    t.cells[s]._fit = false; t.low = SLICE_BASE;
    app.sel = { t: session.tracks.indexOf(t), s }; app.edTab = 'notes';
    app.render(); toast(`Patrón creado en ${session.scenes[s] || 'Escena libre'}`);
  }

  /** Desde un loop de audio: pista de sampler nueva con el loop troceado y un patrón que lo reproduce. */
  app.sliceToSampler = async (src, c) => {
    const buf = c.buf || await engine.generateLoop(c.gen), bpm = c.bpm || GEN_BPM;
    const I = findInstrument('sampler'), si = app.sel.s;
    app.newTrack(I);
    const t = session.tracks[app.sel.t];
    t.sample = newSample(c.name, { buf, mode: 'slice', bpm, slices: findTransients(buf.getChannelData(0), buf.sampleRate) });
    t.oct = SLICE_BASE; t.low = SLICE_BASE;
    app.sel.s = si; makePattern(t);
    app.edTab = 'sample'; app.renderEditor();
    toast(`«${c.name}» troceado en ${t.sample.slices.length} partes: cada tecla desde ${noteName(SLICE_BASE)} toca una`);
  };

  /* ---- Pads de batería con muestra ---- */
  app.padSamples = (side, t) => {
    $$('.pad', side).forEach(p => {
      const k = p.dataset.k, pad = t.pads && t.pads[k];
      if (pad) {
        p.classList.add('has');
        p.querySelector('small').textContent = pad.name;
        p.insertAdjacentHTML('beforeend', `<button class="pad-x" aria-label="Quitar la muestra de ${esc(pad.name)}" title="Volver al sonido del kit">×</button>`);
        p.querySelector('.pad-x').addEventListener('pointerdown', e => { e.stopPropagation(); delete t.pads[k]; app.renderEditor(); });
      }
      p.title = 'Suelta aquí un audio para usarlo en este pad';
      p.addEventListener('dragover', e => { if (acceptsDrop(app, e)) { e.preventDefault(); p.classList.add('over'); } });
      p.addEventListener('dragleave', () => p.classList.remove('over'));
      p.addEventListener('drop', async e => {
        e.preventDefault(); p.classList.remove('over');
        try {
          const r = await bufferFrom(app, e); if (!r) return;
          t.pads = t.pads || {}; t.pads[k] = { name: r.name, buf: r.buf, start: autoTrim(r.buf.getChannelData(0)).start };
          app.renderEditor(); engine.hit(t, k); toast(`«${r.name}» en el pad`);
        } catch { toast('No se pudo leer ese audio'); }
      });
    });
  };
}
