# Milestones — Western Front 1914–18, Version 1

Do one milestone per Claude Code session. For each one:
1. Start in **plan mode** (Shift+Tab in Claude Code), read the plan, approve it.
2. Let it build, then ask: *"Explain what you changed and why, in plain English."*
3. Test it on your phone using the checklist.
4. If it passes, say: *"Commit and push milestone N."* Tick the box here.

---

- [x] **1. Skeleton and deploy**
  - A title screen ("Western Front 1914–18", New Game and Continue buttons) loads at
    `https://<username>.github.io/<repo>/` in Safari.
  - It fits folded and unfolded, and nothing hides under the notch or home bar.
  - The README explains how to turn on GitHub Pages and how to run it locally.

- [x] **2. Map from data**
  - All 72 boxes in `data/boxes-west.json` (12 lanes × 6 depth columns, RULES.md §2)
    are drawn as an SVG map, from the coast in the north to Switzerland in the south.
    Each box has an id like `l07-e3` (lane 7, column E3) and an explicit list of
    neighbours, so later fronts don't have to be a grid.
  - Tapping a box highlights it and shows its name, owner, terrain, trench level and
    victory points.
  - Each terrain type from RULES.md §3 (flooded, ridge, mud, chalk, open, forest,
    mountains, fortress) has its own colour or pattern, plus a small legend.
  - Small boxes are still easy to tap. Fold/unfold re-lays out the screen correctly.
  - `docs/DATA.md` describes every data file. A test checks that box adjacency goes
    both ways and every id exists.

- [x] **3. Units and selection**
  - The 1914 scenario places all starting units, shown as counters with strength.
  - Tapping a box lists its units. Selecting a unit highlights the boxes it can
    move into.
  - Stacking limit from RULES.md is enforced.

- [x] **4. Turn loop, movement and rail**
  - You can give move and rail orders, then press "End Phase" to step through the
    phases in RULES.md.
  - The turn number and date (Dec 1914, Jan 1915…, 48 turns to Nov 1918) go up. The log shows what happened.
  - Trenches dig in on boxes that weren't attacked, up to the current maximum.

- [x] **5. Combat**
  - Attacks spend offensive points (and munitions for barrages), resolve on the 2d6
    combat table, and change unit strength and box ownership.
  - Before committing an attack, the screen shows the column, the chance of taking the
    box, expected losses, and every shift that applied (terrain, national traits, unit
    quality, trench, winter).
  - Terrain and national traits (RULES.md §3–4) all work. The averages table in §9.3 is a
    passing test.
  - `tests/tests.html` is all green, including "same seed gives the same result".
  - Every battle is recorded in the state as `battles` (territory, month, steps lost), so
    the map can show battle scars and pencil notes (docs/STYLE.md §13). The order screen
    shows the planned attack as a grease-pencil arrow.

- [x] **6. Feel and sound**
  - The animations in docs/STYLE.md §8 that the UI overhaul (milestone 10) doesn't
    already cover: the Will gauge draining and the end-turn date flip. (Barrage, dice,
    losses and capture, skipping, fast mode and Reduce Motion are built in milestone 10.)
  - The sounds in docs/STYLE.md §9 (public domain or CC0, each under 100 KB, sources in
    `sounds/CREDITS.md`). Sound is on by default with a toggle on the top bar, and it
    respects the silent switch.
  - The interface details in docs/STYLE.md §13:
    - the desk lit by a warm lamp from the top left (a soft vignette);
    - commander cards sealed with a wax seal in the nation's colour;
    - drop caps and old-style numbers in the newspaper;
    - brass map pins marking your selected territory.
  - *Built in Version 11.9. The sounds are synthesised for the game (CC0), since no
    recordings could be fetched; see sounds/CREDITS.md.*
  *Ticked for v1.0: covered by the automated full-war playthroughs; the iPhone-only checks are in DECISIONS.md.*

- [x] **7. Supply, replacements, national will**
  - Out-of-supply units can't attack and lose strength.
  - Replacement points rebuild steps. National will changes as RULES.md says, and is
    shown as a bar for each nation.

- [x] **8. Save, export, import**
  - Auto-saves at the end of every turn. Closing and reopening the app resumes the game.
  - Export makes a file (share sheet or download). Import restores it exactly.
  - A bad file shows a friendly error instead of breaking the game.

