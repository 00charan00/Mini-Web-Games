/* Countdown timer based on the wall clock (so it stays accurate if the tab is throttled).
   Only one timer can run at a time: starting a timer stops any other one. */
(function (global) {
  'use strict';

  var active = null;

  function create(opts) {
    var total = Math.max(0, Math.round(opts.seconds * 1000));
    var left = total;
    var endAt = 0;
    var handle = null;
    var running = false;
    var paused = false;
    var ended = false;

    function clear() { if (handle !== null) { clearInterval(handle); handle = null; } }

    function tick() {
      if (!running) return;
      left = Math.max(0, endAt - Date.now());
      if (opts.onTick) opts.onTick(left);
      if (left <= 0) {
        stop();
        if (!ended) { ended = true; if (opts.onEnd) opts.onEnd(); }
      }
    }

    function start() {
      if (active && active !== api) active.stop();
      clear();
      ended = false; paused = false; running = true; active = api;
      left = total;
      endAt = Date.now() + left;
      handle = setInterval(tick, 100);
    }
    function pause() {
      if (!running) return;
      left = Math.max(0, endAt - Date.now());
      clear(); running = false; paused = true;
    }
    function resume() {
      if (!paused) return;
      if (active && active !== api) active.stop();
      active = api; paused = false; running = true;
      endAt = Date.now() + left;
      handle = setInterval(tick, 100);
    }
    function stop() {
      clear();
      running = false; paused = false;
      if (active === api) active = null;
    }
    function reset() { stop(); left = total; ended = false; if (opts.onTick) opts.onTick(left); }

    var api = {
      start: start, pause: pause, resume: resume, stop: stop, reset: reset,
      remaining: function () { return running ? Math.max(0, endAt - Date.now()) : left; },
      elapsed: function () { return total - api.remaining(); },
      isRunning: function () { return running; },
      isPaused: function () { return paused; }
    };
    return api;
  }

  global.Timer = { create: create, hasActive: function () { return !!active; } };
})(typeof window !== 'undefined' ? window : globalThis);
