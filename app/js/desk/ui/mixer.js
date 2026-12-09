// Vista Mezcla: una tira de canal por pista (reverb, panorama, fader con medidor, M/S) y la salida general.
import { trackName, trackIcon } from '../model.js';
import { $, cssv, esc, icon, bindKnob, bindVSlider } from './controls.js';

export function mountMixer(app, view) {
  const { session, engine } = app;

  app.renderMixer = () => {
    view.innerHTML = '<div class="mix"></div>';
    const mix = $('.mix', view);
    session.tracks.forEach((t, ti) => {
      const col = cssv(t.c), s = document.createElement('div');
      s.className = 'strip' + (app.sel.t === ti ? ' cur' : '');
      s.style.setProperty('--c', col);
      s.innerHTML = `
        <div class="s-top"><span class="ic" style="background:color-mix(in srgb,${col} 18%,transparent);color:${col}">${icon[trackIcon(t)]}</span></div>
        <div class="s-kn"><svg class="knob" viewBox="0 0 34 34" aria-label="Reverb de ${esc(trackName(t))}"></svg><span>Reverb</span></div>
        <div class="s-kn"><svg class="knob" viewBox="0 0 34 34" aria-label="Panorama de ${esc(trackName(t))}"></svg><span class="pan-l">C</span></div>
        <div class="s-fd"><div class="vf" aria-label="Volumen de ${esc(trackName(t))}"><span class="track"></span><span class="fill"></span><span class="thumb"></span></div><div class="vm"><i></i></div></div>
        <div class="db"></div>
        <div class="s-ms"><button class="ms mute${t.mute ? ' on' : ''}" aria-pressed="${t.mute}" title="Silenciar">M</button><button class="ms solo${t.solo ? ' on' : ''}" aria-pressed="${t.solo}" title="Solo">S</button></div>
        <button class="s-name" title="${esc(trackName(t))}"><i style="background:${col}"></i>${esc(trackName(t))}</button>`;
      const [rev, pan] = s.querySelectorAll('svg.knob'), panL = s.querySelector('.pan-l');
      bindKnob(rev, { get: () => t.sound.rev ?? 0, set: v => { t.sound.rev = v; engine.applyMix(); }, col, def: .2 });
      bindKnob(pan, {
        get: () => (t.pan + 1) / 2, set: v => { t.pan = v * 2 - 1; engine.applyMix(); }, col, bipolar: true,
        onLabel: v => { const p = Math.round((v * 2 - 1) * 100); panL.textContent = Math.abs(p) < 2 ? 'C' : (p < 0 ? 'I ' : 'D ') + Math.abs(p); },
      });
      bindVSlider(s.querySelector('.vf'), s.querySelector('.db'), () => t.vol, v => { t.vol = v; engine.applyMix(); });
      s.querySelector('.mute').onclick = () => { t.mute = !t.mute; engine.applyMix(); app.renderMixer(); };
      s.querySelector('.solo').onclick = () => { t.solo = !t.solo; engine.applyMix(); app.renderMixer(); };
      s.querySelector('.s-name').onclick = () => { app.sel = { t: ti, s: app.sel.t === ti ? app.sel.s : Math.max(0, t.cells.findIndex(Boolean)) }; app.renderMixer(); };
      t._vm = s.querySelector('.vm i');
      mix.appendChild(s);
    });

    const m = document.createElement('div');
    m.className = 'strip master';
    m.innerHTML = `<div class="s-top"><b>SALIDA</b></div><div class="s-fill"></div>
      <div class="s-fd"><div class="vf" aria-label="Volumen general"><span class="track"></span><span class="fill"></span><span class="thumb"></span></div><div class="vm two"><span><i id="mixL"></i></span><span><i id="mixR"></i></span></div></div>
      <div class="db"></div><div class="s-ms"></div><div class="s-name"><i></i>Master</div>`;
    bindVSlider(m.querySelector('.vf'), m.querySelector('.db'), () => session.master ?? .7, v => { session.master = v; engine.applyMix(); }, .7);
    mix.appendChild(m);
  };
}
