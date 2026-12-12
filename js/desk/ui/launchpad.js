// Vista Launchpad: 16 pads por banco, grabar con el micro, editar, tocar y grabar patrones.
import { $, $$, cssv, esc, icon, toast, drawMini } from './controls.js';
import { addPadsTrack, trackName } from '../model.js';
import { PAD_KEYS, replaceSound, emptyPattern, toggleHit, addHit, clearPadHits, notesLayout, midiToPad, quantize, isSilent } from '../launchpad.js';
import { seedDemo, demoPattern, fillDemoBuffers } from '../audio/padsounds.js';
import { autoTrim } from '../sampler.js';
import { PC_NAMES, keyLong } from '../analysis.js';

const KEY_LABEL = ['1', '2', '3', '4', 'Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'X', 'C', 'V'];
const pct = v => Math.round(v * 100) + ' %';
const CTLS = [
  ['pitch', 'Tono', -24, 24, 1, v => (v > 0 ? '+' : '') + v + ' st'],
  ['vol', 'Volumen', 0, 1, .01, pct],
  ['atk', 'Ataque', 0, .5, .01, v => Math.round(v * 200) + ' %'],
  ['dec', 'Caída', .02, 1, .01, pct],
  ['bright', 'Brillo', 0, 1, .01, pct],
];

export function setupLaunchpad(app) {
  const { session, engine } = app;
  const lp = app.lp = { bank: 0, sel: 0, mode: 'pads', armPad: false, armSteps: false, rec: null, recPad: -1 };
  const live = new Map();
  const view = () => $('#padView');
  const touch = () => { app.dirty = true; };

  /** La pista Launchpad con la que trabajamos: la elegida, o la primera que haya. */
  const track = () => { const s = session.tracks[app.sel.t]; return s && s.type === 'pads' ? s : session.tracks.find(t => t.type === 'pads'); };
  const pads = t => t.banks[lp.bank];
  const cell = t => t.cells[app.sel.s];

  /** Al entrar en la vista: crea una pista Launchpad con sonidos de ejemplo si no hay ninguna. */
  app.enterPads = () => {
    let t = track();
    if (!t) {
      t = addPadsTrack(session, session.tracks.at(-1)); seedDemo(t); t.cells[0] = demoPattern();
      app.sel = { t: session.tracks.indexOf(t), s: 0 };
      toast('Launchpad nuevo con 8 sonidos de ejemplo: graba los tuyos en los pads vacíos');
    } else if (session.tracks[app.sel.t] !== t) app.sel = { t: session.tracks.indexOf(t), s: Math.max(0, t.playing) };
    if (t.banks.flat().some(p => p.gen && !p.buf)) fillDemoBuffers(t).then(() => { if (app.view === 'pads') app.renderPads(); });
  };

  /* ---------- tocar ---------- */
  function flash(i) { const el = view().querySelector(`.lp-pad[data-i="${i}"]`); if (!el) return; el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 110); }
  const semisOf = (t, i) => notesLayout(session.key)[i];

  function press(i) {
    const t = track(); if (!t) return;
    if (lp.rec) { if (i === lp.recPad) lp.rec.stop(); return; }
    if (lp.armPad && lp.mode === 'pads') { recordInto(t, i); return; }
    const notes = lp.mode === 'notes', p = notes ? lp.sel : i, semis = notes ? semisOf(t, i) : 0;
    if (!notes && lp.sel !== i) { lp.sel = i; renderEditor(t); markSel(); }
    live.set(i, engine.padOn(t, lp.bank, p, semis)); flash(i);
    if (lp.armSteps && engine.isPlaying() && pads(t)[p].buf) {
      ensurePlaying(t);
      addHit(ensureCell(t), lp.bank, p, quantize(engine.posSteps()), semis);
      renderRows(t); app.redrawClips(t);
    }
  }
  function release(i) { const v = live.get(i); if (v) { v.off(); live.delete(i); } }

  /** El patrón de la escena elegida (se crea al poner el primer golpe). */
  function ensureCell(t) { if (!cell(t)) { t.cells[app.sel.s] = emptyPattern(); } touch(); return cell(t); }
  /** Que suene el patrón que estás editando. */
  function ensurePlaying(t) { if (t.playing !== app.sel.s) { t.playing = app.sel.s; t.queued = null; } }

  app.padsKey = (e, down) => {
    const i = PAD_KEYS.indexOf(e.code); if (i < 0) return false;
    e.preventDefault();
    if (down) press(i); else release(i);
    return true;
  };
  app.padsMidi = (on, off, m) => {
    const t = track(); if (!t) return;
    if (lp.mode === 'notes') {
      const key = 'm' + m;
      if (on) { live.set(key, engine.padOn(t, lp.bank, lp.sel, m - 60)); }
      else if (off) { const v = live.get(key); if (v) { v.off(); live.delete(key); } }
      return;
    }
    const i = midiToPad(m); if (i < 0) return;
    if (on) press(i); else if (off) release(i);
  };

  /* ---------- grabar con el micro ---------- */
  async function recordInto(t, i) {
    let rec;
    try { rec = await engine.recordSample(8, () => {}); }
    catch { toast('No tengo permiso para usar el micrófono'); return; }
    lp.rec = rec; lp.recPad = i; lp.sel = i; app.renderPads();
    toast('Grabando… toca el pad otra vez para parar (máx. 8 s)');
    const buf = await rec.finished;
    lp.rec = null; lp.recPad = -1; lp.armPad = false;
    const d = buf.getChannelData(0);
    if (isSilent(d)) { toast('No se oyó nada: prueba otra vez más cerca del micro'); app.renderPads(); return; }
    let peak = 0; for (let k = 0; k < d.length; k++) peak = Math.max(peak, Math.abs(d[k]));
    const { start, end } = autoTrim(d), p = pads(t)[i];
    replaceSound(p, { buf, name: 'Grabación ' + (i + 1), start, end, vol: Math.min(1, .8 / Math.max(peak, .05)) }); touch();
    app.renderPads(); engine.padOn(t, lp.bank, i); flash(i);
    toast('Listo: el silencio del principio y del final se ha recortado solo');
  }

  /* ---------- dibujar ---------- */
  app.renderPads = () => {
    const t = track(), el = view(); if (!el) return;
    if (!t) { el.innerHTML = ''; return; }
    const c = cell(t), scene = session.scenes[app.sel.s] || 'Escena libre';
    el.style.setProperty('--c', cssv(t.c));
    el.innerHTML = `
      <div class="lp-bar">
        <h2>${esc(trackName(t))}</h2><span class="lp-sub">Patrón de <b>${esc(scene)}</b></span>
        <span class="sp"></span>
        <button class="pill${lp.armPad ? ' rec' : ''}" id="lpArm" title="Pulsa y luego toca el pad donde quieres grabar con el micro"><span class="dot"></span>Grabar en un pad</button>
        <button class="pill${lp.armSteps ? ' rec' : ''}" id="lpSteps" title="Con la música sonando, lo que tocas se queda en el patrón"><span class="dot"></span>Grabar lo que toco</button>
        <div class="seg sm" id="lpMode"><button data-m="pads" class="${lp.mode === 'pads' ? 'on' : ''}">Pads</button><button data-m="notes" class="${lp.mode === 'notes' ? 'on' : ''}">Notas</button></div>
      </div>
      <div class="lp-top">
        <section class="lp-box"><div class="lp-grid" id="lpGrid"></div>
          <div class="lp-under"><div class="lp-banks" id="lpBanks">${'ABCD'.split('').map((n, k) => `<button class="${k === lp.bank ? 'on' : ''}" data-b="${k}" title="Banco ${n}">${n}</button>`).join('')}</div>
          <span>${lp.mode === 'notes' ? `Tocas «${esc(pads(t)[lp.sel].name)}» en ${esc(keyLong(session.key))}` : 'Teclas 1-4, Q-R, A-F, Z-V'}</span></div></section>
        <section class="lp-box lp-ed" id="lpEd"></section>
      </div>
      <section class="lp-box lp-seq">
        <div class="lp-seqh"><h3>Patrón</h3><div class="lp-scenes" id="lpScenes">${session.scenes.map((n, k) => `<button class="${k === app.sel.s ? 'on' : ''}${t.cells[k] ? ' has' : ''}" data-s="${k}">${esc(n || 'Escena libre')}</button>`).join('')}</div>
          <span class="sp"></span>${c ? '<button class="pill" id="lpClear">Borrar patrón</button>' : ''}</div>
        <div class="lp-rows" id="lpRows"></div>
      </section>`;
    renderGrid(t); renderEditor(t); renderRows(t);
    $('#lpArm').onclick = () => { lp.armPad = !lp.armPad; if (lp.armPad) { lp.mode = 'pads'; toast('Ahora toca el pad donde quieres grabar'); } app.renderPads(); };
    $('#lpSteps').onclick = () => { lp.armSteps = !lp.armSteps; toast(lp.armSteps ? 'Dale a ▶ y toca: lo que toques se queda en el patrón' : 'Ya no se graba lo que tocas'); app.renderPads(); };
    $('#lpMode').onclick = e => { const m = e.target.dataset.m; if (!m) return; if (m === 'notes' && !pads(t)[lp.sel].buf) { toast('Elige primero un pad con sonido'); return; } lp.mode = m; app.renderPads(); };
    $('#lpBanks').onclick = e => { const b = e.target.dataset.b; if (b == null) return; lp.bank = +b; lp.sel = 0; if (lp.mode === 'notes' && !pads(t)[0].buf) lp.mode = 'pads'; app.renderPads(); };
    $('#lpScenes').onclick = e => { const s = e.target.dataset.s; if (s == null) return; app.sel = { t: session.tracks.indexOf(t), s: +s }; if (engine.isPlaying() && t.cells[+s]) ensurePlaying(t); app.renderPads(); };
    const clr = $('#lpClear'); if (clr) clr.onclick = () => { c.hits = []; touch(); renderRows(t); app.redrawClips(t); };
  };

  function renderGrid(t) {
    const g = $('#lpGrid'), notes = lp.mode === 'notes', lay = notesLayout(session.key), selPad = pads(t)[lp.sel];
    g.innerHTML = pads(t).map((p, i) => {
      if (notes) {
        const s = lay[i], name = PC_NAMES[(((session.key.root + s) % 12) + 12) % 12];
        return `<button class="lp-pad${s % 12 === 0 ? ' root' : ''}" data-i="${i}" style="--pc:var(${selPad.c})"><span class="k">${KEY_LABEL[i]}</span><span class="nm">${name}</span></button>`;
      }
      const empty = !p.buf && !p.gen;
      return `<button class="lp-pad${empty ? ' empty' : ''}${i === lp.sel ? ' sel' : ''}${i === lp.recPad ? ' recording' : ''}" data-i="${i}" style="--pc:var(${p.c})"><span class="k">${KEY_LABEL[i]}</span><span class="nm">${esc(empty ? 'Vacío' : p.name)}</span></button>`;
    }).join('');
    $$('.lp-pad', g).forEach(b => {
      const i = +b.dataset.i;
      b.onpointerdown = e => { e.preventDefault(); press(i); };
      b.onpointerup = b.onpointerleave = () => release(i);
    });
  }
  function markSel() { if (app.view !== 'pads') return; $$('#lpGrid .lp-pad').forEach(el => el.classList.toggle('sel', lp.mode === 'pads' && +el.dataset.i === lp.sel)); }

  function renderEditor(t) {
    const p = pads(t)[lp.sel], ed = $('#lpEd'), has = !!(p.buf || p.gen);
    if (!ed || app.view !== 'pads') return;
    ed.style.setProperty('--pc', `var(${p.c})`);
    const ctl = ([k, lab, min, max, st, fmt]) => `<div class="lp-ctl"><label>${lab}<b id="lpv_${k}">${fmt(p[k])}</b></label><input type="range" id="lp_${k}" min="${min}" max="${max}" step="${st}" value="${p[k]}"></div>`;
    ed.innerHTML = `
      <div class="lp-edh"><span class="sw"></span><h3>${has ? esc(p.name) : 'Pad vacío'}</h3><small>Pad ${lp.sel + 1} · banco ${'ABCD'[lp.bank]}</small>
        <span class="sp"></span><button class="pill" id="lpRec1">${lp.rec && lp.recPad === lp.sel ? 'Parar' : '<span class="dot"></span>Grabar aquí'}</button>
        ${has ? '<button class="pill" id="lpDup">Copiar a otro pad</button><button class="pill" id="lpDel">Borrar</button>' : ''}</div>
      <div class="lp-wave"><canvas id="lpCv"></canvas>${has ? '' : '<div class="hint">Pulsa «Grabar aquí» y haz un sonido: una palmada, tu voz, un golpe en la mesa…</div>'}</div>
      ${has ? `<div class="lp-trim">${ctl(['start', 'Inicio', 0, .99, .001, pct])}${ctl(['end', 'Fin', .01, 1, .001, pct])}</div>
      <div class="lp-knobs">${CTLS.map(ctl).join('')}</div>
      <div class="lp-opts"><span class="lab">Sonido</span><div class="seg sm" id="lpRev"><button class="${p.rev ? '' : 'on'}" data-v="0">Normal</button><button class="${p.rev ? 'on' : ''}" data-v="1">Al revés</button></div>
        <span class="lab">Al tocar</span><div class="seg sm" id="lpGate"><button class="${p.gate ? '' : 'on'}" data-v="0">Suena entero</button><button class="${p.gate ? 'on' : ''}" data-v="1">Mientras pulsas</button></div></div>` : ''}`;
    $('#lpRec1').onclick = () => { if (lp.rec) lp.rec.stop(); else recordInto(t, lp.sel); };
    if (has) {
      [['start', pct], ['end', pct], ...CTLS.map(c => [c[0], c[5]])].forEach(([k, fmt]) => {
        const el = $('#lp_' + k);
        el.oninput = () => {
          let v = +el.value;
          if (k === 'start') v = Math.min(v, p.end - .01); if (k === 'end') v = Math.max(v, p.start + .01);
          p[k] = v; $('#lpv_' + k).textContent = fmt(v); if (k === 'start' || k === 'end') drawWave(p);
        };
        el.onchange = () => { touch(); engine.padOn(t, lp.bank, lp.sel); };
      });
      $('#lpRev').onclick = e => { const v = e.target.dataset.v; if (v == null) return; p.rev = v === '1'; touch(); renderEditor(t); engine.padOn(t, lp.bank, lp.sel); };
      $('#lpGate').onclick = e => { const v = e.target.dataset.v; if (v == null) return; p.gate = v === '1'; touch(); renderEditor(t); };
      $('#lpDel').onclick = () => {
        replaceSound(p); clearPadHits(t, lp.bank, lp.sel); touch();
        app.renderPads(); app.redrawClips(t);
      };
      $('#lpDup').onclick = () => {
        const to = pads(t).findIndex(q => !q.buf && !q.gen);
        if (to < 0) { toast('No quedan pads vacíos en este banco'); return; }
        const q = pads(t)[to]; Object.assign(q, { ...p, c: q.c, name: p.name + ' (copia)' }); touch();
        lp.sel = to; app.renderPads(); toast('Copiado al pad ' + (to + 1) + ': ahora puedes cambiarle el tono');
      };
    }
    requestAnimationFrame(() => drawWave(p));
  }
  function drawWave(p) {
    const cv = $('#lpCv'); if (!cv || !cv.isConnected || !p.buf) return;
    const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const d = p.buf.getChannelData(0), n = d.length, col = cssv(p.c), ink = cssv('--ink');
    g.fillStyle = col;
    for (let x = 0; x < w; x++) {
      const f = x / w, a = Math.floor((p.rev ? 1 - (x + 1) / w : f) * n), b = Math.floor((p.rev ? 1 - f : (x + 1) / w) * n);
      let mx = 0; for (let k = a; k < b; k++) mx = Math.max(mx, Math.abs(d[k]));
      const y = Math.max(.5, mx * h * .45); g.globalAlpha = f >= p.start && f <= p.end ? 1 : .22; g.fillRect(x, h / 2 - y, 1, y * 2);
    }
    g.globalAlpha = 1; g.fillStyle = ink; g.fillRect(p.start * w, 0, 2, h); g.fillRect(p.end * w - 2, 0, 2, h);
  }

  function renderRows(t) {
    const r = $('#lpRows'); if (!r) return;
    const c = cell(t), has = (i, s) => c && c.hits.some(h => h.b === lp.bank && h.p === i && h.s === s);
    r.innerHTML = pads(t).map((p, i) => {
      const empty = !p.buf && !p.gen;
      return `<div class="lp-rl${i === lp.sel ? ' sel' : ''}" data-i="${i}" style="--pc:var(${empty ? '--faint' : p.c})"><i></i>${esc(empty ? 'Vacío' : p.name)}</div>
        <div class="lp-steps${i === lp.sel ? ' selrow' : ''}" data-i="${i}" style="--pc:var(${p.c})">${Array.from({ length: 16 }, (_, s) => `<button class="lp-st${s % 4 === 0 ? ' beat' : ''}${has(i, s) ? ' on' : ''}" data-s="${s}" aria-label="${esc(p.name)}, paso ${s + 1}"></button>`).join('')}</div>`;
    }).join('');
    r.onclick = e => {
      const row = e.target.closest('[data-i]'); if (!row) return;
      const i = +row.dataset.i, s = e.target.dataset.s;
      if (s == null) { lp.sel = i; if (lp.mode === 'pads') { renderEditor(t); markSel(); } renderRows(t); return; }
      const p = pads(t)[i];
      if (!p.buf && !p.gen) { toast('Primero graba un sonido en este pad'); return; }
      const on = toggleHit(ensureCell(t), lp.bank, i, +s);
      e.target.classList.toggle('on', on); if (on) engine.padOn(t, lp.bank, i);
      if (engine.isPlaying()) ensurePlaying(t);
      app.redrawClips(t);
      if (!$('#lpClear')) app.renderPads();
    };
  }

  app.padStep = st => {
    const t = track(); if (!t) return;
    $$('#lpRows .lp-st.ph').forEach(e => e.classList.remove('ph'));
    if (t.playing === app.sel.s) $$(`#lpRows .lp-st[data-s="${st}"]`).forEach(e => e.classList.add('ph'));
    const c = t.playing >= 0 && t.cells[t.playing];
    if (c && lp.mode === 'pads') c.hits.forEach(h => { if (h.s === st && h.b === lp.bank) setTimeout(() => flash(h.p), 30); });
  };

  /** En la vista Loops, el editor de abajo muestra un resumen y te lleva al Launchpad. */
  app.padsEditor = (main, t, c, col) => {
    main.style.setProperty('--c', col);
    main.innerHTML = `<div class="ed-head"><span class="chip" style="background:${col}"></span><h2>${esc(c ? c.name : 'Casilla vacía')}</h2>
      <small>${esc(trackName(t))} · ${esc(session.scenes[app.sel.s] || 'Escena libre')}</small>
      <div class="tools"><button class="pill" id="toPads">${icon.pads || ''} Abrir en Launchpad</button></div></div>
      <div class="lp-mini"><canvas></canvas><p>${c ? `${c.hits.length} golpes en este patrón.` : 'Esta escena aún no tiene patrón.'} Graba sonidos, edítalos y crea patrones en la vista Launchpad.</p></div>`;
    $('#toPads', main).onclick = () => app.setView('pads');
    if (c) requestAnimationFrame(() => { const cv = main.querySelector('.lp-mini canvas'); if (cv && cv.isConnected) drawMini(cv, c, 'pads', col); });
  };
}
