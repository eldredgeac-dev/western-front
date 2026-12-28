# BALANCE-V3.md — balance of "The Great War" (V3, milestones G0–G6)

Results from `tools/gwsim.py`, the simulator of docs/RULES-V3.md. It reads
`data/v3/` and plays the computer against the computer at Regular, each side picking one
of its three openings at random. Same seed, same wars.

    python3 tools/gwsim.py --games 1000 --seed 1     # the tables below
    python3 tools/gwsim.py --levels --games 300 --jobs 4   # difficulty levels
    python3 tools/gwsim.py --trenches                # the dice table in RULES-V3.md §6.3
    python3 tools/gwsim.py --one 5                   # the story of one war

    node tools/gw-generals.mjs 600 1                 # each general switched off in turn

**Newest first: G6, then G5a, then G4; the tables after them are from G3a and earlier.**

## G6: the 7-city win and the final balance (28 December 2026)
**The rule** (RULES-V3.md §11.3): the war ends at once when the Central Powers hold 7 victory
cities at the end of a full turn. **On its own it broke the balance**, so G6 followed at once.

**Healthy ranges** (`gwsim.py`, 1,000 wars a seed; bold = out of range):
| Check (seed 1, seed 2) | Range | Before | The new rule alone | After G6 |
|---|---|---|---|---|
| Central Powers win | 35–55% | 51%, 54% | **58%**, **59%** | 43%, 44% |
| Entente win | 35–55% | **29%**, **29%** | **26%**, **27%** | 41%, 40% |
| Draws | 10–25% | 20%, 18% | 16%, 14% | 16%, 16% |
| Schlieffen wins | ≤ 60% | 56%, 59% | **73%**, **74%** | 56%, 55% |
| Straight at France wins | ≤ 60% | **67%**, **66%** | **68%**, **68%** | 49%, 51% |
| East first wins | ≤ 60% | 31%, 33% | 32%, 33% | 23%, 25% |
| Offensive in the West wins | ≤ 60% | 34%, 27% | 31%, 26% | 45%, 40% |
| Russian steamroller wins | ≤ 60% | 30%, 36% | 27%, 34% | 43%, 45% |
| Knock away the props wins | ≤ 60% | 24%, 24% | 21%, 21% | 35%, 34% |
| Fronts deciding ≥ 10% of wars | ≥ 3 | 3, 3 | 3, 3 | 3, 3 |
| Russian revolution | 40–80% | 65%, 66% | 46%, 48% | 57%, 55% |
| US enters before 1918 | 40–80% | 48%, 51% | **38%**, **38%** | 52%, 50% |

**All checks pass after G6, on both seeds.** In 2,000 wars through the game's own engine: Central
Powers 42%, Entente 41%, draws 17%; best opening Schlieffen, 54%.

**What changed, and why:**
1. **The computer Entente fight for the seventh city.** They used to play on calmly one turn
   from defeat. Now they throw everything at the likeliest city (RULES-V3.md §12). Worth 2–3 points.
2. **Serbia starts with 4 infantry, not 3; Austria-Hungary has 5 in Bosnia, not 4.** Belgrade fell
   in 93% of wars and was nearly a free city. One more Serbian took the Entente from 24% to 48%;
   the extra Austrian brought it back to 40%.
3. **Romania joins the Central Powers at 6 cities, not 7.** At 7 the war is over, so it could
   never happen (5–8% of wars before, 0% with the rule alone, 11–12% now).
4. **The level bonuses are −1, 0, 0, +2 PP** (were −2, 0, +2, +4). Even +1 PP a nation took the
   Central Powers from 45% to 76%, so Veteran gets no money and only plays bolder.

**Difficulty levels** (`gwsim.py --levels`, 300 wars each, the other side at Regular):
| Computer plays | Level | Before: wins / draws / loses | After: wins / draws / loses |
|---|---|---|---|
| Central Powers | Recruit | 20% / 19% / 61% | 22% / 16% / 61% |
| Central Powers | Regular | 53% / 20% / 27% | 46% / 18% / 36% |
| Central Powers | Veteran | 87% / 7% / 7% | 62% / 11% / 27% |
| Central Powers | Field Marshal | 97% / 1% / 2% | 93% / 4% / 4% |
| Entente | Recruit | 8% / 14% / 79% | 26% / 18% / 56% |
| Entente | Regular | 27% / 20% / 53% | 36% / 18% / 46% |
| Entente | Veteran | 64% / 17% / 19% | 43% / 18% / 39% |
| Entente | Field Marshal | 91% / 3% / 6% | 71% / 5% / 24% |

