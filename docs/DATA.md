# Data files

All game content lives in `data/*.json`. The code reads these files and never
hard-codes places or nations, so changing the map or adding a scenario should only
mean editing data. Every file starts with an `"_about"` line saying what it is for.

`tests/run.mjs` checks that every data file is valid JSON. The tests in
`tests/tests.js` check that the map and scenario match `docs/RULES.md`.

All the planned files now exist.
(5), Describe each one here when it is added.

---

## `boxes-west.json`: the Western Front map
Geography only: where the boxes are, what they're called and what the ground is like.
Who owns a box and how deep its trench is belong to the game, so the starting values
are in the scenario file instead.

| Field | Meaning |
|---|---|
| `id`, `name` | The map's id (`"west"`) and display name |
| `lanes` | List of lanes, north to south: `id` (`"l01"`…`"l12"`), `number`, `name` |
| `columns` | List of depth columns, west to east: `id` (`"e3"`…`"g3"`), `label` (`"E1"`), `name` ("Entente front line"), `side` |
| `frontGapAfterColumn` | The column after which the front line runs (`"e1"`: between E1 and G1). Used by the map builder. |
| `mapSvg` | The map picture to show (`"./img/map-west.svg"`, made by `tools/build-map.mjs`) |
| `boxes` | The 72 boxes (see below) |

Each box:

| Field | Meaning |
|---|---|
| `id` | `l<lane>-<column>`, e.g. `l07-e3`. Also the id of the box's `<path>` on the SVG map. |
| `lane`, `column` | Ids from the `lanes` and `columns` lists |
| `name` | The box's name (`"Paris"`), or `null` for unnamed boxes. Unnamed boxes are shown as lane and column, e.g. "Ypres E1". |
| `short` | *(optional)* A shorter label for the map, when `name` is too long to fit |
| `vp` | Victory points (RULES.md §2), `0` if none |
| `terrain` | List of terrain ids from `terrain.json`. Can be empty (plain ground) or have several. |
| `neighbours` | Ids of every box you can move or attack into from here. **It must go both ways**: if A lists B, B must list A. The tests check this. It's an explicit list, so later fronts don't have to be a grid. |
| `draw` | `{ "x": column, "y": row }`: the box's place in the 12 × 6 grid (0-based). Drawing only. The rules use `neighbours`, never these numbers. |
| `anchor` | `{ "town": "Passchendaele", "lat": 50.900, "lon": 3.020 }`: the real town the territory is built around on the map. It's shown in the panel as "Near", and pencil notes use it for unnamed boxes. The map builder checks every town lies inside its own territory. |

## `terrain.json`: terrain types and trench limits
| Field | Meaning |
|---|---|
| `plainGround` | The paper colour of a territory with no special ground |
| `types` | One entry per terrain type in RULES.md §3: `id`, `name`, `effect` (plain English, shown in the box panel) and `draw` |
| `types[].draw` | How the map shows it, in docs/STYLE.md colours only. It can have: `ground` + `groundOpacity` (tints the whole territory; if a box has two, the higher `priority` wins), `texture` (a pattern drawn on top in `color`: `diagonal`, `hachure`, `blotch`, `trees` or `hills`), `season` (`"autumn"` = only shown September–November), `plain` (plain paper) or `badge` (`"star-fort"`). Change these, then re-run `tools/build-map.mjs`. |
| `trenchMax.periods` | RULES.md §9.5. Each period runs from `from` (`"YYYY-MM"`) until the next one. `normal` is the usual limit; `byTerrain` gives a different limit for boxes with that terrain (if a box had two, the lower one wins). |

`types[].combat` is what the terrain does in an attack INTO the box: `shift` (columns),
`months` (only in those months, e.g. mud in 9–11) and `tankShift` (the tank bonus there
instead of +1: open ground 2, forest and mountains 0).

