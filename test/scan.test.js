const test = require('node:test'), assert = require('node:assert');
const { BurracoScan: S } = require('../js/burraco-scan.js'), { readMelds } = require('../api/scan.js');
const b = s => S.burraco(s.split(' '));
test('burraco type', () => {
  assert.equal(b('4H 5H 6H 7H 8H 9H 10H'), 'clean');
  assert.equal(b('AH 2H 3H 4H 5H 6H 7H'), 'clean');        // natural pinella
  assert.equal(b('2S 3C 4C 5C 6C 7C 8C'), 'dirty');                              // pinella of another suit
  assert.equal(b('3C 4C 5C 2C 7C 8C 9C'), 'dirty');                              // own pinella filling a gap
  assert.equal(b('JK 4H 5H 6H 7H 8H 9H 10H'), 'semi');
  assert.equal(b('4H 5H 6H JK 8H 9H 10H JH'), 'dirty');
  assert.equal(b('KS KH KD KC KS KH JK'), 'dirty');
  assert.equal(b('KS KH KD KC KS KH KD'), 'clean');
  assert.equal(b('KS KH KD KC KS KH KD 2S'), 'semi');
  assert.equal(b('8D 9D 10D JD QD KD AD'), 'clean');                             // high ace
  assert.equal(b('2H 2H 3H 4H 5H 6H 7H'), 'dirty');                              // one natural, one wild
  assert.equal(b('4H 5H 6H'), null); assert.equal(b('4H 5H 6H 7H 8H 9H ?'), null);
});
test('summary and misreads', () => {
  const s = S.summarize([['4H', '5H', '6H', '7H', '8H', '9H', '10H'], ['AD', 'AS', 'JK'], ['2S', '?']]);
  assert.deepEqual(s, { cards: { jolly: 1, two: 1, ace: 2, high: 3, low: 4 }, burrachi: { clean: 1, semi: 0, dirty: 0 }, unknown: 1, count: 12 });
  assert.deepEqual(S.impossible([['4H', '4H'], ['4H', 'JK']]), ['4H']);
});
test('model reply', () => {
  assert.deepEqual(readMelds('```json\n{"melds":[["4h","banana"],[]]}\n```'), [['4H', '?']]);
  assert.throws(() => readMelds('sorry'));
});
test('legal melds', () => {
  const ok = m => S.legal(m.split(' '));
  for (const m of ['AD KD QD JD 10D 9D 8D', 'KH KC KS KS KH 2C', '4H 5H JK 7H', 'AC 2C 3C', '2H 3H 4H', 'QD QS JK', '4H 5H ? 9H', 'AH 2H 3H 4H 5H 6H 7H 8H 9H 10H JH QH KH AH']) assert.ok(ok(m), m);
  for (const m of ['AD KD QD JD 10D 8D 6D', '4H 5H 7H', '4H 5H 6S', 'KH KC QS', '5H 5H 6H 7H']) assert.ok(!ok(m), m);
});
test('repair: one possible answer is applied, anything else is left alone', () => {
  const fix = (m, only) => S.repair([m.split(' ')], only).melds[0].join(' ');
  assert.strictEqual(fix('AD KH QD JD 10D 9D 8D', true), 'AD KD QD JD 10D 9D 8D');
  assert.strictEqual(fix('4H 5H 6S'), '4H 5H 6H');
  assert.strictEqual(fix('4H 5D JK 7H'), '4H 5H JK 7H');
  assert.strictEqual(fix('KH KC KS QS KH 2C'), 'KH KC KS KS KH 2C');
  assert.strictEqual(fix('KD QD JD 10D 8D 8D 7D'), 'KD QD JD 10D 9D 8D 7D');
  // several answers, or more than one wrong rank: not touched
  for (const m of ['4H 5H 9H', 'AD KD QD JD 10D 8D 6D', '4H 5D 6S', '6H 2C 9H 10H JH KH']) assert.strictEqual(fix(m), m);
  // good melds stay: real sets, wild 2 of another suit
  for (const m of ['KH KC KS', '4H 5H 2C 7H', 'QD QS JK']) assert.strictEqual(fix(m), m);
  // a third copy of a card cannot exist
  assert.strictEqual(S.repair([['KD', 'KD', 'KS'], ['AD', 'KH', 'QD', 'JD']]).melds[1][1], 'KH');
  assert.deepStrictEqual(S.repair([['4H', '5H', '6S']]).fixed, [{ meld: 0, card: 2, was: '6S', now: '6H' }]);
});
test('repair: a run gets the one card that was not seen', () => {
  const fix = m => S.repair([m.split(' ')]);
  assert.deepStrictEqual(fix('4H 5H 7H'), { melds: [['4H', '5H', '6H', '7H']], fixed: [{ meld: 0, card: 2, was: '', now: '6H' }] });
  assert.strictEqual(fix('AD KD QD 10D 9D 8D').melds[0].join(' '), 'AD KD QD JD 10D 9D 8D');
  assert.strictEqual(fix('AS 3S 4S').melds[0].join(' '), 'AS 2S 3S 4S');
  // a wrong suit and a missing card together
  assert.deepStrictEqual(fix('10D 9D 8H 6D').fixed, [{ meld: 0, card: 2, was: '8H', now: '8D' }, { meld: 0, card: 3, was: '', now: '7D' }]);
  // next to a wild card either rank is worth the same
  assert.strictEqual(fix('3H 4H 2C 7H').melds[0].length, 5);
  assert.strictEqual(S.repair([['4H', '5H', '7H']], true).fixed.length, 0);
  // both copies of the missing card are already on the table
  assert.strictEqual(S.repair([['6H', '6H', '6S'], ['4H', '5H', '7H']]).melds[1].length, 3);
});