**Italy and the Balkans.** "Deciding front" adds up the land each side held over the whole war,
so small fronts can't win it: Italy and the Balkans are **still 0%** there. The simulator now also
asks which front the *last city to change hands* was on, in wars settled by counting cities
(about 78% of them):
| Front of the tipping city, share of all wars | Old rule and old start (seed 1) | After G6 (seeds 1, 2) |
|---|---|---|
| West | 8% | 12%, 15% |
| East | 20% | 21%, 22% |
| **Balkans** | **2%** | **25%, 22%** |
| **Italy** | 8% | 5%, 4% |
| Middle East | 13% | 15%, 14% |

So the Balkans now matter. Italy is still a side show.

**Engine against simulator** (`gw-par.mjs 4000 1`), before and after. The closer balance showed
an old difference: the engine placed new pieces in the order bought, the simulator one kind at a
time, so Austria's guns went to different places. The engine now does what the simulator does, and
both list pieces in the same order. Before that fix the check failed (5.5 points).
| Number (engine / gwsim) | Before | The new rule alone | After G6 |
|---|---|---|---|
| Central Powers win | 48% / 50% | 55% / 57% | 41% / 43% |
| Entente win | 33% / 31% | 30% / 28% | 43% / 40% |
| Draw | 20% / 19% | 15% / 15% | 16% / 17% |
| CP: Paris and another capital | 8% / 9% | 1% / 1% | 1% / 2% |
| CP: France and Russia out | 29% / 30% | 13% / 14% | 15% / 16% |
| CP: cities after a full turn | – | 39% / 40% | 22% / 23% |
| CP: cities at the armistice | 11% / 11% | 2% / 2% | 2% / 2% |
| Entente: Berlin taken | 0% / 0% | 0% / 0% | 1% / 1% |
| Entente: Austria-Hungary and the Ottomans out | 3% / 3% | 3% / 2% | 3% / 3% |
| Entente: cities at the armistice | 29% / 28% | 27% / 25% | 39% / 36% |
| Wars that went the distance | 59% / 58% | 44% / 42% | 57% / 55% |
| Belgium invaded | 33% / 33% | 33% / 33% | 33% / 33% |
| Austria offers the Trentino | 39% / 40% | 39% / 40% | 43% / 42% |
| Italy joins | 100% / 100% | 99% / 98% | 100% / 99% |
| Bulgaria joins | 98% / 98% | 97% / 97% | 98% / 97% |
| Salonika opens | 98% / 98% | 95% / 93% | 97% / 96% |
| Gallipoli landing | 61% / 63% | 59% / 59% | 59% / 58% |
| Romania joins the Entente | 95% / 93% | 94% / 92% | 86% / 85% |
| Romania joins the Central Powers | 5% / 7% | 0% / 0% | 11% / 12% |
| Unrestricted U-boats | 96% / 95% | 78% / 75% | 88% / 88% |
| US enters before 1918 | 50% / 49% | 39% / 38% | 50% / 48% |
| Russian revolution (February) | 64% / 64% | 49% / 46% | 55% / 54% |
| Russia leaves the war | 91% / 92% | 68% / 67% | 78% / 78% |
| The Kaiser's battle | 65% / 65% | 48% / 48% | 51% / 52% |
| French mutinies | 20% / 20% | 17% / 17% | 18% / 16% |
| Italy collapses | 17% / 15% | 10% / 9% | 8% / 9% |
| High Seas Fleet sorties | 85% / 84% | 78% / 76% | 81% / 82% |
| Austria-Hungary collapses | 5% / 4% | 5% / 4% | 5% / 4% |
| Ottoman Empire collapses | 42% / 41% | 33% / 32% | 41% / 40% |
| France collapses | 31% / 33% | 14% / 15% | 17% / 18% |
| Britain develops tanks | 99% / 99% | 92% / 90% | 96% / 96% |
| Germany gets stormtroopers | 100% / 100% | 85% / 82% | 93% / 92% |
| **Largest gap of all** | 2.1 points | 3.1 points | 3.8 points |


