/* Shell: routing, home, history, players, setup, end of game. */
const ORDER = ['burraco', 'scopa', 'briscola', 'bisca', 'ciccopaolo', 'scala-quaranta', 'standard'];
const $main = () => document.getElementById('main');

const App = {
  route: 'giochi', wake: null, undoData: null,

  init() {
    Store.load();
    addEventListener('popstate', () => {
      const dialog = document.querySelector('[data-dialog]');
      if (dialog || UI.sheetState) { dialog ? dialog.done() : UI.closeSheet(); history.pushState(null, '', this.route === 'giochi' ? '#giochi' : `#${this.route}`); return; }
      this.show(location.hash.slice(1) || 'giochi');
    });
    addEventListener('keydown', e => { if (e.key !== 'Escape') return; const d = document.querySelector('[data-dialog]'); d ? d.done() : UI.closeSheet(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.keepAwake(); });
    UI.on(document.getElementById('tabbar'), '[data-tab]', b => this.go(b.dataset.tab));
    this.show(location.hash.slice(1) || 'giochi');
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  },

  go(route) { if (route !== this.route) history.pushState(null, '', `#${route}`); this.show(route); },
  goBack() { this.go('giochi'); },
  show(route) {
    if (!Games[route] && !['giochi', 'cronologia', 'giocatori'].includes(route)) route = 'giochi';
    UI.closeSheet(true); this.route = route; this.refresh(); scrollTo(0, 0); this.keepAwake();
  },
  /* Redraws the current screen from the state. */
  refresh() {
    const game = Games[this.route];
    const fresh = $main().cloneNode(false); $main().replaceWith(fresh); // drops old listeners
    const bar = document.getElementById('tabbar'); bar.classList.toggle('hidden', !!game);
    bar.querySelectorAll('[data-tab]').forEach(b => b.dataset.tab === this.route ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (game) this.active(this.route) ? game.render($main(), Store.state[game.stateKey]) : this.renderSetup(this.route);
    else ({ giochi: () => this.renderHome(), cronologia: () => this.renderHistory(), giocatori: () => this.renderPlayers() })[this.route]();
  },
  active(id) { const s = Store.state[Games[id].stateKey]; return !!s && s.isActive !== false && !s.isCompleted; },
  /* Screen stays on while a game is open. */
  async keepAwake() {
    const wanted = !!Games[this.route] && this.active(this.route);
    try {
      if (wanted && (!this.wake || this.wake.released)) this.wake = await navigator.wakeLock?.request('screen');
      else if (!wanted && this.wake) { this.wake.release(); this.wake = null; }
    } catch { /* not supported */ }
  },

  /* Changes a game with undo: fn mutates the state object, then saves, redraws and offers "Annulla". */
  commit(id, message, fn) {
    const key = Games[id].stateKey, before = clone(Store.state[key]);
    fn(Store.state[key]);
    this.undoData = { id, key, before, historyId: null };
    Store.save(); this.refresh(); haptic('success');
    UI.toast(message, { label: 'Annulla', run: () => this.undo() });
  },
  undo() {
    const u = this.undoData; if (!u) return;
    Store.state[u.key] = u.before; if (u.historyId) Store.state.history = Store.state.history.filter(h => h.id !== u.historyId);
    this.undoData = null; Store.save(); document.querySelector('.toast')?.remove(); UI.closeSheet(true); this.go(u.id); this.refresh();
  },
  /* Ends a game: stores it in the history and shows the ranking. rows: [{name, score, win}] in ranking order. */
  finish(id, { winner, rows, note = '' }) {
    const g = Games[id], key = g.stateKey, u = this.undoData?.id === id && !this.undoData.historyId ? this.undoData : { id, key, before: clone(Store.state[key]) };
    const entry = { id: uuid(), date: new Date().toISOString(), game: id, title: g.title, winner: winner || null, rows, note };
    Store.state.history.unshift(entry); Store.state[key] = null; this.undoData = { ...u, historyId: entry.id };
    Store.save(); haptic('success'); document.querySelector('.toast')?.remove(); this.keepAwake();
    const s = UI.sheet({
      title: g.title, onClose: () => this.goBack(),
      render: () => ({
        body: `<div class="card aura-mint"><span class="muted">Partita finita</span><h3 class="t-page">${winner ? `${esc(winner)} vince` : 'Parità'}</h3>${note ? `<p class="muted">${esc(note)}</p>` : ''}</div><div class="card list" style="gap:0">${rows.map((r, i) => `<div class="list-row"><span>${i + 1}. ${esc(r.name)}</span><strong>${esc(r.score)}</strong></div>`).join('')}</div>`,
        foot: `<button type="button" class="btn btn-primary" data-rematch>Rivincita</button><div class="grid-2"><button type="button" class="btn" data-undo>Annulla e correggi</button><button type="button" class="btn" data-home>Torna ai giochi</button></div>`
      })
    });
    UI.on(s.root, '[data-rematch]', () => { UI.closeSheet(true); this.rematch(id); });
    UI.on(s.root, '[data-undo]', () => this.undo());
    UI.on(s.root, '[data-home]', () => s.close());
  },
  rematch(id) {
    const cfg = Store.state.lastSetup[id];
    if (cfg && !this.active(id) && cfg.playerIds.every(p => Store.state.players.some(x => x.id === p))) this.start(id, cfg); else { this.go(id); this.refresh(); }
  },
  start(id, cfg) {
    Store.state.lastSetup[id] = clone(cfg); this.undoData = null;
    Store.state[Games[id].stateKey] = Games[id].start({ ...cfg, players: cfg.playerIds.map(p => ({ id: p, name: Store.getPlayerName(p) })) });
    Store.save(); haptic('success'); this.go(id); this.refresh(); this.keepAwake();
  },

  /* Top of every game screen: back link, options menu, title. items: [{label, run, danger}] */
  header(root, { title, subtitle = '', items = [] }) {
    const game = ORDER.find(id => Games[id]?.title === title), el = document.createElement('header'); el.className = 'stack'; el.style.gap = '4px';
    el.innerHTML = `<div class="row"><button type="button" class="btn-link" data-back>${icon('back')}Giochi</button>${items.length ? `<button type="button" class="btn-icon" data-menu aria-label="Opzioni">${icon('more')}</button>` : ''}</div><div class="game-head">${game ? gameIcon(game) : ''}<h1 class="t-page">${esc(title)}</h1></div>${subtitle ? `<p class="muted">${esc(subtitle)}</p>` : ''}`;
    root.prepend(el);
    UI.on(el, '[data-back]', () => this.goBack());
    UI.on(el, '[data-menu]', () => {
      const s = UI.sheet({ title: 'Opzioni', render: () => ({ body: `<div class="card list" style="gap:0">${items.map((x, i) => `<button type="button" class="list-row ${x.danger ? 'neg' : ''}" data-item="${i}">${esc(x.label)}</button>`).join('')}</div>` }) });
      UI.on(s.root, '[data-item]', b => { UI.closeSheet(true); items[b.dataset.item].run(); });
    });
  },
  /* Standard menu entries every game has. end() decides the ranking and calls App.finish. */
  menu(id, { reset, end, extra = [] }) {
    return [...extra,
      { label: 'Azzera i punti', danger: true, run: async () => { if (await UI.confirm({ title: 'Azzerare la partita?', text: 'Restano gli stessi giocatori.', ok: 'Azzera', danger: true })) this.commit(id, 'Partita azzerata', reset); } },
      { label: 'Termina la partita', danger: true, run: async () => { if (await UI.confirm({ title: 'Terminare la partita?', text: 'Vince chi è in testa adesso.', ok: 'Termina', danger: true })) { this.undoData = null; end(); } } },
      { label: 'Annulla senza salvare', danger: true, run: async () => { if (await UI.confirm({ title: 'Buttare via la partita?', text: 'Non finirà nella cronologia.', ok: 'Butta via', cancel: 'Continua', danger: true })) { Store.state[Games[id].stateKey] = null; Store.save(); this.goBack(); } } }];
  },

  renderHome() {
    const open = ORDER.filter(id => Games[id] && this.active(id)), last = Store.state.history[0];
    $main().innerHTML = `<header><div class="game-head"><img class="game-icon" src="icon.svg" alt="" width="44" height="44" style="border-radius:11px"><h1 class="t-page">Segnapunti</h1></div><p class="muted">${open.length ? (open.length === 1 ? 'Una partita in corso' : `${open.length} partite in corso`) : 'A cosa si gioca?'}</p></header>
      ${open.map((id, i) => `<button type="button" class="card game-card" style="--g: var(--g-${id})" data-open="${id}"><span class="row"><span class="game-head">${gameIcon(id)}<strong class="t-title">${Games[id].title}</strong></span><span class="muted t-small">${esc(Games[id].status?.(Store.state[Games[id].stateKey]) || '')}</span></span>${(Games[id].summary?.(Store.state[Games[id].stateKey]) || []).map(r => `<span class="row"><span class="clip">${esc(r.name)}</span><span class="t-metric-sm">${esc(r.score)}</span></span>`).join('')}<span class="btn ${i ? '' : 'btn-primary'}">Riprendi</span></button>`).join('')}
      <h2 class="t-title">Nuova partita</h2><div class="grid-2 game-grid">${ORDER.filter(id => Games[id] && !open.includes(id)).map(id => `<button type="button" class="card game-card" style="--g: var(--g-${id})" data-open="${id}">${gameIcon(id)}<span><strong class="t-title">${Games[id].title}</strong><br><span class="t-small">${Games[id].players}</span></span></button>`).join('')}</div>
      ${last ? `<h2 class="t-title">Ultima partita</h2><div class="card"><div class="row"><span class="game-head">${gameIcon(last.game, 'small')}${esc(last.title)}</span><span class="muted">${last.winner ? `Vince ${esc(last.winner)}` : 'Parità'}</span></div>${this.active(last.game) || !Store.state.lastSetup[last.game] ? '' : `<button type="button" class="btn" data-again="${last.game}">Rivincita</button>`}</div>` : ''}`;
    UI.on($main(), '[data-open]', b => this.go(b.dataset.open));
    UI.on($main(), '[data-again]', b => this.rematch(b.dataset.again));
  },

  renderHistory() {
    const list = Store.state.history, day = d => new Date(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
    $main().innerHTML = `<h1 class="t-page">Cronologia</h1>${list.length ? list.map(h => `<article class="card"><div class="row"><span class="game-head">${gameIcon(h.game, 'small')}<h2 class="t-title">${esc(h.title)}</h2></span><span class="muted t-small">${day(h.date)}</span></div>${h.rows.map(r => `<div class="row"><span>${esc(r.name)}${r.win ? ' <span class="pill pill-mint">Vince</span>' : ''}</span><strong>${esc(r.score)}</strong></div>`).join('')}<div><button type="button" class="btn-link neg" data-del="${h.id}">Elimina</button></div></article>`).join('') : '<p class="card empty">Le partite finite compaiono qui.</p>'}`;
    UI.on($main(), '[data-del]', b => {
      const i = Store.state.history.findIndex(h => h.id === b.dataset.del), [gone] = Store.state.history.splice(i, 1);
      Store.save(); this.refresh(); UI.toast('Partita eliminata', { label: 'Annulla', run: () => { Store.state.history.splice(i, 0, gone); Store.save(); if (this.route === 'cronologia') this.refresh(); } });
    });
  },

  renderPlayers() {
    const wins = p => Store.state.history.filter(h => h.rows.some(r => r.win && r.name.split(' e ').includes(p.name))).length;
    $main().innerHTML = `<h1 class="t-page">Giocatori</h1><form class="row" id="add"><input class="field grow" id="new-player" aria-label="Nome del giocatore" placeholder="Nome" autocomplete="off" maxlength="24"><button class="btn">Aggiungi</button></form>
      ${Store.state.players.length ? `<div class="card list" style="gap:0">${Store.state.players.map(p => { const w = wins(p); return `<div class="list-row"><span class="grow"><strong class="t-title">${esc(p.name)}</strong><br><span class="muted t-small">${w === 1 ? '1 partita vinta' : `${w} partite vinte`}</span></span><button type="button" class="btn-icon" data-edit="${p.id}" aria-label="Rinomina ${esc(p.name)}">${icon('edit')}</button><button type="button" class="btn-icon" data-del="${p.id}" aria-label="Elimina ${esc(p.name)}">${icon('trash')}</button></div>`; }).join('')}</div>` : '<p class="card empty">Aggiungi chi gioca con te.</p>'}`;
    document.getElementById('add').onsubmit = e => { e.preventDefault(); if (Store.addPlayer(document.getElementById('new-player').value)) { this.refresh(); document.getElementById('new-player').focus(); } };
    UI.on($main(), '[data-edit]', b => {
      const p = Store.state.players.find(x => x.id === b.dataset.edit);
      const s = UI.sheet({ title: 'Rinomina', render: () => ({ body: `<input class="field" id="rename" aria-label="Nuovo nome" value="${esc(p.name)}" maxlength="24" autocomplete="off">`, foot: '<button type="button" class="btn btn-primary" data-save>Salva</button>' }) });
      s.root.querySelector('#rename').focus();
      UI.on(s.root, '[data-save]', () => { const n = s.root.querySelector('#rename').value.trim(); if (!n) return; if (Store.state.players.some(x => x !== p && x.name.toLowerCase() === n.toLowerCase())) return UI.toast('C’è già un giocatore con questo nome'); p.name = n; Store.save(); s.close(); this.refresh(); });
    });
    UI.on($main(), '[data-del]', async b => {
      const p = Store.state.players.find(x => x.id === b.dataset.del);
      if (Store.playerInUse(p.id)) return UI.toast(`${p.name} sta giocando una partita`);
      if (await UI.confirm({ title: `Eliminare ${p.name}?`, text: 'Le partite in cronologia restano.', ok: 'Elimina', danger: true })) { Store.state.players = Store.state.players.filter(x => x !== p); Store.save(); this.refresh(); }
    });
  },

  /* One setup screen for all games, driven by Games[id].setup. Starts from the last choices. */
  renderSetup(id) {
    const g = Games[id], S = g.setup, last = Store.state.lastSetup[id];
    const cfg = { playerIds: (last?.playerIds || []).filter(p => Store.state.players.some(x => x.id === p)).slice(0, S.max), target: last?.target ?? S.target?.value, options: { ...Object.fromEntries((S.options || []).map(o => [o.key, o.value])), ...last?.options } };
    const root = $main();
    root.innerHTML = '<div class="stack" id="setup" style="gap:16px"></div><div class="action-bar"><div><button type="button" class="btn btn-primary" id="start">Inizia</button></div></div>';
    this.header(root, { title: g.title, subtitle: g.players });
    const box = root.querySelector('#setup'), T = S.target;
    const ok = () => cfg.playerIds.length >= S.min && cfg.playerIds.length <= S.max && (!S.valid || S.valid(cfg.playerIds.length));
    const draw = () => {
      const order = cfg.playerIds;
      box.innerHTML = `<section class="card"><h2 class="t-title">Chi gioca</h2>${Store.state.players.length ? `<div class="list">${Store.state.players.map(p => { const i = order.indexOf(p.id); return `<button type="button" class="list-row" data-player="${p.id}" aria-pressed="${i >= 0}"><span>${esc(p.name)}</span><span class="check">${i >= 0 ? i + 1 : ''}</span></button>`; }).join('')}</div>` : '<p class="muted">Scrivi i nomi di chi gioca.</p>'}<form class="row" data-add><input class="field grow" id="setup-name" aria-label="Nuovo giocatore" placeholder="Nuovo giocatore" autocomplete="off" maxlength="24"><button class="btn">Aggiungi</button></form></section>
        ${S.extra ? S.extra(cfg) : ''}
        ${T ? `<section class="card"><h2 class="t-title">${esc(T.label)}</h2>${UI.seg('target', T.presets.map(v => [v, v]), cfg.target)}<label class="row"><span>Un altro valore</span><input class="field field-num" id="setup-target" inputmode="numeric" value="${cfg.target}"></label></section>` : ''}
        ${(S.options || []).map(o => `<section class="card"><h2 class="t-title">${esc(o.label)}</h2>${UI.seg(`opt-${o.key}`, o.choices, cfg.options[o.key])}</section>`).join('')}`;
      root.querySelector('#start').disabled = !ok();
      box.querySelector('[data-add]').onsubmit = e => { e.preventDefault(); const p = Store.addPlayer(box.querySelector('#setup-name').value); if (!p) return; if (!order.includes(p.id) && order.length < S.max) order.push(p.id); draw(); box.querySelector('#setup-name').focus(); };
      const t = box.querySelector('#setup-target'); if (t) { t.onfocus = () => t.select(); t.oninput = () => { const v = parseInt(t.value, 10); if (v >= T.min && v <= T.max) { cfg.target = v; box.querySelectorAll('[data-seg="target"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.val === String(v))); } }; t.onblur = () => { t.value = cfg.target; }; }
    };
    UI.on(box, '[data-player]', b => {
      const p = b.dataset.player, i = cfg.playerIds.indexOf(p); haptic();
      if (i >= 0) cfg.playerIds.splice(i, 1); else if (S.max === S.min && cfg.playerIds.length === S.max) { cfg.playerIds.shift(); cfg.playerIds.push(p); } else if (cfg.playerIds.length < S.max) cfg.playerIds.push(p); else return UI.toast(`Al massimo ${S.max} giocatori`);
      draw(); box.querySelector(`[data-player="${p}"]`)?.focus({ preventScroll: true });
    });
    UI.on(box, '[data-seg]', b => { haptic(); const v = b.dataset.val, k = b.dataset.seg; if (k === 'target') cfg.target = Number(v); else { const o = S.options.find(x => `opt-${x.key}` === k); if (o) cfg.options[o.key] = o.choices.find(c => String(c[0]) === v)[0]; } draw(); });
    UI.on(box, '[data-extra]', b => { S.onExtra?.(cfg, b.dataset.extra); draw(); });
    UI.on(root, '#start', () => { if (ok()) this.start(id, cfg); });
    draw();
  }
};
addEventListener('DOMContentLoaded', () => App.init());
