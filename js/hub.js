/* The hub: which games suit the group, "Surprise me", and the saved-data panel (uses js/data.js). */
(function () {
  'use strict';

  var D = window.DataManager, box = document.getElementById('data'), toggle = document.getElementById('dataToggle');
  var msg = '', armed = null, armTimer = null;

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function render() {
    var total = 0, h = '<h2>Saved data</h2><p class="lead">Games remember settings, player names, custom words and unfinished games on this device only. None of it is ever uploaded. Clear any of it here.</p>';
    D.GAMES.forEach(function (g) {
      var bytes = D.totalBytes(g.id); total += bytes;
      h += '<div class="dgame"><h3><span>' + g.icon + ' ' + esc(g.name) + '</span>' + (bytes ? '<button class="data-btn danger" data-clear="game:' + g.id + '">Clear all</button>' : '<small>Nothing saved</small>') + '</h3>';
      D.list(g.id).forEach(function (it) {
        if (!it.bytes) return;
        h += '<div class="drow"><div><b>' + esc(it.label) + '</b><small>' + esc(it.desc) + ' · ' + D.format(it.bytes) + '</small></div>' +
          '<button class="data-btn danger" data-clear="item:' + g.id + ':' + it.id + '">Clear</button></div>';
      });
      h += '</div>';
    });
    h += '<div class="dfoot"><button class="data-btn danger" data-clear="all"' + (total ? '' : ' disabled') + '>Clear all game data</button>' +
      '<button class="data-btn danger" data-clear="offline">Clear offline copy</button></div>' +
      '<p class="lead" style="margin:10px 0 0">The offline copy is the saved version of the site that lets games open without internet. Clearing it re-downloads the games next time you are online.</p>' +
      '<p id="dmsg" role="status">' + esc(msg) + '</p>';
    box.innerHTML = h;
    var a = armed && box.querySelector('[data-clear="' + armed + '"]');
    if (a) { a.classList.add('armed'); a.textContent = 'Tap again to confirm'; }
  }

  function run(what) {
    var p = what.split(':');
    if (p[0] === 'game') { D.clearGame(p[1]); msg = 'Cleared all ' + D.GAMES.filter(function (g) { return g.id === p[1]; })[0].name + ' data.'; }
    else if (p[0] === 'item') { D.clearItem(p[1], p[2]); msg = 'Cleared.'; }
    else if (p[0] === 'all') { D.clearAll(); msg = 'All game data cleared.'; }
    else if (p[0] === 'offline') {
      D.clearOfflineCache().then(function () { msg = 'Offline copy cleared.'; render(); });
      return;
    }
    render();
  }

  box.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-clear]') : null;
    if (!b || b.disabled) return;
    var what = b.getAttribute('data-clear');
    clearTimeout(armTimer);
    if (armed !== what) { armed = what; msg = ''; render(); armTimer = setTimeout(function () { armed = null; render(); }, 4000); return; }
    armed = null; run(what);
  });

  function open(on) {
    box.hidden = !on; toggle.setAttribute('aria-expanded', on ? 'true' : 'false');
    toggle.textContent = on ? 'Hide saved data' : 'Manage saved data';
    if (on) { msg = ''; armed = null; render(); }
  }
  toggle.addEventListener('click', function () { open(box.hidden); });
  if (location.hash === '#data') { open(true); box.scrollIntoView(); }
})();

/* Game finder: the player count dims games that don't fit, and "Surprise me" picks one of those that do. */
(function () {
  'use strict';

  var MIN = 2, MAX = 20, ID_STORE = { impostor: 'impostorWho:', pictionary: 'pictionary:', headsup: 'headsUp:', drawpass: 'drawPass:' };
  var players = 4, rolling = false, last = null;
  var out = document.getElementById('count'), msg = document.getElementById('pickMsg'), roll = document.getElementById('surprise');
  var fewer = document.getElementById('fewer'), more = document.getElementById('more');
  var cards = Array.prototype.slice.call(document.querySelectorAll('a.game'));

  function num(card, name) { return +card.getAttribute('data-' + name); }
  function fits(card) { return players >= num(card, 'min') && (players <= num(card, 'max') || card.hasAttribute('data-over')); }

  /** Is there an unfinished game to go back to? Pictionary keeps it in localStorage, the others in this tab. */
  function unfinished(id) {
    try {
      var g = JSON.parse((id === 'pictionary' ? localStorage : sessionStorage).getItem(ID_STORE[id] + 'game'));
      return !!g && !!g.phase && g.phase !== 'over' && g.phase !== 'results';
    } catch (e) { return false; }
  }

  function paint() {
    out.textContent = players + (players === MAX ? '+' : '') + ' players';
    fewer.disabled = rolling || players <= MIN;
    more.disabled = rolling || players >= MAX;
    cards.forEach(function (c) {
      var tag = c.querySelector('.tag'), ok = fits(c);
      if (!c.hasAttribute('data-tag')) c.setAttribute('data-tag', tag.textContent);
      c.classList.toggle('off', !ok);
      tag.textContent = !ok ? (players < num(c, 'min') ? 'Needs ' + num(c, 'min') + '+ players' : 'Up to ' + num(c, 'max') + ' players') :
        players > num(c, 'max') ? c.getAttribute('data-over') : c.getAttribute('data-tag');
      c.querySelector('.go').textContent = unfinished(c.getAttribute('data-id')) ? 'Continue' : 'Play';
    });
  }

  function clearPick() {
    msg.textContent = '';
    cards.forEach(function (c) { c.classList.remove('spot', 'picked'); });
  }

  function step(by) {
    if (rolling) return;
    players = Math.max(MIN, Math.min(MAX, players + by));
    clearPick();
    paint();
  }

  function land(card) {
    rolling = false; last = card;
    document.body.classList.remove('rolling');
    roll.disabled = false;
    cards.forEach(function (c) { c.classList.remove('spot'); });
    card.classList.add('picked');
    msg.textContent = 'Your game: ' + card.getAttribute('data-name');
    paint();
    card.focus({ preventScroll: true });
    if (card.scrollIntoView) card.scrollIntoView({ block: 'nearest' });
  }

  roll.addEventListener('click', function () {
    if (rolling) return;
    var pool = cards.filter(fits), fresh = pool.filter(function (c) { return c !== last; });
    if (!fresh.length) fresh = pool;
    var winner = fresh[Math.floor(Math.random() * fresh.length)];
    clearPick();
    if (pool.length < 2 || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) { land(winner); return; }
    rolling = true;
    roll.disabled = true;
    document.body.classList.add('rolling');
    paint();
    var left = pool.length * 2 + pool.indexOf(winner), i = 0;
    (function hop() {
      cards.forEach(function (c) { c.classList.toggle('spot', c === pool[i % pool.length]); });
      if (i === left) { setTimeout(function () { land(winner); }, 350); return; }
      i++;
      setTimeout(hop, 80 + 200 * Math.pow(i / left, 2));
    })();
  });
  fewer.addEventListener('click', function () { step(-1); });
  more.addEventListener('click', function () { step(1); });
  window.addEventListener('pageshow', paint); // also after the Back button, when a game may have been started
  document.getElementById('data').addEventListener('click', function () { setTimeout(paint, 0); });
  paint();
})();