- [x] **9. Events and computer opponent**
  - Dated events from `data/events.json` fire on time (gas, tanks, US entry, Russia
    leaves the war…) and appear in the log as a pop-up.
  - The computer side moves, attacks, repairs units and stops attacking at bad odds.
  - A full game can be played to an end condition from RULES.md, as either side.
  - The New Game screen offers the 4 difficulty levels (RULES.md §13) and a side choice.
    The Recruit advisor warnings work.
  - The running Armistice Score shows on the main screen. A "Nations" screen lists each
    nation's traits.
  - *The event pop-up became the telegram, and each nation's traits are on the Nations
    screen ("In effect").*
  *Ticked for v1.0: covered by the automated full-war playthroughs; the iPhone-only checks are in DECISIONS.md.*

- [x] **10. UI overhaul** (built in this order)
  1. **Board-game pieces.** Counters become chunky, slightly 3D pieces (top bevel and
     shadow) with a silhouette per unit type in the nation colour, a clear strength
     number and quality badges. Stacks show as a small tower with a count. Pieces sit
     beside town names, never on top. The German cross is clear at every zoom.
  2. **A bigger map to explore.** More scenery drawn around the playing area (the same
     72 territories and neighbours). The map always fills the screen, starts zoomed in
     on the front, and has a small locator map.
  3. **Orders, then commit.** Moves and attacks are queued as grease-pencil arrows
     (dashed = move, red = attack with its odds); tap an arrow to cancel it. COMMIT
     ORDERS plays them out with animation: pieces slide, barrage flashes, dice roll,
     losses tick off, territories change colour, the front line redraws. The enemy's
     turn plays the same way. Every animation can be skipped, there's a fast mode, and
     the phone's Reduce Motion setting is honoured (STYLE.md §8).
  4. **The War Office.** A ledger screen (STYLE.md §6) with, for each nation: Will
     (gauge and trend), OP, munitions, replacements and rail this turn, units and
     strength, VP cities held, the Butcher's Bill (month and total), the current
     commander; plus the Armistice Score, active events, countdowns and a small
     strength-over-time chart.
  *Ticked for v1.0: covered by the automated full-war playthroughs; the iPhone-only checks are in DECISIONS.md.*

- [x] **10b. The war economy** (RULES.md §19, Version 1.3, from docs/ECONOMY.md)
  - Manpower goes to replacements; Industry buys munitions (a stockpile of up to 3) or
    research. Unspent points are lost.
  - The War Office budget page at the start of each month: brass slider, research picker
    with progress bars, Auto-allocate (on by default on Recruit).
  - Research brings 7 techs early (2 that never happened); industrial cities change
    Industry when captured.
  - The War Office dashboard shows Manpower and Industry with trends, the stockpile as
    shells, research in progress with its expected month, and industrial cities.
  - German starting Will 108. The simulator includes the economy and was re-run.

- [x] **10c. Clearer play** (no rule changes)
  - The order slip explains itself: the roll needed on two dice, a strip showing what
    every roll would do, why the chance is what it is (e.g. dug in), and what would help.
  - BEST ATTACKS shows the three best attacks this phase on the map.
  - After each turn, a battle report for every attack; retreats and advances slide on
    the map.
  - A phase guide under the date; road moves outlined in brass, rail in blue, attackable
    enemy territories in red; MOVED / RAIL / ATK marks on pieces.
  - How to Play page, and a guided first turn (road move, rail move, stacked attack).

- [x] **10d. Road moves of 2, split and merge** (RULES.md Version 1.4)
  - A road move goes up to 2 territories through your own lines.
  - In your move phase, split a piece (leave a 1–2 step picket) or merge two pieces of the
    same nation and type. The computer merges its damaged pieces but never splits.

- [x] **10e. Phone layout** (no rule changes except when the budget page appears)
  - The top of the screen is two slim rows: a ☰ menu, the date and phase, and COMMIT;
    then a one-line phase guide (tap it for the full sentence). How to Play, the War
    Office, Auto-allocate, Fast mode and the title screen live in the ☰ menu.
  - Tapping a territory shows a compact tray: its name, one line of facts, and a row of
    its pieces to tap. The map stays visible above it. Territory details, column shifts,
    the dice strip, the war situation, dispatches and the map key are one tap away
    ("Details", "Why these odds") instead of always on screen.
  - The attack slip leads with a big "62% to take it" and the expected losses.
  - Each territory shows one big piece (at least 44 px when zoomed in) with the total
    steps and a ×N badge for the number of pieces, like an Axis & Allies stack.
  - Auto-allocate is on by default at every level. With it off, the budget page only
    appears in months when there is a real choice (research is open). RULES.md §19.4.
  - The phase guide no longer shows stale text while a turn plays back.

