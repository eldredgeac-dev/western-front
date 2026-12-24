// chronicle.js — the yearbook: what happened in this war, kept so that the winter
// newspaper (newspaper.js) and the report card (report.js) can tell it. It only writes
// things down: it rolls no dice and changes nothing in the game.
//
//   s.story = {
//     battles:  [{ loc, by, from, to, lost: { cp, entente }, end }],  one per battle, however many turns it lasts
//     taken:    [{ t, tid, side }],                                   every territory that changed hands
//     editions: [{ turn, final, owner, sides, open, lost, general }],  the board each time a paper goes to print
//   }
import { tside, nextYearStarts } from './state.js';

export function newStory() {
  return { battles: [], taken: [], editions: [] };
}

// A war saved before the newspapers (G5b) starts its yearbook now.
export function fillStory(s) {
  if (!s.story) s.story = newStory();
}

const OPEN = ['contested', 'goes on'];         // battle results that carry on next turn
const pieces = (lost) => Object.entries(lost).reduce((a, [u, k]) => a + (u === 'dn-damaged' ? 0 : k), 0);

// One round has been fought: add it to its battle, or start a new one. A land battle is
// the same battle while the same side keeps attacking there turn after turn.
export function recordBattle(s, rep) {
  if (!s.story) return;
  let b = s.story.battles.findLast((x) => x.loc === rep.loc);
  const same = b && OPEN.includes(b.end) && s.t - b.to <= 1 && (rep.sea || b.by === rep.attacker);
  if (!same) {
    b = { loc: rep.loc, by: rep.attacker, from: s.t, to: s.t, lost: { cp: 0, entente: 0 }, end: null };
    s.story.battles.push(b);
  }
  const defender = rep.attacker === 'cp' ? 'entente' : 'cp';
  b.to = s.t;
  b.lost[rep.attacker] += pieces(rep.attackerLost);
  b.lost[defender] += pieces(rep.defenderLost);
  b.end = rep.outcome;
}

export function recordTaken(s, tid, side) {
  if (s.story) s.story.taken.push({ t: s.t, tid, side });
}

// Go to print: at the end of each year, and when the war ends. Called before the next
// year's events, so the paper shows the board as the year left it.
export function goToPrint(s, D) {
  const final = !!s.result;
  if (!s.story || (!final && !nextYearStarts(s, D))) return;
  s.story.editions.push({
    turn: s.t, final,
    owner: { ...s.owner },
    sides: Object.fromEntries(D.terrIds.map((t) => [t, tside(s, t)])),
    open: { ...s.contested },
    lost: { ...s.lostTotal },
    general: { ...s.general },
  });
}
