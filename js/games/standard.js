/* Punti liberi: points per round, optional round winner and note. */
const StandardRules = {
    totals(game) {
        const t = {};
        game.participantIds.forEach(id => { t[id] = game.rounds.reduce((s, r) => s + (r.scores[id] || 0), 0); });
        return t;
    },
    // Rounds won first, then points (fewest first when game.lowWins; saves without it mean most points)
    ranking(game) {
        const totals = this.totals(game), dir = game.lowWins ? 1 : -1;
        return game.participantIds
            .map(id => ({ id, total: totals[id], wins: game.rounds.filter(r => r.winnerId === id).length }))
            .sort((a, b) => b.wins - a.wins || (a.total - b.total) * dir);
    },
    winner(game) {
        const [a, b] = this.ranking(game);
        return b && a.wins === b.wins && a.total === b.total ? null : a;
    },
    // Suggested round winner: the best score of the hand (old rule: highest, only if above zero)
    autoWinner(ids, scores, lowWins) {
        const values = ids.map(id => scores[id] || 0);
        const best = lowWins ? Math.min(...values) : Math.max(...values);
        if (lowWins ? values.every(v => v === best) : best <= 0) return null;
        return ids.find(id => (scores[id] || 0) === best);
    }
};

if (typeof module !== 'undefined') module.exports = { StandardRules };

