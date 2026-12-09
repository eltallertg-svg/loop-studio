// Rejilla de loops: cabeceras de escena, pistas con volumen, panorama, M/S y casillas que se lanzan a tempo.
import { placeLoop, moveLoop, setInstrument, queueCell, launchScene, trackName, trackIcon } from '../model.js';
import { $, cssv, esc, icon, toast, bindSlider, bindKnob, drawMini } from './controls.js';

export function mountGrid(app, grid) {
  const { session, engine } = app;

  function toggleClip(ti, si) {
    engine.init();
    const r = queueCell(session, ti, si, engine.isPlaying());
    if (r === 'start') app.play(); else app.renderGrid();
  }
  app.launchScene = si => {
    engine.init();
    launchScene(session, si);
    if (!engine.isPlaying()) { session.tracks.forEach(t => { t.playing = -1; }); app.play(); } else app.renderGrid();
  };
  const accepts = (t, d) => d && (d.type === t.type || (d.type === 'instrument' && t.type !== 'audio' && (t.type === 'drums') === !!d.item.kit));
  const dropInstrument = (t, ti, si) => {
    if (setInstrument(t, app.drag.item)) {
      app.sel = { t: ti, s: si };
      if (t.inst === 'sampler') { app.edTab = 'sample'; app.ensureSample(t); }
      app.render(); toast(`${trackName(t)} en la pista`);
    }
    else toast('Ese instrumento no encaja en esta pista');
  };

  app.renderGrid = () => {
    grid.innerHTML = '';
    grid.style.setProperty('--scenes', session.scenes.length);
    const playing = engine.isPlaying();
    const h0 = document.createElement('div'); h0.className = 'scene-h'; h0.textContent = 'PISTAS'; grid.appendChild(h0);
    session.scenes.forEach((name, si) => {
      const h = document.createElement('div'); h.className = 'scene-h';
      if (!name) { h.innerHTML = '<span class="new">Escena libre</span>'; grid.appendChild(h); return; }
      const live = playing && session.tracks.some(t => t.playing === si) && session.tracks.every(t => !t.cells[si] || t.playing === si);
      h.innerHTML = `<button class="scene-btn${live ? ' live' : ''}" title="Lanzar toda la columna"><span class="sp">${icon.play}</span>${esc(name)}</button>`;
      h.querySelector('button').addEventListener('click', () => app.launchScene(si));
      grid.appendChild(h);
    });

    session.tracks.forEach((t, ti) => {
      const col = cssv(t.c);
      const head = document.createElement('div');
      head.className = 'thead' + (app.sel.t === ti ? ' cur' : '');
      head.innerHTML = `<span class="bar" style="background:${col}"></span>
        <span class="ic" style="background:color-mix(in srgb,${col} 18%,transparent);color:${col}">${icon[trackIcon(t)]}</span>
        <div class="tmeta">
          <div class="tname"><b>${esc(trackName(t))}</b><button class="ms mute${t.mute ? ' on' : ''}" aria-pressed="${t.mute}" title="Silenciar">M</button><button class="ms solo${t.solo ? ' on' : ''}" aria-pressed="${t.solo}" title="Solo">S</button></div>
          ${t.input ? `<div class="inrow"><button class="inbtn in${t.inOn ? ' on' : ''}" title="Activar la entrada de audio del Mac">${icon.mic}Entrada</button><button class="inbtn mon${t.monitor ? ' on' : ''}" title="Escucharte mientras tocas (usa auriculares)">Escucha</button><span class="inlvl"><i></i></span></div>` : ''}
          <div class="vol"><div class="slider" aria-label="Volumen de ${esc(trackName(t))}"><span class="track"></span><span class="fill" style="background:${col}"></span><span class="lvl" style="background:${col}"></span><span class="thumb"></span></div><span class="db"></span></div>
        </div>
        <svg class="knob" viewBox="0 0 30 30" aria-label="Panorama de ${esc(trackName(t))}"><title>Panorama</title></svg>`;
      head.querySelector('.mute').onclick = () => { t.mute = !t.mute; engine.applyMix(); app.renderGrid(); };
      head.querySelector('.solo').onclick = () => { t.solo = !t.solo; engine.applyMix(); app.renderGrid(); };
      head.querySelector('.tname b').onclick = () => { app.sel = { t: ti, s: app.sel.s }; app.render(); };
      head.querySelector('.ic').onclick = () => { app.sel = { t: ti, s: app.sel.s }; app.render(); };
      bindSlider(head.querySelector('.slider'), head.querySelector('.db'), () => t.vol, v => { t.vol = v; engine.applyMix(); });
      bindKnob(head.querySelector('.knob'), { get: () => (t.pan + 1) / 2, set: v => { t.pan = v * 2 - 1; engine.applyMix(); }, col, bipolar: true });
      t._lvl = head.querySelector('.lvl');
      if (t.input) {
        head.querySelector('.inbtn.in').onclick = async () => {
          try { await engine.enableInput(t); if (t.inOn) toast('Entrada activada · usa auriculares para escucharte'); }
          catch { toast('Sin permiso para usar la entrada de audio'); }
          app.render();
        };
        head.querySelector('.inbtn.mon').onclick = () => { if (!t.inOn) return toast('Primero activa la entrada'); engine.setMonitor(t, !t.monitor); app.renderGrid(); };
        t._inLvl = head.querySelector('.inlvl i');
      }
      head.addEventListener('dragover', e => { if (app.drag?.type === 'instrument') { e.preventDefault(); head.classList.add('over'); } });
      head.addEventListener('dragleave', () => head.classList.remove('over'));
      head.addEventListener('drop', e => { e.preventDefault(); head.classList.remove('over'); if (app.drag?.type === 'instrument') dropInstrument(t, ti, app.sel.s); });
      grid.appendChild(head);

      t.cells.forEach((c, si) => {
        const cell = document.createElement('div'); cell.className = 'cell';
        const clip = document.createElement('div');
        const on = playing && t.playing === si;
        const st = on ? (t.queued === -1 ? ' stopq' : ' playing') : t.queued === si ? ' queued' : '';
        clip.className = 'clip ' + (c ? 'full' : 'empty') + st + (app.sel.t === ti && app.sel.s === si ? ' sel' : '');
        clip.style.setProperty('--c', col);
        clip.dataset.t = ti; clip.dataset.s = si;
        if (c) {
          clip.innerHTML = `<div class="ct"><button class="st" aria-label="${on ? 'Parar' : 'Lanzar'} ${esc(c.name)}">${on ? icon.stop : icon.play}</button><span>${esc(c.name)}</span></div><canvas></canvas><span class="prog" style="background:${col}"></span>`;
          clip.querySelector('.st').addEventListener('click', e => { e.stopPropagation(); toggleClip(ti, si); });
          clip.addEventListener('dblclick', () => toggleClip(ti, si));
          clip.draggable = true;
          clip.addEventListener('dragstart', e => { app.drag = { type: t.type, item: c, from: { t: ti, s: si } }; e.dataTransfer.setData('text/plain', c.name); });
          clip.addEventListener('dragend', () => { app.drag = null; });
          requestAnimationFrame(() => drawMini(clip.querySelector('canvas'), c, t.type, col));
        }
        clip.addEventListener('click', () => { app.sel = { t: ti, s: si }; if (c) c._fit = false; app.render(); });
        clip.addEventListener('dragover', e => { if (accepts(t, app.drag)) { e.preventDefault(); clip.classList.add('over'); } });
        clip.addEventListener('dragleave', () => clip.classList.remove('over'));
        clip.addEventListener('drop', async e => {
          e.preventDefault(); clip.classList.remove('over');
          const d = app.drag; if (!d) return;
          if (d.type === 'instrument') { dropInstrument(t, ti, si); return; }
          const ok = d.from ? moveLoop(session, d.from, { t: ti, s: si }, e.altKey) : placeLoop(session, ti, si, d.type, d.item);
          if (!ok) return;
          const placed = t.cells[si];
          if (placed.gen && !placed.buf) placed.buf = await engine.generateLoop(placed.gen);
          app.sel = { t: ti, s: si }; app.render();
          toast(`${placed.name} → ${trackName(t)}`);
        });
        cell.appendChild(clip); grid.appendChild(cell);
      });
    });

    const add = document.createElement('div'); add.className = 'add-track';
    add.innerHTML = `<button>${icon.plus}<span>Añadir pista</span></button><span class="hint">Suelta aquí un instrumento · Alt al soltar un loop para copiarlo</span>`;
    add.querySelector('button').onclick = () => { app.libTab = 'inst'; app.renderLib(); toast('Arrastra un instrumento a «Añadir pista», o haz doble clic en él'); };
    add.addEventListener('dragover', e => { if (app.drag?.type === 'instrument') { e.preventDefault(); add.classList.add('over'); } });
    add.addEventListener('dragleave', () => add.classList.remove('over'));
    add.addEventListener('drop', e => { e.preventDefault(); add.classList.remove('over'); if (app.drag?.type === 'instrument') app.newTrack(app.drag.item); });
    grid.appendChild(add);
    $('#playBtn').classList.toggle('on', playing);
  };

  /** Avance del paso: barra de progreso de las casillas que suenan. */
  app.gridStep = s => {
    grid.querySelectorAll('.clip.full').forEach(el => {
      const t = session.tracks[+el.dataset.t], pr = el.querySelector('.prog');
      if (pr) pr.style.width = t.playing === +el.dataset.s ? ((s + 1) / 16 * 100) + '%' : '0';
    });
  };
  app.redrawClips = t => {
    const ti = session.tracks.indexOf(t), col = cssv(t.c);
    grid.querySelectorAll(`.clip.full[data-t="${ti}"]`).forEach(el => {
      const c = t.cells[+el.dataset.s], cv = el.querySelector('canvas');
      if (c && cv) drawMini(cv, c, t.type, col);
    });
  };
}
