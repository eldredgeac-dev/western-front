# V2-PLAN.md — Version 2 roadmap: playtest, heavy artillery, quiet sectors

Written 4 December 2026 against **game Version 11.9 / RULES.md Version 1.11**
(241 tests passing, all V1 milestones built).

**For Claude Code:** this is the plan for Version 2. Read it with CLAUDE.md, RULES.md,
BALANCE.md and DECISIONS.md. Work **one milestone at a time, in order**, and stop at
every **gate** for Alex's decision. Never start a milestone's build before its design
and simulator results are approved. Add the three milestones (V2.0, V2.1, V2.2) to
MILESTONES.md with the acceptance checklists below.

---

## 0. Summary

| Milestone | What | Changes rules? | Depends on | Size |
|---|---|---|---|---|
| **V2.0 Playtest and polish** | Tools for playtesting (field notes, bug bundle, turn timer, the UI playthrough check), then Alex plays 2–3 full wars, then fixes | No (fixes may) | — | 1 build session, 2–3 evenings of play, 1–2 fix sessions |
| **V2.1 Heavy artillery** | A new piece bought with Industry that supports barrages. It soaks up the Entente's wasted Industry and may correct the Entente lean. | Yes, §20 | V2.0 done | 1 design and simulator session, 1 build session, 1 fix session |
| **V2.2 Quiet sectors** *(conditional)* | Merge the support and front rows in the Yser, Argonne and Vosges: 72 → 66 territories. The simulator first learns to read the map from data. | Yes, §2, §3, §12 | V2.0 gate says yes | 1 simulator refactor session, 1 data and map session, 1 fix session |

**Order and gates:**
```
V2.0 build tools ─► Alex plays ─► fixes ─► GATE A ─► V2.1 design+sim ─► GATE B ─► V2.1 build
                                              │                                        │
                                              └──── board crowded? ──► GATE C ─► V2.2 (only if yes)
```

---

## 1. Ground rules for all of Version 2

1. **The same process for every rule change:**
   1. Write the design (this file gives a starting design).
   2. Put it in `tools/wfsim.py`, behind a config switch that's off by default.
   3. Run `matchups.py` and `levels.py`.
   4. Show before-and-after tables.
   5. **Wait for approval.**
   6. Build it in the game.
   7. Write tests.
   8. Check the game engine with `node tools/js-par.mjs 200`.
   9. Run `tools/ui_playthrough.py --all`.
   10. Open a pull request.
2. **Healthy ranges** (unchanged from BALANCE.md):
   - Standard and Expert matchups: each side wins 35–55%, draws under 25%.
   - Turtle and reckless stand-ins win under 20%.
   - Every difficulty column steps down level by level.
   - The game engine (js-par 200) is inside the same ranges.
3. **Feature switches.** Each V2 feature can be turned off in its data file (for example
   `"enabled": false` in `unit-types.json` or `boxes-west.json` metadata), so it can be
   rolled back without reverting code.
4. **Versions.** RULES.md becomes Version 2.0 at V2.1. The game becomes Version 12.0 at
   V2.0 and goes up by 0.1 per pull request.
5. **Every pull request** must pass:
   - all tests;
   - `python3 tools/ui_playthrough.py --all` (4/4 pass);
   - the PERFORMANCE.md targets (`node tools/perf.mjs`).

   It also adds any phone checks to DECISIONS.md.
6. **The model to use.** Opus for design, simulator work and the V2.2 refactor. Sonnet
   is fine for UI-only work and small fixes.

