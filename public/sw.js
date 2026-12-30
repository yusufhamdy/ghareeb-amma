const CACHE_NAME = 'ghareeb-pwa-v68';
const AUDIO_CACHE = 'ghareeb-audio-v2'; // the recitations a visitor has played; kept when CACHE_NAME changes. Bump it when a published file is corrected
const assetsToCache = [
    '/',
    '/index.html',
    '/favicon.svg',
    '/icon-192.png',
    '/icon-512.png',
    '/apple-touch-icon.png',
    '/logo-day.svg',
    '/logo-night.svg',
    '/logo-night-green.svg',
    '/css/app.css',
    '/theme-boot.js',
    '/quiz-core.js',
    '/word-gap.js',
    '/qfont.js',
    '/qtext.js',
    '/qcf.js',
    '/qcf-dom.js',
    '/install.js',
    '/video.js',
    '/qcf-canvas.js',
    '/word-view.js',
    '/glass.js',
    '/player.js',
    '/scene.js',
    '/deck.js',
    '/cursor.js',
    '/qcf.css',
    '/qcf-v2.json',
    '/headwords.json',
    '/fonts/fonts.css',
    '/fonts/kfgqpc-uthmanic-hafs-v22.ttf',
    '/fonts/amiri-arabic-700-normal.woff2',
    '/words.json',
    '/challenge.json'
];

const englishFiles = ['/en/', '/en/meanings.json'];
const isEnglish = pathname => pathname.startsWith('/en/');

// The English files are kept for a visitor who is reading the English version; the others never download them.
async function englishIsOpen() {
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    return pages.some(page => isEnglish(new URL(page.url).pathname));
}

self.addEventListener('install', event => {
    event.waitUntil(
        Promise.all([caches.open(CACHE_NAME), englishIsOpen()])
            .then(([cache, english]) => cache.addAll(english ? assetsToCache.concat(englishFiles) : assetsToCache))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(cacheNames => Promise.all(
                cacheNames
                    .filter(name => name.startsWith('ghareeb-pwa-') && name !== CACHE_NAME)
                    .map(name => caches.delete(name))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

function cacheKey(req) {
    const u = new URL(req.url);
    u.search = '';
    u.hash = '';
    return u.toString();
}

function putInCache(req, res) {
    if (!res || !res.ok || res.type !== 'basic') return;
    const copy = res.clone();
    caches.open(CACHE_NAME).then(c => c.put(cacheKey(req), copy)).catch(() => {});
}

async function fromCache(req) {
    return (await caches.match(cacheKey(req))) ||
           (await caches.match(req, { ignoreSearch: true }));
}

// A recitation: the whole file is kept on its first play, so it plays again offline. An audio element asks for byte
// ranges, which the cache does not answer by itself, so the asked part is cut from the kept file.
async function recitation(req) {
    const cache = await caches.open(AUDIO_CACHE), key = cacheKey(req);
    let res = await cache.match(key);
    if (!res) {
        res = await fetch(key, { cache: 'no-cache' });
        if (!res.ok || !(res.headers.get('Content-Type') || '').startsWith('audio/')) return res;
        await cache.put(key, res.clone()).catch(() => {});
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('Range') || '');
    if (!range) return res;
    const all = await res.arrayBuffer(), from = Number(range[1]);
    const to = Math.min(range[2] ? Number(range[2]) : Infinity, all.byteLength - 1);
    const headers = { 'Content-Type': res.headers.get('Content-Type'), 'Accept-Ranges': 'bytes' };
    if (from > to) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${all.byteLength}` } });
    return new Response(all.slice(from, to + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${from}-${to}/${all.byteLength}` } });
}

const OFFLINE_HTML = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0A0E1D"><title>غير متصل</title><body style="margin:0;background:#0A0E1D;color:#ECEFFA"><p style="font-family:sans-serif;text-align:center;margin-top:40vh">لا يوجد اتصال بالإنترنت</p></html>';

const OFFLINE_HTML_EN = OFFLINE_HTML.replace('lang="ar" dir="rtl"', 'lang="en"').replace('غير متصل', 'Offline').replace('لا يوجد اتصال بالإنترنت', 'No internet connection');

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return;

    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then(res => { putInCache(req, res); return res; })
                .catch(async () =>
                    (await fromCache(req)) ||
                    (isEnglish(url.pathname) && (await caches.match('/en/'))) ||
                    (!isEnglish(url.pathname) && (await caches.match('/index.html'))) ||
                    (!isEnglish(url.pathname) && (await caches.match('/'))) ||
                    new Response(isEnglish(url.pathname) ? OFFLINE_HTML_EN : OFFLINE_HTML, {
                        status: 503,
                        headers: { 'Content-Type': 'text/html; charset=utf-8' }
                    })
                )
        );
        return;
    }

    const isAppFile =
        url.pathname === '/words.json' ||
        url.pathname === '/challenge.json' ||
        url.pathname === '/en/meanings.json' ||
        url.pathname === '/qcf-v2.json' ||
        url.pathname === '/headwords.json' ||
        url.pathname.endsWith('.js') ||
        url.pathname.endsWith('.css');

    if (isAppFile) {
        event.respondWith(
            fetch(req, { cache: 'no-cache' })
                .then(res => { putInCache(req, res); return res; })
                .catch(async () => (await fromCache(req)) || Response.error())
        );
        return;
    }

    if (url.pathname.startsWith('/audio/')) {
        event.respondWith(recitation(req).catch(() => Response.error()));
        return;
    }

    // The Madinah Mushaf page fonts V2 (qcf-dom.js loads only the pages the visible ayat need): cached on first
    // use, then served from the cache (the files never change; a new set would get new names or a new CACHE_NAME).
    if (url.pathname.startsWith('/fonts/qcf-v2/')) {
        event.respondWith(
            fromCache(req).then(cached => cached || fetch(req).then(res => { putInCache(req, res); return res; }))
        );
        return;
    }

    event.respondWith(
        caches.match(req).then(cached => cached || fetch(req))
    );
});
