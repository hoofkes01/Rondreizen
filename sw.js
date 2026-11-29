// Offline-schil voor de reisgids: bewaart alleen de eigen pagina's van deze site.
// Weer, koersen en plaatszoekopdrachten (andere herkomst) gaan nooit via de cache.
const NAAM = 'reisgids-v11';
const SCHIL = ['reisgids.html', 'manifest.webmanifest', 'icoon.svg', 'icoon-192.png', 'icoon-512.png'];
const WACHT_MS = 3000; // bij trage verbinding na 3 seconden terugvallen op de bewaarde versie
// Elk bestand apart bewaren: ontbreekt er één, dan mislukken de andere niet mee.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(NAAM).then(c => Promise.all(SCHIL.map(f => c.add(f).catch(() => console.warn('sw: niet bewaard', f))))));
  self.skipWaiting();
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== NAAM).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const netwerk = fetch(e.request).then(r => { if (r && r.ok) { const k = r.clone(); caches.open(NAAM).then(c => c.put(e.request, k)); } return r; });
  const cache = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(new Promise(klaar => {
    const t = setTimeout(async () => { const c = await cache(); if (c) klaar(c); }, WACHT_MS);
    netwerk.then(r => { clearTimeout(t); klaar(r); }).catch(async () => { clearTimeout(t); const c = await cache(); klaar(c || Response.error()); });
  }));
});