## 2. The baseline: where Version 11.9 stands
| Measure | Value | Source |
|---|---|---|
| Game engine, careful vs careful (js-par 200) | **Germany 34% · Entente 56% · draw 11%**, just outside the ranges on both sides | BALANCE.md, V2d |
| Attacks per war / captures per war | 84 / 61.5 | BALANCE.md, V2d |
| French mutinies | 76% of wars | BALANCE.md, V2d |
| Wasted French Industry | about 54 IP in 1917, 33 in 1918 | MILESTONES.md, V2c notes |
| Recruit, careful player | 81% as GER, 82% as ENT | BALANCE.md, idle reserves |
| Recruit, beginner as Germany | **16%** | BALANCE.md, idle reserves |
| Full UI playthrough (4 runs) | 4/4 pass, 48 papers each, no errors | ui_playthrough.py, 4 Dec 2026 |

Three issues are carried into Version 2: **the Entente lean**, **beginner Germany on
Recruit**, and **wasted French Industry**. V2.1 is designed with all three in mind.

---

## 3. V2.0 Playtest and polish

**Goal:** find out from a human whether the game is fun, clear and paced well, then fix
what matters most. **No new rules** unless a fix needs one, and any rule fix goes
through the §1 process.

### 3.1 Tools to build first (one session, no rule changes)
1. **Field notes.**
   - ☰ → **Field note**: a text box. The note is tagged automatically with the version,
     side, difficulty, month and phase.
   - Notes are kept in localStorage, and listed in ☰ → **Field notes** with
     delete/edit.
   - Styled as a pencil note on the desk (STYLE.md §6).
2. **Copy for Claude.**
   - A button in Field notes copies one Markdown block: the version, settings, every
     note with its month, plus a short game summary (month, Will per nation, Armistice
     Score, units per side).
   - A second button exports a **bug bundle**: one `.json` file with the notes, the
     current save and the version, through the share sheet or a download.
3. **Turn timer.**
   - Record the real minutes spent per month. Ignore gaps over 5 minutes (the phone was
     put down).
   - Show "average minutes per month" on the report card, and in the Copy-for-Claude
     block.
4. **The UI playthrough check.**
   - Add `tools/ui_playthrough.py` (supplied with this plan) to the repo.
   - Add one line to CLAUDE.md: *"Before every pull request, run
     `python3 tools/ui_playthrough.py --all` against a local server; all runs must
     pass."*
   - Install Playwright if needed; the script's header says how.
5. **Tests** for note storage, the export format and the timer's idle rule.

### 3.2 The playtest (Alex)
Play from the **home-screen app** on the iPhone, with sound on, folded for at least
one war.

| Session | Side and level | Why |
|---|---|---|
| 1 | **Entente, Regular**, a full war | The main experience, and the forgiving side |
| 2 | **Germany, Recruit**, a full war | Tests the weakest spot in the numbers (beginner Germany on Recruit, 16%) |
| 3 *(optional)* | Entente on Veteran, or Germany on Regular | Is the challenge fair? |

**While playing:** add a field note whenever something is confusing, slow, boring,
broken, unhistorical, or especially good. One line is enough.

**After each war,** add one final note:
```
Fun 1-5:      Clarity 1-5:      Pace 1-5:      Difficulty fair? (too easy / right / too hard)
Best moment:
Biggest frustration:
Did the board feel crowded or fiddly anywhere? Where?        <- answers Gate C
Did attacks feel like real planned offensives, or like dice?   <- informs V2.1
Did Germany (or the Entente) feel too strong?                  <- informs V2.1 balance
```
Then send the **Copy for Claude** text to Claude Code with the prompt in §7.2.

### 3.3 Triage and fixing (Claude Code)
1. Sort every note:
   - **P1, broken:** a wrong result, losing progress, or getting stuck.
   - **P2, confusing or misleading.**
   - **P3, slow or tedious.**
   - **P4, wish.**
2. For each item: likely cause, a fix proposal, effort (S/M/L), and whether it changes
   a rule.
3. Fix **all P1 and P2**, and the **top 5 P3** by impact divided by effort.
4. P4 items go to Later ideas. Any fix that changes a rule follows §1.
5. Show Alex the triage table **before** fixing.

