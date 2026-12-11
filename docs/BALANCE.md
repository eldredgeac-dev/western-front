# Balance report — Version 1.2 (with commander cards)

## How this was tested
- `tools/wfsim.py` is a Python simulator of RULES.md: the grid map, terrain, national
  traits, OP, munitions and RP, the 2d6 table, trenches, supply, rail, events,
  reinforcements, Will and victory.
- The computer played both sides at different **skill levels**, and each setup was played
  hundreds of times. In total, **about 9,000 simulated games** went into the tuning, and
  1,900 into the final check.
- With 240 games per setup, each percentage is accurate to about **±6 points** (95%
  confidence). With 80 games, it's about ±11.

**Skill levels used as stand-ins for players:**

| Stand-in | Plays like |
|---|---|
| **Expert** | A careful player who also weighs Will trade-offs and roads to cities |
| **Standard** | A careful player: attacks only at 2:1 or better, uses barrages well, keeps the line manned |
| **Beginner** | Looks at the odds but attacks at 3:2, spends munitions randomly, uses half the rail moves |
| **Reckless** | Attacks almost anything at 1:1 |
| **Turtle** | Never attacks |

## What was wrong with Version 1, and what changed
| Problem found | Evidence | Fix |
|---|---|---|
| The Entente won every game at equal skill | 100% Entente wins. Germany had one Will pool absorbing all its losses, plus a 46-point blockade drain. | GER Will 80 → **105**. Germany loses 1 Will per **3** steps (bigger population). Blockade spread out: −1 every other month in 1916, −1 a month in 1917, −2 a month in 1918. |
| 70% of games were draws | The end-of-war thresholds were rarely reached | The **Armistice Score** (Will gap + city VP) decides every game that reaches Nov 1918 |
| Compared Germany with the *weakest* Entente nation | Penalised the side with two Will pools | Uses the **average** of FRA and GBR |
| Never attacking was the best German strategy | Turtle Germany won 52% | **Kaiserschlacht gamble** (−15 if no German attack in Apr–Oct 1918), and failed-attack Will cost limited to futile attacks only |
| Reckless mass attacks beat careful play | The reckless Entente out-scored the careful one | Harsher 1:2 and 1:1 columns, and **−3 Will per futile attack** (1:1 or worse, failed) |
| The "expert" AI was just more aggressive, and did worse | The aggressive German AI lost more | The AI now scores attacks by the Will trade-off, not just the odds |

## Final results (240 games each)
**Equal skill — is the game fair?**

| Matchup | Germany wins | Entente wins | Stalemate | Avg turns |
|---|---|---|---|---|
| Standard vs Standard | 48% | 35% | 18% | 47 |
| Expert vs Expert | 52% | 35% | 13% | 46 |

The game is close to even, with a slight German edge (about 13 points, or 7–21 within
the uncertainty). Games almost always reach 1918 (only about 5% end early), so the full
arc of the war plays out. The French mutinies trigger in about a third of games.

**Can you win by doing nothing?** No.

| Matchup | Passive side wins |
|---|---|
| Turtle Germany vs Standard Entente | **0%** (49% loss, 51% stalemate) |
| Standard Germany vs Turtle Entente | **0%** (100% loss) |

**Does reckless attacking pay?** No.

| Matchup | Reckless side wins | Careful side's rate in the same seat |
|---|---|---|
| Reckless Germany vs Standard Entente | 0% | 48% |
| Standard Germany vs Reckless Entente | 35% | 35% |

The reckless Entente wins as often as the careful one, but bleeds France to Will 6 and
ends the war early 73% of the time. It's a coin flip, not a strategy. Reckless Germany
always collapses.

**Beginners:**

| Matchup | Beginner wins |
|---|---|
| Beginner Germany vs Standard Entente | 10% |
| Standard Germany vs Beginner Entente | 43% |

Germany is the harder side to learn, so beginners should start as the Entente.

## Difficulty levels (80 games each, player vs computer)
| Level | Careful player as GER | Careful player as Entente | Beginner as GER | Beginner as Entente |
|---|---|---|---|---|
| **Recruit** | 89% | 96% | 94% | 96% |
| **Regular** | 50% | 41% | 12% | 45% |
| **Veteran** | 26% | 32% | 0% | 43% |
| **Field Marshal** | 8% | 18% | 0% | 25% |

- Each level is clearly harder than the one before.
- Regular is a fair fight.
- Field Marshal is a real challenge: a careful player wins about 1 game in 8.
- The Recruit advisor wasn't simulated. It should make Recruit even friendlier for
  beginners.

## What the simulator can't tell us
- **The AI isn't a human.** A real player will find tricks the AI doesn't, like stacking
  attacks in one lane or using the Hindenburg Line cleverly. The true win rates will
  differ. Treat these numbers as a sanity check that nothing is broken or wildly lopsided.
- **Expert play is barely better than Standard.** My expert AI isn't much smarter than
  Standard, so the skill gap is under-measured. Expect a skilled human to beat Regular
  more often than 50%.
- **Simplifications:** the simulator's AI moves are simpler than a human's, coalition
  attacks aren't used, and the optional German choices are always taken the historical
  way.

## Version 1.2: commander cards
Each card was first tested **on its own** (60 games each, equal skill), to find any
that were overpowered.

| Card alone | Effect on win rates | Verdict |
|---|---|---|
| Joffre | Germany +10 points (his "always attack" flaw bleeds France) | Kept: it's historical |
| Nivelle | Neutral. Mutinies go up because his gamble often fails. | Kept |
| Pétain | Entente +13 points | Kept: balances Joffre and Nivelle |
| Falkenhayn | Germany +15 points | Kept: balances Pétain |
| Hindenburg & Ludendorff, **first version** (−1 Will every other month from 1917) | Germany −30 points | **Too harsh.** Changed to "must attack in Mar–Jul 1918" |
| Hindenburg & Ludendorff, final | Neutral | Kept |
| Haig, French, Foch, Pershing | Small (within noise) | Kept |

**All commanders together (200 games each):**

| Matchup | Germany | Entente | Stalemate |
|---|---|---|---|
| Standard vs Standard | 48% | 34% | 17% |
| Expert vs Expert | 34% | 44% | 22% |
| Turtle Germany vs Standard | 0% | 50% | 50% |
| Standard vs Turtle Entente | 100% | 0% | 0% |
| Reckless Germany vs Standard | 0% | 100% | 0% |
| Standard vs Reckless Entente | 66% | 32% | 2% |

The French mutinies now happen in about 2 games out of 3. That's mostly Nivelle's gamble
failing, as it did in 1917. Pétain's card then speeds up the recovery.

**Difficulty with commanders (80 games each):**

| Level | Careful as GER | Careful as Entente | Beginner as GER | Beginner as Entente |
|---|---|---|---|---|
| Recruit | 88% | 94% | 79% | 86% |
| Regular | 48% | 36% | 6% | 45% |
| Veteran | 30% | 29% | 4% | 39% |
| Field Marshal | 6% | 12% | 0% | 24% |

**Butcher's Bill calibration:**
- A standard game loses about 227 steps in total (GER 105, FRA 81, GBR 40).
- Real Western Front casualties were about 19.7 million, which gives **≈85,000 casualties
  per step**.
- The killed share is about 18–21% by nation, so the game uses 1 in 5.

## The war economy (Version 1.3, RULES.md §19)
The economy was designed with a reference simulator (see docs/ECONOMY.md §19.8). Its code is
now part of `tools/wfsim.py`, and the economy is on by default (`economy=True`; set
`economy=False` and German Will 105 to play Version 1.2). Re-run on 25 November 2026:

**Matchups** (200 games each; Germany / Entente / draw):

| Matchup | Germany | Entente | Draw | ECONOMY.md said |
|---|---|---|---|---|
| Standard vs Standard | 40% | 43% | 18% | 49 / 40 / 11 |
| Expert vs Expert | 45% | 42% | 13% | 43 / 44 / 13 |
| Turtle Germany vs Standard | 22% | 46% | 32% | 21 / 49 / 30 |
| Standard vs Turtle Entente | 100% | 0% | 0% | 100 / 0 / 0 |
| Beginner Germany vs Standard | 12% | 70% | 18% | 13 / 70 / 16 |
| Standard vs Beginner Entente | 46% | 48% | 7% | 44 / 52 / 5 |
| Reckless Germany vs Standard | 0% | 100% | 0% | 0 / 100 / 0 |
| Standard vs Reckless Entente | 57% | 42% | 0% | 54 / 45 / 2 |

**Difficulty** (80 games each; player win %):

