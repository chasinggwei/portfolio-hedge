// Keeps a copy of the app so it still opens on a weak connection; live prices always come from the network.
// Network first (with a short timeout), so a new version of the site shows up on the very next load.
const CACHE = 'hedge-v11';
const SHELL = ['./', 'index.html', 'app.js', 'lwc.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, {cache:'reload'})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('status.json')) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, {ignoreSearch: true});
    const net = fetch(e.request, {cache:'no-cache'}).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    // use the fresh copy if it arrives within 2.5 s, otherwise the saved one
    const timeout = new Promise(res => setTimeout(() => res(hit), 2500));
    return Promise.race([net.catch(() => hit), timeout]);
  }));
});
