/* =========================================================================
   Impostor Who? — Storage
   localStorage  : settings, last player list, recently used words
   sessionStorage: the in-progress game (survives a refresh of this tab)
   Every access is wrapped so private browsing / blocked storage never
   breaks the game — it just stops persisting.
   ========================================================================= */
(function (global) {
  'use strict';

  var PREFIX = 'impostorWho:';
  var KEYS = {
    settings: PREFIX + 'settings',
    players: PREFIX + 'players',
    recent: PREFIX + 'recentWords',
    game: PREFIX + 'game'
  };
  var RECENT_LIMIT = 150;
  var GAME_VERSION = 1;

  var DEFAULT_SETTINGS = {
    impostors: 1,
    category: 'general',
    difficulty: 'easy',
    rounds: 3,
    hint: false,
    sound: true,
    clueSeconds: 30, // time each player has to say their clue
    guessSeconds: 30, // time a caught impostor has to guess the word
    revealMode: 'tap' // 'tap' | 'hold'
  };

  function store(kind) {
    try {
      var s = kind === 'session' ? global.sessionStorage : global.localStorage;
      var probe = PREFIX + 'probe';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return s;
    } catch (e) {
      return null;
    }
  }

  function read(kind, key, fallback) {
    var s = store(kind);
    if (!s) return fallback;
    try {
      var raw = s.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function write(kind, key, value) {
    var s = store(kind);
    if (!s) return false;
    try {
      s.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function remove(kind, key) {
    var s = store(kind);
    if (s) {
      try { s.removeItem(key); } catch (e) { /* ignore */ }
    }
  }

  var Storage = {
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,

    loadSettings: function () {
      var saved = read('local', KEYS.settings, {});
      var out = {};
      Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
        out[k] = saved && saved[k] !== undefined && typeof saved[k] === typeof DEFAULT_SETTINGS[k]
          ? saved[k]
          : DEFAULT_SETTINGS[k];
      });
      return out;
    },

    saveSettings: function (settings) {
      write('local', KEYS.settings, settings);
    },

    loadPlayers: function () {
      var list = read('local', KEYS.players, []);
      return Array.isArray(list) ? list.filter(function (n) { return typeof n === 'string'; }) : [];
    },

    savePlayers: function (names) {
      write('local', KEYS.players, names);
    },

    getRecentWords: function () {
      var list = read('local', KEYS.recent, []);
      return Array.isArray(list) ? list : [];
    },

    /** Most recent first; capped so the list never grows unbounded. */
    pushRecentWord: function (key) {
      var list = Storage.getRecentWords().filter(function (k) { return k !== key; });
      list.unshift(key);
      write('local', KEYS.recent, list.slice(0, RECENT_LIMIT));
    },

    saveGame: function (state) {
      if (!state) return;
      write('session', KEYS.game, { v: GAME_VERSION, savedAt: Date.now(), state: state });
    },

    loadGame: function () {
      var data = read('session', KEYS.game, null);
      if (!data || data.v !== GAME_VERSION || !data.state || !data.state.phase) return null;
      return data.state;
    },

    clearGame: function () {
      remove('session', KEYS.game);
    }
  };

  global.GameStorage = Storage;
})(typeof window !== 'undefined' ? window : globalThis);
