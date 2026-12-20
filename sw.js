// Offline support: cache the app shell and the pose model after the first visit.
const CACHE = 'swing-lab-2026.12.20-za', MODELS = 'swing-lab-models';
const CORE = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/analysis.js', 'js/coach.js', 'js/pose.js', 'js/store.js', 'js/quiz.js', 'js/imports.js', 'js/anim.js', 'js/i18n.js', 'js/shot.js', 'js/sync.js', 'js/drive.js', 'js/screenread.js', 'js/simcoach.js', 'js/replay.js', 'js/practice.js', 'js/verdict.js', 'js/charts.js', 'js/human3d.js', 'js/lang/ko.js', 'js/lang/zh.js',
  'lib/vision_bundle.mjs', 'lib/wasm/vision_wasm_internal.js', 'lib/wasm/vision_wasm_internal.wasm',
  'models/pose_landmarker_full.task', 'manifest.json', 'icons/icon.svg', 'icons/icon-192.png',
  'img/holes/ca-bunkers.jpg', 'img/holes/ca-front-bunker.jpg', 'img/holes/ca-green.jpg', 'img/holes/ca-ob-right.jpg', 'img/holes/ca-wide.jpg', 'img/holes/ds-par3.jpg', 'img/holes/ds-par5.jpg', 'img/holes/ds-water-right.jpg', 'img/holes/fl-water-left.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== MODELS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // network first for the app code (so updates arrive), cache first for big binaries
  const big = /\.(wasm|task|gz)$|\.wasm\.js$/.test(e.request.url);
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    if (big) { const hit = (await c.match(e.request)) || (await caches.open(MODELS).then(m => m.match(e.request))); if (hit) return hit; }
    // no-cache: always ask the server whether the file changed (cheap), so a new version shows up on the next open
    try { const r = await fetch(e.request, big ? {} : { cache: 'no-cache' }); if (r.ok) c.put(e.request, r.clone()); return r; }
    catch {
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      // never answer a model or script request with the HTML page
      if (e.request.mode !== 'navigate') return new Response('Offline and not cached', { status: 503, statusText: 'Offline' });
      return c.match('index.html');
    }
  })());
});
