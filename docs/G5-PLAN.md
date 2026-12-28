# G5-PLAN.md: the story layer (V3)

**Status: all three parts are built: G5a (the generals) and G5b (newspapers and the report
card) on 24 December 2026, G5c (sound and field notes) on 28 December. Next is Gate D.** Alex
approved the cards, chosen by telegram, with three changes. The rules as built are in
RULES-V3.md §13; the tables below are the approved first ideas.

**Two numbers changed when the simulator ran** (BALANCE-V3.md):
- **Falkenhayn:** France must lose 8 pieces in a turn, not 3. At 3 it happened every year,
  France collapsed in two thirds of wars and the Central Powers won about 70%.
- **Liman:** warships hit on 2, not 3, instead of not firing at all. With no fire the
  computer almost never landed at Gallipoli (2% of wars instead of 65%).

**Alex's three changes** (already in the cards below):
1. Enver: a failed attack in the Caucasus also loses 1 extra infantry (Sarikamish).
2. Cadorna: a failed attack on Tyrol/Trieste costs Italy 1 morale.
3. Sir John French: his bonus only works 1914-1915.

**What "failed" means** (Alex, 23 December 2026): an attack fails if it doesn't take the
territory that turn.

## The plan: three pull requests, then Gate D
| Part | What you get | Changes the rules? |
|---|---|---|
| **G5a Generals** | The 15 cards below, appointed by telegram. Engine, simulator and computer player all use them; balance re-run | **Yes** |
| **G5b Newspapers and the report card** | A front page each winter, written from what happened in your war: named battles ("THE BATTLE OF VERDUN, MONTH 3"), real news and quotes from the Version 12 research. A fuller report card: your war against history, city by city, and the losses | No |
| **G5c Sound and field notes** | The existing seven sounds with a mute button; field notes, Copy for Claude and the bug bundle moved over from Version 12, so Gate D's comments are easy to send | No |

**Gate D:** you play a whole war against the computer and send your field notes.

Already there from G3: research, the event telegrams, and a first report card.

## How generals would work
- Seven nations have generals: two or three cards each. **One is in command at a time,
  with one effect.** The United States has none: it usually joins too late for a choice.
- On the historical date a telegram offers the new general. **Appoint him or keep the
  man you have.** Each offer comes once. The one exception is Pétain (below).
- The computer appoints the historical general, except when its situation makes the other
  choice clearly better.
- You see your general's effect on the nation's line in the War sheet, and in the battle
  board's plain words whenever it changes the dice.
- Germany has no card in August 1914 (Moltke is in command and is replaced after the
  Marne). Falkenhayn takes over in Autumn 1914 without a choice.

## The cards
Effects are first ideas, chosen to reuse dice numbers the game already has. The simulator
sets the final numbers.

### Central Powers
| General | Offered | Effect | Why (history) |
|---|---|---|---|
| **Falkenhayn** (Germany) | Autumn 1914, automatic | **Bleed them white.** Once a year, if France loses 3 or more pieces in one turn, France loses 1 morale. | Planned Verdun to wear down the French army |
| **Hindenburg and Ludendorff** (Germany) | Autumn 1916 | **Masters of the railways.** Germany moves 6 pieces by rail a turn, not 4. | Took over on 29 August 1916, after winning in the East |
| **Conrad** (Austria-Hungary) | From the start | **Grand designs.** Once a year, one Austrian attack has all its infantry hit on 2. If it doesn't take the territory that turn, Austria loses 1 morale. | Ambitious offensives the army couldn't carry |
| **Arz** (Austria-Hungary) | Spring 1917 | **Shoulder to shoulder.** In an attack with 2 or more German pieces, Austrian infantry hit on 2. | Replaced Conrad on 1 March 1917; worked closely with the Germans; Caporetto |
| **Enver Pasha** (Ottomans) | When the Ottomans join | **March on the Caucasus.** Ottoman infantry attacking the Caucasus hit on 2. If the attack fails, the Ottomans lose 1 extra infantry. | Sarıkamış, winter 1914–15 (it was a disaster) |
| **Liman von Sanders** (Ottomans) | Spring 1915 | **Ready on the beaches.** Enemy warships don't fire when troops land on Ottoman soil. | Given the Fifth Army at Gallipoli, March 1915 |

