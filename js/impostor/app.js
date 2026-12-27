/* =========================================================================
   Impostor Who? — App / UI controller
   Renders every screen, wires up input, sound, confetti and overlays.
   Game rules live in game.js / voting.js; this file only drives them.

   Privacy rules enforced here:
   - A secret is only written into the DOM while its owner holds the card
     open, and is wiped as soon as the card is hidden.
   - Transient UI state (card open, vote selection) is never persisted, so
     a refresh always lands on a "face-down" / "pass the phone" screen.
   ========================================================================= */
(function () {
  'use strict';

  var G = window.Game;
  var V = window.Voting;
  var WB = window.WordBank;
  var Store = window.GameStorage;

  /* ================================================================ state */

  var app = {
    settings: Store.loadSettings(),
    players: Store.loadPlayers(),
    game: null,
    screen: 'welcome',
    ui: freshUi()
  };

  function freshUi() {
    return {
      revealed: false,
      revealedOnce: false,
      voteStep: 'pass',
      selected: null,
      suspenseDone: false,
      celebrated: false,
      busy: false,
      nameError: '',
      lastAdded: -1,
      timer: null
    };
  }

  /* ============================================================== helpers */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  /** Query inside the active screen only (an outgoing screen may still be animating out). */
  function $s(sel) { return current.el ? current.el.querySelector(sel) : null; }
  function $sAll(sel) { return current.el ? $all(sel, current.el) : []; }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function plural(n, one, many) { return n === 1 ? one : (many || one + 's'); }

  /** "A", "A & B", "A, B & C" */
  function joinNames(names) {
    if (names.length <= 1) return names.join('');
    return names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
  }

  var AVATAR_COLORS = ['#8b5cf6', '#6366f1', '#3b82f6', '#06b6d4', '#14b8a6', '#22c55e',
    '#eab308', '#f97316', '#ec4899', '#d946ef', '#f43f5e', '#0ea5e9'];

  function colorFor(name) {
    var h = 0;
    var s = String(name).toLowerCase();
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return AVATAR_COLORS[h % AVATAR_COLORS.length];
  }

  function avatar(name, size) {
    var initial = Array.from(String(name).trim())[0] || '?';
    return '<span class="avatar ' + (size || '') + '" style="--c:' + colorFor(name) + '" aria-hidden="true">' +
      esc(initial.toUpperCase()) + '</span>';
  }

  function nameOf(id) {
    var p = app.game && G.player(app.game, id);
    return p ? p.name : '?';
  }

  function buzz(pattern) {
    try {
      var ua = navigator.userActivation;
      if (navigator.vibrate && (!ua || ua.hasBeenActive)) navigator.vibrate(pattern);
    } catch (e) { /* haptics are optional */ }
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function saveSettings() { Store.saveSettings(app.settings); }
  function savePlayers() { Store.savePlayers(app.players); }

  /* ================================================================ icons */

  var I = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    soundOn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14"/></svg>',
    soundOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 015.8 1c0 2-3 3-3 3M12 17h.01"/></svg>',
    userMinus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 11h-6"/></svg>',
    exit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
    hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 00-4 0v5M14 10V4a2 2 0 00-4 0v6M10 10.5V6a2 2 0 00-4 0v8a8 8 0 0016 0v-3a2 2 0 00-4 0"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>',
    logo: '<svg class="logo-svg" viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="lgA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a855f7"/><stop offset=".5" stop-color="#6366f1"/><stop offset="1" stop-color="#3b82f6"/></linearGradient></defs><rect x="4" y="4" width="112" height="112" rx="30" fill="url(#lgA)"/><path d="M16 50c0-13 22-17 44-10 22-7 44-3 44 10 0 17-15 26-28 22-7-2-11-9-16-9s-9 7-16 9c-13 4-28-5-28-22z" fill="#fff"/><ellipse class="eye" cx="40" cy="52" rx="10" ry="6.5" fill="#1e1b4b"/><ellipse class="eye" cx="80" cy="52" rx="10" ry="6.5" fill="#1e1b4b"/><circle class="pupil" cx="43" cy="51" r="2.2" fill="#67e8f9"/><circle class="pupil" cx="83" cy="51" r="2.2" fill="#67e8f9"/><path d="M51 86c0-6 4-9 9-9s9 3 9 8c0 6-9 6-9 12" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round"/><circle cx="60" cy="106" r="3.4" fill="#fff"/></svg>'
  };

  /* ================================================================ sound */
  /* All sounds are synthesised with the Web Audio API: no files, no network. */

  var Sound = (function () {
    var ctx = null;

    function ensure() {
      if (!app.settings.sound) return null;
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }

    function tone(freq, start, dur, opts) {
      var c = ensure();
      if (!c) return;
      opts = opts || {};
      var t0 = c.currentTime + (start || 0);
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = opts.type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
      var vol = opts.vol || 0.12;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, dur / 3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    }

    function seq(notes, step, opts) {
      notes.forEach(function (f, i) { tone(f, i * step, (opts && opts.dur) || step * 1.6, opts); });
    }

    var sfx = {
      tap: function () { tone(540, 0, 0.06, { type: 'triangle', vol: 0.07 }); },
      add: function () { tone(660, 0, 0.08, { type: 'triangle', vol: 0.08 }); tone(990, 0.06, 0.1, { type: 'triangle', vol: 0.07 }); },
      remove: function () { tone(440, 0, 0.1, { type: 'triangle', vol: 0.07, to: 260 }); },
      error: function () { tone(150, 0, 0.22, { type: 'sawtooth', vol: 0.06 }); },
      flip: function () { tone(280, 0, 0.18, { type: 'sine', vol: 0.09, to: 820 }); },
      reveal: function () { seq([523, 659, 784], 0.07, { type: 'triangle', vol: 0.08, dur: 0.3 }); },
      impostor: function () {
        tone(220, 0, 0.6, { type: 'sawtooth', vol: 0.06, to: 98 });
        tone(233, 0.04, 0.6, { type: 'square', vol: 0.03, to: 104 });
      },
      next: function () { tone(480, 0, 0.07, { type: 'sine', vol: 0.08 }); tone(720, 0.07, 0.09, { type: 'sine', vol: 0.08 }); },
      tick: function () { tone(880, 0, 0.09, { type: 'square', vol: 0.05 }); },
      go: function () { seq([523, 784, 1046], 0.05, { type: 'triangle', vol: 0.1, dur: 0.4 }); },
      vote: function () { tone(330, 0, 0.12, { type: 'square', vol: 0.05 }); tone(660, 0.1, 0.16, { type: 'triangle', vol: 0.08 }); },
      drum: function () {
        for (var i = 0; i < 14; i++) tone(90 + (i % 2) * 12, i * 0.1, 0.08, { type: 'triangle', vol: 0.05 + i * 0.006 });
      },
      innocent: function () { seq([392, 330, 262], 0.12, { type: 'sine', vol: 0.09, dur: 0.35 }); },
      caught: function () { seq([392, 523, 659, 784], 0.08, { type: 'square', vol: 0.05, dur: 0.25 }); },
      win: function () {
        seq([523, 659, 784, 1046], 0.11, { type: 'triangle', vol: 0.1, dur: 0.3 });
        tone(784, 0.5, 0.5, { type: 'triangle', vol: 0.08 });
        tone(1046, 0.5, 0.7, { type: 'triangle', vol: 0.09 });
      },
      evil: function () {
        seq([294, 277, 262, 247], 0.14, { type: 'sawtooth', vol: 0.05, dur: 0.3 });
        tone(110, 0.56, 0.8, { type: 'sawtooth', vol: 0.06, to: 82 });
      }
    };

    return {
      play: function (name) { try { if (sfx[name]) sfx[name](); } catch (e) { /* audio is optional */ } },
      unlock: function () { ensure(); }
    };
  })();

  /* ============================================================= confetti */

  var Confetti = (function () {
    var canvas = $('#confetti');
    var ctx = canvas.getContext && canvas.getContext('2d');
    var parts = [];
    var raf = null;
    var dpr = 1;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
    }

    function burst(colors, count) {
      if (!ctx) return;
      resize();
      var n = reducedMotion() ? Math.round(count / 4) : count;
      var w = window.innerWidth;
      for (var i = 0; i < n; i++) {
        var fromSide = i % 2 ? 1 : -1;
        parts.push({
          x: i < n * 0.6 ? Math.random() * w : (fromSide > 0 ? -10 : w + 10),
          y: i < n * 0.6 ? -20 - Math.random() * window.innerHeight * 0.6 : window.innerHeight * (0.5 + Math.random() * 0.3),
          vx: i < n * 0.6 ? (Math.random() - 0.5) * 2 : -fromSide * (4 + Math.random() * 5),
          vy: i < n * 0.6 ? 2 + Math.random() * 3 : -(8 + Math.random() * 6),
          s: 6 + Math.random() * 8,
          r: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          c: colors[i % colors.length],
          shape: i % 3,
          life: 0
        });
      }
      if (!raf) raf = requestAnimationFrame(loop);
    }

    function loop() {
      var h = window.innerHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, h);
      parts = parts.filter(function (p) { return p.y < h + 40 && p.life < 600; });
      parts.forEach(function (p) {
        p.life++;
        p.vy += 0.12;
        p.vx *= 0.99;
        p.x += p.vx + Math.sin(p.life / 12) * 0.6;
        p.y += Math.min(p.vy, 7);
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        if (p.shape === 0) ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.s / 3, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.beginPath(); ctx.moveTo(0, -p.s / 2); ctx.lineTo(p.s / 2, p.s / 2); ctx.lineTo(-p.s / 2, p.s / 2); ctx.fill(); }
        ctx.restore();
      });
      if (parts.length) raf = requestAnimationFrame(loop);
      else { raf = null; ctx.clearRect(0, 0, canvas.width, canvas.height); }
    }

    return {
      burst: burst,
      stop: function () { parts = []; }
    };
  })();

  /* ============================================================== overlay */

  var overlay = $('#overlay');

  /** Big animated sequence (e.g. 3-2-1-VOTE). Blocks input while running. */
  function sequence(steps, done, opts) {
    opts = opts || {};
    app.ui.busy = true;
    overlay.hidden = false;
    overlay.className = 'overlay show ' + (opts.tone || '');
    var i = 0;
    function step() {
      if (i >= steps.length) {
        overlay.classList.add('hide');
        setTimeout(function () {
          overlay.hidden = true;
          overlay.className = 'overlay';
          overlay.innerHTML = '';
          app.ui.busy = false;
          if (done) done();
        }, 260);
        return;
      }
      var s = steps[i];
      var last = i === steps.length - 1;
      overlay.innerHTML = '<div class="overlay-inner"><div class="count ' + (s.length > 2 ? 'word' : '') +
        '">' + esc(s) + '</div>' + (opts.sub ? '<div class="overlay-sub">' + esc(opts.sub) + '</div>' : '') + '</div>';
      Sound.play(last && opts.goSound !== false ? 'go' : 'tick');
      buzz(last ? 40 : 15);
      i++;
      setTimeout(step, last ? (opts.lastMs || 750) : (opts.stepMs || 800));
    }
    step();
  }

  function banner(title, sub, done) {
    sequence([title], done, { sub: sub, lastMs: 1300 });
  }

  /* ================================================================ toast */

  var toastEl = $('#toast');
  var toastTimer = null;
  function toast(msg, kind) {
    toastEl.textContent = msg;
    toastEl.className = 'toast show ' + (kind || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = 'toast'; }, 2600);
  }

  /* ================================================================ modal */

  var modalRoot = $('#modal-root');

  function openModal(opts) {
    var actions = (opts.actions || []).map(function (a) {
      return '<button class="btn ' + (a.variant || 'btn-ghost') + '" data-action="' + a.action + '"' +
        (a.data ? Object.keys(a.data).map(function (k) { return ' data-' + k + '="' + esc(a.data[k]) + '"'; }).join('') : '') +
        '>' + a.label + '</button>';
    }).join('');
    modalRoot.innerHTML =
      '<div class="modal-backdrop" data-backdrop="1">' +
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
          '<div class="modal-grabber" aria-hidden="true"></div>' +
          '<div class="modal-head"><h3 id="modal-title">' + opts.title + '</h3>' +
          '<button class="icon-btn sm" data-action="close-modal" aria-label="Close">' + I.close + '</button></div>' +
          '<div class="modal-body">' + (opts.body || '') + '</div>' +
          (actions ? '<div class="modal-actions">' + actions + '</div>' : '') +
        '</div>' +
      '</div>';
    requestAnimationFrame(function () {
      var b = $('.modal-backdrop', modalRoot);
      if (b) b.classList.add('open');
    });
  }

  function closeModal() {
    var b = $('.modal-backdrop', modalRoot);
    if (!b) return;
    b.classList.remove('open');
    b.classList.add('closing');
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 250);
  }

  function modalOpen() { return !!$('.modal-backdrop', modalRoot); }

  function howToPlayHtml() {
    var steps = [
      ['👥', 'Gather your crew', 'Add 3 or more players and pick a category. Everyone plays on this one phone.'],
      ['🤫', 'Peek in secret', 'Pass the phone around. Each player privately sees the secret word — except the impostor.'],
      ['💬', 'Give clues', 'Taking turns, everyone says one word or short clue about the secret word before their time runs out. Too obvious and the impostor learns it; too vague and you look guilty.'],
      ['🗳️', 'Vote', 'Discuss, then pass the phone again to cast secret votes. Each voter gets 10 seconds. Ties go to a revote.'],
      ['🎯', 'Last chance', 'If the impostor is caught they get one timed guess at the word. Guess right and the impostors steal the win!'],
      ['🏆', 'Win', 'Crew wins by catching every impostor. Impostors win by surviving every round, outnumbering the crew, or guessing the word.']
    ];
    return '<ol class="howto">' + steps.map(function (s) {
      return '<li><span class="howto-icon">' + s[0] + '</span><div><b>' + s[1] + '</b><p>' + s[2] + '</p></div></li>';
    }).join('') + '</ol>';
  }

  /* =============================================================== screens */

  var stage = $('#stage');
  var current = { key: null, el: null, cleanup: null };

  /**
   * Shows a screen. A new key animates a fresh screen in; the same key just
   * refreshes its content in place (keeping scroll position).
   */
  function show(key, html, mount) {
    if (current.key === key && current.el) {
      current.el.classList.remove('stagger');
      var body = $('.screen-body', current.el);
      var top = body ? body.scrollTop : 0;
      current.el.innerHTML = html;
      var nb = $('.screen-body', current.el);
      if (nb) nb.scrollTop = top;
      if (mount) mount(current.el);
      return;
    }
    if (current.cleanup) { current.cleanup(); current.cleanup = null; }
    var old = current.el;
    if (old) {
      // Wipe any secret before the old screen animates out.
      $all('[data-secret]', old).forEach(function (n) { n.innerHTML = ''; });
      old.classList.add('screen-exit');
      old.setAttribute('aria-hidden', 'true');
      old.style.pointerEvents = 'none';
      setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 420);
    }
    var el = document.createElement('section');
    el.className = 'screen screen-enter stagger';
    el.setAttribute('data-screen', key.split(':')[0]);
    el.innerHTML = html;
    stage.appendChild(el);
    current = { key: key, el: el, cleanup: null };
    if (mount) mount(el);
  }

  function onCleanup(fn) { current.cleanup = fn; }

  function commit() {
    if (app.game) Store.saveGame(app.game);
    render();
  }

  function render() {
    var g = app.game;
    if (!g) {
      if (app.screen === 'players') return renderPlayers();
      if (app.screen === 'config') return renderConfig();
      return renderWelcome();
    }
    switch (g.phase) {
      case 'reveal': return renderReveal();
      case 'clues': return renderClues();
      case 'discussion': return renderDiscussion();
      case 'voting': return renderVoting();
      case 'voteResults': return renderVoteResults();
      case 'elimination': return renderElimination();
      case 'guess': return renderGuess();
      case 'results': return renderResults();
      default:
        quitGame();
    }
  }

  /* ---------------------------------------------------------- top bars */

  function setupBar(title, back, step) {
    return '<header class="topbar">' +
      '<button class="icon-btn" data-action="' + back + '" aria-label="Back">' + I.back + '</button>' +
      '<div class="topbar-title">' + title + '</div>' +
      '<span class="step-pill">Step ' + step + ' / 2</span>' +
    '</header>';
  }

  var STEPS = ['Roles', 'Clues', 'Vote', 'Verdict'];

  function gameBar(stepIndex, progress, label) {
    var g = app.game;
    var pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
    return '<header class="gamebar">' +
      '<div class="gamebar-row">' +
        '<span class="pill">Round <b>' + g.round + '</b>/' + g.settings.rounds + '</span>' +
        '<span class="pill pill-cat">' + WB.categoryIcon(g.settings.category) + ' ' + esc(WB.categoryName(g.settings.category)) + '</span>' +
        '<button class="icon-btn" data-action="menu" aria-label="Game menu">' + I.menu + '</button>' +
      '</div>' +
      '<ol class="steps" aria-label="Game progress">' + STEPS.map(function (s, i) {
        var cls = i < stepIndex ? 'done' : (i === stepIndex ? 'active' : '');
        return '<li class="' + cls + '"' + (i === stepIndex ? ' aria-current="step"' : '') + '><span class="dot"></span>' + s + '</li>';
      }).join('') + '</ol>' +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '">' +
        '<span style="width:' + pct + '%"></span></div>' +
      (label ? '<div class="progress-label">' + label + '</div>' : '') +
    '</header>';
  }

  /* ------------------------------------------------------------ welcome */

  function renderWelcome() {
    show('welcome',
      '<div class="screen-body center welcome">' +
        '<button class="icon-btn corner" data-action="toggle-sound" aria-label="Toggle sound">' +
          (app.settings.sound ? I.soundOn : I.soundOff) + '</button>' +
        '<div class="center-stack">' +
          '<div class="logo-wrap"><div class="logo-ring"></div><div class="logo-glow"></div>' + I.logo + '</div>' +
          '<h1 class="title"><span class="title-top">Impostor</span><span class="title-grad">Who?</span></h1>' +
          '<p class="tagline">One secret word. One hidden liar.<br>Can your crew unmask the impostor?</p>' +
          '<div class="feature-row">' +
            '<span class="feature">📱 One phone</span>' +
            '<span class="feature">👥 3–20 players</span>' +
            '<span class="feature">⚡ Works offline</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="screen-footer">' +
        '<button class="btn btn-primary btn-xl" data-action="go-players">Start a Game</button>' +
        '<button class="btn btn-ghost" data-action="how-to">' + I.help + ' How to Play</button>' +
        '<a class="btn btn-ghost" href="index.html#data" style="text-decoration:none">🗂️ Saved data</a>' +
      '</div>');
  }

  /* ------------------------------------------------------------ players */

  function renderPlayers() {
    var n = app.players.length;
    var need = Math.max(0, G.LIMITS.MIN_PLAYERS - n);
    var list = app.players.map(function (name, i) {
      return '<li class="player-item' + (i === app.ui.lastAdded ? ' pop-in' : '') + '">' +
        avatar(name) +
        '<span class="pname">' + esc(name) + '</span>' +
        '<button class="icon-btn sm ghost" data-action="remove-player" data-index="' + i + '" aria-label="Remove ' + esc(name) + '">' + I.close + '</button>' +
      '</li>';
    }).join('');
    app.ui.lastAdded = -1;

    show('players',
      setupBar('Who\'s playing?', 'go-welcome', 1) +
      '<div class="screen-body">' +
        '<p class="lead">Add everyone sitting around the phone.</p>' +
        '<form class="add-row" data-form="add-player" autocomplete="off">' +
          '<input id="name-input" class="input" type="text" maxlength="' + G.LIMITS.MAX_NAME + '" placeholder="Player name" ' +
            'autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Player name"' +
            (n >= G.LIMITS.MAX_PLAYERS ? ' disabled' : '') + '>' +
          '<button class="btn-add" type="submit" aria-label="Add player"' + (n >= G.LIMITS.MAX_PLAYERS ? ' disabled' : '') + '>' + I.plus + '</button>' +
        '</form>' +
        '<p class="field-error" id="name-error" role="alert">' + esc(app.ui.nameError) + '</p>' +
        '<div class="count-row"><span><b>' + n + '</b> ' + plural(n, 'player') + '</span>' +
          '<span class="muted">min ' + G.LIMITS.MIN_PLAYERS + ' · max ' + G.LIMITS.MAX_PLAYERS + '</span></div>' +
        (n ? '<ul class="player-list">' + list + '</ul>'
           : '<div class="empty"><div class="empty-icon">🕵️</div><p>No players yet.<br>Add at least ' + G.LIMITS.MIN_PLAYERS + ' to start.</p></div>') +
      '</div>' +
      '<div class="screen-footer">' +
        '<button class="btn btn-primary" data-action="go-config"' + (need ? ' disabled' : '') + '>' +
          (need ? 'Add ' + need + ' more ' + plural(need, 'player') : 'Next: Game Settings') + '</button>' +
      '</div>',
      function (el) {
        var input = $('#name-input', el);
        if (input && !('ontouchstart' in window && !app.players.length && !app.ui.nameError)) input.focus({ preventScroll: true });
        if (input) input.addEventListener('input', function () {
          if (app.ui.nameError) { app.ui.nameError = ''; $('#name-error', el).textContent = ''; }
        });
      });
  }

  function addPlayer() {
    var input = $s('#name-input');
    if (!input) return;
    var err = G.validateNewName(app.players, input.value);
    if (err) {
      app.ui.nameError = err;
      Sound.play('error');
      buzz(60);
      var e = $s('#name-error');
      if (e) e.textContent = err;
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
      input.focus();
      return;
    }
    app.players.push(G.cleanName(input.value));
    app.ui.nameError = '';
    app.ui.lastAdded = app.players.length - 1;
    savePlayers();
    Sound.play('add');
    renderPlayers();
    var list = $s('.player-list');
    var body = $('.screen-body', current.el);
    if (list && body) body.scrollTop = body.scrollHeight;
    var ni = $s('#name-input');
    if (ni) ni.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------- config */

  function clampImpostors() {
    var max = G.maxImpostors(app.players.length);
    if (app.settings.impostors > max) app.settings.impostors = max;
    if (app.settings.impostors < 1) app.settings.impostors = 1;
  }

  function stepper(field, value, min, max) {
    return '<div class="stepper">' +
      '<button class="step-btn" data-action="step" data-field="' + field + '" data-delta="-1" aria-label="Decrease"' + (value <= min ? ' disabled' : '') + '>' + I.minus + '</button>' +
      '<output class="step-value" aria-live="polite">' + value + '</output>' +
      '<button class="step-btn" data-action="step" data-field="' + field + '" data-delta="1" aria-label="Increase"' + (value >= max ? ' disabled' : '') + '>' + I.plus + '</button>' +
    '</div>';
  }

  function toggleRow(field, title, desc) {
    var on = !!app.settings[field];
    return '<button class="toggle-row" data-action="toggle" data-field="' + field + '" role="switch" aria-checked="' + on + '">' +
      '<span class="toggle-text"><b>' + title + '</b><small>' + desc + '</small></span>' +
      '<span class="switch' + (on ? ' on' : '') + '"><span class="knob"></span></span>' +
    '</button>';
  }

  function timePanel(field, title, hint) {
    return '<section class="panel">' +
      '<div class="panel-head"><h3>' + title + '</h3><span class="hint">' + hint + '</span></div>' +
      '<div class="segmented">' + [15, 30, 45, 60].map(function (sec) {
        var on = app.settings[field] === sec;
        return '<button class="seg' + (on ? ' selected' : '') + '" data-action="set" data-field="' + field + '" data-value="' + sec + '" aria-pressed="' + on + '">' + sec + 's</button>';
      }).join('') + '</div>' +
    '</section>';
  }

  function renderConfig() {
    clampImpostors();
    var s = app.settings;
    var n = app.players.length;
    var maxImp = G.maxImpostors(n);
    var errors = G.validateSetup(app.players, s);

    var chosen = WB.parseCategories(s.category);
    var cats = WB.list().map(function (c) {
      var on = c.id === WB.RANDOM_ID ? chosen.length === 0 : chosen.indexOf(c.id) >= 0;
      return '<button class="cat' + (on ? ' selected' : '') + '" data-action="set" data-field="category" data-value="' + c.id + '" aria-pressed="' + on + '">' +
        '<span class="cat-icon">' + c.icon + '</span><span class="cat-name">' + esc(c.name) + '</span></button>';
    }).join('');

    var diffs = [['easy', 'Easy', '🙂'], ['medium', 'Medium', '😏'], ['hard', 'Hard', '🤯']].map(function (d) {
      return '<button class="seg' + (s.difficulty === d[0] ? ' selected' : '') + '" data-action="set" data-field="difficulty" data-value="' + d[0] + '" aria-pressed="' + (s.difficulty === d[0]) + '">' +
        d[2] + ' ' + d[1] + '</button>';
    }).join('');

    show('config',
      setupBar('Game settings', 'go-players', 2) +
      '<div class="screen-body">' +
        '<section class="panel">' +
          '<div class="panel-head"><h3>Impostors</h3><span class="hint">Up to ' + maxImp + ' for ' + n + ' players</span></div>' +
          '<div class="panel-row"><div class="imp-dots">' + Array.from({ length: maxImp }, function (_, i) {
            return '<span class="imp-dot' + (i < s.impostors ? ' on' : '') + '">🕵️</span>';
          }).join('') + '</div>' + stepper('impostors', s.impostors, 1, maxImp) + '</div>' +
        '</section>' +
        '<section class="panel">' +
          '<div class="panel-head"><h3>Category</h3><span class="hint">Pick one or more</span></div>' +
          '<div class="cat-grid">' + cats + '</div>' +
        '</section>' +
        '<section class="panel">' +
          '<div class="panel-head"><h3>Difficulty</h3></div>' +
          '<div class="segmented">' + diffs + '</div>' +
        '</section>' +
        '<section class="panel">' +
          '<div class="panel-head"><h3>Rounds</h3><span class="hint">Clue + vote rounds before impostors escape</span></div>' +
          '<div class="panel-row"><span class="muted small">Max rounds</span>' + stepper('rounds', s.rounds, G.LIMITS.MIN_ROUNDS, G.LIMITS.MAX_ROUNDS) + '</div>' +
        '</section>' +
        timePanel('clueSeconds', 'Clue time', 'For each player to give a clue') +
        timePanel('guessSeconds', 'Guess time', 'For a caught impostor to guess the word') +
        '<section class="panel toggles">' +
          toggleRow('hint', 'Impostor hint', 'Impostors get a vague one-word hint instead of nothing') +
          toggleRow('sound', 'Sound effects', 'Beeps, drumrolls and fanfares') +
        '</section>' +
        (errors.length ? '<div class="error-box" role="alert">' + errors.map(esc).join('<br>') + '</div>' : '') +
      '</div>' +
      '<div class="screen-footer">' +
        '<button class="btn btn-primary btn-xl" data-action="start-game"' + (errors.length ? ' disabled' : '') + '>Start Game</button>' +
      '</div>');
  }

  function startGame(names) {
    clampImpostors();
    var errors = G.validateSetup(names, app.settings);
    if (errors.length) {
      toast(errors[0], 'error');
      Sound.play('error');
      return;
    }
    Confetti.stop();
    app.game = G.createGame(names, app.settings, Store.getRecentWords());
    Store.pushRecentWord(app.game.wordKey);
    app.ui = freshUi();
    Sound.play('go');
    commit();
  }

  /* ------------------------------------------------------------- reveal */

  function renderReveal() {
    var g = app.game;
    var id = G.currentRevealId(g);
    var p = G.player(g, id);
    if (!p) { G.revealNext(g); return commit(); }
    var idx = g.reveal.index;
    var total = g.reveal.order.length;
    var last = idx === total - 1;
    var hold = app.settings.revealMode === 'hold';

    var skips = g.skips || [];
    var skipNote = '';
    if (skips.length) {
      skipNote = '<div class="banner warn">🔄 <b>New word!</b> ' + skips.map(function (sid) {
        return sid === id ? '<b>You</b> skipped' : '<b>' + esc(nameOf(sid)) + '</b> skipped';
      }).join(', ') + ' the previous word.</div>';
    }

    if (app.ui.handoff !== id) {
      return show('handoff:' + id + ':' + skips.length,
        gameBar(0, idx / total, 'Player ' + (idx + 1) + ' of ' + total + ' · secret roles') +
        '<div class="screen-body center"><div class="center-stack">' +
          skipNote +
          '<p class="eyebrow">Pass the phone to</p>' +
          avatar(p.name, 'xl') +
          '<h2 class="big-name solo">' + esc(p.name) + '</h2>' +
          '<p class="muted narrow">' + I.lock + ' Your role is secret. Make sure nobody else is looking.</p>' +
        '</div></div>' +
        '<div class="screen-footer">' +
          '<button class="btn btn-primary btn-xl" data-action="handoff-ready" data-player="' + id + '">I\'m ' + esc(p.name) + '</button>' +
        '</div>',
        function (el) {
          // Brief lock so a double tap on the previous screen can't skip this page.
          var btn = $('[data-action="handoff-ready"]', el);
          btn.disabled = true;
          setTimeout(function () { btn.disabled = false; }, 700);
        });
    }

    show('reveal:' + id + ':' + skips.length,
      gameBar(0, idx / total, 'Player ' + (idx + 1) + ' of ' + total + ' · secret roles') +
      '<div class="screen-body center">' +
        '<div class="center-stack">' +
          skipNote +
          '<p class="eyebrow">Your turn</p>' +
          '<h2 class="big-name">' + avatar(p.name, 'md') + '<span>' + esc(p.name) + '</span></h2>' +
          '<div class="flip-card' + (hold ? ' hold' : '') + '" id="flip" role="button" tabindex="0" ' +
            'aria-label="' + (hold ? 'Press and hold to reveal your role' : 'Tap to reveal your role') + '">' +
            '<div class="flip-inner">' +
              '<div class="flip-face flip-front">' +
                '<div class="card-pattern" aria-hidden="true"></div>' +
                '<div class="front-icon">' + (hold ? I.hand : I.eye) + '</div>' +
                '<div class="front-title">' + (hold ? 'Hold to reveal' : 'Tap to reveal') + '</div>' +
                '<div class="front-sub">Only <b>' + esc(p.name) + '</b> should look</div>' +
              '</div>' +
              '<div class="flip-face flip-back" id="flip-back" data-secret="1"></div>' +
            '</div>' +
          '</div>' +
          '<div class="segmented sm mode-switch" role="group" aria-label="Reveal mode">' +
            '<button class="seg' + (!hold ? ' selected' : '') + '" data-action="reveal-mode" data-value="tap">Tap to flip</button>' +
            '<button class="seg' + (hold ? ' selected' : '') + '" data-action="reveal-mode" data-value="hold">Hold to peek</button>' +
          '</div>' +
          '<p class="warning">⚠️ Don\'t let anyone else see the screen!</p>' +
        '</div>' +
      '</div>' +
      '<div class="screen-footer">' +
        '<button class="btn btn-primary" id="reveal-next" data-action="reveal-next" data-player="' + id + '"' +
          (app.ui.revealedOnce ? '' : ' disabled') + '>' +
          (app.ui.revealedOnce ? (last ? 'Hide & Start the Game' : 'Hide & Pass to Next Player') : 'Reveal your role first') +
        '</button>' +
        '<button class="btn btn-text" id="skip-word" data-action="skip-word" data-player="' + id + '"' +
          (app.ui.revealedOnce ? '' : ' disabled') + '>🔄 I don\'t know this word — skip</button>' +
      '</div>',
      bindFlipCard);
  }

  function secretHtml(secret) {
    if (secret.impostor) {
      return '<div class="back-content impostor">' +
        '<div class="imp-emoji">🕵️</div>' +
        '<div class="imp-title">YOU ARE THE<br><span>IMPOSTOR!</span></div>' +
        '<p class="back-text">Blend in. Listen to the clues and fake it until you make it.</p>' +
        (secret.hint ? '<div class="hint-chip">💡 Hint: <b>' + esc(secret.hint) + '</b></div>' : '') +
        '<div class="secret-cat">Category: ' + esc(secret.category) + '</div>' +
      '</div>';
    }
    return '<div class="back-content crew">' +
      '<div class="role-label">Your secret word</div>' +
      '<div class="secret-word">' + esc(secret.word) + '</div>' +
      '<div class="secret-cat">' + esc(secret.category) + '</div>' +
      '<p class="back-text">Give clues that prove you know it — without giving it away.</p>' +
    '</div>';
  }

  function setRevealed(on) {
    var card = $s('#flip');
    var back = $s('#flip-back');
    var g = app.game;
    if (!card || !back || !g || g.phase !== 'reveal') return;
    if (on === app.ui.revealed) return;
    app.ui.revealed = on;
    if (on) {
      var secret = G.secretFor(g, G.currentRevealId(g));
      back.innerHTML = secretHtml(secret);
      back.classList.toggle('is-impostor', !!secret.impostor);
      card.classList.add('revealed');
      Sound.play('flip');
      setTimeout(function () { if (app.ui.revealed) Sound.play(secret.impostor ? 'impostor' : 'reveal'); }, 220);
      buzz(secret.impostor ? [30, 40, 30] : 20);
      if (!app.ui.revealedOnce) {
        app.ui.revealedOnce = true;
        var btn = $s('#reveal-next');
        if (btn) {
          var last = g.reveal.index === g.reveal.order.length - 1;
          btn.disabled = false;
          btn.textContent = last ? 'Hide & Start the Game' : 'Hide & Pass to Next Player';
        }
        var sk = $s('#skip-word');
        if (sk) sk.disabled = false;
      }
    } else {
      card.classList.remove('revealed');
      // Remove the secret from the DOM once the card is face-down again.
      setTimeout(function () {
        if (!app.ui.revealed && back.isConnected) { back.innerHTML = ''; back.classList.remove('is-impostor'); }
      }, 700);
    }
  }

  function bindFlipCard(el) {
    var card = $('#flip', el);
    if (!card) return;
    var hold = app.settings.revealMode === 'hold';
    if (hold) {
      var down = function (e) { e.preventDefault(); setRevealed(true); };
      var up = function () { setRevealed(false); };
      card.addEventListener('pointerdown', down);
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { card.addEventListener(t, up); });
      card.addEventListener('keydown', function (e) {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); setRevealed(true); }
      });
      card.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') setRevealed(false); });
    } else {
      card.addEventListener('click', function () { setRevealed(!app.ui.revealed); });
      card.addEventListener('keydown', function (e) {
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setRevealed(!app.ui.revealed); }
      });
    }
    card.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  /* -------------------------------------------------------------- clues */

  function renderClues() {
    var g = app.game;
    var c = g.clues;
    var id = G.currentClueId(g);
    if (!id) { g.phase = 'discussion'; return commit(); }
    var p = G.player(g, id);
    var idx = c.index;
    var total = c.order.length;
    var last = idx === total - 1;
    var nextName = last ? '' : nameOf(c.order[idx + 1]);
    var imps = g.settings.impostors - G.impostors(g).filter(function (x) { return !x.alive; }).length;

    var list = c.order.map(function (pid, i) {
      var st = i < idx ? 'done' : (i === idx ? 'current' : '');
      return '<li class="turn ' + st + '">' + avatar(nameOf(pid), 'sm') +
        '<span class="turn-name">' + esc(nameOf(pid)) + '</span>' +
        '<span class="turn-status">' + (i < idx ? I.check + ' Done' : (i === idx ? 'Speaking…' : 'Waiting')) + '</span></li>';
    }).join('');

    show('clues:' + g.round + ':' + idx + ':' + id,
      gameBar(1, idx / total, 'Turn ' + (idx + 1) + ' of ' + total + ' · give a clue') +
      '<div class="screen-body">' +
        '<div class="turn-card">' +
          '<p class="eyebrow">It\'s your turn</p>' +
          avatar(p.name, 'xl pulse') +
          '<h2 class="big-name solo">' + esc(p.name) + '</h2>' +
          '<p class="muted">Say <b>one word or a short clue</b> about the secret word, out loud.</p>' +
          COUNTDOWN_HTML +
        '</div>' +
        '<div class="chip-row">' +
          '<span class="chip">🕵️ ' + imps + ' ' + plural(imps, 'impostor') + ' hiding</span>' +
          '<span class="chip">👥 ' + total + ' players</span>' +
        '</div>' +
        '<h4 class="list-title">Clue order</h4>' +
        '<ol class="turn-list">' + list + '</ol>' +
      '</div>' +
      '<div class="screen-footer">' +
        '<button class="btn btn-primary" data-action="clue-done" data-player="' + id + '">' +
          (last ? 'Done — Start Discussion' : 'Done — Next: ' + esc(nextName)) + '</button>' +
      '</div>',
      function (el) {
        // Brief lock so a double tap can never skip the next player's turn.
        var btn = $('[data-action="clue-done"]', el);
        if (btn && g.clues.index > 0) {
          btn.disabled = true;
          setTimeout(function () { btn.disabled = false; }, 700);
        }
        countdown(current.key, g.settings.clueSeconds || 30, function () { clueTimeUp(id); });
      });
  }

  /** Out of time: the turn passes to the next player. */
  function clueTimeUp(id) {
    var g = app.game;
    if (!g || !G.clueDone(g, id)) return;
    Sound.play('go');
    buzz([80, 60, 80]);
    toast('⏰ Time\'s up, ' + nameOf(id) + '!');
    commit();
  }

  /* --------------------------------------------------------- discussion */

  function stopTimer() {
    var t = app.ui.timer;
    if (t && t.interval) clearInterval(t.interval);
    app.ui.timer = null;
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.ceil(sec));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }

  /* A short per-turn limit (voting, last-chance guess). Kept outside app.ui so resetting that never orphans it. */
  var VOTE_SECONDS = 10;
  var count = null;

  function stopCountdown() {
    if (count) clearInterval(count.interval);
    count = null;
  }

  function paintCountdown() {
    var box = $s('#countdown');
    if (!box || !count) return;
    var left = Math.max(0, (count.end - Date.now()) / 1000);
    $('span', box).textContent = fmtTime(left);
    $('i', box).style.width = (left / count.total * 100) + '%';
    box.classList.toggle('urgent', left <= 5);
  }

  /** Starts the clock for `key`; calling again for the same key only repaints it. */
  function countdown(key, seconds, onEnd) {
    if (!count || count.key !== key) {
      stopCountdown();
      var lastWhole = seconds;
      count = { key: key, total: seconds, end: Date.now() + seconds * 1000 };
      count.interval = setInterval(function () {
        var left = (count.end - Date.now()) / 1000;
        var whole = Math.ceil(left);
        if (whole !== lastWhole) {
          lastWhole = whole;
          if (whole <= 3 && whole > 0) Sound.play('tick');
        }
        paintCountdown();
        if (left <= 0) { stopCountdown(); onEnd(); }
      }, 200);
    }
    paintCountdown();
    onCleanup(stopCountdown);
  }

  var COUNTDOWN_HTML = '<div class="countdown" id="countdown" role="timer"><span></span><div class="countdown-bar"><i></i></div></div>';

  function paintTimer() {
    var t = app.ui.timer;
    var label = $s('#timer-label');
    var ring = $s('#timer-ring');
    var box = $s('#timer');
    if (!label || !ring) return;
    var C = 2 * Math.PI * 54;
    if (!t) {
      label.textContent = '—:—';
      ring.style.strokeDashoffset = '0';
      box.classList.remove('running', 'urgent');
      return;
    }
    var left = Math.max(0, (t.end - Date.now()) / 1000);
    label.textContent = fmtTime(left);
    ring.style.strokeDasharray = C;
    ring.style.strokeDashoffset = String(C * (1 - left / t.total));
    box.classList.add('running');
    box.classList.toggle('urgent', left <= 10);
  }

  function startTimer(sec) {
    stopTimer();
    if (!sec) { paintTimer(); return; }
    var lastWhole = sec;
    app.ui.timer = {
      total: sec,
      end: Date.now() + sec * 1000,
      interval: setInterval(function () {
        var t = app.ui.timer;
        if (!t) return;
        var left = (t.end - Date.now()) / 1000;
        var whole = Math.ceil(left);
        if (whole !== lastWhole) {
          lastWhole = whole;
          if (whole <= 5 && whole > 0) Sound.play('tick');
        }
        if (left <= 0) {
          stopTimer();
          paintTimer();
          var lbl = $s('#timer-label');
          if (lbl) lbl.textContent = '0:00';
          Sound.play('go');
          buzz([80, 60, 80]);
          toast('⏰ Time\'s up! Start the vote.');
          return;
        }
        paintTimer();
      }, 200)
    };
    paintTimer();
  }

  function renderDiscussion() {
    var g = app.game;
    show('discussion:' + g.round,
      gameBar(2, 0, 'Discussion · who seems suspicious?') +
      '<div class="screen-body center">' +
        '<div class="center-stack">' +
          '<div class="discuss-icon no-stagger" aria-hidden="true">💬</div>' +
          '<h2 class="headline">Time to discuss!</h2>' +
          '<p class="muted narrow">Whose clue felt off? Who was suspiciously vague? Accuse, defend, and decide — then vote.</p>' +
          '<div class="timer" id="timer">' +
            '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="timer-track" cx="60" cy="60" r="54"/>' +
            '<circle class="timer-ring" id="timer-ring" cx="60" cy="60" r="54"/></svg>' +
            '<span id="timer-label" class="timer-label">—:—</span>' +
          '</div>' +
          '<div class="timer-presets" role="group" aria-label="Discussion timer">' +
            '<button class="chip-btn" data-action="timer" data-sec="60">1 min</button>' +
            '<button class="chip-btn" data-action="timer" data-sec="120">2 min</button>' +
            '<button class="chip-btn" data-action="timer" data-sec="180">3 min</button>' +
            '<button class="chip-btn ghost" data-action="timer" data-sec="0">Stop</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="screen-footer">' +
        '<button class="btn btn-primary btn-xl" data-action="start-voting">Start Voting</button>' +
        '<button class="btn btn-text" data-action="skip-vote">' +
          (g.round >= g.settings.rounds ? 'Skip vote — see final results' : 'Skip vote — next round') + '</button>' +
      '</div>',
      function () {
        paintTimer();
        onCleanup(stopTimer);
      });
  }

  /* ------------------------------------------------------------- voting */

  function renderVoting() {
    var g = app.game;
    var v = g.voting;
    if (!v) { V.start(g, null); return commit(); }

    if (V.isComplete(g)) {
      return show('votes-in:' + g.round + ':' + (v.revote ? 'r' : 'n'),
        gameBar(2, 1, 'All votes cast') +
        '<div class="screen-body center"><div class="center-stack">' +
          '<div class="ballot no-stagger" aria-hidden="true">🗳️</div>' +
          '<h2 class="headline">All votes are in!</h2>' +
          '<p class="muted narrow">Gather around the phone. Time to see who the group suspects…</p>' +
        '</div></div>' +
        '<div class="screen-footer"><button class="btn btn-primary btn-xl" data-action="reveal-votes">Reveal Results</button></div>');
    }

    var voterId = V.currentVoter(g);
    var voter = G.player(g, voterId);
    var label = (v.revote ? 'Revote ' : 'Vote ') + (v.index + 1) + ' of ' + v.voters.length;
    var revoteBanner = v.revote
      ? '<div class="banner warn">🔁 Revote — only tied players: <b>' + joinNames(v.candidates.map(function (id) { return esc(nameOf(id)); })) + '</b></div>'
      : '';

    if (app.ui.voteStep !== 'choose' || app.ui.voter !== voterId) {
      app.ui.voteStep = 'pass';
      app.ui.selected = null;
      return show('vote:' + g.round + ':' + (v.revote ? 'r' : 'n') + ':' + voterId + ':pass',
        gameBar(2, v.index / v.voters.length, label) +
        '<div class="screen-body center"><div class="center-stack">' +
          revoteBanner +
          '<p class="eyebrow">Pass the phone to</p>' +
          avatar(voter.name, 'xl') +
          '<h2 class="big-name solo">' + esc(voter.name) + '</h2>' +
          '<p class="muted narrow">' + I.lock + ' Your vote is secret. Make sure nobody else is looking.</p>' +
        '</div></div>' +
        '<div class="screen-footer">' +
          '<button class="btn btn-primary btn-xl" data-action="vote-begin" data-player="' + voterId + '">I\'m ' + esc(voter.name) + ' — Vote</button>' +
        '</div>');
    }

    var targets = V.targetsFor(g, voterId);
    var cards = v.candidates.map(function (id) {
      var self = id === voterId;
      var sel = app.ui.selected === id;
      return '<button class="vote-card' + (self ? ' self' : '') + (sel ? ' selected' : '') + '"' +
        (self ? ' disabled aria-disabled="true"' : ' data-action="vote-select" data-target="' + id + '"') +
        ' aria-pressed="' + sel + '">' +
        avatar(nameOf(id), 'lg') +
        '<span class="vname">' + esc(nameOf(id)) + '</span>' +
        (self ? '<span class="vtag">You</span>' : '<span class="vcheck">' + I.check + '</span>') +
      '</button>';
    }).join('');

    show('vote:' + g.round + ':' + (v.revote ? 'r' : 'n') + ':' + voterId + ':choose',
      gameBar(2, v.index / v.voters.length, label) +
      '<div class="screen-body">' +
        revoteBanner +
        '<h2 class="headline sm">' + esc(voter.name) + ', who is the impostor?</h2>' +
        '<p class="muted">Tap a player to accuse. You can\'t vote for yourself.</p>' +
        COUNTDOWN_HTML +
        '<div class="vote-grid">' + cards + '</div>' +
      '</div>' +
      '<div class="screen-footer">' +
        '<button class="btn btn-danger btn-xl" id="lock-vote" data-action="vote-lock" data-player="' + voterId + '"' +
          (app.ui.selected && targets.indexOf(app.ui.selected) >= 0 ? '' : ' disabled') + '>' + I.lock + ' Lock In Vote</button>' +
        '<button class="btn btn-text" data-action="vote-cancel">Not ' + esc(voter.name) + '? Go back</button>' +
      '</div>',
      function () {
        countdown(current.key, VOTE_SECONDS, function () { voteTimeUp(voterId); });
      });
  }

  /** Out of time: a highlighted choice counts, otherwise this voter casts no vote. */
  function voteTimeUp(voterId) {
    var g = app.game;
    if (!g || app.ui.voteStep !== 'choose' || V.currentVoter(g) !== voterId) return;
    var counted = !!app.ui.selected && V.cast(g, voterId, app.ui.selected);
    if (!counted) V.abstain(g, voterId);
    finishVoteTurn(counted ? '⏰ Time\'s up! Your choice was locked in.' : '⏰ Time\'s up! No vote cast.');
  }

  function finishVoteTurn(message) {
    app.ui.voteStep = 'pass';
    app.ui.selected = null;
    app.ui.voter = null;
    Sound.play('vote');
    buzz(30);
    toast(message);
    commit();
  }

  function barsHtml(results, compact) {
    var max = results.length ? results[0].votes : 0;
    return '<ul class="bars' + (compact ? ' compact' : '') + '">' + results.map(function (r, i) {
      var pct = max ? Math.round(r.votes / max * 100) : 0;
      var leader = max > 0 && r.votes === max;
      return '<li class="bar-row' + (leader ? ' leader' : '') + '" style="--i:' + i + '">' +
        avatar(nameOf(r.id), 'sm') +
        '<span class="bar-name">' + esc(nameOf(r.id)) + '</span>' +
        '<span class="bar"><span class="bar-fill" style="--w:' + pct + '%"></span></span>' +
        '<span class="bar-count">' + r.votes + '</span>' +
      '</li>';
    }).join('') + '</ul>';
  }

  function renderVoteResults() {
    var g = app.game;
    var t = g.lastTally;
    if (!t) { V.start(g, null); return commit(); }
    var o = t.outcome;
    var outcomeHtml, footer;
    if (o.type === 'eliminate') {
      outcomeHtml = '<div class="outcome danger no-stagger">' + avatar(nameOf(o.id), 'md') +
        '<div><b>' + esc(nameOf(o.id)) + '</b> received the most votes and is voted out!</div></div>';
      footer = '<button class="btn btn-danger btn-xl" data-action="do-eliminate">Reveal ' + esc(nameOf(o.id)) + '\'s Identity</button>';
    } else if (o.type === 'tie') {
      outcomeHtml = '<div class="outcome warn no-stagger"><span class="outcome-emoji">⚖️</span><div><b>It\'s a tie!</b> ' +
        joinNames(o.ids.map(function (id) { return esc(nameOf(id)); })) + ' are tied. Revote between them.</div></div>';
      footer = '<button class="btn btn-primary btn-xl" data-action="start-revote">Start Revote</button>';
    } else {
      var lastRound = g.round >= g.settings.rounds;
      outcomeHtml = '<div class="outcome no-stagger"><span class="outcome-emoji">🤷</span><div>' + (t.total ? '<b>Still tied!</b> The group can\'t decide' : '<b>No votes!</b> Nobody voted in time') +
        ' — nobody is eliminated this round.</div></div>';
      footer = '<button class="btn btn-primary btn-xl" data-action="deadlock-continue">' + (lastRound ? 'See Final Results' : 'Next Round') + '</button>';
    }
    show('results-votes:' + g.round + ':' + (t.revote ? 'r' : 'n'),
      gameBar(3, 0.33, (t.revote ? 'Revote' : 'Vote') + ' results') +
      '<div class="screen-body">' +
        '<h2 class="headline">' + (t.revote ? 'Revote results' : 'The votes are in') + '</h2>' +
        '<p class="muted">' + t.total + ' ' + plural(t.total, 'vote') + ' cast</p>' +
        barsHtml(t.results) +
        outcomeHtml +
      '</div>' +
      '<div class="screen-footer">' + footer + '</div>');
  }

  /* -------------------------------------------------------- elimination */

  function renderElimination() {
    var g = app.game;
    var e = g.elimination;
    if (!e) { return quitGame(); }
    var p = G.player(g, e.playerId);
    var imp = e.wasImpostor;
    var remaining = G.aliveImpostors(g).length;
    var willEnd = !imp && (!!G.checkWin(g) || g.round >= g.settings.rounds);
    var shown = app.ui.suspenseDone;

    var sub = imp
      ? 'Caught! But they get one last chance to steal the win…'
      : 'An innocent crewmate. ' + remaining + ' ' + plural(remaining, 'impostor is', 'impostors are') + ' still among you.';

    show('elimination:' + e.playerId,
      gameBar(3, 0.66, 'Verdict') +
      '<div class="screen-body center"><div class="center-stack">' +
        '<div class="verdict-avatar no-stagger' + (shown ? (imp ? ' imp' : ' inno') : '') + '" id="verdict-avatar">' + avatar(p.name, 'xxl') + '</div>' +
        '<p class="eyebrow">' + esc(p.name) + ' was…</p>' +
        '<div class="verdict ' + (imp ? 'impostor' : 'innocent') + (shown ? ' show' : '') + '" id="verdict">' +
          '<div class="suspense" aria-hidden="true"><span></span><span></span><span></span></div>' +
          '<div class="verdict-text">' + (imp ? 'THE IMPOSTOR!' : 'NOT the impostor') + '</div>' +
          '<p class="verdict-sub">' + sub + '</p>' +
        '</div>' +
      '</div></div>' +
      '<div class="screen-footer' + (shown ? '' : ' concealed') + '" id="elim-footer">' +
        (imp
          ? '<button class="btn btn-danger btn-xl" data-action="to-guess">' + esc(p.name) + ', Guess the Word</button>'
          : '<button class="btn btn-primary btn-xl" data-action="elim-continue">' + (willEnd ? 'See Final Results' : 'Next Round') + '</button>') +
      '</div>',
      function (el) {
        if (app.ui.suspenseDone) return;
        app.ui.busy = true;
        Sound.play('drum');
        setTimeout(function () {
          app.ui.busy = false;
          app.ui.suspenseDone = true;
          var v = $('#verdict', el);
          var f = $('#elim-footer', el);
          var a = $('#verdict-avatar', el);
          if (v) v.classList.add('show');
          if (f) f.classList.remove('concealed');
          if (a) a.classList.add(imp ? 'imp' : 'inno');
          Sound.play(imp ? 'caught' : 'innocent');
          buzz(imp ? [60, 40, 120] : 80);
          if (imp) Confetti.burst(['#60a5fa', '#a78bfa', '#22d3ee', '#ffffff'], 80);
        }, reducedMotion() ? 400 : 1700);
      });
  }

  /* -------------------------------------------------------------- guess */

  function renderGuess() {
    var g = app.game;
    var gs = g.guess;
    if (!gs) return quitGame();
    var p = G.player(g, gs.playerId);

    if (gs.done && !gs.correct) {
      var remaining = G.aliveImpostors(g).length;
      var lastRound = g.round >= g.settings.rounds;
      return show('guess-wrong:' + gs.playerId,
        gameBar(3, 1, 'Wrong guess') +
        '<div class="screen-body center"><div class="center-stack">' +
          '<div class="big-mark wrong no-stagger">✕</div>' +
          '<h2 class="headline">' + (gs.value ? 'Wrong guess!' : 'Time\'s up!') + '</h2>' +
          '<p class="muted narrow">' + (gs.value ? '“' + esc(gs.value) + '” is not the secret word.' : 'No guess was made.') + ' But ' + remaining + ' ' +
            plural(remaining, 'impostor is', 'impostors are') + ' still hiding — the hunt continues.</p>' +
        '</div></div>' +
        '<div class="screen-footer"><button class="btn btn-primary btn-xl" data-action="guess-continue">' +
          (lastRound ? 'See Final Results' : 'Next Round') + '</button></div>');
    }

    show('guess:' + gs.playerId,
      gameBar(3, 1, 'Last chance') +
      '<div class="screen-body center"><div class="center-stack">' +
        avatar(p.name, 'xl imp-glow') +
        '<p class="eyebrow danger">Last chance</p>' +
        '<h2 class="big-name solo">' + esc(p.name) + '</h2>' +
        '<p class="muted narrow">You\'ve been caught! Guess the secret word correctly and the impostors win. You get <b>one</b> try.</p>' +
        COUNTDOWN_HTML +
        '<form class="guess-form" data-form="guess" autocomplete="off">' +
          '<input id="guess-input" class="input big" type="text" maxlength="40" placeholder="Type your guess…" ' +
            'autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="Your guess">' +
          '<p class="small muted">Capital letters and spaces don\'t matter.</p>' +
        '</form>' +
      '</div></div>' +
      '<div class="screen-footer"><button class="btn btn-danger btn-xl" data-action="submit-guess">Submit Final Guess</button></div>',
      function () {
        countdown(current.key, g.settings.guessSeconds || 30, function () { submitGuess(true); });
      });
  }

  /** `timedOut` (only ever true from the clock) submits whatever has been typed, even nothing. */
  function submitGuess(timedOut) {
    timedOut = timedOut === true; // click handlers pass the button element
    var g = app.game;
    var input = $s('#guess-input');
    if (!g || g.phase !== 'guess' || !input) return;
    var value = input.value;
    if (!value.trim() && !timedOut) {
      Sound.play('error');
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
      input.focus();
      return;
    }
    input.blur();
    var res = G.submitGuess(g, value, timedOut);
    if (!res) return;
    stopCountdown();
    Store.saveGame(g);
    sequence(['🥁'], function () {
      banner(res.correct ? 'CORRECT!' : (g.guess.value ? 'WRONG!' : 'TIME\'S UP!'),
        res.correct ? 'The impostor read your minds…' : (g.guess.value ? 'That\'s not the word.' : 'No guess was made.'), commit);
    }, { lastMs: 1100, goSound: false });
    Sound.play('drum');
  }

  /* ------------------------------------------------------------ results */

  var REASONS = {
    allCaught: function () { return 'Every impostor has been unmasked.'; },
    caught: function (g) { return esc(nameOf(g.guess && g.guess.playerId)) + ' was caught and couldn\'t guess the word.'; },
    guessed: function (g) { return esc(nameOf(g.guess && g.guess.playerId)) + ' was caught — but guessed the secret word!'; },
    outnumber: function () { return 'The impostors now equal or outnumber the crew.'; },
    survived: function (g) { return 'The impostors stayed hidden for all ' + g.settings.rounds + ' ' + plural(g.settings.rounds, 'round') + '.'; },
    impostorLeft: function () { return 'The last impostor left the game.'; }
  };

  function impostorStatus(g, p) {
    if (p.left) return 'Left the game';
    if (p.alive) return 'Survived';
    var h = g.history.filter(function (x) { return x.playerId === p.id && x.type === 'eliminated'; })[0];
    var s = 'Caught in round ' + (p.out ? p.out.round : '?');
    if (h && h.guess) s += ' · guessed “' + esc(h.guess) + '” ' + (h.guessCorrect ? '✓' : '✗');
    return s;
  }

  function timelineHtml(g) {
    if (!g.history.length) return '';
    return '<section class="panel"><div class="panel-head"><h3>Timeline</h3></div><ol class="timeline">' +
      g.history.map(function (h) {
        var text;
        if (h.type === 'eliminated') {
          text = '<b>' + esc(nameOf(h.playerId)) + '</b> voted out — ' +
            (h.wasImpostor ? '<span class="tag imp">Impostor</span>' : '<span class="tag crew">Innocent</span>');
        } else if (h.type === 'left') {
          text = '<b>' + esc(nameOf(h.playerId)) + '</b> left the game';
        } else {
          text = h.type === 'skipped' ? 'Vote skipped — nobody eliminated' : 'Tie — nobody eliminated';
        }
        return '<li><span class="tl-round">R' + h.round + '</span><span>' + text + '</span></li>';
      }).join('') + '</ol></section>';
  }

  function renderResults() {
    var g = app.game;
    var crewWin = g.winner === 'crew';
    var imps = G.impostors(g);
    var many = imps.length > 1;
    var reason = (REASONS[g.reason] || function () { return ''; })(g);
    var votedOut = g.history.filter(function (h) { return h.type === 'eliminated'; }).length;
    var diff = g.settings.difficulty.charAt(0).toUpperCase() + g.settings.difficulty.slice(1);

    show('results:' + g.id,
      '<div class="screen-body">' +
        '<div class="win-hero ' + (crewWin ? 'crew' : 'imp') + '">' +
          '<div class="win-burst" aria-hidden="true"></div>' +
          '<div class="trophy">' + (crewWin ? '🏆' : '🕵️') + '</div>' +
          '<p class="eyebrow">Game over</p>' +
          '<h1 class="win-title">' + (crewWin ? 'Crew Wins!' : (many ? 'Impostors Win!' : 'Impostor Wins!')) + '</h1>' +
          '<p class="win-reason">' + reason + '</p>' +
        '</div>' +
        '<div class="word-card">' +
          '<span class="word-label">The secret word was</span>' +
          '<span class="word-big">' + esc(g.word.text) + '</span>' +
          '<span class="word-meta">' + WB.categoryIcon(g.word.categoryId) + ' ' + esc(g.word.categoryName) + ' · ' + diff + '</span>' +
        '</div>' +
        '<section class="panel">' +
          '<div class="panel-head"><h3>' + (many ? 'The impostors' : 'The impostor') + '</h3></div>' +
          '<ul class="imp-list">' + imps.map(function (p) {
            return '<li>' + avatar(p.name, 'md') + '<div><b>' + esc(p.name) + '</b><small>' + impostorStatus(g, p) + '</small></div><span class="imp-badge">🕵️</span></li>';
          }).join('') + '</ul>' +
        '</section>' +
        '<div class="stats">' +
          '<div class="stat"><b>' + (g.endedRound || g.round) + '</b><span>' + plural(g.endedRound || g.round, 'Round') + ' played</span></div>' +
          '<div class="stat"><b>' + g.players.length + '</b><span>Players</span></div>' +
          '<div class="stat"><b>' + votedOut + '</b><span>Voted out</span></div>' +
        '</div>' +
        '<section class="panel">' +
          '<div class="panel-head"><h3>Final vote</h3>' +
            (g.lastTally ? '<span class="hint">Round ' + g.lastTally.round + (g.lastTally.revote ? ' · revote' : '') + '</span>' : '') + '</div>' +
          (g.lastTally ? barsHtml(g.lastTally.results, true) : '<p class="muted small">No votes were cast this game.</p>') +
        '</section>' +
        timelineHtml(g) +
      '</div>' +
      '<div class="screen-footer">' +
        '<button class="btn btn-primary btn-xl" data-action="play-again">Play Again</button>' +
        '<div class="footer-row">' +
          '<button class="btn btn-ghost" data-action="edit-setup">Change Setup</button>' +
          '<button class="btn btn-ghost" data-action="main-menu">Main Menu</button>' +
        '</div>' +
      '</div>',
      function () {
        if (app.ui.celebrated) return;
        app.ui.celebrated = true;
        setTimeout(function () {
          Sound.play(crewWin ? 'win' : 'evil');
          buzz([100, 50, 100, 50, 200]);
          Confetti.burst(crewWin
            ? ['#60a5fa', '#818cf8', '#a78bfa', '#22d3ee', '#f0abfc', '#ffffff']
            : ['#fb7185', '#f43f5e', '#c084fc', '#a855f7', '#fbbf24'], 220);
        }, 250);
      });
  }

  /* ======================================================== game helpers */

  function remainingNames() {
    if (!app.game) return app.players.slice();
    return app.game.players.filter(function (p) { return !p.left; }).map(function (p) { return p.name; });
  }

  function quitGame() {
    stopTimer();
    Confetti.stop();
    app.game = null;
    app.ui = freshUi();
    Store.clearGame();
    app.screen = 'welcome';
    render();
  }

  function openGameMenu() {
    var g = app.game;
    var canLeave = g && g.phase !== 'results';
    openModal({
      title: 'Game menu',
      body:
        '<div class="menu-list">' +
          '<button class="menu-item" data-action="toggle-sound">' + (app.settings.sound ? I.soundOn : I.soundOff) +
            '<span>Sound effects</span><span class="switch' + (app.settings.sound ? ' on' : '') + '"><span class="knob"></span></span></button>' +
          '<button class="menu-item" data-action="how-to">' + I.help + '<span>How to play</span></button>' +
          (canLeave ? '<button class="menu-item" data-action="player-left">' + I.userMinus + '<span>A player left the game</span></button>' : '') +
          '<button class="menu-item danger" data-action="confirm-quit">' + I.exit + '<span>Quit to main menu</span></button>' +
        '</div>' +
        '<p class="small muted center-text">Roles stay hidden. A refresh brings you right back here.</p>'
    });
  }

  function openPlayerLeft() {
    var g = app.game;
    if (!g) return;
    var list = G.alive(g).map(function (p) {
      return '<button class="menu-item" data-action="confirm-leave" data-player="' + p.id + '">' + avatar(p.name, 'sm') + '<span>' + esc(p.name) + '</span></button>';
    }).join('');
    openModal({
      title: 'Who left?',
      body: '<p class="muted small">Their turns are skipped from now on.' +
        (g.phase === 'voting' || g.phase === 'voteResults' ? ' <b>This round\'s vote will restart.</b>' : '') +
        '</p><div class="menu-list">' + list + '</div>'
    });
  }

  function confirmLeave(id) {
    var g = app.game;
    var p = g && G.player(g, id);
    if (!p) return;
    // Dry run on a copy to warn if this departure ends the game.
    var sim = JSON.parse(JSON.stringify(g));
    var ends = G.removePlayer(sim, id).ended;
    openModal({
      title: 'Remove ' + esc(p.name) + '?',
      body: '<p class="muted">' + esc(p.name) + ' will be removed from this game. Their role stays secret until the end.</p>' +
        (ends ? '<div class="error-box" style="margin-top:12px">⚠️ This will end the game — there won\'t be enough players left for it to continue.</div>' : ''),
      actions: [
        { label: 'Remove ' + esc(p.name), action: 'do-leave', variant: 'btn-danger', data: { player: id } },
        { label: 'Cancel', action: 'close-modal' }
      ]
    });
  }

  function doLeave(id) {
    var g = app.game;
    if (!g) return;
    var p = G.player(g, id);
    var res = G.removePlayer(g, id);
    closeModal();
    app.ui = freshUi();
    stopTimer();
    if (res.ended) toast((p ? p.name : 'Player') + ' left — the game is over.');
    else if (res.votingRestarted) toast((p ? p.name : 'Player') + ' left. Voting restarts.');
    else toast((p ? p.name : 'Player') + ' left the game.');
    Sound.play('remove');
    commit();
  }

  /* ============================================================= actions */

  var actions = {
    'go-welcome': function () { app.screen = 'welcome'; app.ui.nameError = ''; render(); },
    'go-players': function () { app.screen = 'players'; render(); },
    'go-config': function () {
      if (app.players.length < G.LIMITS.MIN_PLAYERS) return;
      clampImpostors();
      app.screen = 'config';
      render();
    },
    'how-to': function () {
      openModal({
        title: 'How to play',
        body: howToPlayHtml(),
        actions: [{ label: 'Got it!', action: 'close-modal', variant: 'btn-primary' }]
      });
    },
    'close-modal': closeModal,
    'toggle-sound': function () {
      app.settings.sound = !app.settings.sound;
      saveSettings();
      if (app.settings.sound) Sound.play('add');
      if (modalOpen()) openGameMenu();
      if (!app.game) render();
    },

    'remove-player': function (el) {
      var i = parseInt(el.dataset.index, 10);
      if (isNaN(i) || !app.players[i]) return;
      var item = el.closest('.player-item');
      app.players.splice(i, 1);
      savePlayers();
      Sound.play('remove');
      if (item) {
        item.classList.add('pop-out');
        setTimeout(renderPlayers, 180);
      } else renderPlayers();
    },

    step: function (el) {
      var f = el.dataset.field;
      var d = parseInt(el.dataset.delta, 10);
      if (f === 'impostors') {
        app.settings.impostors = Math.min(G.maxImpostors(app.players.length), Math.max(1, app.settings.impostors + d));
      } else if (f === 'rounds') {
        app.settings.rounds = Math.min(G.LIMITS.MAX_ROUNDS, Math.max(G.LIMITS.MIN_ROUNDS, app.settings.rounds + d));
      }
      saveSettings();
      Sound.play('tap');
      renderConfig();
    },
    set: function (el) {
      var f = el.dataset.field;
      var v = el.dataset.value;
      if (f === 'category' && WB.isValidCategory(v)) {
        if (v === WB.RANDOM_ID) {
          app.settings.category = WB.RANDOM_ID;
        } else {
          var cur = WB.parseCategories(app.settings.category);
          var at = cur.indexOf(v);
          if (at >= 0) cur.splice(at, 1); else cur.push(v);
          app.settings.category = cur.length ? cur.join(',') : WB.RANDOM_ID;
        }
      }
      if (f === 'difficulty' && WB.DIFFICULTIES.indexOf(v) >= 0) app.settings.difficulty = v;
      if (f === 'clueSeconds' || f === 'guessSeconds') app.settings[f] = parseInt(v, 10) || 30;
      saveSettings();
      Sound.play('tap');
      renderConfig();
    },
    toggle: function (el) {
      var f = el.dataset.field;
      app.settings[f] = !app.settings[f];
      saveSettings();
      if (app.settings.sound) Sound.play('tap');
      renderConfig();
    },
    'start-game': function () { startGame(app.players.slice()); },

    'reveal-mode': function (el) {
      var mode = el.dataset.value === 'hold' ? 'hold' : 'tap';
      if (app.settings.revealMode === mode) return;
      app.settings.revealMode = mode;
      saveSettings();
      // Rebuild the card face-down in the new mode (fresh listeners, no transition).
      app.ui.revealed = false;
      if (current.el && current.el.parentNode) current.el.parentNode.removeChild(current.el);
      current = { key: null, el: null, cleanup: null };
      renderReveal();
      current.el.classList.remove('screen-enter', 'stagger');
    },
    'handoff-ready': function (el) {
      var g = app.game;
      if (!g || g.phase !== 'reveal' || el.dataset.player !== G.currentRevealId(g)) return;
      app.ui.handoff = el.dataset.player;
      Sound.play('tap');
      render();
    },
    'skip-word': function (el) {
      var g = app.game;
      if (!g || g.phase !== 'reveal' || !app.ui.revealedOnce || app.ui.busy) return;
      if (el.dataset.player !== G.currentRevealId(g)) return;
      var res = G.skipWord(g, el.dataset.player, Store.getRecentWords());
      if (res === 'impostor') {
        Sound.play('error');
        toast('🕵️ Impostors don\'t need the word — just bluff!', 'error');
        return;
      }
      if (!res) return;
      Store.pushRecentWord(g.wordKey);
      app.ui.busy = true;
      setRevealed(false);
      setTimeout(function () {
        app.ui.busy = false;
        app.ui.revealed = false;
        app.ui.revealedOnce = false;
        Sound.play('next');
        toast('🔄 New word picked for everyone.');
        commit();
      }, 480);
    },
    'reveal-next': function (el) {
      var g = app.game;
      if (!g || g.phase !== 'reveal' || !app.ui.revealedOnce) return;
      if (el.dataset.player !== G.currentRevealId(g)) return;
      app.ui.busy = true;
      var wasOpen = app.ui.revealed;
      setRevealed(false);
      setTimeout(function () {
        app.ui.busy = false;
        G.revealNext(g);
        app.ui.revealed = false;
        app.ui.revealedOnce = false;
        Sound.play('next');
        if (g.phase === 'clues') {
          Store.saveGame(g);
          banner('Let\'s go!', 'Everyone knows their role. Time for clues.', commit);
        } else commit();
      }, wasOpen ? 480 : 60);
    },

    'clue-done': function (el) {
      var g = app.game;
      if (!g || !G.clueDone(g, el.dataset.player)) return;
      Sound.play('next');
      buzz(15);
      commit();
    },

    timer: function (el) {
      Sound.play('tap');
      startTimer(parseInt(el.dataset.sec, 10) || 0);
    },
    'start-voting': function () {
      var g = app.game;
      if (!g || g.phase !== 'discussion') return;
      stopTimer();
      sequence(['3', '2', '1', 'VOTE!'], function () {
        V.start(g, null);
        app.ui.voteStep = 'pass';
        commit();
      });
    },

    'skip-vote': function () {
      var g = app.game;
      if (!g || g.phase !== 'discussion') return;
      stopTimer();
      G.skipVote(g);
      afterRoundTransition();
    },

    'vote-begin': function (el) {
      var g = app.game;
      if (!g || V.currentVoter(g) !== el.dataset.player) return;
      app.ui.voteStep = 'choose';
      app.ui.voter = el.dataset.player;
      app.ui.selected = null;
      Sound.play('tap');
      render();
    },
    'vote-cancel': function () {
      app.ui.voteStep = 'pass';
      app.ui.selected = null;
      render();
    },
    'vote-select': function (el) {
      var id = el.dataset.target;
      app.ui.selected = id;
      $sAll('.vote-card').forEach(function (c) {
        var on = c.dataset.target === id;
        c.classList.toggle('selected', on);
        c.setAttribute('aria-pressed', String(on));
      });
      var lock = $s('#lock-vote');
      if (lock) lock.disabled = false;
      Sound.play('tap');
      buzz(10);
    },
    'vote-lock': function (el) {
      var g = app.game;
      var voter = el.dataset.player;
      if (!g || !app.ui.selected || V.currentVoter(g) !== voter) return;
      if (!V.cast(g, voter, app.ui.selected)) { toast('That vote isn\'t allowed.', 'error'); return; }
      finishVoteTurn(V.isComplete(g) ? '🔒 Final vote locked in!' : '🔒 Vote locked in. Pass the phone on.');
    },
    'reveal-votes': function () {
      var g = app.game;
      if (!g || !V.isComplete(g)) return;
      V.conclude(g);
      Store.saveGame(g);
      Sound.play('drum');
      sequence(['🥁'], commit, { lastMs: 1300, goSound: false });
    },
    'start-revote': function () {
      var g = app.game;
      if (!g || g.phase !== 'voteResults' || !g.lastTally || g.lastTally.outcome.type !== 'tie') return;
      var ids = g.lastTally.outcome.ids;
      sequence(['REVOTE', '3', '2', '1'], function () {
        V.start(g, ids);
        app.ui.voteStep = 'pass';
        commit();
      }, { tone: 'warn' });
    },
    'do-eliminate': function () {
      var g = app.game;
      if (!g || !g.lastTally || g.lastTally.outcome.type !== 'eliminate') return;
      if (G.eliminate(g, g.lastTally.outcome.id)) {
        app.ui.suspenseDone = false;
        commit();
      }
    },
    'deadlock-continue': function () {
      var g = app.game;
      if (!g || g.phase !== 'voteResults') return;
      G.noElimination(g);
      afterRoundTransition();
    },
    'elim-continue': function () {
      var g = app.game;
      if (!g || g.phase !== 'elimination') return;
      G.afterElimination(g);
      afterRoundTransition();
    },
    'to-guess': function () {
      var g = app.game;
      if (!g || g.phase !== 'elimination') return;
      G.afterElimination(g);
      commit();
      setTimeout(function () { var i = $s('#guess-input'); if (i) i.focus(); }, 450);
    },
    'submit-guess': submitGuess,
    'guess-continue': function () {
      var g = app.game;
      if (!g || g.phase !== 'guess') return;
      G.endRound(g);
      afterRoundTransition();
    },

    'play-again': function () {
      var names = remainingNames();
      app.players = names;
      savePlayers();
      if (names.length < G.LIMITS.MIN_PLAYERS) {
        app.game = null;
        Store.clearGame();
        app.screen = 'players';
        app.ui = freshUi();
        render();
        toast('Add more players to play again.');
        return;
      }
      startGame(names);
    },
    'edit-setup': function () {
      app.players = remainingNames();
      savePlayers();
      Confetti.stop();
      app.game = null;
      Store.clearGame();
      app.ui = freshUi();
      app.screen = 'players';
      render();
    },
    'main-menu': function () {
      app.players = remainingNames();
      savePlayers();
      quitGame();
    },

    menu: openGameMenu,
    'player-left': openPlayerLeft,
    'confirm-leave': function (el) { confirmLeave(el.dataset.player); },
    'do-leave': function (el) { doLeave(el.dataset.player); },
    'confirm-quit': function () {
      openModal({
        title: 'Quit this game?',
        body: '<p class="muted">The current game will end and no one will see the results.</p>',
        actions: [
          { label: 'Quit Game', action: 'do-quit', variant: 'btn-danger' },
          { label: 'Keep Playing', action: 'close-modal' }
        ]
      });
    },
    'do-quit': function () { closeModal(); quitGame(); }
  };

  function afterRoundTransition() {
    var g = app.game;
    app.ui = freshUi();
    if (g.phase === 'clues') {
      Store.saveGame(g);
      banner('Round ' + g.round, 'Same word, new clues. Stay sharp.', commit);
    } else commit();
  }

  /* ============================================================== events */

  document.addEventListener('click', function (e) {
    var backdrop = e.target.closest && e.target.closest('[data-backdrop]');
    if (backdrop && e.target === backdrop) { closeModal(); return; }
    var el = e.target.closest && e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    var inModal = !!el.closest('#modal-root');
    if (app.ui.busy && !inModal) return;
    var fn = actions[el.dataset.action];
    if (fn) {
      e.preventDefault();
      fn(el, e);
    }
  });

  document.addEventListener('submit', function (e) {
    var form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    if (form.dataset.form === 'add-player') addPlayer();
    if (form.dataset.form === 'guess') submitGuess();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalOpen()) closeModal();
  });

  // Hide an open card the moment the app goes to the background.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && app.ui.revealed) setRevealed(false);
  });

  // Browsers only allow audio after a user gesture.
  document.addEventListener('pointerdown', function unlock() {
    Sound.unlock();
    document.removeEventListener('pointerdown', unlock);
  });

  window.addEventListener('resize', function () { /* confetti resizes on next burst */ });

  /* ================================================================ boot */

  var PHASES = ['reveal', 'clues', 'discussion', 'voting', 'voteResults', 'elimination', 'guess', 'results'];

  function isValidSavedGame(g) {
    try {
      if (!g || PHASES.indexOf(g.phase) < 0 || !Array.isArray(g.players) || g.players.length < G.LIMITS.MIN_PLAYERS) return false;
      if (!g.word || !g.word.text || !g.settings) return false;
      if (g.phase === 'reveal' && (!g.reveal || !Array.isArray(g.reveal.order))) return false;
      if (g.phase === 'clues' && (!g.clues || !Array.isArray(g.clues.order))) return false;
      if (g.phase === 'voting' && (!g.voting || !Array.isArray(g.voting.voters))) return false;
      if (g.phase === 'voteResults' && (!g.lastTally || !g.lastTally.outcome)) return false;
      if (g.phase === 'elimination' && !g.elimination) return false;
      if (g.phase === 'guess' && !g.guess) return false;
      if (g.phase === 'results' && !g.winner) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  function boot() {
    var saved = Store.loadGame();
    if (saved && isValidSavedGame(saved)) {
      app.game = saved;
      app.ui = freshUi();
      // Results were already celebrated before the refresh.
      if (saved.phase === 'results') app.ui.celebrated = true;
      if (saved.phase === 'elimination') app.ui.suspenseDone = true;
      render();
      if (saved.phase !== 'results') toast('🔒 Game restored — roles are still hidden.');
    } else {
      Store.clearGame();
      render();
    }

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname)) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* offline cache is optional */ });
      });
    }
  }

  // Exposed for debugging / automated testing only.
  window.ImpostorApp = { app: app, render: render, actions: actions };

  boot();
})();
