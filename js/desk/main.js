// Arranque de la versión de escritorio.
import { createSession } from './model.js';
import { createEngine } from './audio/engine.js';
import { mountLibrary } from './ui/library.js';
import { mountGrid } from './ui/grid.js';
import { mountEditor } from './ui/editor.js';
import { setupLive } from './ui/live.js';
import { $, $$, toast } from './ui/controls.js';

const THEME_KEY = 'loopstudio.theme';
const session = createSession();

const app = {
  session, sel: { t: 3, s: 2 }, edTab: 'keys', libTab: 'inst', recording: false, drag: null,
  render() { app.renderGrid(); app.renderEditor(); },
};

app.engine = createEngine(session, {
  onStep(s) {
    const pos = app.engine.posSteps();
    $('#pos').textContent = `${Math.floor(Math.max(0, pos) / 16) + 1}.${Math.floor(s / 4) + 1}`;
    app.gridStep(s); app.editorStep(s);
  },
  onLaunch() { app.renderGrid(); if (session.tracks[app.sel.t].type !== 'inst' || app.edTab !== 'keys') app.renderEditor(); },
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
  app.engine.play();
  session.tracks.forEach(t => { if (t.playing < 0 && t.queued !== null && t.queued >= 0) { t.playing = t.queued; t.queued = null; } });
  app.render();
};
app.stop = () => {
  app.live.releaseAll();
  app.engine.stop();
  session.tracks.forEach(t => { t.playing = -1; t.queued = null; t.pendingRec = null; });
  $('#pos').textContent = '1.1';
  app.render();
};
app.togglePlay = () => {
  app.engine.init();
  if (app.engine.isPlaying()) { app.stop(); return; }
  const anything = session.tracks.some(t => t.queued !== null && t.queued >= 0);
  if (anything) app.play(); else app.launchScene(2);
};

const root = document.getElementById('desk');
mountLibrary(app, root);
mountGrid(app, $('#grid'));
mountEditor(app, $('#edMain'), $('#edSide'));
setupLive(app);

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
    $('#mDb').textContent = pk < .001 ? '−∞ dB' : (20 * Math.log10(pk)).toFixed(1).replace('-', '−') + ' dB';
    session.tracks.forEach(t => {
      if (t._lvl) t._lvl.style.width = Math.min(100, Math.sqrt(app.engine.level(t)) * 100) + '%';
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