## G5a: the generals (23 December 2026)
The 15 cards of RULES-V3.md §13, in the engine, the simulator and the computer's play.

**As first approved they broke the balance:** the Central Powers won 69–71% and France
collapsed in 67% of wars. Two cards did it, and were softened:
| Card | Was | Now | Why |
|---|---|---|---|
| Falkenhayn | 3 French pieces lost in a turn | **8** | At 3 it cost France a morale every year |
| Liman von Sanders | warships don't fire | **they hit on 2, not 3** | Gallipoli landings fell from 65% of wars to 2% |

The computer also lands at a slightly lower chance than before (`landings` in ai.json: 25%
and 40%, not 30% and 50%). Without that the Entente win only about 19%.

**Healthy ranges** (`gwsim.py`, 1,000 wars a seed; G4 in brackets):
| Check | Range | Seed 1 | Seed 2 |
|---|---|---|---|
| Central Powers win | 35–55% | 51% (46%) | 54% (50%) |
| Entente win | 35–55% | **29%** (31%) | **29%** (29%) |
| Draws | 10–25% | 20% (23%) | 18% (21%) |
| Best opening's win rate | ≤ 60% | **67%** (61%) | **66%** (61%), both Straight at France |
| Fronts deciding ≥ 10% of wars | ≥ 3 | 3 | 3 |
| Russian revolution | 40–80% | 65% | 66% |
| US enters before 1918 | 40–80% | 48% | 51% |

**The same two checks fail as in G4, and the opening is 5–6 points worse.** No one card
causes it: taking away Falkenhayn, Conrad or Hindenburg moves it 2 points at most. Left for G6.

**What each card is worth** (`gw-generals.mjs`, engine, 600 wars each; a gap under about 4
points can be luck):
| Wars | CP win | Entente win | What else changes |
|---|---|---|---|
| All generals | 48% | 34% | |
| No generals | 47% | 35% | |
| Without Falkenhayn | 46% | 35% | France collapses 26%, not 29% |
| Without Haig (or French kept) | 50% | 32% | |
| Without Joffre | 48% | 33% | |
| Without Liman (or Enver kept) | 48% | 35% | Constantinople falls 45%, not 25% |
| Without Diaz (or Cadorna kept) | 47% | 35% | Italy collapses 41–43%, not 16% |
| Hindenburg refused (Falkenhayn kept) | 50% | 34% | France collapses 34%, not 29% |
| Any other card, or the other answer to a telegram | 46–49% | 33–36% | |

So no answer to a telegram takes a side past 60%.

**Difficulty levels** (300 wars each, the other side at Regular):
| Computer plays | Level | Computer wins | Draws | Computer loses |
|---|---|---|---|---|
| Central Powers | Recruit | 20% | 19% | 61% |
| Central Powers | Regular | 53% | 20% | 27% |
| Central Powers | Veteran | 87% | 7% | 7% |
| Central Powers | Field Marshal | 97% | 1% | 2% |
| Entente | Recruit | 8% | 14% | 79% |
| Entente | Regular | 27% | 20% | 53% |
| Entente | Veteran | 64% | 17% | 19% |
| Entente | Field Marshal | 91% | 3% | 6% |

**Engine against simulator:** `node tools/gw-par.mjs 4000 1`: passes, largest gap 2.1
points (Central Powers wins).

## G4: a stronger computer (23 December 2026)
No rule, piece, price or starting force changed, and no level's bonus PP changed. Only the
computer's play did (RULES-V3.md §12).

**What was wrong with it**, found by playing the new computer against the old one:
1. **It kept too many men at home.** Smaller garrisons were the biggest single gain.
2. **It stopped adding pieces to an attack at an 85% chance.** At 95% it loses fewer men.
3. **It ignored the creeping barrage** when working out its odds, and Germany researched
   it late. The battle board showed the player better odds than the computer saw.
4. **It kept garrisons on the war's very last move,** when nobody can attack afterwards.
5. **It bought the same mix** whether it was safe or being overrun.

