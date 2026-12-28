const test = require('node:test');
const assert = require('node:assert');
const { BriscolaRules: B } = require('../js/games/briscola.js');
const { BiscaRules: L } = require('../js/games/bisca.js');

const players = [{ id: 'a', name: 'Anna', gameWins: 0 }, { id: 'b', name: 'Bruno', gameWins: 0 }];
const round = first => { const cardScores = B.scores(players, first); return { cardScores, winnerId: B.winnerId(cardScores, players) }; };

test('briscola: 120 split, more than 60 wins, 60-60 counts for nobody', () => {
    assert.equal(B.other(72), 48);
    assert.equal(B.other(121), null);
    assert.equal(B.other(null), null);
    assert.equal(round(61).winnerId, 'a');
    assert.equal(round(59).winnerId, 'b');
    assert.equal(round(60).winnerId, null);
});

test('briscola: recount renumbers hands and ends the match at the target', () => {
    const game = { targetWins: 2, players: structuredClone(players), rounds: [round(80), round(60), round(10)] };
    B.recount(game);
    assert.deepEqual(game.players.map(p => p.gameWins), [1, 1]);
    assert.deepEqual(game.rounds.map(r => r.roundNumber), [1, 2, 3]);
    assert.equal(B.matchWinner(game), null);
    assert.equal(B.leader(game), null);
    Object.assign(game.rounds[2], round(100));
    B.recount(game);
    assert.equal(B.matchWinner(game).id, 'a');
    assert.equal(B.ranking(game, B.matchWinner(game))[0].win, true);
});

const bisca = lives => ({ maxLives: 3, players: lives.map((n, i) => ({ id: `p${i}`, name: `P${i}`, lives: n })) });

test('bisca: elimination order, revive by donation, last one standing', () => {
    const g = bisca([2, 1, 1, 3]);
    L.lose(g, 'p1');
    L.lose(g, 'p2');
    assert.deepEqual([g.players[1].out, g.players[2].out], [1, 2]);
    assert.equal(L.revive(g, 'p1', 'p1'), false);
    assert.equal(L.revive(g, 'p1', 'p3'), true);
    assert.deepEqual([g.players[1].lives, g.players[3].lives, g.players[1].out], [1, 2, undefined]);
    L.lose(g, 'p1');
    assert.equal(g.players[1].out, 3);
    L.lose(g, 'p0'); L.lose(g, 'p0');
    assert.equal(L.winner(g).id, 'p3');
    assert.deepEqual(L.standings(g).map(p => p.id), ['p3', 'p0', 'p1', 'p2']);
});

test('bisca: donor needs 2 lives, players out in an old save rank last', () => {
    const g = bisca([0, 1, 1]);
    assert.equal(L.donors(g, 'p0').length, 0);
    L.lose(g, 'p1');
    assert.deepEqual(L.standings(g).map(p => p.id), ['p2', 'p1', 'p0']);
    L.reset(g);
    assert.deepEqual(g.players.map(p => [p.lives, p.out]), [[3, undefined], [3, undefined], [3, undefined]]);
});
