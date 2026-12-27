/* Party Games – offline support for the hub and both games.
   Bump CACHE whenever any static file changes. Add new static files to ASSETS. */
var CACHE = 'party-games-v17';
var ASSETS = [
  './', 'index.html', 'impostor.html', 'pictionary.html', 'manifest.webmanifest',
  'js/words.js', 'js/data.js', 'js/fullscreen.js',
  'css/impostor/style.css', 'css/impostor/animations.css', 'css/impostor/hub-link.css',
  'js/impostor/storage.js', 'js/impostor/game.js', 'js/impostor/voting.js', 'js/impostor/app.js',
  'assets/impostor/icons/logo.svg', 'assets/impostor/icons/favicon.svg',
  'css/pictionary/themes.css', 'css/pictionary/style.css', 'css/pictionary/responsive.css', 'css/pictionary/hub-link.css',
  'js/pictionary/utils.js', 'js/pictionary/word-selector.js', 'js/pictionary/storage.js', 'js/pictionary/sound.js',
  'js/pictionary/timer.js', 'js/pictionary/canvas.js', 'js/pictionary/scoring.js', 'js/pictionary/game.js', 'js/pictionary/app.js',
  'assets/pictionary/icon.svg'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Pages: network first (fresh deploys), cached copy when offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          if (hit) return hit;
          var p = new URL(req.url).pathname;
          return caches.match(/pictionary/.test(p) ? 'pictionary.html' : /impostor/.test(p) ? 'impostor.html' : 'index.html');
        });
      })
    );
    return;
  }

  // Static assets: cache first, refreshed in the background.
  e.respondWith(
    caches.match(req).then(function (cached) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
        return res;
      }).catch(function () { return cached; });
      return cached || net;
    })
  );
});
