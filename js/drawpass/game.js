/* Draw & Pass – rules, no DOM. One plain-JSON state object; state.phase is 'pass' (the chain is being made) or
   'reveal'. The first player draws the secret word, the next guesses the drawing, the next draws that guess, and so
   on until everyone has had one turn. Each round a different player starts. */
(function (global) {
  'use strict';

  var MIN_PLAYERS = 3, MAX_PLAYERS = 12, MAX_GUESS = 40;

  function defaultSettings() {
    return { names: ['Player 1', 'Player 2', 'Player 3', 'Player 4'], seconds: 60, difficulty: 'easy', categories: [] };
  }

  function sanitizeSettings(raw) {
    var d = defaultSettings();
    if (!raw || typeof raw !== 'object') return d;
    if ([0, 30, 60, 90].indexOf(raw.seconds) >= 0) d.seconds = raw.seconds;
    if (['easy', 'medium', 'hard', 'mixed'].indexOf(raw.difficulty) >= 0) d.difficulty = raw.difficulty;
    if (Array.isArray(raw.categories)) d.categories = global.WordBank.parseCategories(raw.categories.join(','));
    if (Array.isArray(raw.names) && raw.names.length >= MIN_PLAYERS && raw.names.length <= MAX_PLAYERS) {
      d.names = raw.names.map(function (n) { return String(n).slice(0, 20); });
    }
    return d;
  }

  function newGame(settings) {
    var s = global.U.clone(settings);
    s.names = s.names.map(function (n, i) { return n.trim() || 'Player ' + (i + 1); });
    return { v: 1, settings: s, phase: 'pass', round: 1, starter: 0, word: '', steps: [], shown: 0 };
  }

  function stepType(i) { return i % 2 === 0 ? 'draw' : 'guess'; }
  function playerAt(g, i) { return (g.starter + i) % g.settings.names.length; }
  function nameAt(g, i) { return g.settings.names[playerAt(g, i)]; }

  /** What the current player has to draw: the secret word, or the guess before them. */
  function prompt(g) { return g.steps.length ? g.steps[g.steps.length - 1].value : g.word; }

  function setWord(g, word) {
    if (g.phase !== 'pass' || g.steps.length || g.word || !word) return false;
    g.word = word;
    return true;
  }

  /** Adds the current player's drawing (an image, or '' if they drew nothing) or guess. */
  function addStep(g, type, value) {
    if (g.phase !== 'pass' || !g.word || type !== stepType(g.steps.length)) return false;
    if (type === 'guess') {
      value = String(value).replace(/\s+/g, ' ').trim().slice(0, MAX_GUESS);
      if (!value) return false;
    }
    g.steps.push({ type: type, value: value });
    if (g.steps.length >= g.settings.names.length) { g.phase = 'reveal'; g.shown = 0; }
    return true;
  }

  function revealNext(g) {
    if (g.phase !== 'reveal' || g.shown >= g.steps.length) return false;
    g.shown++;
    return true;
  }
  function allShown(g) { return g.phase === 'reveal' && g.shown >= g.steps.length; }

  function nextRound(g) {
    if (!allShown(g)) return false;
    g.round++;
    g.starter = (g.starter + 1) % g.settings.names.length;
    g.word = ''; g.steps = []; g.shown = 0; g.phase = 'pass';
    return true;
  }

  function normal(t) {
    t = String(t).toLowerCase();
    if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return t.replace(/^\s*(the|an|a)\s+/, '').replace(/[\s'’\-.,!?&:]/g, '').replace(/s$/, '');
  }
  /** Compares ignoring capitals, accents, spaces, punctuation, a leading article and a final "s". */
  function sameWord(a, b) { return normal(a) === normal(b); }

  function lastGuess(g) {
    for (var i = g.steps.length - 1; i >= 0; i--) if (g.steps[i].type === 'guess') return g.steps[i].value;
    return '';
  }
  function survived(g) { return sameWord(g.word, lastGuess(g)); }

  /** Validates a saved game (returns null if anything is off). */
  function restore(raw) {
    if (!raw || raw.v !== 1 || !raw.settings || !Array.isArray(raw.settings.names) || !Array.isArray(raw.steps)) return null;
    var n = raw.settings.names.length, s = sanitizeSettings(raw.settings);
    if (s.names.length !== n || typeof raw.word !== 'string' || !(raw.round >= 1) || !(raw.starter >= 0 && raw.starter < n)) return null;
    var ok = raw.steps.every(function (x, i) {
      return x && x.type === stepType(i) && typeof x.value === 'string' &&
        (x.type === 'guess' ? x.value.length > 0 && x.value.length <= MAX_GUESS : /^(data:image\/png;base64,[A-Za-z0-9+\/=]+)?$/.test(x.value));
    });
    if (!ok || (raw.steps.length && !raw.word)) return null;
    if (raw.phase === 'reveal') { if (raw.steps.length !== n || !(raw.shown >= 0 && raw.shown <= n)) return null; }
    else if (raw.phase !== 'pass' || raw.steps.length >= n) return null;
    raw.settings = s;
    return raw;
  }

  global.DrawPassGame = {
    MIN_PLAYERS: MIN_PLAYERS, MAX_PLAYERS: MAX_PLAYERS, MAX_GUESS: MAX_GUESS,
    defaultSettings: defaultSettings, sanitizeSettings: sanitizeSettings, newGame: newGame, stepType: stepType,
    playerAt: playerAt, nameAt: nameAt, prompt: prompt, setWord: setWord, addStep: addStep, revealNext: revealNext,
    allShown: allShown, nextRound: nextRound, sameWord: sameWord, lastGuess: lastGuess, survived: survived, restore: restore
  };
})(typeof window !== 'undefined' ? window : globalThis);
