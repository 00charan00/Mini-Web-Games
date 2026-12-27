/* Heads-Up Guess – rules, no DOM. The game is one plain-JSON state object; state.phase drives everything:
     ready → playing → turn → ready … → over
   Without named players the game is endless (it stops when the players stop). */
(function (global) {
  'use strict';

  var MIN_PLAYERS = 2, MAX_PLAYERS = 12;
  var DIFFS = ['easy', 'medium', 'hard'];

  /* ---------- settings ---------- */
  function defaultSettings() {
    return { seconds: 60, difficulty: 'easy', categories: [], tilt: true, named: false, names: ['Player 1', 'Player 2'], rounds: 2 };
  }

  function sanitizeSettings(raw) {
    var d = defaultSettings();
    if (!raw || typeof raw !== 'object') return d;
    if ([30, 60, 90, 120].indexOf(raw.seconds) >= 0) d.seconds = raw.seconds;
    if (DIFFS.concat('mixed').indexOf(raw.difficulty) >= 0) d.difficulty = raw.difficulty;
    if (Array.isArray(raw.categories)) d.categories = global.WordBank.parseCategories(raw.categories.join(','));
    if (typeof raw.tilt === 'boolean') d.tilt = raw.tilt;
    if (typeof raw.named === 'boolean') d.named = raw.named;
    if ([1, 2, 3, 5].indexOf(raw.rounds) >= 0) d.rounds = raw.rounds;
    if (Array.isArray(raw.names) && raw.names.length >= MIN_PLAYERS && raw.names.length <= MAX_PLAYERS) {
      d.names = raw.names.map(function (n) { return String(n).slice(0, 20); });
    }
    return d;
  }

  /* ---------- words ---------- */

  /** Every matching word once, in random order, with recently used ones (hashes in `recent`) at the very end. */
  function buildDeck(settings, recent) {
    var seen = {}, old = {}, fresh = [], used = [];
    (recent || []).forEach(function (h) { old[h] = true; });
    (settings.difficulty === 'mixed' ? DIFFS : [settings.difficulty]).forEach(function (d) {
      global.WordBank.pool(settings.categories.join(','), d).forEach(function (w) {
        var h = wordKey(w.text);
        if (seen[h] || !global.WordSelector.isDrawable(w.text)) return; // long phrases don't fit on a forehead either
        seen[h] = true;
        (old[h] ? used : fresh).push(w.text);
      });
    });
    return global.U.shuffle(fresh).concat(global.U.shuffle(used));
  }

  function wordKey(text) { return global.U.hash(String(text).toLowerCase().trim()); }

  /* ---------- game ---------- */
  function newGame(settings) {
    var s = global.U.clone(settings);
    return {
      v: 1, settings: s, phase: 'ready', turn: 0, words: [], best: 0,
      players: s.named ? s.names.map(function (n, i) { return { name: n.trim() || 'Player ' + (i + 1), score: 0 }; }) : []
    };
  }

  function player(g) { return g.players.length ? g.players[g.turn % g.players.length] : null; }
  function round(g) { return g.players.length ? Math.floor(g.turn / g.players.length) + 1 : g.turn + 1; }
  function isLastTurn(g) { return g.players.length > 0 && g.turn + 1 >= g.players.length * g.settings.rounds; }
  function score(g) { return g.words.filter(function (w) { return w.ok; }).length; }

  function startTurn(g) {
    if (g.phase !== 'ready') return false;
    g.words = []; g.phase = 'playing';
    return true;
  }
  function answer(g, text, ok) {
    if (g.phase !== 'playing') return false;
    g.words.push({ text: text, ok: !!ok });
    return true;
  }
  function endTurn(g) {
    if (g.phase !== 'playing') return false;
    g.phase = 'turn';
    return true;
  }
  /** Fixes a wrong tilt or tap after the turn. */
  function toggleWord(g, i) {
    if (g.phase !== 'turn' || !g.words[i]) return false;
    g.words[i].ok = !g.words[i].ok;
    return true;
  }
  /** Banks the turn's score, then moves to the next player or the final scores. */
  function nextTurn(g) {
    if (g.phase !== 'turn') return false;
    var p = player(g), n = score(g), last = isLastTurn(g);
    if (p) p.score += n;
    g.best = Math.max(g.best, n);
    g.words = [];
    if (last) { g.phase = 'over'; return true; }
    g.turn++; g.phase = 'ready';
    return true;
  }

  function ranking(g) {
    return g.players.map(function (p) {
      return { name: p.name, score: p.score, rank: 1 + g.players.filter(function (q) { return q.score > p.score; }).length };
    }).sort(function (a, b) { return a.rank - b.rank; });
  }

  /** Validates a saved game. An interrupted turn starts again from "ready". */
  function restore(raw) {
    function count(n) { return typeof n === 'number' && isFinite(n) && n >= 0 && Math.floor(n) === n; }
    if (!raw || raw.v !== 1 || !raw.settings || ['ready', 'playing', 'turn', 'over'].indexOf(raw.phase) < 0) return null;
    if (!count(raw.turn) || !count(raw.best) || !Array.isArray(raw.players) || !Array.isArray(raw.words)) return null;
    if (raw.players.length && (raw.players.length < MIN_PLAYERS || raw.players.length > MAX_PLAYERS)) return null;
    if (!raw.players.every(function (p) { return p && typeof p.name === 'string' && count(p.score); })) return null;
    if (!raw.words.every(function (w) { return w && typeof w.text === 'string' && typeof w.ok === 'boolean'; })) return null;
    raw.settings = sanitizeSettings(raw.settings);
    if (raw.phase === 'playing') { raw.phase = 'ready'; raw.words = []; }
    return raw;
  }

  /* ---------- tilt ---------- */

  /**
   * Which way is up, as seen by the phone: x = towards its right edge, y = its top edge, z = out of the screen.
   * Works the same in portrait and landscape and on iOS and Android, unlike the raw angles.
   */
  function upVector(beta, gamma) {
    var b = beta * Math.PI / 180, c = gamma * Math.PI / 180;
    return { x: -Math.cos(b) * Math.sin(c), y: Math.sin(b), z: Math.cos(b) * Math.cos(c) };
  }

  var TILTED = 0.7, UPRIGHT = 0.42; // about 45° and 25° away from vertical

  /** Turns readings of z into answers. The phone must come back upright before the next answer counts. */
  function tiltDetector() {
    var armed = false;
    return {
      read: function (z) {
        if (Math.abs(z) < UPRIGHT) { armed = true; return null; }
        if (!armed || Math.abs(z) < TILTED) return null;
        armed = false;
        return z < 0 ? 'correct' : 'pass'; // screen to the floor = correct, to the ceiling = pass
      },
      reset: function () { armed = false; }
    };
  }

  global.HeadsUpGame = {
    MIN_PLAYERS: MIN_PLAYERS, MAX_PLAYERS: MAX_PLAYERS, UPRIGHT: UPRIGHT,
    defaultSettings: defaultSettings, sanitizeSettings: sanitizeSettings, buildDeck: buildDeck, wordKey: wordKey,
    newGame: newGame, player: player, round: round, isLastTurn: isLastTurn, score: score, startTurn: startTurn,
    answer: answer, endTurn: endTurn, toggleWord: toggleWord, nextTurn: nextTurn, ranking: ranking, restore: restore,
    upVector: upVector, tiltDetector: tiltDetector
  };
})(typeof window !== 'undefined' ? window : globalThis);
