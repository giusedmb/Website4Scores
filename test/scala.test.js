const test = require('node:test'), assert = require('node:assert');
const { ScalaRules: S } = require('../js/games/scala-quaranta.js'), { StandardRules: P } = require('../js/games/standard.js');

const game = (target = 101) => ({ targetScore: target, rounds: [], players: ['a', 'b', 'c'].map(id => ({ id, currentScore: 0, isEliminated: false, reentriesCount: 0 })) });
const round = (a, b, c, closer = null) => ({ scores: { a, b, c }, closingPlayerId: closer });
const scores = g => g.players.map(p => p.currentScore);
const reenter = (g, id) => {
    const p = g.players.find(x => x.id === id);
    p.currentScore = Math.max(...g.players.filter(x => !x.isEliminated).map(x => x.currentScore));
    p.isEliminated = false; p.reentriesCount++;
    (g.reentries ||= []).push({ playerId: id, after: g.rounds.length });
};

test('cards, elimination and standings', () => {
    assert.equal(S.points({ jolly: 1, aces: 1, figures: 2, rest: 7 }), 63);
    const g = game();
    S.addRound(g, round(0, 100, 40, 'a'));
    S.addRound(g, round(10, 1, 0, 'c'));
    assert.deepEqual(scores(g), [10, 101, 40]);
    assert.equal(g.players[1].isEliminated, true);
    assert.deepEqual(S.standings(g).map(p => p.id), ['a', 'c', 'b']);
    assert.equal(S.winner(g).id, 'a');
    assert.equal(S.finished(g), false);
});

test('re-entry survives edit and delete', () => {
    const g = game();
    S.addRound(g, round(0, 100, 40, 'a'));
    S.addRound(g, round(10, 5, 0, 'c'));      // b out
    reenter(g, 'b');                          // at 40
    S.addRound(g, round(0, 7, 3, 'a'));
    assert.deepEqual(scores(g), [10, 47, 43]);
    assert.ok(S.faithful(g));
    assert.ok(S.editRound(g, 0, round(0, 100, 60, 'a')));
    assert.deepEqual(scores(g), [10, 67, 63]); // re-entry follows the new highest score
    assert.ok(S.deleteRound(g, 1));            // b is no longer out: the re-entry goes away
    assert.deepEqual(scores(g), [0, 107, 63]);
    assert.equal(g.players[1].reentriesCount, 0);
    assert.equal(g.reentries.length, 0);
});

test('edit that breaks later rounds is refused', () => {
    const g = game();
    S.addRound(g, round(0, 20, 40, 'a'));
    S.addRound(g, round(0, 20, 30, 'a'));
    const before = JSON.stringify(g);
    assert.equal(S.editRound(g, 0, round(0, 101, 40, 'a')), false);
    assert.equal(JSON.stringify(g), before);
});

test('old save with an untracked re-entry: no edit, delete keeps the re-entry score', () => {
    const g = game();
    g.rounds = [round(0, 101, 60, 'a'), round(0, 5, 3, 'a')];
    g.players = [{ id: 'a', currentScore: 0, reentriesCount: 0 }, { id: 'b', currentScore: 65, reentriesCount: 1 }, { id: 'c', currentScore: 63, reentriesCount: 0 }];
    assert.equal(S.faithful(g), false);
    assert.equal(S.editRound(g, 1, round(0, 1, 1, 'a')), false);
    assert.ok(S.deleteRound(g, 1));
    assert.deepEqual(scores(g), [0, 60, 60]);
});

test('old save: deleting the hand that put someone out also drops the re-entry', () => {
    const g = game();
    g.rounds = [round(0, 101, 60, 'a'), round(0, 5, 3, 'a')];
    g.players = [{ id: 'a', currentScore: 0, reentriesCount: 0 }, { id: 'b', currentScore: 65, reentriesCount: 1 }, { id: 'c', currentScore: 63, reentriesCount: 0 }];
    assert.ok(S.deleteRound(g, 0));
    assert.deepEqual(scores(g), [0, 5, 3]);
    assert.equal(g.players[1].reentriesCount, 0);
});

test('standard ranking: old saves and fewest points', () => {
    const g = { participantIds: ['a', 'b'], rounds: [{ scores: { a: 5, b: -3 }, winnerId: null }, { scores: { a: 1, b: 20 }, winnerId: null }] };
    assert.equal(P.winner(g).id, 'b');
    assert.equal(P.winner({ ...g, lowWins: true }).id, 'a');
    g.rounds[0].winnerId = 'a';
    assert.equal(P.winner(g).id, 'a');        // rounds won come before points
    assert.equal(P.winner({ participantIds: ['a', 'b'], rounds: [] }), null);
    assert.equal(P.autoWinner(['a', 'b'], { a: -1, b: 0 }, false), null);
    assert.equal(P.autoWinner(['a', 'b'], { a: -1, b: 0 }, true), 'a');
});
