/* Scala 40: lowest score wins, whoever reaches the target is out and may re-enter. */
const ScalaRules = {
    CLOSE_MARGIN: 20,
    points({ jolly = 0, aces = 0, figures = 0, rest = 0 }) {
        return jolly * 25 + aces * 11 + figures * 10 + rest;
    },

    // Rebuilds totals from the rounds. events: [{playerId, after}], a re-entry made after `after` rounds.
    // valid is false when someone who is out would have scored in a later round.
    replay(ids, rounds, events, target) {
        const totals = {}, out = {}, reentries = {}, kept = [];
        ids.forEach(id => { totals[id] = 0; out[id] = false; reentries[id] = 0; });
        let valid = true;
        for (let i = 0; i <= rounds.length; i++) {
            events.filter(e => e.after === i).forEach(e => {
                const score = this.reentryScore(ids, totals, out);
                if (!out[e.playerId] || score === null) return;
                totals[e.playerId] = score; out[e.playerId] = false; reentries[e.playerId]++; kept.push(e);
            });
            const round = rounds[i];
            if (!round) continue;
            ids.forEach(id => {
                const s = round.scores[id] || 0;
                if (out[id]) { if (s !== 0 || round.closingPlayerId === id) valid = false; return; }
                totals[id] += s;
                if (totals[id] >= target) out[id] = true;
            });
        }
        return { totals, out, reentries, events: kept, valid };
    },

    // The highest score among those still in
    reentryScore(ids, totals, out) {
        const active = ids.filter(id => !out[id]).map(id => totals[id]);
        return active.length ? Math.max(...active) : null;
    },

    replayGame(game, rounds = game.rounds, events = game.reentries || []) {
        return this.replay(game.players.map(p => p.id), rounds, events, game.targetScore);
    },

    // True when the stored scores can be rebuilt from the rounds (old saves with re-entries cannot)
    faithful(game) {
        const r = this.replayGame(game);
        return r.valid && game.players.every(p => r.totals[p.id] === p.currentScore && r.out[p.id] === !!p.isEliminated && r.reentries[p.id] === (p.reentriesCount || 0));
    },

    apply(game, result) {
        game.players.forEach(p => { p.currentScore = result.totals[p.id]; p.isEliminated = result.out[p.id]; p.reentriesCount = result.reentries[p.id]; });
        game.reentries = result.events;
    },

    addRound(game, round) {
        game.rounds.push(round);
        game.players.forEach(p => {
            if (p.isEliminated) return;
            p.currentScore += round.scores[p.id] || 0;
            if (p.currentScore >= game.targetScore) p.isEliminated = true;
        });
    },

    // Returns false, changing nothing, when the later rounds would no longer make sense
    editRound(game, index, round) {
        if (!this.faithful(game)) return false;
        const rounds = game.rounds.map((r, i) => i === index ? round : r);
        const result = this.replayGame(game, rounds);
        if (!result.valid) return false;
        game.rounds = rounds; this.apply(game, result);
        return true;
    },

    deleteRound(game, index) {
        const faithful = this.faithful(game), gone = game.rounds[index];
        const rounds = game.rounds.filter((_, i) => i !== index);
        const events = (game.reentries || []).map(e => e.after > index ? { ...e, after: e.after - 1 } : e);
        if (faithful) {
            const result = this.replayGame(game, rounds, events);
            if (!result.valid) return false;
            this.apply(game, result);
        } else {
            // Untracked re-entries: take away this round only, so the re-entry scores survive
            game.players.forEach(p => {
                const s = gone.scores[p.id] || 0;
                if (!s) return;
                const sum = rounds.reduce((t, r) => t + (r.scores[p.id] || 0), 0);
                // Without the hand that put them out there was no re-entry either
                if (sum < game.targetScore && p.reentriesCount) { p.currentScore = sum; p.isEliminated = false; p.reentriesCount = 0; return; }
                p.currentScore = Math.max(0, p.currentScore - s);
                p.isEliminated = p.currentScore >= game.targetScore;
            });
            game.reentries = events;
        }
        game.rounds = rounds;
        rounds.forEach((r, i) => { r.roundNumber = i + 1; });
        return true;
    },

    // Players still in come first, then by score
    standings(game) {
        return [...game.players].sort((a, b) => (!!a.isEliminated - !!b.isEliminated) || a.currentScore - b.currentScore);
    },
    finished(game) {
        return game.players.length > 1 && game.players.filter(p => !p.isEliminated).length <= 1;
    },
    winner(game) {
        const [a, b] = this.standings(game);
        return b && a.currentScore === b.currentScore && !!a.isEliminated === !!b.isEliminated ? null : a;
    }
};

