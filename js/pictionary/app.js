/* Pictionary – UI controller.
   render() picks a view from app.screen (menus) or app.game.phase (during a game). Clicks are handled by one
   delegated listener that dispatches data-action="..." to the `actions` map. After changing the game state
   call commit(), which saves it (without any secret word) and re-renders.

   Privacy: the secret word is only ever put in the DOM inside [data-secret] nodes on the word choice and reveal screens,
   and wiped when the countdown ends, the screen is left, or the app goes to the background. The drawing,
   pick and scoreboard screens never contain it.
   Party mode is often mirrored to a TV, so its choice and reveal screens are black and the words are only in the DOM
   while the artist holds the peek button. */
(function () {
  'use strict';

  var $ = U.$, esc = U.esc;

  var PALETTE = [
    ['#111111', 'Black'], ['#ffffff', 'White'], ['#e63946', 'Red'], ['#1d4ed8', 'Blue'], ['#16a34a', 'Green'],
    ['#facc15', 'Yellow'], ['#f97316', 'Orange'], ['#7c3aed', 'Purple'], ['#ec4899', 'Pink'], ['#8b5a2b', 'Brown']
  ];
    var SIZE_RANGE = [1, 40];
  var PRESETS = { rounds: [1, 2, 3, 5], partyRounds: [1, 2, 3, 5], duration: [30, 45, 60, 90] };
  var LIMITS = {
    rounds: [1, 30], partyRounds: [1, 30], duration: [10, 600], points: [1, 1000], noFindPenalty: [0, 1000],
    skipPenalty: [0, 1000], winTarget: [0, 10000]
  };
  var DIFF_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard', mixed: 'Mixed' };
  var MODE_DETAIL = [
    { id: 'classic', icon: '🎨', name: 'Classic', tag: 'Everyone for themselves',
      about: 'There are no teams. Players take turns drawing in a random chain. The artist picks one of three secret words and draws it while everybody else shouts guesses. Faster guesses are worth more.',
      how: ['The game announces who draws. They take the device, tap “I’m Ready” and pick one of three words.', 'They draw before the timer runs out. No talking, letters, numbers or gestures.', 'The moment someone guesses it, the artist taps “Someone got it!” and picks who.', 'The finder earns points (more the quicker they were). The artist loses nothing.', 'If nobody finds it before time runs out, the artist LOSES points.', 'Everyone draws once per round, in a new random order each round.'],
      uses: 'Rounds, drawing time, difficulty, categories, points for a find, artist penalty when nobody finds it, skip penalty, difficulty multiplier, win target.',
      best: '3 to 12 players. A great pick for a mixed group.' },
    { id: 'party', icon: '🎉', name: 'Party', tag: 'Just draw, no scores',
      about: 'No names, points or leaderboard. The phone goes round the group and each person picks a secret word to draw. Made for mirroring to a TV: words stay hidden until you hold to peek.',
      how: ['Take the phone and tap “Get my words”.', 'Ask everyone to look away from the TV, hold the button to see three words, then pick one.', 'Draw it while everybody else shouts guesses.', 'Tap “Done” (or let the timer run out), then pass the phone to the next person.', 'When everyone has had a go, start the next round.'],
      uses: 'Rounds, drawing time, difficulty and categories.',
      best: 'Any number of players, including people joining halfway.' },
    { id: 'challenge', icon: '🔥', name: 'Challenge', tag: 'Add-on: draw with a twist',
      about: 'An add-on that works with Classic. Turns can come with a drawing restriction that the artist sees on the reveal screen and everyone sees on the drawing screen. It never changes scoring.',
      how: ['Pick which challenges can appear and how often (chance per turn).', 'Non-dominant hand · one unbroken line · eyes closed · one colour only · shapes only.', 'One colour locks the palette to a random colour. One unbroken line allows a single stroke (undo to restart).'],
      uses: 'Which challenges are enabled and the chance a turn gets one (5–100%).',
      best: 'Silly, high-laughter groups. Great with kids and families.' }
  ];
  var MY_CAT = 'c:my words';

  /* ---- word hint: blanks at the start, one random letter revealed at a time as the clock runs ---- */
  function isLetter(ch) { return /[A-Za-z0-9\u00C0-\u024F]/.test(ch); }

  function hintHtml(word, shown) {
    var out = '', i, ch;
    for (i = 0; i < word.length; i++) {
      ch = word.charAt(i);
      if (ch === ' ') out += '<span class="hw-gap"></span>';
      else if (!isLetter(ch)) out += '<span class="hw-ch">' + esc(ch) + '</span>';
      else out += '<span class="hw-ch">' + (shown[i] ? esc(ch.toUpperCase()) : '<i class="hw-blank"></i>') + '</span>';
    }
    return out;
  }

  function hintCounts(word) {
    return word.split(/\s+/).map(function (w) { return w.split('').filter(isLetter).length; }).filter(Boolean).join(', ');
  }

  /** Plans which letters appear and returns the number of reveals (never more than about half the letters). */
  function planHint(word) {
    var pos = [];
    for (var i = 0; i < word.length; i++) if (isLetter(word.charAt(i))) pos.push(i);
    var max = pos.length >= 3 ? Math.floor(pos.length / 2) : 0;
    app.ui.hintOrder = U.shuffle(pos).slice(0, max);
    app.ui.hintShown = -1;
  }

  function updateHint(frac) {
    var g = app.game, el = $('#hintWord');
    if (!g || !el || !g.turn.word) return;
    var order = app.ui.hintOrder || [];
    var n = Math.min(order.length, Math.floor(U.clamp(frac, 0, 1) * (order.length + 1)));
    if (n === app.ui.hintShown) return;
    app.ui.hintShown = n;
    var shown = {};
    for (var i = 0; i < n; i++) shown[order[i]] = true;
    el.innerHTML = hintHtml(g.turn.word, shown);
  }

  function freshUi() {
    return { custom: {}, open: {}, paused: false, lastSec: -1, wordsDiff: 'easy', wordsCat: MY_CAT, wordsScrolled: 0 };
  }

  var app = {
    screen: 'home',
    settings: Game.defaultSettings(),
    custom: [],
    brush: 6, // line thickness, kept from one turn to the next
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

  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function isTyping(el) {
    return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'color' && el.type !== 'range';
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

  function isParty(g) { return !!g && g.mode === 'party'; }
  function partyColor(g) { return Game.COLORS[g.turnIndex % Game.COLORS.length]; }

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

  /** Collapsible group; the open/closed state survives re-renders. */
  function group(key, title, inner) {
    return '<details class="card group" data-dkey="' + key + '"' + (app.ui.open[key] ? ' open' : '') + '><summary>' + title + '</summary><div class="stack" style="margin-top:12px">' + inner + '</div></details>';
  }

  function scoreRows(players, curIdx, gains) {
    return '<div class="score-list">' + Scoring.ranking(players).map(function (r) {
      var t = r.team, gain = gains && gains[r.index];
      return '<div class="score-row' + (r.index === curIdx ? ' current' : '') + '" ' + teamStyle(t) + '>' +
        '<span class="rk">' + medal(r.rank) + '</span>' +
        '<span class="nm">' + esc(t.name) + (r.index === curIdx ? '<span class="badge-now">DRAWING</span>' : '') +
        '<small>' + t.found + ' found · ' + t.drawn + ' drawn</small></span>' +
        '<span class="pts">' + t.score + (gain ? '<span class="gain">' + (gain > 0 ? '+' : '−') + Math.abs(gain) + '</span>' : '') + '</span></div>';
    }).join('') + '</div>';
  }

  /* ================================================================== views: menus */

  function viewHome() {
    var cols = ['#ef476f', '#ff7a3d', '#f4b400', '#06b57f', '#118ab2', '#8e5cf5', '#ec4899', '#ef476f', '#118ab2', '#06b57f'];
    var logo = 'Pictionary'.split('').map(function (c, i) { return '<span style="color:' + cols[i] + ';animation-delay:' + (-i * 0.25) + 's">' + c + '</span>'; }).join('');
    var resume = app.saved
      ? '<button class="btn pink big block" data-action="resume">▶ Resume game <small style="font-weight:700">(' +
        (isParty(app.saved) ? 'Party · ' : '') + 'Round ' + app.saved.turn.round + '/' + totalRounds(app.saved) + ')</small></button>' : '';
    var s = app.settings;
    return '<div class="corner">' +
      '<button class="icon-btn' + (Sound.enabled ? ' on' : '') + '" data-action="toggleSound" aria-pressed="' + Sound.enabled + '" aria-label="Sound effects ' + (Sound.enabled ? 'on' : 'off') + '">' + (Sound.enabled ? '🔊' : '🔇') + '</button>' +
      '<button class="icon-btn" data-action="toggleTheme" aria-label="Switch light or dark theme">' + (currentTheme() === 'dark' ? '☀️' : '🌙') + '</button></div>' +
      '<div class="page center home">' +
      '<h1 class="logo" aria-label="Pictionary">' + logo + '</h1>' +
      '<svg class="squiggle" viewBox="0 0 280 30" aria-hidden="true"><path d="M5 18c18-22 28 18 46 0s28 18 46 0 28 18 46 0 28 18 46 0 28 18 46 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>' +
      '<p class="tagline">Pass the phone. Draw it. Guess it!</p>' +
      '<div class="home-actions">' + resume +
      '<button class="btn primary big block" data-action="quickPlay">⚡ Quick Play</button>' +
      '<p class="hint" style="margin-top:-6px">Skip the names: keep your ' + s.playerCount + ' players and go straight to the game settings.</p>' +
      '<button class="btn big block" data-action="play">🎨 New game</button>' +
      '<button class="btn ok big block" data-action="nav" data-to="party">🎉 Party mode</button>' +
      '<p class="hint" style="margin-top:-6px">No names or scores. Pass the phone and draw.</p>' +
      '<div class="home-row">' +
      '<button class="btn" data-action="openModes" data-from="home">🎮<small>Modes</small></button>' +
      '<button class="btn" data-action="nav" data-to="howto">❓<small>How to play</small></button>' +
      '<button class="btn" data-action="nav" data-to="settings">⚙️<small>Settings</small></button></div>' +
      '</div></div>';
  }

  function viewPlayers() {
    var s = app.settings, h = '';
    h += '<div class="page">' + topbar('Players', 'home');
    h += '<div class="card"><div class="row between"><div><h3>Number of players</h3><div class="hint">Everyone plays for themselves. Players take turns drawing in a random chain.</div></div>' +
      '<div class="stepper"><button class="icon-btn" data-action="pcount" data-v="-1" aria-label="Fewer players">−</button><b>' + s.playerCount + '</b>' +
      '<button class="icon-btn" data-action="pcount" data-v="1" aria-label="More players">+</button></div></div></div>';
    h += '<div class="card stack"><h3>Names</h3>';
    for (var i = 0; i < s.playerCount; i++) {
      var t = s.players[i];
      h += '<label class="field team-card" ' + teamStyle(t) + ' style="padding:6px 10px 6px 12px">Player ' + (i + 1) +
        '<input type="text" maxlength="20" value="' + esc(t.name) + '" data-bind="playerName" data-i="' + i + '"></label>';
    }
    h += '</div><div class="footer-bar"><button class="btn ok big" data-action="nav" data-to="setup">⚙️ Game settings →</button></div></div>';
    return h;
  }

  function numField(label, key, suffix, hint) {
    return '<label class="field">' + label + numberInput(key, app.settings[key], suffix) + (hint ? '<span class="hint" style="font-weight:600">' + hint + '</span>' : '') + '</label>';
  }

  function totalRounds(g) { return isParty(g) ? g.settings.partyRounds : g.settings.rounds; }

  /** Difficulty and category pickers with the number of words they leave available. */
  function wordPicker(chk) {
    var s = app.settings;
    var cats = '<button class="chip' + (!s.categories.length ? ' on' : '') + '" data-action="catAll">🌈 All</button>';
    bankCats().forEach(function (c) {
      cats += '<button class="chip' + (s.categories.indexOf(c.id) >= 0 ? ' on' : '') + '" data-action="toggleCat" data-v="' + c.id + '">' + c.icon + ' ' + esc(c.name) + '</button>';
    });
    if (s.customWords) {
      customCats().forEach(function (c) {
        cats += '<button class="chip' + (s.categories.indexOf(c.id) >= 0 ? ' on' : '') + '" data-action="toggleCat" data-v="' + esc(c.id) + '">✏️ ' + esc(c.name) + '</button>';
      });
    }
    return '<div class="card stack"><div><h3>Difficulty</h3>' + chipRow('difficulty', [['easy', '🟢 Easy'], ['medium', '🟡 Medium'], ['hard', '🔴 Hard'], ['mixed', '🎲 Mixed']], s.difficulty) + '</div>' +
      '<div><h3>Categories</h3><div class="chips">' + cats + '</div>' +
      '<p class="hint ' + (chk.ok ? '' : 'err') + '" style="margin-top:8px">' +
      (chk.ok ? chk.active + ' words available' + (chk.skipped ? ' (' + chk.skipped + ' too long to draw were skipped)' : '') : esc(chk.message)) + '</p></div></div>';
  }

  function viewParty() {
    pruneCategories();
    var chk = WordSelector.check(app.settings, app.custom);
    return '<div class="page">' + topbar('Party mode', 'home') +
      '<div class="card stack"><div><h3>Rounds</h3><div class="hint" style="margin-bottom:6px">Pass the phone round. Everyone draws once per round.</div>' + presetPicker('partyRounds', 'rounds') + '</div>' +
      '<div><h3>Drawing time</h3>' + presetPicker('duration', 'seconds') + '</div></div>' +
      wordPicker(chk) +
      '<div class="footer-bar"><button class="btn ok big"' + (chk.ok ? '' : ' disabled') + ' data-action="startParty">🎉 Start party</button></div></div>';
  }

  function viewSetup() {
    pruneCategories();
    var s = app.settings;
    var chk = WordSelector.check(s, app.custom);
    var h = '<div class="page">' + topbar('Game options', 'players');

    h += '<div class="card"><div class="row between"><h3>Game rules</h3><button class="btn sm" data-action="openModes" data-from="setup">ℹ️ Details</button></div>' +
      '<p class="hint" style="margin:6px 0">Individual play: one draws, everyone else guesses. Quick finders win points. The artist loses points only when nobody finds the word.</p>' +
      toggleRow('challenge', '🔥 Challenge add-on', s.challenge, 'Random drawing restrictions.') + '</div>';

    h += '<div class="card stack"><div><h3>Rounds</h3><div class="hint" style="margin-bottom:6px">Every player draws once per round.</div>' + presetPicker('rounds', 'rounds') + '</div>' +
      '<div><h3>Drawing time</h3>' + presetPicker('duration', 'seconds') + '</div></div>';

    h += wordPicker(chk);

    var scoring = numField('Points for finding the word (max)', 'points', 'points', 'The finder gets 40–100% of this depending on how fast they were.') +
      numField('Artist loses when nobody finds it', 'noFindPenalty', 'points lost', '0 = none. The artist loses nothing when someone finds it.') +
      toggleRow('difficultyMultiplier', '⭐ Difficulty multiplier', s.difficultyMultiplier, 'Easy ×1, medium ×1.5, hard ×2.') +
      numField('Skip penalty (artist)', 'skipPenalty', 'points lost', '0 = none.') +
      numField('🏁 Win target (0 = play every round)', 'winTarget', 'points', 'The game ends after the round in which a player reaches it.');
    h += group('scoring', '💯 Scoring rules', scoring);

    if (s.challenge) {
      var chs = Game.CHALLENGES.map(function (c) {
        return '<button class="chip' + (s.challenges.indexOf(c.id) >= 0 ? ' on' : '') + '" data-action="toggleChallenge" data-v="' + c.id + '">' + c.icon + ' ' + esc(c.text.replace(/\.$/, '')) + '</button>';
      }).join('');
      h += group('challenge', '🔥 Challenge rules', '<div><div class="t" style="font-weight:800;margin-bottom:6px">Which challenges can appear?</div><div class="chips">' + chs + '</div></div>' +
        '<div><div class="t" style="font-weight:800;margin-bottom:6px">Chance a turn gets a challenge</div>' + chipRow('challengeChance', [[25, '25%'], [50, '50%'], [75, '75%'], [100, 'Every turn']], s.challengeChance) + '</div>');
    }

    h += group('artist', '🎨 Drawing rules',
      '<div><div class="t" style="font-weight:800;margin-bottom:6px">⏱️ Word reveal time</div>' + chipRow('revealSecs', [[5, '5s'], [8, '8s'], [10, '10s']], s.revealSecs) + '</div>' +
      toggleRow('autoStart', '▶ Start drawing automatically', s.autoStart, 'When the reveal ends, the timer starts by itself.') +
      toggleRow('allowSkip', '⏭ Allow “Skip Word”', s.allowSkip, 'Skipping ends the turn.') +
      toggleRow('allowPause', '⏸ Allow pausing the timer', s.allowPause) +
      toggleRow('allowUndo', '↶ Allow undo & redo', s.allowUndo) +
      toggleRow('allowEraser', '🧽 Allow the eraser', s.allowEraser) +
      toggleRow('allowShapes', '△ Allow shape tools', s.allowShapes));

    h += group('words', '✏️ Words & sound',
      toggleRow('avoidRepeats', '🔁 Avoid repeating words', s.avoidRepeats, 'Off lets the same word come up again.') +
      toggleRow('customWords', '✏️ Custom words', s.customWords, app.custom.length + ' saved · <a href="#" data-action="nav" data-to="words" style="color:var(--primary);font-weight:800">manage</a>') +
      toggleRow('sound', '🔊 Sound effects', Sound.enabled, 'Off by default.'));

    var rows = ruleRows(s).map(function (r) { return '<div class="row between" style="padding:6px 0;border-bottom:1px dashed var(--border)"><span class="muted">' + r[0] + '</span><b style="text-align:right">' + r[1] + '</b></div>'; }).join('');
    h += group('summary', '📋 Rules in effect', rows);

    h += '<div class="footer-bar"><button class="btn" data-action="nav" data-to="players">Players</button><button class="btn ok big"' + (chk.ok ? '' : ' disabled') + ' data-action="startGame">🚀 Start game</button></div></div>';
    return h;
  }

  function viewModes() {
    var cards = MODE_DETAIL.map(function (m) {
      return '<div class="card mode-detail"><div class="row"><span class="big-emoji" style="font-size:2.6rem">' + m.icon + '</span><div><h3>' + m.name + '</h3><div class="hint">' + m.tag + '</div></div></div>' +
        '<p style="margin:10px 0">' + m.about + '</p><h4>How it works</h4><ol class="steps">' + m.how.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>' +
        '<h4>Customizable rules</h4><p class="hint">' + m.uses + '</p><h4>Best for</h4><p class="hint">' + m.best + '</p>' +
        '<button class="btn primary block" style="margin-top:12px" data-action="useMode" data-v="' + m.id + '">' + (m.id === 'challenge' ? 'Turn on Challenge' : m.id === 'party' ? 'Set up a party' : 'Go to game options') + ' →</button></div>';
    }).join('');
    return '<div class="page">' + topbar('Game modes', app.modesBack || 'home') +
      '<p class="hint">Every rule can be tweaked in Game options.</p>' + cards +
      '<div class="footer-bar"><button class="btn primary" data-action="nav" data-to="' + (app.modesBack || 'home') + '">Done</button></div></div>';
  }

  function ruleRows(s) {
    var tools = [];
    if (!s.allowEraser) tools.push('eraser'); if (!s.allowShapes) tools.push('shapes'); if (!s.allowUndo) tools.push('undo/redo');
    return [
      ['Mode', 'Individual' + (s.challenge ? ' + 🔥 Challenge' : '')],
      ['Rounds', s.rounds + ' (' + s.rounds * s.playerCount + ' turns)' + (s.winTarget ? ', ends early at ' + s.winTarget + ' pts' : '')],
      ['Drawing time', s.duration + ' seconds'],
      ['Difficulty', DIFF_LABEL[s.difficulty]],
      ['Categories', esc(categoryText())],
      ['Finder earns', Math.round(s.points * 0.4) + '–' + s.points + ' pts (faster = more)' + (s.difficultyMultiplier ? ' × difficulty' : '')],
      ['Artist when found', 'No penalty'],
      ['Nobody finds it', s.noFindPenalty ? 'Artist loses ' + s.noFindPenalty + ' pts' : 'No penalty'],
      ['Skip word', !s.allowSkip ? 'Not allowed' : (s.skipPenalty ? '−' + s.skipPenalty + ' pts' : '0 pts')],
      ['Challenges', s.challenge ? s.challenges.length + ' types, ' + s.challengeChance + '% of turns' : 'Off'],
      ['Turn order', 'Random chain, everyone draws each round'],
      ['Disabled tools', tools.length ? tools.join(', ') : 'None'],
      ['Pausing', s.allowPause ? 'Allowed' : 'Not allowed'],
      ['Repeat words', s.avoidRepeats ? 'Avoided' : 'Allowed'],
      ['Custom words', s.customWords ? 'On (' + app.custom.length + ')' : 'Off']
    ];
  }

  function turnRulesHtml() {
    return '<div class="card"><h3>Each turn</h3><ol class="steps">' +
      '<li>The screen announces which player draws. Turns follow a random chain: everyone draws once per round.</li>' +
      '<li>The <b>artist</b> takes the device. Make sure <b>nobody else can see the screen</b>, then tap “I’m Ready”.</li>' +
      '<li>Pick one of the three words offered.</li>' +
      '<li>Your word shows for a few seconds, then hides itself. Memorise it!</li>' +
      '<li>Draw it on the board before the timer runs out. Everybody else shouts guesses.</li>' +
      '<li>When someone guesses it, tap <b>Someone got it!</b> and pick who. If time runs out, tap <b>Time’s Up</b>.</li>' +
      '<li>Points are added, then the device passes to the next artist.</li></ol></div>' +
      '<div class="card"><h3>Artist rules</h3><ul class="rules"><li>No talking or sounds.</li><li>No letters, numbers or spelling.</li><li>No gestures or pointing to hint at the word.</li><li>Only draw!</li></ul></div>';
  }

  /** Shown whenever a new game starts, with the rules actually in effect for that game. */
  function viewRules(g) {
    var rows = ruleRows(g.settings).map(function (r) { return '<div class="row between" style="padding:6px 0;border-bottom:1px dashed var(--border)"><span class="muted">' + r[0] + '</span><b style="text-align:right">' + r[1] + '</b></div>'; }).join('');
    return '<div class="page"><div class="topbar"><h2>Rules for this game</h2></div>' + turnRulesHtml() +
      '<div class="card"><h3>This game</h3>' + rows + '</div>' +
      '<div class="footer-bar"><button class="btn ghost" data-action="quit">Quit</button>' +
      '<button class="btn primary big" data-action="hideRules">Start playing →</button></div></div>';
  }

  function viewHowto() {
    return '<div class="page">' + topbar('How to play', 'home') + turnRulesHtml() +
      '<div class="card"><h3>Scoring</h3><p class="hint" style="margin-bottom:8px">Every rule below is adjustable in Game options. <a href="#" data-action="openModes" data-from="howto" style="color:var(--primary);font-weight:800">See full details</a>.</p><ul class="rules">' +
      '<li><b>Someone finds it:</b> the finder earns points. The quicker the guess, the more points. The artist loses nothing.</li>' +
      '<li><b>Nobody finds it:</b> the artist loses points. The guessers lose nothing.</li>' +
      '<li><b>Skip:</b> ends the turn with no winner. Optionally costs the artist points.</li>' +
      '<li><b>Win target:</b> optionally end the game early when a player reaches a score.</li>' +
      '<li><b>Challenge:</b> random restrictions such as one colour, eyes closed, or one unbroken line.</li></ul></div>' +
      '<div class="card pc-only"><h3>Keyboard shortcuts</h3><ul class="rules">' +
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
      '<div class="card"><h3>Saved data</h3><p class="hint">Everything is stored only in this browser (' + DataManager.format(DataManager.totalBytes('pictionary')) + ' used). Nothing is ever sent anywhere.</p>' +
      '<div class="stack" style="margin-top:10px">' +
      (app.saved ? '<button class="btn block" data-action="discardSaved">🗑️ Discard saved game</button>' : '') +
      '<button class="btn block" data-action="resetSettings">↺ Reset settings (keeps custom words)</button>' +
      (app.custom.length ? '<button class="btn block" data-action="delAllWords">✏️ Delete all custom words</button>' : '') +
      '<button class="btn danger block" data-action="clearAllData">🧹 Clear all Pictionary data</button>' +
      '<a class="btn block" href="index.html#data" style="text-decoration:none;text-align:center">🗂️ Manage data for all games</a></div></div>' +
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
    var t = g.turn, pl = g.players[t.drawer];
    return '<div class="page center">' +
      '<div class="turn-hero" ' + teamStyle(pl) + '>' +
      '<span class="pill">Round ' + t.round + ' of ' + g.settings.rounds + ' · Turn ' + (g.turnIndex + 1) + '/' + g.totalTurns + '</span>' +
      '<div class="big-emoji">🎨</div><h1>' + esc(pl.name) + ', you draw!</h1>' +
      '<span class="pill">Everyone else: get ready to guess</span>' +
      (t.challenge ? '<span class="pill">🔥 Challenge turn</span>' : '') +
      '<p class="note">📱 Pass the device to ' + esc(pl.name) + ' and make sure nobody else can see the screen. Three words to choose from appear when they tap the button.</p></div>' +
      '<button class="btn primary big block" data-action="ready">I’m Ready</button>' +
      '<div class="row" style="width:100%"><button class="btn grow" data-action="showScores">📊 Scores</button><button class="btn ghost grow" data-action="quit">Quit game</button></div></div>';
  }

  function viewPass(g) {
    if (isParty(g)) return viewPartyPass(g);
    var pl = g.players[g.turn.drawer];
    return '<div class="pass-screen" ' + teamStyle(pl) + '><div class="big-emoji">📱</div>' +
      '<h1>Pass the device to ' + esc(pl.name) + '</h1>' +
      '<p class="note">🙈 Make sure nobody else can see the screen. Your word choices appear right after you tap the button.</p>' +
      '<button class="btn big" data-action="ready">I’m Ready</button></div>';
  }

  function viewPartyPass(g) {
    var color = partyColor(g);
    return '<div class="pass-screen" ' + teamStyle({ color: color }) + '><span class="pill">Round ' + g.round + ' of ' + g.settings.partyRounds + '</span>' +
      '<div class="big-emoji">📱</div><h1>Your turn to draw!</h1>' +
      '<p class="note">🙈 Take the phone and make sure nobody else can see the screen.</p>' +
      '<button class="btn big" data-action="ready">Get my words</button>' +
      '<button class="btn sm" data-action="quit">Quit game</button></div>';
  }

  /* ---- party peek: a black screen; words exist in the DOM only while the button is held ---- */
  var MASK = '••••••';

  function peekHtml(shown) {
    var t = app.game.turn;
    if (app.game.phase === 'reveal') return '<div class="peek-word">' + (shown ? esc(t.word) : MASK) + '</div>';
    return (t.options || []).map(function (w, i) {
      return '<div class="peek-word">' + (i + 1) + '. ' + (shown ? esc(w.text) : MASK) + '</div>';
    }).join('');
  }

  function setPeek(on) {
    var box = $('#peek');
    if (box && app.game) box.innerHTML = peekHtml(on);
  }

  function viewPeek(g, title, controls) {
    return '<div class="peek-screen"><h2>' + title + '</h2>' +
      '<p>📺 Ask everyone to look away from the TV.</p>' +
      '<div class="peek-box" id="peek">' + peekHtml(false) + '</div>' +
      '<button class="btn big block peek-btn" data-peek>👁 Hold to see</button>' + controls +
      '<button class="btn sm peek-quit" data-action="quit">Quit game</button></div>';
  }

  function viewPartyChoose(g) {
    var picks = (g.turn.options || []).map(function (w, i) {
      return '<button class="btn" data-action="chooseWord" data-i="' + i + '">Draw ' + (i + 1) + '</button>';
    }).join('');
    return viewPeek(g, 'Pick your word', '<div class="peek-picks">' + picks + '</div>');
  }

  function viewPartyReveal(g) {
    return viewPeek(g, 'Your word', '<button class="btn primary big block" data-action="startDraw">Start Drawing ✏️</button>');
  }

  function challengeBanner(t) {
    var c = Game.challengeOf(t.challenge);
    if (!c) return '';
    var extra = t.challenge === 'onecolor' ? ' Your colour is locked in.' : '';
    return '<div class="challenge-banner"><span class="ic">' + c.icon + '</span><span>Challenge: ' + esc(c.text) + extra + '</span></div>';
  }

  function viewChoose(g) {
    if (isParty(g)) return viewPartyChoose(g);
    var btns = (g.turn.options || []).map(function (w, i) {
      return '<button class="btn big block" data-action="chooseWord" data-i="' + i + '"><span data-secret>' + esc(w.text) +
        '<small style="display:block;font-size:.8rem;opacity:.7">' + esc(w.categoryName) + ' · ' + esc(DIFF_LABEL[w.difficulty]) + '</small></span></button>';
    }).join('');
    return '<div class="page center"><div class="card" style="width:100%;text-align:center"><h2>Pick your word</h2>' +
      '<p class="hint">Only ' + esc(g.players[g.turn.drawer].name) + ' should look. Choose the one you want to draw.</p></div>' +
      challengeBanner(g.turn) +
      '<div class="stack" style="width:100%">' + btns + '</div></div>';
  }

  function viewReveal(g) {
    if (isParty(g)) return viewPartyReveal(g);
    var t = g.turn;
    return '<div class="page center"><div class="card secret-card" style="width:100%">' +
      '<div class="secret-label" data-secret>Your word</div>' +
      '<div class="secret" id="secret" data-secret>' + esc(t.word) + '</div>' +
      '<div class="row wrap" style="justify-content:center"><span class="chip" data-secret>📚 ' + esc(t.category) + '</span><span class="chip" data-secret>⭐ ' + esc(DIFF_LABEL[t.difficulty]) + '</span></div>' +
      '<div class="count-wrap"><div class="count-bar"><i id="countFill"></i></div><p class="hint" id="countText" style="margin-top:6px">Hiding in ' + g.settings.revealSecs + 's' + (g.settings.autoStart ? ', then drawing starts…' : '…') + '</p></div></div>' +
      challengeBanner(t) +
      '<button class="btn primary big block" data-action="startDraw">Start Drawing ✏️</button>' +
      '<p class="hint">Remember: no talking, no letters or numbers, no gestures.</p></div>';
  }

  function viewDraw(g) {
    var party = isParty(g);
    var t = g.turn, team = party ? { name: 'Draw it!', color: partyColor(g) } : g.players[t.drawer], c = Game.challengeOf(t.challenge);
    var colors = PALETTE.map(function (p) {
      return '<button class="color" style="background:' + p[0] + '" data-action="color" data-v="' + p[0] + '" aria-label="' + p[1] + '"></button>';
    }).join('');
    var st = g.settings;
    return '<div class="draw" ' + teamStyle(team) + '>' +
      '<div class="draw-bar"><button class="icon-btn" data-action="quit" aria-label="Quit game">✕</button>' +
      '<div class="who"><span>' + esc(team.name) + '</span><small>Round ' + t.round + '/' + totalRounds(g) + '</small></div>' +
      '<div class="timer" id="timer" role="timer" aria-live="off">' + U.fmtTime(g.settings.duration) + '</div>' +
      (st.allowPause ? '<button class="icon-btn" id="pauseBtn" data-action="pause" aria-label="Pause (Space)">⏸</button>' : '') +
      (PartyFullscreen.supported ? '<button class="icon-btn" data-fs-toggle aria-label="Full screen (F)" title="Full screen (F)">⛶</button>' : '') +
      '<div class="timer-track" id="track"><i id="trackFill"></i></div></div>' +
      (c ? '<div class="challenge-pill">' + c.icon + ' ' + esc(c.text) + '</div>' : '') +
      '<div class="hint-bar"><div class="hint-word" id="hintWord" aria-label="Word hint"></div><small>' + hintCounts(t.word) + ' letters</small></div>' +
      '<div class="canvas-wrap"><canvas id="board" aria-label="Drawing board"></canvas>' +
      (st.allowPause ? '<div class="pause-overlay" id="pauseOverlay" hidden>⏸ Paused<button class="btn primary big" data-action="pause">Resume</button></div>' : '') + '</div>' +
      '<div class="draw-side"><div class="toolbar" id="toolbar"><div class="toolrow">' +
      '<button class="tool" data-action="tool" data-v="pen" aria-label="Pencil">✏️</button>' +
      (st.allowEraser ? '<button class="tool" data-action="tool" data-v="eraser" aria-label="Eraser">🧽</button>' : '') +
      (st.allowShapes ? '<button class="tool" data-action="tool" data-v="line" aria-label="Line">╱</button>' +
      '<button class="tool" data-action="tool" data-v="rect" aria-label="Rectangle">▭</button>' +
      '<button class="tool" data-action="tool" data-v="ellipse" aria-label="Circle">◯</button>' +
      '<button class="tool" data-action="tool" data-v="triangle" aria-label="Triangle">△</button>' : '') +
      (st.allowUndo ? '<button class="tool" data-action="undo" aria-label="Undo">↶</button><button class="tool" data-action="redo" aria-label="Redo">↷</button>' : '') +
      '<button class="tool" data-action="clear" aria-label="Clear canvas">🗑️</button></div>' +
      '<div class="sizerow"><input type="range" id="sizeRange" min="' + SIZE_RANGE[0] + '" max="' + SIZE_RANGE[1] + '" value="' + app.brush + '" data-bind="penSize" aria-label="Line thickness">' +
      '<span class="size-preview"><span class="dot" id="sizeDot"></span></span></div>' +
      '<div class="toolrow colorrow">' + colors + '<input type="color" value="#111111" data-bind="penColor" aria-label="Custom colour"></div></div>' +
      (party
        ? '<div class="actions" style="grid-template-columns:1fr"><button class="btn ok" data-action="done">✅ Done</button></div>'
        : '<div class="actions" style="grid-template-columns:' + (st.allowSkip ? '2fr 1fr 1fr' : '2fr 1fr') + '"><button class="btn ok" data-action="found">✅ Someone got it!</button>' +
          (st.allowSkip ? '<button class="btn" data-action="skip">⏭ Skip Word</button>' : '') + '<button class="btn danger" data-action="timeup">⏰ Time’s Up</button></div>') +
      '</div></div>';
  }

  function viewPick(g) {
    var t = g.turn;
    var p = Scoring.points(g.settings, t.remaining, t.difficulty);
    var btns = g.players.map(function (pl, i) {
      if (i === t.drawer) return '';
      return '<button class="btn team-btn big block" ' + teamStyle(pl) + ' data-action="pickFinder" data-i="' + i + '">✅ ' + esc(pl.name) + '</button>';
    }).join('');
    return '<div class="page center"><div class="card" style="width:100%;text-align:center">' +
      '<div class="big-emoji">🙋</div><h2>Who got it?</h2>' +
      '<p class="muted" style="margin:6px 0">Found in ' + t.timeTaken + 's: the finder earns <b>+' + p.finder + '</b>.</p></div>' +
      '<div class="stack" style="width:100%">' + btns + '<button class="btn block" data-action="pickNone">Nobody actually got it</button></div></div>';
  }

  function viewPartyResult(g) {
    var t = g.turn, last = g.round >= g.settings.partyRounds;
    return '<div class="page center"><div class="card result-hero" style="width:100%"><div class="big-emoji">' + (t.outcome === 'done' ? '🎨' : '⏰') + '</div>' +
      '<h2>' + (t.outcome === 'done' ? 'Nice drawing!' : 'Time’s up!') + '</h2>' +
      '<p class="muted" style="margin-top:8px">The word was</p><div class="word">' + esc(t.word) + '</div>' +
      '<p class="hint">Round ' + g.round + ' of ' + g.settings.partyRounds + '</p></div>' +
      '<button class="btn primary big block" data-action="next">📱 Next person</button>' +
      '<button class="btn big block" data-action="nextRound">' + (last ? '🏁 Everyone’s drawn: finish' : '🔁 Everyone’s drawn: round ' + (g.round + 1)) + '</button>' +
      '<button class="btn ghost block" data-action="quit">Quit game</button></div>';
  }

  function viewResult(g) {
    if (isParty(g)) return viewPartyResult(g);
    var t = g.turn, drawer = g.players[t.drawer];
    var head, emoji;
    if (t.outcome === 'found') { emoji = '🎉'; head = esc(g.players[t.finder].name) + ' got it!'; }
    else if (t.outcome === 'skip') { emoji = '⏭️'; head = 'Word skipped'; }
    else { emoji = '⏰'; head = 'Nobody found it!'; }
    var gains = {};
    if (t.drawerChange) gains[t.drawer] = t.drawerChange;
    if (t.outcome === 'found') gains[t.finder] = t.points;
    var last = g.turnIndex + 1 >= g.totalTurns;
    var nextP = g.players[g.order[g.turnIndex + 1]];
    var change = t.drawerChange > 0 ? '+' + t.drawerChange : t.drawerChange < 0 ? '−' + (-t.drawerChange) : '0';
    return '<div class="page"><div class="card result-hero"><div class="big-emoji">' + emoji + '</div><h2>' + head + '</h2>' +
      '<p class="muted" style="margin-top:8px">The word was</p><div class="word">' + esc(t.word) + '</div>' +
      '<p class="hint">' + esc(t.category) + ' · ' + esc(DIFF_LABEL[t.difficulty]) + '</p>' +
      '<div class="stat-grid"><div class="stat"><b>' + (t.outcome === 'timeup' ? g.settings.duration : t.timeTaken) + 's</b><span>Time taken</span></div>' +
      '<div class="stat"><b>' + (t.outcome === 'found' ? '+' + t.points : '–') + '</b><span>Finder</span></div>' +
      '<div class="stat"><b>' + change + '</b><span>' + esc(drawer.name) + ' (artist)</span></div></div></div>' +
      '<div class="card"><h3>Scoreboard</h3>' + scoreRows(g.players, t.drawer, gains) + '</div>' +
      '<div class="footer-bar"><button class="btn ghost" data-action="quit">Quit</button>' +
      '<button class="btn primary big" data-action="next">' + (last ? '🏆 Final results' : 'Next: ' + esc(nextP.name) + ' →') + '</button></div></div>';
  }

  function viewScores() {
    var g = app.game;
    return '<div class="page"><div class="topbar"><button class="icon-btn" data-action="hideScores" aria-label="Back">←</button><h2>Scoreboard</h2></div>' +
      '<div class="card">' + scoreRows(g.players, g.phase === 'over' ? -1 : g.turn.drawer) + '</div>' +
      '<p class="hint" style="text-align:center">Round ' + g.turn.round + ' of ' + g.settings.rounds + '</p>' +
      '<div class="footer-bar"><button class="btn primary" data-action="hideScores">Back to game</button></div></div>';
  }

  function viewOver(g) {
    if (isParty(g)) {
      return '<div class="confetti" id="confetti" aria-hidden="true"></div><div class="page center">' +
        '<div class="trophy">🎉</div><h1>That’s a wrap!</h1>' +
        '<p class="muted">' + (g.turnIndex + 1) + ' drawings in ' + g.round + (g.round === 1 ? ' round.' : ' rounds.') + '</p>' +
        '<button class="btn primary big block" data-action="playAgain">🔁 Play again</button>' +
        '<button class="btn ghost block" data-action="goHome">🏠 Return home</button></div>';
    }
    var rank = Scoring.ranking(g.players);
    var winners = rank.filter(function (r) { return r.rank === 1; });
    var tie = winners.length > 1;
    var w = winners[0].team;
    return '<div class="confetti" id="confetti" aria-hidden="true"></div><div class="page">' +
      '<div class="card winner-card" ' + teamStyle(w) + '><div class="trophy">🏆</div>' +
      '<p class="muted" style="font-weight:800">' + (tie ? 'IT’S A TIE!' : 'WINNER') + '</p>' +
      '<h1>' + (tie ? winners.map(function (r) { return esc(r.team.name); }).join(' & ') : esc(w.name)) + '</h1>' +
      '<p style="font-size:1.6rem;font-weight:900">' + w.score + ' points</p></div>' +
      '<div class="card"><h3>Final rankings</h3>' + scoreRows(g.players, -1) + '</div>' +
      '<div class="card"><div class="stat-grid">' +
      '<div class="stat"><b>' + g.stats.found + '</b><span>Words found</span></div>' +
      '<div class="stat"><b>' + g.settings.rounds + '</b><span>Rounds played</span></div>' +
      '<div class="stat"><b>' + g.stats.played + '</b><span>Turns played</span></div></div>' +
      '</div>' +
      '<div class="stack"><button class="btn primary big block" data-action="playAgain">🔁 Play again</button>' +
      '<button class="btn ghost block" data-action="goHome">🏠 Return home</button></div></div>';
  }

  /* ================================================================== rendering */

  var VIEWS = {
    home: viewHome, players: viewPlayers, setup: viewSetup, howto: viewHowto,
    settings: viewSettings, party: viewParty, words: viewWords, rules: viewRules, scores: viewScores, modes: viewModes,
    intro: viewIntro, pass: viewPass, choose: viewChoose, reveal: viewReveal, draw: viewDraw, pick: viewPick, result: viewResult, over: viewOver
  };
  var MOUNTS = { reveal: mountReveal, draw: mountDraw, over: mountOver, words: mountWords };

  function currentKey() {
    if (app.game && app.screen === 'game') return app.game.phase;
    return app.screen;
  }

  function render() {
    var key = currentKey();
    if (!VIEWS[key]) { app.screen = 'home'; key = 'home'; }
    // The drawing screen owns a live timer: never rebuild them in place.
    if (key === 'draw' && app.shown === key) return;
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
    if (key === 'choose' || key === 'reveal') wipeSecrets();
    if (key === 'reveal' || key === 'draw') stopTimer();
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
    setPeek(false);
    U.$$('[data-secret]').forEach(function (n) { n.textContent = ''; n.hidden = true; });
    var s = $('#secret');
    if (s) { s.hidden = false; s.classList.add('hidden-word'); s.textContent = '🙈 Word hidden'; }
  }

  function mountReveal() {
    if (isParty(app.game)) return; // no countdown: the artist peeks as needed, then starts drawing
    var secs = app.game.settings.revealSecs;
    stopTimer();
    app.timer = Timer.create({
      seconds: secs,
      onTick: function (ms) {
        var f = $('#countFill'), t = $('#countText');
        if (f) f.style.width = (ms / (secs * 1000) * 100) + '%';
        if (t && ms > 0) t.textContent = 'Hiding in ' + Math.ceil(ms / 1000) + 's' + (app.game.settings.autoStart ? ', then drawing starts…' : '…');
      },
      onEnd: function () {
        wipeSecrets();
        var t = $('#countText');
        Sound.play('click');
        if (app.game && app.game.settings.autoStart) { actions.startDraw(); return; }
        if (t) t.textContent = 'The word is hidden. Tap Start Drawing when you’re ready.';
      }
    });
    app.timer.start();
  }

  function mountDraw() {
    var g = app.game, t = g.turn, secs = g.settings.duration;
    app.ui.paused = false; app.ui.lastSec = -1;
    planHint(t.word);
    app.board = DrawingCanvas.create($('#board'), {
      onChange: syncToolbar,
      onBlocked: function () { toast('One continuous line! Undo to start over.'); }
    });
    app.board.setSize(app.brush);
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
    updateHint(1 - ms / (secs * 1000));
    var f = $('#trackFill'); if (f) f.style.width = (ms / (secs * 1000) * 100) + '%';
    if (sec !== app.ui.lastSec) {
      app.ui.lastSec = sec;
      if (sec <= 5 && sec > 0) Sound.play('tick');
    }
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

  /** Picking a colour switches the eraser back to the pencil but keeps a chosen shape tool. */
  function keepShapeTool() {
    if (app.board && app.board.state().tool === 'eraser') app.board.setTool('pen');
  }

  function syncToolbar() {
    var tb = $('#toolbar');
    if (!tb || !app.board) return;
    var st = app.board.state();
    U.$$('[data-action="tool"]', tb).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === st.tool); });
    var dot = $('#sizeDot'), range = $('#sizeRange');
    if (dot) { dot.style.width = dot.style.height = Math.max(2, st.size) + 'px'; }
    if (range) range.value = st.size;
    U.$$('[data-action="color"]', tb).forEach(function (b) { b.classList.toggle('on', st.tool !== 'eraser' && b.getAttribute('data-v') === st.color); });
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
    Sound.play(outcome === 'found' || outcome === 'done' ? 'correct' : outcome === 'skip' ? 'skip' : 'buzz');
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

  /* ================================================================== actions */

  var actions = {
    nav: function (el) {
      var to = el.getAttribute('data-to');
      app.screen = to; render();
    },
    play: function () { app.screen = 'players'; render(); },
    quickPlay: function () { app.screen = 'setup'; render(); },
    openModes: function (el) { app.modesBack = el.getAttribute('data-from') || 'home'; app.screen = 'modes'; render(); },
    useMode: function (el) {
      var id = el.getAttribute('data-v'), st = app.settings;
      if (id === 'party') { app.screen = 'party'; render(); return; }
      if (id === 'challenge') { st.challenge = true; saveSettings(); toast('Challenge add-on turned on'); }
      app.screen = 'setup'; render();
    },
    toggleChallenge: function (el) {
      var id = el.getAttribute('data-v'), c = app.settings.challenges, i = c.indexOf(id);
      if (i >= 0) { if (c.length === 1) { toast('Keep at least one challenge enabled.'); return; } c.splice(i, 1); } else c.push(id);
      saveSettings(); render();
    },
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
    clearAllData: function () {
      confirmBox({ title: 'Clear all Pictionary data?', text: 'Deletes the saved game, players, rules, custom words, theme and sound choices on this device.', ok: 'Clear everything', danger: true,
        onOk: function () {
          DataManager.clearGame('pictionary');
          app.settings = Game.defaultSettings(); app.custom = []; app.saved = null; app.ui = freshUi();
          Sound.enabled = false;
          setTheme((window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light');
          render(); toast('All Pictionary data cleared');
        } });
    },
    resetSettings: function () {
      confirmBox({ title: 'Reset settings?', text: 'Player names, game options, theme and sound go back to defaults. Custom words are kept.', ok: 'Reset', danger: true,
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
      if (['rounds', 'partyRounds', 'duration', 'revealSecs', 'challengeChance'].indexOf(key) >= 0) v = parseInt(v, 10);
      s[key] = v;
      saveSettings(); render();
    },
    pcount: function (el) {
      var s = app.settings;
      s.playerCount = U.clamp(s.playerCount + parseInt(el.getAttribute('data-v'), 10), Game.MIN_PLAYERS, Game.MAX_PLAYERS);
      saveSettings(); render();
    },
    toggle: function (el) {
      var k = el.getAttribute('data-key'), s = app.settings;
      if (k === 'sound') { setSound(!Sound.enabled); }
      else if (k === 'theme') { var t = currentTheme() === 'dark' ? 'light' : 'dark'; setTheme(t); GameStorage.set('theme', t); }
      else {
        s[k] = !s[k];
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
      app.screen = 'rules'; app.ui = freshUi();
      commit();
    },
    startParty: function () {
      var c = WordSelector.check(app.settings, app.custom);
      if (!c.ok) { toast(c.message); return; }
      app.game = Game.createParty(app.settings); app.saved = null;
      app.screen = 'game'; app.ui = freshUi();
      commit();
    },
    hideRules: function () { app.screen = 'game'; render(); },

    /* ---- turn flow ---- */
    toPass: function () { if (Game.toPass(app.game)) commit(); },
    ready: function () {
      if (!app.game) return;
      PartyFullscreen.auto();
      if (app.game.phase === 'intro') Game.toPass(app.game);
      if (app.game.phase !== 'pass') return;
      if (!Game.ready(app.game, app.custom)) { toast('No words match these settings. Change the difficulty or categories.'); return; }
      Sound.play('click');
      commit();
    },
    chooseWord: function (el) {
      PartyFullscreen.auto();
      if (app.game && Game.chooseWord(app.game, +el.getAttribute('data-i'))) { Sound.play('click'); commit(); }
    },
    startDraw: function (el) { if (el) PartyFullscreen.auto(); if (Game.startDrawing(app.game)) commit(); },
    found: function () { endTurn('found'); },
    skip: function () { endTurn('skip'); },
    timeup: function () { endTurn('timeup'); },
    done: function () { endTurn('done'); },
    pickFinder: function (el) {
      if (!app.game || app.game.phase !== 'pick') return;
      if (Game.pickFinder(app.game, +el.getAttribute('data-i'))) { Sound.play('correct'); commit(); }
    },
    pickNone: function () {
      if (!app.game || app.game.phase !== 'pick') return;
      if (Game.pickFinder(app.game, null)) { Sound.play('buzz'); commit(); }
    },
    next: function () { if (Game.next(app.game)) commit(); },
    nextRound: function () { if (Game.next(app.game, true)) commit(); },
    showScores: function () { app.screen = 'scores'; render(); },
    hideScores: function () { app.screen = 'game'; render(); },
    quit: function () {
      var release = holdTimer();
      confirmBox({ title: 'Quit this game?', text: isParty(app.game) ? 'The party will end.' : 'Scores and progress will be lost.', ok: 'Quit game', cancel: 'Keep playing', danger: true,
        onOk: endGameToHome, onCancel: release });
    },
    playAgain: function () { var to = isParty(app.game) ? 'party' : 'setup'; app.game = null; app.screen = to; render(); },
    goHome: function () { app.game = null; app.screen = 'home'; render(); },

    /* ---- drawing tools ---- */
    pause: function () { if (app.game && app.game.settings.allowPause) setPaused(!app.ui.paused); },
    tool: function (el) { if (app.board) { app.board.setTool(el.getAttribute('data-v')); syncToolbar(); } },
    color: function (el) {
      if (!app.board) return;
      app.board.setColor(el.getAttribute('data-v')); keepShapeTool(); syncToolbar();
    },
    undo: function () { if (app.board) app.board.undo(); },
    redo: function () { if (app.board) app.board.redo(); },
    clear: function () {
      if (!app.board || !app.board.strokeCount()) return;
      var release = holdTimer();
      confirmBox({ title: 'Clear the whole drawing?', text: 'This can’t be undone.', ok: 'Clear it', danger: true,
        onOk: function () { if (app.board) app.board.clear(); release(); }, onCancel: release });
    },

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

  /* Buttons that move the turn on ask first, so a stray touch can't. The titles never contain a secret word. */
  var CONFIRM = {
    ready: function () { return ['Show the words?', 'Only the artist should be looking.']; },
    chooseWord: function (el) {
      var i = +el.getAttribute('data-i');
      return [isParty(app.game) ? 'Draw word ' + (i + 1) + '?' : 'Draw this word?', 'You can’t change it after this.'];
    },
    startDraw: function () { return ['Start drawing?', 'The timer starts now.']; },
    done: function () { return ['Finished drawing?', 'This ends the turn and shows the word.']; },
    found: function () { return ['Someone got it?', 'This stops the timer.']; },
    skip: function () { return ['Skip this word?', 'This ends the turn.']; },
    timeup: function () { return ['End the turn?', 'This counts as nobody finding the word.']; },
    pickFinder: function (el) { return ['Give the points?', app.game.players[+el.getAttribute('data-i')].name + ' guessed the word.']; },
    pickNone: function () { return ['Nobody got it?', 'No one gets points for this word.']; },
    next: function () { return ['Move on?', 'Pass the phone to the next person.']; },
    nextRound: function () { return ['Has everyone drawn?', 'This ends the round.']; },
    delWord: function () { return ['Delete this word?', 'It will be removed from your custom words.']; }
  };

  function confirmThen(el, spec, fn) {
    var release = holdTimer(); // the clock waits while the question is open
    confirmBox({ title: spec[0], text: spec[1], ok: 'Confirm', onCancel: release,
      onOk: function () { release(); fn(el); } });
  }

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
    var ask = CONFIRM[el.getAttribute('data-action')];
    if (ask) confirmThen(el, ask(el), fn);
    else fn(el, e);
  });

  function peekTarget(e) { return e.target.closest ? e.target.closest('[data-peek]') : null; }
  function isPeekKey(e) { return e.key === ' ' || e.key === 'Enter'; }
  document.addEventListener('pointerdown', function (e) { if (peekTarget(e)) setPeek(true); });
  ['pointerup', 'pointercancel'].forEach(function (type) { document.addEventListener(type, function () { setPeek(false); }); });
  document.addEventListener('keydown', function (e) { if (isPeekKey(e) && peekTarget(e)) { e.preventDefault(); setPeek(true); } });
  document.addEventListener('keyup', function (e) { if (isPeekKey(e)) setPeek(false); });
  document.addEventListener('contextmenu', function (e) { if (peekTarget(e)) e.preventDefault(); }); // long press
  window.addEventListener('blur', function () { setPeek(false); });

  function handleBind(el, final) {
    var b = el.getAttribute('data-bind'), s = app.settings;
    var i = parseInt(el.getAttribute('data-i'), 10), j = parseInt(el.getAttribute('data-j'), 10);
    if (b === 'playerName') {
      var nm = el.value.slice(0, 20);
      if (final && !nm.trim()) { nm = Game.defaultSettings().players[i].name; el.value = nm; }
      s.players[i].name = nm.trim() ? nm : s.players[i].name;
      saveSettings();
    } else if (b === 'num') {
      var key = el.getAttribute('data-key'), lim = LIMITS[key], n = parseInt(el.value, 10);
      if (!isNaN(n) && n >= lim[0] && n <= lim[1]) { s[key] = n; saveSettings(); }
      if (final) { if (isNaN(n)) n = s[key]; s[key] = U.clamp(n, lim[0], lim[1]); saveSettings(); render(); }
    } else if (b === 'penSize') {
      app.brush = U.toInt(el.value, 6, SIZE_RANGE[0], SIZE_RANGE[1]);
      if (app.board) { app.board.setSize(app.brush); syncToolbar(); }
    } else if (b === 'penColor') {
      if (app.board) { app.board.setColor(el.value); keepShapeTool(); syncToolbar(); }
    } else if (b === 'wordCat' && final) {
      var w = $('#newCatWrap'); if (w) w.hidden = el.value !== 'new';
      app.ui.wordsCat = el.value;
    }
  }
  document.addEventListener('input', function (e) { if (e.target.getAttribute && e.target.getAttribute('data-bind')) handleBind(e.target, false); });
  document.addEventListener('change', function (e) { if (e.target.getAttribute && e.target.getAttribute('data-bind')) handleBind(e.target, true); });

  // remember which collapsible groups are open (the toggle event doesn't bubble, so capture it)
  document.addEventListener('toggle', function (e) {
    var d = e.target;
    if (d && d.getAttribute && d.getAttribute('data-dkey')) app.ui.open[d.getAttribute('data-dkey')] = d.open;
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (app.modal) { var h = app.modal; closeModal(); if (h.cancel) h.cancel(); }
      return;
    }
    if (app.modal || isTyping(e.target) || e.altKey || e.metaKey) return;
    var k = (e.key || '').toLowerCase();
    if (app.shown === 'draw' && app.board) {
      var cfg = app.game ? app.game.settings : {};
      if (cfg.allowUndo !== false && e.ctrlKey && k === 'z') { e.preventDefault(); if (e.shiftKey) app.board.redo(); else app.board.undo(); return; }
      if (cfg.allowUndo !== false && e.ctrlKey && k === 'y') { e.preventDefault(); app.board.redo(); return; }
      if (e.key === ' ') { e.preventDefault(); if (cfg.allowPause !== false) setPaused(!app.ui.paused); return; }
    }
    if (k === 'f' && !e.ctrlKey && PartyFullscreen.supported) {
      e.preventDefault(); PartyFullscreen.toggle();
    }
  });
  // Space would also "click" a focused button on key-up; swallow it while drawing.
  document.addEventListener('keyup', function (e) {
    if (e.key === ' ' && app.shown === 'draw' && !app.modal && !isTyping(e.target)) e.preventDefault();
  });

  // Going to the background: hide any visible secret and pause the clock.
  document.addEventListener('visibilitychange', function () {
    // The word choices are redrawn on return; a revealed word stays hidden.
    if (!document.hidden) { if (app.shown === 'choose') render(); return; }
    wipeSecrets();
    if (app.shown === 'draw' && app.game && app.game.settings.allowPause) setPaused(true);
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