**New against old, both at Regular** (1,000 wars each, `v3/js/engine`):
| Who plays | Central Powers win | Entente win | Draws |
|---|---|---|---|
| Old against old | 46% | 37% | 17% |
| **New** Central Powers, old Entente | **58%** | 27% | 16% |
| Old Central Powers, **new** Entente | 32% | **46%** | 23% |

Regular keeps nearly the old garrisons on purpose: with the smallest ones the Central
Powers won 64% of wars and only 6% were draws. The boldness is saved for the higher levels
('caution' in ai.json).

**Healthy ranges, new against new** (`gwsim.py`, 1,000 wars a seed):
| Check | Range | Seed 1 | Seed 2 |
|---|---|---|---|
| Central Powers win | 35–55% | 46% | 50% |
| Entente win | 35–55% | **31%** | **29%** |
| Draws | 10–25% | 23% | 21% |
| Best opening's win rate | ≤ 60% | **61%** (Straight at France) | **61%** (Schlieffen) |
| Fronts deciding ≥ 10% of wars | ≥ 3 | 3 | 3 |
| Russian revolution | 40–80% | 62% | 63% |
| US enters before 1918 | 40–80% | 48% | 52% |

**Two checks fail:** the Entente win a few points too few (they were 35% and 32% before
G4), and the best opening is a point over the line. Not retuned: Alex decided on 20
December 2026 to leave the balance for G6.

**Difficulty levels** (300 wars each, `gwsim.py --levels`; the other side at Regular):
| Computer plays | Level | Computer wins | Draws | Computer loses |
|---|---|---|---|---|
| Central Powers | Recruit | 18% | 19% | 63% |
| Central Powers | Regular | 49% | 23% | 28% |
| Central Powers | Veteran | 84% | 9% | 8% |
| Central Powers | Field Marshal | 95% | 2% | 3% |
| Entente | Recruit | 13% | 14% | 73% |
| Entente | Regular | 28% | 23% | 49% |
| Entente | Veteran | 70% | 14% | 16% |
| Entente | Field Marshal | 88% | 3% | 9% |

Veteran as the Central Powers is a big step up from Regular. Real play will tell (G6).

**Engine against simulator:** `node tools/gw-par.mjs 4000 1` passes, largest gap 3.2
points (Entente wins).

## Before G4 (G3a): the healthy ranges (docs/V3-DESIGN.md §11), two seeds of 1,000 wars
| Check | Range | Seed 1 | Seed 2 |
|---|---|---|---|
| Central Powers win | 35–55% | 44% | 49% |
| Entente win | 35–55% | 35% | **32%** |
| Draws | 10–25% | 21% | 19% |
| Best opening's win rate | ≤ 60% | 56% (Straight at France) | 59% (Straight at France) |
| Fronts deciding ≥ 10% of wars | ≥ 3 | 3 (West, East, Middle East) | 3 |
| Russian revolution | 40–80% | 59% | 63% |
| US enters before 1918 | 40–80% | 51% | 49% |

**One check fails: the Entente win 32% on seed 2** (35% on seed 1). This is the rerun at
G3a (18 December 2026), after United States pieces were limited to London, Picardy and
Marseille. Even before that change the Entente were at the edge: 34% on seed 2 over
4,000 wars. See "G3a: the US ports" below. Nothing has been retuned yet; that's Alex's
call.

## Seed 1 in full

| Result | Share | Healthy range |
|---|---|---|
| Central Powers win | 44% | 35–55% |
| Entente win | 35% | 35–55% |
| Draw (negotiated peace) | 21% | 10–25% |

| How it ended | Wars |
|---|---|
| CP: Paris and another capital | 11% |
| CP: France and Russia out | 26% |
| CP: 7+ cities at the armistice | 7% |
| Entente: Berlin taken | 1% |
| Entente: Austria-Hungary and the Ottomans out | 1% |
| Entente: 5 or fewer cities at the armistice | 34% |
| Draw: 6 cities | 21% |

Average length: 13.6 of 14 turns. Wars that went the distance: 61%.

Victory cities held by the Central Powers at the armistice: 1: 0%, 2: 3%, 3: 4%, 4: 8%, 5: 18%, 6: 21%, 7: 6%, 8: 1%, 9: 0%

