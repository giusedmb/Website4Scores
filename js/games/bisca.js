// Bisca: everyone starts with the same lives, the last one standing wins.
// `out` (order of elimination) is optional: games saved by the old version do not have it.
const BiscaRules = {
    alive: game => game.players.filter(p => p.lives > 0),
    lose(game, id) {
        const p = game.players.find(x => x.id === id);
        if (!p || p.lives <= 0) return;
        p.lives--;
        if (p.lives === 0) p.out = 1 + Math.max(0, ...game.players.map(x => x.out || 0));
    },
    // Lives have no upper limit
    gain(game, id) {
        const p = game.players.find(x => x.id === id);
        if (p && p.lives > 0) p.lives++;
    },
    // Who can give a life: at least 2, so the gift does not knock them out
    donors: (game, id) => game.players.filter(p => p.id !== id && p.lives > 1),
    revive(game, id, donorId) {
        const p = game.players.find(x => x.id === id), d = this.donors(game, id).find(x => x.id === donorId);
        if (!p || p.lives > 0 || !d) return false;
        d.lives--;
        p.lives = 1;
        delete p.out;
        return true;
    },
    reset(game) {
        game.players.forEach(p => { p.lives = game.maxLives; delete p.out; });
    },
    winner(game) {
        const alive = this.alive(game);
        return alive.length === 1 && game.players.length > 1 ? alive[0] : null;
    },
    // Alive by lives, then eliminated from the last one out to the first
    standings: game => [...game.players].sort((a, b) => Math.max(b.lives, 0) - Math.max(a.lives, 0) || (b.out || 0) - (a.out || 0)),
    // Player with strictly the most lives, or null on a tie
    leader(game) {
        const [a, b] = this.standings(game);
        return a && a.lives > 0 && (!b || a.lives > b.lives) ? a : null;
    }
};

if (typeof module !== 'undefined') module.exports = { BiscaRules };

if (typeof Games !== 'undefined') {
    const R = BiscaRules;
    const lives = n => n === 1 ? '1 vita' : `${n} vite`;

    const finish = (winner, note = '') => {
        const g = Store.state.biscaGame;
        App.finish('bisca', {
            winner: winner?.name, note,
            rows: R.standings(g).map(p => ({ name: p.name, score: p.lives > 0 ? lives(p.lives) : 'Fuori', win: p === winner }))
        });
    };

    const lose = id => {
        const p = Store.state.biscaGame.players.find(x => x.id === id);
        App.commit('bisca', p.lives === 1 ? `${p.name} è fuori` : `${p.name}: −1 vita`, g => R.lose(g, id));
        const w = R.winner(Store.state.biscaGame);
        if (w) finish(w);
    };

    const comeBack = id => {
        const game = Store.state.biscaGame, p = game.players.find(x => x.id === id), donors = R.donors(game, id);
        if (!donors.length) return UI.toast('Nessuno ha almeno 2 vite da donare');
        const s = UI.sheet({
            title: `Rientra ${p.name}`,
            render: () => ({
                body: `<p class="muted">Chi dona una vita?</p><div class="card list" style="gap:0">${donors.map(d => `<button type="button" class="list-row" data-donor="${esc(d.id)}"><span class="clip">${esc(d.name)}</span><span class="bisca-gift">${d.lives} → ${d.lives - 1}</span></button>`).join('')}</div>`
            })
        });
        UI.on(s.root, '[data-donor]', b => {
            const donor = donors.find(d => d.id === b.dataset.donor);
            UI.closeSheet(true);
            App.commit('bisca', `${donor.name} dona una vita a ${p.name}`, g => R.revive(g, id, donor.id));
        });
    };

    Games.bisca = {
        title: 'Bisca',
        players: 'Da 2 giocatori',
        stateKey: 'biscaGame',
        setup: { min: 2, max: Infinity, target: { label: 'Vite di partenza', presets: [3, 5, 7, 10], value: 5, min: 1, max: 99 } },

        start(cfg) {
            return {
                id: generateUUID(), maxLives: cfg.target,
                players: cfg.players.map(p => ({ id: p.id, name: p.name, lives: cfg.target })), isActive: true
            };
        },

        status: s => `${R.alive(s).length} in gioco`,
        summary: s => R.standings(s).map(p => ({ name: p.name, score: p.lives })),

        render(root, game) {
            const lead = R.leader(game);
            // Marks only while they stay readable, the number is always there
            const marks = p => {
                const total = Math.max(game.maxLives, p.lives);
                return total > 15 ? '' : `<span class="bisca-marks" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < p.lives ? 'is-on' : ''}"></i>`).join('')}</span>`;
            };
            // Seating order, so the buttons never move under the finger
            root.innerHTML = `<div class="bisca-list">${game.players.map(p => {
                const name = esc(p.name), isOut = p.lives <= 0;
                return `<article class="card bisca-row ${isOut ? 'bisca-out' : p === lead ? 'aura-mint' : ''}">
                    <div class="bisca-who"><h2 class="clip">${name}</h2>${isOut ? '<span class="muted t-small">Fuori</span>' : marks(p)}</div>
                    ${isOut ? `<button type="button" class="btn" data-back-in="${esc(p.id)}">Rientra</button>`
                    : `<span class="bisca-count ${p.lives === 1 ? 'bisca-last' : ''}" aria-label="${lives(p.lives)}">${p.lives}</span>
                       <button type="button" class="bisca-plus" data-gain="${esc(p.id)}" aria-label="Aggiungi una vita a ${name}">+</button>
                       <button type="button" class="bisca-minus" data-lose="${esc(p.id)}" aria-label="Togli una vita a ${name}">−</button>`}
                </article>`;
            }).join('')}</div>`;

            App.header(root, {
                title: 'Bisca',
                subtitle: `${R.alive(game).length} in gioco su ${game.players.length}, partenza da ${lives(game.maxLives)}`,
                items: App.menu('bisca', {
                    reset: g => R.reset(g),
                    end: () => {
                        App.undoData = null; // otherwise "Annulla e correggi" would also undo the last change
                        finish(R.leader(Store.state.biscaGame), 'Terminata in anticipo');
                    }
                })
            });
            UI.on(root, '[data-lose]', b => lose(b.dataset.lose));
            UI.on(root, '[data-gain]', b => {
                const p = game.players.find(x => x.id === b.dataset.gain);
                App.commit('bisca', `${p.name}: +1 vita`, g => R.gain(g, p.id));
            });
            UI.on(root, '[data-back-in]', b => comeBack(b.dataset.backIn));
        }
    };
}
