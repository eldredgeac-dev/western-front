# CLAUDE.md — Western Front 1914–18

The project, the rules for how it's built, and how to work with me.

## What this is
A single-player, turn-based strategy game about the WWI Western Front, played on my
iPhone (foldable — works folded and unfolded) in Safari and added to the home screen.
1 turn = 1 month, December 1914 to November 1918 (48 turns). I play Germany or the
Entente; the computer plays the other side.

It's a hobby project. I'm **not an experienced programmer** — I'm learning by building
this with you. There are two games here: the finished Western Front game (the root folder,
Version 12) and its replacement, **V3**, an Axis & Allies-style war across all of Europe in
`v3/` (rules in `docs/RULES-V3.md`, plan in `docs/V3-DESIGN.md`). New work goes in V3 unless I say otherwise.

## Source-of-truth documents (read before changing rules or data)
- `docs/RULES.md` — the game rules in plain English. **The code must match this file.**
  If a rule changes, update RULES.md in the same change.
- `docs/HISTORY.md` — the historical facts behind the scenario data, with sources.
- `docs/MILESTONES.md` — the build plan. We do one milestone at a time.
- `docs/DATA.md` — what goes in each JSON data file (create it in milestone 2).
- `docs/ECONOMY.md` — the design record for the war economy (merged into RULES.md §19).
- `docs/STYLE.md` — the art direction: palette, fonts, map look, motion, sound, tone.
- `docs/PERFORMANCE.md` — speed measurements on a phone-sized, 4× slowed browser, and
  how the map stays fast. Re-measure with `node tools/perf.mjs` after changing the map.
- `docs/PLAYTEST.md` — what I said after playing, and what was done about it.
- `docs/BALANCE.md` — results of the balance testing. Numbers tagged [balanced] in
  RULES.md came from `tools/wfsim.py` (a Python simulator of the rules). If a rule
  change touches balance, update the simulator to match and re-run it
  (`python3 tools/levels.py`) before changing the numbers. Tell me what changed.

## Tech rules (do not break these)
- Plain HTML, CSS and JavaScript (ES modules). **No build step, no frameworks, no npm
  runtime libraries.** It must run by being served as static files.
- Hosted on GitHub Pages from this public repo. **Never commit secrets or API keys.**
- Map is drawn in **SVG** (each box is a tappable `<path>` with an id). Panels,
  buttons and the log are normal HTML laid out with CSS grid.
- **Game logic is separate from the screen.** Everything in `js/engine/` takes a state
  and returns a new state. It never touches the page (no `document`, no `window`).
- **All game content lives in `data/*.json`.** The engine never hard-codes "France" or
  "Verdun". Adding a front or nation should be a data change, not a rewrite.
- **Every random roll goes through `js/engine/rng.js`** (seeded). Never use `Math.random()`.
- Saves go to localStorage, stamped with a `version` number, plus Export/Import of a JSON
  file as the real backup. Always wrap `JSON.parse` and storage calls in try/catch.
- File and folder names are **lowercase with hyphens** (GitHub Pages is case-sensitive).
- Use **relative paths** (`./js/main.js`), never paths starting with `/`.
- **Every release, raise the version** in `js/version.js` and the matching `?v=` number in
  `index.html` (stylesheet, import map, main.js), so phones fetch the new files instead
  of keeping old copies. The title screen shows the version. A new `js/` file needs an
  import-map line too (tests/run.mjs checks).

## Phone requirements
- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
- Pad for the notch/home bar with `env(safe-area-inset-*)`; use `100dvh`, not `100vh`.
- Layout: map on top and panel below when narrow; side by side at ≥ 700px wide.
  Must re-lay out when I fold/unfold. No hard-coded widths.
- Every tap target at least 44×44px. No hover-only features.
- `touch-action: manipulation` on the map to stop double-tap zoom. (The map itself uses
  `touch-action: none`, because `js/ui/zoom.js` does its own pinch-zoom; that also stops
  double-tap zoom.)
- No service worker (offline mode) until I ask for it.

