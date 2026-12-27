/* Pictionary rules engine: plain JSON state, no DOM.
   Individual play: every player has a score. Each turn one player draws and everybody else guesses.
   state.phase:  intro -> pass -> choose -> reveal -> draw -> (pick ->) result -> next turn's intro ... -> over
   Every transition checks the current phase first and returns false when it is wrong, so repeated
   clicks can never score a turn twice.

   Party mode (state.mode 'party'): no players or scores, just a word to draw for whoever holds the phone.
   state.phase:  pass -> reveal -> draw -> result -> next person's pass ... -> over
   The number of players is unknown, so the group says when a round is over (next(st, true)).

   PRIVACY: the secret word lives in state.turn.word only between "choose" and "result". serialize()
   never writes it to storage during those phases. "Used" words are remembered as hashes. */
(function (global) {
  'use strict';

  var MAX_PLAYERS = 12, MIN_PLAYERS = 2;
  var COLORS = ['#ef476f', '#118ab2', '#06b57f', '#f4b400', '#8e5cf5', '#ff7a3d', '#14b8a6', '#ec4899', '#84cc16', '#3b82f6', '#a16207', '#64748b'];
  var PHASES = ['intro', 'pass', 'choose', 'reveal', 'draw', 'pick', 'result', 'over'];
  var SECRET_PHASES = ['pass', 'choose', 'reveal', 'draw', 'pick']; // never restored mid-turn
  var DIFFICULTIES = ['easy', 'medium', 'hard', 'mixed'];
  var ONE_COLORS = ['#e63946', '#1d4ed8', '#16a34a', '#7c3aed', '#ea580c', '#111111'];

  var CHALLENGES = [
    { id: 'weak', icon: '🖐️', text: 'Draw with your non-dominant hand.' },
    { id: 'nolift', icon: '〰️', text: 'Draw without lifting your pencil: one continuous line!' },
    { id: 'eyes', icon: '🙈', text: 'Draw with your eyes closed.' },
    { id: 'onecolor', icon: '🎨', text: 'Draw using only one colour.' },
    { id: 'shapes', icon: '🔷', text: 'Draw using only shapes (circles, squares, triangles).' }
  ];

  function defaultSettings() {
    var players = [];
    for (var i = 0; i < MAX_PLAYERS; i++) players.push({ name: 'Player ' + (i + 1), color: COLORS[i] });
    return {
      playerCount: 4, players: players,
      rounds: 2, partyRounds: 3, duration: 60, difficulty: 'mixed', categories: [],
      points: 10, noFindPenalty: 5, skipPenalty: 0, difficultyMultiplier: false, winTarget: 0,
      customWords: true, challenge: false, revealSecs: 8,
      autoStart: true, allowSkip: true, allowPause: true, allowUndo: true, allowShapes: true, allowEraser: true,
      challenges: CHALLENGES.map(function (c) { return c.id; }), challengeChance: 100, avoidRepeats: true
    };
  }

  /** Merges untrusted/stored settings into a complete, in-range settings object. */
  function sanitizeSettings(raw) {
    var d = defaultSettings();
    if (!raw || typeof raw !== 'object') return d;
    var s = d;
    s.playerCount = U.toInt(raw.playerCount, d.playerCount, MIN_PLAYERS, MAX_PLAYERS);
    s.rounds = U.toInt(raw.rounds, d.rounds, 1, 30);
    s.partyRounds = U.toInt(raw.partyRounds, d.partyRounds, 1, 30);
    s.duration = U.toInt(raw.duration, d.duration, 10, 600);
    s.difficulty = DIFFICULTIES.indexOf(raw.difficulty) >= 0 ? raw.difficulty : d.difficulty;
    s.categories = Array.isArray(raw.categories)
      ? raw.categories.filter(function (c, i, a) { return typeof c === 'string' && a.indexOf(c) === i; }).slice(0, 40) : [];
    s.points = U.toInt(raw.points, d.points, 1, 1000);
    s.noFindPenalty = U.toInt(raw.noFindPenalty, d.noFindPenalty, 0, 1000);
    s.skipPenalty = U.toInt(raw.skipPenalty, 0, 0, 1000);
    s.difficultyMultiplier = !!raw.difficultyMultiplier;
    s.winTarget = U.toInt(raw.winTarget, 0, 0, 10000);
    s.customWords = raw.customWords !== false;
    s.challenge = !!raw.challenge;
    s.revealSecs = U.toInt(raw.revealSecs, d.revealSecs, 3, 20);
    ['autoStart', 'allowSkip', 'allowPause', 'allowUndo', 'allowShapes', 'allowEraser', 'avoidRepeats'].forEach(function (k) {
      s[k] = raw[k] !== false;
    });
    s.challengeChance = U.toInt(raw.challengeChance, 100, 5, 100);
    var ids = Array.isArray(raw.challenges) ? raw.challenges.filter(function (id) { return !!challengeOf(id); }) : [];
    s.challenges = ids.length ? ids : CHALLENGES.map(function (c) { return c.id; });
    if (Array.isArray(raw.players)) {
      for (var i = 0; i < MAX_PLAYERS && i < raw.players.length; i++) {
        var p = raw.players[i];
        if (!p || typeof p !== 'object') continue;
        if (typeof p.name === 'string' && p.name.trim()) s.players[i].name = p.name.trim().slice(0, 20);
      }
    }
    return s;
  }

  /* ---------------------------------------------------------------- state creation */

  /** The chain of drawers: every player draws once per round, in a fresh random order each round. */
  function buildOrder(n, rounds) {
    var idx = [], order = [], r, i;
    for (i = 0; i < n; i++) idx.push(i);
    for (r = 0; r < rounds; r++) {
      var round = U.shuffle(idx);
      // nobody draws twice in a row across a round boundary
      if (order.length && n > 1 && round[0] === order[order.length - 1]) {
        var k = 1 + Math.floor(Math.random() * (n - 1)), tmp = round[0];
        round[0] = round[k]; round[k] = tmp;
      }
      order = order.concat(round);
    }
    return order;
  }

  function newTurn(st) {
    var s = st.settings, n = st.players.length;
    var idx = st.turnIndex;
    var turn = {
      index: idx, round: Math.floor(idx / n) + 1, drawer: st.order[idx],
      word: null, category: '', difficulty: '',
      challenge: (s.challenge && Math.random() * 100 < s.challengeChance) ? U.pick(s.challenges) : null, challengeColor: null,
      outcome: null, finder: null, timeTaken: 0, points: 0, drawerChange: 0, scored: false, remaining: 0
    };
    if (turn.challenge === 'onecolor') turn.challengeColor = U.pick(ONE_COLORS);
    st.turn = turn;
    st.phase = 'intro';
  }

  function emptyStats() { return { played: 0, found: 0, skipped: 0, timeups: 0 }; }

  function create(settings) {
    var s = sanitizeSettings(settings);
    var players = [];
    for (var i = 0; i < s.playerCount; i++) {
      players.push({ name: s.players[i].name, color: s.players[i].color, score: 0, found: 0, drawn: 0, stumped: 0 });
    }
    var st = {
      v: 2, id: U.uid(), settings: s, players: players,
      order: buildOrder(players.length, s.rounds),
      totalTurns: s.rounds * players.length, turnIndex: 0, phase: 'intro', turn: null,
      used: [], recycled: false, stats: emptyStats()
    };
    newTurn(st);
    return st;
  }

  function newPartyTurn(st) {
    st.turn = { index: st.turnIndex, round: st.round, word: null, category: '', difficulty: '', challenge: null, challengeColor: null, outcome: null };
    st.phase = 'pass';
  }

  function createParty(settings) {
    var st = {
      v: 2, id: U.uid(), mode: 'party', settings: sanitizeSettings(settings),
      round: 1, turnIndex: 0, phase: 'pass', turn: null, used: [], recycled: false
    };
    newPartyTurn(st);
    return st;
  }

  /* ---------------------------------------------------------------- transitions */

  function toPass(st) {
    if (st.phase !== 'intro') return false;
    st.phase = 'pass';
    return true;
  }

  /** "I'm ready": offer the artist three words to choose from. In party mode one word is given straight away. */
  function ready(st, custom) {
    if (st.phase !== 'pass') return false;
    var party = st.mode === 'party';
    var opts = global.WordSelector.options(st.settings, custom, st.settings.avoidRepeats ? st.used : [], party ? 1 : 3);
    if (!opts.length) return false;
    st.turn.options = opts;
    st.phase = 'choose';
    return party ? chooseWord(st, 0) : true;
  }

  /** The artist picks one of the offered words and moves to the reveal screen. */
  function chooseWord(st, i) {
    if (st.phase !== 'choose') return false;
    var t = st.turn, w = t.options && t.options[i];
    if (!w) return false;
    if (w.recycled) st.recycled = true;
    if (st.settings.avoidRepeats) global.WordSelector.markUsed(st.used, w);
    t.word = w.text; t.category = w.categoryName; t.difficulty = w.difficulty;
    t.options = null;
    st.phase = 'reveal';
    return true;
  }

  function startDrawing(st) {
    if (st.phase !== 'reveal') return false;
    st.phase = 'draw';
    return true;
  }

  function settle(st) {
    var o = st.turn.outcome;
    st.stats.played++;
    st.players[st.turn.drawer].drawn++;
    if (o === 'found') st.stats.found++;
    else if (o === 'skip') st.stats.skipped++;
    else st.stats.timeups++;
    st.phase = 'result';
  }

  /** outcome: 'found' | 'timeup' | 'skip'. 'found' moves on to "pick" so the artist names who guessed it.
      Party mode: 'done' | 'timeup'. */
  function finishTurn(st, outcome, remainingMs) {
    if (st.phase !== 'draw') return false;
    var t = st.turn;
    if (st.mode === 'party') {
      if (outcome !== 'done' && outcome !== 'timeup') return false;
      t.outcome = outcome;
      st.phase = 'result';
      return true;
    }
    if (t.scored || ['found', 'timeup', 'skip'].indexOf(outcome) < 0) return false;
    if (outcome === 'skip' && !st.settings.allowSkip) return false;
    var dur = st.settings.duration * 1000;
    var rem = outcome === 'timeup' ? 0 : U.clamp(remainingMs || 0, 0, dur);
    t.timeTaken = Math.round((dur - rem) / 100) / 10;
    t.remaining = rem;
    if (outcome === 'found') {
      st.phase = 'pick';
      return true;
    }
    t.scored = true;
    t.outcome = outcome;
    var drawer = st.players[t.drawer];
    if (outcome === 'timeup') {
      // nobody found it: the only case where the drawer loses points
      t.drawerChange = -st.settings.noFindPenalty;
      drawer.stumped++;
    } else {
      t.drawerChange = -st.settings.skipPenalty;
    }
    drawer.score += t.drawerChange;
    settle(st);
    return true;
  }

  /** The artist names who guessed it. finderIdx = null means "nobody actually got it". */
  function pickFinder(st, finderIdx) {
    if (st.phase !== 'pick') return false;
    var t = st.turn;
    if (t.scored) return false;
    if (finderIdx === null || finderIdx === undefined) {
      t.scored = true; t.outcome = 'timeup';
      t.drawerChange = -st.settings.noFindPenalty;
      st.players[t.drawer].score += t.drawerChange;
      st.players[t.drawer].stumped++;
      settle(st);
      return true;
    }
    if (typeof finderIdx !== 'number' || finderIdx === t.drawer || !st.players[finderIdx]) return false;
    t.scored = true; t.outcome = 'found'; t.finder = finderIdx;
    var p = global.Scoring.points(st.settings, t.remaining, t.difficulty);
    t.points = p.finder; t.drawerChange = 0;
    st.players[finderIdx].score += p.finder;
    st.players[finderIdx].found++;
    st.players[t.drawer].score += t.drawerChange;
    settle(st);
    return true;
  }

  /** endRound is only used in party mode: everyone has drawn, so start the next round (or finish). */
  function next(st, endRound) {
    if (st.phase !== 'result') return false;
    if (st.mode === 'party') {
      if (endRound) {
        if (st.round >= st.settings.partyRounds) { st.phase = 'over'; return true; }
        st.round++;
      }
      st.turnIndex++;
      newPartyTurn(st);
      return true;
    }
    var target = st.settings.winTarget, endOfRound = (st.turnIndex + 1) % st.players.length === 0;
    var reached = target > 0 && endOfRound && st.players.some(function (t) { return t.score >= target; });
    if (st.turnIndex + 1 >= st.totalTurns || reached) { st.phase = 'over'; return true; }
    st.turnIndex++;
    newTurn(st);
    return true;
  }

  /* ---------------------------------------------------------------- persistence */

  function serialize(st) {
    var copy = U.clone(st);
    if (copy.turn && (copy.phase === 'intro' || SECRET_PHASES.indexOf(copy.phase) >= 0)) { copy.turn.word = null; copy.turn.options = null; }
    return copy;
  }

  function isValidParty(st) {
    if (['pass', 'reveal', 'draw', 'result', 'over'].indexOf(st.phase) < 0) return false;
    if (!(st.round >= 1) || !(st.turnIndex >= 0) || !Array.isArray(st.used) || !st.turn) return false;
    return !(st.phase === 'result' || st.phase === 'over') || typeof st.turn.word === 'string';
  }

  function isValid(st) {
    try {
      if (!st || st.v !== 2 || typeof st.settings !== 'object') return false;
      if (st.mode === 'party') return isValidParty(st);
      if (!Array.isArray(st.players) || st.players.length < MIN_PLAYERS || st.players.length > MAX_PLAYERS) return false;
      var ok = st.players.every(function (t) {
        return t && typeof t.name === 'string' && U.isHex(t.color) && isFinite(t.score);
      });
      if (!ok || PHASES.indexOf(st.phase) < 0) return false;
      if (!(st.totalTurns > 0) || !(st.turnIndex >= 0) || st.turnIndex >= st.totalTurns) return false;
      if (!Array.isArray(st.order) || st.order.length !== st.totalTurns) return false;
      if (!st.order.every(function (i) { return i >= 0 && i < st.players.length; })) return false;
      if (!Array.isArray(st.used) || !st.stats || !st.turn) return false;
      if (!(st.turn.drawer >= 0 && st.turn.drawer < st.players.length)) return false;
      if ((st.phase === 'result' || st.phase === 'over') && typeof st.turn.word !== 'string') return false;
      return true;
    } catch (e) { return false; }
  }

  /** Prepares a saved game for resuming. A turn that was in progress restarts at its announcement. */
  function restore(st) {
    if (!isValid(st)) return null;
    st.settings = sanitizeSettings(st.settings);
    if (SECRET_PHASES.indexOf(st.phase) >= 0) { if (st.mode === 'party') newPartyTurn(st); else newTurn(st); }
    return st;
  }

  function challengeOf(id) {
    for (var i = 0; i < CHALLENGES.length; i++) if (CHALLENGES[i].id === id) return CHALLENGES[i];
    return null;
  }

  global.Game = {
    MAX_PLAYERS: MAX_PLAYERS, MIN_PLAYERS: MIN_PLAYERS, COLORS: COLORS, CHALLENGES: CHALLENGES,
    defaultSettings: defaultSettings, sanitizeSettings: sanitizeSettings,
    create: create, createParty: createParty,
    toPass: toPass, ready: ready, chooseWord: chooseWord, startDrawing: startDrawing, finishTurn: finishTurn,
    pickFinder: pickFinder, next: next,
    serialize: serialize, isValid: isValid, restore: restore, challengeOf: challengeOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
