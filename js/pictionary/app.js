/* Pictionary – UI controller.
   render() picks a view from app.screen (menus) or app.game.phase (during a game). Clicks are handled by one
   delegated listener that dispatches data-action="..." to the `actions` map. After changing the game state
   call commit(), which saves it (without any secret word) and re-renders.

   Privacy: the secret word is only ever put in the DOM inside [data-secret] nodes on the reveal screen, and
   wiped when the countdown ends, the screen is left, or the app goes to the background. The drawing,
   steal and scoreboard screens never contain it. */
(function () {
  'use strict';

  var $ = U.$, esc = U.esc;

  var PALETTE = [
    ['#111111', 'Black'], ['#ffffff', 'White'], ['#e63946', 'Red'], ['#1d4ed8', 'Blue'], ['#16a34a', 'Green'],
    ['#facc15', 'Yellow'], ['#f97316', 'Orange'], ['#7c3aed', 'Purple'], ['#ec4899', 'Pink'], ['#8b5a2b', 'Brown']
  ];
  var SWATCHES = Game.COLORS.concat(['#e63946', '#14b8a6', '#a855f7', '#84cc16']);
  var SIZES = [3, 6, 12, 22];
  var PRESETS = { rounds: [1, 2, 3, 5], duration: [30, 45, 60, 90] };
  var LIMITS = {
    rounds: [1, 30], duration: [10, 600], points: [1, 1000], stealPoints: [1, 1000], stealTime: [5, 120]
  };
  var DIFF_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard', mixed: 'Mixed' };
  var MODE_INFO = {
    classic: ['🎨 Classic', 'One artist draws while their teammates guess.'],
    steal: ['🏴‍☠️ Steal', 'If a team fails, the other teams get a chance to steal points.'],
    allplay: ['🌍 All Play', 'Every team draws the same word within a round.']
  };
  var MY_CAT = 'c:my words';

  function freshUi() {
    return { custom: {}, paused: false, lastSec: -1, wordsDiff: 'easy', wordsCat: MY_CAT, wordsScrolled: 0 };
  }

  var app = {
    screen: 'home',
    settings: Game.defaultSettings(),
    custom: [],
    game: null,
    saved: null,
    ui: freshUi(),
    shown: null,
    timer: null,
    board: null,
    modal: null
  };

  /* ================================================================== helpers */

  function saveSettings() { GameStorage.set('settings', app.settings); }
  function saveCustom() { GameStorage.set('customWords', app.custom); }

  function teamStyle(t) {
    return 'style="--team:' + t.color + ';--on-team:' + U.onColor(t.color) + '"';
  }
  function teamLabel(name) { return /^team\b/i.test(name) ? name : 'Team ' + name; }

  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function isTyping(el) {
    return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'color';
  }

  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#14152b' : '#fff7e6');
  }
  function currentTheme() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }

  function setSound(on) {
    Sound.enabled = !!on;
    GameStorage.set('sound', Sound.enabled);
    Sound.play('click');
  }

  function loadCustom() {
    var raw = GameStorage.get('customWords');
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (w) {
      return w && typeof w.text === 'string' && w.text.trim() && w.text.length <= 40 && typeof w.cat === 'string' &&
        typeof w.catName === 'string' && ['easy', 'medium', 'hard'].indexOf(w.diff) >= 0 && typeof w.id === 'string';
    }).slice(0, 500);
  }

  function customCats() {
    var out = [], seen = {};
    app.custom.forEach(function (w) {
      if (!seen[w.cat]) { seen[w.cat] = true; out.push({ id: w.cat, name: w.catName }); }
    });
    return out;
  }

  function bankCats() {
    return WordBank.list().filter(function (c) { return c.id !== WordBank.RANDOM_ID; });
  }

  /** Drop selected categories that no longer exist (e.g. a deleted custom category). */
  function pruneCategories() {
    var valid = {};
    bankCats().forEach(function (c) { valid[c.id] = true; });
    if (app.settings.customWords) customCats().forEach(function (c) { valid[c.id] = true; });
    var before = app.settings.categories.length;
    app.settings.categories = app.settings.categories.filter(function (id) { return valid[id]; });
    if (before !== app.settings.categories.length) saveSettings();
  }

  function categoryText() {
    var sel = app.settings.categories;
    if (!sel.length) return 'All categories';
    var names = {};
    bankCats().forEach(function (c) { names[c.id] = c.name; });
    customCats().forEach(function (c) { names[c.id] = c.name; });
    return sel.map(function (id) { return names[id] || id; }).join(', ');
  }

  function medal(rank) { return rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank; }

  /* ================================================================== modal */

  function modal(html, handlers) {
    $('#modal-root').innerHTML = '<div class="modal-backdrop" data-modal="backdrop"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    app.modal = handlers || {};
    var b = $('#modal-root .btn.primary, #modal-root .btn.danger') || $('#modal-root .btn');
    if (b) b.focus();
  }
  function closeModal() { $('#modal-root').innerHTML = ''; app.modal = null; }
  function confirmBox(o) {
    modal('<h3>' + esc(o.title) + '</h3><p class="muted">' + esc(o.text) + '</p><div class="btns">' +
      '<button class="btn" data-modal="cancel">' + esc(o.cancel || 'Cancel') + '</button>' +
      '<button class="btn ' + (o.danger ? 'danger' : 'primary') + '" data-modal="ok">' + esc(o.ok || 'OK') + '</button></div>',
      { ok: o.onOk, cancel: o.onCancel });
  }

  /* ================================================================== view building blocks */

  function topbar(title, to) {
    return '<div class="topbar"><button class="icon-btn" data-action="nav" data-to="' + to + '" aria-label="Back">←</button><h2>' + title + '</h2></div>';
  }

  function chipRow(key, options, current) {
    return '<div class="chips">' + options.map(function (o) {
      return '<button class="chip' + (o[0] === current ? ' on' : '') + '" data-action="set" data-key="' + key + '" data-v="' + o[0] + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }

  function toggleRow(key, label, on, sub) {
    return '<div class="switch-row"><div><div class="t">' + label + '</div>' + (sub ? '<div class="hint">' + sub + '</div>' : '') + '</div>' +
      '<button class="switch" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '" data-action="toggle" data-key="' + key + '"></button></div>';
  }

  function numberInput(key, value, suffix) {
    var lim = LIMITS[key];
    return '<div class="row"><input type="number" inputmode="numeric" min="' + lim[0] + '" max="' + lim[1] + '" value="' + value +
      '" data-bind="num" data-key="' + key + '" aria-label="' + esc(key) + '"><span class="muted">' + suffix + '</span></div>';
  }

  /** Chips for a preset list plus a "Custom" chip that reveals a number input. */
  function presetPicker(key, suffix) {
    var v = app.settings[key], presets = PRESETS[key];
    var custom = !!app.ui.custom[key] || presets.indexOf(v) < 0;
    var chips = presets.map(function (p) {
      return '<button class="chip' + (!custom && p === v ? ' on' : '') + '" data-action="set" data-key="' + key + '" data-v="' + p + '">' + p + (key === 'duration' ? 's' : '') + '</button>';
    }).join('');
    chips += '<button class="chip' + (custom ? ' on' : '') + '" data-action="set" data-key="' + key + '" data-v="custom">Custom</button>';
    return '<div class="chips">' + chips + '</div>' + (custom ? '<div style="margin-top:10px">' + numberInput(key, v, suffix) + '</div>' : '');
  }

  function scoreRows(teams, curIdx, gains) {
    return '<div class="score-list">' + Scoring.ranking(teams).map(function (r) {
      var t = r.team, gain = gains && gains[r.index];
      return '<div class="score-row' + (r.index === curIdx ? ' current' : '') + '" ' + teamStyle(t) + '>' +
        '<span class="rk">' + medal(r.rank) + '</span>' +
        '<span class="nm">' + esc(t.name) + (r.index === curIdx ? '<span class="badge-now">NOW</span>' : '') +
        '<small>' + t.correct + ' correct' + (t.steals ? ' · ' + t.steals + ' stolen' : '') + '</small></span>' +
        '<span class="pts">' + t.score + (gain ? '<span class="gain">+' + gain + '</span>' : '') + '</span></div>';
    }).join('') + '</div>';
  }

  /* ================================================================== views: menus */

  function viewHome() {
    var cols = ['#ef476f', '#ff7a3d', '#f4b400', '#06b57f', '#118ab2', '#8e5cf5', '#ec4899', '#ef476f', '#118ab2', '#06b57f'];
    var logo = 'Pictionary'.split('').map(function (c, i) { return '<span style="color:' + cols[i] + ';animation-delay:' + (-i * 0.25) + 's">' + c + '</span>'; }).join('');
    var resume = app.saved
      ? '<button class="btn pink big block" data-action="resume">▶ Resume game <small style="font-weight:700">(' +
        'Round ' + app.saved.turn.round + '/' + app.saved.settings.rounds + ')</small></button>' : '';
    return '<div class="corner">' +
      '<button class="icon-btn' + (Sound.enabled ? ' on' : '') + '" data-action="toggleSound" aria-pressed="' + Sound.enabled + '" aria-label="Sound effects ' + (Sound.enabled ? 'on' : 'off') + '">' + (Sound.enabled ? '🔊' : '🔇') + '</button>' +
      '<button class="icon-btn" data-action="toggleTheme" aria-label="Switch light or dark theme">' + (currentTheme() === 'dark' ? '☀️' : '🌙') + '</button></div>' +
      '<div class="page center home">' +
      '<h1 class="logo" aria-label="Pictionary">' + logo + '</h1>' +
      '<svg class="squiggle" viewBox="0 0 280 30" aria-hidden="true"><path d="M5 18c18-22 28 18 46 0s28 18 46 0 28 18 46 0 28 18 46 0 28 18 46 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>' +
      '<p class="tagline">Pass the phone. Draw it. Guess it!</p>' +
      '<div class="home-actions">' + resume +
      '<button class="btn primary big block" data-action="play">🎨 Play Game</button>' +
      '<button class="btn block" data-action="nav" data-to="howto">❓ How to Play</button>' +
      '<button class="btn block" data-action="nav" data-to="settings">⚙️ Settings</button>' +
      '</div></div>';
  }

  function viewTeams() {
    var s = app.settings, h = '';
    h += '<div class="page">' + topbar('Teams', 'home');
    h += '<div class="card"><h3>Number of teams</h3>' +
      chipRow('teamCount', [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], s.teamCount) + '</div>';
    h += '<div class="card"><div class="row between"><div><h3>Players per team</h3><div class="hint">Artists rotate through each team’s players.</div></div>' +
      '<div class="stepper"><button class="icon-btn" data-action="ppt" data-v="-1" aria-label="Fewer players">−</button><b>' + s.playersPerTeam + '</b>' +
      '<button class="icon-btn" data-action="ppt" data-v="1" aria-label="More players">+</button></div></div>' +
      toggleRow('randomOrder', '🔀 Random team order', s.randomOrder, 'Shuffle who goes first when the game starts.') + '</div>';
    for (var i = 0; i < s.teamCount; i++) {
      var t = s.teams[i];
      var sw = SWATCHES.map(function (c) {
        return '<button class="swatch' + (c === t.color ? ' on' : '') + '" style="background:' + c + '" data-action="teamColor" data-i="' + i + '" data-v="' + c + '" aria-label="Colour ' + c + '"></button>';
      }).join('');
      var players = '';
      for (var j = 0; j < s.playersPerTeam; j++) {
        players += '<input type="text" maxlength="20" placeholder="Player ' + (j + 1) + ' (optional)" value="' + esc(t.players[j] || '') + '" data-bind="player" data-i="' + i + '" data-j="' + j + '" aria-label="Team ' + (i + 1) + ' player ' + (j + 1) + '">';
      }
      h += '<div class="card team-card" ' + teamStyle(t) + '>' +
        '<label class="field">Team ' + (i + 1) + ' name<input type="text" maxlength="24" value="' + esc(t.name) + '" data-bind="teamName" data-i="' + i + '"></label>' +
        '<div class="swatches">' + sw + '<input type="color" value="' + t.color + '" data-bind="color" data-i="' + i + '" aria-label="Custom team colour"></div>' +
        '<details class="players"><summary>👥 Player names (optional)</summary><div class="stack">' + players + '</div></details></div>';
    }
    h += '<div class="footer-bar"><button class="btn" data-action="nav" data-to="home">Back</button><button class="btn primary" data-action="nav" data-to="setup">Game options →</button></div></div>';
    return h;
  }

  function viewSetup() {
    pruneCategories();
    var s = app.settings;
    var chk = WordSelector.check(s, app.custom);
    var h = '<div class="page">' + topbar('Game options', 'teams');

    h += '<div class="card"><h3>Game mode</h3>' + chipRow('mode', [['classic', MODE_INFO.classic[0]], ['steal', MODE_INFO.steal[0]], ['allplay', MODE_INFO.allplay[0]]], s.mode) +
      '<p class="hint" style="margin-top:8px">' + MODE_INFO[s.mode][1] + '</p>' +
      toggleRow('challenge', '🔥 Challenge mode', s.challenge, 'Each turn adds a drawing restriction (one colour, no lifting the pencil, eyes closed…).') + '</div>';

    h += '<div class="card"><h3>Rounds</h3>' + presetPicker('rounds', 'rounds') +
      '<p class="hint" style="margin-top:8px">Every team draws once per round.</p></div>';
    h += '<div class="card"><h3>Drawing time</h3>' + presetPicker('duration', 'seconds') + '</div>';
    h += '<div class="card"><h3>Word difficulty</h3>' + chipRow('difficulty', [['easy', '🟢 Easy'], ['medium', '🟡 Medium'], ['hard', '🔴 Hard'], ['mixed', '🎲 Mixed']], s.difficulty) + '</div>';

    var cats = '<button class="chip' + (!s.categories.length ? ' on' : '') + '" data-action="catAll">🌈 All categories</button>';
    bankCats().forEach(function (c) {
      cats += '<button class="chip' + (s.categories.indexOf(c.id) >= 0 ? ' on' : '') + '" data-action="toggleCat" data-v="' + c.id + '">' + c.icon + ' ' + esc(c.name) + '</button>';
    });
    if (s.customWords) {
      customCats().forEach(function (c) {
        cats += '<button class="chip' + (s.categories.indexOf(c.id) >= 0 ? ' on' : '') + '" data-action="toggleCat" data-v="' + esc(c.id) + '">✏️ ' + esc(c.name) + '</button>';
      });
    }
    h += '<div class="card"><h3>Word category</h3><div class="chips">' + cats + '</div>' +
      '<p class="hint ' + (chk.ok ? '' : 'err') + '" style="margin-top:8px">' +
      (chk.ok ? chk.active + ' words available (' + chk.counts.easy + ' easy · ' + chk.counts.medium + ' medium · ' + chk.counts.hard + ' hard)' +
        (chk.skipped ? ' · ' + chk.skipped + ' too long to draw were skipped' : '') : esc(chk.message)) + '</p></div>';

    h += '<div class="card"><h3>Scoring</h3><label class="field">Points per correct answer' + numberInput('points', s.points, 'points') + '</label>' +
      toggleRow('speedBonus', '⚡ Speed bonus', s.speedBonus, 'Up to +50% extra, the more time is left.') +
      toggleRow('steal', '🏴‍☠️ Steal points', s.steal, 'When a team fails, other teams get a chance to steal.');
    if (s.steal) {
      h += '<div class="row wrap" style="gap:18px;margin-top:6px"><label class="field">Steal points' + numberInput('stealPoints', s.stealPoints, 'pts') +
        '</label><label class="field">Steal time' + numberInput('stealTime', s.stealTime, 'sec') + '</label></div>';
    }
    h += '</div>';

    h += '<div class="card"><h3>More</h3>' +
      toggleRow('customWords', '✏️ Custom words', s.customWords, app.custom.length + ' saved · <a href="#" data-action="nav" data-to="words" style="color:var(--primary);font-weight:800">manage</a>') +
      toggleRow('sound', '🔊 Sound effects', Sound.enabled, 'Off by default.') +
      '<div style="margin-top:8px"><div class="t" style="font-weight:800">⏱️ Word reveal time</div>' + chipRow('revealSecs', [[5, '5s'], [8, '8s'], [10, '10s']], s.revealSecs) + '</div></div>';

    h += '<div class="footer-bar"><button class="btn" data-action="nav" data-to="teams">Back</button><button class="btn primary"' + (chk.ok ? '' : ' disabled') + ' data-action="nav" data-to="summary">Review →</button></div></div>';
    return h;
  }

  function viewSummary() {
    pruneCategories();
    var s = app.settings, chk = WordSelector.check(s, app.custom);
    var teams = '';
    for (var i = 0; i < s.teamCount; i++) {
      var t = s.teams[i], names = t.players.filter(function (p) { return p.trim(); });
      teams += '<div class="score-row" ' + teamStyle(t) + '><span class="nm">' + esc(t.name) + (names.length ? '<small>' + esc(names.join(', ')) + '</small>' : '') + '</span></div>';
    }
    var rows = [
      ['Mode', MODE_INFO[s.mode][0] + (s.challenge ? ' + 🔥 Challenge' : '')],
      ['Rounds', s.rounds + ' (' + s.rounds * s.teamCount + ' turns)'],
      ['Drawing time', s.duration + ' seconds'],
      ['Difficulty', DIFF_LABEL[s.difficulty]],
      ['Categories', esc(categoryText())],
      ['Points', s.points + ' per correct answer' + (s.speedBonus ? ' (+ speed bonus)' : '')],
      ['Steal', s.steal ? s.stealPoints + ' pts, ' + s.stealTime + 's to guess' : 'Off'],
      ['Custom words', s.customWords ? 'On (' + app.custom.length + ')' : 'Off'],
      ['Team order', s.randomOrder ? 'Random' : 'As listed']
    ].map(function (r) { return '<div class="row between" style="padding:6px 0;border-bottom:1px dashed var(--border)"><span class="muted">' + r[0] + '</span><b style="text-align:right">' + r[1] + '</b></div>'; }).join('');
    return '<div class="page">' + topbar('Ready to play?', 'setup') +
      '<div class="card"><h3>Teams</h3><div class="score-list">' + teams + '</div></div>' +
      '<div class="card"><h3>Game summary</h3>' + rows + '</div>' +
      (chk.ok ? '' : '<p class="hint err">' + esc(chk.message) + '</p>') +
      '<div class="footer-bar"><button class="btn" data-action="nav" data-to="setup">Back</button><button class="btn ok big" data-action="startGame"' + (chk.ok ? '' : ' disabled') + '>🚀 Start game</button></div></div>';
  }

  function viewHowto() {
    return '<div class="page">' + topbar('How to play', 'home') +
      '<div class="card"><h3>Each turn</h3><ol class="steps">' +
      '<li>The screen announces which team is up. The <b>artist</b> takes the device.</li>' +
      '<li>Make sure <b>nobody from the other teams can see the screen</b>, then tap “I’m Ready”.</li>' +
      '<li>The secret word shows for a few seconds, then hides itself. Memorise it!</li>' +
      '<li>Draw it on the board before the timer runs out. Teammates shout their guesses.</li>' +
      '<li>When they get it, tap <b>Correct!</b>. If time runs out or you give up, tap <b>Time’s Up</b> or <b>Skip Word</b>.</li>' +
      '<li>Points are added, then the device passes to the next team.</li></ol></div>' +
      '<div class="card"><h3>Artist rules</h3><ul class="rules"><li>No talking or sounds.</li><li>No letters, numbers or spelling.</li><li>No gestures or pointing to hint at the word.</li><li>Only draw!</li></ul></div>' +
      '<div class="card"><h3>Scoring & modes</h3><ul class="rules">' +
      '<li><b>Correct answer:</b> 10 points by default (changeable).</li>' +
      '<li><b>Speed bonus:</b> optional extra points for quick guesses.</li>' +
      '<li><b>Steal:</b> when a team fails, other teams get a short timer to shout the answer. The artist judges and the stealing team earns steal points.</li>' +
      '<li><b>All Play:</b> every team draws the same word in a round.</li>' +
      '<li><b>Challenge:</b> random restrictions such as one colour, eyes closed, or one unbroken line.</li></ul></div>' +
      '<div class="card"><h3>Keyboard shortcuts</h3><ul class="rules">' +
      '<li><kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> redo</li>' +
      '<li><kbd>Space</kbd> pause or resume the timer while drawing</li>' +
      '<li><kbd>F</kbd> toggle fullscreen · <kbd>Esc</kbd> close dialogs</li></ul></div>' +
      '<div class="footer-bar"><button class="btn primary" data-action="nav" data-to="home">Got it!</button></div></div>';
  }

  function viewSettings() {
    var total = WordSelector.check(Game.defaultSettings(), []).active;
    return '<div class="page">' + topbar('Settings', 'home') +
      '<div class="card">' +
      toggleRow('theme', '🌙 Dark theme', currentTheme() === 'dark', 'Remembered on this device.') +
      toggleRow('sound', '🔊 Sound effects', Sound.enabled, 'Off by default.') + '</div>' +
      '<div class="card"><h3>Words</h3><p class="hint">Words come from the Impostor Who word bank (' + total + ' drawable words). Add your own too: they are stored only on this device.</p>' +
      '<button class="btn block" style="margin-top:10px" data-action="nav" data-to="words">✏️ Custom words (' + app.custom.length + ')</button></div>' +
      '<div class="card"><h3>Data</h3><p class="hint">Everything is stored locally in your browser. Nothing is ever sent anywhere.</p>' +
      '<div class="stack" style="margin-top:10px">' +
      (app.saved ? '<button class="btn block" data-action="discardSaved">🗑️ Discard saved game</button>' : '') +
      '<button class="btn danger block" data-action="resetSettings">↺ Reset settings</button></div></div>' +
      '<div class="footer-bar"><button class="btn primary" data-action="nav" data-to="home">Done</button></div></div>';
  }

  function viewWords() {
    var opts = bankCats().map(function (c) { return '<option value="' + c.id + '"' + (app.ui.wordsCat === c.id ? ' selected' : '') + '>' + c.icon + ' ' + esc(c.name) + '</option>'; });
    var cc = customCats();
    if (!cc.some(function (c) { return c.id === MY_CAT; })) cc.unshift({ id: MY_CAT, name: 'My Words' });
    cc.forEach(function (c) { opts.push('<option value="' + esc(c.id) + '"' + (app.ui.wordsCat === c.id ? ' selected' : '') + '>✏️ ' + esc(c.name) + '</option>'); });
    opts.push('<option value="new">➕ New category…</option>');
    var list = app.custom.length ? app.custom.map(function (w) {
      return '<div class="word-item"><span class="w">' + esc(w.text) + '<br><small>' + esc(w.catName) + ' · ' + DIFF_LABEL[w.diff] + '</small></span>' +
        '<button class="icon-btn" style="width:38px;height:38px" data-action="delWord" data-id="' + esc(w.id) + '" aria-label="Delete ' + esc(w.text) + '">✕</button></div>';
    }).join('') : '<p class="hint">No custom words yet.</p>';
    return '<div class="page">' + topbar('Custom words', 'settings') +
      '<div class="card stack"><h3>Add words</h3>' +
      '<label class="field">Words (one per line, or comma-separated)<textarea id="wordsInput" maxlength="4000" placeholder="Rollercoaster&#10;Fire truck&#10;Karaoke"></textarea></label>' +
      '<div class="row wrap"><label class="field grow">Category<select id="wordsCat" data-bind="wordCat">' + opts.join('') + '</select></label>' +
      '<label class="field grow">Difficulty<select id="wordsDiff"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label></div>' +
      '<label class="field" id="newCatWrap" hidden>New category name<input type="text" id="newCat" maxlength="24" placeholder="e.g. Family Inside Jokes"></label>' +
      '<button class="btn primary" data-action="addWords">＋ Add words</button></div>' +
      '<div class="card">' + toggleRow('customWords', 'Use custom words in games', app.settings.customWords) + '</div>' +
      '<div class="card"><div class="row between"><h3>Your words (' + app.custom.length + ')</h3>' +
      (app.custom.length ? '<button class="btn sm danger" data-action="delAllWords">Delete all</button>' : '') + '</div><div class="word-list">' + list + '</div></div>' +
      '<div class="footer-bar"><button class="btn primary" data-action="nav" data-to="settings">Done</button></div></div>';
  }

  /* ================================================================== views: game */

  function viewIntro(g) {
    var t = g.turn, team = g.teams[t.teamIdx];
    return '<div class="page center">' +
      '<div class="turn-hero" ' + teamStyle(team) + '>' +
      '<span class="pill">Round ' + t.round + ' of ' + g.settings.rounds + ' · Turn ' + (g.turnIndex + 1) + '/' + g.totalTurns + '</span>' +
      '<div class="big-emoji">🎨</div><h1>' + esc(teamLabel(team.name)) + ' – Your Turn!</h1>' +
      (t.artist ? '<span class="pill">🖌️ Artist: ' + esc(t.artist) + '</span>' : '') +
      (g.settings.mode === 'allplay' ? '<span class="pill">🌍 All Play: same word for every team this round</span>' : '') +
      (t.challenge ? '<span class="pill">🔥 Challenge turn</span>' : '') + '</div>' +
      '<button class="btn primary big block" data-action="toPass">Continue →</button>' +
      '<div class="row" style="width:100%"><button class="btn grow" data-action="showScores">📊 Scores</button><button class="btn ghost grow" data-action="quit">Quit game</button></div></div>';
  }

  function viewPass(g) {
    var t = g.turn, team = g.teams[t.teamIdx];
    return '<div class="pass-screen" ' + teamStyle(team) + '><div class="big-emoji">📱</div>' +
      '<h1>Pass the device to the artist</h1>' +
      '<span class="pill">' + esc(teamLabel(team.name)) + (t.artist ? ' · ' + esc(t.artist) : '') + '</span>' +
      '<p class="note">🙈 Make sure the other teams can’t see the screen. The secret word appears right after you tap the button.</p>' +
      '<button class="btn big" data-action="ready">I’m Ready</button></div>';
  }

  function challengeBanner(t) {
    var c = Game.challengeOf(t.challenge);
    if (!c) return '';
    var extra = t.challenge === 'onecolor' ? ' Your colour is locked in.' : '';
    return '<div class="challenge-banner"><span class="ic">' + c.icon + '</span><span>Challenge: ' + esc(c.text) + extra + '</span></div>';
  }

  function viewReveal(g) {
    var t = g.turn;
    return '<div class="page center"><div class="card secret-card" style="width:100%">' +
      '<div class="secret-label" data-secret>Your word</div>' +
      '<div class="secret" id="secret" data-secret>' + esc(t.word) + '</div>' +
      '<div class="row wrap" style="justify-content:center"><span class="chip" data-secret>📚 ' + esc(t.category) + '</span><span class="chip" data-secret>⭐ ' + esc(DIFF_LABEL[t.difficulty]) + '</span></div>' +
      '<div class="count-wrap"><div class="count-bar"><i id="countFill"></i></div><p class="hint" id="countText" style="margin-top:6px">Hiding in ' + g.settings.revealSecs + 's…</p></div></div>' +
      challengeBanner(t) +
      '<button class="btn primary big block" data-action="startDraw">Start Drawing ✏️</button>' +
      '<p class="hint">Remember: no talking, no letters or numbers, no gestures.</p></div>';
  }

  function viewDraw(g) {
    var t = g.turn, team = g.teams[t.teamIdx], c = Game.challengeOf(t.challenge);
    var colors = PALETTE.map(function (p) {
      return '<button class="color" style="background:' + p[0] + '" data-action="color" data-v="' + p[0] + '" aria-label="' + p[1] + '"></button>';
    }).join('');
    var sizes = SIZES.map(function (n, i) {
      var d = [4, 8, 14, 22][i];
      return '<button class="tool" data-action="size" data-v="' + n + '" aria-label="Brush size ' + (i + 1) + '"><span class="dot" style="width:' + d + 'px;height:' + d + 'px"></span></button>';
    }).join('');
    var fs = (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)
      ? '<button class="tool" data-action="fullscreen" aria-label="Toggle fullscreen (F)" title="Fullscreen (F)">⛶</button>' : '';
    return '<div class="draw" ' + teamStyle(team) + '>' +
      '<div class="draw-bar"><button class="icon-btn" data-action="quit" aria-label="Quit game">✕</button>' +
      '<div class="who"><span>' + esc(teamLabel(team.name)) + '</span><small>Round ' + t.round + '/' + g.settings.rounds + (t.artist ? ' · ' + esc(t.artist) : '') + '</small></div>' +
      '<div class="timer" id="timer" role="timer" aria-live="off">' + U.fmtTime(g.settings.duration) + '</div>' +
      '<button class="icon-btn" id="pauseBtn" data-action="pause" aria-label="Pause (Space)">⏸</button>' +
      '<div class="timer-track" id="track"><i id="trackFill"></i></div></div>' +
      (c ? '<div class="challenge-pill">' + c.icon + ' ' + esc(c.text) + '</div>' : '') +
      '<div class="canvas-wrap"><canvas id="board" aria-label="Drawing board"></canvas>' +
      '<div class="pause-overlay" id="pauseOverlay" hidden>⏸ Paused<button class="btn primary big" data-action="pause">Resume</button></div></div>' +
      '<div class="draw-side"><div class="toolbar" id="toolbar">' +
      '<button class="tool" data-action="tool" data-v="pen" aria-label="Pencil" title="Pencil">✏️</button>' +
      '<button class="tool" data-action="tool" data-v="eraser" aria-label="Eraser" title="Eraser">🧽</button><span class="sep"></span>' + sizes + '<span class="sep"></span>' +
      colors + '<input type="color" value="#111111" data-bind="penColor" aria-label="Custom colour" title="Custom colour"><span class="sep"></span>' +
      '<button class="tool" data-action="undo" aria-label="Undo (Ctrl+Z)" title="Undo">↶</button>' +
      '<button class="tool" data-action="redo" aria-label="Redo (Ctrl+Shift+Z)" title="Redo">↷</button>' +
      '<button class="tool" data-action="clear" aria-label="Clear canvas" title="Clear">🗑️</button>' + fs + '</div>' +
      '<div class="actions"><button class="btn ok" data-action="correct">✅ Correct!</button>' +
      '<button class="btn" data-action="skip">⏭ Skip Word</button><button class="btn danger" data-action="timeup">⏰ Time’s Up</button></div></div></div>';
  }

  function viewSteal(g) {
    var t = g.turn, cur = g.teams[t.teamIdx];
    var btns = g.teams.map(function (team, i) {
      if (i === t.teamIdx) return '';
      return '<button class="btn team-btn big block" ' + teamStyle(team) + ' data-action="stealWin" data-i="' + i + '">✅ ' + esc(team.name) + ' got it! (+' + g.settings.stealPoints + ')</button>';
    }).join('');
    return '<div class="page center"><div class="card" style="width:100%;text-align:center">' +
      '<div class="big-emoji">🏴‍☠️</div><h2>Steal chance!</h2>' +
      '<p class="muted" style="margin:6px 0">' + esc(teamLabel(cur.name)) + ' didn’t get it. Other teams: shout your guess!</p>' +
      '<div class="steal-timer" id="stealTimer" role="timer" aria-live="off">' + g.settings.stealTime + '</div></div>' +
      '<p class="hint">The artist knows the word and judges the guesses. The word is not on this screen.</p>' +
      '<div class="stack" style="width:100%">' + btns + '<button class="btn block" data-action="stealNone">Nobody got it</button></div></div>';
  }

  function viewResult(g) {
    var t = g.turn, team = g.teams[t.teamIdx];
    var head, emoji;
    if (t.stolenBy !== null) { emoji = '🏴‍☠️'; head = esc(g.teams[t.stolenBy].name) + ' stole it!'; }
    else if (t.outcome === 'correct') { emoji = '🎉'; head = 'Correct!'; }
    else if (t.outcome === 'skip') { emoji = '⏭️'; head = 'Word skipped'; }
    else { emoji = '⏰'; head = 'Time’s up!'; }
    var gains = {};
    if (t.points) gains[t.teamIdx] = t.points;
    if (t.stolenBy !== null) gains[t.stolenBy] = t.stealPoints;
    var awarded = t.points + (t.stolenBy !== null ? t.stealPoints : 0);
    var last = g.turnIndex + 1 >= g.totalTurns;
    var nextTeam = g.teams[(g.turnIndex + 1) % g.teams.length];
    return '<div class="page"><div class="card result-hero"><div class="big-emoji">' + emoji + '</div><h2>' + head + '</h2>' +
      '<p class="muted" style="margin-top:8px">The word was</p><div class="word">' + esc(t.word) + '</div>' +
      '<p class="hint">' + esc(t.category) + ' · ' + esc(DIFF_LABEL[t.difficulty]) + '</p>' +
      '<div class="stat-grid"><div class="stat"><b>' + (t.outcome === 'timeup' ? g.settings.duration : t.timeTaken) + 's</b><span>Time taken</span></div>' +
      '<div class="stat"><b>+' + awarded + '</b><span>Points awarded</span></div>' +
      '<div class="stat"><b>' + (t.bonus ? '+' + t.bonus : '–') + '</b><span>Speed bonus</span></div></div></div>' +
      '<div class="card"><h3>Scoreboard</h3>' + scoreRows(g.teams, t.teamIdx, gains) + '</div>' +
      '<div class="footer-bar"><button class="btn ghost" data-action="quit">Quit</button>' +
      '<button class="btn primary big" data-action="next">' + (last ? '🏆 Final results' : 'Next: ' + esc(nextTeam.name) + ' →') + '</button></div></div>';
  }

  function viewScores() {
    var g = app.game;
    return '<div class="page"><div class="topbar"><button class="icon-btn" data-action="hideScores" aria-label="Back">←</button><h2>Scoreboard</h2></div>' +
      '<div class="card">' + scoreRows(g.teams, g.phase === 'over' ? -1 : g.turn.teamIdx) + '</div>' +
      '<p class="hint" style="text-align:center">Round ' + g.turn.round + ' of ' + g.settings.rounds + '</p>' +
      '<div class="footer-bar"><button class="btn primary" data-action="hideScores">Back to game</button></div></div>';
  }

  function viewOver(g) {
    var rank = Scoring.ranking(g.teams);
    var winners = rank.filter(function (r) { return r.rank === 1; });
    var tie = winners.length > 1;
    var w = winners[0].team;
    return '<div class="confetti" id="confetti" aria-hidden="true"></div><div class="page">' +
      '<div class="card winner-card" ' + teamStyle(w) + '><div class="trophy">🏆</div>' +
      '<p class="muted" style="font-weight:800">' + (tie ? 'IT’S A TIE!' : 'WINNER') + '</p>' +
      '<h1>' + (tie ? winners.map(function (r) { return esc(r.team.name); }).join(' & ') : esc(w.name)) + '</h1>' +
      '<p style="font-size:1.6rem;font-weight:900">' + w.score + ' points</p></div>' +
      '<div class="card"><h3>Final rankings</h3>' + scoreRows(g.teams, -1) + '</div>' +
      '<div class="card"><div class="stat-grid">' +
      '<div class="stat"><b>' + g.stats.correct + '</b><span>Correct guesses</span></div>' +
      '<div class="stat"><b>' + g.settings.rounds + '</b><span>Rounds played</span></div>' +
      '<div class="stat"><b>' + g.stats.played + '</b><span>Turns played</span></div></div>' +
      (g.stats.steals ? '<p class="hint" style="text-align:center;margin-top:8px">🏴‍☠️ ' + g.stats.steals + ' successful steal' + (g.stats.steals > 1 ? 's' : '') + '</p>' : '') + '</div>' +
      '<div class="stack"><button class="btn primary big block" data-action="rematch">🔁 Rematch</button>' +
      '<button class="btn block" data-action="playAgain">🎨 Play again (change options)</button>' +
      '<button class="btn ghost block" data-action="goHome">🏠 Return home</button></div></div>';
  }

  /* ================================================================== rendering */

  var VIEWS = {
    home: viewHome, teams: viewTeams, setup: viewSetup, summary: viewSummary, howto: viewHowto,
    settings: viewSettings, words: viewWords, scores: viewScores,
    intro: viewIntro, pass: viewPass, reveal: viewReveal, draw: viewDraw, steal: viewSteal, result: viewResult, over: viewOver
  };
  var MOUNTS = { reveal: mountReveal, draw: mountDraw, steal: mountSteal, over: mountOver, words: mountWords };

  function currentKey() {
    if (app.game && app.screen === 'game') return app.game.phase;
    return app.screen;
  }

  function render() {
    var key = currentKey();
    if (!VIEWS[key]) { app.screen = 'home'; key = 'home'; }
    // The drawing and steal screens own live timers: never rebuild them in place.
    if ((key === 'draw' || key === 'steal') && app.shown === key) return;
    var fn = VIEWS[key];
    show(key, fn(app.game), MOUNTS[key]);
  }

  function show(key, html, mount) {
    var el = $('#screen');
    var same = app.shown === key;
    if (!same) leave(app.shown);
    var top = same ? el.scrollTop : 0;
    el.className = 'screen screen-' + key + (same ? '' : ' enter');
    el.innerHTML = html;
    el.scrollTop = top;
    app.shown = key;
    document.body.setAttribute('data-view', key);
    if (mount) mount(el);
  }

  function leave(key) {
    if (!key) return;
    if (key === 'reveal') wipeSecrets();
    if (key === 'reveal' || key === 'draw' || key === 'steal') stopTimer();
    if (key === 'draw') {
      if (app.board) { app.board.destroy(); app.board = null; }
      app.ui.paused = false;
    }
  }

  function stopTimer() { if (app.timer) { app.timer.stop(); app.timer = null; } }

  function commit() {
    var g = app.game;
    if (g) {
      if (g.phase === 'over') { GameStorage.clearGame(); app.saved = null; }
      else GameStorage.saveGame(Game.serialize(g));
    }
    render();
  }

  /* ================================================================== mounts */

  function wipeSecrets() {
    U.$$('[data-secret]').forEach(function (n) { n.textContent = ''; n.hidden = true; });
    var s = $('#secret');
    if (s) { s.hidden = false; s.classList.add('hidden-word'); s.textContent = '🙈 Word hidden'; }
  }

  function mountReveal() {
    var secs = app.game.settings.revealSecs;
    stopTimer();
    app.timer = Timer.create({
      seconds: secs,
      onTick: function (ms) {
        var f = $('#countFill'), t = $('#countText');
        if (f) f.style.width = (ms / (secs * 1000) * 100) + '%';
        if (t && ms > 0) t.textContent = 'Hiding in ' + Math.ceil(ms / 1000) + 's…';
      },
      onEnd: function () {
        wipeSecrets();
        var t = $('#countText');
        if (t) t.textContent = 'The word is hidden. Tap Start Drawing when you’re ready.';
        Sound.play('click');
      }
    });
    app.timer.start();
  }

  function mountDraw() {
    var g = app.game, t = g.turn, secs = g.settings.duration;
    app.ui.paused = false; app.ui.lastSec = -1;
    app.board = DrawingCanvas.create($('#board'), {
      onChange: syncToolbar,
      onBlocked: function () { toast('One continuous line! Undo to start over.'); }
    });
    if (t.challenge === 'nolift') app.board.setSingleStroke(true);
    if (t.challenge === 'onecolor' && t.challengeColor) {
      app.board.lockColor(t.challengeColor);
      $('#toolbar').classList.add('locked');
      var ci = $('#toolbar input[type="color"]'); if (ci) ci.value = t.challengeColor;
    }
    syncToolbar();
    app.timer = Timer.create({ seconds: secs, onTick: tickDraw, onEnd: function () { endTurn('timeup'); } });
    app.timer.start();
    tickDraw(secs * 1000);
    Sound.play('start');
  }

  function tickDraw(ms) {
    var el = $('#timer');
    if (!el || !app.game) return;
    var secs = app.game.settings.duration, sec = Math.ceil(ms / 1000), low = sec <= 10;
    el.textContent = U.fmtTime(sec);
    el.classList.toggle('low', low);
    var f = $('#trackFill'); if (f) f.style.width = (ms / (secs * 1000) * 100) + '%';
    if (sec !== app.ui.lastSec) {
      app.ui.lastSec = sec;
      if (sec <= 5 && sec > 0) Sound.play('tick');
    }
  }

  function mountSteal() {
    var secs = app.game.settings.stealTime;
    app.ui.lastSec = -1;
    app.timer = Timer.create({
      seconds: secs,
      onTick: function (ms) {
        var el = $('#stealTimer'); if (!el) return;
        var sec = Math.ceil(ms / 1000);
        el.textContent = sec;
        el.classList.toggle('low', sec <= 5);
        if (sec !== app.ui.lastSec) { app.ui.lastSec = sec; if (sec <= 3 && sec > 0) Sound.play('tick'); }
      },
      onEnd: function () { actions.stealNone(); }
    });
    app.timer.start();
  }

  function mountOver() {
    Sound.play('win');
    var box = $('#confetti');
    if (!box) return;
    var cols = ['#ef476f', '#ffd166', '#06b57f', '#118ab2', '#8e5cf5', '#ff7a3d'], html = '';
    for (var i = 0; i < 70; i++) {
      html += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + cols[i % cols.length] +
        ';animation-duration:' + (2.6 + Math.random() * 2.6).toFixed(2) + 's;animation-delay:' + (Math.random() * 1.6).toFixed(2) + 's"></i>';
    }
    box.innerHTML = html;
    setTimeout(function () { var b = $('#confetti'); if (b) b.innerHTML = ''; }, 7500);
  }

  function mountWords() {
    var d = $('#wordsDiff'); if (d) d.value = app.ui.wordsDiff;
  }

  function syncToolbar() {
    var tb = $('#toolbar');
    if (!tb || !app.board) return;
    var st = app.board.state();
    U.$$('[data-action="tool"]', tb).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === st.tool); });
    U.$$('[data-action="size"]', tb).forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-v') === st.size); });
    U.$$('[data-action="color"]', tb).forEach(function (b) { b.classList.toggle('on', st.tool === 'pen' && b.getAttribute('data-v') === st.color); });
    var u = $('[data-action="undo"]', tb), r = $('[data-action="redo"]', tb);
    if (u) u.disabled = !app.board.canUndo();
    if (r) r.disabled = !app.board.canRedo();
  }

  /* ================================================================== turn flow */

  function endTurn(outcome) {
    var g = app.game;
    if (!g || g.phase !== 'draw') return;
    var rem = app.timer ? app.timer.remaining() : 0;
    stopTimer();
    if (!Game.finishTurn(g, outcome, rem)) return;
    Sound.play(outcome === 'correct' ? 'correct' : outcome === 'skip' ? 'skip' : 'buzz');
    commit();
  }

  function holdTimer() {
    var was = !!(app.timer && app.timer.isRunning());
    if (was) app.timer.pause();
    return function () {
      if (was && app.timer && app.timer.isPaused() && !app.ui.paused) app.timer.resume();
    };
  }

  function setPaused(on) {
    if (app.shown !== 'draw' || !app.timer) return;
    if (on === app.ui.paused) return;
    if (on) {
      if (!app.timer.isRunning()) return;
      app.timer.pause();
    } else {
      app.timer.resume();
    }
    app.ui.paused = on;
    if (app.board) app.board.enable(!on);
    var o = $('#pauseOverlay'), b = $('#pauseBtn');
    if (o) o.hidden = !on;
    if (b) { b.textContent = on ? '▶' : '⏸'; b.setAttribute('aria-label', on ? 'Resume (Space)' : 'Pause (Space)'); }
  }

  function endGameToHome() {
    stopTimer();
    app.game = null; app.screen = 'home';
    GameStorage.clearGame(); app.saved = null;
    render();
  }

  function toggleFullscreen() {
    var d = document, el = d.documentElement;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else { var f = el.requestFullscreen || el.webkitRequestFullscreen; if (f) f.call(el); }
    } catch (e) { /* fullscreen is optional */ }
  }

  /* ================================================================== actions */

  var actions = {
    nav: function (el) {
      var to = el.getAttribute('data-to');
      if (to === 'summary') { var c = WordSelector.check(app.settings, app.custom); if (!c.ok) { toast(c.message); return; } }
      app.screen = to; render();
    },
    play: function () { app.screen = 'teams'; render(); },
    resume: function () {
      if (!app.saved) return;
      app.game = app.saved; app.saved = null; app.screen = 'game'; app.ui = freshUi(); commit();
    },
    toggleSound: function () { setSound(!Sound.enabled); render(); },
    toggleTheme: function () {
      var t = currentTheme() === 'dark' ? 'light' : 'dark';
      setTheme(t); GameStorage.set('theme', t); render();
    },
    discardSaved: function () {
      confirmBox({ title: 'Discard saved game?', text: 'The unfinished game will be deleted.', ok: 'Discard', danger: true,
        onOk: function () { GameStorage.clearGame(); app.saved = null; render(); toast('Saved game discarded'); } });
    },
    resetSettings: function () {
      confirmBox({ title: 'Reset settings?', text: 'Team names, colours, game options, theme and sound go back to defaults. Custom words are kept.', ok: 'Reset', danger: true,
        onOk: function () {
          GameStorage.resetSettings();
          app.settings = Game.defaultSettings(); app.ui = freshUi();
          Sound.enabled = false;
          setTheme((window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light');
          render(); toast('Settings reset');
        } });
    },

    /* ---- setup ---- */
    set: function (el) {
      var key = el.getAttribute('data-key'), v = el.getAttribute('data-v'), s = app.settings;
      if (v === 'custom') { app.ui.custom[key] = true; render(); return; }
      app.ui.custom[key] = false;
      if (['teamCount', 'rounds', 'duration', 'revealSecs'].indexOf(key) >= 0) v = parseInt(v, 10);
      s[key] = v;
      if (key === 'mode') { if (v === 'steal') s.steal = true; if (v === 'classic') s.steal = false; }
      saveSettings(); render();
    },
    ppt: function (el) {
      var s = app.settings;
      s.playersPerTeam = U.clamp(s.playersPerTeam + parseInt(el.getAttribute('data-v'), 10), 1, Game.MAX_PLAYERS);
      saveSettings(); render();
    },
    teamColor: function (el) {
      app.settings.teams[+el.getAttribute('data-i')].color = el.getAttribute('data-v');
      saveSettings(); render();
    },
    toggle: function (el) {
      var k = el.getAttribute('data-key'), s = app.settings;
      if (k === 'sound') { setSound(!Sound.enabled); }
      else if (k === 'theme') { var t = currentTheme() === 'dark' ? 'light' : 'dark'; setTheme(t); GameStorage.set('theme', t); }
      else {
        s[k] = !s[k];
        if (k === 'steal') {
          if (s.steal && s.mode === 'classic') s.mode = 'steal';
          if (!s.steal && s.mode === 'steal') s.mode = 'classic';
        }
        saveSettings();
      }
      render();
    },
    catAll: function () { app.settings.categories = []; saveSettings(); render(); },
    toggleCat: function (el) {
      var id = el.getAttribute('data-v'), c = app.settings.categories, i = c.indexOf(id);
      if (i >= 0) c.splice(i, 1); else c.push(id);
      saveSettings(); render();
    },
    startGame: function () {
      var c = WordSelector.check(app.settings, app.custom);
      if (!c.ok) { toast(c.message); return; }
      app.game = Game.create(app.settings); app.saved = null;
      app.screen = 'game'; app.ui = freshUi();
      commit();
    },

    /* ---- turn flow ---- */
    toPass: function () { if (Game.toPass(app.game)) commit(); },
    ready: function () {
      if (!app.game || app.game.phase !== 'pass') return;
      if (!Game.ready(app.game, app.custom)) { toast('No words match these settings. Change the difficulty or categories.'); return; }
      Sound.play('click');
      commit();
    },
    startDraw: function () { if (Game.startDrawing(app.game)) commit(); },
    correct: function () { endTurn('correct'); },
    skip: function () { endTurn('skip'); },
    timeup: function () { endTurn('timeup'); },
    stealWin: function (el) {
      if (!app.game || app.game.phase !== 'steal') return;
      stopTimer();
      if (Game.resolveSteal(app.game, +el.getAttribute('data-i'))) { Sound.play('correct'); commit(); }
    },
    stealNone: function () {
      if (!app.game || app.game.phase !== 'steal') return;
      stopTimer();
      if (Game.resolveSteal(app.game, null)) { Sound.play('buzz'); commit(); }
    },
    next: function () { if (Game.next(app.game)) commit(); },
    showScores: function () { app.screen = 'scores'; render(); },
    hideScores: function () { app.screen = 'game'; render(); },
    quit: function () {
      var release = holdTimer();
      confirmBox({ title: 'Quit this game?', text: 'Scores and progress will be lost.', ok: 'Quit game', cancel: 'Keep playing', danger: true,
        onOk: endGameToHome, onCancel: release });
    },
    rematch: function () { Game.rematch(app.game); app.ui = freshUi(); commit(); },
    playAgain: function () { app.game = null; app.screen = 'setup'; render(); },
    goHome: function () { app.game = null; app.screen = 'home'; render(); },

    /* ---- drawing tools ---- */
    pause: function () { setPaused(!app.ui.paused); },
    tool: function (el) { if (app.board) { app.board.setTool(el.getAttribute('data-v')); syncToolbar(); } },
    size: function (el) { if (app.board) { app.board.setSize(el.getAttribute('data-v')); syncToolbar(); } },
    color: function (el) {
      if (!app.board) return;
      app.board.setColor(el.getAttribute('data-v')); app.board.setTool('pen'); syncToolbar();
    },
    undo: function () { if (app.board) app.board.undo(); },
    redo: function () { if (app.board) app.board.redo(); },
    clear: function () {
      if (!app.board || !app.board.strokeCount()) return;
      var release = holdTimer();
      confirmBox({ title: 'Clear the whole drawing?', text: 'This can’t be undone.', ok: 'Clear it', danger: true,
        onOk: function () { if (app.board) app.board.clear(); release(); }, onCancel: release });
    },
    fullscreen: toggleFullscreen,

    /* ---- custom words ---- */
    addWords: function () {
      var text = ($('#wordsInput').value || ''), catSel = $('#wordsCat').value, diff = $('#wordsDiff').value;
      var catId = catSel, catName = '';
      if (catSel === 'new') {
        catName = ($('#newCat').value || '').trim().slice(0, 24);
        if (!catName) { toast('Enter a name for the new category.'); return; }
        catId = 'c:' + catName.toLowerCase();
        if (WordBank.CATEGORIES[catSel]) catId = MY_CAT;
      } else if (WordBank.CATEGORIES[catSel]) {
        catName = WordBank.CATEGORIES[catSel].name;
      } else {
        var found = customCats().filter(function (c) { return c.id === catSel; })[0];
        catName = found ? found.name : 'My Words';
        catId = found ? found.id : MY_CAT;
      }
      var parts = text.split(/[\n,;]+/).map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
      if (!parts.length) { toast('Type at least one word.'); return; }
      var added = 0, dup = 0, long = 0;
      parts.forEach(function (w) {
        if (w.length > 40) { long++; return; }
        var exists = app.custom.some(function (c) { return c.cat === catId && c.text.toLowerCase() === w.toLowerCase(); });
        if (exists || app.custom.length >= 500) { dup++; return; }
        app.custom.push({ id: U.uid() + added, text: w, cat: catId, catName: catName, diff: diff });
        added++;
      });
      saveCustom();
      app.ui.wordsDiff = diff; app.ui.wordsCat = catId;
      render();
      toast(added + ' added' + (dup ? ', ' + dup + ' duplicate/over limit' : '') + (long ? ', ' + long + ' too long' : ''));
    },
    delWord: function (el) {
      var id = el.getAttribute('data-id');
      app.custom = app.custom.filter(function (w) { return w.id !== id; });
      saveCustom(); render();
    },
    delAllWords: function () {
      confirmBox({ title: 'Delete all custom words?', text: 'This removes every word you added.', ok: 'Delete all', danger: true,
        onOk: function () { app.custom = []; saveCustom(); render(); } });
    }
  };

  /* ================================================================== events */

  document.addEventListener('click', function (e) {
    var m = e.target.closest ? e.target.closest('[data-modal]') : null;
    if (m) {
      var kind = m.getAttribute('data-modal');
      if (kind === 'backdrop' && e.target !== m) return;
      var h = app.modal || {};
      closeModal();
      if (kind === 'ok' && h.ok) h.ok();
      else if (kind !== 'ok' && h.cancel) h.cancel();
      return;
    }
    var el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el || el.disabled) return;
    var fn = actions[el.getAttribute('data-action')];
    if (!fn) return;
    if (el.tagName === 'A') e.preventDefault();
    fn(el, e);
  });

  function handleBind(el, final) {
    var b = el.getAttribute('data-bind'), s = app.settings;
    var i = parseInt(el.getAttribute('data-i'), 10), j = parseInt(el.getAttribute('data-j'), 10);
    if (b === 'teamName') {
      var nm = el.value.slice(0, 24);
      if (final && !nm.trim()) { nm = Game.defaultSettings().teams[i].name; el.value = nm; }
      s.teams[i].name = nm.trim() ? nm : s.teams[i].name;
      saveSettings();
    } else if (b === 'player') {
      var arr = s.teams[i].players;
      while (arr.length <= j) arr.push('');
      arr[j] = el.value.slice(0, 20);
      saveSettings();
    } else if (b === 'color') {
      s.teams[i].color = el.value;
      var card = el.closest('.team-card');
      if (card) { card.style.setProperty('--team', el.value); card.style.setProperty('--on-team', U.onColor(el.value)); }
      saveSettings();
      if (final) render();
    } else if (b === 'num') {
      var key = el.getAttribute('data-key'), lim = LIMITS[key], n = parseInt(el.value, 10);
      if (!isNaN(n) && n >= lim[0] && n <= lim[1]) { s[key] = n; saveSettings(); }
      if (final) { if (isNaN(n)) n = s[key]; s[key] = U.clamp(n, lim[0], lim[1]); saveSettings(); render(); }
    } else if (b === 'penColor') {
      if (app.board) { app.board.setColor(el.value); app.board.setTool('pen'); syncToolbar(); }
    } else if (b === 'wordCat' && final) {
      var w = $('#newCatWrap'); if (w) w.hidden = el.value !== 'new';
      app.ui.wordsCat = el.value;
    }
  }
  document.addEventListener('input', function (e) { if (e.target.getAttribute && e.target.getAttribute('data-bind')) handleBind(e.target, false); });
  document.addEventListener('change', function (e) { if (e.target.getAttribute && e.target.getAttribute('data-bind')) handleBind(e.target, true); });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (app.modal) { var h = app.modal; closeModal(); if (h.cancel) h.cancel(); }
      return;
    }
    if (app.modal || isTyping(e.target) || e.altKey || e.metaKey) return;
    var k = (e.key || '').toLowerCase();
    if (app.shown === 'draw' && app.board) {
      if (e.ctrlKey && k === 'z') { e.preventDefault(); if (e.shiftKey) app.board.redo(); else app.board.undo(); return; }
      if (e.ctrlKey && k === 'y') { e.preventDefault(); app.board.redo(); return; }
      if (e.key === ' ') { e.preventDefault(); setPaused(!app.ui.paused); return; }
    }
    if (k === 'f' && !e.ctrlKey && (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) {
      e.preventDefault(); toggleFullscreen();
    }
  });
  // Space would also "click" a focused button on key-up; swallow it while drawing.
  document.addEventListener('keyup', function (e) {
    if (e.key === ' ' && app.shown === 'draw' && !app.modal && !isTyping(e.target)) e.preventDefault();
  });

  // Going to the background: hide any visible secret and pause the clock.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) return;
    wipeSecrets();
    if (app.shown === 'draw') setPaused(true);
  });

  window.addEventListener('beforeunload', function (e) {
    if (app.shown === 'draw') { e.preventDefault(); e.returnValue = ''; }
  });

  /* ================================================================== boot */

  function boot() {
    app.settings = Game.sanitizeSettings(GameStorage.get('settings'));
    app.custom = loadCustom();
    var theme = GameStorage.get('theme');
    if (theme === 'dark' || theme === 'light') setTheme(theme); else setTheme(currentTheme());
    Sound.enabled = GameStorage.get('sound') === true;
    var saved = GameStorage.loadGame();
    if (saved) {
      app.saved = Game.restore(saved);
      if (!app.saved || app.saved.phase === 'over') { GameStorage.clearGame(); app.saved = null; }
    }
    render();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline cache is optional */ });
    }
  }

  window.PictionaryApp = { app: app, render: render, actions: actions };
  boot();
})();
