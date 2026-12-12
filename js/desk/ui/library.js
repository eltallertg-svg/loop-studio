// Biblioteca lateral: pestañas Instrumentos y Loops, arrastrar a la rejilla, escuchar e importar audio.
import { loopBars } from '../songaudio.js';
import { SONG_MIN_SECS } from './songimport.js';
import { INSTRUMENTS, LIBRARY, CAT_ICON, CAT_COLOR, findInstrument, addTrack } from '../model.js';
import { defaultOctave } from '../music.js';
import { barSec } from '../audio/loops.js';
import { $, $$, cssv, esc, icon, toast, drawMini } from './controls.js';

const LOOP_GROUPS = [
  ['Baterías', '--kick', 'drums', () => LIBRARY.drums],
  ['Bajos', '--bass', 'inst', () => LIBRARY.notes.filter(n => findInstrument(n.inst).cat === 'Bajos')],
  ['Melodías y acordes', '--synth', 'inst', () => LIBRARY.notes.filter(n => findInstrument(n.inst).cat !== 'Bajos')],
  ['Audios', '--snare', 'audio', () => LIBRARY.audio],
];
const DEMO_SOUND = { tune: .5, decay: .5, tone: .6, cut: .55, res: .3 };

export function mountLibrary(app, root) {
  const list = $('#lib', root), seg = $('#libSeg', root);
  seg.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { app.libTab = b.dataset.l; app.renderLib(); } });

  function item(name, mini, onListen, drag) {
    const it = document.createElement('div');
    it.className = 'lib-item'; it.draggable = true;
    it.innerHTML = `${mini}<span>${esc(name)}</span><button class="aud" title="Escuchar" aria-label="Escuchar ${esc(name)}">${icon.ear}</button>`;
    it.addEventListener('dragstart', e => { app.drag = drag; e.dataTransfer.setData('text/plain', name); e.dataTransfer.effectAllowed = 'copyMove'; });
    it.addEventListener('dragend', () => { app.drag = null; });
    it.querySelector('.aud').addEventListener('click', e => { e.stopPropagation(); onListen(); });
    return it;
  }

  app.newTrack = I => {
    const t = addTrack(app.session, I);
    app.engine.ensureTrack(t); app.engine.applyMix();
    app.sel = { t: app.session.tracks.indexOf(t), s: 0 }; app.edTab = I.id === 'sampler' ? 'sample' : 'keys';
    if (I.id === 'sampler') app.ensureSample(t);
    app.render();
    toast(`Nueva pista: ${I.name}`);
    requestAnimationFrame(() => { const w = $('.grid-wrap'); w.scrollTop = w.scrollHeight; });
  };

  app.renderLib = () => {
    list.innerHTML = '';
    $$('button', seg).forEach(b => b.classList.toggle('on', b.dataset.l === app.libTab));
    if (app.libTab === 'inst') {
      [...new Set(INSTRUMENTS.map(i => i.cat))].forEach(cat => {
        const grp = document.createElement('div'); grp.className = 'lib-group';
        grp.innerHTML = `<p><i style="background:var(${CAT_COLOR[cat]})"></i>${cat}</p>`;
        INSTRUMENTS.filter(i => i.cat === cat).forEach(I => {
          const it = item(I.name, `<span class="ii" style="color:var(${CAT_COLOR[cat]});background:color-mix(in srgb,var(${CAT_COLOR[cat]}) 16%,transparent)">${icon[CAT_ICON[cat]]}</span>`,
            () => app.engine.demoInstrument(I, I.kit ? 0 : defaultOctave(I)), { type: 'instrument', item: I });
          it.title = 'Arrástralo a una pista, o haz doble clic para crear una pista nueva';
          it.addEventListener('dblclick', () => app.newTrack(I));
          grp.appendChild(it);
        });
        list.appendChild(grp);
      });
      list.insertAdjacentHTML('beforeend', '<p class="lib-hint">Arrastra un instrumento a una pista para cambiar su sonido, o a «Añadir pista» para crear una nueva.</p>');
      return;
    }
    LOOP_GROUPS.forEach(([label, c, type, get]) => {
      const grp = document.createElement('div'); grp.className = 'lib-group';
      grp.innerHTML = `<p><i style="background:var(${c})"></i>${label}</p>`;
      get().forEach(loop => {
        const col = cssv(type === 'inst' ? CAT_COLOR[findInstrument(loop.inst).cat] : c);
        const it = item(loop.name, '<canvas class="mini"></canvas>', () => app.engine.audition(type, loop, { ...DEMO_SOUND, kit: 'elec' }), { type, item: loop });
        grp.appendChild(it);
        const cv = it.querySelector('canvas');
        if (type === 'audio' && !loop.buf) app.engine.generateLoop(loop.gen).then(b => { loop.buf = b; drawMini(cv, loop, type, col); });
        else requestAnimationFrame(() => drawMini(cv, loop, type, col));
      });
      if (type === 'audio') grp.appendChild(dropZone());
      list.appendChild(grp);
    });
  };

  function dropZone() {
    const d = document.createElement('label'); d.className = 'drop';
    d.innerHTML = '<b>Mis audios</b>Suelta aquí archivos WAV o MP3, o haz clic para elegirlos. Las canciones enteras (más de 30 s) van a su propia pista<input type="file" accept="audio/*,.wav,.mp3,.m4a,.aif,.aiff" multiple hidden>';
    const take = async files => {
      for (const f of files) {
        try {
          const buf = await app.engine.decode(await f.arrayBuffer());
          if (buf.duration > SONG_MIN_SECS) { await app.importSongBuffer(f.name.replace(/\.[^.]+$/, ''), buf); continue; }
          const bars = loopBars(buf.duration, app.session.bpm);
          LIBRARY.audio.push({ name: f.name.replace(/\.[^.]+$/, ''), buf, bars, bpm: 240 * bars / buf.duration });
          toast('Importado: ' + f.name);
        } catch { toast('No se pudo leer ' + f.name); }
      }
      app.renderLib();
    };
    d.querySelector('input').addEventListener('change', e => take([...e.target.files]));
    d.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); d.classList.add('over'); } });
    d.addEventListener('dragleave', () => d.classList.remove('over'));
    d.addEventListener('drop', e => { e.preventDefault(); d.classList.remove('over'); take([...e.dataTransfer.files]); });
    return d;
  }
}
