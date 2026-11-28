// Caché sin conexión: primero caché para los archivos propios; la fuente se guarda la primera vez que se descarga.
const CACHE = 'ls-v1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'vendor/tone.js',
  'css/tokens.css', 'css/app.css',
  'js/main.js', 'js/state.js', 'js/music.js', 'js/eq.js',
  'js/audio/engine.js', 'js/audio/voices.js',
  'js/ui/icons.js', 'js/ui/knob.js', 'js/ui/fader.js', 'js/ui/eq-panel.js',
  'js/ui/shell.js', 'js/ui/pattern-view.js', 'js/ui/mix-view.js',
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
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  })));
});