if (typeof module !== 'undefined') module.exports = { ScalaRules };

if (typeof Games !== 'undefined') Games['scala-quaranta'] = (() => {
    const ID = 'scala-quaranta';
    const R = ScalaRules;
    const state = () => Store.state.scalaQuarantaGame;

    // Ending by hand: "Annulla e correggi" must not also take back the last saved round
    const endNow = () => { App.undoData = null; end(); };

    function end() {
        const game = state(), winner = R.winner(game);
        App.finish(ID, {
            winner: winner?.name,
            rows: R.standings(game).map(p => ({ name: p.name, score: p.currentScore, win: p === winner })),
            note: `Limite ${game.targetScore} punti`
        });
    }
    const endIfOver = () => { if (R.finished(state())) end(); };

    /* One sheet for a new round (index = null) or to correct a played one */
    function entry(index = null) {
        const game = state(), old = index === null ? null : game.rounds[index];
        // Who was playing that hand
        let playing = game.players.filter(p => !p.isEliminated);
        if (old) {
            const before = R.replayGame(game, game.rounds.slice(0, index), (game.reentries || []).filter(e => e.after <= index));
            playing = game.players.filter(p => !before.out[p.id]);
        }
        let closer = old?.closingPlayerId ?? null, calc = null;
        const draft = {};
        playing.forEach(p => {
            const v = old ? old.scores[p.id] || 0 : 0;
            draft[p.id] = { value: old ? String(v) : '', notOpened: !!old && v === 100 && closer !== p.id, cards: { jolly: 0, aces: 0, figures: 0, rest: 0 } };
        });
        const value = id => closer === id ? 0 : parseInt(draft[id].value, 10) || 0;
        const round = () => ({
            id: old?.id || uuid(),
            roundNumber: old?.roundNumber || game.rounds.length + 1,
            scores: Object.fromEntries(game.players.map(p => [p.id, draft[p.id] ? value(p.id) : 0])),
            closingPlayerId: closer
        });
        const preview = () => {
            if (old) {
                const r = R.replayGame(game, game.rounds.map((x, i) => i === index ? round() : x));
                return { totals: r.totals, out: r.out };
            }
            return {
                totals: Object.fromEntries(playing.map(p => [p.id, p.currentScore + value(p.id)])),
                out: Object.fromEntries(playing.map(p => [p.id, p.currentScore + value(p.id) >= game.targetScore]))
            };
        };
        const totalHTML = (id, pv) => `${pv.totals[id]}${pv.out[id] ? ' <span class="pill scala-pill-out">Esce</span>' : ''}`;
        const filled = () => closer !== null || playing.some(p => value(p.id) > 0);
        const title = old ? `Modifica mano ${old.roundNumber}` : `Mano ${game.rounds.length + 1}`;

        const mainView = () => {
            const pv = preview();
            return {
                body: playing.map(p => `<div class="card scala-entry">
                    <div class="row"><span class="grow"><strong class="t-title clip scala-name">${esc(p.name)}</strong><span class="t-small muted">Totale <span data-live="${p.id}">${totalHTML(p.id, pv)}</span></span></span><button type="button" class="btn-link t-small" data-calc="${p.id}">${icon('cards')}Conta le carte</button></div>
                    <div class="scala-controls"><input class="field field-num" data-score="${p.id}" inputmode="numeric" autocomplete="off" aria-label="Punti di ${esc(p.name)}" placeholder="0" value="${closer === p.id ? '0' : esc(draft[p.id].value)}">
                    <button type="button" class="btn scala-toggle" data-closer="${p.id}" aria-pressed="${closer === p.id}">Ha chiuso</button>
                    <button type="button" class="btn scala-toggle" data-closed="${p.id}" aria-pressed="${draft[p.id].notOpened}">Non aperto</button></div>
                </div>`).join(''),
                foot: `<button type="button" class="btn btn-primary" data-save ${filled() ? '' : 'disabled'}>Salva mano</button>`
            };
        };
        const calcView = () => {
            const c = draft[calc].cards;
            const line = (key, label, pts) => `<div class="row"><span>${label} <span class="muted t-small">${pts}</span></span>${UI.stepper(key, c[key], label, { max: 20 })}</div>`;
            return {
                body: `<div class="card">${line('jolly', 'Jolly', 25)}${line('aces', 'Assi', 11)}${line('figures', 'Figure', 10)}
                    <label class="row"><span>Altre carte<br><span class="muted t-small">somma dei valori</span></span><input class="field field-num" data-rest inputmode="numeric" autocomplete="off" maxlength="3" placeholder="0" value="${c.rest || ''}"></label></div>`,
                foot: `<button type="button" class="btn btn-primary" data-use><span>Usa <span data-live="calc">${R.points(c)}</span> punti</span></button><button type="button" class="btn" data-back-hand>Torna alla mano</button>`
            };
        };

        const sheet = UI.sheet({ title, render: () => calc ? calcView() : mainView() });
        const root = sheet.root;
        const player = id => playing.find(p => p.id === id);

        // Updates totals and buttons without redrawing, so the keyboard stays open
        const sync = () => {
            const pv = preview();
            playing.forEach(p => {
                root.querySelector(`[data-live="${p.id}"]`).innerHTML = totalHTML(p.id, pv);
                root.querySelector(`[data-closer="${p.id}"]`).setAttribute('aria-pressed', closer === p.id);
                root.querySelector(`[data-closed="${p.id}"]`).setAttribute('aria-pressed', draft[p.id].notOpened);
            });
            root.querySelector('[data-save]').disabled = !filled();
        };
        root.addEventListener('input', e => {
            const el = e.target;
            if (el.matches('[data-score]')) {
                const id = el.dataset.score, v = el.value.replace(/\D/g, '').slice(0, 3);
                el.value = v; draft[id].value = v; draft[id].notOpened = false;
                if (closer === id) closer = null;
                sync();
            } else if (el.matches('[data-rest]')) {
                const v = Math.min(99, parseInt(el.value.replace(/\D/g, ''), 10) || 0);
                el.value = el.value === '' ? '' : v; draft[calc].cards.rest = v;
                root.querySelector('[data-live="calc"]').textContent = R.points(draft[calc].cards);
            }
        });
        root.addEventListener('focusin', e => { if (e.target.matches('input')) e.target.select(); });
        UI.on(root, '[data-closer]', b => {
            const id = b.dataset.closer; haptic();
            closer = closer === id ? null : id;
            if (closer) { draft[id].notOpened = false; draft[id].value = ''; }
            sheet.update();
        });
        UI.on(root, '[data-closed]', b => {
            const id = b.dataset.closed, d = draft[id]; haptic();
            d.notOpened = !d.notOpened; d.value = d.notOpened ? '100' : '';
            if (closer === id) closer = null;
            sheet.update();
        });
        UI.on(root, '[data-calc]', b => {
            calc = b.dataset.calc;
            sheet.update({ top: true, title: `Carte di ${player(calc).name}` });
            root.querySelector('[data-close]').focus({ preventScroll: true });
        });
        UI.on(root, '[data-step]', b => { haptic(); draft[calc].cards[b.dataset.step] += Number(b.dataset.by); sheet.update(); });
        const back = () => { const id = calc; calc = null; sheet.update({ top: true, title }); root.querySelector(`[data-calc="${id}"]`)?.focus({ preventScroll: true }); };
        UI.on(root, '[data-back-hand]', back);
        UI.on(root, '[data-use]', () => {
            draft[calc].value = String(R.points(draft[calc].cards)); draft[calc].notOpened = false;
            if (closer === calc) closer = null;
            back();
        });
        UI.on(root, '[data-save]', () => {
            const r = round();
            if (old && !R.replayGame(game, game.rounds.map((x, i) => i === index ? r : x)).valid) return UI.toast('Con questi punti le mani successive non tornano');
            UI.closeSheet(true);
            App.commit(ID, old ? 'Mano corretta' : 'Mano salvata', g => { old ? R.editRound(g, index, r) : R.addRound(g, r); });
            endIfOver();
        });
    }

    function detail(index) {
        const game = state(), round = game.rounds[index], canEdit = R.faithful(game);
        const sheet = UI.sheet({
            title: `Mano ${round.roundNumber}`,
            render: () => ({
                body: `<div class="card list" style="gap:0">${game.players.map(p => `<div class="list-row"><span class="grow clip">${esc(p.name)}</span><strong>${round.closingPlayerId === p.id ? '<span class="pill pill-mint">Ha chiuso</span> 0' : signed(round.scores[p.id] || 0)}</strong></div>`).join('')}</div>${canEdit ? '' : '<p class="muted t-small">Partita con rientri salvati dalla versione precedente: le mani si possono solo eliminare.</p>'}`,
                foot: `<div class="${canEdit ? 'grid-2' : 'stack'}">${canEdit ? '<button type="button" class="btn" data-edit>Modifica</button>' : ''}<button type="button" class="btn btn-danger" data-remove>Elimina</button></div>`
            })
        });
        UI.on(sheet.root, '[data-edit]', () => entry(index));
        UI.on(sheet.root, '[data-remove]', () => {
            if (!R.deleteRound(clone(state()), index)) return UI.toast('Elimina prima le mani successive');
            UI.closeSheet(true);
            App.commit(ID, 'Mano eliminata', g => { R.deleteRound(g, index); });
        });
    }

    function render(root, game) {
        const over = R.finished(game), order = R.standings(game);
        const active = order.filter(p => !p.isEliminated);
        const leader = game.rounds.length && active.length && active[0].currentScore !== active[1]?.currentScore ? active[0] : null;
        const back = R.reentryScore(game.players.map(p => p.id), Object.fromEntries(game.players.map(p => [p.id, p.currentScore])), Object.fromEntries(game.players.map(p => [p.id, p.isEliminated])));
        const card = p => {
            const left = game.targetScore - p.currentScore;
            const again = p.reentriesCount ? ` · ${p.reentriesCount === 1 ? '1 rientro' : `${p.reentriesCount} rientri`}` : '';
            const status = p.isEliminated ? `Fuori${again}`
                : left < R.CLOSE_MARGIN ? `<span class="pill pill-peach">${left === 1 ? 'Manca' : 'Mancano'} ${left}</span>${again}`
                : `Mancano ${left}${again}`;
            return `<div class="card scala-player ${p === leader ? 'aura-mint' : ''} ${p.isEliminated ? 'scala-out' : ''}">
                <div class="row"><span class="grow"><strong class="t-title clip scala-name">${esc(p.name)}</strong><span class="t-small muted">${status}</span></span><span class="t-metric">${p.currentScore}</span></div>
                ${p.isEliminated && !over && back !== null ? `<button type="button" class="btn" data-reenter="${p.id}">Rientra con ${back}</button>` : ''}
            </div>`;
        };
        const rounds = game.rounds.map((r, i) => `<button type="button" class="list-row" data-round="${i}"><span class="grow"><strong>Mano ${r.roundNumber}</strong><span class="scala-scores t-small muted">${game.players.map(p => `<span>${esc(p.name)} ${r.closingPlayerId === p.id ? 'chiude' : r.scores[p.id] || 0}</span>`).join('')}</span></span>${icon('next')}</button>`).reverse().join('');
        root.innerHTML = `${order.map(card).join('')}
            <h2 class="t-title">Mani giocate</h2>
            ${rounds ? `<div class="card list" style="gap:0">${rounds}</div>` : '<p class="card empty">Segna la prima mano.</p>'}
            <div class="action-bar"><div><button type="button" class="btn btn-primary" ${over ? 'data-finish' : 'data-new'}>${over ? 'Concludi la partita' : `Segna mano ${game.rounds.length + 1}`}</button></div></div>`;
        App.header(root, {
            title: 'Scala 40', subtitle: `Si esce a ${game.targetScore} punti`,
            items: App.menu(ID, {
                reset(g) { g.rounds = []; g.reentries = []; g.players.forEach(p => { p.currentScore = 0; p.isEliminated = false; p.reentriesCount = 0; }); },
                end: endNow
            })
        });
        UI.on(root, '[data-new]', () => entry());
        UI.on(root, '[data-finish]', endNow);
        UI.on(root, '[data-round]', b => detail(Number(b.dataset.round)));
        UI.on(root, '[data-reenter]', b => {
            const id = b.dataset.reenter;
            App.commit(ID, 'Rientrato in partita', g => {
                const p = g.players.find(x => x.id === id);
                p.currentScore = back; p.isEliminated = false; p.reentriesCount = (p.reentriesCount || 0) + 1;
                (g.reentries ||= []).push({ playerId: id, after: g.rounds.length });
            });
        });
    }

    return {
        title: 'Scala 40',
        players: '2 o più giocatori',
        stateKey: 'scalaQuarantaGame',
        setup: { min: 2, max: 12, target: { label: 'Si esce a', presets: [101, 151, 201], value: 101, min: 50, max: 999 } },
        start: cfg => ({
            id: uuid(), date: new Date().toISOString(), targetScore: cfg.target,
            players: cfg.players.map(p => ({ id: p.id, name: p.name, currentScore: 0, isEliminated: false, reentriesCount: 0 })),
            rounds: [], reentries: [], isActive: true
        }),
        render,
        status: s => `Mano ${s.rounds.length + 1}`,
        summary: s => R.standings(s).map(p => ({ name: p.name, score: p.currentScore }))
    };
})();
