/* Shared data management for every game (ES5, global `DataManager`).
   Everything the games remember lives in the browser: localStorage for settings and saved lists, and for
   Pictionary's game in progress; sessionStorage for the other games in progress. This module lists what is
   stored per game, shows how much space it takes and clears it. Nothing is ever sent anywhere. */
(function (global) {
  'use strict';

  var GAMES = [
    { id: 'impostor', name: 'Impostor Who?', icon: '🕵️', prefix: 'impostorWho:', items: [
      { id: 'game', label: 'Game in progress', desc: 'The unfinished game (this tab only).', store: 'session', keys: ['impostorWho:game'] },
      { id: 'players', label: 'Saved player names', desc: 'The last list of players you entered.', store: 'local', keys: ['impostorWho:players'] },
      { id: 'settings', label: 'Game settings', desc: 'Impostors, rounds, category, difficulty and sound.', store: 'local', keys: ['impostorWho:settings'] },
      { id: 'recent', label: 'Recently used words', desc: 'Used to avoid repeating words.', store: 'local', keys: ['impostorWho:recentWords'] }
    ] },
    { id: 'pictionary', name: 'Pictionary', icon: '🎨', prefix: 'pictionary:', items: [
      { id: 'game', label: 'Game in progress', desc: 'The unfinished game and its scores.', store: 'local', keys: ['pictionary:game'] },
      { id: 'settings', label: 'Players & rules', desc: 'Player names and your last game options.', store: 'local', keys: ['pictionary:settings'] },
      { id: 'custom', label: 'Custom words', desc: 'Words you added yourself.', store: 'local', keys: ['pictionary:customWords'] },
      { id: 'look', label: 'Theme & sound', desc: 'Dark mode and sound choices.', store: 'local', keys: ['pictionary:theme', 'pictionary:sound'] }
    ] },
    { id: 'headsup', name: 'Heads-Up Guess', icon: '🙆', prefix: 'headsUp:', items: [
      { id: 'game', label: 'Game in progress', desc: 'The unfinished game (this tab only).', store: 'session', keys: ['headsUp:game'] },
      { id: 'settings', label: 'Players & rules', desc: 'Player names and your last game options.', store: 'local', keys: ['headsUp:settings'] },
      { id: 'recent', label: 'Recently used words', desc: 'Used to avoid repeating words.', store: 'local', keys: ['headsUp:recent'] },
      { id: 'look', label: 'Theme & sound', desc: 'Dark mode and sound choices.', store: 'local', keys: ['headsUp:theme', 'headsUp:sound'] }
    ] },
    { id: 'drawpass', name: 'Draw & Pass', icon: '🖍️', prefix: 'drawPass:', items: [
      { id: 'game', label: 'Game in progress', desc: 'The unfinished game and its drawings (this tab only).', store: 'session', keys: ['drawPass:game'] },
      { id: 'settings', label: 'Players & rules', desc: 'Player names and your last game options.', store: 'local', keys: ['drawPass:settings'] },
      { id: 'recent', label: 'Recently used words', desc: 'Used to avoid repeating words.', store: 'local', keys: ['drawPass:recent'] },
      { id: 'look', label: 'Theme & sound', desc: 'Dark mode and sound choices.', store: 'local', keys: ['drawPass:theme', 'drawPass:sound'] }
    ] }
  ];

  function area(kind) {
    try { return kind === 'session' ? global.sessionStorage : global.localStorage; } catch (e) { return null; }
  }

  function bytesOf(kind, keys) {
    var s = area(kind), n = 0;
    if (!s) return 0;
    keys.forEach(function (k) {
      try { var v = s.getItem(k); if (v !== null) n += (k.length + v.length) * 2; } catch (e) { /* ignore */ }
    });
    return n;
  }

  function removeKeys(kind, keys) {
    var s = area(kind);
    if (!s) return;
    keys.forEach(function (k) { try { s.removeItem(k); } catch (e) { /* ignore */ } });
  }

  function game(id) {
    for (var i = 0; i < GAMES.length; i++) if (GAMES[i].id === id) return GAMES[i];
    return null;
  }

  /** Every key in a storage area that starts with a game's prefix (catches keys the item list doesn't know). */
  function sweep(kind, prefix) {
    var s = area(kind), found = [];
    if (!s) return found;
    try {
      for (var i = 0; i < s.length; i++) { var k = s.key(i); if (k && k.indexOf(prefix) === 0) found.push(k); }
    } catch (e) { /* ignore */ }
    return found;
  }

  /** Items of one game with their current size in bytes. */
  function list(gameId) {
    var g = game(gameId);
    return g ? g.items.map(function (it) {
      return { id: it.id, label: it.label, desc: it.desc, bytes: bytesOf(it.store, it.keys) };
    }) : [];
  }

  function clearItem(gameId, itemId) {
    var g = game(gameId);
    if (!g) return;
    g.items.forEach(function (it) { if (it.id === itemId) removeKeys(it.store, it.keys); });
  }

  /** Removes everything one game has stored, including unknown keys with its prefix. */
  function clearGame(gameId) {
    var g = game(gameId);
    if (!g) return;
    ['local', 'session'].forEach(function (kind) { removeKeys(kind, sweep(kind, g.prefix)); });
  }

  function clearAll() { GAMES.forEach(function (g) { clearGame(g.id); }); }

  function totalBytes(gameId) {
    return list(gameId).reduce(function (n, it) { return n + it.bytes; }, 0);
  }

  function format(bytes) {
    if (!bytes) return 'Empty';
    if (bytes < 1024) return bytes + ' B';
    return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB';
  }

  /** Deletes the offline copy of the site (Cache Storage) and the service worker. Games reload from the network. */
  function clearOfflineCache() {
    var jobs = [];
    try {
      if (global.caches && global.caches.keys) {
        jobs.push(global.caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return global.caches['delete'](k); })); }));
      }
      if (global.navigator && global.navigator.serviceWorker && global.navigator.serviceWorker.getRegistrations) {
        jobs.push(global.navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
      }
    } catch (e) { /* unsupported */ }
    return Promise.all(jobs);
  }

  global.DataManager = {
    GAMES: GAMES, list: list, totalBytes: totalBytes, format: format,
    clearItem: clearItem, clearGame: clearGame, clearAll: clearAll, clearOfflineCache: clearOfflineCache
  };
})(typeof window !== 'undefined' ? window : globalThis);
