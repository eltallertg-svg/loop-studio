// Pestaña Patrón: BPM y swing, patrones A–D, batería en 2×8, bajo y synth en cuadrícula de notas, mandos.
import { DRUMS, PATTERN_IDS, toggleStep, setNote, setBpm, queuePattern, commitQueuedPattern, toggleMute, toggleSolo } from '../state.js';
import { BASS_ROWS, SYNTH_ROWS } from '../music.js';
import { createKnob } from './knob.js';
import { ICON } from './icons.js';

const DRUM_INFO = { kick: ['Bombo', 'var(--kick)'], snare: ['Caja', 'var(--snare)'], hat: ['Hi-hat', 'var(--hat)'], perc: ['Percusión', 'var(--perc)'] };
const TRACKS = [['drums', 'Batería', 'var(--kick)'], ['bass', 'Bajo', 'var(--bass)'], ['synth', 'Synth', 'var(--synth)'], ['audio', 'Audio', 'var(--blue)']];

export function mountPattern(section, store, engine) {
  const p0 = store.get();
  section.innerHTML = `
    <div class="head"><div class="title" data-name>${p0.name}<small data-patlabel></small></div>
      <div class="round-group"><button class="rbtn rec" disabled aria-label="Grabar, disponible en la fase 7"><span class="dot"></span></button>
      <button class="rbtn" data-act="menu" aria-label="Menú del proyecto">${ICON.menu}</button></div></div>
    <div class="hero"><div class="big-wrap"><div class="big drag" data-bpm role="slider" aria-label="Tempo" tabindex="0"></div><div class="unit">bpm<b>4/4</b></div></div>
      <div class="hero-r"><div data-swing></div><div><div class="stepper"><button data-bpm-step="-1" aria-label="Bajar tempo">−</button><button data-bpm-step="1" aria-label="Subir tempo">+</button></div>
      <div class="beats"><i></i><i></i><i></i><i></i></div></div></div></div>
    <div class="pills" role="group" aria-label="Patrones">${PATTERN_IDS.map(id => `<button class="pill sq" data-pat="${id}">${id}</button>`).join('')}</div>
    <div class="pills" role="group" aria-label="Pistas">${TRACKS.map(([id, n, c], i) => `<button class="pill${i ? '' : ' on'}" data-track="${id}"><span class="sw" style="background:${c}"></span>${n}</button>`).join('')}</div>
    <div class="pane" data-pane="drums"><div class="card grid-card">${DRUMS.map(d => `
      <div class="inst" data-inst="${d}" style="--c:${DRUM_INFO[d][1]}">
        <div class="inst-head"><div class="inst-name"><span class="sw" style="background:${DRUM_INFO[d][1]}"></span>${DRUM_INFO[d][0]}</div>
          <div class="inst-mini"><button class="mini${d === 'kick' ? ' k-on' : ''}" data-knobs aria-label="Ajustes de sonido de ${DRUM_INFO[d][0]}" aria-expanded="${d === 'kick'}">${ICON.knob}</button>
          <button class="mini" data-mute="${d}" aria-label="Silenciar ${DRUM_INFO[d][0]}">M</button><button class="mini" data-solo="${d}" aria-label="Solo ${DRUM_INFO[d][0]}">S</button></div></div>
        <div class="knobs"${d === 'kick' ? '' : ' hidden'}></div>
        ${[0, 8].map(o => `<div class="grid">${Array.from({ length: 8 }, (_, i) => `<button class="step${(o + i) % 4 === 0 ? ' beat' : ''}" data-step="${o + i}" aria-label="${DRUM_INFO[d][0]}, paso ${o + i + 1}"></button>`).join('')}</div>`).join('')}
      </div>`).join('')}</div></div>
    ${['bass', 'synth'].map(t => `<div class="pane" data-pane="${t}" hidden>
      <div class="knobs" data-knobrow="${t}"></div>
      <div class="card" style="--c:var(--${t})"><div class="notes">${(t === 'bass' ? BASS_ROWS : SYNTH_ROWS).map((r, ri) => `<div class="lbl">${r.name}</div>${Array.from({ length: 16 }, (_, i) => `<button class="n${i % 4 === 0 ? ' beat' : ''}" data-note="${t}" data-row="${ri}" data-step="${i}" aria-label="${r.name}, paso ${i + 1}"></button>`).join('')}`).join('')}</div></div>
      <p class="hint">${t === 'bass' ? 'Escala de La menor: cualquier nota que toques encaja. Una nota por paso.' : 'Mismo sistema que el bajo, una octava más arriba y con sonido de sintetizador.'}</p></div>`).join('')}
    <div class="pane" data-pane="audio" hidden><div class="empty"><b>Importar audio llega en la fase 5.</b>Podrás traer archivos WAV o MP3 y verlos con su forma de onda.</div></div>`;

  // Mandos
  section.querySelector('[data-swing]').append(createKnob({ path: 'swing', label: 'Swing', def: 0, color: 'var(--amber)' }, store));
  for (const d of DRUMS) {
    const row = section.querySelector(`[data-inst="${d}"] .knobs`), c = DRUM_INFO[d][1];
    row.append(
      createKnob({ path: `sound.${d}.tune`, label: 'Afinar', def: .5, bipolar: true, color: c }, store),
      createKnob({ path: `sound.${d}.decay`, label: 'Caída', def: .5, color: c }, store),
      createKnob({ path: `sound.${d}.tone`, label: 'Tono', def: 1, color: c }, store),
      createKnob({ path: `mix.${d}.rev`, label: 'Reverb', def: p0.mix[d].rev, color: c }, store));
  }
  for (const t of ['bass', 'synth']) {
    const c = `var(--${t})`, s = p0.sound[t];
    section.querySelector(`[data-knobrow="${t}"]`).append(
      createKnob({ path: `sound.${t}.cut`, label: 'Filtro', def: s.cut, color: c }, store),
      createKnob({ path: `sound.${t}.res`, label: 'Resonancia', def: s.res, color: c }, store),
      createKnob({ path: `sound.${t}.decay`, label: 'Caída', def: .5, color: c }, store),
      createKnob({ path: `mix.${t}.rev`, label: 'Reverb', def: p0.mix[t].rev, color: c }, store));
  }

  const bpmEl = section.querySelector('[data-bpm]');
  function render(p) {
    const P = p.patterns[p.current];
    bpmEl.textContent = p.bpm;
    bpmEl.setAttribute('aria-valuenow', p.bpm);
    section.querySelector('[data-patlabel]').textContent = `Patrón ${p.current} de 4`;
    section.querySelectorAll('[data-pat]').forEach(b => {
      b.classList.toggle('on', b.dataset.pat === p.current);
      b.classList.toggle('queued', b.dataset.pat === p.queued);
    });
    for (const d of DRUMS) {
      section.querySelectorAll(`[data-inst="${d}"] .step`).forEach(b => b.classList.toggle('on', P.drums[d][+b.dataset.step]));
    }
    section.querySelectorAll('.n').forEach(b => b.classList.toggle('on', P[b.dataset.note][+b.dataset.step] === +b.dataset.row));
    section.querySelectorAll('[data-mute]').forEach(b => b.classList.toggle('m-on', p.mix[b.dataset.mute].mute));
    section.querySelectorAll('[data-solo]').forEach(b => b.classList.toggle('s-on', p.mix[b.dataset.solo].solo));
  }
  store.subscribe((p, tag) => { if (tag !== 'param') render(p); });
  render(p0);

  // Cabezal
  let lastStep = -1;
  engine.onStep(s => {
    if (lastStep >= 0) section.querySelectorAll(`[data-step="${lastStep}"]`).forEach(b => b.classList.remove('ph'));
    if (s >= 0) section.querySelectorAll(`[data-step="${s}"]`).forEach(b => b.classList.add('ph'));
    section.querySelectorAll('.beats i').forEach((b, i) => b.classList.toggle('on', s >= 0 && Math.floor(s / 4) === i));
    lastStep = s;
  });

  section.addEventListener('click', e => {
    const t = e.target.closest('button');
    if (!t) return;
    const inst = t.closest('[data-inst]')?.dataset.inst;
    if (t.classList.contains('step') && inst) {
      store.update(p => toggleStep(p, inst, +t.dataset.step), 'steps');
      if (!engine.isPlaying() && t.classList.contains('on')) engine.preview(inst);
    } else if (t.dataset.note) {
      const row = +t.dataset.row;
      store.update(p => setNote(p, t.dataset.note, +t.dataset.step, row), 'steps');
      if (!engine.isPlaying() && t.classList.contains('on')) engine.preview(t.dataset.note, row);
    } else if (t.dataset.pat) {
      store.update(p => { queuePattern(p, t.dataset.pat); if (!engine.isPlaying()) commitQueuedPattern(p); }, 'pattern');
    } else if (t.dataset.track) {
      section.querySelectorAll('[data-track]').forEach(b => b.classList.toggle('on', b === t));
      section.querySelectorAll('.pane').forEach(pn => { pn.hidden = pn.dataset.pane !== t.dataset.track; });
    } else if (t.hasAttribute('data-knobs')) {
      const row = t.closest('.inst').querySelector('.knobs');
      row.hidden = !row.hidden;
      t.classList.toggle('k-on', !row.hidden);
      t.setAttribute('aria-expanded', String(!row.hidden));
    } else if (t.dataset.mute) store.update(p => toggleMute(p, t.dataset.mute), 'mix');
    else if (t.dataset.solo) store.update(p => toggleSolo(p, t.dataset.solo), 'mix');
    else if (t.dataset.bpmStep) store.update(p => setBpm(p, p.bpm + +t.dataset.bpmStep), 'bpm');
  });

  // BPM arrastrando el número (3 px por BPM) y con flechas
  let bd = null;
  bpmEl.addEventListener('pointerdown', e => { bd = { y: e.clientY, start: store.get().bpm }; try { bpmEl.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }; });
  bpmEl.addEventListener('pointermove', e => { if (bd) store.update(p => setBpm(p, bd.start + (bd.y - e.clientY) / 3), 'bpm'); });
  bpmEl.addEventListener('pointerup', () => { bd = null; });
  bpmEl.addEventListener('pointercancel', () => { bd = null; });
  bpmEl.addEventListener('keydown', e => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); store.update(p => setBpm(p, p.bpm + d), 'bpm'); }
  });
}
