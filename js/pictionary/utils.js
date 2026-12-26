/* Small shared helpers. Plain ES5, attaches `U` to the global object. */
(function (global) {
  'use strict';

  var U = {};

  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  };

  U.clamp = function (n, min, max) { return Math.min(max, Math.max(min, n)); };

  /** Parse to an integer inside [min, max]; fall back to `def` when not a number. */
  U.toInt = function (v, def, min, max) {
    var n = parseInt(v, 10);
    if (isNaN(n)) return def;
    return U.clamp(n, min, max);
  };

  U.shuffle = function (arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  };

  U.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };

  U.uid = function () {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  };

  U.clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  U.fmtTime = function (sec) {
    sec = Math.max(0, Math.ceil(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  };

  U.isHex = function (c) { return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c); };

  /** Readable text colour (dark or light) for a given background hex. */
  U.onColor = function (hex) {
    if (!U.isHex(hex)) return '#ffffff';
    var r = parseInt(hex.substr(1, 2), 16), g = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16);
    var lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? '#1b1d33' : '#ffffff';
  };

  /** Short non-reversible hash so "used words" can be remembered without storing plain text. */
  U.hash = function (str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  global.U = U;
})(typeof window !== 'undefined' ? window : globalThis);
