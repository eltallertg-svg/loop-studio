// Piezas de interfaz compartidas: iconos, ruedas, deslizadores, miniaturas y avisos.
import { DRUM_LANES } from '../model.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const cssv = v => getComputedStyle(document.body).getPropertyValue(v).trim();
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function toast(msg) {
  const e = $('#toast'); if (!e) return;
  e.textContent = msg; e.classList.add('show');
  clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('show'), 1800);
}

export const icon = {
  drums: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="9" cy="6" rx="6.5" ry="2.5"/><path d="M2.5 6v6c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5V6"/></svg>',
  bass: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 12c2-6 4-6 5 0s3 6 5 0 3-5 4-3"/></svg>',
  synth: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9h2.5l2-5 3 10 2-5H16"/></svg>',
  keys: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="4" width="14" height="10" rx="2"/><path d="M6 4v6M9 4v6M12 4v6"/></svg>',
  strings: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 15 15 3M3 13l2 2M7.5 6.5c-2 0-3.5 1.5-3.5 3.5s1.5 3 3 3 3.5-1.5 3.5-3.5"/></svg>',
  guitar: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="m10 8 5-5M13.5 2.5l2 2"/><path d="M8.5 6.5c-1-1-3-1-4.3.3S2.5 10 3.5 11c-.8 1.3-.6 2.8.5 3.8s2.6 1.3 3.8.5c1 1 3.2 1 4.4-.4s1.4-3.3.3-4.4"/><circle cx="8" cy="10" r="1.2"/></svg>',
  sampler: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7h1.5l1-3 1.5 6 1.2-3H9"/><rect x="2" y="10.5" width="14" height="5" rx="1.3"/><path d="M6.7 10.5v2.6M11.3 10.5v2.6M12 4.5h4M14 2.5v4"/></svg>',
  pads: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2" width="6" height="6" rx="1.4"/><rect x="10" y="2" width="6" height="6" rx="1.4"/><rect x="2" y="10" width="6" height="6" rx="1.4"/><rect x="10" y="10" width="6" height="6" rx="1.4" fill="currentColor"/></svg>',
  audio: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 7v4M6 4v10M9 6v6M12 3v12M15 7v4"/></svg>',
  play: '<svg width="8" height="8" viewBox="0 0 8 8"><path d="M1.5 .8v6.4L7 4z" fill="currentColor"/></svg>',
  stop: '<svg width="8" height="8" viewBox="0 0 8 8"><rect x="1" y="1" width="6" height="6" rx="1" fill="currentColor"/></svg>',
  ear: '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M3 1.8v8.4L10 6z" fill="currentColor"/></svg>',
  mic: '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><rect x="4" y="1" width="4" height="6.5" rx="2"/><path d="M2.2 6a3.8 3.8 0 0 0 7.6 0M6 9.8V11.2"/></svg>',
  plus: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 2v10M2 7h10"/></svg>',
};

/* ---- Deslizador horizontal de volumen ---- */
const gainDb = v => { const g = v ** 2 * 1.4; return g < .0005 ? '−∞' : (20 * Math.log10(g)).toFixed(1).replace('-', '−'); };
export function bindSlider(el, label, get, set, def = .75) {
  const upd = () => {
    const p = get() * 100;
    el.querySelector('.fill').style.width = p + '%';
    el.querySelector('.thumb').style.left = p + '%';
    label.textContent = gainDb(get()) + ' dB';
    el.setAttribute('aria-valuenow', Math.round(p));
  };
  upd();
  el.setAttribute('role', 'slider'); el.setAttribute('aria-valuemin', 0); el.setAttribute('aria-valuemax', 100); el.tabIndex = 0;
  el.addEventListener('pointerdown', e => {
    try { el.setPointerCapture(e.pointerId); } catch {}
    const r = el.getBoundingClientRect();
    const mv = ev => { set(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width))); upd(); };
    mv(e); el.onpointermove = mv; el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
  });
  el.addEventListener('dblclick', () => { set(def); upd(); });
  el.addEventListener('keydown', e => {
    const d = { ArrowRight: .02, ArrowUp: .02, ArrowLeft: -.02, ArrowDown: -.02 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); set(Math.min(1, Math.max(0, get() + d))); upd(); }
  });
}

