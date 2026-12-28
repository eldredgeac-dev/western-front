# V3-DESIGN.md — "The Great War": a redesign along the lines of Axis & Allies

Written 11 December 2026, after Alex's first full playtest of Version 12.5.

**For Claude Code:** this document **replaces the direction** of V2-PLAN.md. Read it whole,
together with CLAUDE.md and STYLE.md. Build it milestone by milestone (§12), and stop at
every gate. Version 12.5 (Western Front) stays live and playable until V3 is ready.

---

## 1. Why we're redesigning

**Alex's playtest of Version 12.5:**
- "Too bland."
- "You don't understand what is happening and where the game trends."
- "Pieces are too hard to move."
- "The board is too big for the phone."
- "Not enough choices and strategy; every game feels the same."
- "It does not feel like the Axis & Allies game I was describing."

**The diagnosis:**
1. **We simulated the real Western Front faithfully, and the real Western Front was a
   stalemate.** The balance checks even required that the line hardly moved. The result
   was a game where most turns offer one choice: which small box to attack.
2. **Axis & Allies gets its choices from breadth, not detail.** It has a few big
   territories across many fronts. Every turn you choose **where to spend** (which
   front, which unit types) and **where to push**, and each unit type has an obvious job.
3. **Our economy, research and Will systems were real but hidden.** They worked behind
   the scenes, so they never felt like decisions.
4. **72 small territories on a phone** meant zooming, panning and tiny tap targets.

**Alex's answers to the redesign questions** (11 December 2026):

| Question | Answer |
|---|---|
| Scope | **All of Europe**: Western, Eastern, Italian, Balkan and Ottoman fronts, plus the sea |
| Combat | **Axis & Allies dice**: every piece rolls its own die |
| Length | **About 1 hour** per war (14 turns) |
| Choices that matter most | **Which front to push, buying units, tech and events** (generals and politics are lighter) |

## 2. Design pillars (check every feature against these)
1. **Every turn, three real decisions:** what to buy, where to attack, and what to
   research or how to answer an event.
2. **You always know why.**
   - Before a battle, the odds and the dice are shown.
   - After it, the result is shown die by die.
   - Income, the fronts and the score are always on screen in plain words.
3. **No two wars alike.** Some events happen at random times, others are choices
   (Belgium, U-boats, Gallipoli), and opening strategies differ (Schlieffen, or
   East-first).
4. **It plays well on a folded phone.**
   - About 34 territories, each big enough to tap.
   - Tap a territory, then tap where to send its pieces: no dragging.
   - A stack shows one chip per unit type with a count, not a pile of counters.
5. **WWI, not WWII.** Attacking dug-in troops without artillery is costly. Battles can
   last several turns (Verdun, the Somme). Tanks, gas and aircraft change the war as they
   arrive.

## 3. What carries over from Version 12.5, and what's new
| Keep (reuse the code) | Rebuild | New |
|---|---|---|
| Art direction (STYLE.md), fonts, sounds | The map (a new map of Europe) | Unit types with dice |
| Newspapers, telegrams, Real Voices, the Butcher's Bill | Engine: move, combat, income | Buy phase |
| Report card, field notes, Copy for Claude, bug bundle | Computer opponent | Battles that run over several turns |
| Seeded random numbers, saves and versioning, tests, `ui_playthrough.py` | Simulator (the same idea, new rules) | Battle board with dice |
| Commander cards (lighter: §8.3) | | Fronts bar and turn report |
| HISTORY.md research | | Event choices |

**How to build alongside the current game:** the new game lives in **`/v3/`** (its own
`index.html` and `js/` tree), sharing `css/`, `fonts/`, `sounds/` and the reusable UI
modules by import. The live URL keeps serving Version 12.5 until Gate F. At Gate F, the
root URL switches to V3, and the old game moves to `/classic/`.

---

## 4. The map: about 34 land territories and 5 sea zones
Every territory has a name, an owner, an **income** in production points (PP), and up
to 3 flags: **capital**, **victory city (VC)** and **port**. These are **starting values
for the simulator to tune** (§11).