| Level | Careful as GER | Careful as ENT | Beginner as GER | Beginner as ENT |
|---|---|---|---|---|
| Recruit | 74% | 85% | 70% | 84% |
| Regular | 43% | 43% | 12% | 48% |
| Veteran | 30% | 26% | 2% | 41% |
| Field Marshal | 9% | 15% | 1% | 16% |

**Why Standard vs Standard moved:** the reference computer aimed for 4 munitions in a
stockpile that holds only 3, so whenever its stockpile was full it threw away 1 IP a month.
The merged simulator follows RULES.md §19.7 (top up to 3). With `mun_target=4` it gives
Germany 48%, Entente 39%, draw 14%, matching ECONOMY.md. Everything stays inside the healthy
ranges below; a passive Germany still wins about 22% (ECONOMY.md's "watch in playtesting"
note still applies).

## One move per turn (26 November 2026)
The simulator broke RULES.md §8: it moved units in two passes, so a unit could move two
territories a turn. `tools/wfsim.py` now moves each unit once (`move_passes=1`; the old
behaviour is `move_passes=2`). **No [balanced] number has been changed.** These are the
results under the rules as written, and they lean to Germany:

| Matchup (200 games) | Germany | Entente | Draw | Before (2 moves) |
|---|---|---|---|---|
| Standard vs Standard | 56% | 34% | 10% | 40 / 43 / 18 |
| Expert vs Expert | 50% | 36% | 13% | 45 / 42 / 13 |
| Turtle Germany vs Standard | 34% | 58% | 8% | 22 / 46 / 32 |
| Standard vs Turtle Entente | 100% | 0% | 0% | 100 / 0 / 0 |
| Beginner Germany vs Standard | 11% | 74% | 15% | 12 / 70 / 18 |
| Standard vs Beginner Entente | 75% | 18% | 6% | 46 / 48 / 7 |
| Reckless Germany vs Standard | 0% | 100% | 0% | 0 / 100 / 0 |
| Standard vs Reckless Entente | 68% | 32% | 0% | 57 / 42 / 0 |

| Level (80 games, player win %) | Careful as GER | Careful as ENT | Beginner as GER | Beginner as ENT |
|---|---|---|---|---|
| Recruit | 75% | 80% | 70% | 48% |
| Regular | 57% | 36% | 9% | 20% |
| Veteran | 44% | 29% | 2% | 19% |
| Field Marshal | 15% | 14% | 0% | 8% |

Outside the healthy ranges: a passive Germany wins 34% (target under 20%), and a
beginner Entente wins only 20% on Regular. Choosing a fix is a rules decision, so it's a
question in DECISIONS.md (104).

**The game's engine** (`node tools/js-sim.mjs 50`) still gives Germany 70%, Entente 10%,
draw 20%. The simulator with one move and no commanders gives 59 / 29 / 12. Commanders
are in the simulator but not yet in the game (milestone 12). The rest of the gap: in
1915–16 the game's computer attacks about half as often (DECISIONS.md 100–101).

## Road moves of 2 territories (RULES.md Version 1.4, 26 November 2026)
You chose option (a) of DECISIONS 104: a road move goes up to 2 territories through your
own lines. The simulator now moves units in 2 one-step passes. A unit that went by rail
doesn't move again, and a unit that moved by road can't also go by rail. The old
simulator allowed road-then-rail, and that small difference is why the numbers aren't
quite back to 40 / 43 / 18. **No [balanced] number was changed.**

| Matchup (200 games) | Germany | Entente | Draw |
|---|---|---|---|
| Standard vs Standard | 50% | 34% | 15% |
| Expert vs Expert | 46% | 38% | 16% |
| Turtle Germany vs Standard | 24% | 45% | 31% |
| Standard vs Turtle Entente | 100% | 0% | 0% |
| Beginner Germany vs Standard | 10% | 76% | 14% |
| Standard vs Beginner Entente | 56% | 40% | 4% |
| Reckless Germany vs Standard | 0% | 100% | 0% |
| Standard vs Reckless Entente | 60% | 40% | 0% |

| Level (80 games, player win %) | Careful as GER | Careful as ENT | Beginner as GER | Beginner as ENT |
|---|---|---|---|---|
| Recruit | 74% | 81% | 71% | 75% |
| Regular | 52% | 32% | 6% | 38% |
| Veteran | 35% | 28% | 1% | 38% |
| Field Marshal | 9% | 18% | 0% | 16% |

**The game's own engine** (`node tools/js-sim.mjs 50`) went from Germany 70% / Entente 10%
/ draw 20% to **46% / 22% / 32%**, much closer to the simulator.

Still a little outside the healthy ranges: the Entente wins 34% of even games (target
35–55%), and a passive Germany wins 24% (target under 20%). The commander cards (milestone
12) give the Entente extra attacks in the simulator but aren't in the game yet. ECONOMY.md's
suggestion for a passive Germany (Kaiserschlacht −15 → −20) is still open; see
DECISIONS.md 105.

Splitting and merging (§8.1) aren't in the simulator. The computer only merges, and the
engine numbers above include that; splitting is a player tool.

## How to re-test after changing a rule
On the Mac, in the repo folder:
```
cd tools
python3 levels.py        # difficulty table (~5–10 minutes)
```
The simulator's defaults (`DEFAULT` and `TABLE0` in `tools/wfsim.py`) are the tuned values
above, matching RULES.md directly. Earlier, `tools/t2.py` patched in the harsher 1:2 and
1:1 columns and `levels.py` passed in the rest; both were folded into `wfsim.py`, and a
fixed-seed check gave identical results before and after.

After a balance change, also re-make the war barometer's forecast data with
`node tools/par.mjs 200` and paste its `drift` into `data/victory.json` "forecast"
(the barometer would otherwise forecast from the old balance).

Or ask Claude Code: *"I changed rule X in RULES.md. Update tools/wfsim.py to match, re-run
the balance tests and tell me if anything got lopsided."*

**Healthy ranges to keep:**
- Equal skill: each side wins 35–55% and stalemates stay under 25%.
- Turtle and reckless strategies win under 20%.
- Each difficulty level clearly steps down from the one before.

## Check with the game's own engine (JavaScript)
`node tools/js-sim.mjs 50` plays 50 complete computer-vs-computer wars with the real game
engine (fixed seeds). The first run (no commanders yet) gave Germany 52%, Entente 12%,
draw 36%, against the simulator's 48 / 35 / 18. The difference is being looked into; see
docs/DECISIONS.md, decisions 58–60. None of the numbers above were changed.

## One orders phase (RULES.md Version 1.6, milestone 10f, 26 November 2026)
A player now orders moves and attacks together and commits once; the moves are still
carried out before the attacks, exactly as the simulator and the computer play. Re-run to
confirm: `python3 tools/levels.py` gave the **same table as above to the percent**
(Recruit 74 / 81 / 71 / 75, Regular 52 / 32 / 6 / 38, Veteran 35 / 28 / 1 / 38, Field
Marshal 9 / 18 / 0 / 16), and `node tools/js-sim.mjs 50` gave the same **46% / 22% / 32%**.
**No [balanced] number was changed.** (The "move in to attack" helper only queues a road
move the player could already have ordered.)

## Commander cards in the game, and Kaiserschlacht −20 (Version 1.7, 26 November 2026)
**Two simulator fixes first** (`tools/wfsim.py`, no rule change):
- **The Kaiserschlacht gamble never happened in the simulator.** Its check sat inside
  `if mandate:`, and `mandate` (an old Entente setting) is 0. So every table above was
  made without the gamble. It now applies as RULES.md §10 says.
- **Pétain's shorter mutinies** are now counted the way the game counts them (turns
  served, RULES.md §15.2a). Small effect.

Then the Kaiserschlacht penalty went from −15 to −20 (DECISIONS.md 105, your answer).
`python3 tools/matchups.py 200` (new: it prints the matchups table) gave **exactly the
same table at −15 and at −20** (same seeds): a careful Germany always attacks in 1918, and
a passive Germany now loses every game even at −15, because the gamble really fires.

| Matchup (200 games) | Germany | Entente | Draw | Before (road moves table) |
|---|---|---|---|---|
| Standard vs Standard | 48% | 38% | 14% | 50 / 34 / 15 |
| Expert vs Expert | 50% | 39% | 11% | 46 / 38 / 16 |
| Turtle Germany vs Standard | 0% | 100% | 0% | 24 / 45 / 31 |
| Standard vs Turtle Entente | 100% | 0% | 0% | 100 / 0 / 0 |
| Beginner Germany vs Standard | 4% | 92% | 4% | 10 / 76 / 14 |
| Standard vs Beginner Entente | 50% | 46% | 4% | 56 / 40 / 4 |
| Reckless Germany vs Standard | 0% | 100% | 0% | 0 / 100 / 0 |
| Standard vs Reckless Entente | 60% | 40% | 0% | 60 / 40 / 0 |

