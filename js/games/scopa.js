/* Scopa: two players, first past the target with a lead wins. State key and shape as in the old version. */
const ScopaRules = {
  points(round, pid) { return CardTable.basePoints(round, pid) + (Number(round.napolaScores?.[pid]) || 0); },
  winner(game) {
    return game.players.some(p => p.currentScore >= game.targetScore) ? CardTable.leader(game.players, p => p.currentScore) : null;
  },
  /* Adds or replaces a round, recomputes the scores, returns the winner of the game or null. */
  applyRound(game, round) {
    CardTable.upsert(game.rounds, round);
    const sums = CardTable.totals(game.players, game.rounds, (r, p) => this.points(r, p));
    game.players.forEach((p, i) => p.currentScore = sums[i]);
    return this.winner(game);
  }
};

if (typeof Games !== 'undefined') {
  const points = (r, p) => ScopaRules.points(r, p);
  const extras = (r, p) => (Number(r.napolaScores?.[p]) ? [`napola ${Number(r.napolaScores[p])}`] : []);
  const extra = {
    load(d, round) { d.napola = {}; for (const p in d.scope) d.napola[p] = Number(round?.napolaScores?.[p]) || 0; },
    has: d => Object.values(d.napola).some(v => v > 0),
    body: (d, players) => `<div class="scopa-scope">${players.map(p => `<div class="row"><span class="clip">Napola ${esc(p.name)}</span>${UI.stepper(`napola|${p.id}`, d.napola[p.id], `un punto di napola a ${p.name}`, { max: 10 })}</div>`).join('')}</div>`,
    step(d, key, pid, by) { d.napola[pid] = Math.max(0, Math.min(10, d.napola[pid] + by)); },
    fields: d => ({ napolaScores: { ...d.napola } })
  };
  const finish = (game, winner) => App.finish('scopa', {
    winner: winner?.name,
    rows: [...game.players].sort((a, b) => b.currentScore - a.currentScore).map(p => ({ name: p.name, score: p.currentScore, win: p === winner })),
    note: `Si arrivava a ${game.targetScore}`
  });
  const open = round => CardTable.roundSheet({
    state: Store.state.scopaGame, round, extra, points,
    save(built) {
      const winner = ScopaRules.applyRound(clone(Store.state.scopaGame), built);
      App.commit('scopa', 'Smazzata salvata', game => { ScopaRules.applyRound(game, built); });
      if (winner) { const game = Store.state.scopaGame; finish(game, game.players.find(p => p.id === winner.id)); }
    }
  });

  Games.scopa = {
    title: 'Scopa', players: '2 giocatori', stateKey: 'scopaGame',
    setup: { min: 2, max: 2, target: { label: 'Si arriva a', presets: [11, 21], value: 11, min: 5, max: 99 } },
    start: cfg => ({ id: uuid(), date: new Date().toISOString(), targetScore: cfg.target, players: cfg.players.map(p => ({ id: p.id, name: p.name, currentScore: 0 })), rounds: [], isActive: true }),
    status: state => `Smazzata ${state.rounds.length + 1}`,
    summary: state => state.players.map(p => ({ name: p.name, score: p.currentScore })),
    render(root, state) {
      CardTable.screen(root, {
        id: 'scopa', state, title: 'Scopa', subtitle: `Si arriva a ${state.targetScore}`,
        score: p => p.currentScore, points, extras, open,
        reset: game => { game.rounds = []; game.players.forEach(p => p.currentScore = 0); },
        end: () => { const game = Store.state.scopaGame; finish(game, CardTable.leader(game.players, p => p.currentScore)); }
      });
    }
  };
}

if (typeof module !== 'undefined') module.exports = { ScopaRules };