if (typeof Games !== 'undefined') Games.standard = (() => {
    const ID = 'standard';
    const R = StandardRules;
    const state = () => Store.state.currentGame;
    const name = id => Store.getPlayerName(id);
    const winsLabel = n => n === 1 ? '1 mano vinta' : `${n} mani vinte`;
    // With fewest points winning, green and red would read the wrong way round
    const color = n => state().lowWins ? '' : tone(n);
    const parse = s => parseInt(String(s).replace('−', '-'), 10) || 0;

    function end() {
        const game = state(), winner = R.winner(game), ranking = R.ranking(game);
        const anyWins = ranking.some(r => r.wins);
        App.finish(ID, {
            winner: winner ? name(winner.id) : null,
            rows: ranking.map(r => ({ name: name(r.id), score: anyWins ? `${plain(r.total)} · ${winsLabel(r.wins)}` : plain(r.total), win: r.id === winner?.id }))
        });
    }

    function entry(index = null) {
        const game = state(), ids = game.participantIds, old = index === null ? null : game.rounds[index];
        const totals = R.totals(game);
        // Old saves can hold points entered but not yet confirmed: start from those
        const start = old ? old.scores : game.activeScores || {};
        const values = Object.fromEntries(ids.map(id => [id, start[id] ? plain(start[id]) : '']));
        // undefined = follow the best score, null = nobody
        let winner = old ? old.winnerId || null : undefined, note = old?.note || '', open = !!old?.note;
        const scores = () => Object.fromEntries(ids.map(id => [id, parse(values[id])]));
        const chosen = () => winner === undefined ? R.autoWinner(ids, scores(), game.lowWins) : winner;
        const total = id => totals[id] - (old ? old.scores[id] || 0 : 0) + parse(values[id]);
        const winnerLabel = () => chosen() ? `Vince la mano: ${name(chosen())}` : 'Nessun vincitore della mano';

        const sheet = UI.sheet({
            title: old ? `Modifica mano ${old.roundNumber}` : `Mano ${game.rounds.length + 1}`,
            render: () => ({
                body: `<div class="card list" style="gap:0">${ids.map(id => `<div class="list-row"><span class="grow"><strong class="t-title clip scala-name">${esc(name(id))}</strong><span class="muted t-small">Totale <span data-live="${id}">${plain(total(id))}</span></span></span>
                    <button type="button" class="btn scala-sign" data-sign="${id}" aria-label="Cambia segno per ${esc(name(id))}">±</button>
                    <input class="field field-num" data-score="${id}" inputmode="numeric" autocomplete="off" placeholder="0" aria-label="Punti di ${esc(name(id))}" value="${esc(values[id])}"></div>`).join('')}</div>
                    ${open ? `<div class="card"><h3 class="t-title">Chi vince la mano</h3><div class="grid-2">${[...ids, ''].map(id => `<button type="button" class="btn scala-toggle" data-winner="${esc(id)}" aria-pressed="${(chosen() || '') === id}"><span class="clip">${id ? esc(name(id)) : 'Nessuno'}</span></button>`).join('')}</div>
                    <input class="field" data-note aria-label="Nota" placeholder="Nota (facoltativa)" maxlength="80" autocomplete="off" value="${esc(note)}"></div>`
                        : `<button type="button" class="btn" data-more><span data-winlabel class="clip">${esc(winnerLabel())}</span><span class="muted t-small">Cambia o annota</span></button>`}`,
                foot: '<button type="button" class="btn btn-primary" data-save>Salva mano</button>'
            })
        });
        const root = sheet.root;
        const sync = id => {
            root.querySelector(`[data-live="${id}"]`).textContent = plain(total(id));
            const label = root.querySelector('[data-winlabel]');
            if (label) label.textContent = winnerLabel();
            root.querySelectorAll('[data-winner]').forEach(b => b.setAttribute('aria-pressed', (chosen() || '') === b.dataset.winner));
        };
        root.addEventListener('input', e => {
            const el = e.target;
            if (el.matches('[data-score]')) {
                const neg = /^\s*[-−]/.test(el.value), digits = el.value.replace(/\D/g, '').slice(0, 5);
                el.value = values[el.dataset.score] = (neg ? '−' : '') + digits;
                sync(el.dataset.score);
            } else if (el.matches('[data-note]')) note = el.value;
        });
        root.addEventListener('focusin', e => { if (e.target.matches('[data-score]') && e.target.value !== '−') e.target.select(); });
        // Keeps the keyboard open while tapping ±
        root.addEventListener('pointerdown', e => { if (e.target.closest('[data-sign]')) e.preventDefault(); });
        UI.on(root, '[data-sign]', b => {
            const id = b.dataset.sign, input = root.querySelector(`[data-score="${id}"]`);
            values[id] = values[id].startsWith('−') ? values[id].slice(1) : `−${values[id]}`;
            input.value = values[id]; haptic(); sync(id);
            input.focus({ preventScroll: true });
            input.setSelectionRange(input.value.length, input.value.length);
        });
        UI.on(root, '[data-more]', () => { open = true; sheet.update(); });
        UI.on(root, '[data-winner]', b => { winner = b.dataset.winner || null; haptic(); sheet.update(); });
        UI.on(root, '[data-save]', () => {
            const round = {
                id: old?.id || uuid(), roundNumber: old?.roundNumber || game.rounds.length + 1,
                scores: scores(), winnerId: chosen() || null, note: note.trim() || null
            };
            UI.closeSheet(true);
            App.commit(ID, old ? 'Mano corretta' : 'Mano salvata', g => {
                if (old) g.rounds[index] = round;
                else { g.rounds.push(round); g.activeScores = Object.fromEntries(g.participantIds.map(id => [id, 0])); g.activeRoundWinnerId = null; }
            });
        });
    }

    function detail(index) {
        const game = state(), round = game.rounds[index];
        const sheet = UI.sheet({
            title: `Mano ${round.roundNumber}`,
            render: () => ({
                body: `<div class="card list" style="gap:0">${game.participantIds.map(id => `<div class="list-row"><span class="grow clip">${esc(name(id))}</span><strong>${round.winnerId === id ? '<span class="pill pill-mint">Vince</span> ' : ''}<span class="${color(round.scores[id] || 0)}">${signed(round.scores[id] || 0)}</span></strong></div>`).join('')}</div>${round.note ? `<p class="muted">${esc(round.note)}</p>` : ''}`,
                foot: '<div class="grid-2"><button type="button" class="btn" data-edit>Modifica</button><button type="button" class="btn btn-danger" data-remove>Elimina</button></div>'
            })
        });
        UI.on(sheet.root, '[data-edit]', () => entry(index));
        UI.on(sheet.root, '[data-remove]', () => {
            UI.closeSheet(true);
            App.commit(ID, 'Mano eliminata', g => { g.rounds.splice(index, 1); g.rounds.forEach((r, i) => { r.roundNumber = i + 1; }); });
        });
    }

    function render(root, game) {
        const ranking = R.ranking(game), leader = game.rounds.length ? R.winner(game) : null;
        const cards = ranking.map(r => `<div class="card scala-player ${r.id === leader?.id ? 'aura-mint' : ''}"><div class="row"><span class="grow"><strong class="t-title clip scala-name">${esc(name(r.id))}</strong><span class="t-small muted">${[r.id === leader?.id ? 'In testa' : '', winsLabel(r.wins)].filter(Boolean).join(' · ')}</span></span><span class="t-metric">${plain(r.total)}</span></div></div>`).join('');
        const rounds = game.rounds.map((r, i) => `<button type="button" class="list-row" data-round="${i}"><span class="grow"><strong>Mano ${r.roundNumber}</strong><span class="scala-scores t-small muted">${game.participantIds.map(id => `<span>${esc(name(id))} <span class="${color(r.scores[id] || 0)}">${signed(r.scores[id] || 0)}</span></span>`).join('')}</span>${r.note ? `<span class="scala-name t-small muted clip">${esc(r.note)}</span>` : ''}</span>${icon('next')}</button>`).reverse().join('');
        root.innerHTML = `${cards}
            <h2 class="t-title">Mani giocate</h2>
            ${rounds ? `<div class="card list" style="gap:0">${rounds}</div>` : '<p class="card empty">Segna la prima mano.</p>'}
            <div class="action-bar"><div><button type="button" class="btn btn-primary" data-new>Segna mano ${game.rounds.length + 1}</button></div></div>`;
        App.header(root, {
            title: 'Punti liberi', subtitle: game.lowWins ? 'Contano le mani vinte, poi chi ha meno punti' : 'Contano le mani vinte, poi chi ha più punti',
            items: App.menu(ID, {
                reset(g) { g.rounds = []; g.activeScores = Object.fromEntries(g.participantIds.map(id => [id, 0])); g.activeRoundWinnerId = null; },
                // "Annulla e correggi" must not also take back the last saved round
                end: () => { App.undoData = null; end(); }
            })
        });
        UI.on(root, '[data-new]', () => entry());
        UI.on(root, '[data-round]', b => detail(Number(b.dataset.round)));
    }

    return {
        title: 'Punti liberi',
        players: '2 o più giocatori',
        stateKey: 'currentGame',
        setup: { min: 2, max: 12, options: [{ key: 'wins', label: 'Vince chi ha', choices: [['more', 'Più punti'], ['less', 'Meno punti']], value: 'more' }] },
        start: cfg => ({
            id: uuid(), date: new Date().toISOString(), participantIds: cfg.players.map(p => p.id), rounds: [], isCompleted: false,
            activeScores: Object.fromEntries(cfg.players.map(p => [p.id, 0])), activeRoundWinnerId: null,
            ...(cfg.options?.wins === 'less' ? { lowWins: true } : {})
        }),
        render,
        status: s => `Mano ${s.rounds.length + 1}`,
        summary: s => R.ranking(s).map(r => ({ name: name(r.id), score: plain(r.total) }))
    };
})();
