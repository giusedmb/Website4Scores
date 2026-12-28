/* Network first, cache as fallback: updates arrive at once, and the app still opens offline. */
const CACHE = 'segnapunti-2';
const FILES = ['./', 'css/tokens.css', 'css/app.css', 'css/burraco.css', 'css/scopa.css', 'css/briscola.css', 'css/scala.css', 'js/core.js', 'js/burraco-rules.js', 'js/burraco-scan.js', 'js/primiera.js', 'js/app.js', ...['burraco', 'scopa', 'briscola', 'bisca', 'ciccopaolo', 'scala-quaranta', 'standard'].map(g => `js/games/${g}.js`), ...['burraco', 'scopa', 'briscola', 'bisca', 'ciccopaolo', 'scala-quaranta', 'standard'].map(g => `icons/${g}.svg`), 'icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
