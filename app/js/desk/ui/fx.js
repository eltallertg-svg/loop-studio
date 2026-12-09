// Panel de efectos (vista Mezcla): ecualizador, saturación, compresor y espacio de la pista elegida,
// o el asistente de mastering si está elegida la salida.
import { trackName } from '../model.js';
import { eqDb, EQ_BANDS, SAT_STYLES, delayTime, computeMastering, MASTER_STYLES } from '../fx.js';
import { $, $$, cssv, esc, toast, bindKnob } from './controls.js';

const FREQS = Array.from({ length: 160 }, (_, i) => 20 * 1000 ** (i / 159));

export const fxActive = t => ({
  eq: t.fx.eq.on && EQ_BANDS.some(([k]) => Math.abs(t.fx.eq[k] - .5) > .01),
  sat: t.fx.sat.on, comp: t.fx.comp.on, dly: t.fx.delay > .01,
});

export function mountFx(app, panelOf) {
  const { session, engine } = app;
  const fmtDb = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' dB';
  const toggle = (id, on, label) => `<button class="sw${on ? ' on' : ''}" id="${id}" role="switch" aria-checked="${on}" aria-label="${label}"><i></i></button>`;

  function drawCurve(cv, gains, col) {
    engine.init();
    const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    g.strokeStyle = cssv('--line'); g.lineWidth = 1;
    [100, 1000, 10000].forEach(f => { const x = Math.log(f / 20) / Math.log(1000) * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); });
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    g.fillStyle = cssv('--faint'); g.font = '600 9px Urbanist, sans-serif';
    [['100', 100], ['1k', 1000], ['10k', 10000]].forEach(([l, f]) => g.fillText(l, Math.log(f / 20) / Math.log(1000) * w + 3, h - 4));
    const r = engine.eqResponse(gains, FREQS); if (!r) return;
    const y = db => h / 2 - db / 15 * (h / 2 - 6);
    g.beginPath(); r.forEach((db, i) => { const x = i / (r.length - 1) * w; i ? g.lineTo(x, y(db)) : g.moveTo(x, y(db)); });
    g.strokeStyle = col; g.lineWidth = 2; g.stroke();
    g.lineTo(w, h / 2); g.lineTo(0, h / 2); g.closePath(); g.fillStyle = col; g.globalAlpha = .14; g.fill(); g.globalAlpha = 1;
  }

  function knob(svg, o) { bindKnob(svg, o); }

  app.renderFx = () => {
    const panel = panelOf(); if (!panel) return;
    if (app.mixMaster) return renderMaster(panel);
    const t = session.tracks[app.sel.t], fx = t.fx, col = cssv(t.c);
    panel.style.setProperty('--c', col);
    const gains = () => Object.fromEntries(EQ_BANDS.map(([k]) => [k, fx.eq.on ? eqDb(fx.eq[k]) : 0]));
    panel.innerHTML = `<div class="fx-h"><span class="chip" style="background:${col}"></span><h3>Efectos · ${esc(trackName(t))}</h3><small>Elige otra pista haciendo clic en su nombre, o «Salida» para el mastering</small></div>
      <div class="fx-cards">
        <section class="fx-card${fx.eq.on ? '' : ' off'}"><header><b>Ecualizador</b>${toggle('eqOn', fx.eq.on, 'Ecualizador')}</header>
          <canvas class="curve"></canvas>
          <div class="fx-knobs">${EQ_BANDS.map(([k, l]) => `<div class="kb"><svg class="knob" viewBox="0 0 40 40" data-k="${k}" aria-label="${l}"></svg><span>${l}</span><em></em></div>`).join('')}</div></section>
        <section class="fx-card${fx.sat.on ? '' : ' off'}"><header><b>Saturación</b>${toggle('satOn', fx.sat.on, 'Saturación')}</header>
          <p class="fx-d">Calor y cuerpo, como pasar el sonido por un equipo analógico.</p>
          <div class="chips">${SAT_STYLES.map(([id, l]) => `<button class="chip2${fx.sat.style === id ? ' on' : ''}" data-s="${id}">${l}</button>`).join('')}</div>
          <div class="fx-knobs"><div class="kb"><svg class="knob" viewBox="0 0 40 40" id="satK" aria-label="Intensidad de saturación"></svg><span>Intensidad</span><em></em></div></div></section>
        <section class="fx-card${fx.comp.on ? '' : ' off'}"><header><b>Compresor</b>${toggle('compOn', fx.comp.on, 'Compresor')}</header>
          <p class="fx-d">Iguala lo fuerte y lo flojo para que la pista suene más pegada y constante.</p>
          <div class="fx-knobs"><div class="kb"><svg class="knob" viewBox="0 0 40 40" id="compK" aria-label="Cantidad de compresión"></svg><span>Cantidad</span><em></em></div>
          <div class="gr"><span>Reducción</span><div class="grm"><i id="grBar"></i></div><em id="grDb">0 dB</em></div></div></section>
        <section class="fx-card"><header><b>Espacio</b></header>
          <p class="fx-d">Reverb de sala y eco a tempo (corchea con puntillo, ${Math.round(delayTime(session.bpm) * 1000)} ms).</p>
          <div class="fx-knobs"><div class="kb"><svg class="knob" viewBox="0 0 40 40" id="revK" aria-label="Reverb"></svg><span>Reverb</span><em></em></div>
          <div class="kb"><svg class="knob" viewBox="0 0 40 40" id="dlyK" aria-label="Eco"></svg><span>Eco</span><em></em></div></div></section>
      </div>`;
    const cv = $('.curve', panel), redraw = () => drawCurve(cv, gains(), col);
    const upd = () => { engine.applyMix(); app.updateBadges(); };
    $$('.fx-knobs svg[data-k]', panel).forEach(svg => {
      const k = svg.dataset.k, em = svg.parentElement.querySelector('em');
      knob(svg, { get: () => fx.eq[k], set: v => { fx.eq[k] = v; upd(); redraw(); }, col, bipolar: true, onLabel: v => { em.textContent = fmtDb(eqDb(v)); } });
    });
    const pct = em => v => { em.textContent = Math.round(v * 100) + '%'; };
    knob($('#satK', panel), { get: () => fx.sat.drive, set: v => { fx.sat.drive = v; upd(); }, col, def: .4, onLabel: pct($('#satK', panel).parentElement.querySelector('em')) });
    knob($('#compK', panel), { get: () => fx.comp.amount, set: v => { fx.comp.amount = v; upd(); }, col, def: .4, onLabel: pct($('#compK', panel).parentElement.querySelector('em')) });
    knob($('#revK', panel), { get: () => t.sound.rev ?? 0, set: v => { t.sound.rev = v; upd(); }, col, def: .2, onLabel: pct($('#revK', panel).parentElement.querySelector('em')) });
    knob($('#dlyK', panel), { get: () => fx.delay, set: v => { fx.delay = v; upd(); }, col, def: 0, onLabel: pct($('#dlyK', panel).parentElement.querySelector('em')) });
    const sw = (id, obj) => { $('#' + id, panel).onclick = () => { obj.on = !obj.on; upd(); app.renderFx(); }; };
    sw('eqOn', fx.eq); sw('satOn', fx.sat); sw('compOn', fx.comp);
    $$('.chip2[data-s]', panel).forEach(b => b.onclick = () => { fx.sat.style = b.dataset.s; if (!fx.sat.on) fx.sat.on = true; upd(); app.renderFx(); });
    requestAnimationFrame(redraw);
  };

  /* ---- Asistente de mastering ---- */
  function renderMaster(panel) {
    const m = session.mastering ??= { on: false, style: 'equilibrado', strength: .8, analysis: null, result: null };
    const col = cssv('--amber'), r = m.result;
    panel.style.setProperty('--c', col);
    panel.innerHTML = `<div class="fx-h"><span class="chip" style="background:${col}"></span><h3>Asistente de mastering</h3><small>Escucha la mezcla y la deja equilibrada y con buen volumen, lista para compartir</small></div>
      <div class="fx-cards master-cards">
        <section class="fx-card"><header><b>1 · Estilo</b></header>
          <div class="styles">${Object.entries(MASTER_STYLES).map(([id, s]) => `<button class="chip2${m.style === id ? ' on' : ''}" data-st="${id}">${s.name}</button>`).join('')}</div>
          <p class="fx-d">${{ calido: 'Graves redondos y agudos suaves.', equilibrado: 'Natural, sin exagerar nada.', brillante: 'Más aire y claridad arriba.', potente: 'Graves llenos y más volumen.' }[m.style]}</p></section>
        <section class="fx-card"><header><b>2 · Analizar</b></header>
          <p class="fx-d">Pon a sonar la parte más fuerte de la canción. El asistente la escucha 6 segundos.</p>
          <button class="recbig an" id="anBtn"${m.busy ? ' disabled' : ''}>${m.busy ? 'Escuchando…' : m.analysis ? 'Volver a analizar' : 'Analizar y aplicar'}</button>
          <div class="anp"${m.busy ? '' : ' hidden'}><i></i></div></section>
        <section class="fx-card${m.on ? '' : ' off'}"><header><b>3 · Resultado</b>${r ? toggle('mOn', m.on, 'Mastering') : ''}</header>
          ${r ? `<canvas class="curve"></canvas>
            <div class="mres"><span>Graves <b>${fmtDb(r.low)}</b></span><span>Medios <b>${fmtDb(r.mid)}</b></span><span>Agudos <b>${fmtDb(r.high)}</b></span><span>Volumen <b>${fmtDb(r.gain)}</b></span></div>
            <div class="fx-knobs"><div class="kb"><svg class="knob" viewBox="0 0 40 40" id="strK" aria-label="Intensidad del mastering"></svg><span>Intensidad</span><em></em></div>
            <p class="fx-d ab">Apaga y enciende el interruptor mientras suena para comparar.</p></div>`
            : '<p class="fx-d">Aún sin analizar. Pulsa «Analizar y aplicar».</p>'}</section>
      </div>`;
    const recompute = () => { if (m.analysis) m.result = computeMastering(m.analysis, m.style, m.strength); engine.applyMastering(); };
    $$('[data-st]', panel).forEach(b => b.onclick = () => { m.style = b.dataset.st; recompute(); renderMaster(panel); });
    $('#anBtn', panel).onclick = async () => {
      if (m.busy) return;
      if (!engine.isPlaying()) app.togglePlay();
      if (!engine.isPlaying()) return;
      m.busy = true; app.renderFx();
      const wasOn = m.on; m.on = false; engine.applyMastering();
      const an = await engine.analyseMix(6, p => { const i = document.querySelector('#fxPanel .anp i'); if (i) i.style.width = p * 100 + '%'; });
      m.busy = false;
      if (an.rms < -45) { m.on = wasOn; engine.applyMastering(); toast('No suena casi nada: pon la música y vuelve a analizar'); app.renderFx(); return; }
      m.analysis = an; m.on = true; recompute();
      toast('Mastering aplicado'); app.renderFx(); app.updateBadges();
    };
    if (r) {
      $('#mOn', panel).onclick = () => { m.on = !m.on; engine.applyMastering(); renderMaster(panel); app.updateBadges(); };
      const em = $('#strK', panel).parentElement.querySelector('em');
      bindKnob($('#strK', panel), { get: () => m.strength, set: v => { m.strength = v; recompute(); const c = $('.curve', panel); drawCurve(c, m.on ? m.result : { low: 0, mid: 0, high: 0 }, col); $$('.mres b', panel).forEach((b, i) => { b.textContent = fmtDb(m.result[['low', 'mid', 'high', 'gain'][i]]); }); }, col, def: .8, onLabel: v => { em.textContent = Math.round(v * 100) + '%'; } });
      requestAnimationFrame(() => drawCurve($('.curve', panel), m.on ? r : { low: 0, mid: 0, high: 0 }, col));
    }
  }

  /** Medidor de reducción del compresor (se llama en cada fotograma). */
  app.fxMeter = () => {
    const bar = document.getElementById('grBar'); if (!bar || app.mixMaster) return;
    const red = engine.reduction(session.tracks[app.sel.t]);
    bar.style.width = Math.min(100, -red / 20 * 100) + '%';
    document.getElementById('grDb').textContent = (red < -.05 ? '−' + (-red).toFixed(1) : '0') + ' dB';
  };
}
