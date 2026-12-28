/* Burraco screens. Card values and validation live in burraco-rules.js, photo reading in burraco-scan.js. */
{
  const R = BurracoRules;
  const GID = 'burraco';
  const state = () => Store.state.burracoGame; // read it fresh: undo replaces the object
  const hands = n => n === 1 ? '1 mano' : `${n} mani`;
  const cardsWord = n => n === 1 ? '1 carta' : `${n} carte`;

  // The three ways to split four players into two pairs
  const sidesFor = (ids, pairing = 0) => {
    if (ids.length !== 4) return ids.map(id => [id]);
    const [a, b, c, d] = ids;
    return [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]][pairing];
  };
  const sideName = ids => ids.map(id => Store.getPlayerName(id)).join(' e ');

  /* ---------- End of game ---------- */

  function finishGame(winner) {
    const game = state();
    App.finish(GID, {
      winner: winner?.name,
      rows: R.standings(game).map(({ side, total }) => ({ name: side.name, score: plain(total), win: side.id === winner?.id })),
      note: `Burraco a ${game.targetScore}, ${hands(game.rounds.length)}`
    });
  }

  // Adding, editing and deleting a hand can all decide the match
  function commit(message, fn) {
    App.commit(GID, message, fn);
    const winner = R.matchWinner(state());
    if (winner) finishGame(winner);
  }

  function endGame() {
    const game = state();
    if (!game) return;
    if (!game.rounds.length) { Store.state.burracoGame = null; Store.save(); App.goBack(); return; }
    App.undoData = null; // so that undoing the end does not also undo the last hand
    finishGame(R.leader(game));
  }

  /* ---------- Saved hands ---------- */

  function breakdown(side, round) {
    const e = R.normalize(round.entries[side.id], side, round.closer);
    const s = R.score(e, side, round.closer);
    const line = (label, value) => `<div class="bur-line"><span>${label}</span><span class="${tone(value)}">${signed(value)}</span></div>`;
    const lines = (items, counts, sign, suffix = '') => items.filter(i => counts[i.key] > 0).map(i => line(`${counts[i.key]} × ${i.label}${suffix}`, sign * counts[i.key] * i.points)).join('');
    const table = R.isTotal(e, 'table') ? (s.table ? line('Carte calate', s.table) : '') : lines(R.CARDS, e.table, 1);
    const hand = R.isTotal(e, 'hand') ? (s.hand ? line('Carte in mano', -s.hand) : '') : lines(R.CARDS, e.hand, -1, ' in mano');
    const all = lines(R.BURRACHI.map(b => ({ ...b, label: `Burraco ${b.label.toLowerCase()}` })), e.burrachi, 1) + table
      + (s.closing ? line('Chiusura', s.closing) : '') + hand + (s.pozzetto ? line('Pozzetto non preso', -s.pozzetto) : '');
    return `<div class="card"><div class="bur-line"><strong class="t-title">${esc(side.name)}</strong><span class="t-metric-sm ${tone(s.net)}">${signed(s.net)}</span></div>${all || '<p class="muted">Nessun punto</p>'}</div>`;
  }

  function openRound(roundId) {
    const game = state(), i = game.rounds.findIndex(r => r.id === roundId), round = game.rounds[i];
    if (!round) return;
    const closer = game.sides.find(s => s.id === round.closer);
    const s = UI.sheet({
      title: `Mano ${i + 1}`,
      render: () => ({
        body: `<p class="muted">${closer ? `Ha chiuso: ${esc(closer.name)}` : 'Nessuno ha chiuso'}</p>${game.sides.map(side => breakdown(side, round)).join('')}`,
        foot: '<div class="grid-2"><button type="button" class="btn" data-edit>Modifica</button><button type="button" class="btn btn-danger" data-delete>Elimina</button></div>'
      })
    });
    UI.on(s.root, '[data-edit]', () => openHand(roundId));
    UI.on(s.root, '[data-delete]', () => {
      UI.closeSheet(true);
      commit('Mano eliminata', g => { g.rounds = g.rounds.filter(r => r.id !== roundId); });
    });
  }

  function openRules() {
    const row = (label, value, cls = '') => `<div class="bur-line"><span>${label}</span><span class="${cls}">${value}</span></div>`;
    const name = i => i.hint ? `${i.label} <span class="muted t-small">${i.hint}</span>` : i.label;
    UI.sheet({
      title: 'Valori e regole',
      render: () => ({
        body: `<div class="card"><h3 class="t-title">Valore delle carte</h3>${R.CARDS.map(c => row(name(c), c.points)).join('')}</div>
          <div class="card"><h3 class="t-title">Si aggiungono</h3>${R.BURRACHI.map(b => row(`Burraco ${b.label.toLowerCase()} <span class="muted t-small">${b.hint}</span>`, `+${b.points}`, 'pos')).join('')}${row('Chiusura', `+${R.CLOSING}`, 'pos')}</div>
          <div class="card"><h3 class="t-title">Si tolgono</h3>${row('Carte rimaste in mano', 'il loro valore', 'neg')}${row('Pozzetto non preso', `−${R.POZZETTO}`, 'neg')}</div>
          <p class="muted t-small">Il punteggio può andare sotto zero. Se il pozzetto è stato preso ma non ancora guardato, segna «Pozzetto preso» e conta le sue carte tra quelle in mano.</p>
          <p class="muted t-small">A fine mano, se qualcuno ha raggiunto l’obiettivo vince chi ha più punti. In caso di parità si gioca un’altra mano.</p>`
      })
    });
  }

  /* ---------- Cards in the photo check ---------- */

  const SUITS = { H: ['♥', 'cuori'], D: ['♦', 'quadri'], C: ['♣', 'fiori'], S: ['♠', 'picche'] };
  const glyph = s => `${SUITS[s][0]}\uFE0E`; // text form: iOS would draw an emoji
  const cardButton = (code, m, i, on) => {
    const c = BurracoScan.parse(code);
    const face = c.unknown ? '?' : c.joker ? '★' : `<span>${c.rank}</span><span>${glyph(c.suit)}</span>`;
    const label = c.unknown ? 'Carta non riconosciuta' : c.joker ? 'Jolly' : `${c.rank} di ${SUITS[c.suit][1]}`;
    const cls = c.unknown ? 'bur-card-unknown' : (c.suit === 'H' || c.suit === 'D') ? 'bur-card-red' : '';
    return `<button type="button" class="bur-card ${cls} ${on ? 'bur-card-on' : ''}" data-card="${m}:${i}" aria-label="${label}, tocca per correggere">${face}</button>`;
  };

  // Long side at most 1600px, and a data URL the server accepts
  async function shrink(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    let side = 1600, url;
    do {
      const k = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (let q = .85; q > .4; q -= .15) { url = canvas.toDataURL('image/jpeg', q); if (url.length < 4e6) break; }
      side *= .75;
    } while (url.length >= 4e6);
    bitmap.close?.();
    return url;
  }

  const scanError = status => status === 429 ? 'Il servizio gratuito è occupato. Riprova tra un minuto o scrivi i punti.'
    : status === 503 ? 'La lettura delle foto non è ancora attiva su questo sito. Scrivi i punti o conta le carte.'
    : 'Non sono riuscito a leggere le carte. Riprova con più luce e le carte ben allargate, oppure scrivi i punti.';

  /* ---------- Hand entry ---------- */

  // A new draft starts in "Totale" mode
  const newDraft = game => {
    const draft = R.emptyDraft(game);
    Object.values(draft.entries).forEach(e => { e.tablePoints = 0; e.handPoints = 0; });
    return draft;
  };

  function openHand(roundId = null) {
    document.querySelector('.toast')?.remove(); // it would cover the sheet, and its undo would drop the new draft
    const game = state();
    const index = roundId ? game.rounds.findIndex(r => r.id === roundId) : -1;
    const isEdit = index >= 0;
    const number = isEdit ? index + 1 : game.rounds.length + 1;
    const draft = isEdit ? clone({ closer: game.rounds[index].closer, entries: game.rounds[index].entries }) : clone(game.draft) || newDraft(game);
    const sides = game.sides;

    let current = 0, view = 'entry', error = '', saving = false;
    let photoMode = {};             // `${side}:${group}` -> true while "Foto" is selected
    let scan = null;                // {group, melds, pick, message}
    let token = 0, controller = null;
    let sheet = null, input = null;

    const side = () => sides[current];
    const entry = () => draft.entries[side().id];
    const persist = () => { if (!isEdit) { state().draft = clone(draft); Store.save(); } };
    const stopScan = () => { token++; controller?.abort(); controller = null; };
    const net = () => R.score(entry(), side(), draft.closer).net;
    const mode = group => photoMode[`${current}:${group}`] ? 'foto' : R.isTotal(entry(), group) ? 'tot' : 'conta';

    /* --- entry view --- */

    const cardsSection = group => {
      const e = entry(), m = mode(group), total = group === 'table';
      const seg = UI.seg(`mode-${group}`, [['tot', 'Totale'], ['conta', 'Conta'], ['foto', 'Foto']], m);
      let content;
      if (m === 'tot') {
        content = `<label class="row bur-total"><span>${total ? 'Punti delle carte<br><span class="muted t-small">senza i bonus</span>' : 'Punti rimasti'}</span><input class="field field-num" data-total="${group}" inputmode="numeric" autocomplete="off" maxlength="4" value="${e[`${group}Points`] || ''}" placeholder="0"></label>`;
      } else if (m === 'conta') {
        content = R.CARDS.map(c => {
          const value = e[group][c.key], max = c.max - (R.used(game, draft, c.key) - value);
          return `<div class="row"><span>${c.label} <span class="muted t-small">${c.points}</span></span>${UI.stepper(`${group}:${c.key}`, value, `${c.label}${total ? '' : ' in mano'}`, { max })}</div>`;
        }).join('');
      } else {
        const help = !Store.state.burracoPhotoNotice
          ? 'La foto viene inviata a un servizio esterno gratuito che legge le carte. Allarga i burrachi: di ogni carta deve vedersi l’angolo.'
          : total ? 'Allarga i burrachi: di ogni carta deve vedersi l’angolo.' : `Nella foto ${side().playerIds.length > 1 ? 'metti le carte di entrambi i compagni' : 'metti tutte le carte rimaste'}, con l’angolo in vista.`;
        content = `<p class="muted t-small">${help}</p><button type="button" class="btn" data-photo="${group}">${icon('camera')}${total ? 'Foto delle carte calate' : 'Foto delle carte in mano'}</button>`;
      }
      return `<div class="row"><h3 class="t-title">${total ? 'Carte calate' : 'In mano'}</h3>${seg}</div>${content}`;
    };

    const entryView = () => {
      const s = side(), e = entry(), closed = draft.closer === s.id, pairSide = s.playerIds.length > 1;
      const closers = [...sides.map(x => [x.id, esc(x.name)]), ['none', 'Nessuno']];
      const tiles = R.BURRACHI.map(b => `<div class="tile"><button type="button" data-tile="${b.key}" data-by="1" aria-label="Aggiungi burraco ${b.label.toLowerCase()}, ora ${e.burrachi[b.key]}"><span class="t-metric-sm">${e.burrachi[b.key]}</span><span class="t-small">${b.label}</span><span class="t-small muted">+${b.points}</span></button><button type="button" data-tile="${b.key}" data-by="-1" aria-label="Togli burraco ${b.label.toLowerCase()}" ${e.burrachi[b.key] ? '' : 'disabled'}>−</button></div>`).join('');
      let hand;
      if (closed && !pairSide) hand = '<h3 class="t-title">In mano</h3><p class="muted">Nessuna carta: ha chiuso. Chiusura +100.</p>';
      else {
        hand = cardsSection('hand') + (closed
          ? '<p class="muted t-small">Conta le carte rimaste al compagno. Chiusura +100.</p>'
          : UI.seg('poz', [[1, 'Pozzetto preso'], [0, `Non preso −${R.POZZETTO}`]], e.pozzettoTaken ? 1 : 0));
      }
      const last = current === sides.length - 1;
      return {
        body: `<div><p class="muted t-small">Chi ha chiuso?</p><div class="bur-closer ${sides.length > 2 ? 'bur-closer-grid seg' : ''}">${sides.length > 2
          ? closers.map(([v, l]) => `<button type="button" data-seg="closer" data-val="${v}" aria-pressed="${v === draft.closer}">${l}</button>`).join('')
          : UI.seg('closer', closers, draft.closer)}</div></div>
          <div class="grid-3">${tiles}</div>
          <div class="card">${cardsSection('table')}</div>
          <div class="card">${hand}</div>`,
        foot: `${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}<div class="bur-foot-row">${current ? '<button type="button" class="btn" data-prev>Indietro</button>' : ''}<button type="button" class="btn btn-primary" data-next>${last ? (isEdit ? 'Salva modifiche' : 'Salva mano') : `<span class="clip">Avanti: ${esc(sides[current + 1].name)}</span>`}</button></div>`
      };
    };

    /* --- photo views --- */

    const readingView = () => ({
      body: '<div class="card aura-sky" role="status"><h3 class="t-title">Leggo le carte</h3><p class="muted">Può volerci fino a un minuto.</p></div>',
      foot: '<button type="button" class="btn" data-scan-cancel>Annulla</button>'
    });

    const failedView = () => ({
      body: `<div class="card aura-peach" role="alert"><h3 class="t-title">${scan.melds ? 'Nessuna carta trovata' : 'Foto non letta'}</h3><p>${esc(scan.message)}</p></div>`,
      foot: '<button type="button" class="btn btn-primary" data-retry>Scegli un’altra foto</button><div class="grid-2"><button type="button" class="btn" data-scan-cancel>Indietro</button><button type="button" class="btn" data-type>Scrivi i punti</button></div>'
    });

    const picker = () => {
      const p = scan.pick;
      const ranks = BurracoScan.RANKS.map(r => `<button type="button" data-rank="${r}" aria-pressed="${p.rank === r}">${r}</button>`).join('');
      const suits = Object.keys(SUITS).map(s => `<button type="button" class="${s === 'H' || s === 'D' ? 'bur-red' : ''}" data-suit="${s}" aria-label="${SUITS[s][1]}" aria-pressed="${p.suit === s}">${glyph(s)}</button>`).join('');
      return `<p class="t-small muted">${p.i === null ? 'Nuova carta: scegli valore e seme' : p.rank && p.suit || p.joker ? 'Correggi la carta' : 'Scegli valore e seme'}</p>
        <div class="bur-ranks">${ranks}<button type="button" data-joker aria-pressed="${!!p.joker}" aria-label="Jolly">★</button></div>
        <div class="bur-suits">${suits}</div>
        <div class="grid-2"><button type="button" class="btn btn-danger" data-remove-card ${p.i === null ? 'disabled' : ''}>Elimina carta</button><button type="button" class="btn" data-pick-done>Fatto</button></div>`;
    };

    const checkView = () => {
      const table = scan.group === 'table', p = scan.pick;
      const sum = BurracoScan.summarize(scan.melds);
      const bad = BurracoScan.impossible(scan.melds).map(code => { const c = BurracoScan.parse(code); return c.joker ? 'jolly (più di 4)' : `${c.rank}${glyph(c.suit)} (più di 2)`; });
      const short = code => { const c = BurracoScan.parse(code); return `${c.rank}${glyph(c.suit)}`; };
      const fixed = (scan.fixed || []).filter(f => scan.melds[f.meld]?.[f.card] === f.now).map(f => f.was ? `${short(f.was)} → ${short(f.now)}` : `aggiunta ${short(f.now)}`);
      let points = 0;
      const melds = scan.melds.map((meld, m) => {
        const one = BurracoScan.summarize([meld]), value = R.sum(R.CARDS, one.cards);
        const kind = table && R.BURRACHI.find(b => one.burrachi[b.key]);
        points += value + (kind ? kind.points : 0);
        const title = !table ? 'Carte in mano' : !BurracoScan.legal(meld) ? 'Da controllare' : kind ? `Burraco ${kind.label.toLowerCase()}` : cardsWord(meld.length);
        return `<div data-meld="${m}"><div class="bur-meld-head"><span>${title}</span><span>${value}${kind ? ` +${kind.points}` : ''}</span><button type="button" class="btn-icon" data-add-card="${m}" aria-label="Aggiungi una carta al gruppo ${m + 1}">${icon('plus')}</button>${table ? `<button type="button" class="btn-icon" data-remove-meld="${m}" aria-label="Togli il gruppo ${m + 1}">${icon('trash')}</button>` : ''}</div>
          <div class="bur-meld">${meld.map((code, i) => cardButton(code, m, i, p && p.m === m && p.i === i)).join('')}</div></div>`;
      }).join('');
      const total = `<div class="bur-line"><h3 class="t-title">${table ? 'Totale con i bonus' : 'Totale da togliere'}</h3><span class="${sum.unknown ? 'muted' : 't-metric-sm'}">${sum.unknown ? 'Da confermare' : points}</span></div>`;
      return {
        body: `<div><h3 class="t-title">${sum.unknown ? (sum.unknown === 1 ? 'Una carta da correggere' : `${sum.unknown} carte da correggere`) : 'Controlla le carte'}</h3><p class="muted t-small">${cardsWord(sum.count)} lette. Confronta il numero con ${table ? 'il tavolo' : 'le carte in mano'} e tocca quelle sbagliate.</p></div>
          ${fixed.length ? `<p class="muted t-small" role="status">Corretto secondo le regole: ${fixed.join(', ')}. Controlla.</p>` : ''}
          ${bad.length ? `<p class="error" role="alert">Lettura impossibile con due mazzi: ${bad.join(', ')}. Controlla.</p>` : ''}
          <div class="bur-felt">${melds || '<p class="t-small">Nessuna carta.</p>'}</div>
          ${table ? '<button type="button" class="btn" data-add-meld>Aggiungi un gruppo</button>' : ''}
          <div class="card">${total}</div>`,
        foot: p ? picker() : `${sum.unknown ? '<p class="t-small muted">Correggi o elimina le carte con il punto interrogativo.</p>' : ''}<div class="bur-foot-row"><button type="button" class="btn" data-scan-cancel>Indietro</button><button type="button" class="btn btn-primary" data-use ${sum.unknown || !sum.count ? 'disabled' : ''}>Usa questi punti</button></div>`
      };
    };

    const render = () => ({ entry: entryView, reading: readingView, failed: failedView, check: checkView })[view]();

    // The sheet header carries the side and its live score
    const paintHead = () => {
      const n = net(), el = sheet.root.querySelector('[data-live="net"]');
      sheet.root.querySelector('[data-title]').innerHTML = `<span class="muted t-small">Mano ${number}</span><span>${esc(side().name)}</span>`;
      el.textContent = signed(n); el.className = `t-metric-sm ${tone(n)}`;
    };
    const redraw = opts => { sheet.update(opts); paintHead(); };
    const show = (next, opts) => { view = next; redraw(opts); };
    const goSide = i => { stopScan(); current = i; view = 'entry'; redraw({ top: true }); };
    const changed = () => { error = ''; persist(); redraw(); };

    async function read(file, group) {
      stopScan();
      const mine = token;
      const stale = () => mine !== token || !sheet.root.isConnected;
      scan = { group, melds: null, pick: null, message: '' };
      controller = new AbortController();
      const signal = controller.signal;
      const fail = message => { scan.message = message; show('failed', { top: true }); };
      show('reading', { top: true });

      let image;
      try { image = await shrink(file); } catch { if (!stale()) fail('Non riesco ad aprire questa immagine. Scegline un’altra o scrivi i punti.'); return; }
      if (stale()) return;
      if (!navigator.onLine) return fail('Sei offline. Scrivi i punti o riprova quando torna la rete.');
      Store.state.burracoPhotoNotice = true; Store.save();

      try {
        const res = await fetch('api/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image, kind: group }), signal });
        if (stale()) return;
        if (!res.ok) return fail(scanError(res.status));
        const data = await res.json();
        if (stale()) return;
        if (!Array.isArray(data.melds)) return fail(scanError());
        let melds = data.melds.filter(Array.isArray).map(m => m.map(c => BurracoScan.parse(c).code)).filter(m => m.length);
        if (group === 'hand' && melds.length) melds = [melds.flat()];
        scan.melds = melds;
        scan.fixed = Array.isArray(data.fixed) ? data.fixed : [];
        if (!melds.length) return fail('Nella foto non vedo carte. Riprova più da vicino, oppure scrivi i punti.');
        show('check', { top: true });
      } catch (e) {
        if (stale()) return;
        fail(e instanceof TypeError ? 'Non riesco a raggiungere il servizio. Controlla la rete o scrivi i punti.' : scanError());
      }
    }

    /* --- picker --- */

    const openPicker = (m, i) => {
      const c = i === null ? {} : BurracoScan.parse(scan.melds[m][i]);
      scan.pick = { m, i, rank: c.rank || null, suit: c.suit || null, joker: !!c.joker };
      redraw();
      // the picker shortens the body: keep the card (or the group) in sight
      root.querySelector(i === null ? `[data-meld="${m}"]` : `[data-card="${m}:${i}"]`)?.scrollIntoView({ block: 'nearest' });
    };
    const dropEmpty = () => { scan.melds = scan.melds.filter(m => m.length); };
    const setCard = code => {
      const p = scan.pick;
      if (p.i === null) p.i = scan.melds[p.m].push(code) - 1; else scan.melds[p.m][p.i] = code;
    };

    /* --- save --- */

    async function save() {
      if (saving) return;
      const problem = R.validate(game, draft);
      if (problem) {
        haptic('error'); error = problem.message;
        if (problem.sideId) current = sides.findIndex(s => s.id === problem.sideId);
        return redraw({ top: !!problem.sideId });
      }
      saving = true;
      const forgotten = sides.filter(s => s.id !== draft.closer && R.score(draft.entries[s.id], s, draft.closer).hand === 0);
      if (forgotten.length) {
        const ok = await UI.confirm({ title: 'Nessuna carta in mano?', text: `Non hai segnato carte rimaste per ${forgotten.map(s => s.name).join(', ')}.`, ok: 'Salva così', cancel: 'Controlla' });
        if (!sheet.root.isConnected) return;
        if (!ok) { saving = false; return goSide(sides.indexOf(forgotten[0])); }
      }
      const entries = {};
      sides.forEach(s => { entries[s.id] = R.normalize(draft.entries[s.id], s, draft.closer); });
      const round = { id: isEdit ? roundId : uuid(), closer: draft.closer, entries };
      stopScan();
      UI.closeSheet(true);
      commit(isEdit ? 'Mano modificata' : 'Mano salvata', g => {
        if (isEdit) g.rounds = g.rounds.map(r => r.id === roundId ? round : r);
        else { g.rounds.push(round); g.draft = null; }
      });
    }

    sheet = UI.sheet({ title: `Mano ${number}`, render, onClose: () => { stopScan(); App.refresh(); } });
    const root = sheet.root;
    root.classList.add('bur-sheet');
    root.querySelector('.sheet-head [data-close]').insertAdjacentHTML('beforebegin', '<span data-live="net" aria-live="polite"></span>');
    input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true;
    root.append(input);
    paintHead();

    const choosePhoto = group => { input.dataset.group = group; input.click(); };
    input.addEventListener('change', () => {
      const file = input.files[0], group = input.dataset.group;
      input.value = '';
      if (file) read(file, group);
    });

    UI.on(root, '[data-seg]', b => {
      haptic();
      const k = b.dataset.seg, v = b.dataset.val, e = entry();
      if (k === 'closer') { draft.closer = v; return changed(); }
      if (k === 'poz') { e.pozzettoTaken = v === '1'; return changed(); }
      const group = k.slice(5), key = `${current}:${group}`;
      photoMode[key] = v === 'foto';
      if (v === 'foto') { error = ''; return redraw(); }
      // Counts stay in the entry until a total is typed, so switching back and forth loses nothing
      if (v === 'tot' && !R.isTotal(e, group)) e[`${group}Points`] = R.sum(R.CARDS, e[group]);
      else if (v === 'conta' && R.isTotal(e, group)) delete e[`${group}Points`];
      else return redraw();
      changed();
    });
    UI.on(root, '[data-tile]', b => {
      haptic();
      const e = entry(), k = b.dataset.tile;
      e.burrachi[k] = Math.max(0, Math.min(15, e.burrachi[k] + Number(b.dataset.by))); // 108 cards make at most 15
      changed();
    });
    UI.on(root, '[data-step]', b => {
      haptic();
      const [group, key] = b.dataset.step.split(':');
      entry()[group][key] = Math.max(0, entry()[group][key] + Number(b.dataset.by));
      changed();
    });
    root.addEventListener('focusin', e => { if (e.target.matches('[data-total]')) e.target.select(); });
    root.addEventListener('input', e => {
      const el = e.target.closest('[data-total]'); if (!el) return;
      const digits = el.value.replace(/\D/g, ''), group = el.dataset.total;
      if (el.value !== digits) el.value = digits;
      entry()[`${group}Points`] = Number(digits);
      entry()[group] = R.emptyCards(); // the typed total wins over older counts
      error = ''; root.querySelector('.sheet-foot .error')?.remove();
      persist(); paintHead();
    });
    UI.on(root, '[data-prev]', () => { error = ''; goSide(current - 1); });
    UI.on(root, '[data-next]', () => {
      if (current === sides.length - 1) return save();
      if (draft.closer === null) { haptic('error'); error = R.validate(game, draft).message; return redraw(); }
      haptic(); error = ''; goSide(current + 1);
    });

    UI.on(root, '[data-photo]', b => choosePhoto(b.dataset.photo));
    UI.on(root, '[data-retry]', () => choosePhoto(scan.group));
    UI.on(root, '[data-scan-cancel]', () => { stopScan(); show('entry', { top: true }); });
    UI.on(root, '[data-type]', () => {
      const group = scan.group, e = entry();
      photoMode[`${current}:${group}`] = false;
      if (!R.isTotal(e, group)) e[`${group}Points`] = R.sum(R.CARDS, e[group]);
      view = 'entry'; changed();
      root.querySelector(`[data-total="${group}"]`)?.focus();
    });
    UI.on(root, '[data-card]', b => { dropEmpty(); const [m, i] = b.dataset.card.split(':').map(Number); openPicker(m, i); });
    UI.on(root, '[data-add-card]', b => openPicker(Number(b.dataset.addCard), null));
    UI.on(root, '[data-add-meld]', () => { dropEmpty(); scan.melds.push([]); openPicker(scan.melds.length - 1, null); });
    UI.on(root, '[data-remove-meld]', b => { scan.melds.splice(Number(b.dataset.removeMeld), 1); scan.pick = null; dropEmpty(); redraw(); });
    UI.on(root, '[data-rank], [data-suit], [data-joker]', b => {
      haptic();
      const p = scan.pick;
      if (b.hasAttribute('data-joker')) { p.joker = true; p.rank = p.suit = null; setCard('JK'); return redraw(); }
      p.joker = false;
      if (b.dataset.rank) p.rank = b.dataset.rank; else p.suit = b.dataset.suit;
      if (p.rank && p.suit) setCard(p.rank + p.suit);
      redraw();
    });
    UI.on(root, '[data-remove-card]', () => { const p = scan.pick; scan.melds[p.m].splice(p.i, 1); scan.pick = null; dropEmpty(); redraw(); });
    UI.on(root, '[data-pick-done]', () => { scan.pick = null; dropEmpty(); redraw(); });
    UI.on(root, '[data-use]', () => {
      const sum = BurracoScan.summarize(scan.melds), e = entry(), group = scan.group;
      if (sum.unknown || !sum.count) return;
      e[group] = sum.cards;
      delete e[`${group}Points`];
      if (group === 'table') e.burrachi = sum.burrachi;
      photoMode[`${current}:${group}`] = false;
      view = 'entry'; changed();
    });
  }

  /* ---------- Game screen ---------- */

  function render(root, game) {
    const totals = R.totals(game);
    const leader = game.rounds.length ? R.leader(game) : null;
    const winner = R.matchWinner(game);
    const next = game.rounds.length + 1;

    const cards = game.sides.map(s => {
      const total = totals[s.id], missing = game.targetScore - total, lead = leader?.id === s.id;
      return `<section class="card score-card ${lead ? 'aura-mint' : ''}">
        <div class="row"><h2 class="t-title">${esc(s.name)}</h2>${lead ? '<span class="muted t-small">In testa</span>' : ''}</div>
        <div class="t-metric ${total < 0 ? 'neg' : ''}">${plain(total)}</div>
        <div class="track"><i style="width:${Math.max(0, Math.min(100, total / game.targetScore * 100))}%"></i></div>
        <span class="muted t-small">${missing > 0 ? `${missing === 1 ? 'Manca' : 'Mancano'} ${missing}` : 'Obiettivo raggiunto'}</span>
      </section>`;
    }).join('');

    const rows = game.rounds.map((round, i) => {
      const scores = R.roundScores(game, round);
      return `<button type="button" class="list-row" data-round="${round.id}"><span>Mano ${i + 1}</span><span class="bur-nets">${game.sides.map(s => `<span class="${tone(scores[s.id].net)}">${signed(scores[s.id].net)}</span>`).join(' · ')}</span></button>`;
    }).reverse().join('');

    root.innerHTML = `${cards}
      ${R.targetReached(game) && !winner ? '<p class="card">Obiettivo raggiunto in parità: si gioca un’altra mano.</p>' : ''}
      ${rows ? `<section class="card" style="gap:0"><h2 class="t-title">Mani giocate</h2><p class="muted t-small bur-names">${game.sides.map(s => esc(s.name)).join(' · ')}</p><div class="list">${rows}</div></section>` : '<p class="card empty">Finita la prima mano, segna qui i punti.</p>'}
      <div class="action-bar"><div><button type="button" class="btn btn-primary" data-main>${winner ? 'Classifica finale' : `${game.draft ? 'Continua' : 'Segna'} mano ${next}`}</button></div></div>`;

    App.header(root, {
      title: 'Burraco',
      subtitle: `Si vince a ${game.targetScore}`,
      items: App.menu(GID, {
        reset: g => { g.rounds = []; g.draft = null; },
        end: endGame,
        extra: [{ label: 'Valori e regole', run: openRules }]
      })
    });
    UI.on(root, '[data-main]', () => R.matchWinner(state()) ? finishGame(R.matchWinner(state())) : openHand());
    UI.on(root, '[data-round]', b => openRound(b.dataset.round));
  }

  Games[GID] = {
    title: 'Burraco',
    players: '2–4 giocatori',
    stateKey: 'burracoGame',
    setup: {
      min: 2,
      max: 4,
      target: { label: 'Si vince a', presets: [505, 1005, 2005], value: 2005, min: 100, max: 9999 },
      extra: cfg => cfg.playerIds.length !== 4 ? '' : `<section class="card"><h2 class="t-title">Coppie</h2><div class="list">${sidesFor(cfg.playerIds, cfg.options.pairing).map(ids => `<div class="list-row"><span>${esc(sideName(ids))}</span></div>`).join('')}</div><button type="button" class="btn" data-extra="swap">${icon('swap')}Cambia coppie</button></section>`,
      onExtra: cfg => { cfg.options.pairing = ((cfg.options.pairing || 0) + 1) % 3; }
    },
    start: cfg => ({
      id: uuid(),
      date: new Date().toISOString(),
      targetScore: cfg.target,
      players: cfg.players,
      sides: sidesFor(cfg.playerIds, cfg.options?.pairing).map(ids => ({ id: uuid(), playerIds: ids, name: sideName(ids) })),
      rounds: [],
      draft: null,
      isActive: true
    }),
    render,
    status: game => `Mano ${game.rounds.length + 1}`,
    summary: game => { const totals = R.totals(game); return game.sides.map(s => ({ name: s.name, score: plain(totals[s.id]) })); }
  };
}
