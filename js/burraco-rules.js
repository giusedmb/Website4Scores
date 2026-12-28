// Burraco rules: card values, bonuses and penalties. Pure functions, no DOM.
const BurracoRules = {
    // max = copies of those cards in the two 54-card decks (108 cards)
    CARDS: [
        { key: 'jolly', label: 'Jolly', hint: '', points: 30, max: 4 },
        { key: 'two', label: 'Pinelle', hint: 'i 2', points: 20, max: 8 },
        { key: 'ace', label: 'Assi', hint: '', points: 15, max: 8 },
        { key: 'high', label: "Dall'8 al K", hint: '8 9 10 J Q K', points: 10, max: 48 },
        { key: 'low', label: 'Dal 3 al 7', hint: '3 4 5 6 7', points: 5, max: 40 }
    ],
    // minCards = fewest cards such a burraco can contain
    BURRACHI: [
        { key: 'clean', label: 'Pulito', hint: 'senza matte', points: 200, minCards: 7 },
        { key: 'semi', label: 'Semipulito', hint: '7 pulite + matta', points: 150, minCards: 8 },
        { key: 'dirty', label: 'Sporco', hint: 'con una matta', points: 100, minCards: 7 }
    ],
    CLOSING: 100,
    POZZETTO: 100,

    emptyCards() {
        return { jolly: 0, two: 0, ace: 0, high: 0, low: 0 };
    },

    emptyEntry() {
        return { table: this.emptyCards(), hand: this.emptyCards(), burrachi: { clean: 0, semi: 0, dirty: 0 }, pozzettoTaken: true };
    },

    // closer: null = not chosen yet, 'none' = nobody closed, otherwise a side id
    emptyDraft(game) {
        const entries = {};
        game.sides.forEach(s => { entries[s.id] = this.emptyEntry(); });
        return { closer: null, entries };
    },

    sum(items, counts) {
        return items.reduce((t, i) => t + counts[i.key] * i.points, 0);
    },

    count(counts) {
        return Object.values(counts).reduce((a, b) => a + b, 0);
    },

    // tablePoints / handPoints: points already counted by the players. When set, they replace the counts.
    isTotal(entry, group) {
        return Number.isFinite(entry[`${group}Points`]);
    },

    counted(entry, group) {
        return this.isTotal(entry, group) ? this.emptyCards() : entry[group];
    },

    points(entry, group) {
        return this.isTotal(entry, group) ? entry[`${group}Points`] : this.sum(this.CARDS, entry[group]);
    },

    // Whoever closes has taken the pozzetto and, when playing alone, has no cards left
    normalize(entry, side, closer) {
        if (closer !== side.id) return entry;
        const out = { ...entry, pozzettoTaken: true };
        if (side.playerIds.length === 1) {
            out.hand = this.emptyCards();
            if (this.isTotal(entry, 'hand')) out.handPoints = 0;
        }
        return out;
    },

    score(rawEntry, side, closer) {
        const entry = this.normalize(rawEntry, side, closer);
        const table = this.points(entry, 'table');
        const burrachi = this.sum(this.BURRACHI, entry.burrachi);
        const closing = closer === side.id ? this.CLOSING : 0;
        const hand = this.points(entry, 'hand');
        const pozzetto = entry.pozzettoTaken ? 0 : this.POZZETTO;
        const gained = table + burrachi + closing;
        const lost = hand + pozzetto;
        return { table, burrachi, closing, hand, pozzetto, gained, lost, net: gained - lost, handCount: this.count(this.counted(entry, 'hand')) };
    },

    // Cards of one kind already assigned anywhere in the hand
    used(game, draft, key) {
        return game.sides.reduce((t, s) => {
            const e = this.normalize(draft.entries[s.id], s, draft.closer);
            return t + this.counted(e, 'table')[key] + this.counted(e, 'hand')[key];
        }, 0);
    },

    // First problem that makes the hand impossible, or null
    validate(game, draft) {
        if (draft.closer === null) return { message: 'Indica chi ha chiuso la mano, oppure «Nessuno».' };
        for (const s of game.sides) {
            const e = this.normalize(draft.entries[s.id], s, draft.closer);
            for (const [group, what] of [['table', 'carte calate'], ['hand', 'carte in mano']]) {
                if (this.isTotal(e, group) && e[`${group}Points`] % 5 !== 0) {
                    return { sideId: s.id, message: `${s.name}: i punti delle ${what} devono essere un multiplo di 5.` };
                }
            }
        }
        for (const c of this.CARDS) {
            if (this.used(game, draft, c.key) > c.max) {
                return { message: `Troppe carte «${c.label}»: nei due mazzi ce ne sono ${c.max}.` };
            }
        }
        for (const s of game.sides) {
            const e = draft.entries[s.id];
            const minCards = this.BURRACHI.reduce((t, b) => t + e.burrachi[b.key] * b.minCards, 0);
            const listed = !this.isTotal(e, 'table'); // with a total there are no cards to check
            const onTable = this.count(e.table);
            if (listed && onTable < minCards) {
                return { sideId: s.id, message: `${s.name}: per questi burrachi servono almeno ${minCards} carte calate, ne hai segnate ${onTable}. Conta anche le carte dentro i burrachi.` };
            }
            if (listed && e.table.jolly + e.table.two < e.burrachi.semi + e.burrachi.dirty) {
                return { sideId: s.id, message: `${s.name}: ogni burraco sporco o semipulito contiene un jolly o una pinella. Aggiungili alle carte calate.` };
            }
            if (draft.closer === s.id && this.count(e.burrachi) === 0) {
                return { sideId: s.id, message: `${s.name}: per chiudere serve almeno un burraco.` };
            }
        }
        return null;
    },

    roundScores(game, round) {
        const scores = {};
        game.sides.forEach(s => { scores[s.id] = this.score(round.entries[s.id], s, round.closer); });
        return scores;
    },

    // Best and worst side of a hand; null when tied
    roundResult(game, round) {
        const scores = this.roundScores(game, round);
        const sorted = [...game.sides].sort((a, b) => scores[b.id].net - scores[a.id].net);
        const n = sorted.length;
        return {
            scores,
            winner: scores[sorted[0].id].net > scores[sorted[1].id].net ? sorted[0] : null,
            loser: scores[sorted[n - 1].id].net < scores[sorted[n - 2].id].net ? sorted[n - 1] : null
        };
    },

    totals(game) {
        const totals = {};
        game.sides.forEach(s => { totals[s.id] = 0; });
        game.rounds.forEach(r => {
            const scores = this.roundScores(game, r);
            game.sides.forEach(s => { totals[s.id] += scores[s.id].net; });
        });
        return totals;
    },

    standings(game) {
        const totals = this.totals(game);
        return game.sides
            .map(side => ({ side, total: totals[side.id] }))
            .sort((a, b) => b.total - a.total);
    },

    leader(game) {
        const st = this.standings(game);
        return st[0].total > st[1].total ? st[0].side : null;
    },

    targetReached(game) {
        return this.standings(game)[0].total >= game.targetScore;
    },

    // Highest total wins once someone reaches the target; a tie means one more hand
    matchWinner(game) {
        return this.targetReached(game) ? this.leader(game) : null;
    }
};

if (typeof module !== 'undefined') module.exports = { BurracoRules };
