// Caché sin conexión: los archivos propios van primero a la red (siempre la última versión) y caen a la caché sin conexión;
// la fuente va primero a la caché.
const CACHE = 'ls-v12';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'vendor/tone.js',
  'css/tokens.css', 'css/app.css',
  'js/main.js', 'js/state.js', 'js/music.js', 'js/eq.js',
  'js/audio/engine.js', 'js/audio/voices.js',
  'js/ui/icons.js', 'js/ui/knob.js', 'js/ui/fader.js', 'js/ui/eq-panel.js',
  'js/ui/shell.js', 'js/ui/pattern-view.js', 'js/ui/mix-view.js',
  'escritorio.html', 'manual.html', 'css/desk.css', 'js/desk/main.js', 'js/desk/music.js', 'js/desk/model.js',
  'js/desk/audio/engine.js', 'js/desk/audio/instruments.js', 'js/desk/audio/loops.js',
  'js/desk/ui/controls.js', 'js/desk/ui/library.js', 'js/desk/ui/grid.js', 'js/desk/ui/editor.js', 'js/desk/ui/live.js', 'js/desk/song.js', 'js/desk/ui/song.js', 'js/desk/ui/mixer.js', 'js/desk/fx.js', 'js/desk/ui/fx.js', 'js/desk/project.js', 'js/desk/wav.js', 'js/desk/flashback.js', 'js/desk/storage.js', 'js/desk/audio/export.js', 'js/desk/ui/project.js', 'js/desk/sampler.js', 'js/desk/ui/sampler.js', 'js/desk/analysis.js', 'js/desk/separate.js', 'js/desk/pitchfix.js', 'js/desk/ui/tools.js', 'js/desk/launchpad.js', 'js/desk/audio/padsounds.js', 'js/desk/ui/launchpad.js', 'js/desk/songaudio.js', 'js/desk/tempo.js', 'js/desk/ui/songimport.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== location.origin && !isFont) return;
  const save = res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {}); }
    return res;
  };
  if (isFont) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(save)));
  } else {
    e.respondWith(fetch(e.request).then(save).catch(() => caches.match(e.request).then(hit => hit || caches.match('index.html'))));
  }
});
