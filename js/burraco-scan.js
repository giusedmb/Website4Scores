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
