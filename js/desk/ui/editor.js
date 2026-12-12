// Editor inferior: teclado tocable, editor de notas, pasos de batería, forma de onda y panel de sonido.
import { DRUM_LANES, INSTRUMENTS, findInstrument, setInstrument, emptyLoop, toggleStep, toggleNoteAt, resizeNote, trackName } from '../model.js';
import { STEPS, noteName, isBlack, fitRange } from '../music.js';
import { GEN_BPM } from '../audio/loops.js';
import { $, $$, cssv, esc, icon, toast, bindKnob, drawMini } from './controls.js';

const ROWS = 24;
export const TYPE_KEYS = ['KeyA','KeyW','KeyS','KeyE','KeyD','KeyF','KeyT','KeyG','KeyY','KeyH','KeyU','KeyJ','KeyK','KeyO','KeyL','KeyP','Semicolon'];
const TYPE_LABEL = ['A','W','S','E','D','F','T','G','Y','H','U','J','K','O','L','P','Ñ'];

export function mountEditor(app, main, side) {
  const { session, engine } = app;

  app.renderEditor = () => {
    const t = session.tracks[app.sel.t], c = t.cells[app.sel.s], col = cssv(t.c);
    if (t.type === 'pads') { app.padsEditor(main, t, c, col); renderSide(t, col); return; }
    const scene = session.scenes[app.sel.s] || 'Escena libre', isInst = t.type === 'inst', isSmp = t.inst === 'sampler';
    if (!isSmp && app.edTab === 'sample') app.edTab = 'keys';
    const isAud = t.type === 'audio' && c && (c.buf || c.gen), tuneTab = isAud && app.edTab === 'tune';
    const keys = isInst && app.edTab === 'keys', smpTab = isSmp && app.edTab === 'sample';
    main.style.setProperty('--c', col); side.style.setProperty('--c', col);
    main.innerHTML = `<div class="ed-head"><span class="chip" style="background:${col}"></span>
      <h2>${esc(smpTab ? 'Sampler' : keys ? trackName(t) : (c ? c.name : 'Casilla vacía'))}</h2>
      <small>${smpTab ? 'Arrastra un audio, cárgalo o grábalo' : keys ? (app.recording ? 'Grabando en ' + esc(scene) : 'Toca con el ratón o el teclado') : esc(trackName(t)) + ' · ' + esc(scene)}</small>
      <div class="tools">
        ${isInst ? `<div class="seg sm" id="edSeg">${isSmp ? `<button data-e="sample" class="${smpTab ? 'on' : ''}">Muestra</button>` : ''}<button data-e="keys" class="${keys ? 'on' : ''}">Teclado</button><button data-e="notes" class="${keys || smpTab ? '' : 'on'}">Notas</button></div>
          ${smpTab ? '' : '<button class="pill" id="octDn" title="Z">− Octava</button><button class="pill" id="octUp" title="X">+ Octava</button>'}` : ''}
        ${isAud ? `<div class="seg sm" id="audSeg"><button data-e="wave" class="${tuneTab ? '' : 'on'}">Audio</button><button data-e="tune" class="${tuneTab ? 'on' : ''}">Afinar</button></div>
          <button class="pill" id="sepBtn" title="Separa batería, bajo, voz y resto en pistas nuevas">${app.separating ? 'Separando…' : 'Separar pistas'}</button>
          <button class="pill" id="toSmp" title="Crea una pista de Sampler con este audio troceado en golpes">Trocear en un Sampler</button>` : ''}
        ${c && t.type !== 'audio' && !keys && !smpTab ? '<button class="pill" id="clr">Borrar</button>' : ''}
      </div></div>`;
    if (isInst) {
      $$('#edSeg button', main).forEach(b => b.onclick = () => { app.edTab = b.dataset.e; app.renderEditor(); });
      const shift = d => {
        if (keys) { app.live.releaseAll(); t.oct = Math.min(96, Math.max(12, t.oct + d)); }
        else t.low = Math.min(96, Math.max(12, t.low + d));
        app.renderEditor();
      };
      if (!smpTab) { $('#octDn', main).onclick = () => shift(-12); $('#octUp', main).onclick = () => shift(12); }
    }
    const toSmp = $('#toSmp', main); if (toSmp) toSmp.onclick = () => app.sliceToSampler(t, c);
    $$('#audSeg button', main).forEach(b => b.onclick = () => { app.edTab = b.dataset.e; app.renderEditor(); });
    const sep = $('#sepBtn', main); if (sep) sep.onclick = () => { app.separateCell(t, c); app.renderEditor(); };
    const clr = $('#clr', main);
    if (clr) clr.onclick = () => { if (t.type === 'drums') DRUM_LANES.forEach(([k]) => c.lanes[k].fill(0)); else c.notes = []; app.redrawClips(t); app.renderEditor(); };

    if (smpTab) app.samplerPanel(main, t);
    else if (keys) keyboard(t);
    else if (!c && t.input) inputPanel(t);
    else if (!c) emptyPanel(t);
    else if (t.type === 'audio' && tuneTab) app.tunePanel(main, t, c);
    else if (t.type === 'audio' && c && c.long) app.songPanel(main, t, c, col);
    else if (t.type === 'audio') wave(t, c, col);
    else if (t.type === 'drums') steps(t, c);
    else roll(t, c);
    renderSide(t, col);
  };

  function emptyPanel(t) {
    main.insertAdjacentHTML('beforeend', `<div class="ed-empty"><div><b>Arrastra un loop aquí</b><br>desde la biblioteca, o desde otra casilla de ${esc(trackName(t))}.<br>
      ${t.type !== 'audio' ? '<button class="pill" id="newp">Empezar vacío</button>' : ''}</div></div>`);
    const np = $('#newp', main);
    if (np) np.onclick = () => { t.cells[app.sel.s] = emptyLoop(t.type); app.render(); };
  }

  function inputPanel(t) {
    const waiting = t.pendingRec === app.sel.s, rec = t.capturing && t.recCell === app.sel.s;
    main.insertAdjacentHTML('beforeend', `<div class="ed-empty"><div><b>Graba tu guitarra o tu voz</b><br>
      Conecta la guitarra con una interfaz de audio, o usa el micrófono del Mac.<br>La grabación empieza al inicio del siguiente compás y dura 1 compás.<br>
      <button class="recbig${waiting ? ' wait' : ''}" id="recIn">${icon.mic}${rec ? 'Grabando…' : waiting ? 'Esperando al compás…' : 'Grabar 1 compás'}</button></div></div>`);
    $('#recIn', main).onclick = async () => {
      if (!t.inOn) {
        try { await engine.enableInput(t); } catch { toast('Sin permiso para usar la entrada de audio'); return; }
        app.renderGrid();
      }
      t.pendingRec = app.sel.s;
      if (!engine.isPlaying()) app.play();
      app.renderEditor();
    };
  }

  function wave(t, c, col) {
    main.insertAdjacentHTML('beforeend', `<div class="wave-big"><canvas></canvas><span class="ph"></span></div>${app.chordStrip(t, c)}
      <div class="wave-info"><span>Duración <b>1 compás</b></span><span>Se ajusta solo al tempo <b>${session.bpm} BPM</b></span><span>Original <b>${Math.round(c.bpm || GEN_BPM)} BPM</b></span></div>`);
    const cv = $('.wave-big canvas', main);
    requestAnimationFrame(() => { if (cv.isConnected) drawMini(cv, c, 'audio', col); });
  }

  function steps(t, c) {
    const seq = document.createElement('div'); seq.className = 'seq';
    seq.innerHTML = `<div class="ruler"><span></span>${Array.from({ length: STEPS }, (_, i) => `<span>${i % 4 === 0 ? i / 4 + 1 : '·'}</span>`).join('')}</div>`;
    DRUM_LANES.forEach(([k, label]) => {
      const lane = document.createElement('div'); lane.className = 'lane'; lane.style.setProperty('--c', cssv('--' + k));
      const pad = t.pads && t.pads[k];
      lane.innerHTML = `<button class="ln" title="${pad ? esc(pad.name) + ' · ' : ''}Escuchar"><i style="background:var(--${k})"></i>${pad ? esc(pad.name) : label}</button>` +
        c.lanes[k].map((v, i) => `<button class="stp${i % 4 === 0 ? ' beat' : ''}${v ? ' on' : ''}" data-i="${i}" aria-label="${label} paso ${i + 1}" aria-pressed="${!!v}"></button>`).join('');
      lane.querySelector('.ln').onclick = () => engine.hit(t, k);
      lane.querySelectorAll('.stp').forEach(b => b.onclick = () => {
        const on = toggleStep(c, k, +b.dataset.i);
        b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', !!on);
        if (on && !engine.isPlaying()) engine.hit(t, k, false);
        app.redrawClips(t);
      });
      seq.appendChild(lane);
    });
    main.appendChild(seq);
  }

  let drag = null;
  function roll(t, c) {
    if (!c._fit) { t.low = fitRange(c.notes, t.low, ROWS); c._fit = true; }
    main.insertAdjacentHTML('beforeend', app.chordStrip(t, c));
    const lo = t.low, el = document.createElement('div'); el.className = 'roll';
    let html = '';
    for (let r = 0; r < ROWS; r++) {
      const m = lo + ROWS - 1 - r;
      html += `<div class="rrow${isBlack(m) ? ' blk' : ''}${m % 12 === 0 ? ' cn' : ''}"><span class="rk">${m % 12 === 0 || r === ROWS - 1 ? noteName(m) : ''}</span>` +
        Array.from({ length: STEPS }, (_, i) => `<button class="rc${i % 4 === 0 ? ' beat' : ''}" data-i="${i}" data-m="${m}" aria-label="${noteName(m)} paso ${i + 1}"></button>`).join('') + '</div>';
    }
    el.innerHTML = html;
    el.addEventListener('pointerdown', e => {
      const b = e.target.closest('.rc'); if (!b) return;
      const i = +b.dataset.i, m = +b.dataset.m;
      if (toggleNoteAt(c, i, m) === 'added') {
        drag = c.notes.at(-1);
        try { el.setPointerCapture(e.pointerId); } catch {}
        if (!engine.isPlaying()) { const h = engine.noteOn(t, m); setTimeout(() => h.off(), 250); }
      }
      paintRoll(); app.redrawClips(t); app.updateChords();
    });
    el.addEventListener('pointermove', e => {
      if (!drag) return;
      const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('.rc'); if (!b) return;
      const before = drag.l; resizeNote(drag, +b.dataset.i);
      if (drag.l !== before) { paintRoll(); app.redrawClips(t); app.updateChords(); }
    });
    const end = () => { drag = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    main.appendChild(el);
    paintRoll();
    const above = c.notes.filter(n => n.m >= lo + ROWS).length, below = c.notes.filter(n => n.m < lo).length;
    if (above || below) main.insertAdjacentHTML('beforeend', `<p class="roll-note">${[above && above + ' nota(s) más arriba', below && below + ' nota(s) más abajo'].filter(Boolean).join(' · ')} · usa ± Octava</p>`);
  }
  function paintRoll() {
    const t = session.tracks[app.sel.t], c = t.cells[app.sel.s]; if (!c || !c.notes) return;
    const cells = {};
    $$('.roll .rc', main).forEach(b => { b.className = 'rc' + (+b.dataset.i % 4 === 0 ? ' beat' : ''); cells[b.dataset.i + ':' + b.dataset.m] = b; });
    c.notes.forEach(n => {
      for (let k = 0; k < n.l; k++) {
        const b = cells[(n.s + k) + ':' + n.m]; if (!b) continue;
        b.classList.add('on'); if (k === 0) b.classList.add('start'); if (k === n.l - 1) b.classList.add('end');
      }
    });
  }
  app.paintRoll = paintRoll;

  function keyboard(t) {
    const base = t.oct, keys = [];
    for (let m = base; m <= base + 24; m++) keys.push(m);
    const whites = keys.filter(m => !isBlack(m)), ww = 100 / whites.length;
    const kbd = document.createElement('div'); kbd.className = 'kbd';
    kbd.innerHTML = whites.map(m => `<button class="wk" data-m="${m}" aria-label="${noteName(m)}"><em>${TYPE_LABEL[m - base] || ''}</em><small>${m % 12 === 0 ? noteName(m) : ''}</small></button>`).join('') +
      keys.filter(isBlack).map(m => {
        const wi = whites.findIndex(w => w > m);
        return `<button class="bk" data-m="${m}" aria-label="${noteName(m)}" style="left:calc(${wi * ww}% - ${ww * .3}%);width:${ww * .6}%"><em>${TYPE_LABEL[m - base] || ''}</em></button>`;
      }).join('');
    let down = null;
    kbd.addEventListener('pointerdown', e => {
      const k = e.target.closest('[data-m]'); if (!k) return;
      try { kbd.setPointerCapture(e.pointerId); } catch {}
      down = +k.dataset.m; app.live.noteOn(t, down);
    });
    kbd.addEventListener('pointermove', e => {
      if (down === null) return;
      const k = document.elementFromPoint(e.clientX, e.clientY)?.closest('.kbd [data-m]'); if (!k) return;
      const m = +k.dataset.m; if (m !== down) { app.live.noteOff(t, down); down = m; app.live.noteOn(t, m); }
    });
    const up = () => { if (down !== null) { app.live.noteOff(t, down); down = null; } };
    kbd.addEventListener('pointerup', up); kbd.addEventListener('pointercancel', up); kbd.addEventListener('lostpointercapture', up);
    main.appendChild(kbd);
    main.insertAdjacentHTML('beforeend', `<div class="kbd-info"><span><b>A W S E D…</b> tocan las notas</span><span><b>Z / X</b> bajan o suben una octava</span><span>Pulsa <b>●</b> y toca mientras suena para grabar en el loop</span></div>`);
    app.live.relight();
  }

  function renderSide(t, col) {
    const K = t.type === 'drums' ? [['tune', 'Tono', true], ['decay', 'Caída'], ['tone', 'Brillo'], ['rev', 'Reverb']]
      : t.type === 'audio' || t.type === 'pads' ? [['rev', 'Reverb']]
      : [['cut', 'Brillo'], ['decay', 'Caída'], ['res', 'Carácter'], ['rev', 'Reverb']];
    side.innerHTML = `<h4>SONIDO · ${esc(trackName(t).toUpperCase())}</h4><div class="knobs">${K.map(([k, l]) => `<div class="kb"><svg class="knob" viewBox="0 0 44 44" data-k="${k}" aria-label="${l}"></svg><span>${l}</span><em></em></div>`).join('')}</div>`;
    $$('svg.knob', side).forEach(svg => {
      const k = svg.dataset.k, bipolar = !!K.find(x => x[0] === k)[2], em = svg.parentElement.querySelector('em');
      bindKnob(svg, {
        get: () => t.sound[k] ?? 0, set: v => { t.sound[k] = v; engine.applyMix(); }, col, bipolar, def: k === 'rev' ? .2 : .5,
        onLabel: v => { em.textContent = k === 'tune' ? (Math.abs(v - .5) < .01 ? '0 st' : `${v > .5 ? '+' : '−'}${Math.round(Math.abs(v - .5) * 24)} st`) : Math.round(v * 100) + '%'; },
      });
    });
    if (t.type !== 'audio' && t.type !== 'pads') {
      const list = INSTRUMENTS.filter(I => (t.type === 'drums') === !!I.kit);
      side.insertAdjacentHTML('beforeend', `<h4>${t.type === 'drums' ? 'KIT' : 'INSTRUMENTO'}</h4><div class="chips">${list.map(I =>
        `<button class="chip2${I.id === t.inst ? ' on' : ''}" data-i="${I.id}" title="${I.name}">${I.name.replace('Guitarra ', 'Guit. ').replace('Piano eléctrico', 'P. eléctrico')}</button>`).join('')}</div>`);
      $$('.chip2', side).forEach(b => b.onclick = () => {
        const I = findInstrument(b.dataset.i);
        app.live.releaseAll(); setInstrument(t, I);
        if (I.id === 'sampler') { app.edTab = 'sample'; app.ensureSample(t); }
        app.render(); engine.demoInstrument(I, t.oct || 60);
      });
    }
    if (t.type === 'drums') {
      side.insertAdjacentHTML('beforeend', `<div class="pads">${DRUM_LANES.map(([k, l], i) =>
        `<button class="pad" data-k="${k}" style="--c:var(--${k})"><i></i><span>${l}</span><small>Tecla ${'ASDF'[i]}</small></button>`).join('')}</div>`);
      $$('.pad', side).forEach(p => p.addEventListener('pointerdown', () => app.live.hitPad(p.dataset.k)));
      app.padSamples(side, t);
    } else if (t.type === 'inst') {
      const m = app.live.midi;
      side.insertAdjacentHTML('beforeend', `<div class="midi${m.state === 'on' ? ' on' : ''}"><i></i><span>${m.state === 'on' ? 'MIDI: ' + esc(m.name) : m.state === 'none' ? 'Ningún teclado MIDI conectado' : 'Teclado MIDI'}</span>${m.native ? '' : `<button class="pill" id="midiBtn">${m.state === 'off' ? 'Conectar' : 'Buscar'}</button>`}</div>`);
      const b = $('#midiBtn', side); if (b) b.onclick = () => app.live.connectMidi();
    } else {
      side.insertAdjacentHTML('beforeend', '<p class="side-note">Los audios se ajustan solos al tempo del proyecto.</p>');
    }
  }

  /** Paso actual: resalta la columna en el editor y mueve la línea de la onda. */
  app.editorStep = (s, b) => {
    $$('.now', main).forEach(e => e.classList.remove('now'));
    const t = session.tracks[app.sel.t];
    if (t.playing !== app.sel.s) return;
    $$(`.stp[data-i="${s}"], .rc[data-i="${s}"]`, main).forEach(e => e.classList.add('now'));
    const ph = $('.wave-big .ph', main); if (ph) ph.style.left = (s / 16 * 100) + '%';
    if ($('.sg-wave', main)) app.songPanelStep(t, s, b);
  };
}
