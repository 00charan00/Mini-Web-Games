/* Scoring rules (pure functions). */
(function (global) {
  'use strict';

  var DIFF_MULT = { easy: 1, medium: 1.5, hard: 2 };

  /**
   * A correct guess. The finder earns between 40% and 100% of the base points depending on how much time was
   * left (the quicker the guess, the more points). The drawer loses drawerPenaltyPct% of what the finder won.
   */
  function points(settings, remainingMs, difficulty) {
    var base = settings.points;
    if (settings.difficultyMultiplier && DIFF_MULT[difficulty]) base = Math.round(base * DIFF_MULT[difficulty]);
    var total = settings.duration * 1000;
    var frac = total > 0 ? U.clamp(remainingMs / total, 0, 1) : 0;
    var finder = Math.max(1, Math.round(base * (0.4 + 0.6 * frac)));
    var drawer = Math.round(finder * settings.drawerPenaltyPct / 100);
    return { base: base, finder: finder, drawer: drawer };
  }

  /** Players sorted by score (ties share a rank and keep seat order). */
  function ranking(players) {
    var rows = players.map(function (t, i) { return { team: t, index: i, rank: 0 }; });
    rows.sort(function (a, b) { return b.team.score - a.team.score || a.index - b.index; });
    rows.forEach(function (r, i) {
      r.rank = (i > 0 && r.team.score === rows[i - 1].team.score) ? rows[i - 1].rank : i + 1;
    });
    return rows;
  }

  global.Scoring = { points: points, ranking: ranking };
})(typeof window !== 'undefined' ? window : globalThis);