- [x] **10f. Board view, attack by moving in, A&A-style results**
  - **Board view** is the main playing view: the same 72 territories drawn as chunky,
    outlined regions that roughly follow the front (each at least 55–60 px on a phone),
    with the city name, a VP badge and one stack of pieces. It follows docs/STYLE.md
    (paper, ink, brass; a General Staff board, not a cartoon).
  - The historical map stays: a toggle switches between Board and Map, and the
    historical map is the zoomed-out overview, the locator and the background.
  - **C1: move into an enemy territory to attack.** In your turn, dragging or tapping
    units into an enemy territory queues an attack instead of a move (Axis & Allies
    "combat move"). Run `tools/levels.py` to confirm balance is unchanged and report
    any difference before changing RULES.md §8–9.
  - **C5: results the A&A way.** Keep the combat table engine. The attack slip and
    battle reports show the chance as one big number and the expected/actual losses
    as crossed-out pieces on each side.

- [x] **10g. The board as a map of territories** (Version 11.3)
  - The square board becomes an Axis & Allies-style map: the same 72 territories with
    real, recognisable shapes, stretched so each is big enough to tap on a folded phone.
    Owner colour at 60%. Sea, neutral countries, rivers and region names (STYLE.md §4.12).
  - The square board is gone; the campaign map stays as the zoomed-out overview.
  - No grid wording anywhere the player reads: territories are called by their town
    ("Laventie", not "Armentières / La Bassée E1"); events say "the Ypres sector" and
    "from Arras to Soissons".
  - No rule changes. Speed re-measured (PERFORMANCE.md): every target still met.
  - **Next, if still needed after playing on the new board — milestone B (a rules
    change):** fewer depth territories (2 per side instead of 3) in the three sectors
    that hardly moved all war: the Yser/coast, the Argonne and Lorraine/Vosges/Alsace
    (72 → 66 territories). Verdun and Ypres keep full depth. It needs the simulator
    rebuilt to read the map data, a stacking decision and a full balance re-run.
  *Ticked for v1.0: covered by the automated full-war playthroughs; the iPhone-only checks are in DECISIONS.md.*

