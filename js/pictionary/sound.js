/* Tiny synthesized sound effects (Web Audio, no files). Disabled unless the player turns sound on. */
(function (global) {
  'use strict';

  var ctx = null;
  var Sound = { enabled: false };

  function audio() {
    if (!ctx) {
      var C = global.AudioContext || global.webkitAudioContext;
      if (!C) return null;
      try { ctx = new C(); } catch (e) { return null; }
    }
    if (ctx.state === 'suspended' && ctx.resume) { try { ctx.resume(); } catch (e2) { /* ignore */ } }
    return ctx;
  }

  function tone(freq, start, dur, type, vol) {
    var a = audio();
    if (!a) return;
    var t0 = a.currentTime + start;
    var osc = a.createOscillator();
    var gain = a.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.15, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(a.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  var SOUNDS = {
    click: function () { tone(660, 0, 0.06, 'triangle', 0.08); },
    warn: function () { tone(880, 0, 0.14, 'square', 0.3); },                                     // last 10 seconds
    urgent: function () { tone(1175, 0, 0.12, 'square', 0.4); tone(1175, 0.18, 0.12, 'square', 0.4); }, // last 3
    start: function () { tone(523, 0, 0.1, 'triangle'); tone(784, 0.1, 0.16, 'triangle'); },
    correct: function () { tone(523, 0, 0.12, 'triangle'); tone(659, 0.12, 0.12, 'triangle'); tone(784, 0.24, 0.22, 'triangle'); },
    buzz: function () { tone(180, 0, 0.35, 'sawtooth', 0.12); },
    skip: function () { tone(440, 0, 0.1, 'triangle'); tone(330, 0.1, 0.14, 'triangle'); },
    win: function () {
      [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.14, 0.24, 'triangle', 0.14); });
    }
  };

  Sound.play = function (name) {
    if (!Sound.enabled || !SOUNDS[name]) return;
    try { SOUNDS[name](); } catch (e) { /* audio must never break the game */ }
  };

  global.Sound = Sound;
})(typeof window !== 'undefined' ? window : globalThis);
