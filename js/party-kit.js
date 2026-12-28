/* Shared by Heads-Up Guess and Draw & Pass (ES5, global `PartyKit`): storage, theme and sound switches, dialogs,
   the player and word pickers, and click handling. Uses U, Sound, WordBank and the Pictionary stylesheet. */
(function (global) {
  'use strict';

  var doc = global.document, $ = U.$, esc = U.esc, ico = PartyIcons.get;
  var COLORS = ['#ef476f', '#118ab2', '#06b57f', '#f4b400', '#8e5cf5', '#ff7a3d', '#ec4899', '#1d4ed8', '#0f766e', '#b45309', '#64748b', '#be123c'];

  /**
   * opts: prefix (storage), icon (shown on the home screen), sound (on by default?), settings() → the live settings object, saveSettings(),
   * render(), actions() → the click handlers by name, min / max players, onHide() when the app goes to the background.
   */
  function create(opts) {
    var memory = {}, modalOk = null, modalCancel = null, wakeLock = null, wakeWanted = false;

    /* ---------- storage: blocked or full storage falls back to memory ---------- */
    function area(kind) { return kind === 'session' ? global.sessionStorage : global.localStorage; }
    function get(key, kind) {
      try {
        var raw = area(kind).getItem(opts.prefix + key);
        if (raw !== null) return JSON.parse(raw);
      } catch (e) { /* blocked or corrupted */ }
      return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
    }
    function remove(key, kind) {
      delete memory[key];
      try { area(kind).removeItem(opts.prefix + key); } catch (e) { /* ignore */ }
    }
    function set(key, value, kind) {
      remove(key, kind); // never leave an older value behind when the new one doesn't fit
      try { area(kind).setItem(opts.prefix + key, JSON.stringify(value)); } catch (e) { memory[key] = value; }
    }

    /* ---------- theme & sound ---------- */
    function theme() { return doc.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
    function setTheme(t) {
      doc.documentElement.setAttribute('data-theme', t);
      var meta = doc.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', t === 'dark' ? '#14152b' : '#fff7e6');
    }
    var savedSound = get('sound');
    Sound.enabled = typeof savedSound === 'boolean' ? savedSound : !!opts.sound;
    setTheme(theme());

    /* ---------- toast & dialogs ---------- */
    function toast(msg) {
      var el = $('#toast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(toast.t);
      toast.t = setTimeout(function () { el.classList.remove('show'); }, 2800);
    }
    function closeModal() { $('#modal-root').innerHTML = ''; modalOk = modalCancel = null; }
    function confirm(o) {
      $('#modal-root').innerHTML = '<div class="modal-backdrop" data-modal="backdrop"><div class="modal" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '"><h3>' + esc(o.title) + '</h3>' +
        '<p class="muted">' + esc(o.text) + '</p><div class="btns"><button class="btn" data-modal="cancel">' + esc(o.cancel || 'Cancel') + '</button>' +
        '<button class="btn ' + (o.danger ? 'danger' : 'primary') + '" data-modal="ok">' + esc(o.ok) + '</button></div></div></div>';
      modalOk = o.onOk; modalCancel = o.onCancel || null;
      $('#modal-root [data-modal="ok"]').focus();
    }
    function dismiss() { var h = modalCancel; closeModal(); if (h) h(); }

    /* ---------- building blocks ---------- */
    function color(i) { return COLORS[i % COLORS.length]; }
    function team(i) { return 'style="--team:' + color(i) + ';--on-team:' + U.onColor(color(i)) + '"'; }

    function logo(lines) {
      var n = 0; // the letter colours come from the stylesheet
      return '<img class="home-icon" src="' + opts.icon + '" alt="" width="104" height="104"><h1 class="logo" aria-label="' + esc(lines.join(' ')) + '">' + lines.map(function (line) {
        return '<div>' + line.split('').map(function (c) {
          return c === ' ' ? ' ' : '<span style="animation-delay:' + (-(n++) * 0.25) + 's">' + esc(c) + '</span>';
        }).join('') + '</div>';
      }).join('') + '</h1>';
    }
    function corner() {
      return '<div class="corner"><button class="icon-btn' + (Sound.enabled ? ' on' : '') + '" data-action="kitSound" aria-pressed="' + Sound.enabled + '" aria-label="Sound effects">' + ico(Sound.enabled ? 'sound' : 'mute') + '</button>' +
        '<button class="icon-btn" data-action="kitTheme" aria-label="Switch light or dark theme">' + ico(theme() === 'dark' ? 'sun' : 'moon') + '</button></div>';
    }
    function topbar(title) {
      return '<div class="topbar"><button class="icon-btn" data-action="home" aria-label="Back">' + ico('back') + '</button><h2>' + esc(title) + '</h2></div>';
    }
    /** items: [[value, label], …] */
    function chips(key, items) {
      var v = opts.settings()[key];
      return '<div class="chips">' + items.map(function (x) {
        return '<button class="chip' + (x[0] === v ? ' on' : '') + '" data-action="kitSet" data-key="' + key + '" data-v="' + x[0] + '" aria-pressed="' + (x[0] === v) + '">' + x[1] + '</button>';
      }).join('') + '</div>';
    }
    function toggle(key, label, hint) {
      return '<div class="switch-row"><div><div class="t">' + label + '</div><div class="hint">' + hint + '</div></div>' +
        '<button class="switch" role="switch" aria-checked="' + !!opts.settings()[key] + '" aria-label="' + esc(label) + '" data-action="kitToggle" data-key="' + key + '"></button></div>';
    }
    function names() {
      var list = opts.settings().names;
      return '<div class="stack">' + list.map(function (n, i) {
        return '<div class="pl-row" ' + team(i) + '><span class="pl-dot" aria-hidden="true">' + (i + 1) + '</span><input type="text" maxlength="20" value="' + esc(n) + '" data-kit-name="' + i + '" aria-label="Player ' + (i + 1) + ' name" autocomplete="off">' +
          '<button class="icon-btn" data-action="kitRemoveName" data-i="' + i + '" aria-label="Remove ' + esc(n || 'player') + '"' + (list.length <= opts.min ? ' disabled' : '') + '>' + ico('close') + '</button></div>';
      }).join('') + '<button class="btn" data-action="kitAddName"' + (list.length >= opts.max ? ' disabled' : '') + '>' + ico('plus') + ' Add player</button></div>';
    }
    function words(count) {
      var sel = opts.settings().categories;
      var h = '<button class="chip' + (sel.length ? '' : ' on') + '" data-action="kitCat" data-v="">🌈 All</button>';
      WordBank.list().forEach(function (c) {
        if (c.id !== WordBank.RANDOM_ID) h += '<button class="chip' + (sel.indexOf(c.id) >= 0 ? ' on' : '') + '" data-action="kitCat" data-v="' + c.id + '">' + c.icon + ' ' + esc(c.name) + '</button>';
      });
      return '<div class="card stack"><div><h3>Difficulty</h3>' + chips('difficulty', [['easy', '🟢 Easy'], ['medium', '🟡 Medium'], ['hard', '🔴 Hard'], ['mixed', '🎲 Mixed']]) + '</div>' +
        '<div><h3>Categories</h3><div class="chips">' + h + '</div><p class="hint' + (count ? '' : ' err') + '" style="margin-top:8px">' +
        (count ? count + ' words available' : 'No words match. Pick another difficulty or category.') + '</p></div></div>';
    }
    function facts(list) {
      return '<ul class="facts">' + list.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>';
    }
    function steps(list) {
      return '<ol class="steps">' + list.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>';
    }

    function confetti() {
      if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var box = doc.createElement('div'), html = '';
      box.className = 'confetti';
      for (var i = 0; i < 60; i++) {
        html += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + color(i) + ';animation-duration:' + (2.6 + Math.random() * 2.4).toFixed(2) + 's;animation-delay:' + Math.random().toFixed(2) + 's"></i>';
      }
      box.innerHTML = html;
      doc.body.appendChild(box);
      setTimeout(function () { doc.body.removeChild(box); }, 6500);
    }

    /** Swaps the screen. `view` goes on <body data-view>; "draw" and "choose" keep the update prompt away. */
    var shown = null;
    function show(key, view, html) {
      var el = $('#screen'), fresh = shown !== key;
      shown = key;
      doc.body.setAttribute('data-view', view);
      el.className = 'screen' + (view === 'draw' ? ' screen-draw' : '');
      el.innerHTML = html;
      if (fresh) { el.scrollTop = 0; void el.offsetWidth; el.classList.add('enter'); }
    }

    function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ } }

    /** Keeps the screen on during a turn, where nobody touches it. */
    function wake(on) {
      wakeWanted = on;
      if (!on) { if (wakeLock) { wakeLock.release().catch(function () {}); wakeLock = null; } return; }
      if (wakeLock || !navigator.wakeLock) return;
      navigator.wakeLock.request('screen').then(function (l) {
        if (!wakeWanted || wakeLock) { l.release().catch(function () {}); return; }
        wakeLock = l;
        l.addEventListener('release', function () { if (wakeLock === l) wakeLock = null; });
      }).catch(function () { /* optional */ });
    }

    /* ---------- events ---------- */
    function changed() { opts.saveSettings(); opts.render(); }
    var own = {
      kitSound: function () { Sound.enabled = !Sound.enabled; set('sound', Sound.enabled); Sound.play('click'); opts.render(); },
      kitTheme: function () { setTheme(theme() === 'dark' ? 'light' : 'dark'); set('theme', theme()); opts.render(); },
      kitSet: function (el) {
        var v = el.getAttribute('data-v');
        opts.settings()[el.getAttribute('data-key')] = /^\d+$/.test(v) ? +v : v;
        changed();
      },
      kitToggle: function (el) { var k = el.getAttribute('data-key'); opts.settings()[k] = !opts.settings()[k]; changed(); },
      kitCat: function (el) {
        var s = opts.settings(), v = el.getAttribute('data-v'), i = s.categories.indexOf(v);
        if (!v) s.categories = []; else if (i >= 0) s.categories.splice(i, 1); else s.categories.push(v);
        changed();
      },
      kitAddName: function () {
        var list = opts.settings().names, n = list.length + 1;
        if (list.length >= opts.max) return;
        while (list.indexOf('Player ' + n) >= 0) n++;
        list.push('Player ' + n);
        changed();
      },
      kitRemoveName: function (el) {
        var list = opts.settings().names;
        if (list.length > opts.min) { list.splice(+el.getAttribute('data-i'), 1); changed(); }
      }
    };

    doc.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var m = e.target.closest('[data-modal]');
      if (m) {
        var kind = m.getAttribute('data-modal');
        if (kind === 'backdrop' && e.target !== m) return;
        if (kind !== 'ok') { dismiss(); return; }
        var ok = modalOk; closeModal(); if (ok) ok();
        return;
      }
      var el = e.target.closest('[data-action]');
      if (!el || el.disabled) return;
      var name = el.getAttribute('data-action'), fn = opts.actions()[name] || own[name];
      if (fn) fn(el);
    });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modalOk) dismiss(); });
    doc.addEventListener('input', function (e) {
      var i = e.target.getAttribute && e.target.getAttribute('data-kit-name');
      if (i === null || i === undefined || i === false) return;
      opts.settings().names[+i] = e.target.value.slice(0, 20);
      opts.saveSettings();
    });
    doc.addEventListener('focusin', function (e) { // tapping a default name replaces it
      if (e.target.hasAttribute && e.target.hasAttribute('data-kit-name') && /^Player \d+$/.test(e.target.value)) e.target.select();
    });
    doc.addEventListener('visibilitychange', function () {
      if (doc.hidden) { if (opts.onHide) opts.onHide(); }
      else if (wakeWanted) wake(true); // the browser drops the lock in the background
    });

    return {
      get: get, set: set, remove: remove, toast: toast, confirm: confirm, modalOpen: function () { return !!modalOk; },
      closeModal: closeModal, color: color, team: team, logo: logo, corner: corner, topbar: topbar, chips: chips,
      toggle: toggle, names: names, words: words, facts: facts, steps: steps, confetti: confetti, show: show, vibrate: vibrate, wake: wake
    };
  }

  global.PartyKit = { create: create };
})(window);