- [x] **10h. Who's winning, and moving pieces together** (Version 11.6)
  - The war barometer under the top bar: where the war is heading ("On course for an
    Entente victory", "Too close to call, leaning Germany"), "You are winning / losing",
    the score and its change this month, and a needle from the Entente to Germany. Tap it
    for the Nations screen. Forecast data from `tools/par.mjs` (RULES.md §11).
  - Tapping your territory selects all its pieces that can move; tap a piece to leave it
    behind; tap a lit territory to move them all (RULES.md §8). A warning when a front
    territory would be left empty.
  - No rule changes, so no balance re-run.
  *Ticked for v1.0: covered by the automated full-war playthroughs; the iPhone-only checks are in DECISIONS.md.*

- [ ] **11. Playtest and polish** (now done as **V2.0**, below)
  - You play 3–4 full games (both sides, more than one difficulty).
  - We list everything that was boring or confusing, then fix it.
  - Every screen passes the "Is it cheesy?" checklist in docs/STYLE.md §11.

- [x] **12. Commander cards** (built in Version 11.0)
  - Each nation shows its current commander card (silhouette portrait, name, Strength,
    Flaw) on the Nations screen.
  - All the effects in RULES.md §15 work, each with a test.
  - Historical changes ask "Replace X with Y?". Sacking works, with its Will cost. The
    computer follows history.
  *Ticked for v1.0: covered by the automated full-war playthroughs; the iPhone-only checks are in DECISIONS.md.*

- [x] **13. Newspaper, Butcher's Bill and Real Voices** (built in Version 11.8)
  - A newspaper front page appears at the end of every turn: the masthead for your side,
    a generated headline (with `data/headlines.json` templates), propaganda spin, the
    Butcher's Bill line, and 2–3 real headlines from `data/news.json`.
  - Butcher's Bill totals on the Nations screen, with milestone headlines.
  - Quotes from `data/quotes.json` appear once each when triggered.
  - The Newspaper Archive keeps the last 12 papers.
  - An end-of-game report card compares your war with history.
  - Styling: aged paper, a serif headline font, a column layout that fits folded and
    unfolded.
  *Ticked for v1.0: covered by the automated full-war playthroughs; the iPhone-only checks are in DECISIONS.md.*

- [x] **14. Home-screen polish**
  - A manifest and icon let it launch full screen from the home screen.
    *Built in Version 11.9 (with a favicon, a loading line while the data loads, and the
    version number in brass on the title screen).*
  - *The second scenario (Spring 1918) moved to Later ideas for v1.0.*
  *Ticked for v1.0: covered by the automated full-war playthroughs; the iPhone-only checks are in DECISIONS.md.*

---

## Version 3: "The Great War" (docs/V3-DESIGN.md)
The redesign along the lines of Axis & Allies: all of Europe, dice for every piece, 14
turns. It replaces the V2 plan's direction. Version 12.5 stays live until Gate F. Build
one milestone at a time (V3-DESIGN.md §12) and stop at every gate.

- [x] **G0 Rules and data** — `docs/RULES-V3.md`, `data/v3/` (map, units, research,
  events, nations, rules, scenario-1914, ai), `tools/gwsim.py`, `docs/BALANCE-V3.md`.
  The §11 healthy ranges pass on two seeds of 1,000 wars.
  **Gate A passed (12 December 2026):** Alex approved the rules summary and all the
  "Decisions to check" in BALANCE-V3.md.
- [ ] **G1 Map** — `tools/build-map-europe.mjs` draws `img/map-europe.svg` from Natural
  Earth with the 1914 borders and writes the anchors and front viewBoxes into
  `data/v3/map.json`; `v3-preview.html` shows it. The whole-Europe view is an overview;
  pieces are played in six front views, where every territory is at least 44 px. Two
  neighbour pairs added (Berlin–Vienna, Silesia–East Prussia; BALANCE-V3.md).
  **Gate B passed (12 December 2026)** with fixes: solid borders between every
  territory, distinct nation colours, hatching for nations not yet at war, side rims on
  chips, names beside their city markers (the overlap check includes the markers), and
  the Sea button visible on a folded phone.
  - *For G3:* use the overview's empty strips above and below the map for the score and
    income; replace the NATO unit symbols with simple silhouettes (STYLE.md §5) or add a
    tap legend.
- [x] **G2 Engine** — `v3/js/engine/`: units, buying, attack moves, dice battles that
  run over several turns, other moves and rail, landings and ships, placing, income
  with the blockade and U-boat raids, events and research, morale, sudden death and the
  armistice. Engine only, no screens. Every action takes a state and returns a new one.
  64 tests in `tests/v3-tests.js`. The computer player (ported from the simulator) plays
  whole wars through the engine; `node tools/gw-par.mjs 4000` checks the engine against
  `tools/gwsim.py`: all 30 numbers within 5 points (largest gap 2.4). This found three
  places where the simulator didn't follow RULES-V3.md; it does now, and the healthy
  ranges still pass (BALANCE-V3.md, "G2"). Details the rules left open are in RULES-V3.md
  §14; **Alex approved them on 18 December 2026** (US pieces only at London, Picardy and
  Marseille).
- [ ] **G3 Playable UI (Gate C)**, in two pull requests. Plan approved 18 December 2026:
  Gate C is a war against the computer (choose your side at New war); two players on one
  phone stays as an option.
  - [x] **G3a** — the game at `.../v3/` (`v3/index.html`, `v3/js/main.js`, `play.js`,
    `ui/map.js`, `ui/pieces.js`, `ui/sheets.js`, `v3/css/game.css`): New war (Central
    Powers, Entente or both; the computer's level), the top bar (date, side and step,
    money, Undo, the next-step button), the strip (victory cities, income; tap for every
    nation's money, income and morale), the fronts bar with a red dot where a battle is
    on, silhouettes on the unit chips, research, buying, attack moves, other moves, rail,
    ships, landings, gas, stormtroopers, withdrawing, placing, and the computer's turn
    with a report. Telegram choices are plain buttons for now. Battles show as a list
    of results. `tools/ui_playthrough_v3.py` plays three whole wars through the screen
    (`ui_playthrough.py --all` runs it too).
  - [x] **G3b** — the battle board: the odds before an attack is confirmed, then one
    battle at a time with the dice (under a second; tap to skip; still with Reduce
    Motion), choosing your losses (cheapest first is filled in) and a result line.
    Telegrams on telegram paper ("TELEGRAM — URGENT", sliding up). Saves after every
    order (`v3/js/save.js`), Continue, Export and Import. The end of the war: a War
    Office report card stamped VICTORY, DEFEAT, ARMISTICE or PEACE NEGOTIATED, and Play
    again. From the G3a phone check: research is a one-line strip (the full sheet opens
    on a tap; a standing order is funded again and the step skipped when nothing
    changed); the map fills the full width, folded, and drags up and down; the move
    note clears when the step changes; and a sheet that opens by itself leaves the map
    at least half the screen, folded (▴ makes it bigger).
- [x] **G4 Computer opponent** — the computer already played (ported in G2); now it plays
  better. It keeps fewer men idle, adds more to an attack before stopping, sees the
  creeping barrage in its odds, buys infantry where it is short of men, and throws
  everything in on the war's last move. The levels now differ in caution as well as PP
  (PP unchanged). At Regular the new computer beats the old one from both sides
  (BALANCE-V3.md, "G4"). After its turn the map shows its attacks as red arrows and the
  report leads with the worst news. The start screen says how each level plays.
- [ ] **G5 Story layer (Gate D)** — the plan is in `docs/G5-PLAN.md`:
  - [x] **G5a Generals:** 15 cards, appointed by telegram, with orders on the attack screen;
        engine, simulator and computer all use them (RULES-V3.md §13).
  - [x] **G5b Newspapers and the report card:** a front page each winter and a last edition when
        the war ends; the report card sets your war beside history (RULES-V3.md §9).
  - [x] **G5c Sound and field notes:** the seven sounds with a speaker button that mutes them,
        and a pencil button for field notes, with Copy for Claude and the bug bundle.
  - [x] **G5d Warnings** from a first full war, played by Claude (PLAYTEST.md, 28 December 2026).
  - [ ] **Gate D:** Alex plays a whole war against the computer and sends his field notes.
- [ ] **G6 Polish and balance (Gate E):**
  - [x] **The 7-city win and the final balance** (28 December 2026; BALANCE-V3.md, "G6").
  - [x] **G6a Clearer screens:** why income changed, attacks with almost no chance, research by nation (PLAYTEST.md, 28 December).
  - [ ] The advisor.
  - [ ] **Gate E:** Alex scores the fun 4 out of 5 or better.
- [ ] G7 Switch over (Gate F)
  - *The two notes below are settled by G6:*
  - *For G6 (balance), after G4:* the Entente still win a little under 35%, "Straight at
    France" is at the 60% line, and Veteran and Field Marshal are hard (BALANCE-V3.md, "G4").
  - *For G6 (balance):* the Entente win 32–35% of computer-against-computer wars since
    the US ports change (BALANCE-V3.md, "G3a"); seed 2 is just under the healthy range.
    Alex, 20 December 2026: leave it for G6, because G4 changes the computer and will
    move the numbers.

---

## Version 2 (docs/V2-PLAN.md)
The plan is in `docs/V2-PLAN.md`. One milestone at a time, in order, and stop at every
**gate** for Alex's decision. Every rule change follows V2-PLAN.md §1: design, simulator
behind a switch, `matchups.py` and `levels.py`, before-and-after tables, approval, then
build, tests, `node tools/js-par.mjs 200`, `python3 tools/ui_playthrough.py --all`, pull
request. The game is Version 12.0 at V2.0 and goes up 0.1 per pull request; RULES.md
becomes Version 2.0 at V2.1.

```
V2.0 build tools ─► Alex plays ─► fixes ─► GATE A ─► V2.1 design+sim ─► GATE B ─► V2.1 build
                                              │                                        │
                                              └──── board crowded? ──► GATE C ─► V2.2 (only if yes)
```

- [ ] **V2.0 Playtest and polish** (V2-PLAN.md §3; no new rules unless a fix needs one)
  - *Tools built in Version 12.0:* ☰ → Field note and ☰ → Field notes (edit, delete),
    Copy for Claude, the bug bundle, the turn timer (minutes per month on the report card),
    and `tools/ui_playthrough.py` in the pull-request checklist.
  - Then Alex plays: Entente on Regular, Germany on Recruit, and optionally a third war
    (V2-PLAN.md §3.2), with a final note after each war (Fun, Clarity, Pace, Difficulty,
    and the Gate C question). Then triage (§3.3): P1 broken, P2 confusing, P3 slow, P4
    wish; the table is shown before fixing.
  - Acceptance:
    - [ ] Field notes, Copy for Claude, the bug bundle and the turn timer all work on the iPhone.
    - [x] `ui_playthrough.py --all` is in the repo and passes. *(Version 12.2: fixed seeds,
          so it repeats exactly; a run passes on reaching the report card.)*
    - [ ] Alex has finished at least 2 full wars.
    - [ ] No P1 or P2 left open. Top P3s fixed.
    - [ ] The mid-war average is ≤ 2.5 minutes per month. If it's slower, the slow screens
          are in the triage.
    - [ ] **Gate A answered:** is the game fun enough to expand (Fun ≥ 3)? If not, more
          polish comes before V2.1.
    - [ ] **Gate C answered:** was the board crowded or fiddly in the Yser, Argonne or
          Vosges? Yes → V2.2 goes ahead. No → V2.2 moves to Later ideas.

- [ ] **V2.1 Heavy artillery** (V2-PLAN.md §4; RULES.md §20, Version 2.0; after V2.0)
  - A new piece bought with Industry (2 steps, 6 IP + 1 MP, war limits per nation) with
    no combat strength: an attack next to it gets +1 column, but only if it fires a
    barrage. Moves 1 by road; can't hold a territory alone; retreats or is captured.
  - First a design and simulator session: Variants A–D and two cap sets in
    `tools/wfsim.py` (V2-PLAN.md §4.2), then **Gate B** (Alex picks the variant), then
    the build (§4.3–§4.6), then fixes. Switch: `enabled` in the data.
  - Acceptance:
    - [x] Variant chosen at Gate B with the simulator tables in BALANCE.md (B 3/3/2/0).
    - [x] Game engine (js-par 200) inside every healthy range. Report whether the Entente
          lean is fixed. **Not met** (Version 12.3): with guns on the engine gives 22 / 69 / 9,
          and neither lever (a barrage of 2 for Entente guns, historical arrival dates)
          brings Germany above 28%. Shipped switched off; see BALANCE.md (V2.1 in the game).
          **Met in Version 12.5:** the engine's computer was fixed (empty territories,
          DECISIONS.md 204–211), and with guns on the engine gives **42 / 46 / 13**: the
          Entente lean is fixed. Guns switched on (`"enabled": true`).
    - [x] Stalemate check passed (captures per year within ±15% for 1915–17; the engine's
          compared with the simulator's, V2-PLAN.md §4.2): Version 12.5, −2 / −1 / +6%.
    - [ ] French wasted IP down at least 30%.
    - [x] RULES.md §20 written (Version 2.0), and §4, §9.1 and §19.9 updated.
    - [x] HISTORY.md has sourced notes. STYLE.md has the piece. DATA.md updated.
    - [x] All tests pass. `ui_playthrough.py --all` 4/4 (and a run with guns on). Performance as before (PERFORMANCE.md, Version 12.3).
    - [x] Phone checks added (selecting guns and their range, the order slip, the War Office), for when guns are switched on.

- [ ] **V2.2 Quiet sectors** (V2-PLAN.md §5; *only if Gate C says yes*; RULES.md §2, §3, §12)
  - Merge the support and front rows in the Yser, Argonne and Vosges: 72 → 66
    territories, stacking 4 in a merged territory (simulate 3 and 4).
  - First the simulator refactor as its own pull request: `tools/wfsim.py` reads
    `data/boxes-west.json`, with a war-by-war equivalence fixture on the 72-territory
    map (§5.3). Then data, engine (no fixed 6-column assumptions: `line` and `depth`),
    board, saves (old saves: a telegram and a new war, no migration), rules and docs.
  - Acceptance:
    - [ ] The simulator refactor is merged first, with the equivalence test passing.
    - [ ] The merged map is simulated with stacking 3 and 4. Tables in BALANCE.md, inside
          every healthy range. Gate approval recorded.
    - [ ] Game engine (js-par 200) inside the ranges.
    - [ ] Docs updated (V2-PLAN.md §5.5). All tests pass. `ui_playthrough.py --all` 4/4.
          Performance targets met.
    - [ ] Phone checks: the Yser, Argonne and Vosges are easy to tap, folded.

---

## Version 2 and later (don't build yet)
- V2: The Axis & Allies turn. Each is a separate milestone with its own simulator
  re-run (`tools/wfsim.py`, `python3 tools/levels.py`) and a report on what changed:
  - **V2a (C2): Buy units with Industry.** A purchase step in the War Office; new units
    are placed in your rear cities. *(Built in Version 11.1, RULES.md §19.9; not ticked
    until it's checked on the phone. Open question: DECISIONS.md 136.)* Part 1 of the economy (Manpower, Industry, munitions
    stockpile, research, industrial cities) is milestone 10b.
  - **V2b (C3): Income from territory.** Every named city pays Industry each month to
    whoever holds it (extending the industrial cities of §19.3), so taking ground pays.
  - [ ] **V2c (C4): Fewer kinds of points.** An attack costs Industry instead of a separate
    Offensive Point. *Design approved (DECISIONS.md 147): 1 IP per attack from the
    munitions stockpile (2 for a coalition attack), stockpile max 6, at most 3 attacks a
    nation a month, Entente max barrage +1 from January 1918; commanders' OP effects
    become attack-limit effects.* *(Built in Version 11.4, RULES.md Version 1.9 §6, §9.1,
    §15, §19; not ticked until it's checked on the phone. Balance: BALANCE.md "V2c".)*
  - [ ] **V2d: Research from 1915.** Steel helmets (+1 Manpower every 3rd month), trench
    mortars and flamethrowers (+1 column against trench 3, for 3 months after they
    arrive), and a +2 limit on trench-breaking bonuses. The budget page says when
    research next opens. *(Built in Version 11.5, RULES.md Version 1.10; not ticked
    until it's checked on the phone. Balance: BALANCE.md "V2d", DECISIONS.md 154–160.)*
  - V2e (artillery pieces) is now **V2.1 Heavy artillery** above. V2f (the war at sea)
    is in Later ideas until you've played a full war.
- V3: Eastern Front and Russia, so Germany fights on two fronts.
- V4: More nations (Austria-Hungary, Italy, Ottomans), naval blockade and U-boats.

## Pending rule fixes
Gaps in RULES.md found in the first session. Each has a suggested fix that matches
`tools/wfsim.py` where the simulator covers it. **Not agreed yet:** when we reach the
milestone in brackets, confirm the fix, then update RULES.md and the code together.

4. **[5, 12] Commander bonuses stack.** *(Built in milestone 12, RULES.md §15.2a.)* Haig's "+1 OP from 1916" and Hindenburg &
   Ludendorff's "+1 RP" are added on top of the §6 table (so GBR has 3 OP in 1916–17; since V2c, 4 attacks a month).
5. **[5] Mixed stacks and the French 75s.** The trait applies if any French unit is in
   the defending box.
6. **[5] Futile attacks in a coalition attack.** The nation with the most steps in the
   attack pays the 3 Will.
7. **[5] Empty enemy box.** No dice roll: it's captured automatically, still costs 1 OP (1 IP and one of the month's attacks since V2c),
   and needs an adjacent in-supply unit.
8. **[5] Tanks alone in a box.** The box counts as empty. If it's attacked, the tanks
   retreat, or are destroyed if they can't.
9. **[5] Retreats** respect the 3-unit stacking limit. If two boxes are equally deep, the
   player picks (the computer picks the first).
10. **[5] Taking losses.** Automatic in v1, strongest unit first. Choosing by hand is a
    later idea.
11. **[7] Rebuilt units (2 RP)** come back as the nation's basic infantry (US Infantry for
    the USA), Regular quality, in a rear box the player picks. Elite and Stormtrooper
    status is lost.
12. **[9] Elite is permanent** until the unit is destroyed. That covers the Old
    Contemptibles after Sir John French leaves, and the Dominion corps.
13. **[9] Hindenburg Line.** Units in G1 of lanes 5–8 move to G2 (or to G3 if G2 is
    full). Those G1 boxes become Entente-owned at trench 0. No Will change.
14. **[9] Reinforcements** go in a rear box of the player's choice with room (the computer
    picks at random). GBR goes in lanes 1–6 and the USA in lanes 9–12. If there's no room,
    the unit waits a turn.
15. **[7] Will rounding.** "1 per N steps, rounded down" is worked out each turn and the
    remainder is dropped. Belgian losses are counted separately against FRA.
16. **[7] USA Will reaching 0.** Nothing sudden happens, but US units can't attack while
    US Will is 0.
17. **[9, 12] Match RULES.md to the simulator.**
    - The AI stops attacking at "this turn's RP + 2", not next turn's.
    - The Kaiserschlacht gamble (now −20) and H&L's "last gamble" (−3 a month) both apply in
      1918. *(Built in milestone 12; the simulator now really applies the gamble,
      DECISIONS.md 121.)*

## Later ideas
- **V3 newspaper archive:** read last winter's paper again (Version 12 keeps its last 12).
- **V3 papers with two players:** a paper for each side. Now both read the Central Powers' one.
- **V3, G6:** the computer rarely uses Brusilov's order (6% of wars) or Nivelle's (1%): by
  then its Russia and France seldom have the spare men for a big attack.
- **V3:** *East first* wins only 23–25% of its wars, and its computer never attacks in August 1914.
- **V3:** Italy tips only 4–5% of wars (BALANCE-V3.md, "G6").
- **V3:** the computer Central Powers don't make a special push for the seventh city; the Entente
  do fight to take it back.
- **V3 map:** Bulgaria's Aegean coast (Thrace, 1913–19) touches the Mediterranean, but
  map.json doesn't list it as a coast. It changes nothing yet; check when ports and
  landings are built (G2).
- Let the player choose which unit takes each step loss (see pending fix 10).
- Let the player choose where their own RP go (repairs and rebuilds) on the Nations
  screen. For now they're spent automatically, as the computer does (DECISIONS.md 30).
- Let the player choose where reinforcements arrive, and which units become
  stormtroopers (DECISIONS.md 47, 50).
- The Recruit advisor also highlights weak friendly front boxes (RULES.md §13).
- A separate Research page reachable from the War Office at any time (for now the
  research ledger is at the bottom of the budget page, and progress is on the dashboard).
- A guided first turn as Germany too (the coach and its data already allow it).
- With Auto-allocate on, a one-line notice when research first opens (Jan 1916), so a
  new player learns it exists without the budget page interrupting (milestone 10e).
- Some pieces with no room in a thin territory get pushed outside it on the campaign map
  (the Belgian piece on the Yser stands in the sea). The board (10f) gives every square a
  fixed spot; the map could get the same from tools/build-map.mjs.
- On a folded phone the locator covers the board's top-left square until you scroll;
  it could shrink or tuck away on the board.
- While a commander question or budget waits, the phase label shows the next phase
  ("War Office budget") rather than "Commanders"; it could name the question instead.
- Commander cards in the newspaper ("NIVELLE OUT — PÉTAIN TAKES COMMAND") come with
  milestone 13, and the wax seal on the cards with milestone 6.
- Bought units could be Green for their first month or two, like Kitchener's men
  (V2a keeps them Regular; it would need a balance re-run).
- A tap on a rear city tab could flash that city on the map, so you can see where it is.
- **France arms the Americans** (from the V2c design, approved for this list): spare
  French Industry pays for US units or US barrages. All US field artillery and the US
  tanks were French-made (HISTORY.md). It gives the Entente's wasted IP in 1917–18 a use.
  Still wasted with V2c built: France about 54 IP in 1917 and 33 in 1918 (BALANCE.md V2c).
  In the simulator it's `usa_ip_late` (off).
- **V2e: Artillery pieces** (now planned as **V2.1 Heavy artillery**, docs/V2-PLAN.md §4): a Heavy artillery
  piece (2 steps, about 6 IP + 1 MP, about 3 a nation) bought with Industry. An attack on
  a territory next to it gets +1 column, but only if it fires a barrage. It can't attack
  or hold a territory alone, moves 1 territory by road (rail as usual), and falls back
  or is lost if its territory falls.
- **V2f: The war at sea** (held until after a full war is played): a small North Atlantic
  panel. Germany buys U-boats with Industry, Britain buys escorts; each month the U-boats
  roll to sink British Industry and Will and escorts sink U-boats. Unrestricted
  submarine warfare (Feb 1917) doubles their effect and brings the Americans in sooner;
  Convoys become a British research (historically May 1917). The blockade stays as it is.
- **Aircraft:** squadrons bought with Industry, +1 column for one attack (artillery
  spotting) or cancelling the enemy's squadron; the Fokker Scourge (1915–16) and Bloody
  April (1917) swing the air war.
- **Trench weapons, other versions** (V2d testing, BALANCE.md): a permanent +1 against
  trench 2+ gave Germany 16%; one use a month, a smaller cap, saving 1 attacker step, or
  a few uses each were all still 26–34% for Germany. Only the 3-month surprise kept the
  balance.
- **A second scenario: Spring 1918** (from milestone 14): about 9 turns from the German
  spring offensive, added using **only data files**, as proof the design can grow.
- **Losses as pips going hollow** (STYLE.md §8): during the playback, a hit piece's
  strength pips empty one by one. Version 11.9 keeps the red "−2" floating up.
- **Real recorded sounds** (STYLE.md §9): swap the synthesised sounds for CC0
  recordings from freesound.org (sounds/CREDITS.md says how), if you'd like them.
- **iPhone launch images** (Milestone 14): Safari's per-screen-size splash pictures. For
  now the app opens straight onto the dark desk with "Unfolding the map…".
(Claude Code: add ideas here instead of building them.)
