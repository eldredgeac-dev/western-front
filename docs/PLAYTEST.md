# Playtest notes

Newest first. Alex's words stay as he said them; the fix list under them is Claude's reading.
Tick an item when it's merged, with the PR number. Don't delete old entries.

## 28 December 2026: V3, the first full war (g5c), folded phone, Central Powers, Regular, seed 1914
**Played by Claude for Alex, not by Alex himself** (note 1), so Gate D is still open: fun and pace need
his own war. Result: an Entente win at the armistice, with the Central Powers on 5 cities.

> 1. **Autumn 1918 · The war is over:** Played by Claude for Alex (not Alex himself): one full war, Central Powers vs the computer on Regular, folded phone 390px, seed 1914. Attacked only at 55%+ within 3 turns, bought tanks/artillery/infantry, funded research every turn. Result: Entente win at the armistice, CP held 5 cities. No errors, saves fine, 55 battles, 6 telegrams, 5 newspapers. Fun/pace scores need Alex's own play.
> 2. **Summer 1918 · Attack:** Summer 1918: CP held 8 victory cities (need 7) but nothing ends the war early, and the Entente always moves last each turn, so they retook cities on the last two Entente moves (8 down to 5) with no reply. At the end the Central Powers had 90 pieces to the Entente's 50 and had lost 66 to their 126, and still lost: it felt like losing on a technicality. Decide: count cities after both sides' last turn alternating, let CP move last in Autumn 1918, or end the war at once if a side holds the target after a full turn. At least warn: the top strip should say the count happens only at the armistice and who moves last.
> 3. **Autumn 1916 · Attack:** The All button plus an attack can empty a territory. Brussels (Summer 1915) and Verdun (Autumn 1916) were lost 'without a battle' because every piece had marched out. The newspaper line was funny ('line shortened, as planned') but the move sheet gave no warning. Warn when a move leaves a territory next to the enemy with nothing in it.
> 4. **Spring 1916 · Buy:** Research quietly starves the small nations: Ottoman income is about 4 PP and gas/aircraft cost 3 a turn, so after funding research the Ottomans could not buy a single piece most turns. Show PP left after research on the strip, and warn when research leaves less than the price of an infantry.
> 5. **Summer 1916 · Research:** Income dropped from 13 to 8 in Summer 1916 and was back to 13 next turn with no explanation on screen. The strip shows 'Income 8 - 1 = 7' but not why (contested territories? lost city?). The turn report should say what changed income and by how much.
> 6. **August 1914 · Attack:** The odds sheet still offers a gold Attack button at 0% (Lorraine and Verdun: taking it this turn 0%, within 3 turns 0%). Grey it out or warn below about 10%.
> 7. **Autumn 1916 · Research:** Research strip reads '[colour] none' for a nation with nothing funded - unclear. Say 'Austria-Hungary: nothing funded'.
> 8. **Autumn 1916 · Research:** Whole-Europe map on a folded phone still has empty dark bands above and below the map (about 100px each). Room for the turn report line or the morale bars.
> 9. **Autumn 1918 · The war is over:** What works very well: the battle board (dice per unit type, hits in red) makes every result clear; the odds sheet explains trenches in plain words; telegrams are now fully readable; the newspapers and the report card (your war against history, city by city, pieces lost beside real deaths) are excellent and historically right.

**Must fix** (it cost the player cities, pieces or the war, and the screen never said so). Built in g5d:
- [ ] **The count at the end (2), the warning only** (reworded in G6 for the new rule). The strip says "need 7 at end". The War sheet always
  says the cities are counted once, after Autumn 1918, and that the Entente move last; in 1918 every
  turn report opens with that and the turns left. *Check: a test, and screenshots of Spring 1918.*
- [ ] **Marching everyone out (3).** The hint over the map, the move sheet and the odds sheet say when a
  move leaves nobody behind and from where an enemy could walk in (by the engine's own move rule, so
  cavalry two steps away counts). It doesn't watch for landings from the sea. *Check: a test, and screenshots.*
- [ ] **Research that starves a nation (4).** Cause: a standing order is paid again each turn without
  asking. The research sheet warns before funding; the buy sheet names the nation and what is left. The
  nation buttons on the buy sheet already show each one's PP, so the strip doesn't repeat it.
  *Check: a test, and screenshots with the Ottomans on 4 PP.*

**Alex decided, 28 December 2026:**
> Rule change for the last-turn problem from Gate D: the war ends at once if a side holds its victory-city
> target at the end of a full turn (after both sides have moved).

- [ ] Built in G6 for the Central Powers' 7 cities. The Entente's target (Central Powers on 5 or fewer) is
  met from the first day, so it still counts only at the armistice. Balance: BALANCE-V3.md, "G6".

What Alex was shown before deciding (it guessed too low: the real rule also ends wars early in which the
Central Powers would later have lost cities, and took them to 55–59%):

**Should the end rule itself change (2)?** 800 computer wars (engine, Regular):

| How the war is decided | Central Powers win | Draw | Entente win |
|---|---|---|---|
| Now | 49% | 17% | 34% |
| Count before the Entente's last move | 50% | 19% | 31% |
| End at once when the Central Powers hold 7 after a full turn | 55% | 14% | 31% |

Between computers the Entente's last move takes only 0.15 of a city on average. Both changes help the
Central Powers, who already win more. Suggestion: keep the rule, and see if the warning cures the feeling.
(A Central Powers extra move at the very end wasn't simulated.)

**Should fix** (confusing or misleading, but it doesn't lose the war):
- [ ] Say in the turn report what changed income, and by how much (5). Built in g6a: "Germany's income
  18 → 16: −1 Champagne (a battle there), −1 blockade." *Check: a test that the reasons add up to the
  income in every turn of a whole war, and screenshots.*
- [ ] Warn when the chance is very low (6). Built in g6a: under 10% within 3 turns (or this turn, on the
  last turn) the sheet says so and the gold button becomes a plain "Attack anyway". It isn't blocked: an
  attack can still be worth it to wear the enemy down. *Check: a test, and a screenshot of the 0% attack.*
- [ ] The research strip: "nothing funded" with the nation's name, not "none" (7). Built in g6a, one line
  for each nation, so long project names aren't cut off any more. *Check: a test, and screenshots.*

**Later:**
- [ ] Use the dark bands above and below the whole-Europe map on a folded phone (8).

**Keep as it is** (9): the battle board, the odds sheet's words, the telegrams, the newspapers and the report card.

## 24 December 2026: V3, the generals (G5a), on a folded phone
> Phone check of G5a: on a folded phone the telegram text is faded and its last lines are hidden
> behind the choice cards. Make the telegram text full contrast and fully visible above the choices
> (scroll if needed).

- [x] The paper slid up and faded in by itself while its choices stood still, so for a moment (or for
  good, if the phone stalled) it sat faded over them. Paper and choices now slide as one piece, in
  full ink.
- [x] Found on the way: when one telegram followed another, the second could open part-way down. Each
  one now opens at its first line.
