// Pestaña Mezcla: salida en dB, seis tiras con Pan, Reverb, fader, M, S y EQ.
import { CHANNELS, toggleMute, toggleSolo } from '../state.js';
import { gainToDb, formatDb } from '../music.js';
import { createKnob } from './knob.js';
import { createFader } from './fader.js';
import { openEqPanel } from './eq-panel.js';
import { ICON } from './icons.js';

const NAMES = { kick: 'Bombo', snare: 'Caja', hat: 'Hi-hat', perc: 'Perc', bass: 'Bajo', synth: 'Synth' };

export function mountMix(section, store, engine) {
  const p0 = store.get();
  section.innerHTML = `
    <div class="head"><div class="title">Mezcla<small>6 pistas</small></div>
      <div class="round-group"><button class="rbtn" data-act="menu" aria-label="Menú del proyecto">${ICON.menu}</button></div></div>
    <div class="hero"><div class="big-wrap"><div class="big" data-out>−∞</div><div class="unit">dB<b>Salida</b></div></div></div>
    <div class="strips">${CHANNELS.map(ch => `<div class="strip" data-ch="${ch}" style="--c:var(--${ch})">
      <div data-k></div><div class="db" data-db></div><div data-f></div>
      <button class="mini" data-mute="${ch}" aria-label="Silenciar ${NAMES[ch]}">M</button>
      <button class="mini" data-solo="${ch}" aria-label="Solo ${NAMES[ch]}">S</button>
      <button class="mini" data-eq="${ch}" aria-label="Ecualizador de ${NAMES[ch]}">EQ</button>
      <div class="nm">${NAMES[ch]}</div></div>`).join('')}</div>
    <p class="hint">Gira los mandos arrastrando arriba o abajo; doble toque para volver al valor inicial. EQ abre la curva de sonido de cada pista.</p>`;

  for (const ch of CHANNELS) {
    const strip = section.querySelector(`[data-ch="${ch}"]`), c = `var(--${ch})`;
    strip.querySelector('[data-k]').append(
      createKnob({ path: `mix.${ch}.pan`, label: 'Pan', def: p0.mix[ch].pan, bipolar: true, color: c }, store),
      createKnob({ path: `mix.${ch}.rev`, label: 'Reverb', def: p0.mix[ch].rev, color: c }, store));
    strip.querySelector('[data-k]').style.cssText = 'display:flex;flex-direction:column;gap:8px';
    strip.querySelector('[data-f]').replaceWith(createFader(ch, store, engine));
  }

  function render(p) {
    for (const ch of CHANNELS) {
      const strip = section.querySelector(`[data-ch="${ch}"]`);
      strip.querySelector('[data-db]').textContent = formatDb(gainToDb(p.mix[ch].vol));
      strip.querySelector('[data-mute]').classList.toggle('m-on', p.mix[ch].mute);
      strip.querySelector('[data-solo]').classList.toggle('s-on', p.mix[ch].solo);
    }
  }
  store.subscribe(render);
  render(p0);

  const out = section.querySelector('[data-out]');
  let peak = 0;
  setInterval(() => {
    if (!section.classList.contains('on')) return;
    const v = engine.isPlaying() ? engine.level('master') : 0;
    peak = Math.max(v, peak * .9);
    out.textContent = formatDb(gainToDb(peak));
  }, 120);

  section.addEventListener('click', e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.mute) store.update(p => toggleMute(p, t.dataset.mute), 'mix');
    else if (t.dataset.solo) store.update(p => toggleSolo(p, t.dataset.solo), 'mix');
    else if (t.dataset.eq) openEqPanel(section.closest('.screen'), t.dataset.eq, store);
  });
}
