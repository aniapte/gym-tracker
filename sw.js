// Offline cache. Network first (so a new deploy shows up as soon as you are online),
// falling back to the cached copy in the gym with no signal. Bump V to drop old caches.
// cache: 'no-cache' makes the browser re-check with the server on every load (a cheap
// "not modified" reply when nothing changed) instead of trusting GitHub's 10-minute max-age.
const V = 'gym-tracker-v3';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'version.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  // Cache entries are stored without the ?v=<commit> part, so there is one copy per file, not one per build.
  const u = new URL(r.url), key = u.origin + u.pathname;
  e.respondWith(
    fetch(r, { cache: 'no-cache' })
      .then(res => {
        if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(key, cp)); }
        return res;
      })
      .catch(() => caches.match(key, { ignoreSearch: true }).then(m => m || caches.match('index.html')))
  );
});
