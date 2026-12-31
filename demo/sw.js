// Each release installs as one unit. Let an upgrade wait for old tabs to
// close so a running editor never picks up a different renderer mid-proof.
importScripts('./shell.js');
const root = self.registration.scope;
const prefix = 'dither-studio:' + root + ':';
const cacheName = prefix + self.shell.version;
const files = self.shell.assets.map(path => new URL(path, root).href);
const entry = new URL('index.html', root).href;

async function fill() {
  const cache = await caches.open(cacheName);
  await cache.addAll(files.map(url => new Request(url, { cache: 'reload' })));
}

self.addEventListener('install', event => event.waitUntil(fill()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
  }
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (!url.href.startsWith(root)) return;
  if (request.mode === 'navigate') url.search = '';
  const key = url.href === root ? entry : url.href;
  if (!files.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName).catch(() => null);
    if (!cache) return fetch(request);
    const hit = await cache.match(key).catch(() => null);
    if (hit) return hit;
    const response = await fetch(key, { cache: 'reload' });
    if (response.ok) await cache.put(key, response.clone()).catch(() => {});
    return response;
  })());
});

// A cache can be evicted independently of the worker. Check every entry
// before advertising offline readiness. Never touch IndexedDB on repair.
self.addEventListener('message', event => {
  if (event.data !== 'check' && event.data !== 'repair') return;
  event.waitUntil((async () => {
    try {
      if (event.data === 'repair') await fill();
      const keys = await (await caches.open(cacheName)).keys();
      event.ports[0].postMessage(files.every(url => keys.some(key => key.url === url)));
    } catch { event.ports[0].postMessage(false); }
  })());
});