| Nation | Territories (PP) | Total PP |
|---|---|---|
| **Britain** | London ★ capital, VC, port (8) | 8 (+2 from Egypt) |
| **France** | Paris ★ capital, VC (3) · Picardy and Flanders, port (2) · Champagne (1) · Lorraine and Verdun, VC Verdun (1) · Burgundy and the Rhône, port Marseille (2) | 9 |
| **Belgium** *(neutral at start)* | Belgium, VC Brussels (2) | 2 |
| **Germany** | Berlin ★ capital, VC, port Kiel (4) · Rhineland and Ruhr (4) · Alsace-Lorraine (1) · Silesia (2) · East Prussia, port (1) | 12 |
| **Austria-Hungary** | Vienna ★ capital, VC (3) · Bohemia (2) · Hungary (2) · Galicia (1) · Tyrol and Trieste, port (1) · Bosnia (0) | 9 |
| **Italy** *(neutral at start)* | Rome ★ capital, VC (2) · Venetia and Lombardy (2) | 4 |
| **Russia** | Petrograd ★ capital, VC, port (3) · Moscow (3) · Russian Poland, VC Warsaw (2) · Baltic and Courland (1) · Ukraine (2) · Caucasus (1) | 12 |
| **Serbia** | Serbia, VC Belgrade (1) | 1 |
| **Balkan neutrals** | Bulgaria (1), Romania (2), Greece, port (1) | — |
| **Ottoman Empire** *(neutral at start)* | Constantinople ★ capital, VC, port (2) · Anatolia (1) · Syria and Palestine (1) | 4 |
| **British Egypt** | Egypt and Suez, port (2) | (counted in Britain's 10) |
| **United States** *(enters later)* | No territory on the board. 10 PP a turn, and its units arrive at a French or British port. | 10 |

- **Sea zones:** North Sea, the Channel and Atlantic approaches, the Baltic, the
  Mediterranean, and the Black Sea.
- **Impassable:** Switzerland, the Netherlands and Spain (neutral, never entered).
- **Starting balance of income:**
  - **Entente:** 32 (Britain with Egypt 10, France 9, Russia 12, and Serbia 1 on the
    same side).
  - **Central Powers:** 21 (Germany 12, Austria-Hungary 9), plus Ottoman 4 once it joins.
  - This mirrors history: the Central Powers have to win early, or win at sea.
- **Map art:** a new SVG of Europe in the existing style. Territories are real
  shapes, not boxes.
  - The whole map fits a folded phone (390 px) at "fit" zoom.
  - The smallest tappable territory is at least 44 × 44 px at fit zoom. Merge
    territories rather than break this.
  - Ten named "battlefields" are drawn as labels inside territories (Ypres, the Somme,
    Verdun, Tannenberg, Gallipoli, Isonzo, Caporetto…) so the history shows. They aren't
    separate spaces.

## 5. Units (every piece rolls one six-sided die; it hits on its number or lower)
| Unit | Cost (PP) | Attack | Defence | Move | Available | Its job |
|---|---|---|---|---|---|---|
| Infantry | 3 | 1 | 2 | 1 | Start | Holds the line. Cheap. |
| Artillery | 4 | 2 | 2 | 1 | Start | **Supports:** each artillery piece raises 1 attacking infantry to attack 2. Cancels "dug in" (§6.3). |
| Cavalry | 3 | 2 | 1 | 2 | Start; useless against dug-in troops (attack 1) | Mobile in 1914, the East, and the Middle East |
| Tank | 6 | 3 | 2 | 2 | Research (§8.1) | Ignores "dug in"; breakthroughs |
| Aircraft | 6 | 1 | 1 | 3 | Research | **Spotting:** while you have more aircraft in a battle than the enemy, your artillery hits on 3 |
| Dreadnought | 14 | 3 | 3 | 2 (sea) | Start | Controls a sea zone; takes 2 hits |
| U-boat | 6 | 2 | 1 | 2 (sea) | Start (Germany only) | Raids: each U-boat in the Channel and Atlantic approaches at the end of the turn costs Britain 1 PP |
| Transport | 5 | 0 | 0 | 2 (sea) | Start | Carries 2 land units (Gallipoli, the BEF, the Americans) |

- **Rule of thumb, shown in the buy screen:** "Infantry hold. Artillery attack. Tanks
  break through."
- **Recommended limits** (to keep it simple):
  - at most 6 unit types on the buy screen at once;
  - aircraft and tanks appear only after they're researched.

## 6. The turn
### 6.1 Calendar: 14 turns, about 4 minutes each per side
| Year | Turns |
|---|---|
| 1914 | August (the opening), Autumn |
| 1915–1918 | Spring, Summer, Autumn (winter is quiet and skipped; the newspaper covers it) |

- The war ends after Autumn 1918 (11 November), or earlier by sudden death (§9).
- Each turn, the **Central Powers move first, then the Entente.** In a one-player game,
  the computer plays the other side.
- All nations of one side move together in one turn, but each keeps **its own
  treasury**. Russian money buys Russian units, placed in Russian territory.

### 6.2 Phases (the A&A order, simplified)
1. **Turn report** (one screen, 3–5 lines): what changed, the income of each nation, and
   any event or telegram. The newspaper comes between years, not every turn.
2. **Research** (§8.1): fund one project per nation, or none.
3. **Buy:** a shopping list per nation, with "Suggested buy" on Recruit.
4. **Attack moves:** tap a territory, choose its units with +/− steppers, then tap a
   highlighted target.
5. **Battles:** fight every battle on the battle board (§7), one round each.
6. **Other moves:** move units that didn't attack. Rail movement: within your own
   connected territory, a unit can move any distance once per turn, up to 4 units per
   nation.
7. **Place:** new units go into home territories that have income (and ports for ships).
8. **Income:** collect PP. Apply the blockade and U-boat raids (§8.4).

### 6.3 Trenches: what makes it WWI
- **Dug in:** a territory whose defenders held it through the previous turn is
  **dug in**. Its defending infantry hit on **3 instead of 2**.
- **Breaking trenches:**
  - Each attacking artillery piece cancels "dug in" for one defending infantry.
  - **Tanks** and **gas** (the turn it's researched) ignore it.
- **What this does, checked with a quick simulation of the dice:**

| Attack against 4 dug-in infantry | Over 1 turn (1 round) | Over 3 turns |
|---|---|---|
| 6 infantry + 2 artillery (26 PP) | Each side loses about 2; captured 11% of the time | Attacker loses 3.4, defender 3.7; captured **78%** |
| 8 infantry, no artillery (24 PP) | | Attacker loses 4.2, defender 2.8; captured only **38%** |
| 4 infantry + 2 artillery + 2 tanks (36 PP) | | Captured **95%** |

  That's the lesson WWI taught: infantry alone bleed, guns grind, and tanks break through.

### 6.4 Battles that last several turns
- **Each battle is fought for one round per turn.** If both sides survive, the
  territory is **contested**: the units stay, and a burning-front marker is shown.
- **Next turn, both sides choose:**
  - reinforce;
  - keep attacking;
  - **withdraw** to an adjacent friendly territory.
- **While contested:** neither side collects the territory's income, and no unit moves
  through it.
- **History:** contested battles get historical names in the newspaper when they match.
  "THE BATTLE OF VERDUN, MONTH 3" makes the history visible in the result of your own
  choices.

## 7. The battle board (the "you always know why" screen)
- **Before the attack is confirmed:**
  - each side's units are shown, with the number each type hits on;
  - the expected hits per side;
  - the chance of taking the territory this turn and within 3 turns;
  - any modifiers in plain words, for example "Dug in: their infantry hit on 3. Your 2
    artillery cancel it for 2 of them."
- **The roll:** dice roll per unit type (an animated row of dice; tap to skip). Hits are
  shown, and the losing player chooses casualties, with **cheapest first** as the
  default (one tap: "Take losses").
- **Result line:** "You lost 2 infantry; they lost 3. The battle goes on" (or "Belgium
  falls").

## 8. The strategic layer: tech, events, generals and the economy
### 8.1 Research: one project per nation, every turn it's funded
| Project | Cost per turn × turns | Who | Effect |
|---|---|---|---|
| Poison gas | 3 × 2 | Any | For one turn after it arrives, one of your attacks ignores "dug in" (once a year) |
| Aircraft | 3 × 2 | Any | Unlocks the Aircraft unit |
| Tanks | 4 × 3 | Britain or France first; Germany pays +1 a turn | Unlocks the Tank unit |
| Creeping barrage | 3 × 2 | Any | Your artillery hits on 3 when attacking |
| Stormtroopers | 4 × 2 | Germany | Once per turn, one attack treats its infantry as hitting on 2 |
| Convoys | 3 × 2 | Britain | U-boat raids cost half |
| Unrestricted U-boats | — | Germany (event choice, §8.2) | |

The research screen shows progress bars, with the historical year beside each one
("historically: tanks 1916").

### 8.2 Events (some at a random time within a window, some as choices)
| Event | When | What happens |
|---|---|---|
| **The Schlieffen choice** | August 1914 (Germany) | **Through Belgium:** Britain joins at once, and Germany fights the Belgians. **Straight at France:** Britain joins in Autumn 1914. Germany's starting attack is weaker, but there is no Belgian resistance. |
| Ottoman Empire joins | Autumn 1914 | Ottoman units and income; Russia loses the Black Sea. |
| Italy joins | Spring–Summer 1915 | Joins the Entente; Austria opens the Isonzo front. **Choice for Austria:** concede the Trentino (−1 PP) for a 50% chance Italy stays out a year. |
| Bulgaria joins | Autumn 1915 | Joins the Central Powers if they hold Serbia's borders; otherwise it waits. |
| **Gallipoli** | From Spring 1915 (Entente) | A landing from transports at Constantinople. Success opens the Black Sea and supplies Russia (+2 PP a turn). |
| Romania joins | Summer 1916 | Joins whichever side looks stronger on the score. |
| **Unrestricted U-boats** | From Spring 1917 (Germany chooses) | U-boat raids double, and the **US joins 2 turns later**. If never chosen, the US joins in Autumn 1918 anyway. |
| Russian revolution | From Spring 1917 | If Russia holds 3 or fewer of its 6 territories, or its income is below 7. **February:** −3 PP. **October:** Russia leaves the war, and the Central Powers take Russian Poland, the Baltic and Ukraine. |
| French mutinies | After any turn in which France lost 6+ units attacking, from 1916 | France can't attack next turn. |
| The Kaiser's battle | Spring 1918 | If Russia is out: Germany gets one free attack bonus (stormtroopers) on the Western Front, and +4 PP of troops moved from the East. |

Each event is a telegram with its choice, and a newspaper headline at the end of the
year.

### 8.3 Generals (lighter than in Version 12.5)
- Each major nation has 2–3 commander cards, each with one clear effect. Examples:
  - **Hindenburg and Ludendorff:** +1 rail move in the East.
  - **Pétain:** French infantry defend at 3 everywhere in France.
  - **Haig:** British attacks may continue an extra round, which costs Will.
  - **Brusilov:** one Russian attack per year ignores "dug in".
- **Appointing:** a telegram at historical moments; you pick one or keep the current
  general.
- Reuse the existing cards' art and history text.

### 8.4 Economy, blockade and war-weariness
- **The blockade:** while the Entente controls the North Sea, Germany and Austria-Hungary
  lose 1 PP each per turn from 1915 and 2 each from 1917. It's shown in the income line.
- **U-boat raids** are shown the same way.
- **War-weariness** (a simple version of Will): each major nation has a morale track,
  0–10. It drops when a VC is lost, after heavy losses (6 or more units in a turn), and
  from Autumn 1917 onwards each turn. At 0, the nation sues for peace and leaves. Show it
  as a small bar per nation in the fronts bar.

## 9. Winning
- **Sudden death:**
  - The Central Powers win if they hold Paris and one other Entente capital at the end
    of any Entente turn, or if France and Russia have both left the war.
  - The Entente win if they hold Berlin, or if Austria-Hungary and the Ottoman Empire
    have both left the war.
- **At the armistice (after Autumn 1918):** count the victory cities the Central Powers
  hold. There are 11 (London, Paris, Verdun, Brussels, Berlin, Vienna, Rome, Petrograd,
  Warsaw, Belgrade, Constantinople), and the Central Powers start with 2–3.
  - **8 or more:** the Central Powers win.
  - **5 or fewer:** the Entente win.
  - **6–7:** a negotiated peace.

  The simulator tunes these thresholds.
- **A check against history:** in November 1918 the Central Powers still held about 6
  VCs, but Bulgaria, the Ottoman Empire and Austria-Hungary had collapsed. So history
  ends as an Entente win through the sudden-death rule (§8.4 war-weariness), not
  through the VC count.
- **The report card:** reuse the current one (the Butcher's Bill, history comparisons,
  cities against history) with new numbers.

## 10. Phone UI (folded, 390 × 844, first)
- **Top bar (one line):** turn and side (for example "Spring 1916 · Entente") | **the
  PP of the current nation** | Commit.
- **Fronts bar:** a row of chips (West · East · Italy · Balkans · Middle East · Sea).
  Each shows a coloured dot if a battle is ongoing there, and tapping one zooms to that
  front. This replaces the barometer as the main "where are things going" signal.
- **Score chip:** "Victory cities: Central Powers 5 · they need 8 to win; 5 or fewer is an Entente win". Tap for detail.
- **Map:** at least 70% of the screen. The bottom sheet opens only when you tap
  something.
- **Stacks:** one chip per unit type (for example "Inf ×5", "Art ×2"), in national
  colour, with a small icon.
- **Moving:**
  1. Tap the territory: a sheet lists its units with steppers.
  2. Valid targets glow.
  3. Tap a target: an arrow is drawn, and Undo is available.
- **Buy screen:** a card per unit, with cost, attack, defence and a one-line job. A
  running total. "Suggested" on Recruit and Regular.
- **Advisor (Recruit and Regular):** a one-line tip each phase, for example "Your
  attack at Verdun has 2 artillery for 6 infantry: add 2 more to cancel their trenches."
- **Unfolded (760 px):** the map, with a side panel for the sheet.

## 11. Computer opponent and balance
- **The computer opponent** is rule-based, like the current one:
  - **Buy:** a fixed mix per nation, adjusted towards the front under most pressure.
  - **Attack:** scored by expected losses on each side, the value of the target and the
    chance of taking it, using the same odds as the battle board.
  - **Events:** chooses with a simple score.
  - **Difficulty** (Recruit, Regular, Veteran, Field Marshal) changes the computer's
    bonus PP (−2, 0, +2, +4 per turn per major nation; −1, 0, 0, +2 since G6) and how carefully it attacks.
- **New simulator `tools/gwsim.py`:** reads the same data JSON as the game, plays
  computer against computer, and reports:
  - win, draw and loss per side;
  - average turns;
  - **how often each event fired** and the **share of wars decided on each front**;
  - VCs at the armistice.
- **Healthy ranges:**
  - each side wins 35–55% at Regular;
  - draws 10–25%;
  - **variety:** no single opening wins more than 60% of the wars it's used in;
  - **at least 3 fronts decide at least 10% of wars each**;
  - the Russian revolution happens in 40–80% of wars;
  - the US enters before 1918 in 40–80% of wars.
- The engine and the simulator must agree within 5 points (a `js-par` style check), as
  now.

## 12. Milestones and gates
| # | Milestone | Content | Gate |
|---|---|---|---|
| **G0** | Rules and data | RULES-V3.md from this doc; `data/v3/map.json`, `units.json`, `events.json`, `research.json`; the `gwsim.py` simulator; tune the starting forces and PP | **Gate A:** simulator tables in the healthy ranges; Alex approves the rules summary |
| **G1** | Map | A new SVG of Europe drawn from `map.json`; fits 390 px; tap targets checked at 44 px | **Gate B:** Alex looks at screenshots, folded and unfolded |
| **G2** | Engine | Units, buying, moving, dice combat, contested battles, income, sudden death; tests | — |
| **G3** | Playable UI | Top bar, fronts bar, tap-to-move, buy screen, battle board; two players on one phone | **Gate C:** Alex plays one two-player game against himself on the phone |
| **G4** | Computer opponent | Buy and attack logic, difficulty; engine and simulator agree | — |
| **G5** | Story layer | Events, research, generals, telegrams, newspapers, report card, sound | **Gate D:** Alex plays a full war against the computer (field notes) |
| **G6** | Polish and balance | Triage of Gate D's notes; advisor; final balance | **Gate E:** fun ≥ 4 out of 5 from Alex |
| **G7** | Switch over | V3 becomes the root URL; Version 12.5 moves to `/classic/` | **Gate F** |

Expect roughly 8–12 Claude Code sessions in total. **G0 is the most important:** if the
dice and the map don't produce varied, close wars in the simulator, nothing on screen
will fix it.

## 13. Risks
| Risk | Mitigation |
|---|---|
| Still feels the same every game | Variety metrics are part of the Gate A acceptance (§11); event choices; opening choice |
| A phone map of all Europe is too small | About 34 territories, a 44 px rule, front chips that zoom; Gate B with screenshots before any engine work |
| A&A rules get complicated | At most 6 unit types on screen; the advisor; Recruit hides research until 1915 |
| Turns drag | Fast dice, one round per battle per turn, "Take losses" in one tap, the turn timer kept |
| Copyright | Axis & Allies is a trademark. The **mechanics** (dice per unit) are generic, but use no A&A names, art, map layout or rules text. All art and words are our own. |

## 14. Prompts for Claude Code
**G0 (start here; a new chat, Opus):**
```
Pull latest main. Read docs/V3-DESIGN.md (whole file), CLAUDE.md, STYLE.md,
HISTORY.md. We're redesigning the game per V3-DESIGN.md; the current game
stays live. Do milestone G0 only: write docs/RULES-V3.md from the design,
the data files under data/v3/, and tools/gwsim.py (the simulator, with the
computer's play from §11). Tune starting forces and PP until the §11
healthy ranges pass, including the variety metrics. Check new history
facts against sources (HISTORY.md). Show me the tables and a one-page rules
summary, then stop for Gate A. No game code yet.
```

**Later milestones:** the same pattern. "Pull latest main. Read V3-DESIGN.md §X. Build
milestone Gn. Tests, screenshots at 390 and 760, ui_playthrough (adapted for /v3/),
pull request. Stop at the gate."