| Opening | Used in | Wins for its side | Draws | Healthy |
|---|---|---|---|---|
| Schlieffen: through Belgium (cp) | 327 | 43% | 23% | ≤60%: yes |
| Straight at France (cp) | 332 | 56% | 14% | ≤60%: yes |
| East first (cp) | 341 | 33% | 24% | ≤60%: yes |
| Offensive in the West (entente) | 339 | 41% | 19% | ≤60%: yes |
| The Russian steamroller (entente) | 329 | 37% | 21% | ≤60%: yes |
| Knock away the props (Gallipoli and the Balkans) (entente) | 332 | 28% | 22% | ≤60%: yes |

| Deciding front | Share of wars |
|---|---|
| West | 40% |
| East | 37% |
| Italy | 0% |
| Balkans | 0% |
| Middle East | 22% |
| Sea | 2% |

Fronts deciding at least 10% of wars: **3** (healthy: 3 or more).

| Event | How often it fired |
|---|---|
| Belgium invaded (Schlieffen through Belgium) | 33% |
| Ottoman Empire joins | 100% |
| Austria offers the Trentino | 40% |
| Italy joins (by Summer 1915) | 81% |
| Italy joins (at all) | 100% |
| Bulgaria joins | 97% |
| Salonika opens | 97% |
| Gallipoli landing | 72% |
| Constantinople taken by the Entente | 58% |
| Romania joins the Entente | 96% |
| Romania joins the Central Powers | 4% |
| Unrestricted U-boats | 96% |
| US enters before 1918 (healthy 40–80%) | 51% |
| US enters at all | 93% |
| Russian revolution, February (healthy 40–80%) | 59% |
| Russia leaves the war (October revolution or morale 0) | 90% |
| The Kaiser's battle | 64% |
| French mutinies | 7% |
| High Seas Fleet sorties (a Jutland) | 84% |
| Austria-Hungary collapses | 2% |
| Ottoman Empire collapses | 57% |
| France collapses | 29% |
| Italy collapses | 27% |
| Britain develops tanks | 99% |
| Germany gets stormtroopers | 100% |

| Victory city | Held by the Central Powers at the end |
|---|---|
| London | 0% |
| Paris | 28% |
| Verdun | 63% |
| Brussels | 20% |
| Berlin | 94% |
| Vienna | 98% |
| Rome | 11% |
| Petrograd | 39% |
| Warsaw | 88% |
| Belgrade | 95% |
| Constantinople | 57% |

## Difficulty levels before G4 (300 wars each; the other side at Regular)
| Computer plays | Level | Computer wins | Draws | Computer loses |
|---|---|---|---|---|
| Central Powers | Recruit | 14% | 9% | 77% |
| Central Powers | Regular | 39% | 17% | 44% |
| Central Powers | Veteran | 66% | 11% | 23% |
| Central Powers | Field Marshal | 84% | 4% | 12% |
| Entente | Recruit | 16% | 8% | 76% |
| Entente | Regular | 44% | 17% | 39% |
| Entente | Veteran | 78% | 9% | 13% |
| Entente | Field Marshal | 93% | 2% | 5% |

The computer's bonus PP does most of the work: Veteran and Field Marshal may be too hard
for a first game. Tune at G6 with real play.

## How it got here
1. **The design's numbers lost every war for the Central Powers** (0 of 300): the Entente
   had more pieces (46 to 34) and more PP (32 to 21), and Berlin fell in most wars.
2. **The computer was fixed first:** it now keeps garrisons by the biggest neighbouring
   threat, never leaves a capital empty, counts enemy transports as a threat to the
   coast, fills its worst gaps when placing, and prizes retaking its own land. Its
   battle odds match a dice simulation within 1–7 points.
3. **Then the Central Powers got 13 more infantry and 6 more PP** (Germany 15,
   Austria-Hungary 11).
4. **"Straight at France" won 75%** because Germany could attack Verdun from the
   Rhineland. Removing that border (France and Germany meet only in Alsace) and making
   Verdun a fortress fixed it; letting Britain mobilise in August under that choice
   brought it from 73% to about 50%.
5. **Constantinople fell in 4 wars in 5**, mostly walked into when the Ottomans emptied
   it. Capitals now keep a garrison, and landings are harder (no artillery support
   ashore on the first turn; dreadnoughts bombard once).