| Level (80 games, player win %) | Careful as GER | Careful as ENT | Beginner as GER | Beginner as ENT |
|---|---|---|---|---|
| Recruit | 74% | 81% | **16%** | 79% |
| Regular | 50% | 34% | 2% | 39% |
| Veteran | 34% | 28% | 1% | 38% |
| Field Marshal | 9% | 18% | 0% | 16% |

Every healthy range now holds in the simulator: Standard vs Standard 48 / 38 / 14, and
passive and reckless play win 0%. **One thing to watch:** a beginner Germany on Recruit
fell from 71% to 16%. With the gamble switched off it's 71% again, so the gamble is the
cause: the beginner stand-in makes no attack from April to October 1918 in 23 games out
of 30. A person gets the April 1918 telegram and the countdown on the Nations screen, so
real beginners should do much better than this stand-in.

**The game's own engine** (`node tools/js-sim.mjs 50`, Standard vs Standard):

| | Germany | Entente | Draw | Mutinies | Attacks a war |
|---|---|---|---|---|---|
| Before milestone 12 (no commanders) | 46% | 22% | 32% | — | — |
| Commanders, Kaiserschlacht −15 | 56% | 30% | 14% | 64% | 60 |
| Commanders, Kaiserschlacht −20 | 56% | 30% | 14% | 64% | 60 |

The commanders cut draws from 32% to 14% (Joffre's and Haig's extra OP, Nivelle, the
mutinies), but the Entente still wins only 30% (target 35–55%).

### The counting tool (DECISIONS.md 82)
`python3 tools/count.py 50` and `node tools/count.mjs 50` count the same things in each
engine, per month, at the start of the Entente attack phase (50 wars, Standard vs
Standard):

| Year | French units in the front line (sim / game) | 2:1-or-better French attacks on offer | French attacks made |
|---|---|---|---|
| 1915 | 17.3 / 17.3 | 1.72 / 1.30 | 0.74 / 0.59 |
| 1916 | 16.9 / 17.6 | 2.25 / 1.38 | 0.61 / 0.43 |
| 1917 | 15.6 / 15.5 | 1.73 / 1.20 | 0.43 / 0.43 |
| 1918 | 16.2 / 15.6 | 1.15 / 0.80 | 0.20 / 0.26 |

| Per German territory France can reach (sim / game) | French steps next to it | Defending steps | Trench | Odds before shifts* |
|---|---|---|---|---|
| December 1914 | 5.3 / 4.0 | 4.5 / 5.0 | 0.96 / 1.00 | 1.34 / 0.75 |
| 1915 | 6.8 / 6.0 | 5.5 / 5.7 | 1.49 / 1.48 | 1.52 / 1.24 |
| 1916 | 7.4 / 7.2 | 5.8 / 6.8 | 2.41 / 2.45 | 1.66 / 1.24 |

*0 = 1:2, 1 = 1:1, 2 = 3:2, 3 = 2:1.

**What it shows:** the game's French stand in the line in the same numbers as in the
simulator, and the trenches are as deep, so neither of the causes decision 82 suspected
is it. The difference is **how the pieces are spread**: fewer French steps next to each
target and more German steps in it, already in December 1914, before many battles. So
the odds start almost half a column worse, and France gets a third fewer 2:1 attacks.

**The cause:** both computers fill "the most threatened front territories first". The
simulator ranks the front once and sends reserves down that list, so they pile up in
the top territories (up to 3 pieces). The game's computer ranks again after every
single move: the first piece to arrive lowers that territory's threat, so the next goes
elsewhere. The reserves end up one per territory.

### The fix (approved and applied)
**The computer ranks its front once at the start of its move phase, as the simulator
does** (`js/engine/ai.js`, about 3 lines; no RULES.md number changes; it fits RULES.md
§14 step 3 as written). Measured with a temporary switch, then removed:

| `node tools/js-sim.mjs 50` | Germany | Entente | Draw | Mutinies | Attacks a war | Captures |
|---|---|---|---|---|---|---|
| Now | 56% | 30% | 14% | 64% | 60 | 42.2 |
| With the fix | 28% | 44% | 28% | 76% | 67 | 47.6 |

It brings the Entente into range, but it overshoots: Germany drops to 28% (target 35–55%)
and draws rise to 28% (target under 25%). With 50 wars each number is ±14 points, so a
200-war run should come next. The count moves the right way (2:1 attacks on offer in
1916–17: 1.38 → 1.59 and 1.20 → 1.43), but the German computer changes too, because it
uses the same move code.

**Applied, and re-run with 200 wars** (`node tools/js-par.mjs 200`, a new tool that runs
js-sim on every processor core):

| `node tools/js-par.mjs 200` | Germany | Entente | Draw | Mutinies | Attacks a war | Captures |
|---|---|---|---|---|---|---|
| Before the fix | 57% | 33% | 11% | 63% | 61 | 42.6 |
| After the fix | **45%** | **37%** | **18%** | 74% | 66 | 46.7 |

With 200 wars each figure is good to about ±7 points. The 50-war run (28 / 44 / 28) was
mostly bad luck in those 50 seeds. **The game's engine is now inside every healthy range
for even games** and close to the simulator (48 / 38 / 14).

## V2a: buying units with Industry (RULES.md Version 1.8, §19.9, 26 November 2026)
**Infantry 6 IP + 2 MP (arrives with 2 steps); Tanks 8 IP + 1 MP (2 steps, needs the
nation's tank tech). War limits: Germany 4 infantry and 1 tank, France 2 and 3, Britain 3
and 3, USA none.** Orders from January 1915; IP carries over; the unit arrives the month
after it's paid for, in a rear city. In the simulator: `buy=True` (now the default; set
`buy=False` to play Version 1.7).

**Why a war limit:** before this rule, Industry thrown away each year (stockpile full,
nothing to research) averaged:

| IP thrown away per year | 1915 | 1916 | 1917 | 1918 |
|---|---|---|---|---|
| Germany | 29 | 21 | 13 | 3 |
| France | 12 | 24 | 67 | 67 |
| Britain | 7 | 18 | 41 | 39 |

