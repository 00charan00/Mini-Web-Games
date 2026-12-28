/* Party Games – offline support for the hub and every game.
   Bump CACHE whenever any static file changes. Add new static files to ASSETS. */
var CACHE = 'party-games-v31';
var ASSETS = [
  './', 'index.html', 'impostor.html', 'pictionary.html', 'headsup.html', 'drawpass.html', 'manifest.webmanifest',
  'css/fonts.css', 'css/hub.css', 'assets/icon.svg', 'assets/fonts/fredoka.woff2', 'assets/fonts/nunito.woff2', 'assets/fonts/nunito-ext.woff2',
  'js/words.js', 'js/data.js', 'js/fullscreen.js', 'js/update.js', 'js/icons.js', 'js/hub.js',
  'css/impostor/style.css', 'css/impostor/animations.css', 'css/impostor/hub-link.css',
  'js/impostor/storage.js', 'js/impostor/game.js', 'js/impostor/voting.js', 'js/impostor/app.js',
  'assets/impostor/icons/logo.svg', 'assets/impostor/icons/favicon.svg',
  'css/pictionary/themes.css', 'css/pictionary/style.css', 'css/pictionary/responsive.css', 'css/pictionary/hub-link.css',
  'js/pictionary/utils.js', 'js/pictionary/word-selector.js', 'js/pictionary/storage.js', 'js/pictionary/sound.js',
  'js/pictionary/timer.js', 'js/pictionary/canvas.js', 'js/pictionary/scoring.js', 'js/pictionary/game.js', 'js/pictionary/app.js',
  'assets/pictionary/icon.svg', 'js/party-kit.js',
  'css/headsup/style.css', 'js/headsup/game.js', 'js/headsup/app.js', 'assets/headsup/icon.svg',
  'css/drawpass/style.css', 'js/drawpass/game.js', 'js/drawpass/app.js', 'assets/drawpass/icon.svg'
];

// Always fetch from the server (not the HTTP cache). With cleanUrls the host redirects "x.html" to "x", and a
// redirected response can't be used to answer a page load, so it is rebuilt as a plain one.
function download(cache, url) {
  return fetch(url, { cache: 'reload' }).then(function (res) {
    if (!res.ok) throw new Error('Could not cache ' + url);
    if (!res.redirected) return cache.put(url, res);
    return res.blob().then(function (body) {
      return cache.put(url, new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers }));
    });
  });
}

// A new version installs in the background and then waits: the page asks the player before switching (js/update.js).
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(ASSETS.map(function (url) { return download(c, url); }));
  }));
});

self.addEventListener('message', function (e) {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// Everything is served from this version's own cache, so pages and scripts never mix versions.
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  var key = req;
  if (req.mode === 'navigate') {
    var page = /\/(index|impostor|pictionary|headsup|drawpass)?(\.html)?$/.exec(url.pathname);
    if (page) key = (page[1] || 'index') + '.html';
  }

  e.respondWith(
    caches.open(CACHE).then(function (c) { return c.match(key, { ignoreSearch: req.mode === 'navigate' }); })
      .then(function (hit) { return hit || fetch(req); })
  );
});