6. **Only 2 fronts decided wars.** A nation knocked out of the war now counts for the
   front where it fell (40 points), so a collapse of the Ottomans counts for the Middle
   East.
7. **The armistice draw band was too wide** (24% draws at 6–7 cities): the Central
   Powers now win at 7.
8. **Final trims:** France +1 infantry at Verdun; Germany −1 in the Rhineland; the
   "East first" and Gallipoli openings spread their effort more; the Russian revolution
   uses the design's trigger exactly (an extra morale trigger I tried put it at 80%).

## Decisions approved at Gate A (12 December 2026)
These fill gaps the design left open, or change a design number. Each is marked (new) or
[tuned] in RULES-V3.md.

1. **More Central Powers.** The design's 21 PP and starting forces lost every simulated
   war. Germany is now 15 PP (Berlin 6, Rhineland 5) and Austria-Hungary 11 (Vienna 4,
   Hungary 3), with 13 more infantry between them (Germany 9, Austria-Hungary 4). France
   gets 1 more at Verdun. The Entente keep 32 PP.
2. **No Lorraine–Rhineland border.** France and Germany meet only in Alsace-Lorraine, so
   "Straight at France" really is the narrow, weaker attack the design describes, and
   Belgium is the way round. (With the border, Straight won 75% of its wars.)
3. **Fortresses:** Verdun and Constantinople are dug in from the start.
4. **Landings are hard:** on the landing turn the guns don't support or cut wire, but
   dreadnoughts offshore fire once on 3. (Without it, Gallipoli succeeded in 4 wars in 5.)
5. **The Channel crossing:** London–Picardy is an ordinary move while no German
   dreadnought is in the Channel.
6. **Britain mobilises in August** after "Straight at France": it buys and moves, but
   doesn't attack until Autumn.
7. **Armistice: 7 cities is a Central Powers win** (design: 8); 6 a draw; 5 or fewer an
   Entente win.
8. **French mutinies after 4 pieces lost attacking** (design: 6, which almost never
   happens with one round a turn).
9. **Salonika (Autumn 1915) and Greece joining (Summer 1917)** were added, since Greece
    is on the map with no rule.
10. **Capital held = income halved.**
11. **A nation that joins gets one turn's income at once.**
12. **Bulgaria's condition** made exact: the Central Powers hold Bosnia, Hungary and
    Constantinople.
13. **Romania** joins the Central Powers only if they hold 7+ victory cities.

## The G1 map change (12 December 2026)
Drawing the real 1914 borders (milestone G1) showed two borders that map.json had
missed: **Berlin–Vienna** (Saxony and Bavaria touch Austria) and **Silesia–East Prussia**
(through Posen and West Prussia). Alex approved adding both. The rerun above is with them.

| Check | Seed 1 before → after | Seed 2 before → after |
|---|---|---|
| Central Powers win | 41% → 44% | 45% → 46% |
| Entente win | 41% → 40% | 38% → 38% |
| Draws | 17% → 16% | 17% → 16% |
| Best opening | 50% → 52% | 57% → 58% |
| Russian revolution | 59% → 60% | 62% → 63% |
| US before 1918 | 51% → 50% | 50% → 47% |

The Central Powers gain a little (Germany can shift troops east and south by one more
road). Everything stays inside the healthy ranges, so no numbers were changed. The
difficulty-level table further up is from G0 and wasn't rerun.

## G2: the engine, and three simulator fixes (12 December 2026)
Milestone G2 built the game engine (`v3/js/engine/`) from RULES-V3.md. Its computer
player plays the same way as the simulator's, through the engine's own rules, so the
two can be compared (V3-DESIGN.md §11, "within 5 points"):

    node tools/gw-par.mjs 4000 1      # engine against gwsim.py, 4,000 wars each

Comparing them found three places where **the simulator didn't follow RULES-V3.md**
(the engine did). The simulator now matches the rules:

