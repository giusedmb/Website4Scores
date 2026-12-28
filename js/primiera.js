/* Shared by Scopa and Ciccopaolo: Primiera rules, common round scoring, round entry, game screen.
   Nothing here touches the DOM at load time, so the rules can be required by the tests. */

const Primiera = {
  SUITS: [['denari', 'Denari'], ['coppe', 'Coppe'], ['spade', 'Spade'], ['bastoni', 'Bastoni']],
  // Ordered by value: [key, short label, points, saved integer]
  RANKS: [['7', '7', 21, 7], ['6', '6', 18, 6], ['asso', 'Asso', 16, 1], ['5', '5', 15, 5], ['4', '4', 14, 4],
    ['3', '3', 13, 3], ['2', '2', 12, 2], ['fante', 'Fante', 10, 8], ['cavallo', 'Cav.', 10, 9], ['re', 'Re', 10, 10]],

  score(sel = {}) { return Object.values(sel).reduce((t, k) => t + (this.RANKS.find(r => r[0] === k)?.[2] || 0), 0); },
  /* Unique highest total wins, a tie or no cards gives null. */
  winner(ids, sels) {
    const scores = ids.map(id => this.score(sels[id])), max = Math.max(...scores);
    return max > 0 && scores.filter(s => s === max).length === 1 ? ids[scores.indexOf(max)] : null;
  },
  /* Draft cards {pid: {denari: 'asso'}} from saved details {pid: {Denari: 1}}. Without details the settebello is prefilled. */
  load(ids, details, settebelloId) {
    const sels = Object.fromEntries(ids.map(id => [id, {}]));
    if (!details) { if (sels[settebelloId]) sels[settebelloId].denari = '7'; return sels; }
    for (const id of ids) for (const [suit, v] of Object.entries(details[id] || {})) {
      const rank = this.RANKS.find(r => r[3] === Number(v) || r[0] === String(v));
      if (rank) sels[id][suit.toLowerCase()] = rank[0];
    }
    return sels;
  },
  /* Saved format, unchanged from the old version and compatible with the iOS app. */
  save(sels) {
    const out = {};
    for (const [id, sel] of Object.entries(sels)) {
      const cards = Object.entries(sel).map(([suit, k]) => [suit[0].toUpperCase() + suit.slice(1), this.RANKS.find(r => r[0] === k)[3]]);
      if (cards.length) out[id] = Object.fromEntries(cards);
    }
    return Object.keys(out).length ? out : null;
  }
};