With no limit, win rates barely moved (Manpower already limits buying), but France
raised about 14 extra infantry units and Britain about 10 extra tanks. With the limits,
every nation reaches its limit in the simulator (Germany's 4 infantry all in 1915).

**Matchups** (`python3 tools/matchups.py 200`; Germany / Entente / draw):

| Matchup | Before (Version 1.7) | With purchases |
|---|---|---|
| Standard vs Standard | 48 / 38 / 14 | **43 / 47 / 10** |
| Expert vs Expert | 50 / 39 / 11 | **48 / 38 / 14** |
| Turtle Germany vs Standard | 0 / 100 / 0 | 0 / 100 / 0 |
| Standard vs Turtle Entente | 100 / 0 / 0 | 100 / 0 / 0 |
| Beginner Germany vs Standard | 4 / 92 / 4 | 3 / 93 / 4 |
| Standard vs Beginner Entente | 50 / 46 / 4 | 49 / 44 / 7 |
| Reckless Germany vs Standard | 0 / 100 / 0 | 0 / 100 / 0 |
| Standard vs Reckless Entente | 60 / 40 / 0 | 60 / 39 / 0 |

**Difficulty** (`python3 tools/levels.py`, 80 games; player win %, before → after):

| Level | Careful as GER | Careful as ENT | Beginner as GER | Beginner as ENT |
|---|---|---|---|---|
| Recruit | 74 → 66 | 81 → 86 | 16 → 10 | 79 → 78 |
| Regular | 50 → 41 | 34 → 49 | 2 → 4 | 39 → 38 |
| Veteran | 34 → 32 | 28 → 35 | 1 → 0 | 38 → 34 |
| Field Marshal | 9 → 11 | 18 → 11 | 0 → 0 | 16 → 16 |

Other designs tried (Standard vs Standard / Expert vs Expert, G–E–D): no limits 46–44–10 /
46–40–14; infantry arriving at 4 steps 48–42–11 / 52–36–12; infantry only 42–45–13 /
48–40–12; dearer (10 IP infantry, 12 IP tanks) 46–44–10 / 36–44–20.

In the simulator every even-game range holds, and each level steps down from the one
before. (Standard vs Reckless Entente was already 40%, over the 20% target, before
this change.)

### The game's own engine disagrees (question in DECISIONS.md 136)
`node tools/js-par.mjs 200` (Standard vs Standard):

| | Germany | Entente | Draw | Mutinies | Attacks a war | Captures |
|---|---|---|---|---|---|---|
| Before (Version 1.7) | 45% | 37% | 18% | 74% | 66 | 46.7 |
| **With purchases, as approved** | **62%** | **26%** | **12%** | 74% | 61 | 41.1 |
| Only Germany buys | 47% | 36% | 18% | 80% | 68 | 46.8 |
| Only the Entente buys | 59% | 25% | 16% | 67% | 60 | 41.4 |
| Entente buys infantry only | 61% | 27% | 13% | 66% | 59 | 40.4 |
| Entente buys tanks only | 42% | 39% | 20% | 67% | 68 | 48.2 |
| Entente infantry with no MP cost | 59% | 30% | 12% | 69% | 62 | 43.0 |
| Entente infantry arriving at 4 steps | 64% | 24% | 13% | 65% | 58 | 38.8 |
| Germany buys all; the Entente only tanks | 44% | 37% | 19% | 77% | 69 | 47.3 |

In the game's engine, **extra Entente infantry makes the computer Entente worse**, even
when the units are free in Manpower or arrive at full strength. The counting tool
(`node tools/count.mjs 40`) shows France gets the same number of 2:1 attacks on offer
(1916: 1.50 a month with purchases, 1.54 without), but makes fewer of them (0.39 a month
against 0.48), and more Entente pieces stand in the rear (1916: 6.7 against 4.1). That
matches the open question from DECISIONS.md 101: in 1915–16 the game's computer attacks
about half as often as the simulator's. Extra pieces make that gap bigger.

## The computer's move phase copies the simulator's (Version 11.2, 27 November 2026)
**The cause of the gap above (and of DECISIONS.md 101):** the game's computer moved its
pieces differently from `ai_move` in tools/wfsim.py. It ranked the front by threat once
instead of before each of two passes, and made a 2-territory road move before trying
rail. Now `aiMove` copies `ai_move` (DECISIONS.md 137). No rule or [balanced] number
changed; the simulator is unchanged.

`node tools/js-par.mjs 200` (Standard vs Standard, with purchases, as the rule says):

| | Germany | Entente | Draw | Mutinies | Attacks a war | Captures |
|---|---|---|---|---|---|---|
| Before this fix | 62% | 26% | 12% | 74% | 61 | 41.1 |
| **After** | **48%** | **40%** | **13%** | 69% | 77 | 54.8 |
| After, Entente buys no infantry (test only) | 40% | 46% | 14% | 69% | — | — |

Attacks a year (200 wars, game engine, after the fix; the simulator in brackets):

| | 1915 | 1916 | 1917 | 1918 |
|---|---|---|---|---|
| Entente | 10.6 (10.4) | 12.7 (9.0) | 9.6 (8.5) | 4.6 (4.5) |
| Germany | 11.0 (10.8) | 8.2 (7.1) | 10.4 (9.8) | 9.3 (9.2) |

The game's engine now fights about as many battles as the simulator, and every
even-game range holds. Entente infantry purchases still cost the computer Entente a few
points (40 against 46), mostly in 1918, but that's near the noise of 200 wars (in the
simulator the same test gives 46 / 40 / 14 against 44 / 42 / 14). So the computer
buys infantry as the rule says.

Re-run in the simulator (unchanged by this fix): `python3 tools/matchups.py 200` and
`python3 tools/levels.py` give exactly the V2a tables above (Standard vs Standard
43 / 47 / 10, Expert vs Expert 48 / 38 / 14; every difficulty level the same).

