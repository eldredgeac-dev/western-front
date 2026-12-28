# RULES-V3.md — The Great War, 1914–18 (Version 3)

The rules of the V3 game, in plain English. They come from `docs/V3-DESIGN.md` (read it
for the *why*). **The code must match this file**, and so must the simulator,
`tools/gwsim.py`. If a rule changes, change it here in the same change.

- Numbers tagged **[tuned]** were set by running the simulator (docs/BALANCE-V3.md).
  Change them there first.
- Numbers tagged **[design]** come straight from V3-DESIGN.md.
- Lines marked **(new)** fill a gap the design left open. Alex approved them at Gate A,
  12 December 2026 (BALANCE-V3.md, "Decisions approved at Gate A").
- The data lives in `data/v3/` (docs/DATA.md, "V3 data files").

---

## 1. The sides and the nations
| Side | Major nations (own treasury, research, morale) | Minor nations (buy infantry only) |
|---|---|---|
| **Central Powers** | Germany, Austria-Hungary, the Ottoman Empire (from Autumn 1914) | Bulgaria (from Autumn 1915, if it joins) |
| **Entente** | Britain, France, Russia, Italy (from 1915), the United States (later) | Serbia, Belgium (if invaded), Romania (1916, joins the side that looks stronger), Greece (1917) |

- You play one side; the computer plays the other (§12). Two players can share one phone.
- All the nations of a side move together in one turn, but **each nation keeps its own
  treasury**: Russian PP buy Russian pieces, placed in Russia. [design]
- A **neutral** nation's land can't be entered until it joins (§9). Switzerland, the
  Netherlands, Spain and Scandinavia are never entered.

## 2. The map
- **34 land territories and 5 sea zones** (data/v3/map.json). Every territory has a
  name, an owner, an **income in production points (PP)**, and up to three flags:
  **capital**, **victory city (VC)**, **port**.

| Nation | Territories (PP) | Total |
|---|---|---|
| Britain | London ★ VC port (8) · Egypt and Suez, port (2) | 10 |
| France | Paris ★ VC (3) · Picardy and Flanders, port (2) · Champagne (1) · Lorraine and Verdun, VC Verdun, fortress (1) · Burgundy and the Rhône, port Marseille (2) | 9 |
| Germany | Berlin ★ VC port Kiel (6) · Rhineland and Ruhr (5) · Alsace-Lorraine (1) · Silesia (2) · East Prussia, port (1) | **15** [tuned] |
| Austria-Hungary | Vienna ★ VC (4) · Bohemia (2) · Hungary (3) · Galicia (1) · Tyrol and Trieste, port (1) · Bosnia (0) | **11** [tuned] |
| Russia | Petrograd ★ VC port (3) · Moscow (3) · Russian Poland, VC Warsaw (2) · the Baltic and Courland (1) · Ukraine (2) · the Caucasus (1) | 12 |
| Italy | Rome ★ VC (2) · Venetia and Lombardy (2) | 4 |
| Ottoman Empire | Constantinople ★ VC port, fortress (2) · Anatolia (1) · Syria and Palestine (1) | 4 |
| Serbia | Serbia, VC Belgrade (1) | 1 |
| Belgium | Belgium, VC Brussels (2) | 2 |
| Bulgaria, Romania, Greece | Bulgaria (1) · Romania (2) · Greece, port Salonika (1) | — |
| United States | No territory. 10 PP a turn once it joins. | 10 |

- **Starting income:** Entente 32 (Britain 10, France 9, Russia 12, Serbia 1); Central
  Powers 26, and 30 once the Ottomans join. [tuned] (The design started at 21; the
  simulator needed more for the Central Powers, BALANCE-V3.md.)
- **Fronts** (for the fronts bar and the score): West, East, Italy, Balkans, Middle East,
  Sea. Berlin and Vienna belong to no single front.
- **Sea zones:** the North Sea; the Channel and Atlantic approaches; the Baltic; the
  Mediterranean; the Black Sea. Ships move between neighbouring zones. Ships pass between
  the Mediterranean and the Black Sea only if their side holds Constantinople.
