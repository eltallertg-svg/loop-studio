// Tocar en vivo: teclado en pantalla, teclado del ordenador, pads y MIDI (Web MIDI o el puente de la app de Mac).
// Con ● activado y sonando, lo que se toca se guarda en el loop que suena (o en la casilla elegida).
import { DRUM_LANES, emptyLoop, recordNote } from '../model.js';
import { stepAt } from '../music.js';
import { $$, toast } from './controls.js';
import { TYPE_KEYS } from './editor.js';

const PAD_KEYS = { KeyA: 'kick', KeyS: 'snare', KeyD: 'hat', KeyF: 'perc' };
const GM_DRUMS = { 35: 'kick', 36: 'kick', 37: 'perc', 38: 'snare', 39: 'perc', 40: 'snare', 42: 'hat', 44: 'hat', 46: 'hat' };

export function setupLive(app) {
  const { session, engine } = app;
  const held = new Map();
  const midi = { state: 'off', name: '', native: false };

  /** Loop donde grabar: el que suena en la pista, o la casilla elegida (se crea si está vacía). */
  function recTarget(t) {
    if (!(app.recording && engine.isPlaying())) return null;
    if (t.playing < 0) {
      const ti = session.tracks.indexOf(t), s = app.sel.t === ti ? app.sel.s : 0;
      if (!t.cells[s]) t.cells[s] = { ...emptyLoop(t.type), name: 'Grabación' };
      t.playing = s; t.queued = null;
      app.renderGrid();
    }
    return t.cells[t.playing];
  }

  function noteOn(t, m) {
    const key = t.id + ':' + m;
    if (held.has(key)) return;
    const voice = engine.noteOn(t, m), cell = recTarget(t);
    held.set(key, { t, m, voice, cell, from: cell ? engine.posSteps() : 0 });
    light(m, true);
  }
  function noteOff(t, m) {
    const key = t.id + ':' + m, h = held.get(key);
    if (!h) return;
    held.delete(key);
    h.voice.off(); light(m, false);
    if (h.cell) {
      recordNote(h.cell, h.from, engine.posSteps(), m);
      app.redrawClips(t);
      if (session.tracks[app.sel.t] === t && app.edTab === 'notes') app.paintRoll();
    }
  }
  function releaseAll() { [...held.values()].forEach(h => noteOff(h.t, h.m)); }
  function light(m, on) { $$(`.kbd [data-m="${m}"]`).forEach(k => k.classList.toggle('down', on)); }
  function relight() { held.forEach(h => { if (h.t === session.tracks[app.sel.t]) light(h.m, true); }); }

  function hitPad(lane) {
    const sel = session.tracks[app.sel.t];
    const t = sel.type === 'drums' ? sel : session.tracks.find(x => x.type === 'drums');
    if (!t) return;
    engine.hit(t, lane);
    $$(`.pad[data-k="${lane}"]`).forEach(p => { p.classList.add('hit'); setTimeout(() => p.classList.remove('hit'), 110); });
    const cell = recTarget(t);
    if (cell) {
      cell.lanes[lane][stepAt(engine.posSteps())] = 1;
      app.redrawClips(t);
      if (sel === t && app.sel.s === t.playing) app.renderEditor();
    }
  }

  /* ---- MIDI ---- */
  function onMidi([st, d1, d2]) {
    const cmd = st & 0xf0, on = cmd === 0x90 && d2 > 0, off = cmd === 0x80 || (cmd === 0x90 && d2 === 0);
    const sel = session.tracks[app.sel.t];
    if (sel.type === 'drums') { if (on && GM_DRUMS[d1]) hitPad(GM_DRUMS[d1]); return; }
    const t = sel.type === 'inst' ? sel : session.tracks.find(x => x.type === 'inst');
    if (!t) return;
    if (on) noteOn(t, d1); else if (off) noteOff(t, d1);
  }
  // Puente de la app de Mac (CoreMIDI): la app nativa llama a estas funciones.
  window.loopStudioMidi = bytes => { engine.init(); onMidi(bytes); };
  window.loopStudioMidiDevices = names => {
    midi.native = true; midi.state = names.length ? 'on' : 'none'; midi.name = names.join(', ');
    if (session.tracks[app.sel.t].type === 'inst') app.renderEditor();
  };
  async function connectMidi() {
    if (!navigator.requestMIDIAccess) { toast('Este navegador no admite MIDI · usa la app de Mac o Chrome'); return; }
    try {
      const acc = await navigator.requestMIDIAccess();
      const hook = () => {
        const names = [];
        acc.inputs.forEach(inp => { names.push(inp.name); inp.onmidimessage = e => onMidi(e.data); });
        midi.state = names.length ? 'on' : 'none'; midi.name = names.join(', ');
        app.renderEditor();
      };
      hook(); acc.onstatechange = hook;
    } catch { toast('Sin permiso para usar MIDI'); }
  }

  /* ---- Teclado del ordenador ---- */
  const typing = e => e.target.closest && e.target.closest('input, textarea, [contenteditable]');
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || !document.getElementById('help')?.hidden) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) app.togglePlay(); return; }
    if (e.repeat) return;
    const t = session.tracks[app.sel.t];
    if (t.type === 'inst') {
      const i = TYPE_KEYS.indexOf(e.code);
      if (i >= 0) { e.preventDefault(); noteOn(t, t.oct + i); return; }
      if (e.code === 'KeyZ' || e.code === 'KeyX') {
        releaseAll();
        t.oct = Math.min(96, Math.max(12, t.oct + (e.code === 'KeyX' ? 12 : -12)));
        if (app.edTab === 'keys') app.renderEditor();
        toast('Octava ' + (Math.floor(t.oct / 12) - 1));
      }
      return;
    }
    if (PAD_KEYS[e.code]) hitPad(PAD_KEYS[e.code]);
  });
  addEventListener('keyup', e => {
    const t = session.tracks[app.sel.t]; if (t.type !== 'inst') return;
    const i = TYPE_KEYS.indexOf(e.code);
    if (i >= 0) held.forEach(h => { if (h.t === t && h.m === t.oct + i) noteOff(h.t, h.m); });
  });
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  app.live = { noteOn, noteOff, releaseAll, relight, hitPad, connectMidi, midi, lanes: DRUM_LANES };
}
