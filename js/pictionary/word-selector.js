/* Pictionary word selection.
   Reads the Impostor Who word bank (js/words.js -> global WordBank) WITHOUT modifying it. The bank already
   has easy / medium / hard lists per category, so no difficulty-mapping layer is needed.
   Optional user "custom words" are merged in at pick time; they never touch the original data.

   Words that are impractical to draw (very long phrases) are skipped, not replaced. */
(function (global) {
  'use strict';

  var DIFFS = ['easy', 'medium', 'hard'];
  var MAX_WORDS = 4;   // "Draco Dormiens Nunquam Titillandus" style entries are skipped
  var MAX_LENGTH = 32;

  function isDrawable(text) {
    var t = String(text || '').trim();
    if (!t || t.length > MAX_LENGTH) return false;
    return t.split(/\s+/).length <= MAX_WORDS;
  }

  function keyOf(text) { return U.hash(String(text).toLowerCase().trim()); }

  /** Pools of {text, categoryName, difficulty} per difficulty for the given settings. */
  function buildPools(settings, custom) {
    var pools = { easy: [], medium: [], hard: [] };
    var seen = {};
    var skipped = 0;
    var sel = settings.categories || [];
    var bankSel = sel.filter(function (id) { return Object.prototype.hasOwnProperty.call(global.WordBank.CATEGORIES, id); });
    var useBank = !sel.length || bankSel.length > 0;

    function add(d, text, catName) {
      if (!isDrawable(text)) { skipped++; return; }
      var k = keyOf(text);
      if (seen[k]) return; // same word in several categories counts once
      seen[k] = true;
      pools[d].push({ text: String(text).trim(), categoryName: catName, difficulty: d });
    }

    DIFFS.forEach(function (d) {
      if (useBank) {
        global.WordBank.pool(bankSel.join(','), d).forEach(function (w) { add(d, w.text, w.categoryName); });
      }
      if (settings.customWords && custom) {
        custom.forEach(function (c) {
          if (c.diff === d && (!sel.length || sel.indexOf(c.cat) >= 0)) add(d, c.text, c.catName);
        });
      }
    });
    return { pools: pools, skipped: skipped };
  }

  function activeDiffs(settings) {
    return settings.difficulty === 'mixed' ? DIFFS : [settings.difficulty];
  }

  /** Describes what the current settings can offer (used by setup/summary screens). */
  function check(settings, custom) {
    var b = buildPools(settings, custom);
    var counts = { easy: b.pools.easy.length, medium: b.pools.medium.length, hard: b.pools.hard.length };
    var active = 0;
    activeDiffs(settings).forEach(function (d) { active += counts[d]; });
    var res = { ok: active > 0, counts: counts, active: active, skipped: b.skipped, message: '' };
    if (!active) {
      res.message = settings.difficulty === 'mixed'
        ? 'No words match the selected categories.'
        : 'No ' + settings.difficulty + ' words in the selected categories. Pick another difficulty or category.';
    }
    return res;
  }

  /**
   * Picks a random unused word. `used` is an array of word hashes that is updated in place.
   * When every matching word has been used, the list restarts (result.recycled = true).
   * Returns null if nothing matches the settings (the caller must handle that; nothing is invented).
   */
  function pick(settings, custom, used) {
    var pools = buildPools(settings, custom).pools;
    var diffs = activeDiffs(settings);
    var recycled = false;

    function fresh() {
      var out = {};
      diffs.forEach(function (d) {
        out[d] = pools[d].filter(function (w) { return used.indexOf(keyOf(w.text)) < 0; });
      });
      return out;
    }
    function nonEmpty(f) { return diffs.filter(function (d) { return f[d].length > 0; }); }

    var avail = fresh();
    var open = nonEmpty(avail);
    if (!open.length) {
      var total = 0;
      diffs.forEach(function (d) { total += pools[d].length; });
      if (!total) return null;
      used.length = 0;
      recycled = true;
      avail = fresh();
      open = nonEmpty(avail);
    }
    var d = U.pick(open);
    var w = U.pick(avail[d]);
    used.push(keyOf(w.text));
    return { text: w.text, categoryName: w.categoryName, difficulty: d, recycled: recycled };
  }

  /**
   * Offers up to `count` different words for the artist to choose from. `used` is left untouched:
   * only the chosen word is marked as used (see markUsed).
   */
  function options(settings, custom, used, count) {
    var seen = used.slice(), out = [], texts = {}, tries;
    for (tries = 0; out.length < count && tries < count * 5; tries++) {
      var w = pick(settings, custom, seen);
      if (!w) break;
      if (texts[w.text]) continue;
      texts[w.text] = true;
      out.push(w);
    }
    return out;
  }

  /** Marks a chosen option as used, restarting the list first when it came from a recycled pool. */
  function markUsed(used, word) {
    if (word.recycled) used.length = 0;
    used.push(keyOf(word.text));
  }

  global.WordSelector = {
    options: options,
    markUsed: markUsed,
    DIFFS: DIFFS,
    isDrawable: isDrawable,
    check: check,
    pick: pick
  };
})(typeof window !== 'undefined' ? window : globalThis);
