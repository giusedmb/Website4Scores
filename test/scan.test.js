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