- **The Channel crossing (new):** land pieces may move between London and Picardy as an
  ordinary move while no enemy dreadnought is in the Channel. (No transport needed: the
  BEF crossed under the Royal Navy's guard.)
- **Borders follow 1914 (G1):** the map's land borders are drawn from the real 1914
  frontiers, so map.json lists every pair of territories that share one. Two pairs were
  added when the map was drawn: **Berlin–Vienna** (Saxony and Bavaria touch Austria) and
  **Silesia–East Prussia** (through Posen and West Prussia). Constantinople's territory
  covers both shores of the Straits (Thrace and the Asian shore). Luxembourg,
  Montenegro and Albania are drawn as grey neutral ground: no one can enter them.
- **Front views (G1):** the whole map is an overview. Pieces are moved and shown in the
  six front views (West, East, Italy, Balkans, Middle East, Sea); every territory belongs
  to exactly one view and is big enough to tap there. Berlin is drawn in the East view
  and Vienna in the Italy view, but they still belong to no single front for the score.
- **No Lorraine–Rhineland border (new):** France and Germany touch only through
  Alsace-Lorraine. The way round is through Belgium (§9, the Schlieffen choice).
- **Fortresses (new):** Lorraine and Verdun, and Constantinople, are **dug in from the
  start of the war** (§6.3). Everywhere else is open in August 1914.
- Ten named battlefields are drawn as labels (Ypres, the Somme, Verdun, the Marne,
  Tannenberg, Gorlice, the Isonzo, Caporetto, Gallipoli, Gaza…). They aren't spaces.

## 3. Starting forces (August 1914) [tuned]
| Where | Pieces |
|---|---|
| Rhineland | Germany: 10 infantry, 2 artillery, 1 cavalry |
| Alsace-Lorraine | Germany: 3 infantry, 1 artillery |
| Berlin | Germany: 4 infantry |
| East Prussia | Germany: 4 infantry, 1 artillery |
| Silesia | Germany: 1 infantry |
| Galicia | Austria-Hungary: 6 infantry, 1 artillery, 1 cavalry |
| Bosnia | Austria-Hungary: 5 infantry, 1 artillery [tuned, G6] |
| Vienna, Hungary, Tyrol | Austria-Hungary: 1 infantry each |
| Paris | France: 2 infantry, 1 artillery |
| Picardy | France: 1 infantry, 1 cavalry |
| Champagne | France: 2 infantry, 1 artillery |
| Lorraine and Verdun | France: 5 infantry, 1 artillery |
| Burgundy | France: 2 infantry |
| London | Britain: 2 infantry, 1 artillery (the BEF) |
| Egypt | Britain: 1 infantry |
| Russian Poland | Russia: 5 infantry, 1 artillery, 2 cavalry |
| The Baltic | Russia: 3 infantry, 1 cavalry |
| Ukraine | Russia: 3 infantry, 1 artillery |
| Petrograd, Moscow | Russia: 1 infantry each |
| The Caucasus | Russia: 2 infantry |
| Serbia | Serbia: 4 infantry [tuned, G6] |
| Belgium | Belgium: 2 infantry (they wait until Belgium joins) |
| Constantinople · Anatolia · Syria | Ottoman: 3 infantry and 1 artillery · 2 infantry · 1 infantry (they wait) |
| Venetia · Rome | Italy: 4 infantry and 1 artillery · 1 infantry (they wait) |
| Bulgaria · Romania · Greece | 3 · 3 · 2 infantry (they wait) |
| North Sea | Britain: 3 dreadnoughts. Germany: 2 U-boats |
| Channel | Britain: 1 dreadnought |
| Baltic | Germany: 2 dreadnoughts (the High Seas Fleet, safe behind Kiel). Russia: 1 dreadnought |
| Mediterranean | Britain: 1 dreadnought, 1 transport. France: 1 dreadnought. Austria-Hungary: 1 dreadnought |
| Black Sea | Ottoman: 1 dreadnought (the Goeben) |

- **Starting treasuries:** each nation at war has one turn's income to spend in August
  1914 (Germany 15, Austria-Hungary 11, Britain 10, France 9, Russia 12, Serbia 1).
- Sea zones may hold ships of both sides. A battle happens only when one side attacks.

## 4. Pieces
Every piece rolls one six-sided die and **hits on its number or lower**. [design]

| Piece | Cost | Attack | Defence | Move | Available | Its job |
|---|---|---|---|---|---|---|
| Infantry | 3 | 1 | 2 | 1 | Start | Holds the line. Cheap. |
| Artillery | 4 | 2 | 2 | 1 | Start | Supports the attack and breaks trenches. |
| Cavalry | 3 | 2 | 1 | 2 | Start | Fast. Useless against trenches. |
| Tank | 6 | 3 | 2 | 2 | Research (§8) | Breaks through. |
| Aircraft | 6 | 1 | 1 | 3 | Research (§8) | Spots for the guns. |
| Dreadnought | 14 | 3 | 3 | 2 (sea) | Start | Controls a sea zone; takes 2 hits. |
| U-boat | 6 | 2 | 1 | 2 (sea) | Start (Germany only) | Raids British shipping. |
| Transport | 5 | 0 | 0 | 2 (sea) | Start | Carries 2 land pieces. |

**"Infantry hold. Artillery attack. Tanks break through."** (shown on the buy screen)

- **Artillery support:** each attacking artillery piece raises **one** attacking infantry
  to attack 2.
- **Artillery breaks trenches:** each attacking artillery piece cancels "dug in" for one
  defending infantry (§6.3).
- **Cavalry** attacks on 1 against dug-in defenders.
- **Tanks:** an attack with **at least one tank** ignores "dug in" altogether.
- **Aircraft (spotting):** while your side has more aircraft in a battle than the enemy,
  your artillery hits **one higher**. Aircraft can't hold a territory: defenders who are
  only aircraft are lost when the last land piece falls.
- **Dreadnoughts** take 2 hits. The first hit damages one; a damaged dreadnought is
  repaired at the end of its side's turn if it is in a sea zone next to one of its
  side's ports.
- **U-boats** don't stop the enemy controlling a sea zone (§5).
- **Highest hit number:** artillery never hits higher than 4.

## 5. The sea
- **Control:** a side controls a sea zone when it has dreadnoughts there and the enemy has
  none. (U-boats and transports don't count.)
- **Sea battles** are fought like land battles: one round a turn, chosen by the attacker,
  everyone rolls at once. Before losing any piece, each undamaged dreadnought may take a
  hit (it is damaged).
- **The blockade:** while the Entente controls the **North Sea**, Germany and
  Austria-Hungary each lose **1 PP a turn from Spring 1915, and 2 from Spring 1917**.
  [design] It's shown in the income line.
- **U-boat raids:** at Britain's income, each German U-boat in the **Channel and Atlantic
  approaches** costs Britain **1 PP** (**2** after unrestricted U-boat war, §9; half,
  rounded down, with convoys, §8). [design] Dreadnoughts in that zone may attack the
  U-boats there each turn.
- **Transports and landings:** a transport carries 2 land pieces from a port on its sea
  zone to any coastal territory on the same zone, in the same turn. Landing in an enemy
  territory is an attack. **(new)** On the turn they come ashore:
  - the landed artillery can't support infantry or cancel "dug in" (the guns aren't
    ashore yet);
  - each friendly dreadnought in that sea zone fires **once, on 3**, in that first round.
  - No landing is possible while an enemy dreadnought is in that sea zone.
- **Gallipoli:** the Entente may land at Constantinople only from **Spring 1915** (§9).
- **New ships** are placed in a sea zone next to one of the nation's home ports.

## 6. The turn
### 6.1 Calendar: 14 turns [design]
| Year | Turns |
|---|---|
| 1914 | August, Autumn |
| 1915–1918 | Spring, Summer, Autumn (winter is quiet and skipped; the newspaper covers it) |

- The war ends after **Autumn 1918**, or earlier by sudden death (§11).
- Each turn the **Central Powers move first, then the Entente.**

### 6.2 Phases
1. **Turn report** (one screen): what changed, each nation's income, events (§9).
2. **Research** (§8): each major nation funds one project, or none.
3. **Buy:** spend each nation's treasury. Pieces are placed in phase 7.
4. **Attack moves:** move pieces into enemy territories (or into a battle already going
   on that you started). Infantry and artillery move 1. Cavalry and tanks move 2, but
   the first step must be through your own side's territory that isn't contested.
   Aircraft move 3.
   - Moving into an **empty** enemy territory takes it at once.
5. **Battles:** every battle is fought for **one round** (§7).
6. **Other moves:** pieces that didn't move or fight may move into your own side's
   territory.
   - **Rail:** within your side's connected territory (not through a contested one),
     a piece may move any distance. Up to **4 pieces per nation** a turn. [design]
7. **Place:** new pieces go into the nation's home territories that have income and
   aren't contested; ships into a sea zone next to a home port. United States pieces
   arrive only at London, Picardy or Marseille, while Britain or France holds it.
8. **Income:** collect PP (§10).

### 6.3 Trenches
- **Dug in:** a territory is dug in if its owner has held it since before the start of
  the previous turn (one whole enemy turn has passed). Its defending **infantry hit on 3
  instead of 2.** [design]
  - So nothing is dug in during August 1914, except the fortresses (§2).
  - A captured territory is not dug in for its new owner until one whole enemy turn has
    passed.
- **Breaking trenches:** each attacking artillery piece cancels "dug in" for one
  defending infantry. Tanks, and gas, cancel it altogether.
- **What this does** (dice only, 4 dug-in infantry defending, `python3 tools/gwsim.py --trenches`):

| Attack against 4 dug-in infantry | Taken in 1 turn | Taken within 3 turns | Attacker lost (3 turns) | Defender lost (3 turns) |
|---|---|---|---|---|
| 6 infantry + 2 artillery (26 PP) | 11% | 81% | 2.7 | 3.7 |
| 8 infantry, no artillery (24 PP) | 3% | 38% | 4.2 | 2.8 |
| 4 infantry + 2 artillery + 2 tanks (36 PP) | 25% | 97% | 1.9 | 4.0 |
| 6 infantry + 2 artillery, with gas | 11% | 83% | 2.3 | 3.7 |
| 6 infantry + 2 cavalry (24 PP) | 3% | 38% | 4.2 | 2.8 |

  (Losses are counted until the territory falls or the attack runs out.) The design's
  own check gave 11%, 78%, 38% and 95%; these match within the dice. Gas mostly saves
  lives rather than speeding the capture.
  Infantry alone bleeds, guns grind, and tanks break through.

### 6.4 Battles that last several turns [design]
- **Each battle is fought for one round per turn.** If both sides still have land pieces,
  the territory is **contested**: everyone stays, and a burning-front marker is shown.
- **The territory still belongs to the defender** (for victory cities), but **nobody
  collects its income** and **no piece may move through it** (or rail through it).
- A contested battle is fought **once a turn, in the attacker's turn**. In its turn:
  - the **attacker** may keep attacking (another round), reinforce (move more pieces in
    as attack moves), or **withdraw** all its pieces to one neighbouring territory of
    its own side (then no round is fought);
  - the **defender** may reinforce it in its other moves (but not by rail), or withdraw.
- **Capture:** when the last defending land piece is gone and an attacking land piece
  is left, the territory changes hands. Land that first belonged to a nation of the
  capturing side goes back to that nation; otherwise it goes to the nation with the most
  land pieces in the attack.
- The newspaper names a contested battle after its battlefield when there is one
  ("THE BATTLE OF VERDUN, MONTH 3").

## 7. The battle board
- **Before you confirm an attack** you see: each side's pieces and what each hits on;
  the expected hits; the chance of taking the territory **this turn** and **within 3
  turns**; and the modifiers in plain words ("Dug in: their infantry hit on 3. Your 2
  artillery cancel it for 2 of them.").
- **The roll:** everyone rolls at once. Hits are shown die by die.
- **Losses:** the side that was hit chooses its losses. The default (one tap, "Take
  losses") is **cheapest first**; among pieces that cost the same, the one that hits
  least goes first. Dreadnoughts take damage before anything is sunk.
  *(On the screen, G3b: you choose when you attack, one battle at a time. A side that
  is defending, in the computer's turn or the other player's, takes cheapest first; so
  do sea battles. That was the approved G3 plan.)*
- **Result line:** "You lost 2 infantry; they lost 3. The battle goes on." or
  "Belgium falls."

## 8. Research
A major nation funds **at most one project a turn**, paying its cost that turn. After
the listed number of funded turns (they needn't be in a row) it arrives at once.
[design]

| Project | Cost a turn × turns | Who | Effect | Historically |
|---|---|---|---|---|
| Poison gas | 3 × 2 | Any major | **Once a year**, one of your attacks ignores "dug in". | Ypres, April 1915 |
| Fighter aircraft | 3 × 2 | Any major | Unlocks the Aircraft piece. | The Fokker Eindecker, summer 1915 |
| Tanks | 4 × 3 | Britain, France; Germany pays +1 a turn | Unlocks the Tank piece. | Flers-Courcelette, September 1916 |
| Creeping barrage | 3 × 2 | Any major | Your artillery hits one higher when attacking. | The Somme 1916; Vimy, April 1917 |
| Stormtroopers | 4 × 2 | Germany | Once a turn, one attack's infantry all hit on 2. | March 1918 |
| Convoys | 3 × 2 | Britain | U-boat raids cost half. | May 1917 |

- "Once a year" for gas means once in each calendar year (1915, 1916, …).
- Bonuses add up: artillery with the creeping barrage **and** more aircraft hits on 4
  (the highest).
- On Recruit, research is hidden until 1915.

## 9. Events
Each event is a telegram (with its choice, if it has one), and a headline in the
newspaper at the end of the year. Events are checked at the start of each turn, before
the Central Powers move.

- **The newspaper** *(G5b)* comes out each winter, after Autumn, and once more when the war ends. It
  only tells what happened: it changes nothing in play. Your own paper takes your side, and a
  defeat it plays down is stamped PASSED BY CENSOR.
- **A battle gets a name** once it has cost 6 pieces or lasted more than one turn. A place with
  several battlefields uses them in turn (Ypres, the Somme, the Second Battle of Ypres). The month
  counts by the calendar: a battle begun in Spring and still going on after Autumn is in month 9.
- **The news from abroad is real,** and only news that is still true in your war is printed.
- **The report card** at the end sets your war beside history: when nations joined and left, who
  holds each victory city, and the losses.

| Event | When | What happens |
|---|---|---|
| **The Schlieffen choice** (Germany) | August 1914 | **Through Belgium:** Belgium (2 infantry) and Britain join the war at once. **Straight at France:** Belgium stays neutral **for the whole war**; Britain joins in Autumn 1914 (in August it may buy and move, but not attack). [design] |
| **The Ottoman Empire joins** | Autumn 1914 | Ottoman pieces and income join the Central Powers. The Straits close: **Russia loses 2 PP a turn** while the Central Powers hold Constantinople. [design: "Russia loses the Black Sea"] |
| **Italy chooses** (Austria's choice) | Spring or Summer 1915 (drawn at random) | **Refuse:** Italy joins the Entente. **Offer the Trentino:** Austria-Hungary loses 1 PP a turn for the rest of the war, and half the time Italy stays out for a year (it joins 3 turns later). [design] |
| **Salonika** (new) | From Autumn 1915, once Bulgaria is at war | Entente pieces may enter Greece (it stays neutral; its army doesn't fight) and land at Salonika. |
| **Bulgaria joins** | From Autumn 1915 | Joins the Central Powers if they hold **Bosnia, Hungary and Constantinople**; otherwise it asks again next turn. [design, made exact] |
| **Gallipoli** | From Spring 1915 | The Entente may land at Constantinople (§5). If it holds Constantinople, the Straits open and Russia's 2 PP come back. [design] |
| **Romania joins** | Summer 1916 | Joins the Central Powers if they hold **6 or more** victory cities; otherwise the Entente. [tuned, G6: at 7 the war is already over, §11.3] |
| **Greece joins** (new) | Summer 1917 | Greece and its 2 infantry join the Entente. |
| **Unrestricted U-boats** (Germany's choice) | From Spring 1917, every turn until chosen | U-boat raids cost double, and **the US joins 2 turns later**. If never chosen, the US joins in Autumn 1918 anyway. [design] |
| **The United States joins** | 2 turns after unrestricted U-boats, or Autumn 1918 | 10 PP a turn; pieces arrive at a French or British port. |
| **Russian revolution** | From Spring 1917 | Checked every turn. It starts if Russia holds **3 or fewer** of its 6 territories, **or** its income (without the revolution) is below **7**. **February:** Russia loses 3 PP a turn. **October**, 2 turns later if the condition still holds: Russia leaves the war, and the Central Powers take Russian Poland and the Baltic (Germany) and Ukraine (Austria-Hungary). [design] |
| **French mutinies** | From Spring 1916 | After any turn in which France lost **4 or more** pieces attacking, France can't attack the next turn. [tuned: the design said 6, which almost never happened with one round a turn] |
| **The Kaiser's battle** | Spring 1918 | If Russia is out of the war: Germany gets 4 PP, and one German attack in the West this turn has stormtroopers. [design] |

- **(new)** A nation that joins the war gets **one turn's income at once**, so it can buy
  in its first turn.

## 10. Income
At the end of its side's turn, each nation at war collects:
1. the PP of every territory it owns that isn't contested;
2. **halved** (rounded down) while an enemy holds its capital **(new)**;
3. plus or minus lasting changes (the Trentino, the revolution, the closed Straits);
4. minus the blockade and U-boat raids (§5);
5. plus the computer's bonus PP, by difficulty (§12).
Income is never below 0.

## 11. Morale, and winning
### 11.1 Morale (war-weariness)
Each major nation (not the United States) has a morale track from 0 to 10, shown as a
small bar in the fronts bar. [design]

| Nation | Starts at [tuned] |
|---|---|
| Germany, Britain | 9 |
| France | 8 |
| Austria-Hungary, Russia, the Ottoman Empire | 6 |
| Italy | 5 |

- **−2** when it loses one of its victory cities; **−3** when it loses its capital.
- **+1** when it takes an enemy victory city (never above 10).
- **−1** after a turn in which it lost **6 or more pieces** (land and sea, attacking and
  defending). [design]
- **−1 every turn from Autumn 1917.** [design]
- **At 0 the nation sues for peace and leaves the war.** Its pieces are removed; its land
  that the enemy doesn't hold becomes neutral; land it had taken from the enemy goes
  back to its first owner. **(new)** A minor nation that has lost all its land is out.

### 11.2 Sudden death [design]
- **The Central Powers win** if, at the end of an Entente turn, they hold **Paris and one
  other Entente capital** (London, Petrograd or Rome), or if **France and Russia** have
  both left the war.
- **The Entente win** if, at the end of a Central Powers turn, they hold **Berlin**, or if
  **Austria-Hungary and the Ottoman Empire** have both left the war.

### 11.3 The victory cities
**The war ends at once if the Central Powers hold 7 or more victory cities at the end of a
full turn**, after both sides have moved. (Alex, 28 December 2026.) Reaching 7 in their own
half isn't enough: the Entente get their half to take one back.

The Entente have no such early win. Their target is the Central Powers on 5 or fewer, which
is true from the first day of the war, so it counts only at the armistice.

**The armistice, after Autumn 1918:** if nobody has won by then,
count the **victory cities the Central Powers hold**. There are 11: London, Paris,
Verdun, Brussels, Berlin, Vienna, Rome, Petrograd, Warsaw, Belgrade, Constantinople. The
Central Powers start with 2 (3 once the Ottomans join).

| Central Powers hold | Result |
|---|---|
| **7 or more** | The Central Powers win. [tuned: the design started at 8] |
| **6** | A negotiated peace (a draw). |
| **5 or fewer** | The Entente win. |

- **A check against history:** in November 1918 the Central Powers still held about 6
  (Berlin, Vienna, Constantinople, Brussels, Warsaw, and Belgrade until 1 November):
  a negotiated peace on the count. History ends as an Entente win through sudden death,
  because Austria-Hungary and the Ottomans collapsed.
- The **score chip** reads: "Victory cities: Central Powers 5 · they need 7 to win; 5 or
  fewer is an Entente win."
- **The warning:** in 1918 every turn report says how many turns are left and how the war can
  end. In any year, if the Central Powers hold 7 cities when the Entente's half begins, the
  report says the Entente must win one back this turn. The War sheet always gives the rule.

## 12. The computer opponent
Rule-based, like Version 12.5's. Its settings are in `data/v3/ai.json`.
- **Opening:** at the start it picks one opening strategy at random (Central Powers:
  *Schlieffen through Belgium*, *Straight at France*, *East first*; Entente: *Offensive in
  the West*, *the Russian steamroller*, *Knock away the props* (Gallipoli and the
  Balkans)). The opening says how much each front matters until a set turn; then every
  front counts the same. Once Russia is out, the Central Powers turn west; once the
  Ottomans are out, the Entente stop caring about the Middle East.
- **Buy:** a usual mix per nation (ai.json). While its own land is short of the garrisons
  it needs, it leans towards infantry (up to 85%), the more so the bigger the gap *(G4)*.
  Pieces are placed where the gap between the threat and
  the defenders is biggest (capitals count double), then on the front that matters most.
  Britain buys a dreadnought if Germany's fleet is as big as the Grand Fleet; Germany buys
  U-boats from 1916 (more after unrestricted U-boat war).
- **Defence:** it keeps a garrison in each territory next to the enemy: a share of the
  biggest enemy stack next door (or half of all of them): 50% in a capital (and never
  fewer than 2), 30% in a victory city, 20% elsewhere, **times the level's caution**
  (below) *(G4)*. Nothing moves after the Entente's half of Autumn 1918, so there it keeps
  nobody back. Enemy transports on the
  territory's sea count as 2 pieces each.
- **Attack:** for each target, best value first, it adds pieces (guns first) until the
  chance of taking it within 3 turns is 95% *(G4; it was 85%)*, then attacks if the chance is at least the
  level's minimum, or if the trade of losses is good on its main front (a battle of
  attrition). **When the Central Powers hold 7 cities** *(G6)*, the Entente's computer must take one
  back or lose: it keeps men back only in its own victory cities, and attacks the likeliest city at any
  chance of 3% or more. It uses the same odds as the battle board, creeping barrage included, and looks no
  further ahead than the armistice. On the war's last move it attacks at any chance of 3%
  or more. It withdraws from a contested
  battle when the chance falls below 12% and it is losing more than it kills, to
  the neighbour that needs the men most.
- **Events:** Germany picks the Schlieffen option its opening names. Austria offers the
  Trentino if the Russians are on its soil (otherwise about a third of the time).
  Germany chooses unrestricted U-boat war each turn with a chance that grows with its
  U-boats and when it is losing.
- **Generals** *(G5a)*: it appoints the man history appointed, but takes Pétain over
  Nivelle if France's morale is 3 or less. It gives an order when that clearly raises the
  chance of taking the territory this turn (or, for Brusilov, saves men) and its morale can
  pay the price. Its odds count both sides' generals. It lands at a slightly lower chance
  than before (25%, or 40% if Gallipoli isn't its opening), because Liman is waiting.
- **Difficulty:**

| Level | Computer's bonus PP a turn, per major nation | Attacks when its chance is at least | Caution (times the garrisons) *(G4)* |
|---|---|---|---|
| Recruit | −1 | 55% | 2.0 |
| Regular | 0 | 45% | 1.75 |
| Veteran | 0 | 40% | 1.6 |
| Field Marshal | +2 | 35% | 1.4 |

The bonus PP were −2, 0, +2 and +4 until G6. Veteran now plays the same money as Regular, only bolder.

## 13. Generals (G5a)
*(Alex approved the cards on 23 December 2026. The data is `data/v3/generals.json`; the
reasons and sources are in `docs/G5-PLAN.md`.)*

Seven nations have generals. **One is in command at a time, with one effect.** On the
historical date a telegram offers the new man: appoint him, or keep the one you have. Each
offer comes once. The War sheet shows who commands and what he does. The United States
has none, and Germany has none in August 1914.

### Central Powers
| General | Takes over | Effect |
|---|---|---|
| **Falkenhayn** (Germany) | Autumn 1914, no choice | **Bleed them white.** Once a year, if France loses **8 or more** pieces in one turn, France loses 1 morale, on top of any other loss. [tuned: approved as 3] |
| **Hindenburg and Ludendorff** (Germany) | Offered Autumn 1916 | **Masters of the railways.** Germany moves 6 pieces by rail a turn, not 4. |
| **Conrad** (Austria-Hungary) | From the start | **Grand designs.** Order, once a year: all Austrian infantry in one attack hit on 2. If it fails, Austria-Hungary loses 1 morale. |
| **Arz** (Austria-Hungary) | Offered Spring 1917 | **Shoulder to shoulder.** In an attack with 2 or more German ground pieces, Austrian infantry hit on 2. |
| **Enver Pasha** (Ottomans) | When the Ottomans join, no choice | **March on the Caucasus.** Ottoman infantry attacking the Caucasus hit on 2. If the attack fails, 1 extra Ottoman infantry is lost. |
| **Liman von Sanders** (Ottomans) | Offered Spring 1915 | **Ready on the beaches.** When troops land on Ottoman soil, enemy warships hit on **2**, not 3. [tuned: approved as "don't fire"] |

### Entente
| General | Takes over | Effect |
|---|---|---|
| **Joffre** (France) | From the start | **The taxis of the Marne.** French pieces may go by rail into a battle France's side is defending. Nobody else can. |
| **Nivelle** (France) | Offered Spring 1917 | **The formula.** Order, once in the war: one French attack ignores trenches and all its infantry hit on 2. If it fails, the mutinies start: France can't attack next turn. |
| **Pétain** (France) | Offered Spring 1917, and again in Summer 1917 if he isn't in command | **They shall not pass.** In France, enemy guns can't cancel French trenches (tanks and gas still do). France may start only 1 new attack a turn. |
| **Sir John French** (Britain) | From the start | **Fifteen rounds rapid.** British infantry defend on 3 even when they aren't dug in. **1914 and 1915 only.** |
| **Haig** (Britain) | Offered Spring 1916 | **One more push.** Order, once a turn: if the battle is still going after its first round, it fights a second round at once, and Britain loses 1 morale. No second round, no price. |
| **Grand Duke Nicholas** (Russia) | From the start | **Trading space for time.** Russia loses no morale for a city it gives up by withdrawing. |
| **Brusilov** (Russia) | Offered Summer 1916 | **Surprise on a wide front.** Order, once a year: one Russian attack ignores trenches. |
| **Cadorna** (Italy) | When Italy joins, no choice | **The Isonzo.** Attacking Tyrol and Trieste, each Italian gun cancels trenches for 2 infantry, not 1. If the attack fails, Italy loses 1 morale. |
| **Diaz** (Italy) | Offered Spring 1918 | **The Piave.** Italy gains 2 morale at once. |

### Details
- **An attack fails if it doesn't take the territory that turn** (Alex, 23 December 2026).
  A battle that goes on counts as a failure in each turn it is fought.
- **An order** is given in the attack step, to a battle that nation is attacking in. The
  screen shows the price and the odds before and after. A battle with an order can't be
  withdrawn from that turn. It takes effect in that turn only.
- **"Within 3 turns" odds** count orders, gas and the warships at a landing in the first turn only.
- **A war saved before the generals** gets the men history had in command at its date.

## 14. Details the engine had to decide (G2) — closed
The engine (`v3/js/engine/`, milestone G2) follows this file. Where the rules were
silent it does the following. **Alex approved all of these on 18 December 2026**
(G3 plan), with one change: United States pieces arrive only at London, Picardy and
Marseille. The simulator plays the same way wherever it matters.

- **Pieces in a battle stay there.** Pieces in a contested territory can't make attack
  moves elsewhere. The attacker leaves only by withdrawing (§6.4); the defender may
  move pieces out in its other moves.
- **A territory taken this turn** doesn't count as "your own side's territory" for the
  first step of a cavalry or tank move until the next turn.
- **Aircraft** fly over any territory that isn't neutral or contested. Attacking
  aircraft are lost if every attacking ground piece falls (they have nowhere to land).
  Ground pieces are infantry, artillery, cavalry and tanks.
- **Defenders who withdraw everyone** from a contested territory lose it at once to the
  attackers still there.
- **Ships** that fought in a sea battle can't move in the other moves. Only nations that
  may attack this turn open fire in a sea battle their side starts (Britain before
  Autumn 1914; France during a mutiny).
- **Mutinies** stop French attack moves and landings. French pieces already in a battle
  keep fighting.
- **Gas and stormtroopers** need some of that nation's infantry in the attack. The
  Kaiser's battle's stormtroopers are a second, free use in the West: with the research
  as well, Germany may have two stormtrooper attacks that turn.
- **Unplaced pieces** (no free home territory, or the only port lost) are paid back.
- **Brest-Litovsk:** allied pieces standing on land Russia gives up move to the nearest
  territory of their own side.
- **The Channel crossing** works for either side's land pieces while no enemy
  dreadnought is in the Channel (as §2 is written).
- **United States pieces** arrive only at London, Picardy and Marseille (not at
  Alexandria), while Britain or France holds the port (`arrivesAt` in nations.json).
