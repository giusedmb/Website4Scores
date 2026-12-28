# Segnapunti: how the site is built

Static site, no build step, plain scripts. Interface text in Italian, sentence case, no emoji, no exclamation marks, real minus (−, use `signed()`/`plain()`).

## Look (Soft Vitals)
- Colours only through `var(--…)` from `css/tokens.css`. Never a hex value elsewhere. Light and dark both have to read well.
- Neutral first. Auras (`aura-mint` = leading/winner, `aura-peach` = needs attention, `aura-sky` = in progress, `aura-rose` = eliminated/penalty): one per card, at most half of the visible cards, never two equal ones side by side.
- `pos`/`neg` for score changes. No text under 14px. Every touch target at least 44px. One `btn-primary` per view.
- Shared classes are in `css/app.css`; read it before writing CSS. Game-only rules go to `css/burraco.css`, `css/scopa.css` (scopa, ciccopaolo, primiera), `css/briscola.css` (briscola, bisca) or `css/scala.css` (scala 40, standard), with class names prefixed by the game.

## A game: `js/games/<id>.js`
Registers `Games['<id>'] = {…}`. No other globals except one `const` for pure rules if useful.

| Field | Meaning |
|---|---|
| `title`, `players` | "Scopa", "2 giocatori" |
| `stateKey` | key in `Store.state`. **State shape must stay compatible with games saved by the old version** |
| `setup` | `{ min, max, valid?(n), target?: {label, presets, value, min, max}, options?: [{key, label, choices: [[value, label]], value}], extra?(cfg) -> html, onExtra?(cfg, value) }`. The shell draws it and remembers it. |
| `start(cfg)` | returns the new state object. `cfg = {playerIds, players: [{id, name}], target, options}` |
| `render(root, state)` | fills `root` (`<main class="screen">`), then calls `App.header(root, {title, subtitle, items: App.menu(id, {reset(state), end(), extra})})`. Primary action goes in `<div class="action-bar"><div><button class="btn btn-primary">…` |
| `status(state)`, `summary(state)` | "Mano 4" and `[{name, score}]` for the home card |

## Rules for behaviour
- Every change to a saved game goes through `App.commit(id, 'Mano salvata', state => { mutate })`: it saves, redraws and offers "Annulla". Undo is therefore free; do not ask for confirmation before deleting one round.
- A game ends with `App.finish(id, {winner, rows: [{name, score, win}], note})`. It writes the history and offers the rematch. Call it after the `commit` that ended the game.
- Point entry uses `UI.sheet({title, render: () => ({body, foot})})`, with `UI.seg`, `UI.stepper`, and `UI.on(sheet.root, selector, fn)`; change local variables and call `sheet.update()`. Attach listeners once, to `sheet.root`, never inside `render`.
- Number inputs: listen to `input`, update the variable and only the dependent numbers (`[data-live]`), never redraw the sheet while someone types.
- The common case has to fit without scrolling on a 375×812 phone. Defaults save taps.
- Tap a played round to open it, with "Modifica" and "Elimina".
- `alert`, `confirm`, `prompt` are forbidden: `UI.toast`, `UI.confirm`.
- Escape user text with `esc()`.
