/* POST { image: "data:image/jpeg;base64,...", kind: "table" | "hand" } -> { melds: [["4H", ...], ...], model }
   Free open models. GROQ_API_KEY: asked first, its free limit belongs to the account alone. OPENROUTER_API_KEY: the reserve,
   shared with everybody and often busy; SCAN_MODELS (comma separated) replaces its default list. One key is enough. */
const { BurracoScan } = require('../js/burraco-scan.js');
const MODELS = (process.env.SCAN_MODELS || ['particle-ai/particle-1:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free', 'nvidia/nemotron-3.5-super-vl:free'].join()).split(',').map(s => s.trim()).filter(Boolean);
const ROUNDS = 15; // free places come and go within seconds, so keep asking until the time is over
const PROMPT = {
  table: 'The photo shows the melds laid on the table by one side in the Italian card game Burraco (two French-suited decks with jokers). Each meld is a row or fan of overlapping cards. List every meld separately, and its cards in order. Identify each card from the visible corner index, one entry per physical card. Cards can lie sideways or upside down: turn each one upright in your mind before reading its corner, and count the large pips when they are visible. A meld is either cards of the same rank, or a run of one suit with consecutive ranks (A K Q J 10 9 8 7 6 5 4 3 2 A) where one 2 or joker can replace a missing card. If a card you read breaks the run, look at it again: a 9 on its side is easily taken for a 6 or an 8. Report what the photo shows after this second look.',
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

const GROQ_MODEL = 'qwen/qwen3.8-27b';
const services = () => [
  ...(process.env.GROQ_API_KEY ? [{ model: GROQ_MODEL, name: 'groq ' + GROQ_MODEL, url: 'https://api.groq.com/openai/v1/chat/completions', key: process.env.GROQ_API_KEY, extra: { reasoning_effort: 'none', max_completion_tokens: 2000 } }] : []),
  ...(process.env.OPENROUTER_API_KEY ? MODELS.map(model => ({ model, name: model, url: 'https://openrouter.ai/api/v1/chat/completions', key: process.env.OPENROUTER_API_KEY, extra: { reasoning: { enabled: false }, max_tokens: 3000 } })) : [])
];

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const list = services();
  if (!list.length) return res.status(503).json({ error: 'not_configured' });
  const { image, kind } = req.body || {};
  if (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 4e6 || !PROMPT[kind]) return res.status(400).json({ error: 'bad_request' });
  let busy = false, doubt = null; // doubt: a reading with a meld that cannot exist, used if nobody does better
  let end = Date.now() + 54000; // Vercel stops the function at 60 seconds
  const tried = [], out = new Set(); // models that will not work for this photo
  const question = { role: 'user', content: [{ type: 'image_url', image_url: { url: image } }, { type: 'text', text: PROMPT[kind] + FORMAT }] };
  const wrong = melds => kind === 'table' ? melds.filter(m => !BurracoScan.legal(m)) : [];
  for (let round = 0; round < ROUNDS; round++) {
    if (round) { if (end - Date.now() < handler.pause + 8000) break; await new Promise(done => setTimeout(done, handler.pause)); }
    for (const { model, name, url, key, extra } of list) {
      if (end - Date.now() < 4000) break;
      if (out.has(name)) continue;
      try {
        const messages = [question];
        for (let look = 0; look < 2; look++) {
          const r = await fetch(url, {
            method: 'POST', signal: AbortSignal.timeout(Math.max(1000, Math.min(20000, end - Date.now()))),
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            // Thinking off: reading corners does not need it and it takes longer than the time allowed
            body: JSON.stringify({ model, temperature: 0, ...extra, messages })
          });
          const data = await r.json(), code = r.ok ? data.error?.code : r.status;
          if (code) {
            const why = JSON.stringify(data.error || data).slice(0, 400);
            console.error('scan', name, code, why);
            tried.push(`${name} ${code}`);
            if (/free-models-per-day/.test(why)) { busy = true; MODELS.forEach(m => out.add(m)); }
            else if (code === 429 || code >= 500) busy = true; else out.add(name);
            break;
          }
          const text = data.choices?.[0]?.message?.content, read = readMelds(typeof text === 'string' ? text : '');
          // An odd suit in a run has one answer; a wrong or missing rank deserves a second look first
          const { melds, fixed } = kind === 'table' ? BurracoScan.repair(read, !look) : { melds: read, fixed: [] }, bad = wrong(melds);
          if (!bad.length) return res.status(200).json({ melds, fixed, model: name });
          tried.push(`${name} doubt ${bad.map(m => m.join(' ')).join(' / ')}`);
          if (!doubt) { doubt = { read, model: name }; end = Math.min(end, Date.now() + 20000); } // do not keep the player waiting
          if (look) out.add(name);
          messages.push({ role: 'assistant', content: text }, { role: 'user', content: `This cannot be a meld: ${bad.map(m => m.join(' ')).join(' / ')}. What is on the table is always legal, so a card was misread, probably one lying sideways (6, 8 and 9 look alike), or a card of a run was missed because it is partly covered. Look at those cards again in the photo, count their pips, do not add cards you cannot see, and reply with the full corrected JSON for all the melds.` });
        }
      } catch (e) { console.error('scan', name, e.message); tried.push(`${name} ${e.name === 'TimeoutError' ? 'timeout' : 'unreadable'}`); out.add(name); }
    }
    if (doubt || !busy || list.every(x => out.has(x.name))) break;
  }
  if (doubt) return res.status(200).json({ ...BurracoScan.repair(doubt.read), model: doubt.model, tried });
  return res.status(busy ? 429 : 502).json({ error: busy ? 'busy' : 'unreadable', tried });
}
handler.pause = 3000; // ms before asking the busy models again
module.exports = handler;
module.exports.readMelds = readMelds;
