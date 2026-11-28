// Offline support. Bump SHELL when the file list changes.
const SHELL = 'ttt-shell-v2';
const CONTENT = 'ttt-content';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/state.js', 'js/util.js', 'js/store.js', 'js/fsrs.js', 'js/speech.js', 'js/content.js',
  'js/plan.js', 'js/ui.js', 'js/setup.js', 'js/placement.js', 'js/home.js', 'js/session.js',
  'js/roleplay.js', 'js/trip.js', 'js/progress.js', 'js/settings.js',
  'content/languages.json',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('ttt-shell') && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const bucket = url.pathname.includes('/content/') ? CONTENT : SHELL;
  // Network first (fresh code + new content batches when online), cache after a short timeout or offline.
  e.respondWith((async () => {
    const fresh = fetch(req, { cache: 'no-cache' }).then(async r => {
      if (r.ok) (await caches.open(bucket)).put(req, r.clone());
      return r;
    }).catch(() => null);
    const timeout = new Promise(res => setTimeout(() => res(null), 3000));
    const r = await Promise.race([fresh, timeout]);
    if (r) return r;
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) { e.waitUntil(fresh); return cached; }
    const late = await fresh;
    if (late) return late;
    if (req.mode === 'navigate') return (await caches.match('index.html')) || new Response('Offline', { status: 503 });
    return new Response('', { status: 504 });
  })());
});