const CardTable = {
  CATEGORIES: [['carte', 'Carte'], ['denari', 'Denari'], ['primiera', 'Primiera'], ['settebello', 'Settebello']],

  /* One point for each of the four categories, plus the scope. */
  basePoints(round, pid) {
    return this.CATEGORIES.filter(([k]) => round[`${k}WinnerId`] === pid).length + (Number(round.scopeScores?.[pid]) || 0);
  },
  totals(players, rounds, points) { return players.map(p => rounds.reduce((t, r) => t + points(r, p.id), 0)); },
  /* The only player with the highest value, or null. */
  leader(players, value) {
    const max = Math.max(...players.map(value)), top = players.filter(p => value(p) === max);
    return top.length === 1 ? top[0] : null;
  },
  upsert(rounds, round) {
    const i = rounds.findIndex(r => r.id === round.id);
    if (i >= 0) rounds[i] = round; else rounds.push(round);
  },
  removeRound(rounds, id) {
    const i = rounds.findIndex(r => r.id === id);
    if (i >= 0) rounds.splice(i, 1);
    rounds.forEach((r, n) => r.roundNumber = n + 1);
  },

  /* "carte, denari, scope 2" */
  words(round, pid, extras = []) {
    const out = this.CATEGORIES.filter(([k]) => round[`${k}WinnerId`] === pid).map(([, l]) => l.toLowerCase());
    const scope = Number(round.scopeScores?.[pid]) || 0;
    if (scope) out.push(`scope ${scope}`);
    return [...out, ...extras].join(', ');
  },

  playerName: p => `<span class="clip">${esc(p.name)}</span>`,

  /* Game screen. score(p) current points, note(p) optional line under them, extras(round, pid) words, open(round) */
  screen(root, { id, state, title, subtitle, score, note, banner = '', extras, points, open, reset, end }) {
    const players = state.players, lead = this.leader(players, score), target = state.targetScore;
    const cards = players.map(p => {
      const s = score(p), left = target - s;
      return `<article class="card score-card scopa-score ${lead === p && s > 0 ? 'aura-mint' : ''}">
        <h2 class="t-title clip">${esc(p.name)}</h2><span class="t-metric">${s}</span>
        <div class="track"><i style="width:${Math.min(100, s / target * 100)}%"></i></div>
        <span class="t-small muted">${left > 0 ? `${left === 1 ? 'Manca' : 'Mancano'} ${left}` : 'Traguardo raggiunto'}</span>
        ${note ? `<span class="t-small muted">${note(p)}</span>` : ''}</article>`;
    }).join('');
    const tied = !lead && Math.max(...players.map(score)) >= target;
    const rounds = [...state.rounds].reverse().map(r => `<button type="button" class="list-row" data-round="${esc(r.id)}">
        <span class="grow scopa-round"><strong>Smazzata ${r.roundNumber}</strong>${players.map(p => `<span class="t-small scopa-who"><b class="scopa-pts ${tone(points(r, p.id))}">${signed(points(r, p.id))}</b><span class="clip">${esc(p.name)}</span></span>${this.words(r, p.id, extras(r, p.id)) ? `<span class="t-small muted scopa-words">${this.words(r, p.id, extras(r, p.id))}</span>` : ''}`).join('')}</span>${icon('next')}</button>`).join('');
    root.innerHTML = `<div class="${players.length > 2 ? 'grid-3 scopa-three' : 'grid-2'}">${cards}</div>
      ${banner ? `<p class="t-small muted">${banner}</p>` : ''}${tied ? '<p class="t-small muted">Parità oltre il traguardo, si continua.</p>' : ''}
      <section class="card ${rounds ? 'list scopa-rounds' : ''}">${rounds || '<p class="empty">Le smazzate giocate compaiono qui.</p>'}</section>
      <div class="action-bar"><div><button type="button" class="btn btn-primary" data-add>Segna smazzata ${state.rounds.length + 1}</button></div></div>`;
    App.header(root, {
      title, subtitle, items: App.menu(id, {
        reset, end,
        extra: [{ label: 'Inverti i giocatori', run: () => App.commit(id, 'Giocatori invertiti', s => { s.players.reverse(); }) }]
      })
    });
    UI.on(root, '[data-add]', () => { haptic(); open(null); });
    UI.on(root, '[data-round]', b => this.detail({ state, round: state.rounds.find(r => String(r.id) === b.dataset.round), id, points, extras, open }));
  },

  detail({ id, state, round, points, extras, open }) {
    const s = UI.sheet({
      title: `Smazzata ${round.roundNumber}`,
      render: () => ({
        body: `<div class="card list" style="gap:0">${state.players.map(p => `<div class="list-row"><span class="grow scopa-round"><strong class="clip">${esc(p.name)}</strong><span class="t-small muted">${this.words(round, p.id, extras(round, p.id)) || 'nessun punto'}</span></span><span class="t-metric-sm ${tone(points(round, p.id))}">${signed(points(round, p.id))}</span></div>`).join('')}</div>`,
        foot: '<button type="button" class="btn btn-primary" data-edit>Modifica</button><button type="button" class="btn btn-danger" data-remove>Elimina</button>'
      })
    });
    UI.on(s.root, '[data-edit]', () => open(round));
    UI.on(s.root, '[data-remove]', () => {
      UI.closeSheet(true);
      App.commit(id, 'Smazzata eliminata', game => {
        this.removeRound(game.rounds, round.id);
        const sums = this.totals(game.players, game.rounds, points);
        game.players.forEach((p, i) => p[id === 'scopa' ? 'currentScore' : 'currentPartitionScore'] = sums[i]);
      });
    });
  },

  /* Round entry. Two views in one sheet: the round and the Primiera calculator.
     extra = { load(draft, round), has(draft), body(draft, players), step(draft, key, pid, by), fields(draft) } */
  roundSheet({ state, round, extra, points, save }) {
    const players = state.players, ids = players.map(p => p.id), title = round ? `Modifica smazzata ${round.roundNumber}` : `Smazzata ${state.rounds.length + 1}`;
    const d = { win: Object.fromEntries(this.CATEGORIES.map(([k]) => [k, round?.[`${k}WinnerId`] || null])), scope: {}, details: round?.primieraDetails || null };
    ids.forEach(p => d.scope[p] = Number(round?.scopeScores?.[p]) || 0);
    extra.load(d, round);
    let more = extra.has(d), calc = null;
    const build = () => ({
      ...round, id: round?.id || uuid(), roundNumber: round?.roundNumber || state.rounds.length + 1,
      ...Object.fromEntries(this.CATEGORIES.map(([k]) => [`${k}WinnerId`, d.win[k]])),
      scopeScores: { ...d.scope }, ...extra.fields(d), primieraDetails: d.details
    });

    const roundView = () => {
      const two = players.length === 2;
      const options = players.map(p => [p.id, this.playerName(p)]);
      options.splice(two ? 1 : options.length, 0, ['none', 'Nessuno']);
      const lines = this.CATEGORIES.map(([k, label]) => `<div class="scopa-line ${two ? '' : 'scopa-stacked'}">${k === 'primiera'
        ? `<button type="button" class="scopa-label scopa-calc" data-calc><span>${label}</span><span class="t-small">Calcola</span></button>`
        : `<span class="scopa-label">${label}</span>`}${UI.seg(k, options, d.win[k] || 'none')}</div>`).join('');
      const scope = players.map(p => `<div class="row"><span class="clip">Scope ${esc(p.name)}</span>${UI.stepper(`scope|${p.id}`, d.scope[p.id], `una scopa a ${p.name}`)}</div>`).join('');
      const live = build();
      return {
        body: `${lines}<div class="scopa-scope">${scope}</div><button type="button" class="btn btn-block" data-more aria-expanded="${more}">Altri punti</button>${more ? extra.body(d, players) : ''}`,
        foot: `<div class="scopa-live" aria-live="polite">${players.map(p => `<span><span class="clip t-small muted">${esc(p.name)}</span><strong class="t-metric-sm ${tone(points(live, p.id))}">${signed(points(live, p.id))}</strong></span>`).join('')}</div><button type="button" class="btn btn-primary" data-save>${round ? 'Salva modifiche' : 'Salva smazzata'}</button>`
      };
    };

    const calcView = () => {
      const winner = Primiera.winner(ids, calc.sels), name = players.find(p => p.id === winner)?.name;
      const tabs = players.map(p => `<button type="button" class="scopa-tab" data-who="${esc(p.id)}" aria-pressed="${calc.who === p.id}">${this.playerName(p)}<strong class="t-metric-sm">${Primiera.score(calc.sels[p.id])}</strong></button>`).join('');
      const suits = Primiera.SUITS.map(([suit, label]) => `<div class="scopa-suit" role="group" aria-label="${label}"><h3 class="t-title">${label}</h3><div class="scopa-ranks">${Primiera.RANKS.map(([k, short, pts]) => {
        const owner = players.find(p => calc.sels[p.id][suit] === k);
        return `<button type="button" data-card="${suit}|${k}" aria-label="${short} di ${label}, ${pts} punti" aria-pressed="${owner?.id === calc.who}" ${owner && owner.id !== calc.who ? 'disabled' : ''}><span>${short}</span><span>${pts}</span></button>`;
      }).join('')}</div></div>`).join('');
      return {
        body: `<div><button type="button" class="btn-link" data-leave>${icon('back')}Indietro</button></div><div class="scopa-tabs">${tabs}</div><p class="t-small muted">La carta più alta di ogni seme.</p>${suits}`,
        foot: `<p class="scopa-result" aria-live="polite">${winner ? `Primiera a ${esc(name)}` : 'Primiera a nessuno'}</p><button type="button" class="btn btn-primary" data-use>Usa</button>`
      };
    };

    const s = UI.sheet({ title, render: () => calc ? calcView() : roundView() });
    s.root.classList.add('scopa-sheet');
    const on = (sel, fn) => UI.on(s.root, sel, el => { haptic(); fn(el); });
    on('[data-seg]', el => { d.win[el.dataset.seg] = el.dataset.val === 'none' ? null : el.dataset.val; s.update(); });
    on('[data-step]', el => {
      const [key, pid] = el.dataset.step.split('|'), by = Number(el.dataset.by);
      if (key === 'scope') d.scope[pid] = Math.max(0, d.scope[pid] + by); else extra.step(d, key, pid, by);
      s.update();
    });
    on('[data-more]', () => { more = !more; s.update(); });
    on('[data-calc]', () => { calc = { who: ids[0], sels: Primiera.load(ids, d.details, d.win.settebello) }; s.update({ top: true, title: 'Calcola primiera' }); });
    on('[data-leave]', () => { calc = null; s.update({ top: true, title }); });
    on('[data-who]', el => { calc.who = ids.find(p => String(p) === el.dataset.who); s.update(); });
    on('[data-card]', el => {
      const [suit, k] = el.dataset.card.split('|'), sel = calc.sels[calc.who];
      if (sel[suit] === k) delete sel[suit]; else sel[suit] = k;
      s.update();
    });
    on('[data-use]', () => { d.win.primiera = Primiera.winner(ids, calc.sels); d.details = Primiera.save(calc.sels); calc = null; s.update({ top: true, title }); });
    on('[data-save]', () => { const built = build(); UI.closeSheet(true); save(built); });
  }
};

if (typeof module !== 'undefined') module.exports = { Primiera, CardTable };
