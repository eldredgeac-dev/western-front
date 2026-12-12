# BALANCE-V3.md — balance of "The Great War" (V3, milestone G0)

Results from `tools/gwsim.py`, the simulator of docs/RULES-V3.md. It reads
`data/v3/` and plays the computer against the computer at Regular, each side picking one
of its three openings at random. Same seed, same wars.

    python3 tools/gwsim.py --games 1000 --seed 1     # the tables below
    python3 tools/gwsim.py --levels --games 300      # difficulty levels
    python3 tools/gwsim.py --trenches                # the dice table in RULES-V3.md §6.3
    python3 tools/gwsim.py --one 5                   # the story of one war

## The healthy ranges (docs/V3-DESIGN.md §11), two seeds of 1,000 wars
| Check | Range | Seed 1 | Seed 2 |
|---|---|---|---|
| Central Powers win | 35–55% | 44% | 46% |
| Entente win | 35–55% | 40% | 38% |
| Draws | 10–25% | 16% | 16% |
| Best opening's win rate | ≤ 60% | 52% (Straight at France) | 58% (Straight at France) |
| Fronts deciding ≥ 10% of wars | ≥ 3 | 3 (West, East, Middle East) | 3 |
| Russian revolution | 40–80% | 60% | 63% |
| US enters before 1918 | 40–80% | 50% | 47% |

**All pass.** (Rerun at G1, 12 December 2026, after the map added two neighbour pairs,
Berlin–Vienna and Silesia–East Prussia; see "The G1 map change" below.)

## Seed 1 in full

| Result | Share | Healthy range |
|---|---|---|
| Central Powers win | 44% | 35–55% |
| Entente win | 40% | 35–55% |
| Draw (negotiated peace) | 16% | 10–25% |

| How it ended | Wars |
|---|---|
| CP: Paris and another capital | 10% |
| CP: France and Russia out | 23% |
| CP: 7+ cities at the armistice | 10% |
| Entente: Berlin taken | 1% |
| Entente: Austria-Hungary and the Ottomans out | 6% |
| Entente: 5 or fewer cities at the armistice | 33% |
| Draw: 6 cities | 16% |

Average length: 13.6 of 14 turns. Wars that went the distance: 59%.

Victory cities held by the Central Powers at the armistice: 0: 1%, 1: 1%, 2: 6%, 3: 6%, 4: 7%, 5: 13%, 6: 16%, 7: 7%, 8: 2%, 9: 1%, 10: 0%

| Opening | Used in | Wins for its side | Draws | Healthy |
|---|---|---|---|---|
| Schlieffen: through Belgium (cp) | 327 | 48% | 13% | ≤60%: yes |
| Straight at France (cp) | 332 | 52% | 16% | ≤60%: yes |
| East first (cp) | 341 | 33% | 18% | ≤60%: yes |
| Offensive in the West (entente) | 339 | 44% | 16% | ≤60%: yes |
| The Russian steamroller (entente) | 329 | 47% | 14% | ≤60%: yes |
| Knock away the props (Gallipoli and the Balkans) (entente) | 332 | 29% | 17% | ≤60%: yes |

| Deciding front | Share of wars |
|---|---|
| West | 39% |
| East | 32% |
| Italy | 0% |
| Balkans | 0% |
| Middle East | 25% |
| Sea | 3% |

Fronts deciding at least 10% of wars: **3** (healthy: 3 or more).

| Event | How often it fired |
|---|---|
| Belgium invaded (Schlieffen through Belgium) | 33% |
| Ottoman Empire joins | 100% |
| Austria offers the Trentino | 41% |
| Italy joins (by Summer 1915) | 82% |
| Italy joins (at all) | 100% |
| Bulgaria joins | 97% |
| Salonika opens | 97% |
| Gallipoli landing | 75% |
| Constantinople taken by the Entente | 59% |
| Romania joins the Entente | 97% |
| Romania joins the Central Powers | 3% |
| Unrestricted U-boats | 95% |
| US enters before 1918 (healthy 40–80%) | 50% |
| US enters at all | 92% |
| Russian revolution, February (healthy 40–80%) | 60% |
| Russia leaves the war (October revolution or morale 0) | 90% |
| The Kaiser's battle | 62% |
| French mutinies | 7% |
| High Seas Fleet sorties (a Jutland) | 83% |
| Austria-Hungary collapses | 11% |
| Ottoman Empire collapses | 57% |
| France collapses | 30% |
| Italy collapses | 30% |
| Britain develops tanks | 100% |
| Germany gets stormtroopers | 100% |

| Victory city | Held by the Central Powers at the end |
|---|---|
| London | 0% |
| Paris | 28% |
| Verdun | 61% |
| Brussels | 21% |
| Berlin | 88% |
| Vienna | 89% |
| Rome | 14% |
| Petrograd | 37% |
| Warsaw | 84% |
| Belgrade | 86% |
| Constantinople | 50% |


## Difficulty levels (300 wars each; the other side at Regular)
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

## What the simulator can't tell us yet
- **Italy, the Balkans and the Sea almost never decide a war** (0–3% each). The three
  that do are the big ones. More variety there would come from G5's events and
  generals, or from making U-boats a real way to win.
- **Two openings are weaker:** East first (27–28%) and Knock away the props (28–31%).
  They pass the 60% check, but a good player may find them worse than the others. The
  real player will play them better or worse than the computer does.
- **Gallipoli succeeds too often for history:** the Entente hold Constantinople at the
  end of half the wars. Tune at G6 if it feels cheap.
- **French mutinies are rare** (7%) even at 4 pieces lost.
- **Generals (§13) aren't simulated.** Re-run when they're added (G5).
- **The computer is the same on both sides.** Real players will find better plans;
  Gate D's field notes will tell.
- **Engine and simulator parity** (§11, within 5 points) is checked from G4, once the
  JavaScript engine exists.
