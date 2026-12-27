/* =========================================================================
   Impostor Who? — Voting
   Secret pass-the-phone ballot. Votes are stored per voter so nothing is
   double counted, voters can never pick themselves, and a tie triggers a
   single revote between the tied players. A second tie means no one is
   eliminated this round.
   ========================================================================= */
(function (global) {
  'use strict';

  function aliveIds(state) {
    return state.players.filter(function (p) { return p.alive; }).map(function (p) { return p.id; });
  }

  var Voting = {
    /**
     * Starts a ballot. Pass `candidates` (the tied player ids) for a revote,
     * or null for a normal vote between every living player.
     */
    start: function (state, candidates) {
      var living = aliveIds(state);
      var isRevote = Array.isArray(candidates) && candidates.length >= 2;
      var pool = isRevote
        ? candidates.filter(function (id) { return living.indexOf(id) >= 0; })
        : living;
      if (pool.length < 2) { pool = living; isRevote = false; }
      state.voting = {
        voters: living.slice(),
        candidates: pool,
        index: 0,
        votes: {},
        revote: isRevote
      };
      state.phase = 'voting';
      return state;
    },

    currentVoter: function (state) {
      var v = state.voting;
      if (state.phase !== 'voting' || !v) return null;
      return v.index < v.voters.length ? v.voters[v.index] : null;
    },

    /** Who a voter may choose: candidates other than themselves. */
    targetsFor: function (state, voterId) {
      if (!state.voting) return [];
      return state.voting.candidates.filter(function (id) { return id !== voterId; });
    },

    /** Records one secret vote. Returns true if it was accepted. */
    cast: function (state, voterId, targetId) {
      var v = state.voting;
      if (!v || state.phase !== 'voting') return false;
      if (Voting.currentVoter(state) !== voterId) return false;
      if (voterId === targetId) return false;
      if (Voting.targetsFor(state, voterId).indexOf(targetId) < 0) return false;
      if (Object.prototype.hasOwnProperty.call(v.votes, voterId)) return false;
      v.votes[voterId] = targetId;
      v.index += 1;
      return true;
    },

    /** The voter ran out of time: their turn passes without a vote. */
    abstain: function (state, voterId) {
      if (!state.voting || Voting.currentVoter(state) !== voterId) return false;
      state.voting.index += 1;
      return true;
    },

    isComplete: function (state) {
      var v = state.voting;
      return !!v && state.phase === 'voting' && v.index >= v.voters.length;
    },

    /** Vote counts for every candidate, highest first. */
    tally: function (state) {
      var v = state.voting;
      var counts = {};
      v.candidates.forEach(function (id) { counts[id] = 0; });
      Object.keys(v.votes).forEach(function (voter) {
        var t = v.votes[voter];
        if (Object.prototype.hasOwnProperty.call(counts, t)) counts[t] += 1;
      });
      var results = v.candidates.map(function (id) { return { id: id, votes: counts[id] }; });
      results.sort(function (a, b) { return b.votes - a.votes; });
      var max = results.length ? results[0].votes : 0;
      var leaders = results.filter(function (r) { return r.votes === max; }).map(function (r) { return r.id; });
      return { results: results, max: max, leaders: leaders, total: Object.keys(v.votes).length };
    },

    /**
     * Closes the ballot once everyone has voted and decides the outcome:
     *   { type: 'eliminate', id } | { type: 'tie', ids } | { type: 'deadlock', ids }
     */
    conclude: function (state) {
      if (!Voting.isComplete(state)) return null;
      var t = Voting.tally(state);
      var outcome;
      if (!t.total) outcome = { type: 'deadlock', ids: t.leaders }; // nobody voted in time
      else if (t.leaders.length === 1) outcome = { type: 'eliminate', id: t.leaders[0] };
      else if (!state.voting.revote) outcome = { type: 'tie', ids: t.leaders };
      else outcome = { type: 'deadlock', ids: t.leaders };
      state.lastTally = {
        round: state.round,
        revote: state.voting.revote,
        results: t.results,
        total: t.total,
        outcome: outcome
      };
      state.phase = 'voteResults';
      return outcome;
    }
  };

  global.Voting = Voting;
})(typeof window !== 'undefined' ? window : globalThis);
