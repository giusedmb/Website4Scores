const test = require('node:test');
const assert = require('node:assert');
const { Primiera, CardTable } = require('../js/primiera.js');
globalThis.CardTable = CardTable;
const { ScopaRules } = require('../js/games/scopa.js');
const { CiccopaoloRules: C } = require('../js/games/ciccopaolo.js');

const round = (id, o = {}) => ({ id, roundNumber: 1, primieraWinnerId: null, settebelloWinnerId: null, carteWinnerId: null, denariWinnerId: null, scopeScores: {}, ...o });
const scopa = () => ({ targetScore: 11, rounds: [], players: [{ id: 'a', currentScore: 0 }, { id: 'b', currentScore: 0 }] });
const cicco = (format, ids = ['a', 'b', 'c']) => ({ targetScore: 21, matchFormat: format, rounds: [], completedGamesRounds: [], players: ids.map(id => ({ id, gameWins: 0, currentPartitionScore: 0 })) });

test('scopa points: categories, scope, napola, missing maps', () => {
  const r = round('1', { carteWinnerId: 'a', denariWinnerId: 'a', primieraWinnerId: 'b', scopeScores: { a: 2 }, napolaScores: { b: 3 } });
  assert.equal(ScopaRules.points(r, 'a'), 4);
  assert.equal(ScopaRules.points(r, 'b'), 4);
  assert.equal(ScopaRules.points({}, 'a'), 0);
});

test('scopa: tie past the target continues, edit replaces the round', () => {
  const g = scopa();
  assert.equal(ScopaRules.applyRound(g, round('1', { scopeScores: { a: 11, b: 11 } })), null);
  assert.equal(ScopaRules.applyRound(g, round('1', { scopeScores: { a: 11, b: 3 } })).id, 'a');
  assert.equal(g.rounds.length, 1);
  assert.equal(g.players[1].currentScore, 3);
});

test('ciccopaolo: old round keeps its score, new declarations are worth 8', () => {
  const old = round('1', { carteWinnerId: 'a', scopeScores: { a: 1 }, extraScores: { a: 7 }, coppiaState: { a: true }, menoDiNoveState: { a: 1 } });
  assert.equal(C.points(old, 'a'), 9);
  assert.equal(C.points({ ...old, ciccopaoloScores: { a: 2 } }, 'a'), 25);
});

test('ciccopaolo best of 3: partita archived, then match', () => {
  const g = cicco('Alla meglio di 3');
  let res = C.applyRound(g, round('1', { extraScores: { a: 22 } }));
  assert.equal(res.won.id, 'a'); assert.equal(res.match, false);
  assert.equal(res.finals.a, 22);
  assert.equal(g.completedGamesRounds.length, 1); assert.equal(g.rounds.length, 0);
  assert.equal(g.players[0].currentPartitionScore, 0);
  res = C.applyRound(g, round('2', { extraScores: { a: 21, b: 21 } }));
  assert.equal(res.won, null);
  res = C.applyRound(g, round('3', { extraScores: { a: 1 } }));
  assert.equal(res.match, true); assert.equal(C.matchWinner(g).id, 'a');
});

test('ciccopaolo botta secca: one partita is the match', () => {
  assert.equal(C.applyRound(cicco('Botta secca', ['a', 'b']), round('1', { extraScores: { b: 21 } })).match, true);
});

test('primiera: winner, tie, prefill, saved format round trip', () => {
  assert.equal(Primiera.winner(['a', 'b'], { a: { denari: '7' }, b: { coppe: '6' } }), 'a');
  assert.equal(Primiera.winner(['a', 'b'], { a: { denari: 'fante' }, b: { coppe: 're' } }), null);
  assert.equal(Primiera.winner(['a', 'b'], { a: {}, b: {} }), null);
  assert.deepEqual(Primiera.load(['a', 'b'], null, 'b'), { a: {}, b: { denari: '7' } });
  const saved = { a: { Denari: 1, Coppe: 8, Spade: 9, Bastoni: 10 } };
  const sels = Primiera.load(['a', 'b'], saved, 'b');
  assert.deepEqual(sels, { a: { denari: 'asso', coppe: 'fante', spade: 'cavallo', bastoni: 're' }, b: {} });
  assert.deepEqual(Primiera.save(sels), saved);
  assert.equal(Primiera.save({ a: {} }), null);
});

test('removing a round renumbers', () => {
  const rounds = [{ id: 1, roundNumber: 1 }, { id: 2, roundNumber: 2 }];
  CardTable.removeRound(rounds, 1);
  assert.deepEqual(rounds, [{ id: 2, roundNumber: 1 }]);
});

test('ciccopaolo 3 player ranking uses the deciding points', () => {
  const g = cicco('Botta secca');
  const { finals } = C.applyRound(g, round('1', { extraScores: { a: 5, b: 12, c: 22 } }));
  assert.deepEqual(C.rows(g, C.matchWinner(g), finals).map(r => r.score), [22, 12, 5]);
});
