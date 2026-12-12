// Vista Canción: línea de tiempo con una fila por pista y un bloque por cada loop colocado en el tiempo.
import { sliceBars } from '../songaudio.js';
import { trackName, trackIcon } from '../model.js';
import { paint, regions, songLength, appendSection, eraseRegion, lane } from '../song.js';
import { $, $$, cssv, esc, icon, toast, drawMini } from './controls.js';

const BAR_W = 46, HEAD_W = 232;

export function mountSong(app, view) {
  const { session } = app;
  let sectionBars = 4;

  const brushOf = t => {
    if (t.brush >= 0 && t.cells[t.brush]) return t.brush;
    t.brush = t.cells.findIndex(Boolean);
    return t.brush;
  };
  const sceneLabel = si => session.scenes[si] || 'Escena libre';

  app.renderSong = () => {
    const song = session.song, len = songLength(song), bars = Math.max(song.bars, len + 8);
    if (bars > song.bars) paint(song, session.tracks[0], bars - 1, -1);
    view.style.setProperty('--bar', BAR_W + 'px'); view.style.setProperty('--head', HEAD_W + 'px');
    const rec = !!session.arrRec;
    view.innerHTML = `
      <div class="song-tools">
        <span class="lab">Añadir sección</span>
        ${session.scenes.map((n, si) => n && session.tracks.some(t => t.cells[si]) ? `<button class="pill sec" data-s="${si}">${icon.plus}${esc(n)}</button>` : '').join('')}
        <div class="seg sm" id="secBars"><button data-b="4" class="${sectionBars === 4 ? 'on' : ''}">4 compases</button><button data-b="8" class="${sectionBars === 8 ? 'on' : ''}">8</button></div>
        <span class="sp"></span>
        <button class="pill${session.loopSong !== false ? ' on' : ''}" id="loopSong" aria-pressed="${session.loopSong !== false}" title="Al llegar al final vuelve a empezar">Repetir</button>
        <button class="pill rec${rec ? ' on' : ''}" id="arrRec" aria-pressed="${rec}" title="Ve a Loops, lanza escenas y cada compás se copia aquí">${rec ? 'Grabando desde Loops' : 'Grabar desde Loops'}</button>
        <button class="pill" id="songClear">Vaciar</button>
      </div>
      <div class="tl-wrap"><div class="tl" style="width:${HEAD_W + bars * BAR_W + 40}px">
        <div class="tl-ruler"><span class="tl-corner">${len ? `${len} compases · ${Math.round(len * 240 / session.bpm)} s` : 'Canción vacía'}</span>
          ${Array.from({ length: bars }, (_, b) => `<button class="tl-bar${b === (session.songPos || 0) ? ' start' : ''}${b < len ? ' used' : ''}" data-b="${b}" aria-label="Empezar en el compás ${b + 1}">${b % 4 === 0 ? b + 1 : ''}</button>`).join('')}</div>
        <div class="tl-rows"></div>
        <span class="tl-head" style="left:${HEAD_W + (session.songPos || 0) * BAR_W}px"></span>
        <span class="tl-start" style="left:${HEAD_W + (session.songPos || 0) * BAR_W}px"></span>
      </div></div>
      <p class="song-hint">Elige qué loop pintar en cada pista y haz clic o arrastra sobre los compases · arrastra el borde derecho de un bloque para alargarlo · para borrar un bloque, pulsa su × o elígelo y pulsa Suprimir · clic en la regla elige dónde empieza</p>`;

    $$('.sec', view).forEach(b => b.onclick = () => {
      const at = appendSection(song, session.tracks, +b.dataset.s, sectionBars);
      app.renderSong(); toast(`${sceneLabel(+b.dataset.s)} en el compás ${at + 1}`);
    });
    $$('#secBars button', view).forEach(b => b.onclick = () => { sectionBars = +b.dataset.b; app.renderSong(); });
    $('#loopSong', view).onclick = () => { session.loopSong = session.loopSong === false; app.renderSong(); };
    $('#songClear', view).onclick = () => {
      if (!confirm('¿Vaciar la canción? Los loops no se borran, solo su colocación en el tiempo.')) return;
      Object.values(song.lanes).forEach(l => l.fill(-1)); session.songPos = 0; app.renderSong();
    };
    $('#arrRec', view).onclick = () => {
      if (session.arrRec) { session.arrRec = null; app.renderSong(); toast('Arreglo grabado'); return; }
      session.arrRec = { bar: songLength(song) };
      toast('Lanza escenas o loops: cada compás se copia a la canción');
      app.setView('loops');
      if (!app.engine.isPlaying()) app.togglePlay();
    };
    $$('.tl-bar', view).forEach(b => b.onclick = () => {
      session.songPos = +b.dataset.b;
      if (app.engine.isPlaying()) { app.stop(); app.play(); } else app.renderSong();
    });

    const rows = $('.tl-rows', view);
    session.tracks.forEach((t, ti) => rows.appendChild(row(t, ti, bars)));
  };

  function row(t, ti, bars) {
    const col = cssv(t.c), br = brushOf(t), r = document.createElement('div');
    r.className = 'tl-row' + (app.sel.t === ti ? ' cur' : '');
    r.style.setProperty('--c', col);
    const opts = t.cells.map((c, si) => c ? `<option value="${si}"${si === br ? ' selected' : ''}>${esc(sceneLabel(si))} · ${esc(c.name)}</option>` : '').join('');
    r.innerHTML = `<div class="tl-th"><span class="bar" style="background:${col}"></span>
        <span class="ic" style="background:color-mix(in srgb,${col} 18%,transparent);color:${col}">${icon[trackIcon(t)]}</span>
        <div class="tl-meta"><div class="tname"><b>${esc(trackName(t))}</b><button class="ms mute${t.mute ? ' on' : ''}" aria-pressed="${t.mute}" title="Silenciar">M</button><button class="ms solo${t.solo ? ' on' : ''}" aria-pressed="${t.solo}" title="Solo">S</button></div>
        ${opts ? `<select class="brush" aria-label="Loop para pintar en ${esc(trackName(t))}">${opts}</select>` : '<span class="nobrush">Sin loops todavía</span>'}</div></div>
      <div class="tl-lane" style="width:${bars * BAR_W}px"></div>`;
    r.querySelector('.mute').onclick = () => { t.mute = !t.mute; app.engine.applyMix(); app.renderSong(); };
    r.querySelector('.solo').onclick = () => { t.solo = !t.solo; app.engine.applyMix(); app.renderSong(); };
    r.querySelector('.tname b').onclick = () => { app.sel = { t: ti, s: Math.max(0, brushOf(t)) }; app.render(); };
    const sel = r.querySelector('.brush');
    if (sel) sel.onchange = () => { t.brush = +sel.value; };

    const ln = r.querySelector('.tl-lane'), song = session.song;
    regions(song, t).forEach(g => {
      const c = t.cells[g.scene], el = document.createElement('div');
      const picked = app.songBlock && app.songBlock.id === t.id && app.songBlock.start === g.start;
      el.className = 'rg' + (app.sel.t === ti && app.sel.s === g.scene ? ' sel' : '') + (picked ? ' picked' : '');
      el.style.left = g.start * BAR_W + 'px'; el.style.width = g.len * BAR_W + 'px';
      el.dataset.start = g.start;
      el.innerHTML = `<span class="rg-n">${esc(c.name)}</span><canvas></canvas><span class="grip" title="Arrastra para alargar o acortar"></span><button class="rg-x" title="Borrar este bloque (o tecla Suprimir)" aria-label="Borrar bloque ${esc(c.name)}">×</button>`;
      ln.appendChild(el);
      requestAnimationFrame(() => drawMini(el.querySelector('canvas'), c, t.type, col, c.long && c.buf ? sliceBars(c, 0, g.len) : null));
      el.addEventListener('contextmenu', e => { e.preventDefault(); eraseRegion(song, t, g.start); app.dirty = true; app.renderSong(); });
      el.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        if (e.target.classList.contains('rg-x')) { eraseRegion(song, t, g.start); app.songBlock = null; app.dirty = true; app.renderSong(); return; }
        if (e.target.classList.contains('grip')) { resize(e, t, g, ln); return; }
        if (e.altKey) { eraseRegion(song, t, g.start); app.renderSong(); return; }
        t.brush = g.scene; app.sel = { t: ti, s: g.scene }; app.songBlock = { id: t.id, start: g.start }; c._fit = false; app.render();
      });
    });

    // Pintar compases vacíos arrastrando.
    ln.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target !== ln) return;
      const s = brushOf(t);
      if (s < 0) { toast('Esta pista aún no tiene loops: ponlos en la vista Loops'); return; }
      try { ln.setPointerCapture(e.pointerId); } catch {}
      const box = ln.getBoundingClientRect(), done = new Set();
      let last = null;
      const at = ev => {
        const b = Math.max(0, Math.floor((ev.clientX - box.left) / BAR_W));
        const from = last === null ? b : Math.min(last, b), to = last === null ? b : Math.max(last, b);
        for (let i = from; i <= to; i++) if (!done.has(i)) { done.add(i); paint(song, t, i, s); drawGhost(ln, i, col); }
        last = b;
      };
      at(e);
      ln.onpointermove = at;
      ln.onpointerup = ln.onpointercancel = () => { ln.onpointermove = null; app.renderSong(); };
    });
    return r;
  }

  function drawGhost(ln, b, col) {
    const g = document.createElement('div'); g.className = 'rg ghost';
    g.style.cssText = `left:${b * BAR_W}px;width:${BAR_W}px;--c:${col}`;
    ln.appendChild(g);
  }

  function resize(e, t, g, ln) {
    const song = session.song, l = lane(song, t), box = ln.getBoundingClientRect(), orig = l.slice();
    try { ln.setPointerCapture(e.pointerId); } catch {}
    const el = e.target.parentElement;
    ln.onpointermove = ev => {
      const end = Math.max(g.start, Math.floor((ev.clientX - box.left) / BAR_W));
      el.style.width = (end - g.start + 1) * BAR_W + 'px';
      el.dataset.end = end;
    };
    ln.onpointerup = ln.onpointercancel = () => {
      ln.onpointermove = null;
      const end = el.dataset.end === undefined ? g.start + g.len - 1 : +el.dataset.end;
      for (let i = g.start; i < Math.max(end + 1, g.start + g.len); i++) {
        if (i <= end) paint(song, t, i, g.scene); else l[i] = orig[i] === g.scene ? -1 : orig[i];
      }
      app.renderSong();
    };
  }

  /** Cabezal de reproducción. */
  app.songStep = (s, b) => {
    const h = $('.tl-head', view); if (!h) return;
    h.style.left = HEAD_W + (b + s / 16) * BAR_W + 'px';
    h.classList.add('on');
  };
  app.songStopped = () => { const h = $('.tl-head', view); if (h) { h.classList.remove('on'); h.style.left = HEAD_W + (session.songPos || 0) * BAR_W + 'px'; } };

  // Suprimir o ⌫ borra el bloque elegido en la vista Canción.
  addEventListener('keydown', e => {
    if (app.view !== 'song' || !app.songBlock || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const t = session.tracks.find(x => x.id === app.songBlock.id);
    if (t && eraseRegion(session.song, t, app.songBlock.start)) { e.preventDefault(); app.dirty = true; app.renderSong(); }
    app.songBlock = null;
  });
}