## V2c: attacks cost Industry (RULES.md Version 1.9, game Version 11.4, 28 November 2026)
**Offensive Points are gone.** An attack costs **1 IP** from the paying nation's munitions
stockpile (2 for a coalition attack; Foch makes it 1), on top of its barrage. The stockpile
holds **6** (it was 3) and the computer tops it up to 6. Each nation makes **at most 3
attacks a month**. Commanders' OP effects became attack-limit effects: Joffre +1 attack a
month in March–October, Haig +1 from 1916, Pétain at most 1. **Heavier barrages:** the
Entente's maximum barrage is 1 more from January 1918 (4 once it has the creeping barrage);
Germany's stays 3. In `tools/wfsim.py` these are now the defaults (`attack_ip=1,
attack_limit=3, stock_cap=6, mun_target=6, heavy_barrage_e=191801`); `attack_ip=0
stock_cap=3 mun_target=3 heavy_barrage_e=0` plays Version 1.8 again (it reproduces the V2a
table: 43 / 47 / 10).

**Why:** France and Britain were throwing away 40–70 IP a year by 1917 (V2a table above),
while their attacks were capped by OP. Now the factories pay for the attacks, so spare
shells mean more or heavier attacks. The stockpile has to grow to 6, or a nation could
never save for a big barrage; the 1 IP attack cost is what keeps a bigger stockpile from
making the careless player too strong (on its own, stockpile 6 lifted the beginner Entente
to 71%; with the attack cost, over 600 games each the beginner Entente wins 48% and the
careful one 46%).

**Matchups** (`python3 tools/matchups.py 200`; Germany / Entente / draw):

| Matchup | Version 1.8 (V2a) | **V2c** |
|---|---|---|
| Standard vs Standard | 43 / 47 / 10 | **44 / 39 / 18** |
| Expert vs Expert | 48 / 38 / 14 | **38 / 48 / 14** |
| Turtle Germany vs Standard | 0 / 100 / 0 | 0 / 100 / 0 |
| Standard vs Turtle Entente | 100 / 0 / 0 | 100 / 0 / 0 |
| Beginner Germany vs Standard | 3 / 93 / 4 | 5 / 90 / 6 |
| Standard vs Beginner Entente | 49 / 44 / 7 | 38 / 55 / 8 |
| Reckless Germany vs Standard | 0 / 100 / 0 | 0 / 100 / 0 |
| Standard vs Reckless Entente | 60 / 39 / 0 | 66 / 32 / 2 |

`tools/waste.py 200` plays the same matchup on another 200 seeds: **42 / 44 / 14**. The
difference from 44 / 39 / 18 is the noise of 200 games (about ±3.5 points).

**Difficulty** (`python3 tools/levels.py`, 80 games; player win %, V2a → V2c):

| Level | Careful as GER | Careful as ENT | Beginner as GER | Beginner as ENT |
|---|---|---|---|---|
| Recruit | 66 → 80 | 86 → 94 | 10 → 18 | 78 → 79 |
| Regular | 41 → 48 | 49 → 38 | 4 → 4 | 38 → 56 |
| Veteran | 32 → 24 | 35 → 24 | 0 → 1 | 34 → 52 |
| Field Marshal | 11 → 4 | 11 → 14 | 0 → 0 | 16 → 12 |

Every column still steps down level by level. The beginner Entente's 56% and 52% are 80
games each; over 600 games of Standard vs Beginner it wins 48% against the careful
Entente's 46% (DECISIONS.md 147), so it's luck, not a better way to play. Recruit got
easier (80–94% for a careful player).

**IP thrown away per year** (`python3 tools/waste.py 200`, stockpile full and nothing left
to research or buy):

| | 1915 | 1916 | 1917 | 1918 |
|---|---|---|---|---|
| Germany | 1.8 | 10.0 | 7.8 | 0.9 |
| France | 0.1 | 14.8 | 54.4 | 32.9 |
| Britain | 0.0 | 1.4 | 15.0 | 31.3 |
| USA | 0.0 | 0.0 | 3.0 | 10.5 |

**Attacks a year** (same run): Germany 11.1 / 6.8 / 10.8 / 9.9, France 7.2 / 5.9 / 6.1 /
3.6, Britain 2.0 / 1.8 / 3.6 / 3.0 (1915 / 16 / 17 / 18). France hits its limit about 3.5
months a year in 1917–18 (under Pétain it may make only 1 a month).

Healthy ranges: equal skill 35–55% for each side with draws under 25%: yes (Standard 44 /
39 / 18, Expert 38 / 48 / 14). Turtles and reckless Germany win under 20%: yes (0%). The
reckless Entente still wins 32% against a careful Germany (it was 39% before this change,
already over the 20% target).

### The game's own engine (V2c)
`node tools/js-par.mjs 200` (Standard vs Standard, everything as RULES.md says):

| | Germany | Entente | Draw | Mutinies | Attacks a war | Captures |
|---|---|---|---|---|---|---|
| Version 11.3 (OP) | 48% | 40% | 13% | 69% | 77 | 54.8 |
| **Version 11.4 (V2c)** | **36%** | **52%** | **13%** | 77% | 82 | 59.7 |

Inside every healthy range (each side 35–55%, draws under 25%), but **Germany is near the
bottom of its range** and the engine leans about 8 points further towards the Entente
than the simulator (44 / 39 / 18). Attacks a year in the game's engine (the simulator in
brackets):

| | 1915 | 1916 | 1917 | 1918 |
|---|---|---|---|---|
| Germany | 12.4 (11.1) | 8.6 (6.8) | 10.6 (10.8) | 9.1 (9.9) |
| France | 8.8 (7.2) | 9.4 (5.9) | 5.9 (6.1) | 2.6 (3.6) |
| Britain | 1.7 (2.0) | 4.4 (1.8) | 4.3 (3.6) | 3.0 (3.0) |

The gap is in **1916**: the game's computer Entente attacks about 14 times, the
simulator's about 8. That's the same gap as after the move-phase fix (Version 11.2: 12.7
against 9.0), a little bigger now that spare shells pay for attacks. No rule or number
was changed for it; see DECISIONS.md 152.

## V2d: research from 1915 (RULES.md Version 1.10, game Version 11.5, 28 November 2026)
**Steel helmets** (France Sep 1915, Britain Apr 1916, Germany Feb 1916; researchable
earlier) give +1 Manpower every 3rd month. **Trench mortars** (Entente, Apr 1916) and
**flamethrowers** (Germany, Jul 1915) give +1 column against trench 3, but only for the 3
months after they arrive (surprise). Stormtroopers, trench weapons and barrage above 2
add up to at most +2. In `tools/wfsim.py`: `v2d=True, helmet_every=3, tw_mode='surprise',
tw_min=3, tw_months=3, trench_cap=2` (the defaults now; `v2d=False` plays Version 1.9).
`python3 tools/research.py 600` prints the table below.

**Note on noise:** at 200 wars two runs of nearly the same rules differed by up to 10
points (helmets every 2nd vs 3rd month: 39 vs 48 for Germany). Every change sends each
war down a different path, so ±5 points is chance. The V2d comparisons below use **600
wars** (about ±2–3 points).

**What was tried** (Standard vs Standard, 600 wars; captures a year, France's average
Manpower a month in 1918, French mutinies):

| Version | G / E / D | Captures 1915 / 16 / 17 / 18 | FRA MP 1918 | Mutinies |
|---|---|---|---|---|
| Version 1.9 (no V2d) | 38 / 46 / 16 | 14.7 / 10.6 / 15.1 / 9.7 | 0.73 | 72% |
| Helmets only (and the research) | 48 / 40 / 13 | 14.3 / 9.7 / 14.8 / 9.6 | 1.00 | 73% |
| **Helmets + trench weapons, 3-month surprise vs trench 3 (chosen)** | **38 / 47 / 15** | 14.3 / 11.4 / 15.0 / 9.8 | 1.01 | 72% |
| Helmets + trench weapons, first 2 uses vs trench 2+ | 31 / 56 / 14 | 15.7 / 12.9 / 15.0 / 9.9 | 1.01 | 74% |
| Helmets + trench weapons, +1 vs trench 2+ always (first design) | 16 / 77 / 6 | 16.6 / **21.8** / 19.6 / 9.6 | 1.00 | 72% |

At 200 wars, also tried: one +1 attack a month (18 / 71), +1 barrage maximum instead
(23 / 68), saving 1 attacker step instead of a column (26 / 60), a +1 limit with trench 3
only (33 / 50, but it also cut the 1918 heavy barrages and stormtroopers: 1918 captures
fell to 6). **Why it's so sensitive:** the computer only attacks at 2:1 or better, and the
Entente makes less than one attack a month in 1916, so any +1 against trenches turns its
3:2 chances into attacks it now takes. A bonus against trenches is an Entente bonus,
because the Entente is the side that has to attack dug-in lines.

**The chosen rule keeps the stalemate:** captures a year are within 1 of Version 1.9 in
every year (1916: 11.4 against 10.6). France's 1918 squeeze is still there (1 Manpower a
month against 0.73) and the mutinies still happen in 72% of wars.

**Matchups** (`python3 tools/matchups.py 200`):

| Matchup | V2c | **V2d** |
|---|---|---|
| Standard vs Standard | 44 / 39 / 18 | **37 / 48 / 15** |
| Expert vs Expert | 38 / 48 / 14 | **30 / 56 / 14** |
| Turtle Germany vs Standard | 0 / 100 / 0 | 0 / 100 / 0 |
| Standard vs Turtle Entente | 100 / 0 / 0 | 100 / 0 / 0 |
| Beginner Germany vs Standard | 5 / 90 / 6 | 6 / 88 / 6 |
| Standard vs Beginner Entente | 38 / 55 / 8 | 55 / 40 / 6 |
| Reckless Germany vs Standard | 0 / 100 / 0 | 0 / 100 / 0 |
| Standard vs Reckless Entente | 66 / 32 / 2 | 82 / 17 / 1 |

Over 600 wars: Standard vs Standard 38 / 47 / 15 (Version 1.9: 38 / 46 / 16); **Expert vs
Expert 32 / 49 / 19** (Version 1.9: 36 / 47 / 17), **3 points under Germany's 35% floor**.
The reckless Entente is now under the 20% target for the first time (17%).

**Difficulty** (`python3 tools/levels.py`, 80 games; player win %, V2c → V2d):

| Level | Careful as GER | Careful as ENT | Beginner as GER | Beginner as ENT |
|---|---|---|---|---|
| Recruit | 80 → 81 | 94 → 82 | 18 → 16 | 79 → 71 |
| Regular | 48 → 39 | 38 → 48 | 4 → 6 | 56 → 41 |
| Veteran | 24 → 24 | 24 → 36 | 1 → 4 | 52 → 32 |
| Field Marshal | 4 → 4 | 14 → 14 | 0 → 0 | 12 → 16 |

Every column still steps down level by level.

**Research in the simulator** (600 wars): Germany researches flamethrowers in 69% of
wars, usually by March 1915, when no trench is deep enough, so the surprise is wasted.
The Entente gets trench mortars early in 89% (January 1916). Testing a computer Germany
that waits for July 1915 made no difference (35 / 48 / 17 Standard, 32 / 52 / 16 Expert).

### The game's own engine (V2d)
`node tools/js-par.mjs 200`: **Germany 34%, Entente 56%, draw 11%** (V2c: 36 / 52 / 13),
84 attacks a war, 61.5 captures, French mutinies 76%. **Just outside the healthy ranges
on both sides** (each side 35–55%). It's the same lean towards the Entente as V2c
(DECISIONS.md 152, question 8), about 3 points bigger. See DECISIONS.md, question 9.

## Idle reserves and auto-reinforce (RULES.md Version 1.11, game Version 11.7, 4 December 2026)
**Why:** a full playthrough found that a passive Entente, which leaves its reserves in
the rear, loses Paris by July 1915. On Recruit, auto-reinforce now moves units that have
sat in the rear for 2+ months toward the most threatened front, with the computer's own
move logic (RULES.md §13). No [balanced] number changed.

**The new stand-in:** `sitter` in `tools/wfsim.py` attacks like the beginner but never
moves its own pieces. With `auto_reinforce` on for its side, its idle rear pieces move
as `ai_move` would move them (`idle_rear`, `ai_move(s, only=…)`).

`python3 tools/levels.py --only Recruit` (80 games; player win / draw / loss):

| Recruit, the player is … | as Germany | as the Entente |
|---|---|---|
| Careful (standard) | 81 / 2 / 16 | 82 / 14 / 4 |
| Beginner | 16 / 2 / 81 | 71 / 19 / 10 |
| Sitter, auto-reinforce **off** | 5 / 8 / 88 | 50 / 2 / 48 |
| Sitter, auto-reinforce **on** (the default) | 5 / 6 / 89 | **80 / 8 / 12** |

The careful and beginner rows are exactly the V2d table (81 / 82 / 16 / 71): auto-
reinforce only moves pieces the player left idle, and those stand-ins already move
theirs. For a passive Entente it's the difference between a coin flip and a likely win.
A passive Germany still loses: Germany has to attack (the Kaiserschlacht deadline), and
moving reserves up doesn't do that for you.

## V2.1 heavy artillery: Variants A–D in the simulator (5 December 2026; Gate B chose **B 3/3/2/0**)
Not in the game yet, and RULES.md is unchanged. `tools/wfsim.py` has the piece behind
`heavy_art` (`''` off, the default, plays Version 1.11 exactly: 60 fixed-seed wars gave
identical results), `ha_capset` (`'3320'` or `'2220'`: war limits GER/FRA/GBR/USA; France
+2 with the Heavy artillery programme) and `ha_stack` (1: a gun doesn't count towards
stacking, at most 1 gun a box; 0: a gun is one of the 3 pieces). `python3 tools/artillery.py
heavy_art=B ha_capset=3320` prints the full §4.2 metric set for one setting.

**How the simulator plays the guns** (V2-PLAN.md §4.1–§4.3; the gaps the plan leaves are
in DECISIONS.md, questions 10–11): 2 steps, 6 IP + 1 MP, no combat strength, road move 1
(a leftover rail move otherwise). +1 column to one attack a month into a territory next to
it, only with a barrage of at least 1, outside the +2 trench-breaking limit. Retreats
with the defenders or is captured (+1 Will to the captor). Falls back if left alone next
to the enemy. The computer buys guns after topping up munitions and before research once
it has planned attacks (counting attacks the gun's +1 would make worth taking), moves
them next to its top 3 targets (B and D: or its 3 most threatened territories), and always
fires a barrage of at least 1 when a gun supports. Variant B: an attack into a territory
next to an enemy gun gets −1 column if that gun's nation has a munition (spent); a gun
can do this once a month as well as its one supported attack.

**Engine estimate** = the simulator's Standard vs Standard plus the V2d gap between the
game's engine and the simulator (engine 34 / 56 / 11 against 38 / 47 / 15): Germany −4,
Entente +9, draw −4. Only a rough guide; the real js-par 200 needs the build.


#### Win / draw / loss (Germany / Entente / draw, %)

| Setup | Std v Std (600) | engine estimate | Exp v Exp (600) | Turtle G | Turtle E | Beginner G | Beginner E | Reckless G | Reckless E |
|---|---|---|---|---|---|---|---|---|---|
| Baseline (V1.11) | 38 / 47 / 15 | 33 / 56 / 11 | 28 / 53 / 18 | 0 / 100 / 0 | 100 / 0 / 0 | 6 / 88 / 6 | 55 / 40 / 6 | 0 / 100 / 0 | 82 / 17 / 1 |
| A 3/3/2/0 | 26 / 60 / 13 | 22 / 69 / 9 | 16 / 71 / 13 | 0 / 100 / 0 | 100 / 0 / 0 | 8 / 83 / 10 | 52 / 39 / 9 | 0 / 100 / 0 | 73 / 26 / 2 |
| A 2/2/2/0 | 29 / 59 / 12 | 25 / 67 / 8 | 19 / 69 / 13 | 0 / 100 / 0 | 100 / 0 / 0 | 8 / 84 / 9 | 54 / 36 / 10 | 0 / 100 / 0 | 75 / 24 / 2 |
| B 3/3/2/0 | 40 / 46 / 15 | 35 / 54 / 11 | 28 / 58 / 14 | 0 / 100 / 0 | 100 / 0 / 0 | 6 / 88 / 6 | 52 / 42 / 6 | 0 / 100 / 0 | 74 / 24 / 2 |
| B 2/2/2/0 | 38 / 47 / 15 | 33 / 56 / 11 | 28 / 59 / 12 | 0 / 100 / 0 | 100 / 0 / 0 | 4 / 90 / 6 | 51 / 41 / 8 | 0 / 100 / 0 | 75 / 24 / 2 |
| C 3/3/2/0 | 26 / 56 / 18 | 22 / 65 / 14 | 26 / 60 / 15 | 0 / 100 / 0 | 100 / 0 / 0 | 17 / 74 / 8 | 55 / 36 / 10 | 0 / 100 / 0 | 78 / 21 / 1 |
| C 2/2/2/0 | 24 / 58 / 17 | 20 / 67 / 13 | 25 / 57 / 18 | 0 / 100 / 0 | 100 / 0 / 0 | 16 / 74 / 10 | 55 / 38 / 8 | 0 / 100 / 0 | 78 / 21 / 2 |
| D 3/3/2/0 | 55 / 28 / 18 | 50 / 36 / 14 | 49 / 34 / 17 | 0 / 100 / 0 | 100 / 0 / 0 | 8 / 88 / 4 | 60 / 32 / 8 | 0 / 100 / 0 | 80 / 19 / 1 |
| D 2/2/2/0 | 53 / 30 / 18 | 48 / 38 / 14 | 46 / 36 / 18 | 0 / 100 / 0 | 100 / 0 / 0 | 8 / 86 / 5 | 61 / 32 / 7 | 0 / 100 / 0 | 78 / 22 / 0 |
| A, guns count in stack | 35 / 50 / 15 | 31 / 58 / 11 | 30 / 55 / 15 | 0 / 100 / 0 | 100 / 0 / 0 | 6 / 82 / 12 | 55 / 38 / 8 | 0 / 100 / 0 | 75 / 24 / 0 |
| D, guns count in stack | 64 / 22 / 15 | 59 / 30 / 11 | 58 / 25 / 17 | 0 / 100 / 0 | 100 / 0 / 0 | 12 / 76 / 12 | 68 / 25 / 6 | 0 / 100 / 0 | 79 / 21 / 0 |

#### Stalemate and pace (Standard vs Standard, 600 wars)

| Setup | Captures 1915 / 16 / 17 / 18 | vs baseline 1915–17 | Attacks a war | Mutinies | Months |
|---|---|---|---|---|---|
| Baseline (V1.11) | 14.3 / 11.4 / 15.0 / 9.8 | +0% / +0% / +0% | 75 | 72% | 47.9 |
| A 3/3/2/0 | 14.6 / 12.2 / 18.3 / 14.5 | +2% / +7% / +22% | 85 | 81% | 47.7 |
| A 2/2/2/0 | 14.5 / 12.2 / 18.0 / 13.4 | +2% / +7% / +20% | 84 | 81% | 47.6 |
| B 3/3/2/0 | 14.4 / 11.3 / 15.5 / 9.9 | +1% / -1% / +3% | 76 | 76% | 47.8 |
| B 2/2/2/0 | 14.4 / 11.3 / 15.6 / 10.0 | +1% / -1% / +4% | 76 | 77% | 47.8 |
| C 3/3/2/0 | 10.7 / 11.7 / 18.5 / 14.9 | -25% / +3% / +24% | 80 | 79% | 47.9 |
| C 2/2/2/0 | 10.7 / 11.6 / 18.4 / 15.1 | -25% / +1% / +23% | 80 | 80% | 47.9 |
| D 3/3/2/0 | 7.6 / 7.6 / 14.8 / 10.2 | -47% / -34% / -1% | 63 | 80% | 47.9 |
| D 2/2/2/0 | 7.6 / 7.7 / 15.1 / 10.3 | -47% / -33% / +1% | 63 | 82% | 47.9 |
| A, guns count in stack | 14.6 / 11.7 / 16.7 / 11.8 | +2% / +2% / +12% | 80 | 80% | 47.7 |
| D, guns count in stack | 7.4 / 7.7 / 14.4 / 9.0 | -48% / -33% / -4% | 61 | 77% | 48.0 |

#### Industry thrown away (IP a year, 1915 / 16 / 17 / 18) and guns

| Setup | France | French 1917–18 vs baseline | Britain | Germany | Guns bought G / F / B | Guns lost a war G / E | Attacks with gun support G / E | Defensive fire a war G / E |
|---|---|---|---|---|---|---|---|---|
| Baseline (V1.11) | 0 / 8 / 52 / 33 | +0% | 0 / 1 / 12 / 31 | 1 / 6 / 6 / 1 | 0.0 / 0.0 / 0.0 | 0.0 / 0.0 | 0% / 0% | 0.0 / 0.0 |
| A 3/3/2/0 | 0 / 3 / 23 / 27 | -42% | 0 / 1 / 5 / 20 | 0 / 2 / 1 / 0 | 2.4 / 4.9 / 1.9 | 1.3 / 1.4 | 42% / 43% | 0.0 / 0.0 |
| A 2/2/2/0 | 0 / 3 / 29 / 29 | -32% | 0 / 1 / 5 / 20 | 0 / 3 / 2 / 0 | 1.8 / 3.9 / 1.9 | 1.0 / 1.2 | 36% / 42% | 0.0 / 0.0 |
| B 3/3/2/0 | 0 / 4 / 26 / 29 | -36% | 0 / 1 / 6 / 24 | 0 / 3 / 2 / 0 | 2.4 / 4.8 / 1.9 | 0.9 / 1.1 | 35% / 35% | 2.8 / 8.5 |
| B 2/2/2/0 | 0 / 4 / 31 / 29 | -29% | 0 / 1 / 6 / 23 | 0 / 3 / 2 / 1 | 1.8 / 3.9 / 1.9 | 0.8 / 0.9 | 31% / 35% | 2.5 / 8.3 |
| C 3/3/2/0 | 0 / 3 / 25 / 27 | -39% | 0 / 1 / 5 / 20 | 0 / 3 / 2 / 0 | 2.7 / 4.9 / 2.0 | 2.7 / 1.3 | 69% / 48% | 0.0 / 0.0 |
| C 2/2/2/0 | 0 / 3 / 31 / 27 | -32% | 0 / 1 / 5 / 20 | 0 / 3 / 2 / 0 | 1.9 / 4.0 / 1.9 | 2.5 / 1.3 | 67% / 47% | 0.0 / 0.0 |
| D 3/3/2/0 | 0 / 7 / 32 / 28 | -30% | 0 / 1 / 8 / 27 | 3 / 5 / 3 / 1 | 2.3 / 4.8 / 1.8 | 1.6 / 1.0 | 67% / 43% | 4.5 / 9.6 |
| D 2/2/2/0 | 0 / 7 / 36 / 28 | -25% | 0 / 1 / 7 / 26 | 3 / 5 / 4 / 1 | 1.8 / 3.9 / 1.9 | 1.6 / 0.9 | 64% / 42% | 4.4 / 9.2 |
| A, guns count in stack | 0 / 3 / 26 / 30 | -34% | 0 / 1 / 6 / 23 | 0 / 3 / 2 / 0 | 2.4 / 4.9 / 1.9 | 0.9 / 0.7 | 33% / 25% | 0.0 / 0.0 |
| D, guns count in stack | 0 / 6 / 33 / 31 | -25% | 0 / 1 / 9 / 29 | 3 / 5 / 4 / 1 | 2.4 / 4.8 / 1.8 | 1.6 / 0.8 | 52% / 23% | 3.5 / 4.3 |

#### Difficulty (player win %, 80 wars a row): careful GER / careful ENT / beginner GER / beginner ENT

| Setup | Recruit | Regular | Veteran | Field Marshal | Steps down? |
|---|---|---|---|---|---|
| Baseline (V1.11) | 81 / 82 / 16 / 71 | 39 / 48 / 6 / 41 | 24 / 36 / 4 / 32 | 4 / 14 / 0 / 16 | yes |
| A 3/3/2/0 | 76 / 96 / 36 / 79 | 32 / 54 / 6 / 40 | 15 / 38 / 4 / 38 | 4 / 24 / 0 / 21 | yes |
| A 2/2/2/0 | 78 / 92 / 38 / 81 | 28 / 59 / 5 / 38 | 21 / 40 / 2 / 32 | 1 / 22 / 0 / 18 | yes |
| B 3/3/2/0 | 78 / 92 / 25 / 79 | 41 / 45 / 4 / 45 | 27 / 28 / 1 / 39 | 9 / 30 / 0 / 12 | no |
| B 2/2/2/0 | 78 / 92 / 24 / 76 | 38 / 50 / 1 / 45 | 21 / 39 / 1 / 40 | 4 / 28 / 0 / 16 | yes |
| C 3/3/2/0 | 84 / 94 / 44 / 81 | 26 / 54 / 18 / 31 | 11 / 29 / 9 / 26 | 1 / 15 / 0 / 6 | yes |
| C 2/2/2/0 | 79 / 86 / 44 / 84 | 30 / 56 / 19 / 31 | 18 / 29 / 8 / 26 | 1 / 14 / 0 / 4 | yes |
| D 3/3/2/0 | 84 / 86 / 36 / 72 | 57 / 18 / 10 / 35 | 34 / 11 / 4 / 28 | 9 / 1 / 0 / 9 | yes |
| D 2/2/2/0 | 89 / 85 / 36 / 72 | 48 / 29 / 11 / 34 | 34 / 16 / 5 / 29 | 4 / 2 / 0 / 10 | yes |

**Against the healthy ranges and the §4.2 checks:**

| | Std v Std 35–55, draws < 25 | Exp v Exp | Reckless/turtle < 20 | Levels step down | Captures ±15% 1915–17 | French waste −30% | Engine estimate in range |
|---|---|---|---|---|---|---|---|
| Baseline | yes | no (G 28) | yes (17) | yes | — | — | no (G 33, E 56) |
| A | no | no | no (26, 24) | yes | no (1917 +22%) | yes / yes | no |
| B 3/3/2/0 | yes | no (G 28, E 58) | no (24) | 80-war noise (FM 30 > Vet 28) | **yes** | **yes (−36%)** | just (35 / 54) |
| B 2/2/2/0 | yes | no | no (24) | yes | **yes** | no (−29%) | no (G 33) |
| C | no (G 24–26) | no | no (21) | yes | no (1915 −25%, 1917 +24%) | yes / yes | no |
| D 3/3/2/0 | no (E 28) | no (E 34) | yes (19) | yes | no (1915 −47%, 1916 −34%) | yes (−30%) | yes (50 / 36) |
| D 2/2/2/0 | no (E 30) | yes (46 / 36) | no (22) | yes | no (−47%, −33%) | no (−25%) | yes (48 / 38) |

**What it shows:**
- **A breaks the stalemate** in 1917–18 (+22% captures in 1917) and is an Entente bonus:
  France and Britain have the spare Industry to buy every gun they're allowed.
- **Defensive fire (B) cancels that.** With it, captures stay within 3% of today's in every
  year, and Germany gains 2 points. The Entente fires in defence 3 times as often as
  Germany (8.5 against 2.8 a war): its spare shells now defend as well as attack.
- **C hurts Germany.** Two guns support only two German attacks a month, while the 1915
  trait helped every one: 1915 captures fall 25% and Germany wins 24–26%.
- **D swings hard to Germany** (55 / 28 / 18). Its two starting guns fire in defence
  from December 1914, before France has any, and Entente attacks in 1915–16 fall by a
  third to a half. That fixes the lean, but freezes 1915–16.
- **Stacking:** if a gun is one of the 3 pieces, front boxes are usually full and guns
  support far fewer attacks (Entente 25% against 43%); A then gives 35 / 50 / 15 and D
  64 / 22 / 15.
- **Recruit, beginner as Germany** rises from 16% to 24–25% with B (36–44% with A, C, D).

**Gate B, option (c)** (8 December 2026): B 3/3/2/0 plus 1 German starting gun in the
Verdun lane's support row, with the 1915 Heavy howitzers trait kept (`ha_ger_start=1`):
Standard vs Standard **36 / 52 / 12**, Expert vs Expert 24 / 64 / 12, captures 16.7 / 13.0
/ 15.5 / 9.7 (**+17%** / +14% / +3% in 1915–17), the reckless Entente 31%. It failed the
tests Alex set (Germany 40–48%, captures within ±15%), so **plain B 3/3/2/0** was chosen.

### V2.1 in the game (Version 12.3, 11 December 2026): built, **switched off**
Plain B 3/3/2/0 is built in the game engine (RULES.md §20) and tested, but ships with
`"enabled": false` because the engine leans hard to the Entente with it on. 200 fixed-seed
wars a row (`tools/js-par.mjs` with the data changed), Standard vs Standard; "today" is
the game with guns off (Version 12.2's play). The simulator rows are 600 wars
(`tools/artillery.py heavy_art=B ha_capset=3320 ha_stack=1 …`).

| Setting | Engine G / E / D | Engine captures 1915 / 16 / 17 | Simulator G / E / D | Simulator captures 1915 / 16 / 17 |
|---|---|---|---|---|
| Today (no guns) | 34 / 56 / 11 | 16.2 / 19.3 / 16.2 | 39 / 45 / 17 (`heavy_art=''`, 200 wars) | in the V2.1 table above |
| B as built | **22 / 69 / 9** | 17.3 / 22.3 / 19.0 (+7 / +16 / +17%) | 40 / 46 / 15 | 14.4 / 11.3 / 15.5 |
| (a) Entente support needs a barrage of 2 | 26 / 64 / 11 | 17.3 / 21.6 / 18.4 | 37 / 45 / 18 | 14.4 / 11.2 / 15.7 |
| (b) historical arrival dates | 28 / 62 / 11 | 17.3 / 20.7 / 17.8 | 41 / 46 / 13 | 14.4 / 11.0 / 15.3 |
| (c) both | 28 / 63 / 10 | 17.3 / 20.8 / 17.8 | 41 / 46 / 13 | 14.4 / 11.0 / 15.3 |

Healthy range: each side 35–55%, draws under 25%, captures 1915–17 within ±15% of today.
**None passes in the engine** (Germany 22–28%); in the simulator all four pass. Even the
engine with no guns is just outside (Entente 56%).

**Why the two disagree** (30–45 minutes comparing the computers, as Alex asked): both buy
about the same guns each year (engine, guns on the map each June: Germany 0.35 / 1.44 /
1.22 / 1.09 for 1915–18, France 0 / 0.77 / 2.48 / 3.90, Britain 0 / 0.45 / 1.23 / 1.55;
simulator Germany 0 / 1.3 / 1.5 / 1.55, France 0 / 0.49 / 2.2 / 4.1, Britain 0 / 0.17 /
0.94 / 1.5) and use the same barrage rule. The difference is what the guns do to the
Entente's attacks:

| Entente attacks a year | 1915 | 1916 | 1917 | 1918 |
|---|---|---|---|---|
| Engine, no guns | 10.5 | 14.9 | 10.5 | 6.2 |
| Engine, guns | 11.0 | 17.3 | 12.9 | 7.5 |
| Simulator, no guns | 9.0 | 8.7 | 9.4 | 6.8 |
| Simulator, guns | 8.9 | 8.9 | 9.8 | 7.1 |

The engine's Entente already attacks much more readily in 1916 (the old gap, DECISIONS.md
question 4), so the gun's +1 lifts many more of its attacks over the 2:1 minimum. Taking
the Entente's guns away (limits FRA 0, GBR 0) gives 37 / 53 / 10, and even 1 gun each gives
23 / 68 / 10, so it is the Entente's support, not Germany's guns or defensive fire
(defensive fire off: almost no change). Other engine tries: all limits 2 gave 19 / 70 / 12;
guns counting for stacking 26 / 64 / 11; France 2 / Britain 1, 23 / 65 / 13.

**Next:** close the engine's 1916–17 Entente eagerness first, then switch the guns on
(`"enabled": true` in `data/unit-types.json`) and re-run. Both levers stay available:
`support.minBarrage` per nation in `data/unit-types.json` and `units.types[].from` per
nation in `data/economy.json`; in the simulator, `ha_minbar_e=2` and `ha_from_nat=1`.

## The computer judges empty territories like the simulator (Version 12.4, 11 December 2026)
**The gap of DECISIONS.md question 4, found** (decisions 204–208). The engine's Entente
attacked far more often than the simulator's in 1916 (14.9 a year against 8.7). Tracing
every computer attack in both (200 wars each, guns off) showed that **half of the
engine's 1916 Entente attacks were on empty German territories** (7.4 a year, against
2.3 in the simulator). Attacks on defended territories were close (7.5 against 6.5), and
so were the odds the two computers attacked at, their stockpiles and their attack limits.
Germany's attacks showed the same pattern.

**The cause:** the simulator's computer scores an empty territory as RULES.md §8 and §14
say: it counts as 4:1 *before* shifts (trench, ridge, winter, barrage…), so it must
still reach 2:1 after them, and the score counts the table's expected attacker losses in
that column. The engine's computer treated every empty territory as a sure capture with
no losses, so it took almost every one it could reach (0.62 a month, against 0.19 in the
simulator, which had 0.66 on offer). A second, smaller difference: the engine gave the
depth bonus for taking back its own rear territories (the distance either way); the
simulator gives it only past the start line, into enemy country.

**The fix** (only the computer; no rule or [balanced] number changed): the computer
scores an empty territory at 4:1 plus its shifts with the table's expected losses, needs
2:1 like any other attack, and gets the depth bonus only past the start line. Taking an
empty territory still needs no dice, loses no steps and costs just its 1 IP (§9.1).
`js/engine/ai.js`, `js/engine/combat.js` (`asDefended`, used only by the computer's
scoring; the player's odds are unchanged). RULES.md §14 now says this.

`node tools/js-par.mjs 200` (Standard vs Standard, **guns off**); simulator
`tools/wfsim.py` Standard vs Standard (200 wars for the result, 600 for the captures):

| | Germany | Entente | Draw | Attacks a war | Captures 1915 / 16 / 17 | Sudden endings | French mutinies |
|---|---|---|---|---|---|---|---|
| Before (Version 12.3) | 34% | 56% | 11% | 84 | 16.2 / 19.3 / 16.2 | 21% | 76% |
| Empty territories only (test) | 45% | 36% | 20% | 73 | 12.7 / 9.1 / 15.7 | — | — |
| **After (both fixes)** | **43%** | **37%** | **21%** | 73 | **13.0 / 8.8 / 15.2** | 6% | 86% |
| Simulator | 39% | 45% | 17% | — | 14.3 / 11.4 / 15.0 | 6% | 70% |

Attacks a year (engine after the fix; the simulator in brackets; before the fix after the slash):

| | 1915 | 1916 | 1917 | 1918 |
|---|---|---|---|---|
| Entente | 8.3 (9.2) / 10.5 | **6.7 (8.8) / 14.9** | 9.1 (9.3) / 10.5 | 7.6 (6.5) / 6.2 |
| Germany | 11.4 (11.2) / 12.3 | 6.8 (7.3) / 9.2 | 11.4 (10.8) / 10.3 | 10.7 (9.7) / 8.6 |
| Entente share on empty territories, 1916 | 23% (26%) / 50% | | | |

**Checks:** both sides 35–55% ✓, draws under 25% ✓. **Captures 1915–17 within ±15%:
not met for 1916.** Against the simulator: −9% / **−23%** / +1%. Against the game before
this fix: −20% / −54% / −6% (but most of the old 1916 captures were the free empty
territories this fix removes, so matching the simulator and keeping those can't both
happen).

**What's left in 1916 is the board, not the decision.** The counting tool
(`node tools/count.mjs 60` against `python3 tools/count.py 200`; it now counts empty
territories the computer's way too) gives, for 1916: French 2:1-or-better attacks on offer
1.48 a month against 1.93, French attacks made 0.44 against 0.56, so **France takes 30%
of its chances in the engine and 29% in the simulator**: the attack decision now matches.
The engine's French simply find fewer 2:1 chances in 1916 (each target has 6.5 German
steps and 7.2 French next to it, against 6.2 and 7.5), as in earlier counts (above). That
comes from where the pieces stand, which a later job could trace.

### Heavy artillery on again (Version 12.4)
The same runs with `"enabled": true` (guns as built, Variant B 3/3/2/0) and with lever (b)
(historical arrival dates: Germany January 1915, Britain January 1916, France July 1916):

| `js-par 200` | Germany | Entente | Draw | Captures 1915 / 16 / 17 | Against guns off | Against the simulator |
|---|---|---|---|---|---|---|
| Guns off (above) | 43% | 37% | 21% | 13.0 / 8.8 / 15.2 | — | −9 / −23 / +1% |
| B as built | 42% | 46% | 13% | 14.0 / 11.3 / 15.9 | +8 / **+28** / +5% | −2 / −1 / +6% |
| B + lever (b) | 38% | 44% | 18% | 14.0 / 10.3 / 16.5 | +8 / **+17** / +9% | −2 / −10 / +10% |

Entente attacks a year with guns: 8.8 / 9.0 / 10.4 / 8.2 (as built) and 8.8 / 8.0 / 10.8 / 8.3
(lever b), against 6.7 in 1916 without; the old lean (22 / 69 / 9) is gone. Both are
inside the win and draw ranges. The stalemate check in docs/V2-PLAN.md §4.2 compares
captures with the game **without guns** ("within ±15% of V2d"), and on that both fail in
1916 (+28%, +17%). (Against the simulator both pass, and B as built is the closest
match to it on every number: DECISIONS.md question 13.)

**Answered (11 December 2026): the stalemate check compares the engine with the
simulator** (the tuned model; V2-PLAN.md §4.2 updated), **and B 3/3/2/0 is switched on as
built** (`"enabled": true`). With the real data, `node tools/js-par.mjs 200`:

| Guns on (Version 12.5) | Germany | Entente | Draw | Attacks a war | Captures 1915 / 16 / 17 | Sudden endings | French mutinies |
|---|---|---|---|---|---|---|---|
| Engine | **42%** | **46%** | **13%** | 78 | 14.0 / 11.3 / 15.9 | 14% | 79% |
| Simulator, guns on (600 wars, V2.1 table) | 40% | 46% | 15% | — | 14.4 / 11.3 / 15.5 | — | — |

Inside every range: each side 35–55%, draws under 25%, captures within ±15% of the
simulator in 1915–17 (−2 / −1 / +6% against the simulator without guns). The Entente lean
of Version 12.3 (22 / 69 / 9 with guns on) is gone. The war barometer's forecast was
re-made with guns on (`node tools/par.mjs 200`).

**For later (not urgent): French mutinies.** The engine's French mutiny in 86% of wars
with guns off and 79% with guns on, against 70% in the simulator (76% in the engine
before this fix). Worth a look when the French side is next tuned: what drives French
Will below 35 more often in the engine (losses, futile attacks, Joffre's no-attack
penalty).