## `combat-table.json`: combat (RULES.md §9)
| Field | Meaning |
|---|---|
| `columns` | The odds columns, weakest first: `label` (`"3:2"`) and `ratio` (1.5) |
| `rows` | The §9.3 table [balanced]: each row is a 2d6 range (`min`–`max`) with one result per column, written like RULES.md: `"A1 D3 R"` |
| `trenchShiftPerLevel` | −1 per defender trench level |
| `winter` | `months` and `shift` (−1 in Dec, Jan, Feb) |
| `barrage` | Most munitions per attack: `[{from, max}]` (2, then 3 from June 1916) |
| `trenchBreak` | The trench-breaking limit (V2d): Stormtroopers' cancelled trench level, `trench-weapon` techs and barrage munitions above `barrageAbove` add up to at most `max` columns in one attack |
| `barrageBonus` | Heavier barrages: `[{side, from, extra, name, note}]`: that side's maximum is `extra` more from `from` (the Entente +1 from 1918-01, V2c) |
| `attackLimit` | The most attacks each nation may make a month (3) |
| `attackCost` | IP an attack takes from the paying nation's stockpile, on top of its barrage: `single` (1), `coalition` (2, attackers from more than one nation), `emptyBox` (1). Replaces `opCost` (V2c). |
| `dugInTrench` | Trench level from which an R becomes "+1 D, no retreat" (2) |
| `advanceMax` | Most attackers that move into a captured box (2) |
| `futile` | `worstColumn` ("1:1") and the `will` it costs (3) |
| `capture` | Will changes for named boxes (RULES.md §11), by the capturing side: who loses the VP (`loserByLane`, `loserDefault`) and who gains a `share` of it; `special` boxes (Paris, the Channel Ports) add more |

**National traits** in `nations.json` use these `kind`s:
- `attack-shift`: that nation's attacks get `shift`.
- `defend-shift`: enemy attacks on a box this nation defends get `shift`, up to `maxTrench`.
- `enemy-attack-shift`: all the other side's attacks get `shift`.
- `defender-extra-attacker-loss`: attacks on this nation at trench `minTrench`+ lose `loss` more steps.
- `cannot-attack`: this nation's units can't attack.
- `note`: shown on the Nations screen only.

`from` and `to` (`"YYYY-MM"`) limit when a trait works. `tech` names a tech in
`economy.json` that starts the trait early once researched (Defence in depth).

