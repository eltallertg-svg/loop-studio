// Mando giratorio minimalista: arrastre vertical/horizontal, doble toque para restablecer, flechas del teclado.
import { setParam } from '../state.js';
import { formatKnob } from '../music.js';

const KC = 2 * Math.PI * 17, ARC = KC * .75;
const get = (p, path) => path.split('.').reduce((o, k) => o[k], p);

export function createKnob({ path, label, def, bipolar = false, color }, store) {
  const el = document.createElement('div');
  el.className = 'kn';
  el.style.setProperty('--c', color);
  el.innerHTML = `<div class="knob" role="slider" tabindex="0" aria-label="${label}" aria-valuemin="0" aria-valuemax="100">
    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
      <circle class="trk" cx="22" cy="22" r="17" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="${ARC} ${KC}" transform="rotate(135 22 22)"/>
      <circle class="val" cx="22" cy="22" r="17" fill="none" stroke-width="3" stroke-linecap="round" transform="rotate(135 22 22)"/>
      <circle class="cap" cx="22" cy="22" r="11"/>
      <line class="ind" x1="22" y1="16" x2="22" y2="12.5" stroke-width="2.2" stroke-linecap="round"/>
    </svg></div><span>${label}</span>`;
  const knob = el.firstElementChild, val = knob.querySelector('.val'), ind = knob.querySelector('.ind'), lbl = el.lastElementChild;
  let last = null, drag = null, lastTap = 0;

  function paint(v) {
    if (v === last) return;
    last = v;
    if (bipolar) {
      val.setAttribute('stroke-dasharray', `${Math.max(Math.abs(v - .5) * ARC, .001)} ${KC}`);
      val.setAttribute('stroke-dashoffset', `${-Math.min(v, .5) * ARC}`);
    } else {
      val.setAttribute('stroke-dasharray', `${Math.max(v * ARC, .001)} ${KC}`);
    }
    ind.setAttribute('transform', `rotate(${-135 + v * 270} 22 22)`);
    knob.setAttribute('aria-valuenow', Math.round(v * 100));
    knob.setAttribute('aria-valuetext', formatKnob(path, v));
    if (drag) lbl.textContent = formatKnob(path, v);
  }
  const set = v => store.update(p => setParam(p, path, v), 'param');

  knob.addEventListener('pointerdown', e => {
    const now = performance.now();
    if (now - lastTap < 300) { set(def); lastTap = 0; return; }
    lastTap = now;
    drag = { x: e.clientX, y: e.clientY, start: get(store.get(), path) };
    try { knob.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ };
    el.classList.add('active');
  });
  knob.addEventListener('pointermove', e => {
    if (!drag) return;
    const d = (e.clientX - drag.x) - (e.clientY - drag.y);
    if (Math.abs(d) > 3) lastTap = 0;
    set(drag.start + d / 160);
  });
  const end = () => { if (!drag) return; drag = null; el.classList.remove('active'); lbl.textContent = label; };
  knob.addEventListener('pointerup', end);
  knob.addEventListener('pointercancel', end);
  knob.addEventListener('keydown', e => {
    const d = { ArrowUp: .05, ArrowRight: .05, ArrowDown: -.05, ArrowLeft: -.05 }[e.key];
    if (d === undefined) return;
    e.preventDefault();
    set(get(store.get(), path) + d);
  });

  store.subscribe(p => paint(get(p, path)));
  paint(get(store.get(), path));
  return el;
}
