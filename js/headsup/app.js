/* Heads-Up Guess – UI. render() picks a view from app.screen (menus) or app.game.phase. The countdown and the turn
   itself update the page directly, so a turn never re-renders under the players.
   Answers come from tilting the phone, the two buttons or the arrow keys, all through answer(). */
(function () {
  'use strict';

  var $ = U.$, esc = U.esc, G = HeadsUpGame, ico = PartyIcons.get;
  var RECENT_MAX = 800, FLASH_MS = 650;

  var app = { screen: 'home', settings: G.defaultSettings(), game: null, recent: [] };
  var turn = null; // the running turn: { deck, word, timer, locked, paused, lastSec }; never saved
  var count = null; // the countdown before a turn: { n, handle }
  var tilt = { on: false, seen: false, detector: G.tiltDetector() };

  var kit = PartyKit.create({
    prefix: 'headsUp:', icon: 'assets/headsup/icon.svg', sound: true, min: G.MIN_PLAYERS, max: G.MAX_PLAYERS,
    settings: function () { return app.settings; }, saveSettings: function () { kit.set('settings', app.settings); },
    render: function () { render(); }, actions: function () { return actions; }, onHide: onHide
  });

  function saveGame() { kit.set('game', app.game, 'session'); }
  function commit() { saveGame(); render(); }

  /* ================================================================== views */

  function viewHome() {
    return kit.corner() + '<div class="page center home">' + kit.logo(['Heads-Up', 'Guess']) +
      '<p class="tagline">Phone on your forehead. Friends give the clues.</p>' + kit.facts(['2+ players', 'Tilt to answer', 'Works offline']) + '<div class="home-actions">' +
      '<button class="btn primary big block" data-action="setup">' + ico('play') + ' Play</button>' +
      '<button class="btn block" data-action="howto">' + ico('help') + ' How to play</button></div></div>';
  }

  function viewHowto() {
    return '<div class="page">' + kit.topbar('How to play') + '<div class="card">' + kit.steps([
      'One player holds the phone to their forehead, sideways, with the <b>screen facing everyone else</b>. No peeking!',
      'Friends describe, act out or hum the word. They can’t say the word itself or any part of it.',
      'Got it? <b>Tilt the screen down</b> to the floor. Too hard? <b>Tilt it up</b> to the ceiling to pass. Bring it back upright for the next word.',
      'Get as many as you can before time runs out, then check the list and pass the phone on.'
    ]) + '</div><div class="card"><h3>Tilt not working?</h3><p class="hint">iPhones ask for permission to use motion: tap <b>Allow</b>. If tilt isn’t available, a friend can tap <b>Correct</b> or <b>Pass</b> on the screen. On a computer, use the ↓ and ↑ keys.</p></div>' +
      '<div class="footer-bar"><button class="btn primary big" data-action="setup">Let’s play →</button></div></div>';
  }

  function viewSetup() {
    var s = app.settings, n = G.buildDeck(s, []).length;
    return '<div class="page">' + kit.topbar('Game settings') +
      '<div class="card stack"><div><h3>Time per turn</h3>' + kit.chips('seconds', [[30, '30s'], [60, '60s'], [90, '90s'], [120, '2 min']]) + '</div>' +
      kit.toggle('tilt', '📱 Tilt to answer', 'Down = correct, up = pass. The buttons always work too.') + '</div>' +
      kit.words(n) +
      '<div class="card stack">' + kit.toggle('named', '🏆 Keep score', 'Add names to take turns and get a winner. Off: just pass the phone round.') +
      (s.named ? kit.names() + '<div><h3>Rounds</h3>' + kit.chips('rounds', [[1, '1'], [2, '2'], [3, '3'], [5, '5']]) + '</div>' : '') + '</div>' +
      '<div class="footer-bar"><button class="btn ok big" data-action="start"' + (n ? '' : ' disabled') + '>Start game</button></div></div>';
  }

  function turnLabel(g) {
    return g.players.length ? 'Round ' + G.round(g) + ' of ' + g.settings.rounds : 'Turn ' + (g.turn + 1);
  }

  function viewReady(g) {
    var p = G.player(g);
    return '<div class="page center"><div class="turn-hero" ' + kit.team(g.players.length ? g.turn % g.players.length : g.turn) + '><span class="pill">' + turnLabel(g) + '</span>' +
      '<div class="big-emoji">🙆</div><h1>' + (p ? esc(p.name) + ', you’re guessing!' : 'Who’s guessing?') + '</h1>' +
      '<p class="note">Turn the phone sideways and hold it to your forehead, screen facing your friends.' +
      (g.settings.tilt ? '<br>Tilt <b>down</b> = correct · tilt <b>up</b> = pass' : '') + '</p></div>' +
      '<button class="btn primary big block" data-action="go">I’m ready</button>' +
      (g.best ? '<p class="hint">Best turn so far: <b>' + g.best + '</b></p>' : '') +
      '<button class="btn ghost block" data-action="quit">Quit game</button></div>';
  }

  function viewTurn(g) {
    var p = G.player(g), n = G.score(g);
    var list = g.words.map(function (w, i) {
      return '<button class="hu-word' + (w.ok ? ' ok' : '') + '" data-action="toggleWord" data-i="' + i + '" aria-pressed="' + w.ok + '"><span>' + esc(w.text) + '</span><b>' + (w.ok ? '✓' : '✕') + '</b></button>';
    }).join('');
    return '<div class="page"><div class="card result-hero"><h2>' + (p ? esc(p.name) + ' got' : 'You got') + '</h2><div class="word">' + n + '</div>' +
      '<p class="hint">' + (g.best && n > g.best ? '🔥 Best turn so far!' : turnLabel(g)) + '</p></div>' +
      '<div class="card stack"><p class="hint">Something wrong? Tap a word to switch it.</p>' + list + '</div>' +
      '<div class="footer-bar"><button class="btn" data-action="quit">' + (g.players.length ? 'Quit' : 'Finish') + '</button>' +
      '<button class="btn primary big" data-action="next">' + (G.isLastTurn(g) ? 'Final scores' : 'Next player →') + '</button></div></div>';
  }

  function viewOver(g) {
    var rows = G.ranking(g), top = rows.filter(function (r) { return r.rank === 1; });
    return '<div class="page center"><div class="card winner-card" ' + kit.team(4).replace('style="', 'style="width:100%;') + '><span class="trophy">🏆</span><h1>' +
      esc(top.map(function (r) { return r.name; }).join(' & ')) + (top.length > 1 ? ' tie!' : ' wins!') + '</h1><p class="muted">Best single turn: ' + g.best + '</p></div>' +
      '<div class="score-list" style="width:100%;text-align:left">' + rows.map(function (r, i) {
        return '<div class="score-row" ' + kit.team(i) + '><span class="rk">' + (['🥇', '🥈', '🥉'][r.rank - 1] || r.rank) + '</span><span class="nm">' + esc(r.name) + '</span><span class="pts">' + r.score + '</span></div>';
      }).join('') + '</div><button class="btn primary big block" data-action="again">' + ico('replay') + ' Play again</button><button class="btn block" data-action="home">All done</button></div>';
  }

  function render() {
    if (turn || count) return; // these screens look after themselves
    var g = app.game;
    if (!g) {
      var menus = { home: viewHome, howto: viewHowto, setup: viewSetup };
      kit.show(app.screen, app.screen, menus[app.screen]());
    } else if (g.phase === 'ready') kit.show('ready' + g.turn, 'ready', viewReady(g));
    else if (g.phase === 'turn') kit.show('turn' + g.turn, 'turn', viewTurn(g));
    else kit.show('over', 'over', viewOver(g));
  }

  /* ================================================================== tilt */

  function onOrientation(e) {
    if (e.beta === null || e.gamma === null || e.beta === undefined) return; // computers send one empty event
    tilt.seen = true;
    var up = G.upVector(e.beta, e.gamma);
    if (Math.abs(up.z) < G.UPRIGHT) turnStage(up);
    if (!turn || turn.paused || turn.locked) return;
    var a = tilt.detector.read(up.z);
    if (a) answer(a === 'correct');
  }

  /** With the phone's rotation lock on, the page stays in portrait: turn the words so they still read upright. */
  function turnStage(up) {
    var el = $('#stage');
    if (!el) return;
    var angle = window.screen.orientation ? window.screen.orientation.angle : window.orientation || 0;
    var sideways = angle === 0 && window.innerHeight > window.innerWidth && Math.abs(up.x) > Math.abs(up.y);
    var cls = sideways ? (up.x > 0 ? 'cw' : 'ccw') : '';
    if (el.getAttribute('data-turn') === cls) return;
    el.setAttribute('data-turn', cls);
    fitWord();
  }

  /** Resolves once tilt is listening or has been refused. iPhones only show their question straight after a tap. */
  function startTilt() {
    tilt.seen = false;
    tilt.detector.reset();
    if (!app.game.settings.tilt || !window.DeviceOrientationEvent) return Promise.resolve();
    function listen() {
      if (tilt.on) return;
      tilt.on = true;
      window.addEventListener('deviceorientation', onOrientation);
    }
    if (typeof DeviceOrientationEvent.requestPermission !== 'function') { listen(); return Promise.resolve(); }
    return DeviceOrientationEvent.requestPermission().then(function (r) {
      if (r === 'granted') listen(); else kit.toast('Tilt is off. Tap the buttons instead.');
    }, function () { kit.toast('Tilt isn’t available. Tap the buttons instead.'); });
  }
  function stopTilt() {
    tilt.on = false;
    window.removeEventListener('deviceorientation', onOrientation);
  }

  /** Stops the page flipping round mid-tilt. Only works in fullscreen on some phones; harmless elsewhere. */
  function lockRotation() {
    try {
      var p = window.screen.orientation.lock('landscape');
      if (p && p.catch) p.catch(function () {});
    } catch (e) { /* unsupported */ }
  }
  function unlockRotation() { try { window.screen.orientation.unlock(); } catch (e) { /* unsupported */ } }

  /* ================================================================== turn */

  function stageHtml(inner) {
    return '<div class="hu-stage" id="stage" data-turn="">' + inner + '</div>';
  }

  function startCountdown() {
    var g = app.game;
    if (!g || g.phase !== 'ready' || count || turn) return;
    var mine = count = { n: 3, handle: null };
    PartyFullscreen.auto();
    Sound.play('click');
    startTilt().then(function () {
      if (count !== mine) return;
      kit.wake(true);
      kit.show('count', 'draw', stageHtml('<button class="icon-btn hu-x" data-action="cancelCount" aria-label="Cancel">' + ico('close') + '</button><div class="hu-main"><p class="hu-tip">Phone on your forehead!</p><div class="hu-count" id="count">3</div></div>'));
      mine.handle = setInterval(function () {
        mine.n--;
        if (mine.n === 2) lockRotation(); // fullscreen has had time to start
        if (mine.n > 0) { $('#count').outerHTML = '<div class="hu-count" id="count">' + mine.n + '</div>'; Sound.play('click'); return; }
        clearInterval(mine.handle);
        count = null;
        startTurn();
      }, 1000);
    });
  }

  function cancelCountdown() {
    if (!count) return;
    clearInterval(count.handle);
    count = null;
    leaveStage();
    render();
  }

  function leaveStage() { stopTilt(); unlockRotation(); kit.wake(false); }

  function startTurn() {
    var g = app.game;
    if (!G.startTurn(g)) return;
    saveGame();
    turn = { deck: G.buildDeck(g.settings, app.recent), word: '', locked: false, paused: false, lastSec: -1, timer: null, flash: null };
    kit.show('play', 'draw', stageHtml(
      '<div class="hu-top"><button class="icon-btn" data-action="pause" aria-label="Pause">' + ico('pause') + '</button><div class="timer" id="timer" role="timer">' + U.fmtTime(g.settings.seconds) + '</div><div class="hu-score">✓ <b id="score">0</b></div></div>' +
      '<div class="hu-main" id="main"><div class="hu-secret" id="word"></div></div>' +
      '<div class="hu-buttons"><button class="btn" data-action="pass">' + ico('skip') + ' Pass</button><button class="btn" data-action="correct">' + ico('check') + ' Correct</button></div>' +
      '<div class="pause-overlay hu-paused" id="paused" hidden>Paused<button class="btn primary big" data-action="resumeTurn">Continue</button><button class="btn" data-action="endTurn">End turn</button></div>'));
    nextWord();
    turn.timer = Timer.create({ seconds: g.settings.seconds, onTick: tick, onEnd: function () { finishTurn(); } });
    turn.timer.start();
    Sound.play('start');
  }

  function nextWord() {
    if (!turn.deck.length) turn.deck = G.buildDeck(app.game.settings, []);
    turn.word = turn.deck.shift();
    app.recent.push(G.wordKey(turn.word));
    app.recent = app.recent.slice(-RECENT_MAX);
    $('#stage').classList.remove('good', 'bad');
    $('#word').textContent = turn.word;
    fitWord();
  }

  /** Largest size at which the word fits without breaking inside a word. */
  function fitWord() {
    var el = $('#word'), box = $('#main');
    if (!el || !box) return;
    var size = Math.min(box.clientHeight * 0.6, 220);
    do {
      el.style.fontSize = size + 'px';
      size *= 0.92;
    } while (size > 18 && (el.scrollWidth > box.clientWidth || el.offsetHeight > box.clientHeight));
  }

  function answer(ok) {
    if (!turn || turn.locked || turn.paused || !G.answer(app.game, turn.word, ok)) return;
    turn.locked = true; // one answer per word, however many taps or tilts arrive
    saveGame();
    Sound.play(ok ? 'correct' : 'skip');
    kit.vibrate(ok ? 120 : [50, 60, 50]);
    $('#stage').classList.add(ok ? 'good' : 'bad');
    $('#score').textContent = G.score(app.game);
    $('#word').textContent = ok ? '✓ Correct!' : 'Pass';
    fitWord();
    var mine = turn;
    turn.flash = setTimeout(function () {
      if (turn !== mine) return;
      turn.locked = false;
      nextWord();
    }, FLASH_MS);
  }

  function tick(ms) {
    var sec = Math.ceil(ms / 1000), el = $('#timer');
    if (!turn || !el || sec === turn.lastSec) return;
    turn.lastSec = sec;
    el.textContent = U.fmtTime(sec);
    el.classList.toggle('low', sec <= 10);
    if (sec <= 5 && sec > 0) Sound.play('warn');
  }

  function setPaused(on) {
    if (!turn || turn.paused === on) return;
    turn.paused = on;
    $('#paused').hidden = !on;
    if (on) turn.timer.pause();
    else { tilt.detector.reset(); kit.wake(true); turn.timer.resume(); }
  }

  function finishTurn() {
    if (!turn) return;
    var g = app.game;
    turn.timer.stop();
    clearTimeout(turn.flash);
    if (!turn.locked) G.answer(g, turn.word, false); // the word on screen when time ran out; can be switched on the list
    turn = null;
    leaveStage();
    G.endTurn(g);
    kit.set('recent', app.recent);
    Sound.play('buzz');
    kit.vibrate([300, 100, 300]);
    commit();
  }

  function onHide() {
    if (count) cancelCountdown();
    setPaused(true);
  }

  /* ================================================================== actions */

  function goHome() {
    app.game = null; app.screen = 'home';
    render();
  }

  var actions = {
    home: function () {
      if (app.game && app.game.phase === 'over') kit.remove('game', 'session');
      goHome();
    },
    howto: function () { app.screen = 'howto'; render(); },
    setup: function () { app.screen = 'setup'; render(); },
    start: function () { app.game = G.newGame(app.settings); commit(); },
    again: function () { app.game = G.newGame(app.game.settings); commit(); },
    go: startCountdown,
    cancelCount: cancelCountdown,
    correct: function () { answer(true); },
    pass: function () { answer(false); },
    pause: function () { setPaused(true); },
    resumeTurn: function () { setPaused(false); },
    endTurn: finishTurn,
    toggleWord: function (el) { if (G.toggleWord(app.game, +el.getAttribute('data-i'))) commit(); },
    next: function () {
      if (!G.nextTurn(app.game)) return;
      commit();
      if (app.game.phase === 'over') { Sound.play('win'); kit.confetti(); }
    },
    quit: function () {
      kit.confirm({ title: 'Finish this game?', text: 'The turns so far will be cleared.', ok: 'Finish', cancel: 'Keep playing', danger: true,
        onOk: function () { kit.remove('game', 'session'); goHome(); } });
    }
  };

  document.addEventListener('keydown', function (e) {
    if (!turn || kit.modalOpen()) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); answer(true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); answer(false); }
    else if (e.key === 'Escape') setPaused(!turn.paused);
  });
  window.addEventListener('resize', fitWord);

  /* ================================================================== boot */

  app.settings = G.sanitizeSettings(kit.get('settings'));
  var recent = kit.get('recent');
  if (Array.isArray(recent)) app.recent = recent.filter(function (h) { return typeof h === 'string'; }).slice(-RECENT_MAX);
  var saved = G.restore(kit.get('game', 'session'));
  if (saved && saved.phase !== 'over') app.game = saved; // a refresh carries straight on
  window.HeadsUpApp = { app: app, render: render, actions: actions };
  render();
})();
