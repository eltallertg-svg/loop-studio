// Menú Proyecto: nombre, guardar (y autoguardado), abrir, nuevo y exportar a WAV.
import { fillDemoBuffers } from '../audio/padsounds.js';
import { LIBRARY } from '../model.js';
import { toProject, fromProject, emptyProjectSession } from '../project.js';
import { saveProject, listProjects, loadProject, deleteProject } from '../storage.js';
import { renderSong, bufferToWav, deliverFile } from '../audio/export.js';
import { songLength } from '../song.js';
import { $, $$, esc, toast } from './controls.js';

const LAST_KEY = 'loopstudio.desk.last';
const AUTOSAVE_MS = 30000;

export function mountProject(app) {
  const { session, engine } = app;
  const btn = $('#projBtn'), pop = $('#projPop');
  app.project = { id: null, name: 'Mi canción', savedAt: 0 };
  app.dirty = false;

  const myAudio = () => LIBRARY.audio.filter(a => !a.gen);
  const when = ts => new Date(ts).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fileName = ext => (app.project.name || 'Loop Studio').replace(/[\\/:*?"<>|]+/g, '-').trim() + '.' + ext;
  const label = () => { $('#projName').textContent = app.project.name; btn.classList.toggle('unsaved', !app.project.id || app.dirty); };

  async function save(quiet = false) {
    if (app.saving) return;
    app.saving = true;
    try {
      const { doc, audios } = toProject(session, myAudio());
      await saveProject(app.project, doc, audios);
      app.project.savedAt = Date.now(); app.dirty = false;
      try { localStorage.setItem(LAST_KEY, app.project.id); } catch {}
      if (!quiet) toast(`Guardado: «${app.project.name}»`);
    } catch (e) {
      console.error(e); if (!quiet) toast('No se pudo guardar el proyecto');
    } finally { app.saving = false; label(); if (!pop.hidden) renderPop(); }
  }

  /** Cambia la sesión entera por otra (abrir o proyecto nuevo). */
  async function replaceSession(next, myA = []) {
    if (engine.isPlaying()) app.stop();
    app.live.releaseAll();
    session.tracks.forEach(t => { if (t.stream) t.stream.getTracks().forEach(x => x.stop()); });
    Object.keys(session).forEach(k => delete session[k]);
    Object.assign(session, next);
    const keep = LIBRARY.audio.filter(a => a.gen);
    LIBRARY.audio.splice(0, LIBRARY.audio.length, ...keep, ...myA);
    await Promise.all(session.tracks.flatMap(t => t.cells.filter(c => c && c.gen && !c.buf).map(async c => { c.buf = await engine.generateLoop(c.gen); })));
    await Promise.all(session.tracks.filter(t => t.banks).map(fillDemoBuffers));
    session.tracks.forEach(t => engine.ensureTrack(t));
    engine.applyMix();
    app.sel = { t: 0, s: Math.max(0, session.tracks[0].cells.findIndex(Boolean)) };
    app.mixMaster = false; app.edTab = 'keys';
    $('#bpm').textContent = session.bpm;
    session.key ??= { root: 9, minor: true }; app.renderKey();
    app.renderLib(); app.setView('loops');
  }

  async function open(id) {
    try {
      const r = await loadProject(id);
      if (!r) { toast('Ese proyecto ya no existe'); return; }
      const { session: next, myAudio: myA } = fromProject(r.doc, r.audios);
      await replaceSession(next, myA);
      app.project = { ...r.project, savedAt: r.project.updated }; app.dirty = false;
      try { localStorage.setItem(LAST_KEY, id); } catch {}
      label(); toast(`Abierto: «${app.project.name}»`);
    } catch (e) { console.error(e); toast('No se pudo abrir el proyecto'); }
  }

  async function newProject() {
    if (app.dirty && app.project.id) await save(true);
    await replaceSession(emptyProjectSession());
    app.project = { id: null, name: 'Canción nueva', savedAt: 0 }; app.dirty = false;
    label(); toast('Proyecto nuevo: arrastra loops desde la biblioteca');
  }

  async function exportWav(bits = 16) {
    if (!songLength(session.song)) { toast('La canción está vacía: monta la canción en la vista Canción'); return; }
    if (app.exporting) return;
    app.exporting = true; toast('Exportando la canción…'); if (!pop.hidden) renderPop();
    try {
      engine.init();
      let last = 0;
      const buf = await renderSong(session, p => { const pc = Math.round(p * 100); if (pc - last >= 10) { last = pc; toast(`Exportando la canción… ${pc}%`); } });
      const how = await deliverFile(fileName('wav'), bufferToWav(buf, bits));
      toast(how === 'native' ? 'Elige dónde guardar el WAV' : `WAV exportado (${Math.round(buf.duration)} s)`);
    } catch (e) { console.error(e); toast('No se pudo exportar'); }
    finally { app.exporting = false; if (!pop.hidden) renderPop(); }
  }

  async function renderPop() {
    const saved = app.project.savedAt ? `Guardado ${when(app.project.savedAt)}` : 'Sin guardar todavía';
    pop.innerHTML = `<label class="pp-name"><span>Nombre del proyecto</span><input id="ppName" value="${esc(app.project.name)}" maxlength="60" spellcheck="false"></label>
      <div class="pp-row"><button class="pill on" id="ppSave">Guardar</button><span class="pp-st">${app.saving ? 'Guardando…' : saved}${app.project.id ? ' · se guarda solo cada 30 s' : ''}</span></div>
      <div class="pp-sep"></div>
      <button class="pp-item" id="ppNew"><b>Proyecto nuevo</b><span>Pistas vacías para empezar de cero</span></button>
      <label class="pp-item" id="ppSong"><b>Importar canción…</b><span>Un tema entero (por ejemplo, de Suno) en su propia pista, con su tempo y tonalidad</span><input type="file" accept="audio/*,.wav,.mp3,.m4a,.aif,.aiff" hidden></label>
      <button class="pp-item" id="ppWav"${app.exporting ? ' disabled' : ''}><b>${app.exporting ? 'Exportando…' : 'Exportar canción (WAV)'}</b><span>La vista Canción entera, con efectos y mastering · 16 bits</span></button>
      <button class="pp-item" id="ppWav24"${app.exporting ? ' disabled' : ''}><b>Exportar en alta calidad</b><span>WAV de 24 bits, para seguir trabajándolo en otro programa</span></button>
      <div class="pp-sep"></div>
      <p class="pp-h">ABRIR</p><div class="pp-list" id="ppList"><p class="pp-empty">Cargando…</p></div>`;
    const name = $('#ppName', pop);
    name.addEventListener('change', () => { app.project.name = name.value.trim() || 'Mi canción'; app.dirty = true; label(); if (app.project.id) save(true); });
    name.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); });
    $('#ppSave', pop).onclick = () => save();
    $('#ppNew', pop).onclick = () => { close(); newProject(); };
    $('#ppSong input', pop).onchange = e => { const f = e.target.files[0]; close(); if (f) app.importSong(f); };
    $('#ppWav', pop).onclick = () => exportWav(16);
    $('#ppWav24', pop).onclick = () => exportWav(24);
    let list = [];
    try { list = await listProjects(); } catch { }
    const box = $('#ppList', pop); if (!box) return;
    box.innerHTML = list.length ? list.map(p => `<div class="pp-p${p.id === app.project.id ? ' cur' : ''}"><button class="pp-open" data-id="${p.id}"><b>${esc(p.name)}</b><span>${when(p.updated)}</span></button><button class="pp-del" data-id="${p.id}" aria-label="Borrar ${esc(p.name)}" title="Borrar">×</button></div>`).join('')
      : '<p class="pp-empty">Aún no has guardado ningún proyecto.</p>';
    $$('.pp-open', box).forEach(b => b.onclick = async () => {
      if (b.dataset.id === app.project.id) { close(); return; }
      if (app.dirty && app.project.id) await save(true);
      close(); open(b.dataset.id);
    });
    $$('.pp-del', box).forEach(b => b.onclick = async () => {
      const p = list.find(x => x.id === b.dataset.id);
      if (!confirm(`¿Borrar «${p.name}»? No se puede deshacer.`)) return;
      await deleteProject(p.id);
      if (p.id === app.project.id) { app.project.id = null; app.project.savedAt = 0; label(); }
      renderPop();
    });
  }
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.onclick = () => {
    if (!pop.hidden) { close(); return; }
    pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); renderPop();
  };
  document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) close(); });

  // Cualquier clic o tecla dentro de la app puede haber cambiado algo.
  const mark = e => { if (!pop.contains(e.target)) { app.dirty = true; label(); } };
  $('#desk').addEventListener('pointerup', mark); $('#desk').addEventListener('keyup', mark);
  setInterval(() => { if (app.project.id && app.dirty && !app.exporting) save(true); }, AUTOSAVE_MS);
  document.addEventListener('visibilitychange', () => { if (document.hidden && app.project.id && app.dirty) save(true); });

  app.cmd = c => ({ save: () => save(), new: newProject, open: () => { if (pop.hidden) btn.click(); }, export: () => exportWav(16) }[c] || (() => {}))();
  addEventListener('keydown', e => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = { KeyS: 'save', KeyO: 'open', KeyE: 'export' }[e.code];
    if (k) { e.preventDefault(); app.cmd(k); }
  });

  /** Al arrancar: abre el último proyecto, si lo hay. */
  app.restoreLast = async () => {
    let id = null; try { id = localStorage.getItem(LAST_KEY); } catch {}
    if (id) await open(id); else label();
  };
  label();
}