/* ---- Rueda (knob) ---- */
function drawArc(svg, v, col, bipolar, size) {
  const r = size / 2 - 3, c = size / 2, a0 = -135, a1 = 135, ang = a0 + (a1 - a0) * v;
  const pt = a => [c + r * Math.sin(a * Math.PI / 180), c - r * Math.cos(a * Math.PI / 180)];
  const path = (from, to) => { const [x0, y0] = pt(from), [x1, y1] = pt(to); return `M${x0} ${y0}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  const from = bipolar ? 0 : a0, rad = ang * Math.PI / 180;
  const title = svg.querySelector('title')?.outerHTML || '';
  svg.innerHTML = `${title}<path d="${path(a0, a1)}" stroke="var(--surface2)" stroke-width="3" fill="none" stroke-linecap="round"/>
    ${Math.abs(ang - from) > .5 ? `<path d="${path(Math.min(from, ang), Math.max(from, ang))}" stroke="${col}" stroke-width="3" fill="none" stroke-linecap="round"/>` : ''}
    <circle cx="${c}" cy="${c}" r="${r - 5}" fill="var(--surface)"/>
    <line x1="${c + (r - 7) * Math.sin(rad)}" y1="${c - (r - 7) * Math.cos(rad)}" x2="${c + (r - 12) * .25 * Math.sin(rad)}" y2="${c - (r - 12) * .25 * Math.cos(rad)}" stroke="var(--ink)" stroke-width="2" stroke-linecap="round"/>`;
}
export function bindKnob(svg, { get, set, col, bipolar = false, def = .5, onLabel }) {
  const size = svg.viewBox.baseVal.width;
  const draw = () => { drawArc(svg, get(), col, bipolar, size); onLabel && onLabel(get()); svg.setAttribute('aria-valuenow', Math.round(get() * 100)); };
  svg.setAttribute('role', 'slider'); svg.setAttribute('tabindex', '0'); svg.setAttribute('aria-valuemin', 0); svg.setAttribute('aria-valuemax', 100);
  draw();
  svg.addEventListener('pointerdown', e => {
    try { svg.setPointerCapture(e.pointerId); } catch {}
    const x0 = e.clientX, y0 = e.clientY, v0 = get();
    svg.onpointermove = ev => { set(Math.min(1, Math.max(0, v0 + ((ev.clientX - x0) - (ev.clientY - y0)) / 160))); draw(); };
    svg.onpointerup = svg.onpointercancel = () => { svg.onpointermove = null; };
  });
  svg.addEventListener('dblclick', () => { set(def); draw(); });
  svg.addEventListener('keydown', e => {
    const d = { ArrowRight: .02, ArrowUp: .02, ArrowLeft: -.02, ArrowDown: -.02 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); set(Math.min(1, Math.max(0, get() + d))); draw(); }
  });
}

/* ---- Miniaturas de loops ---- */
/** `range` (segundos {start, end}) dibuja solo ese trozo del audio. */
export function drawMini(cv, item, type, color, range = null) {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
  g.fillStyle = color;
  const pad = w < 60 ? 3 : 8, iw = w - pad * 2;
  if (type === 'pads') {
    const r = Math.max(1.2, Math.min(iw / 40, h / 40));
    (item.hits || []).forEach(x => { g.globalAlpha = .9; g.beginPath(); g.arc(pad + (x.s + .5) * iw / 16, 3 + (x.p + .5) * (h - 6) / 16, r, 0, 7); g.fill(); });
    g.globalAlpha = 1; return;
  }
  if (type === 'drums') {
    const top = h < 30 ? 3 : 4, lh = (h - top * 2) / 4, gap = h < 30 ? 1 : 3, sp = iw < 40 ? 0 : 2;
    DRUM_LANES.forEach(([k], li) => item.lanes[k].forEach((v, i) => {
      g.globalAlpha = v ? 1 : .12;
      g.beginPath(); g.roundRect(pad + i * iw / 16, top + li * lh, Math.max(iw / 16 - sp, 1), Math.max(1, lh - gap), sp ? 2 : 0); g.fill();
    }));
  } else if (type === 'inst') {
    if (!item.notes.length) return;
    const ms = item.notes.map(n => n.m), lo = Math.min(...ms), hi = Math.max(...ms), span = Math.max(hi - lo + 1, 8);
    const base = lo - Math.floor((span - (hi - lo + 1)) / 2), rh = (h - 8) / span;
    item.notes.forEach(n => { g.beginPath(); g.roundRect(pad + n.s * iw / 16, 4 + (span - 1 - (n.m - base)) * rh, Math.max(iw / 16 * n.l - 1.5, 1), Math.max(rh - 1, 1.5), 1.5); g.fill(); });
  } else if (item.buf) {
    const full = item.buf.getChannelData(0), sr = item.buf.sampleRate;
    const d = range ? full.subarray(Math.floor(range.start * sr), Math.ceil(range.end * sr)) : full;
    const n = Math.max(1, Math.floor(iw / 2)), per = Math.max(1, Math.floor(d.length / n)), mid = h / 2;
    let pk = 0; for (let i = 0; i < full.length; i += 64) pk = Math.max(pk, Math.abs(full[i]));
    const hop = Math.max(1, Math.floor(per / 64));
    for (let i = 0; i < n; i++) {
      let m = 0; for (let j = 0; j < per; j += hop) m = Math.max(m, Math.abs(d[i * per + j] || 0));
      const a = Math.max(1, m / (pk || 1) * (h / 2 - 4));
      g.fillRect(pad + i * 2, mid - a, 1.2, a * 2);
    }
  }
  g.globalAlpha = 1;
}

/* ---- Fader vertical (mesa de mezclas) ---- */
export function bindVSlider(el, label, get, set, def = .75) {
  const upd = () => {
    const p = get() * 100;
    el.querySelector('.fill').style.height = p + '%';
    el.querySelector('.thumb').style.bottom = p + '%';
    label.textContent = gainDb(get()) + ' dB';
    el.setAttribute('aria-valuenow', Math.round(p));
  };
  el.setAttribute('role', 'slider'); el.setAttribute('aria-orientation', 'vertical');
  el.setAttribute('aria-valuemin', 0); el.setAttribute('aria-valuemax', 100); el.tabIndex = 0;
  upd();
  el.addEventListener('pointerdown', e => {
    try { el.setPointerCapture(e.pointerId); } catch {}
    const r = el.getBoundingClientRect(), y0 = e.clientY, v0 = get();
    const onThumb = e.target.closest('.thumb');
    const mv = ev => {
      const v = onThumb ? v0 + (y0 - ev.clientY) / r.height : (r.bottom - ev.clientY) / r.height;
      set(Math.min(1, Math.max(0, v))); upd();
    };
    mv(e); el.onpointermove = mv; el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
  });
  el.addEventListener('dblclick', () => { set(def); upd(); });
  el.addEventListener('keydown', e => {
    const d = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); set(Math.min(1, Math.max(0, get() + d))); upd(); }
  });
  return upd;
}
