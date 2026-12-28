/* Draw & Pass – UI. render() picks a view from app.screen (menus) or the game. Within a player's turn app.stage goes
   'pass' → 'choose' (first player, once) → 'draw' or 'guess'. The stage is never saved, so a refresh always lands on
   the "pass the phone" screen and never shows a drawing or word to the wrong player. */
(function () {
  'use strict';

  var $ = U.$, esc = U.esc, G = DrawPassGame, ico = PartyIcons.get;
  var PALETTE = [
    ['#111111', 'Black'], ['#ffffff', 'White'], ['#e63946', 'Red'], ['#1d4ed8', 'Blue'], ['#16a34a', 'Green'],
    ['#facc15', 'Yellow'], ['#f97316', 'Orange'], ['#7c3aed', 'Purple'], ['#ec4899', 'Pink'], ['#8b5a2b', 'Brown']
  ];
  var RECENT_MAX = 300, SNAPSHOT_MAX = 800;

  var app = { screen: 'home', stage: 'pass', settings: G.defaultSettings(), game: null, recent: [], options: null, brush: 6 };
  var board = null, timer = null, paused = false, lastSec = -1;

  var kit = PartyKit.create({
    prefix: 'drawPass:', icon: 'assets/drawpass/icon.svg', sound: false, min: G.MIN_PLAYERS, max: G.MAX_PLAYERS,
    settings: function () { return app.settings; }, saveSettings: function () { kit.set('settings', app.settings); },
    render: function () { render(); }, actions: function () { return actions; }, onHide: function () { setPaused(true); }
  });

  function commit() { kit.set('game', app.game, 'session'); render(); }
  function step() { return app.game.steps.length; }

  /* ================================================================== views */

  function viewHome() {
    return kit.corner() + '<div class="page center home">' + kit.logo(['Draw &', 'Pass']) +
      '<p class="tagline">Draw it, guess it, draw the guess. See what survives!</p>' + kit.facts(['3–12 players', 'No scores', 'Works offline']) + '<div class="home-actions">' +
      '<button class="btn primary big block" data-action="setup">' + ico('play') + ' Play</button>' +
      '<button class="btn block" data-action="howto">' + ico('help') + ' How to play</button></div></div>';
  }

  function viewHowto() {
    return '<div class="page">' + kit.topbar('How to play') + '<div class="card">' + kit.steps([
      'The first player picks a secret word and <b>draws</b> it.',
      'The phone goes to the next player, who sees only the drawing and types a <b>guess</b>.',
      'The next player sees only that guess and draws it. Keep going until everyone has had a turn.',
      'Look at the whole chain together and see how the word changed.'
    ]) + '</div><div class="card"><h3>Rules</h3><ul class="rules"><li>Only the player holding the phone looks at it.</li><li>No letters or numbers in drawings.</li><li>No hints and no laughing. (Good luck.)</li></ul></div>' +
      '<div class="footer-bar"><button class="btn primary big" data-action="setup">Let’s play →</button></div></div>';
  }

  function viewSetup() {
    var s = app.settings, chk = WordSelector.check(s, null);
    return '<div class="page">' + kit.topbar('Game settings') +
      '<div class="card"><h3>Players</h3><p class="hint" style="margin-bottom:10px">' + G.MIN_PLAYERS + '–' + G.MAX_PLAYERS + ' players, in the order you’re sitting. Best with an even number, so the chain ends on a guess.</p>' + kit.names() + '</div>' +
      '<div class="card"><h3>Drawing time</h3>' + kit.chips('seconds', [[30, '30s'], [60, '60s'], [90, '90s'], [0, 'No limit']]) + '</div>' +
      kit.words(chk.active) +
      '<div class="footer-bar"><button class="btn ok big" data-action="start"' + (chk.ok ? '' : ' disabled') + '>Start game</button></div></div>';
  }

  function viewPass(g) {
    var i = step(), draw = G.stepType(i) === 'draw';
    return '<div class="pass-screen" ' + kit.team(G.playerAt(g, i)) + '><span class="pill">Round ' + g.round + ' · ' + (i + 1) + ' of ' + g.settings.names.length + '</span>' +
      '<div class="big-emoji">' + (draw ? '🖍️' : '🤔') + '</div><h1>Pass the phone to ' + esc(G.nameAt(g, i)) + '</h1>' +
      '<p class="note">' + (!i ? 'You’ll pick a secret word and draw it.' : draw ? 'You’ll see a guess and draw it.' : 'You’ll see a drawing and guess what it is.') + ' Nobody else should look!</p>' +
      '<button class="btn big" data-action="ready">I’m ' + esc(G.nameAt(g, i)) + '</button></div>' +
      '<button class="btn ghost sm" style="margin-top:12px" data-action="quit">Quit game</button>';
  }

  function viewChoose() {
    return '<div class="page center"><h2>Pick your secret word</h2><p class="hint">Choose the one you want to draw.</p><div class="stack" style="width:100%">' +
      app.options.map(function (w, i) {
        return '<button class="btn big block" data-action="chooseWord" data-i="' + i + '"><span>' + esc(w.text) + '<small style="display:block;font-size:.8rem;opacity:.7">' + esc(w.categoryName) + '</small></span></button>';
      }).join('') + '</div></div>';
  }

  function viewDraw(g) {
    var tools = [['pen', 'Pencil'], ['eraser', 'Eraser'], ['line', 'Line'], ['rect', 'Rectangle'], ['ellipse', 'Circle'], ['triangle', 'Triangle']];
    var secs = g.settings.seconds;
    return '<div class="draw" id="draw" ' + kit.team(G.playerAt(g, step())) + '>' +
      '<div class="draw-bar"><button class="icon-btn" data-action="quit" aria-label="Quit game">' + ico('close') + '</button>' +
      '<div class="who"><span>' + esc(G.nameAt(g, step())) + '</span><small>' + (step() ? 'Draw this guess' : 'Draw the secret word') + '</small></div>' +
      (secs ? '<div class="timer" id="timer" role="timer">' + U.fmtTime(secs) + '</div><button class="icon-btn" data-action="pause" aria-label="Pause">' + ico('pause') + '</button>' : '') +
      (PartyFullscreen.supported ? '<button class="icon-btn" data-fs-toggle aria-label="Full screen">' + ico('expand') + '</button>' : '') +
      (secs ? '<div class="timer-track"><i id="trackFill"></i></div>' : '') + '</div>' +
      '<div class="hint-bar"><div class="dp-prompt">' + esc(G.prompt(g)) + '</div></div>' +
      '<div class="canvas-wrap"><canvas id="board" aria-label="Drawing board"></canvas>' +
      '<div class="pause-overlay" id="paused" hidden>Paused<button class="btn primary big" data-action="resumeDraw">Continue</button></div></div>' +
      '<div class="draw-side"><div class="toolbar" id="toolbar"><div class="toolrow">' +
      tools.map(function (t) { return '<button class="tool" data-action="tool" data-v="' + t[0] + '" aria-label="' + t[1] + '">' + ico(t[0]) + '</button>'; }).join('') +
      '<button class="tool" data-action="undo" aria-label="Undo">' + ico('undo') + '</button><button class="tool" data-action="redo" aria-label="Redo">' + ico('redo') + '</button><button class="tool" data-action="clear" aria-label="Clear drawing">' + ico('trash') + '</button></div>' +
      '<div class="sizerow"><input type="range" id="sizeRange" min="1" max="40" value="' + app.brush + '" aria-label="Line thickness"><span class="size-preview"><span class="dot" id="sizeDot"></span></span></div>' +
      '<div class="toolrow colorrow">' + PALETTE.map(function (p) {
        return '<button class="color" style="background:' + p[0] + '" data-action="color" data-v="' + p[0] + '" aria-label="' + p[1] + '"></button>';
      }).join('') + '<input type="color" id="penColor" value="#111111" aria-label="Custom colour"></div></div>' +
      '<div class="actions" style="grid-template-columns:1fr"><button class="btn ok" data-action="done">' + ico('check') + ' Done</button></div></div></div>';
  }

  function picture(value, who) {
    return value ? '<img class="dp-img" src="' + value + '" alt="Drawing by ' + esc(who) + '">' : '<div class="dp-img dp-blank">Ran out of time. Nothing was drawn!</div>';
  }

  function viewGuess(g) {
    return '<form class="page dp-guess" id="guessForm" autocomplete="off"><h2>What is this?</h2>' + picture(G.prompt(g), G.nameAt(g, step() - 1)) +
      '<input type="text" id="guess" maxlength="' + G.MAX_GUESS + '" placeholder="' + (G.prompt(g) ? 'Your guess' : 'Make something up!') + '" aria-label="Your guess" autocapitalize="sentences" enterkeyhint="done">' +
      '<button class="btn ok big block" type="submit">That’s my guess</button></form>';
  }

  function viewReveal(g) {
    var h = '<div class="page"><h2 style="text-align:center">How did it go?</h2><div class="card dp-step"><span class="dp-who">🤫 The secret word</span><div class="dp-word">' + esc(g.word) + '</div></div>';
    for (var i = 0; i < g.shown; i++) {
      var s = g.steps[i], who = G.nameAt(g, i);
      h += '<div class="card dp-step team-card" ' + kit.team(G.playerAt(g, i)) + '><span class="dp-who">' + (s.type === 'draw' ? '🖍️ ' + esc(who) + ' drew' : '🤔 ' + esc(who) + ' guessed') + '</span>' +
        (s.type === 'draw' ? picture(s.value, who) : '<div class="dp-word">' + esc(s.value) + '</div>') + '</div>';
    }
    if (G.allShown(g)) {
      h += '<div class="card result-hero"><div class="big-emoji">' + (G.survived(g) ? '🎉' : '🤣') + '</div><h2>' + (G.survived(g) ? 'The word survived!' : esc(g.word) + ' became ' + esc(G.lastGuess(g))) + '</h2></div>' +
        '<div class="footer-bar"><button class="btn" data-action="quit">Finish</button><button class="btn primary big" data-action="nextRound">Next round →</button></div>';
    } else {
      h += '<div class="footer-bar"><button class="btn primary big" data-action="reveal">' + (g.shown ? 'What came next? ↓' : 'Show the first drawing ↓') + '</button></div>';
    }
    return h + '</div>';
  }

  function render() {
    var g = app.game;
    stopDrawing();
    if (!g) {
      var menus = { home: viewHome, howto: viewHowto, setup: viewSetup };
      kit.show(app.screen, app.screen, menus[app.screen]());
      return;
    }
    if (g.phase === 'reveal') { kit.show('reveal' + g.round, 'reveal', viewReveal(g)); return; }
    var id = g.round + '.' + step();
    if (app.stage === 'choose') kit.show('choose' + id, 'choose', viewChoose());
    else if (app.stage === 'draw') { kit.show('draw' + id, 'draw', viewDraw(g)); startDrawing(); }
    else if (app.stage === 'guess') { kit.show('guess' + id, 'choose', viewGuess(g)); }
    else kit.show('pass' + id, 'pass', viewPass(g));
  }

  /* ================================================================== drawing */

  function startDrawing() {
    var secs = app.game.settings.seconds;
    paused = false; lastSec = -1;
    board = DrawingCanvas.create($('#board'), { onChange: syncToolbar });
    board.setSize(app.brush);
    kit.wake(true);
    if (!secs) return;
    timer = Timer.create({ seconds: secs, onTick: tick, onEnd: finishDrawing });
    timer.start();
  }

  function stopDrawing() {
    if (timer) { timer.stop(); timer = null; }
    if (board) { board.destroy(); board = null; kit.wake(false); }
    paused = false;
  }

  function tick(ms) {
    var sec = Math.ceil(ms / 1000), el = $('#timer');
    if (!el) return;
    $('#trackFill').style.width = ms / (app.game.settings.seconds * 10) + '%';
    if (sec === lastSec) return;
    lastSec = sec;
    el.textContent = U.fmtTime(sec);
    el.classList.toggle('low', sec <= 10);
    if (sec <= 10 && sec > 0) { Sound.play(sec <= 3 ? 'urgent' : 'warn'); kit.vibrate(sec <= 3 ? 200 : 70); }
  }

  /** Pausing also hides the word, because the phone may be lying around. */
  function setPaused(on) {
    if (!board || paused === on) return;
    paused = on;
    board.enable(!on);
    $('#paused').hidden = !on;
    $('#draw').classList.toggle('dp-hidden', on);
    if (timer) { if (on) timer.pause(); else timer.resume(); }
  }

  /** A small PNG of the board, or '' when nothing was drawn. */
  function snapshot() {
    if (!board.strokeCount()) return '';
    var from = $('#board'), scale = Math.min(1, SNAPSHOT_MAX / Math.max(from.width, from.height));
    var to = document.createElement('canvas');
    to.width = Math.max(1, Math.round(from.width * scale));
    to.height = Math.max(1, Math.round(from.height * scale));
    to.getContext('2d').drawImage(from, 0, 0, to.width, to.height);
    return to.toDataURL('image/png');
  }

  function finishDrawing() {
    if (!board) return;
    board.enable(false); // completes a line still being drawn
    kit.closeModal();
    addStep('draw', snapshot());
  }

  function addStep(type, value) {
    if (!G.addStep(app.game, type, value)) return;
    app.stage = 'pass';
    Sound.play('correct');
    commit();
  }

  function syncToolbar() {
    if (!board) return;
    var st = board.state(), dot = $('#sizeDot');
    U.$$('#toolbar [data-action="tool"]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === st.tool); });
    U.$$('#toolbar [data-action="color"]').forEach(function (b) { b.classList.toggle('on', st.tool !== 'eraser' && b.getAttribute('data-v') === st.color); });
    dot.style.width = dot.style.height = Math.max(2, st.size) + 'px';
    $('#toolbar [data-action="undo"]').disabled = !board.canUndo();
    $('#toolbar [data-action="redo"]').disabled = !board.canRedo();
  }

  function setColor(c) {
    if (!board) return;
    board.setColor(c);
    if (board.state().tool === 'eraser') board.setTool('pen');
    syncToolbar();
  }

  /** Asks first, with the clock stopped meanwhile. */
  function ask(o) {
    var was = !!timer && timer.isRunning();
    if (was) timer.pause();
    function carryOn() { if (was && timer && !paused) timer.resume(); }
    kit.confirm({ title: o.title, text: o.text, ok: o.ok, cancel: o.cancel, danger: o.danger, onCancel: carryOn,
      onOk: function () { carryOn(); o.run(); } });
  }

  /* ================================================================== actions */

  function goto(screen) { app.game = null; app.screen = screen; render(); }

  var actions = {
    home: function () { goto('home'); },
    howto: function () { goto('howto'); },
    setup: function () { goto('setup'); },
    start: function () { PartyFullscreen.auto(); app.game = G.newGame(app.settings); app.stage = 'pass'; app.options = null; commit(); },
    ready: function () {
      var g = app.game;
      if (G.stepType(step()) === 'guess') app.stage = 'guess';
      else if (g.word) app.stage = 'draw';
      else {
        app.options = app.options || WordSelector.options(g.settings, null, app.recent, 3);
        app.stage = 'choose';
      }
      render();
    },
    chooseWord: function (el) {
      var w = app.options && app.options[+el.getAttribute('data-i')];
      if (!w || !G.setWord(app.game, w.text)) return;
      WordSelector.markUsed(app.recent, w);
      app.recent = app.recent.slice(-RECENT_MAX);
      kit.set('recent', app.recent);
      app.options = null; app.stage = 'draw';
      commit();
    },
    tool: function (el) { if (board) board.setTool(el.getAttribute('data-v')); },
    color: function (el) { setColor(el.getAttribute('data-v')); },
    undo: function () { if (board) board.undo(); },
    redo: function () { if (board) board.redo(); },
    clear: function () {
      if (board && board.strokeCount()) ask({ title: 'Clear the drawing?', text: 'You’ll start again with a blank board.', ok: 'Clear', danger: true, run: function () { if (board) board.clear(); } });
    },
    pause: function () { setPaused(true); },
    resumeDraw: function () { setPaused(false); },
    done: function () {
      if (!board) return;
      if (!board.strokeCount()) { kit.toast('Draw something first!'); return; }
      ask({ title: 'Finished drawing?', text: 'You can’t change it afterwards.', ok: 'Done', cancel: 'Keep drawing', run: finishDrawing });
    },
    reveal: function () {
      if (!G.revealNext(app.game)) return;
      Sound.play(G.allShown(app.game) ? 'win' : 'click');
      commit();
      var cards = U.$$('.dp-step'), last = cards[cards.length - 1];
      last.classList.add('dp-new');
      last.scrollIntoView({ block: 'start' });
      if (G.allShown(app.game) && G.survived(app.game)) kit.confetti();
    },
    nextRound: function () { if (G.nextRound(app.game)) { app.stage = 'pass'; commit(); } },
    quit: function () {
      ask({ title: 'Finish this game?', text: 'The drawings will be deleted.', ok: 'Finish', cancel: 'Keep playing', danger: true,
        run: function () { kit.remove('game', 'session'); goto('home'); } });
    }
  };

  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'guessForm') return;
    e.preventDefault();
    if (!$('#guess').value.trim()) { kit.toast('Type a guess first!'); return; }
    addStep('guess', $('#guess').value);
  });
  document.addEventListener('input', function (e) {
    if (e.target.id === 'penColor') setColor(e.target.value);
    if (e.target.id === 'sizeRange' && board) { app.brush = U.toInt(e.target.value, 6, 1, 40); board.setSize(app.brush); }
  });
  document.addEventListener('keydown', function (e) {
    if (!board || paused || kit.modalOpen() || !(e.ctrlKey || e.metaKey)) return;
    var k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') { e.preventDefault(); if (k === 'y' || e.shiftKey) board.redo(); else board.undo(); }
  });
  window.addEventListener('beforeunload', function (e) { if (board && board.strokeCount()) { e.preventDefault(); e.returnValue = ''; } });

  /* ================================================================== boot */

  app.settings = G.sanitizeSettings(kit.get('settings'));
  var recent = kit.get('recent');
  if (Array.isArray(recent)) app.recent = recent.filter(function (h) { return typeof h === 'string'; }).slice(-RECENT_MAX);
  app.game = G.restore(kit.get('game', 'session'));
  window.DrawPassApp = { app: app, render: render, actions: actions };
  render();
})();
