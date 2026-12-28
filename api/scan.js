/* POST { image: "data:image/jpeg;base64,...", kind: "table" | "hand" } -> { melds: [["4H", ...], ...], model }
   Free open models through OpenRouter. Set OPENROUTER_API_KEY in Vercel; SCAN_MODELS (comma separated) replaces the default list. */
const { BurracoScan } = require('../js/burraco-scan.js');
const MODELS = (process.env.SCAN_MODELS || ['particle-ai/particle-1:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free', 'nvidia/nemotron-3.5-super-vl:free'].join()).split(',').map(s => s.trim()).filter(Boolean);
const ROUNDS = 15; // free places come and go within seconds, so keep asking until the time is over
const PROMPT = {
  table: 'The photo shows the melds laid on the table by one side in the Italian card game Burraco (two French-suited decks with jokers). Each meld is a row or fan of overlapping cards. List every meld separately, and its cards in order. Identify each card from the visible corner index, one entry per physical card.',
  hand: 'The photo shows the cards left in a player\'s hand (two French-suited decks with jokers). List every card, all in one single meld, one entry per physical card.'
};
const FORMAT = ' Card codes: rank (A,2,3,4,5,6,7,8,9,10,J,Q,K) followed by suit (H hearts, D diamonds, C clubs, S spades), for example 10H or KS. Use JK for a joker. Use ? for a card that is present but that you cannot read with confidence: never guess from the neighbours. Do not invent hidden cards. Reply with JSON only: {"melds":[["4H","5H","?"],["KS","KD","JK"]]}. If there are no cards reply {"melds":[]}.';

function readMelds(text) {
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  if (from < 0 || to < from) throw new Error('no json');
  const data = JSON.parse(text.slice(from, to + 1));
  if (!Array.isArray(data.melds)) throw new Error('no melds');
  const melds = data.melds.filter(Array.isArray).map(m => m.slice(0, 40).map(c => BurracoScan.parse(c).code)).filter(m => m.length).slice(0, 40);
  if (melds.flat().length > 108) throw new Error('too many cards');
  return melds;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!process.env.OPENROUTER_API_KEY) return res.status(503).json({ error: 'not_configured' });
  const { image, kind } = req.body || {};
  if (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 4e6 || !PROMPT[kind]) return res.status(400).json({ error: 'bad_request' });
  let busy = false;
  const end = Date.now() + 54000; // Vercel stops the function at 60 seconds
  const tried = [], out = new Set(); // models that will not work for this photo
  for (let round = 0; round < ROUNDS; round++) {
    if (round) { if (end - Date.now() < handler.pause + 8000) break; await new Promise(done => setTimeout(done, handler.pause)); }
    for (const model of MODELS) {
      const left = end - Date.now();
      if (left < 4000) break;
      if (out.has(model)) continue;
      try {
        const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST', signal: AbortSignal.timeout(Math.min(20000, left)),
          headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
          // Thinking off: reading corners does not need it and it takes longer than the time allowed
          body: JSON.stringify({ model, temperature: 0, max_tokens: 3000, reasoning: { enabled: false }, messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: image } }, { type: 'text', text: PROMPT[kind] + FORMAT }] }] })
        });
        const data = await r.json(), code = r.ok ? data.error?.code : r.status;
        if (code) {
          const why = JSON.stringify(data.error || data).slice(0, 400);
          console.error('scan', model, code, why);
          tried.push(`${model} ${code}`);
          if (/free-models-per-day/.test(why)) return res.status(429).json({ error: 'busy', reason: 'daily', tried });
          if (code === 429 || code >= 500) busy = true; else out.add(model);
          continue;
        }
        const text = data.choices?.[0]?.message?.content;
        return res.status(200).json({ melds: readMelds(typeof text === 'string' ? text : ''), model });
      } catch (e) { console.error('scan', model, e.message); tried.push(`${model} ${e.name === 'TimeoutError' ? 'timeout' : 'unreadable'}`); out.add(model); }
    }
    if (!busy) break;
  }
  return res.status(busy ? 429 : 502).json({ error: busy ? 'busy' : 'unreadable', tried });
}
handler.pause = 3000; // ms before asking the busy models again
module.exports = handler;
module.exports.readMelds = readMelds;
