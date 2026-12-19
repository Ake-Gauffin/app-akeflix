// Gör att appen går att öppna utan internet, så att nedladdade filmer kan spelas.
// Hämtar alltid det nyaste när det finns nät och använder kopian bara när det inte gör det.
const C = 'akeflix', FILES = ['./', 'app.css', 'config.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'vendor/urbanist.woff2', 'vendor/hls.min.js', ...['app', 'api', 'boot', 'cast', 'disk', 'download', 'downloads', 'icons', 'lang', 'player', 'remote', 'util', 'views'].map((f) => `js/${f}.js`)];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => Promise.allSettled(FILES.map((f) => c.add(new Request(f, { cache: 'reload' })))))); });
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(jf|swipe|api)\//.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok && r.status === 200) { const k = r.clone(); caches.open(C).then((c) => c.put(e.request, k)); } return r; })
    .catch(async () => await caches.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
