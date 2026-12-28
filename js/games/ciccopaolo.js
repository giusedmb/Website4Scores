/* Ciccopaolo: 2 or 3 players, one partita or best of three. State key and shape as in the old version. */
const CiccopaoloRules = {
  // key, saved map, label, points
  BONUS: [['coppia', 'coppiaState', 'Coppia', 3], ['meno9', 'menoDiNoveState', 'Meno di 9', 2], ['cicco', 'ciccopaoloScores', 'Ciccopaolo', 8]],

  count(v) { return Number(v) || 0; }, // very old rounds stored true/false
  /* extraScores already holds coppia, meno di 9 and manual points. Ciccopaolo declarations are counted apart. */
  points(round, pid) {
    return CardTable.basePoints(round, pid) + this.count(round.extraScores?.[pid]) + this.count(round.ciccopaoloScores?.[pid]) * 8;
  },
  winsNeeded(game) { return game.matchFormat === 'Botta secca' ? 1 : 2; },
  matchWinner(game) { return game.players.find(p => p.gameWins >= this.winsNeeded(game)) || null; },
  /* Adds or replaces a round. If it wins a partita, counts it and archives the rounds.
     Returns { won: player or null, match: boolean, finals: {id: points} }. */
  applyRound(game, round) {
    CardTable.upsert(game.rounds, round);
    const sums = CardTable.totals(game.players, game.rounds, (r, p) => this.points(r, p));
    game.players.forEach((p, i) => p.currentPartitionScore = sums[i]);
    const finals = Object.fromEntries(game.players.map((p, i) => [p.id, sums[i]]));
    const top = CardTable.leader(game.players, p => p.currentPartitionScore);
    if (!top || top.currentPartitionScore < game.targetScore) return { won: null, match: false, finals };
    top.gameWins++;
    (game.completedGamesRounds ||= []).push([...game.rounds]);
    game.rounds = [];
    game.players.forEach(p => p.currentPartitionScore = 0);
    return { won: top, match: !!this.matchWinner(game), finals };
  },
  /* Order by partite won, then points. */
  ranking(game) { return [...game.players].sort((a, b) => b.gameWins - a.gameWins || b.currentPartitionScore - a.currentPartitionScore); },
  /* Final ranking: points for botta secca, partite won for best of 3 (ties broken by points).
     finals are the points of the deciding smazzata, needed because winning resets the current ones. */
  rows(game, winner, finals) {
    const single = this.winsNeeded(game) === 1;
    const value = p => single ? (finals ? finals[p.id] : p.currentPartitionScore) : p.gameWins;
    return this.ranking(game).sort((a, b) => value(b) - value(a)).map(p => ({ name: p.name, score: value(p), win: p === winner }));
  }
};

