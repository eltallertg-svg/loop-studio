// Panel de ecualizador con curva: tres asas (graves, medios, agudos) que se arrastran.
import { setEqBand, resetEq } from '../state.js';
import { EQ_W, EQ_H, G_MAX, freqToX, xToFreq, gainToY, yToGain } from '../eq.js';
import { ICON } from './icons.js';

const NAMES = { kick: 'Bombo', snare: 'Caja', hat: 'Hi-hat', perc: 'Percusión', bass: 'Bajo', synth: 'Synth' };
const N = 120;
let calc = null;
function calcFilters() {
  if (calc) return calc;
  const oc = new OfflineAudioContext(1, 128, 44100);
  calc = ['lowshelf', 'peaking', 'highshelf'].map(type => { const f = oc.createBiquadFilter(); f.type = type; return f; });
  calc[1].Q.value = 1.1;
  return calc;
}
const fmtHz = f => f >= 1000 ? (f / 1000).toFixed(1) + ' kHz' : Math.round(f) + ' Hz';
const fmtG = g => (g > 0 ? '+' : g < 0 ? '−' : '') + Math.abs(g).toFixed(1) + ' dB';

const panels = new WeakMap();

function build(screen, store) {
  const el = document.createElement('div');
  el.className = 'eq';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `<div class="grab"></div>
    <div class="eq-head"><div class="inst-name"><span class="sw" data-sw></span><span data-name></span></div>
      <div class="round-group"><button class="pill" data-flat>Plano</button><button class="rbtn" data-act="close" aria-label="Cerrar ecualizador" style="width:44px;height:44px">${ICON.close}</button></div></div>
    <svg class="curve-svg" viewBox="0 0 ${EQ_W} ${EQ_H}" preserveAspectRatio="none"></svg>
    <div class="eq-bands">${['Graves', 'Medios', 'Agudos'].map((n, i) => `<div>${n}<b data-g="${i}"></b><span data-f="${i}"></span></div>`).join('')}</div>`;
  screen.append(el);
  const svg = el.querySelector('.curve-svg');
  const st = { ch: null, drag: null };

  const grid = [50, 100, 200, 500, 1000, 2000, 5000, 10000].map(f => `<line class="gridl" x1="${freqToX(f)}" x2="${freqToX(f)}" y1="0" y2="${EQ_H}"/>`).join('')
    + [[100, '100'], [1000, '1k'], [10000, '10k']].map(([f, t]) => `<text class="axis" x="${freqToX(f) + 4}" y="${EQ_H - 8}">${t}</text>`).join('')
    + `<line class="zero" x1="0" x2="${EQ_W}" y1="${EQ_H / 2}" y2="${EQ_H / 2}"/><text class="axis" x="6" y="16">+15 dB</text><text class="axis" x="6" y="${EQ_H / 2 - 5}">0</text>`;

  function draw() {
    if (!st.ch) return;
    const bands = store.get().mix[st.ch].eq, F = calcFilters();
    bands.forEach((b, i) => { F[i].frequency.value = b.f; F[i].gain.value = b.g; });
    const fr = new Float32Array(N), tot = new Float32Array(N).fill(1), mag = new Float32Array(N), ph = new Float32Array(N);
    for (let i = 0; i < N; i++) fr[i] = xToFreq(i / (N - 1) * EQ_W);
    for (const f of F) { f.getFrequencyResponse(fr, mag, ph); for (let i = 0; i < N; i++) tot[i] *= mag[i]; }
    let d = '';
    for (let i = 0; i < N; i++) {
      const g = Math.max(-G_MAX, Math.min(G_MAX, 20 * Math.log10(tot[i])));
      d += (i ? 'L' : 'M') + (i / (N - 1) * EQ_W).toFixed(1) + ' ' + gainToY(g).toFixed(1);
    }
    svg.innerHTML = grid + `<path class="area" d="${d}L${EQ_W} ${EQ_H / 2}L0 ${EQ_H / 2}Z"/><path class="curve" d="${d}"/>`
      + bands.map((b, i) => `<circle class="hd" data-hd="${i}" cx="${freqToX(b.f)}" cy="${gainToY(b.g)}" r="11" role="slider" aria-label="Banda ${i + 1}"/>`).join('');
    bands.forEach((b, i) => { el.querySelector(`[data-g="${i}"]`).textContent = fmtG(b.g); el.querySelector(`[data-f="${i}"]`).textContent = fmtHz(b.f); });
  }

  svg.addEventListener('pointerdown', e => {
    // Zona táctil amplia: se coge el asa más cercana dentro de 30 px, aunque el dedo no caiga encima.
    const r = svg.getBoundingClientRect(), bands = store.get().mix[st.ch].eq;
    let best = null, bestD = 30;
    bands.forEach((b, i) => {
      const d = Math.hypot(e.clientX - (r.left + freqToX(b.f) / EQ_W * r.width), e.clientY - (r.top + gainToY(b.g) / EQ_H * r.height));
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best === null) return;
    st.drag = best;
    try { svg.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ };
  });
  svg.addEventListener('pointermove', e => {
    if (st.drag === null) return;
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * EQ_W, y = (e.clientY - r.top) / r.height * EQ_H;
    const i = st.drag;
    store.update(p => setEqBand(p, st.ch, i, xToFreq(x), yToGain(y)), 'param');
  });
  const end = () => { st.drag = null; };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  el.querySelector('[data-flat]').addEventListener('click', () => store.update(p => resetEq(p, st.ch), 'param'));
  store.subscribe(() => { if (screen.classList.contains('eq-open')) draw(); });

  return {
    open(ch) {
      st.ch = ch;
      el.style.setProperty('--c', `var(--${ch})`);
      el.querySelector('[data-sw]').style.background = `var(--${ch})`;
      el.querySelector('[data-name]').textContent = 'Ecualizador · ' + NAMES[ch];
      screen.classList.add('eq-open');
      draw();
    },
  };
}

export function openEqPanel(screen, ch, store) {
  if (!panels.has(screen)) panels.set(screen, build(screen, store));
  panels.get(screen).open(ch);
}
