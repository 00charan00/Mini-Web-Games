/* Scoring rules (pure functions). */
(function (global) {
  'use strict';

  /**
   * Points for a correct guess. Optional rules: a difficulty multiplier (easy 1x, medium 1.5x, hard 2x) and a
   * speed bonus of up to speedBonusPct% of the base points, proportional to the time left on the clock.
   */
  var DIFF_MULT = { easy: 1, medium: 1.5, hard: 2 };

  function points(settings, remainingMs, difficulty) {
    var base = settings.points;
    if (settings.difficultyMultiplier && DIFF_MULT[difficulty]) base = Math.round(base * DIFF_MULT[difficulty]);
    var bonus = 0;
    if (settings.speedBonus) {
      var total = settings.duration * 1000;
      var frac = total > 0 ? U.clamp(remainingMs / total, 0, 1) : 0;
      bonus = Math.round(base * (settings.speedBonusPct || 50) / 100 * frac);
    }
    return { base: base, bonus: bonus, total: base + bonus };
  }

  /** Teams sorted by score (ties share a rank and keep play order). */
  function ranking(teams) {
    var rows = teams.map(function (t, i) { return { team: t, index: i, rank: 0 }; });
    rows.sort(function (a, b) { return b.team.score - a.team.score || a.index - b.index; });
    rows.forEach(function (r, i) {
      r.rank = (i > 0 && r.team.score === rows[i - 1].team.score) ? rows[i - 1].rank : i + 1;
    });
    return rows;
  }

  global.Scoring = { points: points, ranking: ranking };
})(typeof window !== 'undefined' ? window : globalThis);