## `nations.json`: sides and nations
| Field | Meaning |
|---|---|
| `sides` | `id` (`"entente"`, `"germany"`), `name`, `color` (the 30% tint on territories the side owns; a docs/STYLE.md colour), `faces` (`"left"` or `"right"`: which way the soldiers on its pieces face, towards the enemy), an optional `theName` for sentences ("the Entente"), an `adjective` ("German victory") and the list of its `nations` |
| `nations` | `id` (`"ger"`, `"fra"`…), `adjective` (`"German"`), `name`, `short` (`"GER"`), `side` and `color` (the nation's STYLE.md colour, for its counters) |
| `nations[].startWill` | Starting National Will (RULES.md §11). `null` for Belgium (its losses count against `willCountsAgainst`). `entersLater: true` for the USA. |
| `nations[].stepsPerWill` | 1 Will lost per this many steps lost (RULES.md §4, §11) |
| `nations[].railMoves` | Rail moves per turn (RULES.md §8) |
| `nations[].supplySources` | *(optional)* Boxes this nation must trace supply to instead of its side's rear column (GBR: Channel Ports, Hazebrouck) |
| `nations[].resources` | `munitions` (the Industry base, §19.2), `rp`: each a list of `{ "from": "YYYY-MM", "value" }`; the latest entry that has started applies (RULES.md §6). There's no `op` any more (V2c). |
| `nations[].attackLimit` | Optional: the most attacks the nation may make a month, instead of `attackLimit` in combat-table.json (Belgium 0) |
| `nations[].traits` | National traits (RULES.md §4): `id`, `name`, `text` (for the Nations screen; optional `from`/`to` months say when it's on, so the screen can mark it NOW, COMING or OVER) and `kind`, which says what the engine does with it (see combat below) |

Copy numbers tagged [balanced] in RULES.md exactly; change them in RULES.md first.

## `scenarios/1914-west.json`: the December 1914 start
| Field | Meaning |
|---|---|
| `id`, `name` | Scenario id and title |
| `map` | Which map file it uses (`"boxes-west"`) |
| `startMonth` | The month of turn 1, `"YYYY-MM"` |
| `turns` | How many turns the scenario lasts (48 = Dec 1914 to Nov 1918) |
| `boxes` | For **every** box id on the map: `owner` (a side id) and `trench` (starting level) |

| `units` | The starting units (RULES.md §12): `id` (`"fra-03"`), `nation`, `type` (from `unit-types.json`), `box` and `quality` (`green`, `regular` or `elite`). They start at full strength unless a `steps` is given. |

## `unit-types.json`: units and qualities (RULES.md §4–§5)
| Field | Meaning |
|---|---|
| `stackLimit` | Most units in one box (3) |
| `types` | `id`, `name`, `maxSteps`, `symbol` (how the counter is drawn), `rebuild` (false for tanks). Optional: `attackShift` (tanks +1), `cannotHoldAlone` (tanks), `greenTurns` (US infantry), `cancelsTrenchShift` (stormtroopers). |
| `qualities` | `green` (`attackShiftIfMajority` −1), `regular`, `elite` (`attackShiftIfAny` +1), each with an `effect` text for the panel |

**Heavy artillery** (`heavy-artillery`, RULES.md §20) has extra fields:

| Field | Meaning |
|---|---|
| `enabled` | `false` switches the type off: it can't be bought and nothing below happens (shipped off in Version 12.3, on from Version 12.5) |
| `noCombatStrength` | its steps never count in the odds, and it can't attack |
| `stackFree`, `maxPerBox` | it doesn't count towards `stackLimit`; at most `maxPerBox` (1) of it in a box |
| `roadDistance` | 1 (overrides the 2 below) |
| `support` | `{columns, minBarrage, range, perMonth}`: +`columns` to one attack a month into an enemy territory next to it, if the barrage is at least `minBarrage` (a number, or `{nation: n, "default": n}`) |
| `defensiveFire` | `{columns, munitions, range, perMonth}`: `columns` (−1) on one enemy attack a month into a territory next to it, paying `munitions` from its nation's stockpile |
| `capturedWill` | Will the captor gains when it is taken |

## `unit-types.json`: movement and splitting (RULES.md §8)
`roadDistance` is how many territories a road move may cover (2). A type with
`"canSplit": true` can be split and merged (§8.1). Each quality has a `rank`; a merged
piece takes the lower one.

## `phases.json`: the turn (RULES.md §7)
`phases` lists each phase in order: `id`, `name`, and either `side` + `kind` (`move` or
`attack`: the phase waits for that side's orders) or `auto: true` (it runs by itself
when End Phase reaches it). `until` notes the milestone where an automatic phase starts
doing something.

A `move` phase may name its side's attack phase in `attackPhase` (e.g.
`"entente-attack"`). For a player that makes it **one orders phase**: moves and attacks
are queued together and one COMMIT carries out the moves, then that attack phase's
attacks (js/engine/orders.js). `ordersName` is what the top bar calls it ("Entente
turn"). The computer still plays the two phases one after the other.

## `victory.json`: how the war is won (RULES.md §11) [balanced]
| Field | Meaning |
|---|---|
| `sudden` | Checked at the end of every turn, in order: `will-zero` (that `nation`'s Will is 0 or less) or `owns` (that `side` owns that `box`), with the `winner` and a `reason` for the log |
| `armistice` | After the last turn: score = Will of `plus` − the average Will of `minusAverage` + captured VP. Above `margin`: `aboveMargin` wins; below −`margin`: `belowMargin` wins; otherwise a stalemate peace |
| `forecast` | The war barometer (RULES.md §11): `drift` gives, for each month, how far the Armistice Score moved by the armistice in the middle half of `games` computer-vs-computer wars, as `[25th percentile, median, 75th percentile]`. Made by `node tools/par.mjs`; re-run it after a balance change. Used by `js/engine/forecast.js` |
| `butchersBill` | RULES.md §16: `casualtiesPerStep` (85,000), `killedShare` (0.2: about 1 in 5) and `roundTo` (1,000). Used by the War Office ledger (`js/engine/history.js`) |

`nations.json` also has `mutiny` for France: `name`, `belowWill` (35), `turns` (3) and
`willAfter` (10), and `rebuildType` for nations that don't rebuild as plain infantry (the
USA).

## `events.json`: events and reinforcements (RULES.md §4, §10) [balanced]
**`events`**: each has an `id`, `name`, `text` (for the log) and either `month` or
`from`/`to` (with optional `months` of the year: the blockade is `[2, 4, …, 12]`).
`quiet: true` events don't write to the log every month. `effects` is a list of:

| `kind` | What it does |
|---|---|
| `will` | `nation`'s Will changes by `value` |
| `attack-shift` | `side`'s next `uses` attacks into `lanes` this month get `shift`, shown as `label` (gas) |
| `will-for-turns` | `nation`'s Will changes by `value` for `turns` turns (U-boats) |
| `usa-entry` | The USA declares war in `month` (its Will starts, and its reinforcements count from then) |
| `withdraw` | The Hindenburg Line: units in `from` of `lanes` fall back to `to` (or `fallback`); those boxes go to the enemy at trench 0; `to` becomes `trench`; extra `rail` moves this turn |
| `make-elite` | `count` of `nation`'s strongest `type` units become Elite |
| `convert` | `count` of `nation`'s strongest `from` units become `to` (stormtroopers) |
| `will-if-no-attack` | If `side` made no attack between `from` and `to`, `nation`'s Will changes by `value` |

A **`choice`** event asks `side` a `question` with `options` (each with `label`, `text`
and `effects`). The computer picks `aiChoice`; a human player is asked, and the turn waits.

**Telegrams** (docs/STYLE.md §6, `js/engine/telegrams.js`): an event's `telegram` is
`{ title, text, meaning }`: the headline, what happened, and in plain English what it means
for the player. It's sent the month the event happens. `once: true` sends it only the first
month a repeating event happens (the blockade). For a `choice`, the event's telegram asks the
question, and each option's `telegram` is what's sent when the computer picks it ("Germany has
declared unrestricted submarine warfare"); its `meaning` is shown under the option's button.
An event with no `effects` is a notice only (the Kaiserschlacht warning, German exhaustion,
whose effect is a trait in `nations.json`). Text may use `{placeholders}`: the USA's
`entryTelegram` in `nations.json` fills `{will}` and `{troops}` (the month the first US units
are due), and France's `mutiny.telegram` (`start` and `end`) fills `{turns}` and `{willAfter}`.

**`reinforcements`**: `dated` lists `{month, nation, type, count}` (optional `quality`,
`greenUntil`). `afterEntry` lists US arrivals `after` months from the declaration.
`placeLanes` limits where a nation's units arrive (GBR lanes 1–6, USA 9–12). Units with
`greenTurns` in `unit-types.json` arrive Green for that many months.

## `economy.json`: the war economy (RULES.md §19) [balanced]
Manpower is each nation's `rp` schedule and the Industry base is its `munitions`
schedule, both in `nations.json`. This file adds the rest:

| Field | What it is |
|---|---|
| `stockCap` | Most munitions a nation can hold in its stockpile (6; it was 3 before V2c). Attacks and barrages both spend it. |
| `munitionCost` | IP per munition (1) |
| `aiResearchCap` | Most IP the computer puts into research each month (3) |
| `autoAllocateDefault` | Whether Auto-allocate starts on for a player (`true`). With it off, the budget page only appears when there is research to choose or a unit to buy (RULES.md §19.4) |
| `industryBonus` | Per nation, a schedule `[{from, value}]` of the war-economy bonus |
| `cities` | Industrial cities: `box`, `holder` (the side that starts with it), `effects` `{nation: IP}` that apply while the other side owns it, and a `note` |
| `techs` | Research: `id`, `name`, `nations` that can pay for it (France and Britain share the creeping barrage), `historical` month it arrives free (`null` = never happened), `earliest` month it can be researched, `cost` in IP, `effect`, optional `replaces`, `text` (what it does) and `note` (one line of history) |

| `units` | Buying units with Industry (RULES.md §19.9), below |

`units` fields:

| Field | What it is |
|---|---|
| `from` | First month an order can be placed (`"1915-01"`) |
| `arriveAfter` | Months between paying in full and arriving (1) |
| `types` | One entry per unit type that can be bought: `type` (a `unit-types.json` id), `ip` cost, `mp` cost (taken when it's paid in full), `steps` it arrives with, optional `needsTech` `{nation: tech id}` (the tech that nation needs first; a nation not listed can't buy it), optional `from` `{nation: "YYYY-MM"}` (a later first month for that nation), and a `note` |
| `limits` | Per nation, `{type: n}`: the most of each type it can buy in the whole war. A nation with all limits 0 (the USA) buys nothing |
| `artillery` | `{plannedMonths}`: the computer buys Heavy artillery once its best attack score was above 0 in one of the last `plannedMonths` months (§20) |
| `depots` | Per nation, the rear-city box ids its new units can arrive in (the player picks one; the computer and Auto-allocate pick at random) |

Tech `effect` kinds:

| `kind` | What it does |
|---|---|
| `barrage-max` | `side`'s barrage maximum becomes `max` |
| `reinforce` | `count` new `type` units for `nation` (placed like reinforcements) |
| `industry` | `nation` gets `value` more Industry every month |
| `trait` | `nation`'s trait `trait` starts (the trait in `nations.json` names the tech in its `tech` field) |
| `convert` | as the event effect of the same name |
| `manpower` | `nation` gets `value` more Manpower in every `everyMonths`-th month of the year (3 = March, June, September, December), once the tech has arrived (helmets, V2d) |
| `trench-weapon` | `side`'s attacks get `shift` columns against a territory at trench `minTrench` or more, for `months` months starting with the month the tech arrived (researched, or its historical date). Counts towards the trench-breaking limit (mortars, flamethrowers, V2d) |

`replaces` names what a tech brought forward so it doesn't happen twice: `{event: id}` or
`{reinforcement: {month, nation, type}}`.

## `help.json`: the How to Play page
`title`, `intro`, and `sections`, each with a `title` and `paragraphs` (plain text).
`diagram: "lane"` draws the small picture of which territories touch. It summarises
RULES.md for players: when a rule changes there, change it here too.

## `tutorial.json`: the guided first turn
`seed`, `level` and `side` start the game. `steps` each have an `id`, a `title`, `text`
(with `{target}`, `{front}`, `{support}`, `{side}`, `{reserve}` replaced by the territories
`js/engine/tutorial.js` picks), and `waitFor`: what the player must do before the next
step: `next` (a button, optional `label`), `move` (a queued move of the `unit` role to
the `to` role), `phase` (that phase reached), `attack` (a queued attack on the target
with at least `munitions`), `played` (the turn has been played). `arrow` (`from`, `to`,
`kind`) draws a coach arrow on the map.

## `ai.json`: the computer opponent (RULES.md §13–§14) [balanced]
| Field | Meaning |
|---|---|
| `skills` | Attack-score weights per skill (`standard`, `expert`): `attackWill` (W), `lossWeight`, `minColumn` ("2:1"), `noise` (random jitter, as in `tools/wfsim.py`), `munitionCost`, `stopLoss` (stop when expected losses pass RP + this), `nearbyVpShare` (expert) |
| `move` | When a unit leaves a front box (`keepThreatAbove`) and which front boxes get filled (`fillThreatAbove`) |
| `idle` | Idle reserves (RULES.md §13): `turns` (a rear unit unmoved this many months or more is idle, 2) and `weakThreatAbove` (a front box with threat above this is weak, 0) |
| `levels` | The 4 difficulty levels: `playerWill`, `aiWill`, `aiResources` (× munitions and RP), `aiSkill`, `advisor`, `autoReinforce` (Recruit: idle rear units move up when you commit; on unless switched off in the ☰ menu) |
| `urges` | Historical attacks: `side` or `nation`, months `from`–`to`, a `box` or `lanes`, and the `bonus` |

## `commanders.json`: commander cards (RULES.md §15) [balanced]
| Field | Meaning |
|---|---|
| `rules` | The cost of keeping the old commander (−3 Will, asked again every 3 turns), sacking (−5 Will, not in the first 3 turns) |
| `succession` | Each nation's cards in order |
| `cards[]` | `id`, `name`, `nickname` (a real historical nickname, like "Papa Joffre", or `null`), `title` *(optional, a real title such as "Allied Generalissimo")*, `nation` (or `"entente"` for Foch), `from`/`to` (historical dates; Pershing's `from` is `"usa-entry"`), `next` (who can follow) |
| `cards[].strength`, `cards[].flaw` | `name`, `text` (for the card) and `effects`: a list of `{kind, nation, value, …}` that the Milestone 12 code will read (`attacks` = extra attacks a month, `attacks-max`, `coalition-ip-cost`, `munitions`, `rp`, `rail`, `rail-max`, `will-if-no-attack`, `steps-per-will`, …) |
| `cards[].history` | A short note from docs/HISTORY.md for the full-screen card |

## `headlines.json`: newspaper headlines (RULES.md §17)
- `papers` — one per side: `masthead`, `place`, `price`, `side` and `enemy` (the
  {side} and {enemy} placeholders), `lightLosses`, `censor`, `withheld`, `cables`.
- `censored` — `"type:variant"` pairs that are defeats dressed up (the PASSED BY CENSOR
  stamp).
- `big-event` `triggers` — `{ variant, telegram | event, side }`: a telegram key or
  event id sent this month starts that variant; it ends `-ours` when `side` is the
  reader's side.

`types` lists the headline types by `priority` (1 = game over … 6 = quiet; 4.5 = `guns`, Heavy artillery news, §20). Each has
`variants`: lists of 2–3 `{head, deck}` templates. `ours` is good news for the reader's
side, `theirs` is bad news, spun by the censor. `placeholders` lists the `{words}` the
game fills in.

A type may also have `bySide`: `{ <paper's side>: { <variant>: [templates] } }`, used
instead of `variants` for that paper. The game-over type uses it so the last paper
always says the result in that paper's words (RULES.md §17): an Entente win reads
GERMANY YIELDS / ACCEPTS, a German win PEACE ON GERMAN TERMS, a draw AN UNEASY PEACE
(a test checks every ending on both papers).

## `manifest.webmanifest` and the icons (Milestone 14)
Not game content, but files the phone reads: the app's name, the full-screen
(`standalone`) launch, the dark desk colour, and the icons in `img/` (`icon-180.png`
for the iPhone home screen, `icon-192.png`, `icon-512.png`, `favicon.svg`,
`favicon-32.png`). The icons are drawn in `img/icon.svg` and `img/favicon.svg` in
palette colours and made into PNGs by `node tools/build-icons.mjs`.

## `sounds/` (Milestone 6)
The sounds in `js/ui/sound.js` (`SOUNDS`: each one's loudness), one MP3 each, under
100 KB, with its source and licence in `sounds/CREDITS.md` (`tests/run.mjs` checks).
They're made by `python3 tools/build-sounds.py`.

## `news.json`: real world news (RULES.md §17)
An object keyed by month (`"1914-12"` … `"1918-11"`). Each month is a list of
`{ "date": "Dec 8", "headline": "..." }`, shown in the newspaper's "Elsewhere in the
World" column. These are real history: don't change facts without a source in HISTORY.md.

## `quotes.json`: Real Voices (RULES.md §18)
`{ "quotes": [ ... ] }`. Each quote has:

| Field | Meaning |
|---|---|
| `id` | Unique id, e.g. `"grey-lamps"` |
| `trigger` | When it appears, e.g. `"game_start"`, `"month:1915-04"`, `"first_attack_in_lanes:1-3_from:1915-05"` |
| `text`, `who`, `when` | The quote, who said or wrote it, and when |
| `note` | *(optional)* A short line shown in smaller text under the quote |

Each quote shows once per game. All the texts are public domain; don't change them
without a source.

---

## The map picture: `img/map-west.svg` and `tools/map-extra.json`
The campaign map is a picture made by `tools/build-map.mjs` (run it with
`cd tools && npm install && node build-map.mjs`). The game never runs the builder: it
just loads the finished SVG. Re-run it after changing anchors, terrain `draw`, or
`tools/map-extra.json`.

**What the builder checks before it writes anything:** every territory contains its
own anchor town, and shares a border with exactly the boxes in its `neighbours` list
(no more, no fewer). Diagonal boxes may meet at a single point.

**What's in the SVG** that the game uses:

| Element | Meaning |
|---|---|
| `<use class="territory" id="l07-e3" data-box data-x data-y>` | A territory (the tap target). `data-x`/`data-y` is its anchor town in map units. |
| `<path class="edge" data-a data-b data-left>` | The border between two neighbours. `data-left` says which box is on the left of the line as drawn (for trench drawing). |
| `#shape-<id>`, `#clip-<id>` | Each territory's outline, stored once |
| `lod-mid`, `lod-near`, `lod-far` classes | Which zoom level a detail appears at (docs/STYLE.md §13) |
| empty layers `#scars`, `#region-edges`, `#trenches`, `#front`, `#plans`, `#selection`, `#notes`, `#map-date` | Filled in by `js/ui/map.js` from the game state |

**`tools/map-extra.json`** holds hand-traced lines and places, as `[lat, lon]`. Sources
are in docs/HISTORY.md ("Drawing the map").

| Key | Meaning |
|---|---|
| `frame` | The area the map shows: `[south, west, north, east]` |
| `front` | The front line, north to south. Every E1/G1 border follows it. |
| `laneBreaks` | Where each lane boundary meets the front, `[lat, lon]` or `[lat, lon, tiltEntente, tiltGerman]`. A tilt leans that boundary so a town stays in its own lane. |
| `border1871` | The Franco-German border of 1871–1918 |
| `rivers` | Rivers missing from Natural Earth (Yser, Oise, Aisne). `riverNames` lists the Natural Earth rivers to draw. |
| `ridges` | Crests drawn with hillshade and hachures (`width` = how wide the shading is) |
| `railways` | 1914 main lines (`id`, `name`, `points`), mid zoom |
| `roads` | Main roads (`name`, `points`), mid zoom |
| `villages` | Villages along the front (`name`, `at`), full zoom |
| `landmarks` | Famous places (`name`, `kind`: `fort`, `hill` with `height`, `wood` or `ridge`), full zoom |
| `otherTowns` | Towns shown only to help you find your way (not in the game) |
| `placeNames` | Sea and country names |

**The battle record** (from milestone 5): the state will hold `battles`, a list of
`{ "box", "month", "stepsLost" }`. `js/engine/battles.js` turns it into battle scars
(more crater stipple the more a territory is fought over) and pencil notes (a battle with
6 or more steps lost). Open the game with `?demo` at the end of the address to see a
sample war (`js/ui/demo.js`).

## Newspaper and report-card additions (Milestone 13)
- `victory.json` `butchersBill`: `milestones` (1, 5, 10, 15 million), `milestoneText`
  ("THE BUTCHER'S BILL PASSES {millions} MILLION"), and `real` (the real casualties
  for the report card; a nation not listed is counted with its `willCountsAgainst`).
- `victory.json` `history`: the war as it ended on 11 November 1918: `date`, `result`,
  `cities` (box id → `entente`, `germany` or `contested`; a city not listed was held
  by the side it started on) and `will` (one line per nation).
- `quotes.json` triggers (js/engine/newspaper.js `quoteFires`): `game_start`,
  `month:YYYY-MM`, `quiet_month`, `first_unit_destroyed`, `butchers_bill_total:N`,
  `failed_attack_with_4plus_steps_lost`, `attack_in_<terrain>` (in that terrain's bad
  months), `first_green_<nation>_reinforcement`, `<nation>_declares_war`,
  `first_<nation>_unit_arrives`, `first_attack_in_lanes:A-B[_from:YYYY-MM]`,
  `<box name>_attacked_in:YYYY`, `<box name>_holds_after_N_attacks`,
  `<nation>_takes_box_in_lanes:A-B_in:YYYY`. A test checks every quote's trigger is one
  of these.
- `phases.json`: the `newspaper` step now prints the paper (no more `until`).

---

# V3 data files (`data/v3/`)
The redesign ("The Great War", docs/V3-DESIGN.md) keeps its data in its own folder, so
Version 12.5 keeps working. The rules are in docs/RULES-V3.md; `tools/gwsim.py` reads
these same files. Numbers tagged [tuned] in RULES-V3.md were set with the simulator.

| File | What's in it |
|---|---|
| `map.json` | `fronts`; the 34 `territories` (`id`, `name`, `front`, starting `owner`, `pp`, `capital`, `vc`, optional `vcName`, `port`, optional `portName`, `fortress`, the `seas` it touches, `neighbours` (both ways), `battlefields` labels, optional `short`: the name written on the map when the full one is too long); the 5 `seas` (`id`, `name`, `neighbours`, `uboatRaids`); `links` (the London–Picardy Channel crossing); `straits` (who holds Constantinople decides the Med–Black Sea passage); `impassable` countries. `front: "home"` (Berlin, Vienna) means the capital is counted for the front the attack came from. **Drawing (written by `tools/build-map-europe.mjs`, never by hand):** each territory and sea has `view` (the front view it's played in), `label` and `pieces` (`[x, y, width, height]`, where its name and pieces go in that view), `overview` (`label`, `badge`, `pieces` on the whole map, or null when it's too small and counts in its front's summary badge), and for territories `city` and `battlefieldAt` (name → point). Each front has `viewBox` (`[x, y, width, height]`) and `summaryBadge`. `mapSize` is the map's size in map units. |
| `units.json` | The 8 pieces: `cost`, `attack`, `defence` (hit on that number or lower), `move`, `domain` (land, air, sea), `hits` (dreadnoughts 2), `available` (`start` or a research id), optional `nations`, `capacity` (transports), the buy screen's `job` line and plain-English `rules`. `rulesOfThumb` is the buy screen's motto. |
| `research.json` | The 6 projects: `costPerTurn`, `turns`, optional `who` and `extraCost`, `historically`, `effect`. |
| `events.json` | The events: `kind` (which engine code runs it), the turn window `from`/`to`, `chooser` and `options` for choices, the settings each kind needs, the telegram `title`/`text`, the plain `effect`, and the `history` line. `incomeWords` names a lasting income change in the turn report. |
| `nations.json` | `sides`; each nation's `side`, `major`, `atWar` at the start, the event it `joins` by, starting `morale` [tuned], `capital`, `front` (where its collapse counts), `color`, and for the US `income`, `placesAt: "ports"`, `arrivesAt` (the ports it places at: London, Picardy, Marseille) and `portsOf` (whose they must be). |
| `rules.json` | The `calendar` (14 turns), `sideOrder`, dug-in defence, rail limit, capital-held income factor, the blockade, U-boat raids, morale changes, `victory` (the 11 cities, thresholds, sudden death, and `atOnce`: the sides that win at once by holding their city target after a full turn), and `dice` (G2): what pieces hit on in special cases — `artilleryMax` 4, `supportedInfantry` 2, `cavalryAgainstDugIn` 1, `stormtroopers` 2, `bombard` 3, `barrageBonus` and `spottingBonus` 1. |
| `scenario-1914.json` | The August 1914 start: `treasury` per nation and `units` by place (territory or sea zone) → nation → piece → count. |
| `generals.json` | `generals`: the 15 cards (`nation`, `name`, `card`, `from`/`until`, `text`, `battle` (the line on the battle board), optional `spent`, `effect` with its `kind` and numbers, `history`); `offers`: the telegrams that offer them (`from`, `nation`, `title`, `text`, `options`, `historical`). The kinds are listed in `v3/js/engine/generals.js`. |
| `newspaper.json` | G5b: every word the winter newspaper can print, and real history for the report card. `stories` by event id or kind (`good`: the side it's good news for; `score`: how likely to lead; `ours`/`theirs` wordings; `censored`), `papers`, `battlefields`, `places`, `seasons` (each turn's months), `cables` and `quotes` (which entries of `data/news.json` and `data/quotes.json` may be printed, and `when`), `history` (`timeline`, `cities`, `dead`). Read by `v3/js/engine/newspaper.js` and `report.js`. |
| `ai.json` | The computer: `openings` per side (front `weights` until a turn, event `choices`), the `buy` mix per nation (and `pressed`, the mix a nation leans to while its land is short of men), `research` preferences, the difficulty `levels` (`bonusPP`, `minChance`, `caution`, which multiplies the garrisons, and `manner`, the start screen's words), and `plan` (G2): the settings `v3/js/engine/ai.js` reads so it names no place itself — `homeFront`, the `garrison` shares, the `pivot` weights once a nation is out, the `attack` thresholds, the `fleet` plan (which seas the Grand Fleet, the High Seas Fleet and the U-boats use, sortie odds, U-boat and transport buying), the `trentino` and `unrestricted` choices, `landings`, `generals` (when the computer gives an order or refuses history's man) and `researchReserve`. `tools/gwsim.py` reads the `garrison` shares and two `attack` thresholds (`enough`, `lastMoveAtLeast`) from here; the rest are written in its code, so change both. |

## The V3 map picture (`img/map-europe.svg`)
Made by `tools/build-map-europe.mjs` from Natural Earth (public domain) and the settings
in `tools/map-europe.json`. Don't edit either output by hand: change the settings and
rebuild. Each territory is a `<path id="t-<id>" class="territory" data-id data-owner>`;
each sea zone is `<path id="s-<id>" class="sea" data-id>`.

Once, fetch the source file (40 MB, not committed; `tools/cache/` is ignored by git):

    mkdir -p tools/cache && curl -L -o tools/cache/ne_10m_admin_1_states_provinces.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_1_states_provinces.geojson

Then build (needs `npm install` in tools/ once):

    cd tools && node build-map-europe.mjs

The build stops and writes nothing if any check fails: a territory doesn't contain its
town; a border is missing or extra against map.json `neighbours`; a coast is missing
against map.json `seas`; a territory is under 44 px in its front view (folded 390 px and
unfolded 760 px); a capital's or victory city's name has no room beside its marker
(when the marker is in view); or labels, badges, piece boxes and city markers overlap. `v3-preview.html` shows the result
(`?view=west`, `?demo=crowded`, `?select=paris`).

