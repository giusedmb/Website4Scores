/* From cards read in a photo to Burraco counts. Pure functions, tested in test/. Mirrored in iOS BurracoScan.swift.
   Card codes: rank A 2-10 J Q K + suit H D C S ("10H"), "JK" for a joker, "?" when unreadable. */
const BurracoScan = {
  RANKS: ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'],
  parse(code) {
    const c = String(code || '').trim().toUpperCase();
    if (c === 'JK') return { code: 'JK', joker: true };
    const m = c.match(/^(A|10|[2-9]|J|Q|K)([HDCS])$/);
    return m ? { code: c, rank: m[1], suit: m[2], n: this.RANKS.indexOf(m[1]) + 1 } : { code: '?', unknown: true };
  },
  /* Key used by BurracoRules.CARDS */
  kind(code) {
    const c = this.parse(code);
    if (c.unknown) return null;
    if (c.joker) return 'jolly';
    return c.n === 2 ? 'two' : c.n === 1 ? 'ace' : c.n >= 8 ? 'high' : 'low';
  },
  /* 'clean' | 'semi' | 'dirty' | null (fewer than 7 cards, a card still unknown, or cards that cannot be a meld) */
  burraco(codes) {
    const cards = codes.map(c => this.parse(c));
    if (cards.length < 7 || cards.some(c => c.unknown) || !this.legal(codes)) return null;
    const jokers = cards.filter(c => c.joker).length, twos = cards.filter(c => c.n === 2), base = cards.filter(c => !c.joker && c.n !== 2);
    if (!base.length) return 'dirty';
    if (base.every(c => c.rank === base[0].rank)) { // set: every joker and 2 is wild
      return jokers + twos.length === 0 ? 'clean' : base.length >= 7 ? 'semi' : 'dirty';
    }
    const suit = base[0].suit, best = [];
    for (const aceHigh of [false, true]) {
      const ranks = new Set(base.map(c => c.n === 1 && aceHigh ? 14 : c.n));
      const own = twos.some(c => c.suit === suit);
      for (const natural of own ? [true, false] : [false]) {
        const all = new Set(ranks); if (natural) all.add(2);
        const sorted = [...all].sort((a, b) => a - b), gaps = sorted.at(-1) - sorted[0] + 1 - sorted.length;
        const wild = jokers + twos.length - (natural ? 1 : 0) + (base.length - ranks.size);
        if (gaps > wild) continue;
        let run = 1, longest = 1; for (let i = 1; i < sorted.length; i++) { run = sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1; longest = Math.max(longest, run); }
        best.push({ wild, longest });
      }
    }
    if (!best.length) return 'dirty';
    best.sort((a, b) => a.wild - b.wild || b.longest - a.longest);
    return best[0].wild === 0 ? 'clean' : best[0].longest >= 7 ? 'semi' : 'dirty';
  },
  /* false when the cards cannot be a meld (a run with a gap, or mixed ranks and suits): a sign of a misread */
  legal(codes) {
    const cards = codes.map(c => this.parse(c)), base = cards.filter(c => !c.joker && !c.unknown && c.n !== 2);
    if (codes.length < 3 || cards.some(c => c.unknown) || base.every(c => c.rank === base[0].rank)) return true;
    if (base.some(c => c.suit !== base[0].suit)) return false;
    const wild = cards.length - base.length;
    return [false, true].some(aceHigh => {
      const n = base.map(c => c.n === 1 && aceHigh ? 14 : c.n), ranks = new Set(n);
      const aces = base.filter(c => c.n === 1).length, repeated = n.length - ranks.size;
      if (repeated > (aces === 2 ? 1 : 0)) return false;
      if (repeated) { ranks.add(1); ranks.add(14); }
      return Math.max(...ranks) - Math.min(...ranks) + 1 - ranks.size <= wild;
    });
  },
  /* What is on the table was laid down legally, so an impossible meld was misread. In order: the odd suit in a run
     (a heart among diamonds), one misread card, one card of a run that was not seen (4 5 7 gets its 6).
     Only when a single answer is possible. suitsOnly: just the first.
     -> { melds, fixed: [{ meld, card, was, now }] }, where was is '' for an added card */
  repair(melds, suitsOnly = false) {
    const out = melds.map(m => [...m]), fixed = [];
    const count = code => out.flat().filter(c => c === code).length;
    const natural = c => !c.joker && c.n !== 2;
    const inOrder = codes => [1, 14].some(ace => { // laid out as a run, up or down
      const n = codes.map(x => this.parse(x)).filter(natural).map(c => c.n === 1 ? ace : c.n);
      return n.every((x, k) => !k || x > n[k - 1]) || n.every((x, k) => !k || x < n[k - 1]);
    });
    out.forEach((meld, m) => {
      if (this.legal(meld)) return;
      const cards = meld.map(c => this.parse(c)), base = cards.filter(natural);
      const allowed = next => this.legal(next) && next.every((c, i) => c === meld[i] || count(c) < 2);
      const apply = (next, added = -1) => { // added: where a new card went in
        next.forEach((now, card) => {
          const was = card === added ? '' : meld[added >= 0 && card > added ? card - 1 : card];
          if (now !== was) fixed.push({ meld: m, card, was, now });
        });
        out[m] = next;
      };
      // The suit most cards share
      const suits = {}; base.forEach(c => { suits[c.suit] = (suits[c.suit] || 0) + 1; });
      const suit = Object.keys(suits).find(s => suits[s] * 3 >= base.length * 2);
      const suited = suit && cards.map((c, i) => natural(c) ? c.rank + suit : meld[i]);
      if (suited && allowed(suited)) return apply(suited);
      if (suitsOnly) return;
      // One card with another rank or another suit. A run in order with a gap lacks a card instead: its ranks stay
      const found = new Map(), ranks = inOrder(meld) ? [] : this.RANKS.filter(r => r !== '2');
      cards.forEach((c, i) => {
        if (!natural(c)) return;
        for (const code of [...ranks.map(r => r + c.suit), ...[...'HDCS'].map(s => c.rank + s)]) {
          if (code === meld[i]) continue;
          const next = meld.map((x, k) => k === i ? code : x);
          if (!allowed(next)) continue;
          const key = [...next].sort().join();
          if (!found.has(key) || inOrder(next)) found.set(key, next);
        }
      });
      const fits = [...found.values()], tidy = fits.filter(inOrder); // a card out of place is the misread one
      if (fits.length === 1 || tidy.length === 1) return apply(tidy[0] || fits[0]);
      // One card of the run that was not seen
      if (!suited || !inOrder(suited) || suited.some((c, i) => c !== meld[i] && count(c) > 1)) return;
      const full = [], ace = suited.indexOf('A' + suit), three = suited.indexOf('3' + suit);
      const low = this.RANKS.slice(2).map(r => suited.indexOf(r + suit)).filter(i => i >= 0); // where 3, 4, 5… lie
      const up = low.every((x, k) => !k || x > low[k - 1]), down = low.every((x, k) => !k || x < low[k - 1]);
      if (ace >= 0 && three >= 0 && Math.abs(ace - three) === 1 && (ace < three ? up : down) && count('2' + suit) < 2) {
        const at = Math.max(ace, three), next = [...suited.slice(0, at), '2' + suit, ...suited.slice(at)];
        if (this.legal(next)) return apply(next, at);
      }
      for (const r of this.RANKS.filter(r => r !== '2')) { // a 2 would fit any gap as a wild card, but the rank itself is likelier
        const code = r + suit;
        if (count(code) > 1 || !this.legal([...suited, code])) continue;
        let at = suited.length;
        for (let k = 0; k <= suited.length; k++) if (inOrder([...suited.slice(0, k), code, ...suited.slice(k)])) { at = k; break; }
        full.push({ at, next: [...suited.slice(0, at), code, ...suited.slice(at)], worth: `${this.kind(code)} ${this.burraco([...suited, code])}` });
      }
      // Next to a wild card two ranks can fit: fine when they are worth the same
      if (full.length && full.every(f => f.worth === full[0].worth)) apply(full[0].next, full[0].at);
    });
    return { melds: out, fixed };
  },
  /* melds: [[code, ...], ...] -> { cards: {jolly,two,ace,high,low}, burrachi: {clean,semi,dirty}, unknown, count } */
  summarize(melds) {
    const out = { cards: { jolly: 0, two: 0, ace: 0, high: 0, low: 0 }, burrachi: { clean: 0, semi: 0, dirty: 0 }, unknown: 0, count: 0 };
    for (const meld of melds) {
      for (const code of meld) { out.count++; const k = this.kind(code); k ? out.cards[k]++ : out.unknown++; }
      const b = this.burraco(meld); if (b) out.burrachi[b]++;
    }
    return out;
  },
  /* Codes appearing more often than two decks allow: a sign of a misread. */
  impossible(melds) {
    const seen = {}; melds.flat().forEach(c => { const k = this.parse(c).code; if (k !== '?') seen[k] = (seen[k] || 0) + 1; });
    return Object.keys(seen).filter(k => seen[k] > (k === 'JK' ? 4 : 2));
  }
};
if (typeof module !== 'undefined') module.exports = { BurracoScan };
