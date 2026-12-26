/* LocalStorage wrapper. Every access is guarded: blocked or corrupted storage never breaks the game
   (values then live in memory for the session). Keys are prefixed with "pictionary:". */
(function (global) {
  'use strict';

  var PREFIX = 'pictionary:';
  var memory = {};

  function get(key) {
    var raw = null;
    try { raw = global.localStorage.getItem(PREFIX + key); } catch (e) { raw = null; }
    if (raw === null) return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
    try { return JSON.parse(raw); } catch (e2) {
      remove(key); // corrupted entry: drop it and carry on with defaults
      return null;
    }
  }

  function set(key, value) {
    memory[key] = value;
    try { global.localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  function remove(key) {
    delete memory[key];
    try { global.localStorage.removeItem(PREFIX + key); } catch (e) { /* ignore */ }
  }

  global.GameStorage = {
    get: get,
    set: set,
    remove: remove,
    loadGame: function () { return get('game'); },
    saveGame: function (state) { return set('game', state); },
    clearGame: function () { remove('game'); },
    /** Resets settings, theme and sound. Custom words are kept (they have their own delete controls). */
    resetSettings: function () { remove('settings'); remove('theme'); remove('sound'); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
