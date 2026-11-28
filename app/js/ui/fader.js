// Fader vertical con medidor de nivel. Arrastre en toda la altura.
import { setParam } from '../state.js';
import { gainToDb, formatDb } from '../music.js';

export function createFader(ch, store, engine) {
  const el = document.createElement('div');
  el.className = 'fader';
  el.setAttribute('role', 'slider');
  el.setAttribute('tabindex', '0');
  el.innerHTML = '<div class="fill"></div><div class="meter"></div>';
  const fill = el.firstElementChild, meter = el.lastElementChild;
  let last = null, dragging = false;

  const setFrom = e => {
    const r = el.getBoundingClientRect();
    store.update(p => setParam(p, `mix.${ch}.vol`, (r.bottom - e.clientY) / r.height), 'param');
  };
  el.addEventListener('pointerdown', e => { dragging = true; try { el.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }; setFrom(e); });
  el.addEventListener('pointermove', e => { if (dragging) setFrom(e); });
  el.addEventListener('pointerup', () => { dragging = false; });
  el.addEventListener('pointercancel', () => { dragging = false; });
  el.addEventListener('keydown', e => {
    const d = { ArrowUp: .05, ArrowDown: -.05 }[e.key];
    if (d) { e.preventDefault(); store.update(p => setParam(p, `mix.${ch}.vol`, p.mix[ch].vol + d), 'param'); }
  });

  function paint(v) {
    if (v === last) return;
    last = v;
    fill.style.height = v * 100 + '%';
    el.setAttribute('aria-valuetext', formatDb(gainToDb(v)) + ' dB');
  }
  store.subscribe(p => paint(p.mix[ch].vol));
  paint(store.get().mix[ch].vol);

  (function loop() {
    meter.style.height = engine.isPlaying() ? Math.min(100, Math.sqrt(engine.level(ch)) * 100) + '%' : '0%';
    requestAnimationFrame(loop);
  })();
  return el;
}
