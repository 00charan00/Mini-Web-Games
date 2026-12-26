/* Pictionary rules engine: plain JSON state, no DOM.
   state.phase:  intro -> pass -> reveal -> draw -> (steal ->) result -> next turn's intro ... -> over
   Every transition checks the current phase first and returns false when it is wrong, so repeated
   clicks can never score a turn twice.

   PRIVACY: the secret word lives in state.turn.word only between "reveal" and "result". serialize()
   never writes it to storage during those phases. "Used" words are remembered as hashes. */
(function (global) {
  'use strict';

  var MAX_TEAMS = 6, MIN_TEAMS = 2, MAX_PLAYERS = 8;
  var COLORS = ['#ef476f', '#118ab2', '#06b57f', '#f4b400', '#8e5cf5', '#ff7a3d'];
  var NAMES = ['Red Rockets', 'Blue Bolts', 'Green Goblins', 'Yellow Yetis', 'Purple Pandas', 'Orange Owls'];
  var PHASES = ['intro', 'pass', 'reveal', 'draw', 'steal', 'result', 'over'];
  var SECRET_PHASES = ['pass', 'reveal', 'draw', 'steal']; // never restored mid-turn
  var MODES = ['classic', 'steal', 'allplay'];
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
    var teams = [];
    for (var i = 0; i < MAX_TEAMS; i++) teams.push({ name: NAMES[i], color: COLORS[i], players: [] });
    return {
      teamCount: 2, playersPerTeam: 3, teams: teams, randomOrder: false,
      rounds: 3, duration: 60, difficulty: 'mixed', categories: [],
      points: 10, speedBonus: false, steal: false, stealPoints: 5, stealTime: 15,
      customWords: true, mode: 'classic', challenge: false, revealSecs: 8,
      // rule details
      speedBonusPct: 50, difficultyMultiplier: false, skipPenalty: 0, timeupPenalty: 0, winTarget: 0,
      autoStart: true, allowSkip: true, allowPause: true, allowUndo: true, allowShapes: true, allowEraser: true,
      stealMode: 'all', stealOnSkip: true, artistOrder: 'rotate',
      challenges: CHALLENGES.map(function (c) { return c.id; }), challengeChance: 100, avoidRepeats: true
    };
  }

  /** Merges untrusted/stored settings into a complete, in-range settings object. */
  function sanitizeSettings(raw) {
    var d = defaultSettings();
    if (!raw || typeof raw !== 'object') return d;
    var s = d;
    s.teamCount = U.toInt(raw.teamCount, d.teamCount, MIN_TEAMS, MAX_TEAMS);
    s.playersPerTeam = U.toInt(raw.playersPerTeam, d.playersPerTeam, 1, MAX_PLAYERS);
    s.randomOrder = !!raw.randomOrder;
    s.rounds = U.toInt(raw.rounds, d.rounds, 1, 30);
    s.duration = U.toInt(raw.duration, d.duration, 10, 600);
    s.difficulty = DIFFICULTIES.indexOf(raw.difficulty) >= 0 ? raw.difficulty : d.difficulty;
    s.categories = Array.isArray(raw.categories)
      ? raw.categories.filter(function (c, i, a) { return typeof c === 'string' && a.indexOf(c) === i; }).slice(0, 40) : [];
    s.points = U.toInt(raw.points, d.points, 1, 1000);
    s.speedBonus = !!raw.speedBonus;
    s.steal = !!raw.steal;
    s.stealPoints = U.toInt(raw.stealPoints, d.stealPoints, 1, 1000);
    s.stealTime = U.toInt(raw.stealTime, d.stealTime, 5, 120);
    s.customWords = raw.customWords !== false;
    s.mode = MODES.indexOf(raw.mode) >= 0 ? raw.mode : d.mode;
    s.challenge = !!raw.challenge;
    s.revealSecs = U.toInt(raw.revealSecs, d.revealSecs, 3, 20);
    s.speedBonusPct = U.toInt(raw.speedBonusPct, d.speedBonusPct, 5, 100);
    s.difficultyMultiplier = !!raw.difficultyMultiplier;
    s.skipPenalty = U.toInt(raw.skipPenalty, 0, 0, 1000);
    s.timeupPenalty = U.toInt(raw.timeupPenalty, 0, 0, 1000);
    s.winTarget = U.toInt(raw.winTarget, 0, 0, 10000);
    ['autoStart', 'allowSkip', 'allowPause', 'allowUndo', 'allowShapes', 'allowEraser', 'avoidRepeats', 'stealOnSkip'].forEach(function (k) {
      s[k] = raw[k] !== false;
    });
    s.stealMode = raw.stealMode === 'next' ? 'next' : 'all';
    s.artistOrder = raw.artistOrder === 'random' ? 'random' : 'rotate';
    s.challengeChance = U.toInt(raw.challengeChance, 100, 5, 100);
    var ids = Array.isArray(raw.challenges) ? raw.challenges.filter(function (id) { return !!challengeOf(id); }) : [];
    s.challenges = ids.length ? ids : CHALLENGES.map(function (c) { return c.id; });
    if (Array.isArray(raw.teams)) {
      for (var i = 0; i < MAX_TEAMS && i < raw.teams.length; i++) {
        var t = raw.teams[i];
        if (!t || typeof t !== 'object') continue;
        if (typeof t.name === 'string' && t.name.trim()) s.teams[i].name = t.name.trim().slice(0, 24);
        if (U.isHex(t.color)) s.teams[i].color = t.color;
        if (Array.isArray(t.players)) {
          s.teams[i].players = t.players.slice(0, MAX_PLAYERS).map(function (p) { return String(p == null ? '' : p).slice(0, 20); });
        }
      }
    }
    if (s.mode === 'steal') s.steal = true;
    if (s.mode === 'classic' && s.steal) s.mode = 'steal';
    return s;
  }

  /* ---------------------------------------------------------------- state creation */

  function newTurn(st) {
    var s = st.settings, n = st.teams.length;
    var idx = st.turnIndex;
    var round = Math.floor(idx / n) + 1;
    var teamIdx = idx % n;
    var players = st.teams[teamIdx].players;
    var turn = {
      index: idx, round: round, teamIdx: teamIdx,
      artist: !players.length ? null
        : s.artistOrder === 'random' ? U.pick(players) : players[(round - 1) % players.length],
      word: null, category: '', difficulty: '',
      challenge: (s.challenge && Math.random() * 100 < s.challengeChance) ? U.pick(s.challenges) : null, challengeColor: null,
      outcome: null, timeTaken: 0, points: 0, bonus: 0, penalty: 0, stolenBy: null, stealPoints: 0, scored: false
    };
    if (turn.challenge === 'onecolor') turn.challengeColor = U.pick(ONE_COLORS);
    st.turn = turn;
    st.phase = 'intro';
  }

  function emptyStats() { return { played: 0, correct: 0, skipped: 0, timeups: 0, steals: 0 }; }

  function create(settings) {
    var s = sanitizeSettings(settings);
    var teams = [];
    for (var i = 0; i < s.teamCount; i++) {
      var t = s.teams[i];
      teams.push({
        name: t.name, color: t.color, score: 0, correct: 0, steals: 0,
        players: t.players.map(function (p) { return p.trim(); }).filter(Boolean)
      });
    }
    if (s.randomOrder) teams = U.shuffle(teams);
    var st = {
      v: 1, id: U.uid(), settings: s, teams: teams,
      totalTurns: s.rounds * teams.length, turnIndex: 0, phase: 'intro', turn: null,
      used: [], roundWord: null, recycled: false, stats: emptyStats()
    };
    newTurn(st);
    return st;
  }

  /** Same teams, same order, same settings: scores and progress reset. */
  function rematch(st) {
    st.teams.forEach(function (t) { t.score = 0; t.correct = 0; t.steals = 0; });
    st.turnIndex = 0; st.used = []; st.roundWord = null; st.recycled = false;
    st.stats = emptyStats(); st.id = U.uid();
    newTurn(st);
    return st;
  }

  /* ---------------------------------------------------------------- transitions */

  function toPass(st) {
    if (st.phase !== 'intro') return false;
    st.phase = 'pass';
    return true;
  }

  /** "I'm ready": choose the secret word and move to the reveal screen. */
  function ready(st, custom) {
    if (st.phase !== 'pass') return false;
    var t = st.turn, w = null;
    if (st.settings.mode === 'allplay' && st.roundWord && st.roundWord.round === t.round) {
      w = st.roundWord.w; // every team draws the same word within a round
    } else {
      w = global.WordSelector.pick(st.settings, custom, st.settings.avoidRepeats ? st.used : []);
      if (!w) return false;
      if (w.recycled) st.recycled = true;
      if (st.settings.mode === 'allplay') st.roundWord = { round: t.round, w: w };
    }
    t.word = w.text; t.category = w.categoryName; t.difficulty = w.difficulty;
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
    if (o === 'correct') st.stats.correct++;
    else if (o === 'skip') st.stats.skipped++;
    else st.stats.timeups++;
    if (st.turn.stolenBy !== null) st.stats.steals++;
    st.phase = 'result';
  }

  /** outcome: 'correct' | 'timeup' | 'skip'. Scores at most once per turn. */
  function finishTurn(st, outcome, remainingMs) {
    if (st.phase !== 'draw') return false;
    var t = st.turn;
    if (t.scored || ['correct', 'timeup', 'skip'].indexOf(outcome) < 0) return false;
    if (outcome === 'skip' && !st.settings.allowSkip) return false;
    t.scored = true;
    var dur = st.settings.duration * 1000;
    var rem = outcome === 'timeup' ? 0 : U.clamp(remainingMs || 0, 0, dur);
    t.timeTaken = Math.round((dur - rem) / 100) / 10;
    t.outcome = outcome;
    if (outcome === 'correct') {
      var p = global.Scoring.points(st.settings, rem, t.difficulty);
      t.points = p.total; t.bonus = p.bonus;
      st.teams[t.teamIdx].score += p.total;
      st.teams[t.teamIdx].correct++;
      settle(st);
    } else {
      var pen = outcome === 'skip' ? st.settings.skipPenalty : st.settings.timeupPenalty;
      if (pen) {
        var tm = st.teams[t.teamIdx], before = tm.score;
        tm.score = Math.max(0, tm.score - pen); // scores never go below zero
        t.penalty = before - tm.score;
      }
      if (st.settings.steal && (outcome === 'timeup' || st.settings.stealOnSkip) && stealers(st).length) st.phase = 'steal';
      else settle(st);
    }
    return true;
  }

  /** Indexes of the teams allowed to steal on the current turn. */
  function stealers(st) {
    var t = st.turn, n = st.teams.length, out = [];
    if (!st.settings.steal || !t) return out;
    if (st.settings.stealMode === 'next') return [(t.teamIdx + 1) % n].filter(function (i) { return i !== t.teamIdx; });
    for (var i = 0; i < n; i++) if (i !== t.teamIdx) out.push(i);
    return out;
  }

  /** teamIdx = the stealing team, or null/undefined when nobody stole the point. */
  function resolveSteal(st, teamIdx) {
    if (st.phase !== 'steal') return false;
    var t = st.turn;
    if (typeof teamIdx === 'number' && stealers(st).indexOf(teamIdx) >= 0) {
      t.stolenBy = teamIdx;
      t.stealPoints = st.settings.stealPoints;
      st.teams[teamIdx].score += t.stealPoints;
      st.teams[teamIdx].steals++;
    }
    settle(st);
    return true;
  }

  function next(st) {
    if (st.phase !== 'result') return false;
    var target = st.settings.winTarget, endOfRound = (st.turnIndex + 1) % st.teams.length === 0;
    var reached = target > 0 && endOfRound && st.teams.some(function (t) { return t.score >= target; });
    if (st.turnIndex + 1 >= st.totalTurns || reached) { st.phase = 'over'; return true; }
    st.turnIndex++;
    newTurn(st);
    return true;
  }

  /* ---------------------------------------------------------------- persistence */

  function serialize(st) {
    var copy = U.clone(st);
    delete copy.roundWord;
    if (copy.turn && (copy.phase === 'intro' || SECRET_PHASES.indexOf(copy.phase) >= 0)) copy.turn.word = null;
    return copy;
  }

  function isValid(st) {
    try {
      if (!st || st.v !== 1 || typeof st.settings !== 'object') return false;
      if (!Array.isArray(st.teams) || st.teams.length < MIN_TEAMS || st.teams.length > MAX_TEAMS) return false;
      var ok = st.teams.every(function (t) {
        return t && typeof t.name === 'string' && U.isHex(t.color) && isFinite(t.score) && Array.isArray(t.players);
      });
      if (!ok || PHASES.indexOf(st.phase) < 0) return false;
      if (!(st.totalTurns > 0) || !(st.turnIndex >= 0) || st.turnIndex >= st.totalTurns) return false;
      if (!Array.isArray(st.used) || !st.stats || !st.turn) return false;
      if (!(st.turn.teamIdx >= 0 && st.turn.teamIdx < st.teams.length)) return false;
      if ((st.phase === 'result' || st.phase === 'over') && typeof st.turn.word !== 'string') return false;
      return true;
    } catch (e) { return false; }
  }

  /** Prepares a saved game for resuming. A turn that was in progress restarts at its announcement. */
  function restore(st) {
    if (!isValid(st)) return null;
    st.settings = sanitizeSettings(st.settings);
    st.roundWord = null;
    if (SECRET_PHASES.indexOf(st.phase) >= 0) newTurn(st);
    return st;
  }

  function stealOn(st) { return !!st.settings.steal; }
  function challengeOf(id) {
    for (var i = 0; i < CHALLENGES.length; i++) if (CHALLENGES[i].id === id) return CHALLENGES[i];
    return null;
  }

  global.Game = {
    MAX_TEAMS: MAX_TEAMS, MIN_TEAMS: MIN_TEAMS, MAX_PLAYERS: MAX_PLAYERS, COLORS: COLORS, CHALLENGES: CHALLENGES,
    defaultSettings: defaultSettings, sanitizeSettings: sanitizeSettings,
    create: create, rematch: rematch,
    toPass: toPass, ready: ready, startDrawing: startDrawing, finishTurn: finishTurn,
    resolveSteal: resolveSteal, stealers: stealers, next: next,
    serialize: serialize, isValid: isValid, restore: restore, stealOn: stealOn, challengeOf: challengeOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
