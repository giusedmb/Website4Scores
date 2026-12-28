const test = require('node:test'), assert = require('node:assert');
process.env.OPENROUTER_API_KEY = 'test'; process.env.SCAN_MODELS = 'first,second';
const handler = require('../api/scan.js');
handler.pause = 0;
console.error = () => {};

async function call(replies, body = { image: 'data:image/jpeg;base64,AAAA', kind: 'table' }, method = 'POST') {
  const asked = []; let status, json;
  global.fetch = async (url, o) => { asked.push(JSON.parse(o.body).model); const r = replies.shift(); return new Response(JSON.stringify(r.body || {}), { status: r.status || 200 }); };
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(j) { json = j; } };
  await handler({ method, body }, res);
  return { status, json, asked };
}
const says = content => ({ body: { choices: [{ message: { content } }] } });

test('reads the melds, also when the model wraps the JSON in text', async () => {
  const r = await call([says('```json\n{"melds":[["4H","5h","zz"],[]]}\n```')]);
  assert.deepStrictEqual([r.status, r.json.melds, r.asked], [200, [['4H', '5H', '?']], ['first']]);
});
test('goes to the second model when the first is busy or answers nonsense', async () => {
  for (const bad of [{ status: 429 }, { status: 500 }, says('sorry')]) {
    const r = await call([bad, says('{"melds":[]}')]);
    assert.deepStrictEqual([r.status, r.json.model], [200, 'second']);
  }
});
test('errors', async () => {
  assert.strictEqual((await call(Array(30).fill({ status: 429 }))).status, 429);
  assert.strictEqual((await call([says('no'), says('no')])).status, 502);
  assert.strictEqual((await call([], { image: 'http://x', kind: 'table' })).status, 400);
  assert.strictEqual((await call([], {}, 'GET')).status, 405);
});
test('asks busy models again, stops at the daily limit', async () => {
  const again = await call([{ status: 429 }, { status: 503 }, says('{"melds":[["KS"]]}')]);
  assert.deepStrictEqual([again.status, again.asked], [200, ['first', 'second', 'first']]);
  const daily = await call([{ status: 429, body: { error: { message: 'Rate limit exceeded: free-models-per-day' } } }]);
  assert.deepStrictEqual([daily.status, daily.asked], [429, ['first']]);
});
test('groq goes first when its key is set, the shared models are the reserve', async () => {
  process.env.GROQ_API_KEY = 'g';
  try {
    const r = await call([{ status: 429 }, says('{"melds":[["KS"]]}')]);
    assert.deepStrictEqual([r.status, r.asked], [200, ['qwen/qwen3.8-27b', 'first']]);
  } finally { delete process.env.GROQ_API_KEY; }
});
test('an impossible meld is looked at again, then by the next model, then returned as it is', async () => {
  const gap = says('{"melds":[["AD","KD","QD","JD","10D","8D","6D"]]}'), good = says('{"melds":[["AD","KD","QD","JD","10D","9D","8D"]]}');
  assert.deepStrictEqual((await call([gap, good])).asked, ['first', 'first']);
  const second = await call([gap, gap, good]);
  assert.deepStrictEqual([second.asked, second.json.melds[0][6]], [['first', 'first', 'second'], '8D']);
  const none = await call([gap, gap, gap, gap]);
  assert.deepStrictEqual([none.status, none.json.melds[0][6]], [200, '6D']);
});
test('an odd suit in a run is corrected at once and reported', async () => {
  const r = await call([says('{"melds":[["AD","KH","QD","JD"]]}')]);
  assert.deepStrictEqual([r.asked, r.json.melds, r.json.fixed], [['first'], [['AD', 'KD', 'QD', 'JD']], [{ meld: 0, card: 1, was: 'KH', now: 'KD' }]]);
});
test('a missing card is added only after a second look', async () => {
  const gap = says('{"melds":[["4H","5H","7H"]]}'), r = await call([gap, gap]);
  assert.deepStrictEqual([r.asked, r.json.melds, r.json.fixed[0].was], [['first', 'first'], [['4H', '5H', '6H', '7H']], '']);
});
