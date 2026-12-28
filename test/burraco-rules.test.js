const test = require('node:test'), assert = require('node:assert');
const { BurracoRules: R } = require('../js/burraco-rules.js');

const solo = { id: 'a', playerIds: ['1'], name: 'Anna' }, other = { id: 'b', playerIds: ['2'], name: 'Bruno' };
const pair = { id: 'a', playerIds: ['1', '3'], name: 'Anna e Carla' };
const cards = o => ({ ...R.emptyCards(), ...o });
const entry = o => ({ ...R.emptyEntry(), ...o });
const game = (...sides) => ({ sides });
const draft = (closer, a, b = entry()) => ({ closer, entries: { a, b } });

test('saved hands with card counts only score as before', () => {
  const e = entry({ table: cards({ jolly: 1, two: 1, ace: 2, high: 3, low: 4 }), hand: cards({ high: 2, low: 1 }), burrachi: { clean: 1, semi: 0, dirty: 1 }, pozzettoTaken: false });
  const s = R.score(e, solo, 'none');
  assert.deepEqual([s.table, s.burrachi, s.closing, s.hand, s.pozzetto, s.net, s.handCount], [130, 300, 0, 25, 100, 305, 3]);
  assert.equal(R.score(e, solo, 'a').net, 530);                 // closing: +100, no hand, no pozzetto
});

test('totals replace the counts', () => {
  const e = entry({ table: cards({ jolly: 4 }), hand: cards({ ace: 1 }), tablePoints: 245, handPoints: 40 });
  const s = R.score(e, solo, 'none');
  assert.deepEqual([s.table, s.hand, s.net, s.handCount], [245, 40, 205, 0]);
  assert.equal(R.score(entry({ tablePoints: 0, table: cards({ jolly: 1 }) }), solo, 'none').table, 0);
  assert.equal(R.used(game(solo, other), draft('none', e), 'jolly'), 0); // stale counts do not use up the deck
});

test('closing: a single player has no cards left, a pair keeps the partner\'s', () => {
  const e = entry({ handPoints: 55, hand: cards({ ace: 1 }), pozzettoTaken: false });
  assert.equal(R.normalize(e, solo, 'a').handPoints, 0);
  assert.equal(R.score(e, solo, 'a').lost, 0);
  assert.equal(R.score(e, pair, 'a').hand, 55);
  assert.equal(R.score(e, pair, 'a').pozzetto, 0);
  assert.equal('handPoints' in R.normalize(entry(), solo, 'a'), false);
});

test('validation', () => {
  const g = game(solo, other), burraco = { clean: 0, semi: 0, dirty: 1 };
  assert.ok(R.validate(g, draft(null, entry())));
  assert.match(R.validate(g, draft('none', entry({ burrachi: burraco }))).message, /almeno 7 carte/);
  assert.match(R.validate(g, draft('none', entry({ burrachi: burraco, table: cards({ low: 7 }) }))).message, /pinella/);
  assert.equal(R.validate(g, draft('none', entry({ burrachi: burraco, tablePoints: 0 }))), null); // no card checks on a total
  assert.match(R.validate(g, draft('a', entry({ tablePoints: 100 }))).message, /almeno un burraco/);
  assert.deepEqual(R.validate(g, draft('none', entry(), entry({ handPoints: 12 }))).sideId, 'b');
  assert.match(R.validate(g, draft('none', entry({ tablePoints: 101 }))).message, /multiplo di 5/);
  assert.equal(R.validate(g, draft('a', entry({ burrachi: burraco, tablePoints: 100, handPoints: 3 }))), null); // hidden for a solo closer
  assert.match(R.validate(g, draft('none', entry({ table: cards({ jolly: 5 }) }))).message, /Troppe carte/);
});

test('a tie at the target needs one more hand', () => {
  const round = (a, b) => ({ id: 'r', closer: 'none', entries: { a: entry({ tablePoints: a }), b: entry({ tablePoints: b }) } });
  const g = { sides: [solo, other], targetScore: 505, rounds: [round(600, 600)] };
  assert.equal(R.matchWinner(g), null);
  g.rounds.push(round(10, 5));
  assert.equal(R.matchWinner(g).id, 'a');
});
