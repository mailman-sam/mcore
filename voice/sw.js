// mCORE Voice service worker: the app works with no signal once it has been opened once.
const VERSION = 'voice-v4';
const SHELL = ['./', './index.html', './voice.css', './voice.js', './db.js', './manifest.webmanifest',
               './icons/voice-192.png', './icons/voice-512.png', './icons/voice-maskable-512.png', './icons/voice-apple-180.png'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(k => k.startsWith('voice-') && k !== VERSION).map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});
// Cache first, so a launch never waits on the network; refresh the copy in the background.
self.addEventListener('fetch', e => {
    const url = new URL(e.request.url);
    if (e.request.method !== 'GET' || url.origin !== location.origin) return;
    const key = e.request.mode === 'navigate' ? './index.html' : e.request;
    e.respondWith(caches.open(VERSION).then(async c => {
        const hit = await c.match(key, { ignoreSearch: e.request.mode === 'navigate' });
        const net = fetch(e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
        return hit || (await net) || new Response('Offline', { status: 503 });
    }));
});