### 3.4 Acceptance (tick V2.0 when all are true)
- [ ] Field notes, Copy for Claude, the bug bundle and the turn timer all work on the iPhone.
- [ ] `ui_playthrough.py --all` is in the repo and passes.
- [ ] Alex has finished at least 2 full wars.
- [ ] No P1 or P2 left open. Top P3s fixed.
- [ ] The mid-war average is ≤ 2.5 minutes per month. If it's slower, the slow screens
      are in the triage.
- [ ] **Gate A answered:** is the game fun enough to expand (Fun ≥ 3)? If not, more
      polish comes before V2.1.
- [ ] **Gate C answered:** was the board crowded or fiddly in the Yser, Argonne or
      Vosges? Yes → V2.2 goes ahead. No → V2.2 moves to Later ideas.

---

## 4. V2.1 Heavy artillery

**Goal:** offensives you **prepare**: you bring up the guns, stock shells, then strike.
It also gives the Entente's spare 1917–18 Industry a real use, and is the chance to
correct the Entente lean (§2).

**History** (Claude Code checks these against sources and adds them to HISTORY.md before
building):
- Germany's heavy-howitzer advantage in 1914–15. This is already the "Heavy howitzers"
  trait in RULES.md §4.
- The French heavy artillery programme of 1916 onwards. This is already the research in
  §19.5, and France ended the war with about 6,000 heavy guns.
- The British siege batteries and the Somme preliminary bombardment.
- Bruchmüller's short, precise barrages in 1918.

**Design principle:** heavy guns multiply shells; they don't replace them. A gun only
helps an attack that **fires a barrage**.

### 4.1 The starting design (Variant A)
**A new piece, Heavy artillery:**

