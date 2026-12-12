// Arranque de la versión de escritorio.
import { createSession } from './model.js';
import { createEngine } from './audio/engine.js';
import { mountLibrary } from './ui/library.js';
import { mountGrid } from './ui/grid.js';
import { mountEditor } from './ui/editor.js';
import { setupLive } from './ui/live.js';
import { mountSong } from './ui/song.js';
import { mountMixer } from './ui/mixer.js';
import { mountProject } from './ui/project.js';
import { setupSampler } from './ui/sampler.js';
import { setupTools } from './ui/tools.js';
import { setupLaunchpad } from './ui/launchpad.js';
import { setupSongImport } from './ui/songimport.js';
import { demoSong, songLength } from './song.js';
import { $, $$, toast } from './ui/controls.js';

const THEME_KEY = 'loopstudio.theme';
const session = createSession();
session.song = demoSong(session.tracks);
session.mode = 'loops'; session.master = .7; session.songPos = 0; session.loopSong = true;
session.mastering = { on: false, style: 'equilibrado', strength: .8, analysis: null, result: null };

const app = {
  session, sel: { t: 3, s: 2 }, edTab: 'keys', libTab: 'inst', recording: false, drag: null, view: 'loops',
  render() {
    if (app.view === 'pads') app.renderPads();
    else if (app.view === 'song') app.renderSong(); else if (app.view === 'mix') app.renderMixer(); else app.renderGrid();
    if (app.view !== 'mix' && app.view !== 'pads') app.renderEditor();
    $('#playBtn').classList.toggle('on', app.engine.isPlaying());
  },
};

app.engine = createEngine(session, {
  onStep(s, b) {
    $('#pos').textContent = `${b + 1}.${Math.floor(s / 4) + 1}`;
    if (app.view === 'loops') app.gridStep(s);
    if (app.view === 'song') app.songStep(s, b);
    if (app.view === 'pads') app.padStep(s);
    else if (app.view !== 'mix') app.editorStep(s, b);
  },
  onLaunch() {
    if (app.view === 'loops') app.renderGrid();
    if (app.view === 'pads') return;
    if (app.view !== 'mix' && (session.tracks[app.sel.t].type !== 'inst' || app.edTab !== 'keys')) app.renderEditor();
  },
  onSongEnd() { if (!songLength(session.song)) toast('La canción está vacía: añade secciones o pinta loops'); app.stop(); },
  onCaptureStart() { app.renderEditor(); },
  onCaptured(t, cell, buf, bpm) {
    t.takes = (t.takes || 0) + 1;
    t.cells[cell] = { name: 'Toma ' + t.takes, buf, bpm };
    t.queued = cell;
    app.sel = { t: session.tracks.indexOf(t), s: cell };
    app.render();
    toast('Grabado · suena en el siguiente compás');
  },
});

app.play = () => {
  app.live.clearFlash();
  app.engine.play();
  session.tracks.forEach(t => { if (t.playing < 0 && t.queued !== null && t.queued >= 0) { t.playing = t.queued; t.queued = null; } });
  app.render();
};
app.stop = () => {
  app.live.releaseAll();
  app.live.clearFlash();
  app.engine.stop();
  session.tracks.forEach(t => { t.playing = -1; t.queued = null; t.pendingRec = null; });
  if (session.arrRec) { toast(`Arreglo grabado: ${session.arrRec.bar} compases en la canción`); session.arrRec = null; }
  $('#pos').textContent = session.mode === 'song' ? `${(session.songPos || 0) + 1}.1` : '1.1';
  app.songStopped && app.songStopped();
  app.render();
};
app.togglePlay = () => {
  app.engine.init();
  if (app.engine.isPlaying()) { app.stop(); return; }
  if (session.mode === 'song') {
    if (!songLength(session.song)) { toast('La canción está vacía: añade secciones o pinta loops'); return; }
    app.play(); return;
  }
  const anything = session.tracks.some(t => t.queued !== null && t.queued >= 0);
  if (anything) app.play(); else app.launchScene(app.view === 'pads' ? app.sel.s : 2);
};

const root = document.getElementById('desk');
mountLibrary(app, root);
mountGrid(app, $('#grid'));
setupSampler(app);
setupTools(app);
setupLaunchpad(app);
setupSongImport(app);
mountEditor(app, $('#edMain'), $('#edSide'));
setupLive(app);
mountSong(app, $('#songView'));
mountMixer(app, $('#mixView'));
mountProject(app);
$('#flashBtn').onclick = () => app.live.flashback();
addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === 'KeyR') { e.preventDefault(); app.live.flashback(); } });

