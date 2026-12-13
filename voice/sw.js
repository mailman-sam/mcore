// mCORE Voice service worker: the app works with no signal once it has been opened once.
const VERSION = 'voice-v14';
const STT = 'voice-stt-1';   // speech-to-text engine + model: big, so kept across app updates, fetched on first use
const SHELL = ['./', './index.html', './voice.css', './voice.js', './db.js', './log.js', './stt.js', './stt-worker.js', './stt-models.js', './stt-models.json', './vault.js', './packet.html', './packet.js', './packet.css', './manifest.webmanifest',
               './icons/voice-192.png', './icons/voice-512.png', './icons/voice-maskable-512.png', './icons/voice-apple-180.png'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(k => k.startsWith('voice-') && k !== VERSION && k !== STT).map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});
// Cache first, so a launch never waits on the network; refresh the copy in the background.
self.addEventListener('fetch', e => {
    const url = new URL(e.request.url);
    if (e.request.method !== 'GET' || url.origin !== location.origin) return;
    // Model parts are joined by the download manager, which stores the whole file: never cache the parts.
    if (url.pathname.includes('/voice/stt/') && /\.part\d+$/.test(url.pathname)) return;
    if (url.pathname.includes('/voice/stt/')) {
        e.respondWith(caches.open(STT).then(async c => (await c.match(e.request)) ||
            fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
        return;
    }
    // Pages: packet.html is its own page; every other navigation in scope (./, ./?launch=icon...) is the app.
    const key = e.request.mode !== 'navigate' ? e.request : url.pathname.endsWith('/packet.html') ? './packet.html' : './index.html';
    e.respondWith(caches.open(VERSION).then(async c => {
        const hit = await c.match(key, { ignoreSearch: e.request.mode === 'navigate' });
        const net = fetch(e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
        return hit || (await net) || new Response('Offline', { status: 503 });
    }));
});