| Property | Value |
|---|---|
| Steps | 2 (they show its condition; they don't count as combat strength) |
| Cost | **6 IP + 1 MP**, through New units on the War Office (§19.9) |
| Available | January 1915 (Germany from the start, if Variant C is chosen) |
| War limit | Germany 3 · France 3 (+2 with the Heavy artillery programme) · Britain 2 · USA 0 |
| Road move | **1 territory**, so it's slow to bring up. Rail moves as normal; each uses one of the nation's rail moves. |
| Holding ground | Can't hold a territory alone (like Tanks). If it ends a move phase alone next to the enemy, it falls back 1 territory towards the rear. |
| Combat strength | **None.** Its steps never count in the attack or defence ratio. |

- **Support fire:**
  - An attack into an enemy territory **adjacent to** a friendly Heavy artillery piece
    gets **+1 column**, but only if that attack spends **at least 1 munition** on a
    barrage.
  - Each piece supports **one attack per month**.
  - An attack gets at most **one** artillery bonus, however many guns are near.
- **Separate from the trench cap.** The bonus does **not** count towards the +2 cap on
  anti-trench bonuses (V2d). It still obeys the normal 1:2 and 4:1 limits on the
  column.
- **If its territory falls:**
  - If the defenders retreat, the guns retreat with them.
  - If the defenders are wiped out, the guns are **captured**: lost, and the capturer
    gains 1 Will.
  - Guns never take step losses while other pieces share their territory.
- **Replacements:** 1 MP restores 1 step, as for infantry. A gun with 1 step still
  supports normally. (Steps matter for what happens when it's captured; see open
  question 4.)

### 4.2 Variants to simulate (pick one)
| Variant | Adds | Why test it |
|---|---|---|
| **A** | §4.1 only | The baseline |
| **B** | A + **defensive fire**: an enemy attack into a territory adjacent to your guns gets **−1 column** if you spend 1 munition from the stockpile. Once per piece per month, and the computer always uses it if it has a munition. | Historically, defensive barrages broke attacks. Strengthens the stalemate. Risk: too much defence. |
| **C** | A + **Germany starts with 2 Heavy artillery** (in the support row of the Somme and Verdun lanes), and the blanket "Heavy howitzers: +1 column in 1915" trait (§4) is **removed** | Turns an invisible trait into pieces you place. May correct the Entente lean by making Germany's 1915 edge depend on good play. |
| **D** | B + C | |
| **Caps** | Each of A–D with caps 3/3/2/0 and 2/2/2/0 | Sensitivity |

**Metrics for each variant** (simulator, 200 wars per row; game engine 200 wars for the
winner):
- Win, draw and loss: Standard/Standard, Expert/Expert, Turtle/Standard both ways,
  Reckless/Standard both ways, Beginner/Standard both ways.
- Difficulty table (`levels.py`), including the Recruit beginner-as-Germany row.
- **Captures per year (1915, 1916, 1917, 1918),** to check the stalemate survives. Stay
  within ±15% of V2d in 1915–17. In the simulator, compare with the simulator without
  guns; for the game's engine, compare with **the simulator** (the tuned model), not the
  engine without guns (Alex, 11 December 2026, DECISIONS.md question 13).
- Attacks per war, mutiny rate, average war length.
- **Wasted IP per nation per year** (`tools/waste.py`). Goal: French waste down at
  least 30%.
- Guns bought per nation, guns captured per war, the share of attacks with gun support.

**Choosing the winner:**
1. Inside every healthy range.
2. Closest to Germany 45% / Entente 40% / draw 15% (Standard/Standard, game engine).
3. Stalemate intact.
4. Beginner-as-Germany on Recruit at 25% or better if possible.
5. Ties go to the simpler variant.

### 4.3 Computer opponent
- **Buying:** after topping up munitions, buy guns before research once the nation has
  planned attacks (its top attack score > 0 in the last 2 months). Respect the war
  limits.
- **Placement:** each month, move each gun towards the friendly territory adjacent to
  one of its **top 3 attack targets** for next month. Never end in a territory where it
  would be alone.
- **Attacking:** score supported attacks with the +1 included, and always spend at
  least 1 munition when a gun is supporting.
- **Variant B:** guns also gravitate to the most threatened friendly territories, using
  the existing threat score (§14).

### 4.4 UI (STYLE.md)
- **The piece:** a **howitzer silhouette**, two steps as pips, the national mark, and
  a strength number shown as "2 guns".
- **Selecting it:** the enemy territories it can support get a **dashed brass outline**
  (its "range").
- **Order slip:** a line "Heavy guns at Albert: +1 (barrage fired)". If no barrage is
  set: "Heavy guns idle: add a barrage to use them".
- **War Office:** Heavy artillery appears under New units, with cost, war limit used,
  and the arrival city.
- **Nations screen:** guns per nation, and guns lost.
- **Newspaper:** new headline templates "GREAT BOMBARDMENT AT [place]" and
  "ENEMY GUNS TAKEN AT [place]"; the Kriegszeitung gets German versions.
- **Real Voices:** consider one public-domain quote about the guns, published before
  1929 and with a checked source.
- **Sound:** the barrage sound plays louder or longer when guns support.

### 4.5 Data and code
- `data/unit-types.json`: a new type `heavy-artillery` with `maxSteps 2`,
  `roadDistance 1`, `cannotHoldAlone`, `noCombatStrength`, and `support`
  `{columns 1, needsBarrage true, range "adjacent", perMonth 1}`.
- `data/economy.json`: cost, war limits, the Heavy artillery programme's +2, and an
  `enabled` switch.
- The engine (`combat.js`, `orders.js`, `ai.js`, `turn.js`, `explain.js`):
  - the support check;
  - one use per month, reset in the turn loop;
  - retreat and capture rules;
  - no strength in ratios;
  - explanations for the order slip.
- `tools/wfsim.py`: a `heavy_art` config with the variants; `waste.py` reports gun
  purchases.
- Saves: bump the save version. Old saves load with no guns.

### 4.6 Tests (at least)
- Support applies only when it's adjacent, a barrage was fired, and the gun hasn't
  been used this month.
- At most one bonus per attack. The +2 anti-trench cap is unaffected. Columns stay
  clamped.
- Guns add 0 to the ratio, can't attack, can't hold alone (they fall back), move 1 by
  road and use a rail move by rail.
- Capture and retreat behave as §4.1 says. The capturer gains Will.
- Purchase cost, war limits, the programme bonus, and arrival as for other new units.
- The computer buys and places guns (a scripted scenario with a fixed seed).
- Old saves still load.

### 4.7 Acceptance (tick V2.1 when all are true)
- [ ] Variant chosen at Gate B with the simulator tables in BALANCE.md.
- [ ] Game engine (js-par 200) inside every healthy range. Report whether the Entente
      lean is fixed.
- [ ] Stalemate check passed (captures per year within ±15% for 1915–17; the engine's
      compared with the simulator's, §4.2).
- [ ] French wasted IP down at least 30%.
- [ ] RULES.md §20 written (Version 2.0), and §4, §9.1 and §19.9 updated.
- [ ] HISTORY.md has sourced notes. STYLE.md has the piece. DATA.md updated.
- [ ] All tests pass. `ui_playthrough.py --all` 4/4. Performance targets met.
- [ ] Phone checks added (selecting guns and their range, the order slip, the War Office).

### 4.8 Draft text for RULES.md §20 *(to be finalised after Gate B)*
> **20. Heavy artillery.** Heavy guns don't fight on their own; they make barrages
> count. A Heavy artillery piece (2 steps, 6 IP + 1 MP, war limits in §19.9) has no
> combat strength and can't hold a territory alone. Once a month, an attack into an
> enemy territory next to it gains +1 column if the attack fires a barrage of at least
> 1 munition. An attack gains at most one such bonus. Guns move 1 territory by road and
> by rail as normal. If their territory falls, they retreat with the defenders, or are
> captured (+1 Will to the captor) if no defenders survive.
> *(Variant B adds: … Variant C adds: …)*

---

## 5. V2.2 Quiet sectors *(only if Gate C says yes)*

**Goal:** fewer, bigger territories where the front hardly moved, so the board is less
fiddly and each territory there matters more. There are **no changes** to the sectors
where the big battles happened. Ypres, the Somme, Arras, Noyon, the Aisne, Champagne and
Verdun all keep full depth.

### 5.1 The merges (support and front rows combined; the rear city stays)
| New territory | Replaces | Suggested name (check against the anchors) | Terrain | Neighbours |
|---|---|---|---|---|
| `l01-e12` | l01-e2 + l01-e1 | **The Yser strip** (Nieuport–Furnes) | mud, flooded | l01-e3, l02-e2, l02-e1, l01-g12 |
| `l01-g12` | l01-g1 + l01-g2 | **Middelkerke–Ostend** | mud | l01-g3, l02-g1, l02-g2, l01-e12 |
| `l10-e12` | l10-e2 + l10-e1 | **Ste-Menehould–Clermont** (Argonne) | forest | l10-e3, l09-e2, l09-e1, l11-e2, l11-e1, l10-g12 |
| `l10-g12` | l10-g1 + l10-g2 | **Varennes–Montfaucon** | forest | l10-g3, l09-g1, l09-g2, l11-g1, l11-g2, l10-e12 |
| `l12-e12` | l12-e2 + l12-e1 | **The Vosges front** (St-Dié–Thann) | mountains | l12-e3, l11-e2, l11-e1, l12-g12 |
| `l12-g12` | l12-g1 + l12-g2 | **Sarrebourg–Colmar** | mountains | l12-g3, l11-g1, l11-g2, l12-e12 |

**72 → 66 territories.** The neighbours of the lane 2, 9 and 11 territories that
pointed at the old ids change to point at the merged ids.
- **Stacking in merged territories:** **4** pieces (they're twice the area). Simulate
  3 and 4.
- **Starting trench:** 1, as for front-line territories now. Trench caps follow terrain
  as now (mud caps at 2).
- **Starting setup** (§12):
  - Lane 1: the Belgian unit (old E1) and the French unit (old E2) both start in
    `l01-e12`.
  - Lane 12: the French E1 and E2 units both start in `l12-e12`.
  - German G1 units in lanes 1, 10 and 12 start in the matching `g12`.
  - Nothing else moves.
- **Unchanged:** the rear cities (Channel Ports, Bruges–Ghent, Sedan–Mézières,
  Nancy–Belfort, Strasbourg), British supply, the Hindenburg Line (lanes 5–8), and
  every VP value.

### 5.2 Code must stop assuming 6 territories per lane
- Add to every territory in `boxes-west.json`:
  - `line`: `front`, `support` or `rear`, where merged territories are `front`;
  - `depth`: 1 for front, 2 for support, 3 for rear, and **1.5** for merged territories,
    used for "retreat deeper" and the computer's scoring.
- Replace any code that builds ids from lane plus column, or loops over a fixed 6
  columns, with lookups by `line`, `depth` and `neighbours`. Claude Code first lists
  every such place with `grep` in the plan.
- `boxes-west.json` gets `"mapVersion": 2`, and the board generator (`build-map.mjs`)
  redraws the merged shapes.

### 5.3 The simulator refactor (do first, as its own pull request)
1. Make `tools/wfsim.py` read `data/boxes-west.json`: ids, neighbours, terrain, VP,
   `line` and `depth`. No more hard-coded 12 × 6 grid.
2. **Equivalence test, before any merge:** on the current 72-territory map, the
   refactored simulator must give **the same result, war by war, for the same seeds** as
   the old one (Standard/Standard, 200 seeds, plus 50 seeds each of the turtle, reckless
   and beginner matchups). Commit the old results as a fixture, and the test compares
   against them.
3. This refactor pays off later too: the **Eastern Front (V3)** needs a simulator that
   reads its map from data.

### 5.4 Saves
Saves from before V2.2 can't map their pieces onto the new territories cleanly. **The
recommended approach:**
- When an old save is detected, show a friendly telegram: "The map has been redrawn
  for Version 2.2. This campaign can't continue. Start a new war?"
- Keep the old save exportable.
- Don't write a migration: it's one player, and wars are short.

### 5.5 Rules and docs to update
- **RULES.md:**
  - §2: the map. 66 territories, merged territories explained, the stacking exception.
  - §3: terrain table rows for the merged territories.
  - §12: the starting setup.
  - Anything that names "E1" or "G1" in lanes 1, 10 or 12.
- DATA.md (`line`, `depth`, `mapVersion`), STYLE.md (merged shapes keep the region
  labels), HISTORY.md (why these sectors were quiet, with sources), and BALANCE.md.

### 5.6 Tests (at least)
- Data integrity: 66 territories; neighbours are symmetric; every territory is
  reachable; no dangling old ids; merged territories have depth 1.5.
- The stacking exception, the merged starting setup, retreat ordering using `depth`,
  and the computer handling a territory with 6 neighbours.
- The simulator equivalence fixture (§5.3) passes on the 72-territory data.
- Old-save detection shows the telegram, and starting a new war works.
- Board: every merged territory is at least 60 px on a folded phone, and labels don't
  overlap pieces.

### 5.7 Acceptance (tick V2.2 when all are true)
- [ ] The simulator refactor is merged first, with the equivalence test passing.
- [ ] The merged map is simulated with stacking 3 and 4. Tables in BALANCE.md, inside
      every healthy range. Gate approval recorded.
- [ ] Game engine (js-par 200) inside the ranges.
- [ ] Docs updated (§5.5). All tests pass. `ui_playthrough.py --all` 4/4. Performance
      targets met.
- [ ] Phone checks: the Yser, Argonne and Vosges are easy to tap, folded.

---

## 6. Risks and how this plan handles them
| Risk | Mitigation |
|---|---|
| Artillery makes attacking too strong and breaks the stalemate | A barrage is required, one use per gun per month, one bonus per attack, and the captures-per-year check is in the acceptance |
| Artillery adds taps and slows turns | The road move is 1 so guns stay put; the computer places its own; the turn timer in V2.0 measures the cost |
| The Entente lean gets worse | Variant C targets it, and acceptance requires the ranges in the game engine |
| The V2.2 refactor quietly changes balance | The war-by-war equivalence fixture (§5.3) before any map change |
| Old saves break | Detect and explain (§5.4); artillery saves load with no guns (§4.5) |
| Scope creep | Each milestone has a gate. Ideas go to Later ideas, not into the current pull request |

## 7. Prompts for Claude Code (one session each)

### 7.1 V2.0: build the playtest tools
```
Pull latest main. Read docs/V2-PLAN.md (whole file), CLAUDE.md, STYLE.md.
Add the V2.0, V2.1 and V2.2 milestones to MILESTONES.md from the plan.
Build V2.0 §3.1: field notes, Copy for Claude, the bug bundle, the turn timer.
Add tools/ui_playthrough.py (already in the repo) to CLAUDE.md's
pull-request checklist and make sure it runs here; install Playwright if
needed. Tests. Run ui_playthrough.py --all. Version 12.0. Open a pull request.
```

### 7.2 V2.0: triage after Alex's playtest
```
Pull latest main. Here are my field notes from my playtest (pasted below).
Follow V2-PLAN.md §3.3: triage table first (P1-P4, cause, fix, effort,
rule change?), wait for my OK, then fix all P1/P2 and the top 5 P3. Record
my answers to Gates A and C in DECISIONS.md.
[paste the Copy for Claude text]
```

### 7.3 V2.1: design and simulator (no game code)
```
Pull latest main. Read V2-PLAN.md §4, RULES.md §4, §9, §19, BALANCE.md.
Check the artillery history against sources first (HISTORY.md). Then put
heavy artillery Variants A-D and both cap sets into tools/wfsim.py behind
config switches, and run the full metric set in §4.2. Present the tables
and your recommended variant against the selection rule in §4.2. Don't
write game code until I approve (Gate B).
```

### 7.4 V2.1: build
```
Pull latest main. Build V2.1 heavy artillery, Variant [X] as approved,
per V2-PLAN.md §4.3-§4.8. Tests per §4.6, js-par 200, ui_playthrough
--all, perf. Update RULES.md §20 (Version 2.0) and the other docs. Add phone
checks. Open a pull request.
```

### 7.5 V2.2: simulator refactor (only after Gate C says yes)
```
Pull latest main. V2-PLAN.md §5.3 only: make tools/wfsim.py read
data/boxes-west.json, and add the seed-by-seed equivalence fixture against
the current simulator on the 72-territory map. No map changes. Open a pull
request with the equivalence results.
```

### 7.6 V2.2: merge the quiet sectors
```
Pull latest main. Build V2-PLAN.md §5.1-§5.7: list every fixed-grid
assumption first (§5.2), then data, engine, board, saves, rules and docs.
Simulate stacking 3 vs 4 and show me the tables before switching the game
over (gate). Tests, js-par 200, ui_playthrough --all, perf. Pull request.
```

## 8. Decisions for Alex (defaults in **bold** if not answered)
1. Order: **V2.0, then V2.1, then V2.2 (if Gate C says yes)**.
2. Artillery variants: **simulate A–D; Alex picks at Gate B** (Claude recommends).
3. Removing the blanket German 1915 "Heavy howitzers" trait in favour of placed guns
   (Variant C): **allowed if the simulator supports it**.
4. Captured guns: **lost, +1 Will to the captor** (the alternative is retreating
   always, never captured).
5. Old saves at V2.2: **detect and start a new war** (no migration).
6. Merged territory stacking: **4**, unless the simulator prefers 3.