1. **Morale for a lost capital (§11.1).** The rule is "−3 when it loses *its* capital".
   The simulator took 3 for losing *any* capital (Austria-Hungary losing Belgrade or
   even Bucharest, which isn't a victory city). Now: −3 for its own capital, −2 for a
   victory city it held.
2. **Battles after all the attack moves (§6.2).** The simulator fought sea battles
   before the land attack moves, so a Mediterranean battle could clear the way for a
   landing in the same turn. Now sea battles are fought in the battles step, after
   every attack move (landings included), then the land battles.
3. **The creeping barrage is per nation (§8, "your artillery").** The simulator gave it
   to every gun in an attack once any nation in the attack had it.

Also: France and Russia leaving the war on heavy losses at the end of a turn now ends
the war at once (§11.2), as in the engine; before, a collapse in the very last turn
counted only at the armistice.

| Check | Seed 1 before → after | Seed 2 before → after |
|---|---|---|
| Central Powers win | 44% → 45% | 46% → 48% |
| Entente win | 40% → 36% | 38% → 35% |
| Draws | 16% → 18% | 16% → 17% |
| Best opening | 52% → 56% | 58% → 58% |
| Russian revolution | 60% → 58% | 63% → 64% |
| US before 1918 | 50% → 51% | 47% → 49% |

Everything stays inside the healthy ranges, so **no tuned number was changed**. The
Entente are now at the bottom edge (35–36%). If you want more room: Austria-Hungary's
starting morale 6 → 5 gives Entente 38% and 37% (Central Powers 44% and 48%), all checks
passing. Not applied; it's your call.

### Engine against simulator (4,000 wars each, Regular, computer v computer)
| Number | Seed 1: engine / gwsim | Seed 2: engine / gwsim |
|---|---|---|
| Central Powers win | 46% / 46% | 45% / 47% |
| Entente win | 37% / 36% | 37% / 34% |
| Draw | 17% / 18% | 18% / 19% |
| Russian revolution | 60% / 59% | 59% / 61% |
| US before 1918 | 51% / 50% | 49% / 50% |
| Largest gap of all 30 numbers | 2.0 points | 2.4 points |

All 30 numbers (results, how wars ended, every event) agree within 5 points on both
seeds. With only 1,000 wars a number can be 5 points apart by the dice alone, so use
4,000 (about 2½ minutes on 4 cores).

## G3a: the US ports (18 December 2026)
At the G3 plan Alex decided that United States pieces arrive **only at London, Picardy and
Marseille**, not at Alexandria (RULES-V3.md §6.2, §14; `arrivesAt` in nations.json).
The simulator and the engine both follow it, and `node tools/gw-par.mjs 4000` still
passes (all 30 numbers within 1.8 points on seed 1 and 2.0 on seed 2).

It costs the Entente a little: Americans can no longer land in Egypt for the Middle East.
4,000 wars a seed:

| Check | Seed 1 before → after | Seed 2 before → after |
|---|---|---|
| Central Powers win | 46% → 46% | 47% → 47% |
| Entente win | 36% → 35% | 34% → **32%** |
| Draws | 18% → 19% | 19% → 20% |
| Russian revolution | 59% → 59% | 61% → 61% |
| US before 1918 | 50% → 50% | 50% → 50% |

With Austria-Hungary's starting morale at 5 instead of 6 (Alex chose to keep 6), the
Entente would win 36% and 34%: still at the edge, so that alone isn't the fix.
**Not retuned.** Options for Alex, to test in the simulator before choosing:
the Entente's starting treasuries or Russia's income a little higher, or the armistice
line for an Entente win at 6 cities instead of 5. The final balance pass is G6.

## What the simulator can't tell us yet
- **Italy, the Balkans and the Sea almost never decide a war** (0–3% each; since G6 the Balkans often tip one, see "G6"). The three
  that do are the big ones. More variety there would come from G5's events and
  generals, or from making U-boats a real way to win.
- **Two openings are weaker:** East first (27–28%) and Knock away the props (28–31%).
  They pass the 60% check, but a good player may find them worse than the others. The
  real player will play them better or worse than the computer does.
- **Gallipoli succeeds too often for history:** the Entente hold Constantinople at the
  end of half the wars. Tune at G6 if it feels cheap.
- **French mutinies are rare** (7%) even at 4 pieces lost.
- **The computer is the same on both sides.** Real players will find better plans;
  Gate D's field notes will tell.
- **Engine and simulator parity** (§11, within 5 points) is checked by
  `node tools/gw-par.mjs` since G2. Re-run it after any rule change.
