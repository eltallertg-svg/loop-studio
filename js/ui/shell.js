// Estructura de la app: vistas, barra de navegación con reproducir, menú del proyecto y tema.
import { ICON } from './icons.js';

const THEME_KEY = 'loopstudio.theme';

export function mountShell(root, store, engine) {
  root.innerHTML = `
  <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <filter id="goo"><feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b"/><feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"/></filter></defs></svg>
  <div class="screen">
    <main class="views">
      <section class="view on" data-view="pattern" aria-label="Patrón"></section>
      <section class="view" data-view="song" aria-label="Canción">
        <div class="head"><div class="title">Canción<small>Línea de tiempo</small></div>
          <div class="round-group"><button class="rbtn" data-act="menu" aria-label="Menú del proyecto">${ICON.menu}</button></div></div>
        <div class="empty"><b>La línea de tiempo llega en la próxima fase.</b>Mientras tanto, crea tus patrones A, B, C y D en Patrón.</div>
      </section>
      <section class="view" data-view="mix" aria-label="Mezcla"></section>
    </main>
    <div class="sheet-bg" data-act="close"></div>
    <div class="sheet" role="dialog" aria-label="Menú del proyecto"><div class="grab"></div>
      <div class="row">Apariencia<div class="seg"><button data-theme="dark">Oscura</button><button data-theme="light">Clara</button></div></div>
      <button class="row" disabled>Guardar proyecto<span>fase 2</span></button>
      <button class="row" disabled>Abrir proyecto<span>fase 2</span></button>
      <button class="row" disabled>Importar audio<span>fase 5</span></button>
      <button class="row" disabled>Exportar canción<span>fase 4</span></button>
    </div>
    <nav class="nav" aria-label="Secciones">
      <div class="nav-bg" aria-hidden="true"><div class="pillbg"></div><div class="blob"></div></div>
      <div class="tabs">
        <button class="tab on" data-tab="pattern">${ICON.pattern}Patrón</button>
        <button class="tab" data-tab="song">${ICON.song}Canción</button>
        <button class="tab" data-tab="mix">${ICON.mix}Mezcla</button>
      </div>
      <button class="play" data-act="play" aria-label="Reproducir">${ICON.play}${ICON.stop}</button>
    </nav>
  </div>`;

  const screen = root.querySelector('.screen');
  const playBtn = screen.querySelector('.play');

  function setTheme(t) {
    screen.classList.remove('theme-dark', 'theme-light');
    screen.classList.add('theme-' + t);
    screen.querySelectorAll('[data-theme]').forEach(b => b.classList.toggle('on', b.dataset.theme === t));
    document.documentElement.style.setProperty('--page', t === 'dark' ? '#16171A' : '#EDEBE6');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#16171A' : '#EDEBE6');
    localStorage.setItem(THEME_KEY, t);
  }
  setTheme(localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark');

  function showTab(id) {
    screen.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === id));
    screen.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.dataset.view === id));
  }

  async function togglePlay() {
    if (engine.isPlaying()) engine.stop(); else await engine.start();
    const on = engine.isPlaying();
    screen.classList.toggle('playing', on);
    playBtn.setAttribute('aria-label', on ? 'Parar' : 'Reproducir');
  }

  screen.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-tab],[data-theme]');
    if (!t) return;
    if (t.dataset.tab) return showTab(t.dataset.tab);
    if (t.dataset.theme) return setTheme(t.dataset.theme);
    const act = t.dataset.act;
    if (act === 'play') togglePlay();
    else if (act === 'menu') screen.classList.add('sheet-open');
    else if (act === 'close') screen.classList.remove('sheet-open', 'eq-open');
  });
  document.addEventListener('keydown', e => {
    if (e.code === 'Space' && !e.target.closest('.knob,input')) { e.preventDefault(); togglePlay(); }
    if (e.key === 'Escape') screen.classList.remove('sheet-open', 'eq-open');
  });

  return { showTab, screen };
}
