// Briscola: two players, 120 card points per hand, more than 60 wins it, 60-60 counts for nobody.
const BriscolaRules = {
    TOTAL: 120,
    // Points of the other side, or null when the input is not a whole number from 0 to 120
    other(points) {
        return Number.isInteger(points) && points >= 0 && points <= this.TOTAL ? this.TOTAL - points : null;
    },
    winnerId(cardScores, players) {
        const win = players.find(p => (cardScores[p.id] || 0) > this.TOTAL / 2);
        return win ? win.id : null;
    },
    scores(players, first) {
        return { [players[0].id]: first, [players[1].id]: this.TOTAL - first };
    },
    // Rebuilds hand numbers and hands won from the rounds, after any change
    recount(game) {
        game.players.forEach(p => { p.gameWins = 0; });
        game.rounds.forEach((r, i) => {
            r.roundNumber = i + 1;
            const w = game.players.find(p => p.id === r.winnerId);
            if (w) w.gameWins++;
        });
        return game;
    },
    matchWinner(game) {
        return game.players.find(p => p.gameWins >= game.targetWins) || null;
    },
    leader(game) {
        const [a, b] = game.players;
        return a.gameWins === b.gameWins ? null : (a.gameWins > b.gameWins ? a : b);
    },
    // Rows for the end of game screen, best first
    ranking(game, winner) {
        return [...game.players].sort((a, b) => b.gameWins - a.gameWins)
            .map(p => ({ name: p.name, score: p.gameWins === 1 ? '1 mano' : `${p.gameWins} mani`, win: !!winner && p.id === winner.id }));
    }
};

if (typeof module !== 'undefined') module.exports = { BriscolaRules };

