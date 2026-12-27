/* =========================================================================
   Impostor Who? — Game engine
   Pure game rules and state transitions. No DOM access here, so the whole
   flow can be tested headlessly. The state object is plain JSON so it can
   be saved to sessionStorage and restored after a refresh.

   Phases:
     reveal → clues → discussion → voting → voteResults
       → (elimination → guess?) → next round (clues) … → results
   ========================================================================= */
(function (global) {
  'use strict';

  var WordBank = global.WordBank;

  var LIMITS = {
    MIN_PLAYERS: 3,
    MAX_PLAYERS: 20,
    MAX_NAME: 16,
    MIN_ROUNDS: 1,
    MAX_ROUNDS: 10
  };

  /* ------------------------------------------------------------ helpers */

  function randInt(n) {
    if (n <= 1) return 0;
    var c = global.crypto;
    if (c && typeof c.getRandomValues === 'function') {
      // Rejection sampling for an unbiased result.
      var max = Math.floor(0x100000000 / n) * n;
      var buf = new Uint32Array(1);
      do { c.getRandomValues(buf); } while (buf[0] >= max);
      return buf[0] % n;
    }
    return Math.floor(Math.random() * n);
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = randInt(i + 1);
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function uid() {
    return Date.now().toString(36) + '-' + randInt(0x7fffffff).toString(36);
  }

  function cleanName(name) {
    return String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, LIMITS.MAX_NAME);
  }

  function nameKey(name) {
    return cleanName(name).toLowerCase();
  }

  /**
   * Lenient comparison key for guesses: ignores case, accents, spaces,
   * punctuation and a leading "the" ("the lion king" == "Lion King").
   */
  function normalizeWord(s) {
    var out = String(s == null ? '' : s);
    if (out.normalize) out = out.normalize('NFD').replace(/[̀-ͯ]/g, '');
    out = out.toLowerCase().replace(/\s+/g, ' ').trim();
    out = out.replace(/^the /, '').replace(/&/g, 'and');
    return out.replace(/[^a-z0-9]/g, '');
  }

  /** Impostors must always be strictly outnumbered by the crew. */
  function maxImpostors(playerCount) {
    return Math.max(1, Math.floor((playerCount - 1) / 2));
  }

  function clampInt(v, min, max, fallback) {
    var n = parseInt(v, 10);
    if (isNaN(n)) n = fallback;
    return Math.min(max, Math.max(min, n));
  }

  /* --------------------------------------------------------- validation */

  /** Returns an error string, or '' when the name can be added. */
  function validateNewName(existing, name) {
    var clean = cleanName(name);
    if (!clean) return 'Enter a name first.';
    if (existing.length >= LIMITS.MAX_PLAYERS) return 'Maximum of ' + LIMITS.MAX_PLAYERS + ' players.';
    var key = clean.toLowerCase();
    for (var i = 0; i < existing.length; i++) {
      if (nameKey(existing[i]) === key) return '"' + clean + '" is already playing.';
    }
    return '';
  }

  /** Validates a full setup. Returns an array of error strings (empty = ok). */
  function validateSetup(names, settings) {
    var errors = [];
    var list = (names || []).map(cleanName).filter(Boolean);
    if (list.length < LIMITS.MIN_PLAYERS) {
      errors.push('You need at least ' + LIMITS.MIN_PLAYERS + ' players.');
    }
    if (list.length > LIMITS.MAX_PLAYERS) {
      errors.push('Maximum of ' + LIMITS.MAX_PLAYERS + ' players.');
    }
    var seen = {};
    list.forEach(function (n) {
      var k = n.toLowerCase();
      if (seen[k]) errors.push('Duplicate name: ' + n + '.');
      seen[k] = true;
    });
    var imp = parseInt(settings && settings.impostors, 10);
    if (isNaN(imp) || imp < 1) {
      errors.push('There must be at least 1 impostor.');
    } else if (list.length >= LIMITS.MIN_PLAYERS && imp > maxImpostors(list.length)) {
      errors.push(list.length + ' players allow at most ' + maxImpostors(list.length) +
        ' impostor' + (maxImpostors(list.length) > 1 ? 's' : '') + '.');
    }
    if (!settings || !WordBank.isValidCategory(settings.category)) errors.push('Choose a category.');
    if (!settings || WordBank.DIFFICULTIES.indexOf(settings.difficulty) < 0) errors.push('Choose a difficulty.');
    var r = parseInt(settings && settings.rounds, 10);
    if (isNaN(r) || r < LIMITS.MIN_ROUNDS || r > LIMITS.MAX_ROUNDS) {
      errors.push('Rounds must be between ' + LIMITS.MIN_ROUNDS + ' and ' + LIMITS.MAX_ROUNDS + '.');
    }
    return errors;
  }

  /* -------------------------------------------------------------- words */

  function wordKey(w) {
    return w.categoryId + ':' + normalizeWord(w.text);
  }

  /**
   * Picks a random word, avoiding recently used ones. If every word in the
   * pool was used recently, picks among the least recently used half.
   */
  function pickWord(categoryId, difficulty, recentKeys) {
    var pool = WordBank.pool(categoryId, difficulty);
    if (!pool.length) pool = WordBank.pool(WordBank.RANDOM_ID, 'easy');
    var recent = recentKeys || [];
    var fresh = pool.filter(function (w) { return recent.indexOf(wordKey(w)) < 0; });
    if (!fresh.length) {
      var byAge = pool.slice().sort(function (a, b) {
        return recent.indexOf(wordKey(b)) - recent.indexOf(wordKey(a)); // oldest first
      });
      fresh = byAge.slice(0, Math.max(1, Math.ceil(byAge.length / 2)));
    }
    return fresh[randInt(fresh.length)];
  }

  /* -------------------------------------------------------------- state */

  function createGame(names, settings, recentKeys) {
    var errors = validateSetup(names, settings);
    if (errors.length) throw new Error(errors[0]);

    var players = names.map(cleanName).filter(Boolean).map(function (name, i) {
      return {
        id: 'p' + i + '-' + randInt(1e6).toString(36),
        name: name,
        role: 'crew',
        alive: true,
        left: false,
        out: null // { round, how: 'vote' | 'left' }
      };
    });

    var impostorCount = clampInt(settings.impostors, 1, maxImpostors(players.length), 1);
    shuffle(players.map(function (_, i) { return i; }))
      .slice(0, impostorCount)
      .forEach(function (i) { players[i].role = 'impostor'; });

    var word = pickWord(settings.category, settings.difficulty, recentKeys);

    return {
      id: uid(),
      createdAt: Date.now(),
      settings: {
        impostors: impostorCount,
        category: settings.category,
        difficulty: settings.difficulty,
        rounds: clampInt(settings.rounds, LIMITS.MIN_ROUNDS, LIMITS.MAX_ROUNDS, 3),
        hint: !!settings.hint,
        clueSeconds: clampInt(settings.clueSeconds, 10, 180, 30),
        guessSeconds: clampInt(settings.guessSeconds, 10, 180, 30)
      },
      players: players,
      word: word,
      wordKey: wordKey(word),
      usedKeys: [wordKey(word)],
      skips: [], // ids of players who skipped a word during this reveal chain
      round: 1,
      startSeat: randInt(players.length),
      phase: 'reveal',
      reveal: { order: players.map(function (p) { return p.id; }), index: 0 },
      clues: null,
      voting: null,
      lastTally: null,
      elimination: null,
      guess: null,
      history: [],
      winner: null,
      reason: '',
      endedRound: null
    };
  }

  function player(state, id) {
    for (var i = 0; i < state.players.length; i++) {
      if (state.players[i].id === id) return state.players[i];
    }
    return null;
  }

  function alive(state) {
    return state.players.filter(function (p) { return p.alive; });
  }

  function aliveImpostors(state) {
    return alive(state).filter(function (p) { return p.role === 'impostor'; });
  }

  function aliveCrew(state) {
    return alive(state).filter(function (p) { return p.role !== 'impostor'; });
  }

  function impostors(state) {
    return state.players.filter(function (p) { return p.role === 'impostor'; });
  }

  /** What a single player is allowed to see on their private reveal card. */
  function secretFor(state, id) {
    var p = player(state, id);
    if (!p) return null;
    var cats = WordBank.parseCategories(state.settings.category);
    var isRandom = cats.length === 0;
    if (p.role === 'impostor') {
      return {
        impostor: true,
        category: isRandom ? 'Random Mix' : (cats.length > 1 ? WordBank.categoryName(state.settings.category) : state.word.categoryName),
        hint: state.settings.hint ? state.word.hint : null
      };
    }
    return { impostor: false, word: state.word.text, category: state.word.categoryName };
  }

  /**
   * null while the game can continue, otherwise
   * { winner: 'crew' | 'impostors', reason }.
   */
  function checkWin(state) {
    var imp = aliveImpostors(state).length;
    var crew = aliveCrew(state).length;
    if (imp === 0) return { winner: 'crew', reason: 'allCaught' };
    if (imp >= crew) return { winner: 'impostors', reason: 'outnumber' };
    return null;
  }

  function finish(state, winner, reason) {
    state.winner = winner;
    state.reason = reason;
    state.endedRound = state.round;
    state.phase = 'results';
    state.clues = null;
    state.voting = null;
    return state;
  }

  /* ------------------------------------------------------------- reveal */

  function currentRevealId(state) {
    if (state.phase !== 'reveal') return null;
    return state.reveal.order[state.reveal.index] || null;
  }

  function revealNext(state) {
    if (state.phase !== 'reveal') return state;
    state.reveal.index += 1;
    if (state.reveal.index >= state.reveal.order.length) startClues(state);
    return state;
  }

  /**
   * The current player doesn't know the word: pick a new one for everybody.
   * The skipper gets the new word first, then the players who haven't looked
   * yet, then everyone who already saw the old word. Repeats until nobody skips.
   * Impostors never know the word, so they can't skip (returns 'impostor').
   * Returns the new word, 'impostor', or null if not allowed.
   */
  function skipWord(state, playerId, recentKeys) {
    if (state.phase !== 'reveal' || currentRevealId(state) !== playerId) return null;
    var p = player(state, playerId);
    if (!p) return null;
    if (p.role === 'impostor') return 'impostor';
    var avoid = (recentKeys || []).concat(state.usedKeys || []);
    var word = pickWord(state.settings.category, state.settings.difficulty, avoid);
    // pickWord falls back to old words only when the pool is exhausted; never repeat the current one.
    var guard = 0;
    while (wordKey(word) === state.wordKey && guard++ < 20) {
      word = pickWord(state.settings.category, state.settings.difficulty, avoid);
    }
    state.word = word;
    state.wordKey = wordKey(word);
    state.usedKeys = (state.usedKeys || []).concat(state.wordKey);
    state.skips = state.skips || [];
    if (state.skips.indexOf(playerId) < 0) state.skips.push(playerId);
    var order = state.reveal.order;
    state.reveal.order = order.slice(state.reveal.index).concat(order.slice(0, state.reveal.index));
    state.reveal.index = 0;
    return word;
  }

  /* -------------------------------------------------------------- clues */

  function startClues(state) {
    var list = alive(state).map(function (p) { return p.id; });
    // Fresh random speaking order every round.
    state.clues = { order: shuffle(list), index: 0 };
    state.voting = null;
    state.elimination = null;
    state.guess = null;
    state.phase = 'clues';
    return state;
  }

  function currentClueId(state) {
    if (state.phase !== 'clues' || !state.clues) return null;
    return state.clues.order[state.clues.index] || null;
  }

  /** Only the player whose turn it is can be marked as done. */
  function clueDone(state, playerId) {
    if (state.phase !== 'clues' || currentClueId(state) !== playerId) return false;
    state.clues.index += 1;
    if (state.clues.index >= state.clues.order.length) state.phase = 'discussion';
    return true;
  }

  /* -------------------------------------------------------- elimination */

  function eliminate(state, playerId) {
    var p = player(state, playerId);
    if (state.phase !== 'voteResults' || !p || !p.alive) return false;
    p.alive = false;
    p.out = { round: state.round, how: 'vote' };
    state.elimination = { playerId: p.id, wasImpostor: p.role === 'impostor' };
    state.history.push({
      round: state.round,
      type: 'eliminated',
      playerId: p.id,
      wasImpostor: p.role === 'impostor'
    });
    state.phase = 'elimination';
    return true;
  }

  /** Called from the elimination screen's continue button. */
  function afterElimination(state) {
    if (state.phase !== 'elimination' || !state.elimination) return state;
    if (state.elimination.wasImpostor) {
      state.guess = { playerId: state.elimination.playerId, value: '', correct: null, done: false };
      state.phase = 'guess';
      return state;
    }
    var win = checkWin(state);
    if (win) return finish(state, win.winner, win.reason);
    return endRound(state);
  }

  /** Second tie in a row: nobody leaves this round. */
  function noElimination(state) {
    if (state.phase !== 'voteResults') return state;
    state.history.push({ round: state.round, type: 'deadlock' });
    return endRound(state);
  }

  /** Voting is optional: the group may skip it and move straight on. */
  function skipVote(state) {
    if (state.phase !== 'discussion') return state;
    state.history.push({ round: state.round, type: 'skipped' });
    return endRound(state);
  }

  /** `timedOut` closes the guess even when nothing was typed. */
  function submitGuess(state, text, timedOut) {
    if (state.phase !== 'guess' || !state.guess || state.guess.done) return null;
    var value = String(text || '').replace(/\s+/g, ' ').trim();
    if (!value && !timedOut) return null;
    var correct = !!value && normalizeWord(value) === normalizeWord(state.word.text);
    state.guess.timedOut = !!timedOut;
    state.guess.value = value;
    state.guess.correct = correct;
    state.guess.done = true;
    var last = state.history[state.history.length - 1];
    if (last && last.playerId === state.guess.playerId) {
      last.guess = value;
      last.guessCorrect = correct;
    }
    if (correct) {
      finish(state, 'impostors', 'guessed');
      return { correct: true, gameOver: true };
    }
    var win = checkWin(state);
    if (win) {
      finish(state, win.winner, win.winner === 'crew' ? 'caught' : 'outnumber');
      return { correct: false, gameOver: true };
    }
    return { correct: false, gameOver: false };
  }

  /** Moves to the next round, or ends the game if this was the last one. */
  function endRound(state) {
    if (state.phase === 'results') return state;
    if (state.round >= state.settings.rounds) return finish(state, 'impostors', 'survived');
    state.round += 1;
    return startClues(state);
  }

  /* ----------------------------------------------------- leaving player */

  function removeFromList(list, index, id) {
    var at = list.indexOf(id);
    if (at < 0) return index;
    list.splice(at, 1);
    return at < index ? index - 1 : index;
  }

  /**
   * A player physically leaves mid-game. Their turn is skipped, any vote in
   * progress restarts (so no vote is counted twice or lost silently), and
   * the win conditions are re-checked.
   * Returns { ended, votingRestarted }.
   */
  function removePlayer(state, playerId) {
    var p = player(state, playerId);
    var res = { ended: false, votingRestarted: false };
    if (!p || !p.alive || state.phase === 'results') return res;

    p.alive = false;
    p.left = true;
    p.out = { round: state.round, how: 'left' };
    state.history.push({ round: state.round, type: 'left', playerId: p.id, wasImpostor: p.role === 'impostor' });

    var win = checkWin(state);
    if (win) {
      finish(state, win.winner, win.winner === 'crew' ? 'impostorLeft' : 'outnumber');
      res.ended = true;
      return res;
    }

    if (state.phase === 'reveal') {
      state.reveal.index = removeFromList(state.reveal.order, state.reveal.index, p.id);
      if (state.reveal.index >= state.reveal.order.length) startClues(state);
    } else if (state.phase === 'clues') {
      state.clues.index = removeFromList(state.clues.order, state.clues.index, p.id);
      if (state.clues.index >= state.clues.order.length) state.phase = 'discussion';
    } else if (state.phase === 'voting' || state.phase === 'voteResults') {
      global.Voting.start(state, null);
      res.votingRestarted = true;
    }
    return res;
  }

  global.Game = {
    LIMITS: LIMITS,
    cleanName: cleanName,
    nameKey: nameKey,
    normalizeWord: normalizeWord,
    maxImpostors: maxImpostors,
    validateNewName: validateNewName,
    validateSetup: validateSetup,
    pickWord: pickWord,
    createGame: createGame,
    player: player,
    alive: alive,
    aliveImpostors: aliveImpostors,
    aliveCrew: aliveCrew,
    impostors: impostors,
    secretFor: secretFor,
    checkWin: checkWin,
    finish: finish,
    currentRevealId: currentRevealId,
    revealNext: revealNext,
    skipWord: skipWord,
    startClues: startClues,
    currentClueId: currentClueId,
    clueDone: clueDone,
    eliminate: eliminate,
    afterElimination: afterElimination,
    noElimination: noElimination,
    skipVote: skipVote,
    submitGuess: submitGuess,
    endRound: endRound,
    removePlayer: removePlayer,
    shuffle: shuffle,
    randInt: randInt
  };
})(typeof window !== 'undefined' ? window : globalThis);
