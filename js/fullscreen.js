/* Fullscreen for the hub and every game: a button in the top-right corner of every screen.
   A screen with no room for it can render its own [data-fs-toggle] button and hide the floating one.
   Every page goes fullscreen by itself. Browsers leave it on every page change and only allow it from a tap, so that
   happens on the first tap, and again after Esc or the back gesture. Only the button turns it off, for this tab.
   Browsers without it (e.g. iPhone Safari) get no button. */
(function (global) {
  'use strict';

  var KEY = 'partyGames:fullscreen'; // '0' = turned off with the button; anything else = on
  var doc = global.document, root = doc.documentElement;
  var request = root.requestFullscreen || root.webkitRequestFullscreen;
  var exit = doc.exitFullscreen || doc.webkitExitFullscreen;
  var supported = !!(request && exit && doc.fullscreenEnabled !== false);
  var memory = null;

  function pref() {
    try { return global.sessionStorage.getItem(KEY); } catch (e) { return memory; }
  }
  function setPref(v) {
    memory = v;
    try { global.sessionStorage.setItem(KEY, v); } catch (e) { /* kept in memory */ }
  }

  function isOn() { return !!(doc.fullscreenElement || doc.webkitFullscreenElement); }

  function set(on) {
    if (!supported || on === isOn()) return;
    try {
      var p = on ? request.call(root) : exit.call(doc);
      if (p && p.catch) p.catch(function () { /* refused: fullscreen is optional */ });
    } catch (e) { /* fullscreen is optional */ }
  }

  function toggle() {
    var on = !isOn();
    setPref(on ? '1' : '0');
    set(on);
  }

  /** Goes fullscreen unless the player turned it off. Call from a tap. */
  function auto() { if (pref() !== '0') set(true); }

  global.PartyFullscreen = { supported: supported, toggle: toggle, auto: auto };
  if (!supported) return;

  var ENTER = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';
  var LEAVE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>';

  var style = doc.createElement('style');
  style.textContent =
    '.fs-btn{position:fixed;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));z-index:6;width:42px;height:42px;padding:0;display:grid;place-items:center;border-radius:14px;cursor:pointer;color:#f5f3ff;background:rgba(20,21,43,.75);border:1px solid rgba(255,255,255,.3)}' +
    /* keep each page's own top-right controls clear of the button */
    '[data-theme="light"] .fs-btn{color:#1f2340;background:#fff;border:2px solid #e6dcc6}' +
    'body[data-view="draw"] .fs-btn{display:none}' +
    '.topbar,.gamebar-row{padding-right:50px}' +
    '.corner:not(.icon-btn){right:calc(max(12px,env(safe-area-inset-right)) + 52px)}' +
    '.icon-btn.corner{right:66px}' +
    '@media (max-width:860px){.page:not(.center):not(:has(.topbar)):not(.dp-guess){padding-top:46px}}' +
    /* wide screens: the page is a centred column, nowhere near the button */
    '@media (min-width:860px){.topbar,.gamebar-row{padding-right:0}.icon-btn.corner{right:20px}}';
  doc.head.appendChild(style);

  var btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'fs-btn';
  btn.setAttribute('data-fs-toggle', '');

  function sync() {
    var on = isOn();
    btn.innerHTML = on ? LEAVE : ENTER;
    btn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    btn.title = btn.getAttribute('aria-label');
  }
  sync();
  doc.body.appendChild(btn);

  doc.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-fs-toggle], a, input, select') : null; // links leave the page; fields open a keyboard or picker
    if (t && t.hasAttribute('data-fs-toggle')) { toggle(); return; }
    if (!t) auto();
  }, true);

  doc.addEventListener('fullscreenchange', sync);
  doc.addEventListener('webkitfullscreenchange', sync);
})(window);