if (typeof Games !== 'undefined') {
    const R = BriscolaRules;
    const FORMATS = { 1: 'Singola', 2: 'Al meglio di 3', 3: 'Al meglio di 5' };

    const finish = (winner, note) => {
        const g = Store.state.briscolaGame;
        App.finish('briscola', { winner: winner?.name, rows: R.ranking(g, winner), note });
    };
    // One path for every change to the hands: save with undo, then end the match if it is decided
    const change = (message, fn) => {
        App.commit('briscola', message, g => { fn(g); R.recount(g); });
        const g = Store.state.briscolaGame, w = R.matchWinner(g);
        if (w) finish(w, FORMATS[g.targetWins] || '');
    };

    const entry = roundId => {
        const game = Store.state.briscolaGame, [p1, p2] = game.players;
        const index = game.rounds.findIndex(r => r.id === roundId), old = game.rounds[index];
        const number = old ? index + 1 : game.rounds.length + 1;
        let a = old ? (old.cardScores[p1.id] || 0) : 60; // null while the field is empty or wrong
        const names = [esc(p1.name), esc(p2.name)];

        const side = i => `<div class="briscola-side">
            <label class="t-title clip" for="briscola-in-${i}">${names[i]}</label>
            <input class="field briscola-num" id="briscola-in-${i}" data-in="${i}" inputmode="numeric" autocomplete="off" maxlength="3">
            <div class="briscola-nudge">
                <button type="button" class="btn" data-nudge="-1" data-side="${i}" aria-label="Togli un punto a ${names[i]}">−</button>
                <button type="button" class="btn" data-nudge="1" data-side="${i}" aria-label="Aggiungi un punto a ${names[i]}">+</button>
            </div></div>`;

        const s = UI.sheet({
            title: `Mano ${number}`,
            render: () => ({
                body: `<div class="grid-2">${side(0)}${side(1)}</div>
                    <p class="briscola-result" data-live="result" role="status"></p>
                    <input type="range" class="briscola-range" min="0" max="120" step="1" aria-label="Punti di ${names[0]}">
                    <button type="button" class="btn btn-block" data-preset="60">Pareggio 60–60</button>
                    <div class="grid-2">
                        <button type="button" class="btn briscola-preset" data-preset="120"><span class="clip">Tutto a ${names[0]}</span></button>
                        <button type="button" class="btn briscola-preset" data-preset="0"><span class="clip">Tutto a ${names[1]}</span></button>
                    </div>`,
                foot: '<button type="button" class="btn btn-primary" data-save>Salva mano</button>'
            })
        });
        const inputs = [...s.root.querySelectorAll('[data-in]')], range = s.root.querySelector('.briscola-range');

        // Updates everything that depends on the value, leaving alone the field being typed in
        const sync = typing => {
            inputs.forEach((el, i) => { if (el !== typing) el.value = a === null ? '' : (i ? 120 - a : a); });
            if (a !== null && range !== typing) range.value = a;
            const res = s.root.querySelector('[data-live="result"]');
            const w = a === null ? null : (a > 60 ? p1 : a < 60 ? p2 : null);
            res.textContent = a === null ? 'Scrivi un numero da 0 a 120' : w ? `Mano a ${w.name}` : 'Pareggio, la mano non va a nessuno';
            res.classList.toggle('briscola-won', !!w);
            s.root.querySelector('[data-save]').disabled = a === null;
        };

        inputs.forEach((el, i) => {
            el.addEventListener('focus', () => el.select());
            el.addEventListener('input', () => {
                el.value = el.value.replace(/\D/g, '');
                const v = el.value === '' ? null : Number(el.value), o = R.other(v);
                a = o === null ? null : (i ? o : v);
                sync(el);
            });
            el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
        });
        range.addEventListener('input', () => { a = Number(range.value); sync(range); });
        UI.on(s.root, '[data-nudge]', b => {
            const i = Number(b.dataset.side), mine = a === null ? 60 : (i ? 120 - a : a);
            const next = Math.min(120, Math.max(0, mine + Number(b.dataset.nudge)));
            a = i ? 120 - next : next;
            haptic(); sync();
        });
        UI.on(s.root, '[data-preset]', b => { a = Number(b.dataset.preset); haptic(); sync(); });
        UI.on(s.root, '[data-save]', () => {
            if (a === null) return;
            UI.closeSheet(true);
            change(old ? 'Mano modificata' : 'Mano salvata', g => {
                const cardScores = R.scores([p1, p2], a), winnerId = R.winnerId(cardScores, g.players);
                const round = old && g.rounds.find(r => r.id === roundId);
                if (round) Object.assign(round, { cardScores, winnerId });
                else g.rounds.push({ id: generateUUID(), roundNumber: g.rounds.length + 1, cardScores, winnerId });
            });
        });
        sync();
    };

    const outcome = (game, r) => {
        const w = game.players.find(p => p.id === r.winnerId);
        return w ? `Vinta da ${w.name}` : 'Pareggio';
    };

    const detail = roundId => {
        const game = Store.state.briscolaGame, i = game.rounds.findIndex(r => r.id === roundId), r = game.rounds[i];
        const s = UI.sheet({
            title: `Mano ${i + 1}`,
            render: () => ({
                body: `<div class="card"><p class="muted">${esc(outcome(game, r))}</p>${game.players.map(p => `<div class="row"><span class="clip">${esc(p.name)}</span><span class="t-metric-sm">${r.cardScores[p.id] || 0}</span></div>`).join('')}</div>`,
                foot: '<div class="grid-2"><button type="button" class="btn btn-danger" data-delete>Elimina</button><button type="button" class="btn" data-change>Modifica</button></div>'
            })
        });
        UI.on(s.root, '[data-change]', () => entry(roundId));
        UI.on(s.root, '[data-delete]', () => { UI.closeSheet(true); change('Mano eliminata', g => { g.rounds = g.rounds.filter(x => x.id !== roundId); }); });
    };

    Games.briscola = {
        title: 'Briscola',
        players: '2 giocatori',
        stateKey: 'briscolaGame',
        setup: {
            min: 2, max: 2,
            options: [{ key: 'format', label: 'Formato', choices: [[1, 'Singola'], [2, 'Al meglio di 3'], [3, 'Al meglio di 5']], value: 2 }]
        },

        start(cfg) {
            return {
                id: generateUUID(), date: new Date().toISOString(), targetWins: cfg.options.format,
                players: cfg.players.map(p => ({ id: p.id, name: p.name, gameWins: 0 })), rounds: [], isActive: true
            };
        },

        status: s => `Mano ${s.rounds.length + 1}`,
        summary: s => s.players.map(p => ({ name: p.name, score: p.gameWins })),

        render(root, game) {
            const lead = R.leader(game), need = game.targetWins, n = game.rounds.length;
            const pips = wins => Array.from({ length: need }, (_, i) => `<i class="briscola-pip ${i < wins ? 'is-won' : ''}"></i>`).join('');
            const scores = p => `<span class="briscola-pair">${game.players.map(x => `<span class="${p.winnerId === x.id ? 'briscola-strong' : 'muted'}">${p.cardScores[x.id] || 0}</span>`).join('<span class="muted">–</span>')}</span>`;

            root.innerHTML = `<div class="grid-2">${game.players.map(p => `<section class="card briscola-score ${lead === p ? 'aura-mint' : ''}">
                    <h2 class="t-title clip">${esc(p.name)}</h2>
                    <p><span class="briscola-wins">${p.gameWins}</span> <span class="muted">di ${need}</span></p>
                    <span class="briscola-pips" aria-hidden="true">${pips(p.gameWins)}</span>
                </section>`).join('')}</div>
                ${n ? `<section class="card"><div class="row"><h2 class="t-title">Mani</h2><span class="muted t-small clip">${game.players.map(p => esc(p.name)).join(' – ')}</span></div>
                    <div class="list">${[...game.rounds].reverse().map(r => `<button type="button" class="list-row" data-round="${esc(r.id)}">
                        <span class="grow"><strong>Mano ${r.roundNumber}</strong><br><span class="muted t-small">${esc(outcome(game, r))}</span></span>${scores(r)}</button>`).join('')}</div></section>`
                : '<p class="card empty">Nessuna mano. Contate i punti delle carte e segnateli qui.</p>'}
                <div class="action-bar"><div><button type="button" class="btn btn-primary" data-add>Segna mano ${n + 1}</button></div></div>`;

            App.header(root, {
                title: 'Briscola',
                subtitle: need === 1 ? 'Partita singola' : `${FORMATS[need] || 'Partita'}, si vince a ${need} mani`,
                items: App.menu('briscola', {
                    extra: [{ label: 'Inverti i giocatori', run: () => App.commit('briscola', 'Giocatori invertiti', g => { g.players.reverse(); }) }],
                    reset: g => { g.rounds = []; R.recount(g); },
                    end: () => {
                        App.undoData = null; // otherwise "Annulla e correggi" would also undo the last hand
                        finish(R.leader(Store.state.briscolaGame), 'Terminata in anticipo');
                    }
                })
            });
            UI.on(root, '[data-add]', () => entry());
            UI.on(root, '[data-round]', b => detail(b.dataset.round));
        }
    };
}