/* ---- Vistas: Loops, Canción y Mezcla ---- */
app.setView = v => {
  const mode = v === 'mix' ? session.mode : v === 'song' ? 'song' : 'loops';
  if (v === 'pads') app.enterPads();
  if (mode !== session.mode && app.engine.isPlaying()) app.stop();
  session.mode = mode; app.view = v;
  $('.grid-wrap').hidden = v !== 'loops';
  $('#songView').hidden = v !== 'song';
  $('#mixView').hidden = v !== 'mix';
  $('#padView').hidden = v !== 'pads';
  $('.editor').hidden = v === 'mix' || v === 'pads';
  $$('#viewSeg button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); });
  if (!app.engine.isPlaying()) $('#pos').textContent = mode === 'song' ? `${(session.songPos || 0) + 1}.1` : '1.1';
  app.render();
};
$('#viewSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) app.setView(b.dataset.v); });

/* ---- Barra superior ---- */
$('#playBtn').onclick = () => app.togglePlay();
$('#stopBtn').onclick = () => app.stop();
$('#recBtn').onclick = () => {
  app.recording = !app.recording;
  $('#recBtn').classList.toggle('on', app.recording);
  $('#recBtn').setAttribute('aria-pressed', app.recording);
  app.renderEditor();
  if (app.recording) toast(session.tracks[app.sel.t].type === 'drums' ? 'Toca los pads (A S D F) mientras suena' : 'Toca mientras suena · se graba en el loop');
};
const bpmBox = $('#bpmBox');
const setBpm = v => { session.bpm = Math.min(200, Math.max(60, Math.round(v))); $('#bpm').textContent = session.bpm; };
app.setBpm = setBpm;
bpmBox.addEventListener('pointerdown', e => {
  const y0 = e.clientY, b0 = session.bpm;
  try { bpmBox.setPointerCapture(e.pointerId); } catch {}
  bpmBox.onpointermove = ev => setBpm(b0 + (y0 - ev.clientY) / 3);
  bpmBox.onpointerup = bpmBox.onpointercancel = () => { bpmBox.onpointermove = null; app.renderEditor(); };
});
bpmBox.addEventListener('keydown', e => {
  const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
  if (d) { e.preventDefault(); e.stopPropagation(); setBpm(session.bpm + d); }
});

function setTheme(t) {
  root.className = 'desk theme-' + t; document.body.className = 'desk-body theme-' + t;
  $$('#themeSeg button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  try { localStorage.setItem(THEME_KEY, t); } catch {}
}
$('#themeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { setTheme(b.dataset.t); app.renderLib(); app.render(); } });
let saved = 'dark'; try { saved = localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch {}
setTheme(saved);

/* ---- Manual ---- */
const help = $('#help');
const closeHelp = () => { help.hidden = true; $('#helpBtn').focus(); };
$('#helpBtn').onclick = () => {
  const src = 'manual.html?tema=' + (root.classList.contains('theme-light') ? 'light' : 'dark');
  if ($('#helpFrame').getAttribute('src') !== src) $('#helpFrame').src = src;
  help.hidden = false; $('#helpX').focus();
};
$('#helpX').onclick = closeHelp;
help.addEventListener('click', e => { if (e.target === help) closeHelp(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !help.hidden) closeHelp(); });

/* ---- Medidores ---- */
function meters() {
  if (app.engine.ctx) {
    const [l, r] = app.engine.outLevels();
    $('#mL').style.width = Math.min(100, Math.sqrt(l) * 100) + '%';
    $('#mR').style.width = Math.min(100, Math.sqrt(r) * 100) + '%';
    const pk = Math.max(l, r);
    if (app.view === 'mix' && $('#mixL')) { $('#mixL').style.height = Math.min(100, Math.sqrt(l) * 100) + '%'; $('#mixR').style.height = Math.min(100, Math.sqrt(r) * 100) + '%'; }
    $('#mDb').textContent = pk < .001 ? '−∞ dB' : (20 * Math.log10(pk)).toFixed(1).replace('-', '−') + ' dB';
    session.tracks.forEach(t => {
      if (t._lvl) t._lvl.style.width = Math.min(100, Math.sqrt(app.engine.level(t)) * 100) + '%';
      if (app.view === 'mix' && app.fxMeter && t === session.tracks[app.sel.t]) app.fxMeter();
      if (app.view === 'mix' && t._vm) t._vm.style.height = Math.min(100, Math.sqrt(app.engine.level(t)) * 100) + '%';
      if (t._inLvl) t._inLvl.style.width = Math.min(100, Math.sqrt(app.engine.inputLevel(t)) * 100) + '%';
    });
  }
  if (!document.hidden) requestAnimationFrame(meters);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(meters); });
requestAnimationFrame(meters);

let resizeT;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { app.renderLib(); app.render(); }, 150); });

// Los loops de audio de ejemplo se generan al arrancar para poder dibujar su onda.
Promise.all(session.tracks.flatMap(t => t.cells.filter(c => c && c.gen).map(async c => { c.buf = await app.engine.generateLoop(c.gen); })))
  .then(() => app.renderGrid());

app.renderLib(); app.render();
window.loopStudio = app;
app.toast = toast;
app.restoreLast();