if (typeof Games !== 'undefined') {
  const R = CiccopaoloRules, points = (r, p) => R.points(r, p);
  const extras = (r, p) => {
    const out = [];
    let known = 0;
    for (const [, field, label, value] of R.BONUS) {
      const n = R.count(r[field]?.[p]);
      if (!n) continue;
      out.push(`${label.toLowerCase()}${n > 1 ? ` ×${n}` : ''}`);
      if (field !== 'ciccopaoloScores') known += n * value;
    }
    const other = R.count(r.extraScores?.[p]) - known;
    if (other > 0) out.push(`altri ${other}`);
    return out;
  };
  const extra = {
    load(d, round) {
      Object.assign(d, { coppia: {}, meno9: {}, cicco: {}, altri: {}, total: {} });
      for (const p in d.scope) {
        for (const [key, field] of R.BONUS) d[key][p] = R.count(round?.[field]?.[p]);
        d.total[p] = R.count(round?.extraScores?.[p]);
        d.altri[p] = Math.max(0, d.total[p] - d.coppia[p] * 3 - d.meno9[p] * 2);
      }
    },
    has: d => ['coppia', 'meno9', 'cicco', 'total'].some(k => Object.values(d[k]).some(v => v > 0)),
    body: (d, players) => players.map(p => `<section class="card scopa-scope"><h3 class="t-title clip">${esc(p.name)}</h3>${[...R.BONUS.map(([key, , label, value]) => [key, label, `+${value}`]), ['altri', 'Altri punti', '']].map(([key, label, hint]) => `<div class="row"><span>${label} <span class="t-small muted">${hint}</span></span>${UI.stepper(`${key}|${p.id}`, d[key][p.id], `${label} a ${p.name}`)}</div>`).join('')}</section>`).join(''),
    step(d, key, p, by) {
      d[key][p] = Math.max(0, d[key][p] + by);
      // Recomputed only when touched, so saving an old round untouched never changes its score.
      if (key !== 'cicco') d.total[p] = d.coppia[p] * 3 + d.meno9[p] * 2 + d.altri[p];
    },
    fields: d => ({ extraScores: { ...d.total }, coppiaState: { ...d.coppia }, menoDiNoveState: { ...d.meno9 }, ciccopaoloScores: { ...d.cicco } })
  };
  const finish = (game, winner, finals) => App.finish('ciccopaolo', {
    winner: winner?.name,
    rows: R.rows(game, winner, finals),
    note: R.winsNeeded(game) === 1 ? `Botta secca a ${game.targetScore}` : 'Partite vinte, alla meglio di 3'
  });
  const open = round => CardTable.roundSheet({
    state: Store.state.ciccopaoloGame, round, extra, points,
    save(built) {
      const next = clone(Store.state.ciccopaoloGame), result = R.applyRound(next, built);
      const message = result.won && !result.match ? `${result.won.name} vince la partita. ${next.players.map(p => p.gameWins).join(' a ')}` : 'Smazzata salvata';
      App.commit('ciccopaolo', message, game => { R.applyRound(game, built); });
      if (result.match) { const game = Store.state.ciccopaoloGame; finish(game, R.matchWinner(game), result.finals); }
    }
  });
  const end = () => {
    const game = Store.state.ciccopaoloGame, [a, b] = R.ranking(game);
    finish(game, a.gameWins > b.gameWins || a.currentPartitionScore > b.currentPartitionScore ? a : null);
  };

  Games.ciccopaolo = {
    title: 'Ciccopaolo', players: '2 o 3 giocatori', stateKey: 'ciccopaoloGame',
    setup: {
      min: 2, max: 3,
      target: { label: 'Si arriva a', presets: [21, 31], value: 21, min: 5, max: 99 },
      options: [{ key: 'format', label: 'Formato', choices: [['Botta secca', 'Botta secca'], ['Alla meglio di 3', 'Alla meglio di 3']], value: 'Botta secca' }]
    },
    start: cfg => ({ id: uuid(), targetScore: cfg.target, matchFormat: cfg.options.format, players: cfg.players.map(p => ({ id: p.id, name: p.name, gameWins: 0, currentPartitionScore: 0 })), rounds: [], completedGamesRounds: [], isActive: true }),
    status: state => R.winsNeeded(state) > 1 ? `Partite ${state.players.map(p => p.gameWins).join('–')}` : `Smazzata ${state.rounds.length + 1}`,
    summary: state => state.players.map(p => ({ name: p.name, score: p.currentPartitionScore })),
    render(root, state) {
      const series = R.winsNeeded(state) > 1;
      CardTable.screen(root, {
        id: 'ciccopaolo', state, title: 'Ciccopaolo', subtitle: `${state.matchFormat}, si arriva a ${state.targetScore}`,
        score: p => p.currentPartitionScore, note: series ? p => `Partite vinte ${p.gameWins}` : null,
        points, extras, open, end,
        reset: game => { game.rounds = []; game.completedGamesRounds = []; game.players.forEach(p => { p.gameWins = 0; p.currentPartitionScore = 0; }); }
      });
    }
  };
}

if (typeof module !== 'undefined') module.exports = { CiccopaoloRules };