## Folder layout
```
index.html
css/style.css
js/main.js                 boot, load data, wire up the UI
js/engine/state.js         newGame(scenario, seed), validate, migrate
js/engine/turn.js          phase loop
js/engine/combat.js        combat table, odds preview
js/engine/rng.js           seeded RNG (mulberry32)
js/engine/boxes.js         map checks, box names, trench maximums
js/engine/ai.js            computer opponent (priority scoring)
js/engine/explain.js       plain-English help: roll outcomes, advice, best attacks, battle reports
js/engine/tutorial.js      the guided first turn's plan
js/engine/systems/         supply.js, will.js, economy.js (later: blockade.js)
js/engine/battles.js       the battle record (scars and pencil notes on the map)
js/engine/artillery.js     Heavy artillery: support, defensive fire, falling back (RULES.md §20)
js/engine/timer.js         the turn timer (real minutes per month, for the playtest)
js/ui/map.js  zoom.js  panel.js  log.js  demo.js  ledger.js  budget.js  help.js  tutorial.js  notes.js
js/storage.js              save / load / export / import
js/notes.js                field notes for the playtest, Copy for Claude, the bug bundle
data/nations.json  unit-types.json  boxes-west.json  terrain.json  events.json  combat-table.json
data/commanders.json  headlines.json  economy.json  help.json  tutorial.json
data/news.json  quotes.json         (already written: real history, don't change facts without a source)
data/scenarios/1914-west.json
tests/tests.html  tests/tests.js  tests/run.mjs  tests/v3-tests.js
v3/js/engine/              the V3 engine (docs/RULES-V3.md): engine.js is the front door;
                           state, data, dice, battle, moves, economy, income, events,
                           victory, turn, chronicle (the yearbook), newspaper, report, generals (§13), ai (the computer, same play as tools/gwsim.py)
v3/index.html  v3/css/game.css  v3/js/main.js   the V3 game's screen (.../v3/)
v3/js/play.js              what the screen asks the engine (targets, words); no page access
v3/js/save.js              V3 saves: autosave, Continue, Export/Import, the sound settings (testable with a fake store)
v3/js/notes.js             V3 field notes, Copy for Claude, the bug bundle (Import opens a bundle's war)
v3/js/ui/                  map.js (the map of Europe), pieces.js (chips), sheets.js, notes.js; sound is ../js/ui/sound.js
v3/js/version.js           the V3 version; raise it and v3/index.html's ?v= every release
tools/ui_playthrough_v3.py whole wars through the V3 screen (ui_playthrough.py --all runs it)
tools/gwsim.py             the V3 simulator; tools/gw-par.mjs checks engine against it;
                           tools/gw-generals.mjs shows what each general is worth
img/map-west.svg           the campaign map, made by tools/build-map.mjs (+ map-extra.json)
fonts/                     OFL fonts (fonts/CREDITS.md)
docs/RULES.md  HISTORY.md  MILESTONES.md  DATA.md  STYLE.md
```

## How to run and test
- Local: `python3 -m http.server 8000` then open http://localhost:8000
  (ES modules don't work by double-clicking the file).
- Tests: open `tests/tests.html` in a browser (green = pass), or `node tests/run.mjs`.
- **Add or update a test for every rule you implement.** Tests must use a fixed seed.
- V3: after a rule change, `node tools/gw-par.mjs 4000` (engine against `tools/gwsim.py`;
  every number within 5 points).

## How much to test
The slow check here is the full playthrough: about 5 minutes for all 7 wars. Match the check to the change.

| What changed | Run, once, before the pull request |
|---|---|
| Only docs or comments | nothing |
| Wording, colour or layout on one screen | `node tests/run.mjs` (15 s) and look at that screen |
| Screens, taps or flow | tests, then one war in the game you changed (see below) |
| Engine, rules, data or saves | tests, then `python3 tools/ui_playthrough.py --all` |
| V3 rules or `data/v3/` | the row above, plus `node tools/gw-par.mjs 4000` |
| The map or start-up | the screens row, plus `node tools/perf.mjs` (PERFORMANCE.md targets) |

- While working, run only `node tests/run.mjs`. Don't re-run passing checks, benchmark, or compare old
  and new unless I ask.
- For a bug that's hard to reproduce, or a change to saves, check as much as you need to.
- One war: `python3 tools/ui_playthrough_v3.py --play cp --seed 1914 --shots shots` for V3, or
  `python3 tools/ui_playthrough.py --seed 1914` for the classic game. The V3 one saves a screenshot
  of each turn. Both need `python3 -m http.server 8765` running first, and Python Playwright
  (`pip install playwright --break-system-packages`). If its browser is missing, set `WF_BROWSER` or
  run `python3 -m playwright install chromium`.
- A playthrough passes when the war reaches the report card (an early defeat counts), Play again works,
  and there are no console, page or HTTP errors. `--all` uses fixed seeds, so it repeats exactly.
- **Never give me a list of things to check on my phone.** Check them yourself at 390 and 760 px. Only
  ask me whether it's fun.

## Anything I or a player will see
1. Look at screenshots of what you changed at 390 and 760 px, against STYLE.md's "Is it cheesy?" list.
2. For a new or reworked screen, give the `fresh-critic` agent the screenshot paths and what the screen is
   for. Don't tell it what you changed or what you think is weak.
3. Fix its "must fix" items if they're right. Judge them yourself: don't just obey another agent.
4. Two rounds at most. A wording or colour fix needs step 1 only.

## How to work with me
I give you the whole problem; you own the steps. I'm usually on my phone.

1. **Start fresh.** `git fetch`, branch from the latest `origin/main`, and look for unmerged branches
   with commits from the last few hours in the same files. If there are any, tell me first: two sessions
   have collided before. If my message has an unfilled placeholder like "[paste the list]", ask for it.
2. **One milestone at a time** from `docs/MILESTONES.md`. Say your plan in a few lines, then build. Wait
   for my OK only when a choice changes the rules or what the game is.
3. If a rule in RULES.md is unclear or seems broken in play, **ask me**, with a suggested fix. Don't
   invent a new rule quietly.
4. Do what I asked. Put other ideas under "Later ideas" in MILESTONES.md and leave them alone.
5. Keep functions small, with comments a beginner can follow.
6. My reactions after playing go in `docs/PLAYTEST.md`, in my words, before you act on them.
7. **Finish** by rebasing on `origin/main`, opening the pull request, and replying with: what changed in
   plain English, what's still weak or unchecked, choices I might want to reverse, and **Next:** one line I
   can paste into a new session. I merge; the site updates about a minute later.
