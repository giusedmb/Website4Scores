/* Core: storage, undo, shared UI. No game rules here. */
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
const generateUUID = uuid;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const signed = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
const plain = n => n < 0 ? `−${-n}` : `${n}`;
const tone = n => n > 0 ? 'pos' : n < 0 ? 'neg' : '';
const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));

function haptic(type = 'light') {
  const p = { light: 10, medium: 20, success: [15, 50, 15], warning: [30, 50, 30], error: [50, 50, 50] };
  try { navigator.vibrate?.(p[type] || 10); } catch { /* not supported */ }
}

/* Filled by js/games/*.js. See DESIGN.md for the contract. */
const Games = {};

const Store = {
  KEY: 'scorekeeper_state', // unchanged: games saved by the old version keep loading
  state: { players: [], history: [], lastSetup: {}, currentGame: null, scopaGame: null, briscolaGame: null, biscaGame: null, ciccopaoloGame: null, scalaQuarantaGame: null, burracoGame: null },
  load() {
    try { Object.assign(this.state, JSON.parse(localStorage.getItem(this.KEY)) || {}); } catch (e) { console.error('Stato non leggibile', e); }
    this.state.history ||= []; this.state.lastSetup ||= {}; this.state.players ||= [];
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.state)); } catch { UI.toast('Memoria piena: la partita non è stata salvata'); }
  },
  addPlayer(name) {
    name = name.trim(); if (!name) return null;
    const same = this.state.players.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (same) return same;
    const player = { id: uuid(), name, createdAt: new Date().toISOString() };
    this.state.players.push(player); this.save(); return player;
  },
  playerInUse(id) {
    return Object.values(Games).some(g => { const s = this.state[g.stateKey]; return s && (s.participantIds?.includes(id) || s.players?.some(p => p.id === id)); });
  },
  getPlayerName(id) { return this.state.players.find(p => p.id === id)?.name || 'Sconosciuto'; }
};

const ICONS = {
  back: '<path d="M15 18l-6-6 6-6"/>', next: '<path d="M9 18l6-6-6-6"/>', close: '<path d="M18 6 6 18M6 6l12 12"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M20 6 9 17l-5-5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  cards: '<rect x="3" y="5" width="11" height="15" rx="2"/><path d="m14 7 4.2 1.1a2 2 0 0 1 1.4 2.5l-2.2 8a2 2 0 0 1-2.4 1.4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  camera: '<path d="M14.5 5h-5L7.5 7.5H4a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 4 19.5h16a1.5 1.5 0 0 0 1.5-1.5V9A1.5 1.5 0 0 0 20 7.500h-3.5z"/><circle cx="12" cy="13" r="3.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', swap: '<path d="M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 14v4M8 20h8"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .8-1 1.700M12 16.500v.1"/>'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const gameIcon = (id, size = '') => `<img class="game-icon ${size}" src="icons/${id}.svg" alt="" width="44" height="44">`;

const UI = {
  /* HTML builders. Every value coming from the user must already be escaped with esc(). */
  seg: (name, options, value) => `<div class="seg" role="group">${options.map(([v, label]) => `<button type="button" data-seg="${name}" data-val="${esc(v)}" aria-pressed="${String(v) === String(value)}">${label}</button>`).join('')}</div>`,
  stepper: (name, value, label, { min = 0, max = Infinity } = {}) => `<div class="stepper"><button type="button" data-step="${name}" data-by="-1" aria-label="Togli ${esc(label)}" ${value <= min ? 'disabled' : ''}>−</button><output data-out="${name}">${value}</output><button type="button" data-step="${name}" data-by="1" aria-label="Aggiungi ${esc(label)}" ${value >= max ? 'disabled' : ''}>+</button></div>`,

  /* Event delegation: one handler per container, survives innerHTML updates inside it. */
  on(root, selector, fn) { root.addEventListener('click', e => { const el = e.target.closest(selector); if (el && root.contains(el) && !el.disabled) fn(el, e); }); },

  sheetState: null,
  /* Opens a bottom sheet. render() returns {body, foot}. Returns {root, update, close}. update() redraws keeping scroll and focus. */
  sheet({ title, render, onClose }) {
    this.closeSheet(true); document.querySelector('.toast')?.remove(); // an old "Annulla" must not cover the sheet or undo behind it
    const root = document.createElement('div');
    root.className = 'scrim';
    root.innerHTML = `<section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="sheet-head"><h2 class="t-title" data-title>${esc(title)}</h2><button type="button" class="btn-icon" data-close aria-label="Chiudi">${icon('close')}</button></header><div class="sheet-body"></div><footer class="sheet-foot"></footer></section>`;
    document.body.append(root); document.body.style.overflow = 'hidden';
    const body = root.querySelector('.sheet-body'), foot = root.querySelector('.sheet-foot');
    const update = ({ top = false, title: t } = {}) => {
      const y = body.scrollTop, a = document.activeElement, key = root.contains(a) ? [...a.attributes].filter(x => x.name.startsWith('data-') || x.name === 'id').map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('') : '';
      const html = render(); body.innerHTML = html.body; foot.innerHTML = html.foot || ''; body.scrollTop = top ? 0 : y;
      if (t) root.querySelector('[data-title]').textContent = t;
      if (key) root.querySelector(key)?.focus({ preventScroll: true });
    };
    const opener = document.activeElement;
    this.sheetState = { root, onClose, opener };
    this.on(root, '[data-close]', () => this.closeSheet());
    root.addEventListener('pointerdown', e => { if (e.target === root) this.closeSheet(); });
    update(); root.querySelector('[data-close]').focus({ preventScroll: true });
    return { root, body, foot, update, close: () => this.closeSheet() };
  },
  closeSheet(silent = false) {
    const s = this.sheetState; if (!s) return false;
    this.sheetState = null; s.root.remove(); document.body.style.overflow = '';
    if (!silent) { s.onClose?.(); if (s.opener?.isConnected) s.opener.focus({ preventScroll: true }); }
    return true;
  },
  /* Replaces window.confirm. Resolves true or false. */
  confirm({ title, text = '', ok = 'Conferma', cancel = 'Annulla', danger = false }) {
    return new Promise(resolve => {
      const root = document.createElement('div'); root.className = 'scrim'; root.style.zIndex = 40; root.dataset.dialog = '';
      root.innerHTML = `<section class="dialog" role="alertdialog" aria-modal="true" aria-label="${esc(title)}"><div class="stack"><h2 class="t-title">${esc(title)}</h2>${text ? `<p class="muted">${esc(text)}</p>` : ''}</div><div class="grid-2"><button type="button" class="btn" data-no>${esc(cancel)}</button><button type="button" class="btn ${danger ? 'btn-danger' : ''}" data-yes>${esc(ok)}</button></div></section>`;
      const done = v => { root.remove(); resolve(v); };
      root.addEventListener('click', e => { if (e.target === root || e.target.closest('[data-no]')) done(false); else if (e.target.closest('[data-yes]')) done(true); });
      root.done = () => done(false);
      document.body.append(root); root.querySelector('[data-no]').focus();
    });
  },
  toast(message, action = null) {
    document.querySelector('.toast')?.remove(); clearTimeout(this.toastTimer);
    const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
    el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    if (action) el.querySelector('button').onclick = () => { el.remove(); action.run(); };
    document.body.append(el); this.toastTimer = setTimeout(() => el.remove(), action ? 8000 : 3500);
  }
};
