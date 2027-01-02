// Binder Planner service worker: the app opens offline; data always comes from the server when online.
const V = 'binder-v2.5.2';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'picker.js', 'data/pokedex.json', 'data/spritecolors.json', 'art.js', 'sprites.webp', 'fonts/outfit-latin-400-normal.woff2', 'fonts/outfit-latin-500-normal.woff2', 'fonts/outfit-latin-600-normal.woff2', 'fonts/outfit-latin-700-normal.woff2', 'fonts/outfit-latin-800-normal.woff2', 'fonts/noto-sans-jp-names-500.woff2', 'fonts/noto-sans-jp-names-700.woff2', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.includes('/api/')) return;
  const sameOrigin = u.origin === location.origin;
  const stable = sameOrigin && /\.(webp|png|woff2)$/.test(u.pathname);
  if (stable) {                       // sprites, icons, fonts: cache first
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)) } return r })));
  } else if (sameOrigin) {            // app code: newest when online, cached copy when offline
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)) } return r })
      .catch(() => caches.match(e.request).then(h => h || caches.match('index.html'))));
  }
});
