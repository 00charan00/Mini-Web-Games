/* Registers the offline cache (sw.js) on every page and offers an "Update available" prompt. A new version waits
   until the player taps Update, so the page never changes or reloads under a game by itself. */
(function () {
  'use strict';

  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol) || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;

  var sw = navigator.serviceWorker, bar = null, waiting = null, accepted = false;

  function prompt(worker) {
    waiting = worker;
    if (bar) { bar.hidden = false; return; }
    var style = document.createElement('style');
    style.textContent =
      '#update-bar{position:fixed;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:100;display:flex;align-items:center;gap:10px;width:max-content;max-width:calc(100% - 20px);padding:8px 8px 8px 16px;border-radius:999px;background:#1f2340;color:#fff;border:2px solid rgba(255,255,255,.25);box-shadow:0 8px 24px rgba(0,0,0,.35);font:800 .95rem system-ui,sans-serif}' +
      '#update-bar[hidden],body[data-view="choose"] #update-bar,body[data-view="draw"] #update-bar{display:none}' + // never over a turn
      '#update-bar button{font:inherit;cursor:pointer;border:0;border-radius:999px;min-height:40px;padding:0 14px;background:transparent;color:#c5c8ea}' +
      '#update-bar button.go{background:#fff;color:#1f2340}';
    document.head.appendChild(style);

    bar = document.createElement('div');
    bar.id = 'update-bar';
    bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>Update available</span><button type="button" class="go">Update</button><button type="button" aria-label="Later">✕</button>';
    var buttons = bar.querySelectorAll('button');
    buttons[0].addEventListener('click', function () { accepted = true; waiting.postMessage('skipWaiting'); });
    buttons[1].addEventListener('click', function () { bar.hidden = true; });
    document.body.appendChild(bar);
  }

  // The new version has taken over: reload once, and only in the page where Update was tapped.
  sw.addEventListener('controllerchange', function () { if (accepted) { accepted = false; location.reload(); } });

  sw.register('sw.js').then(function (reg) {
    // No controller means this is the first install, which is not an update.
    function check(worker) {
      if (!worker) return;
      function ready() { if (worker.state === 'installed' && sw.controller) prompt(worker); }
      worker.addEventListener('statechange', ready);
      ready();
    }
    check(reg.waiting);
    check(reg.installing);
    reg.addEventListener('updatefound', function () { check(reg.installing); });
    // An installed app is often resumed without reloading, so look again each time it comes back.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) reg.update().catch(function () { /* offline */ });
    });
  }).catch(function () { /* offline cache is optional */ });
})();