### Entente
| General | Offered | Effect | Why (history) |
|---|---|---|---|
| **Joffre** (France) | From the start | **The taxis of the Marne.** French pieces may go by rail into a battle France is defending (nobody else can). | Shifted troops by rail to win the Marne |
| **Nivelle** (France) | Spring 1917 | **The formula.** Once, one French attack ignores trenches and all its infantry hit on 2. If it doesn't take the territory that turn, **the mutinies start.** | April 1917, the Chemin des Dames |
| **Pétain** (France) | Spring 1917, and again in Summer 1917 if you chose Nivelle or kept Joffre | **They shall not pass.** In France, enemy guns can't cancel French trenches (tanks and gas still do). France may start only 1 new attack a turn. | Verdun; then limited attacks and better care of the men |
| **Sir John French** (Britain) | From the start | **Fifteen rounds rapid.** British infantry defend on 3 even when they aren't dug in. Only in 1914 and 1915. | The regulars' rifle fire at Mons |
| **Haig** (Britain) | Spring 1916 | **One more push.** Once a turn, one British attack fights a second round. It costs Britain 1 morale. | The Somme and Passchendaele |
| **Grand Duke Nicholas** (Russia) | From the start | **Trading space for time.** Russia loses no morale for a city it gives up by withdrawing. | The Great Retreat of 1915, when Warsaw fell |
| **Brusilov** (Russia) | Summer 1916 | **Surprise on a wide front.** Once a year, one Russian attack ignores trenches. | June 1916: short, sudden bombardments at many points |
| **Cadorna, then Diaz** (Italy) | Cadorna when Italy joins; Diaz in Spring 1918 | **Cadorna, the Isonzo:** each Italian gun cancels trenches for 2 infantry, not 1, attacking Tyrol and Trieste, but a failed attack there costs Italy 1 morale. **Diaz, the Piave:** Italy gains 2 morale at once. | Diaz replaced Cadorna on 9 November 1917, after Caporetto |

The Tsar taking command himself (September 1915) could be a third Russian card. I left it
out: the only honest effect is a bad one, so nobody would choose it.

## What differs from the design (V3-DESIGN.md §8.3), and why
1. **Pétain.** The design has "French infantry defend at 3 everywhere". Almost all French
   land is already dug in after one turn, so that would do nothing. Here the guns can't
   cancel the trenches, which matters, and the limit on attacks makes it a real choice.
2. **Hindenburg and Ludendorff.** The design has 1 extra rail move, in the East only. One
   piece is too small to notice, so this is 2 pieces, anywhere.

## Risks
- **Balance.** The Entente get more cards (9 against 6) and already win a little less than
  the healthy range. The simulator is re-run with the generals before anything is merged.
- **Liman von Sanders** should make Gallipoli harder. That's welcome: the Entente take
  Constantinople in about half of all wars, which is too often.
- **Conrad, Nivelle and Haig** are gambles. The telegram must say the price plainly.

## Checks that will prove G5a works
1. Every card has a test, and its effect shows in the odds before an attack.
2. Engine and simulator still agree within 5 points.
3. No card's owner wins more than 60% of wars because of it: each choice is tried both ways.
4. The healthy ranges are no worse than before.

## Questions for Alex (answered 23 December 2026)
1. Are these the right generals and effects? **Yes, with the three changes at the top.**
2. Should the choice be free, or should the historical general arrive by himself? **Free,
   chosen by telegram.**

## Sources (checked 23 December 2026)
Joffre, Nivelle, Pétain, French, Haig, Falkenhayn, Hindenburg and Ludendorff are also in
HISTORY.md, "Commanders".
- Falkenhayn, dates in and out: https://en.wikipedia.org/wiki/Erich_von_Falkenhayn
- Arz replaces Conrad: https://en.wikipedia.org/wiki/Arz_von_Straussenburg
- Diaz replaces Cadorna: https://en.wikipedia.org/wiki/Luigi_Cadorna
- Liman and the Fifth Army: https://en.wikipedia.org/wiki/Fifth_Army_(Ottoman_Empire)
- Sarıkamış: https://en.wikipedia.org/wiki/Battle_of_Sarikamish
- The Grand Duke and the Great Retreat: https://en.wikipedia.org/wiki/Stavka_of_the_Supreme_Commander
- Brusilov's methods: https://en.wikipedia.org/wiki/Brusilov_offensive
- Haig, Nivelle and Pétain, dates: https://ww1.nam.ac.uk/timeline/robert-nivelle-appointed-french-commander-chief/
- Rifle fire at Mons: https://en.wikipedia.org/wiki/Battle_of_Mons
- Joffre's rail moves before the Marne: https://the-past.com/feature/miracle-on-the-marne/
- The taxis carried few of the men (the card's name is a legend, its effect is the
  trains): https://www.smithsonianmag.com/history/fleet-taxis-did-not-really-save-paris-germans-during-world-war-i-180952140/
