// engine.js — the V3 game engine's front door (milestone G2). Every action here takes
// a state and returns a NEW state (the old one is never changed), so the screen can
// keep the old state for Undo. A move that breaks a rule throws an Error whose
// message says why in plain English ("Belgium is out of reach.").
//
//   import * as E from './v3/js/engine/engine.js';
//   const D = await E.loadData(loadJson);
//   let s = E.startGame(D, { seed: 7, control: { cp: 'human', entente: 'computer' } });
//   s = E.buy(s, D, 'ger', 'inf', 2);
//   s = E.endStep(s, D);  …
//
// The rules are in docs/RULES-V3.md; each module names the section it follows.
import * as st from './state.js';
import { loadData, indexData, T } from './data.js';
import { beginSide, endStep as endStepRaw, answer, startBattles, rollNext, takeLosses as takeLossesRaw } from './turn.js';
import { applyRound, barrageGuns } from './battle.js';
import { byNation, battleEffects } from './generals.js';
import * as eco from './economy.js';
import * as mv from './moves.js';
import { chooseEvent, playSide } from './ai.js';
import { estimate, profile } from './dice.js';
import { incomeLine } from './income.js';
import { scoreLine } from './victory.js';

export { loadData, indexData, T };
export { STEPS, LAND, SEA, GROUND, newGame, tside, sideOf, active, stack, land, nland, dug, vcs, canAttack, other, free, friendly } from './state.js';
export { attackTargets, moveTargets, railTargets, seaTargets, railLeft, transportRoom } from './moves.js';
export { researchOptions, researchCost, buyOptions, placeSpots, shipSpots, unlocked } from './economy.js';
export { incomeLine, incomeParts, baseIncome } from './income.js';
export { generalOf, working, usedUp, orderProblem, fillGenerals } from './generals.js';
export { fillStory } from './chronicle.js';
export { frontPage } from './newspaper.js';
export { reportCard } from './report.js';
export { waiting } from './economy.js';
export { scoreLine } from './victory.js';
export { estimate, profile, lossOrder } from './dice.js';

// Make a pure action from a function that changes a working copy.
function pure(fn) {
  return (state, D, ...args) => {
    const s = st.clone(state);
    fn(s, D, ...args);
    return s;
  };
}

// A new war, with its first events run (the computer answers its own telegrams).
export function startGame(D, opts = {}) {
  const s = st.newGame(D, opts);
  beginSide(s, D, chooseEvent);
  return s;
}

// The player's answer to a telegram (s.pendingChoice).
export const answerEvent = pure((s, D, optionId) => answer(s, D, optionId, chooseEvent));
export const fundResearch = pure(eco.fundResearch);
export const buy = pure(eco.buy);
export const unbuy = pure(eco.unbuy);
export const placeUnit = pure(eco.placeUnit);
export const attackMove = pure(mv.attackMove);
export const attackGroup = pure(mv.attackGroup);
export const withdraw = pure(mv.withdraw);
export const landing = pure(mv.landing);
export const seaMove = pure(mv.seaMove);
export const declareSeaBattle = pure(mv.declareSeaBattle);
export const useGas = pure(mv.useGas);
export const useStorm = pure(mv.useStorm);
export const giveOrder = pure(mv.giveOrder);          // a general's order (§13)
export const otherMove = pure(mv.otherMove);
export const railMove = pure(mv.railMove);
// Finish the step. Leaving the attack step fights every battle for one round; the
// optional 'choices' are the player's own losses: { place: { side: { unit: count } } }.
export const endStep = pure((s, D, choices = {}) => endStepRaw(s, D, chooseEvent, choices));

// The battle board (G3b): the battles one at a time. beginBattles leaves the attack
// step and rolls the first battle's dice (s.roll); takeLosses takes that battle's
// losses — choices = { side: { unit: count } }, a side left out takes cheapest
// first — and rolls the next one. When s.roll is null the battles are over and
// endStep goes on to the moves. The dice come out exactly as endStep's would.
export const beginBattles = pure((s, D) => {
  if (s.result) throw new Error('The war is over.');
  if (s.step !== 'attack') throw new Error('Battles start at the end of the attack step.');
  startBattles(s);
  rollNext(s, D);
});
export const takeLosses = pure((s, D, choices = {}) => {
  takeLossesRaw(s, D, choices);
  rollNext(s, D);
});

// What the waiting roll would cost each side with no choices made (cheapest first),
// for the board's steppers: { attackerLost, defenderLost, attackerHits, defenderHits }.
export function lossPreview(s, D) {
  if (!s.roll || s.roll.none) return null;
  const rep = applyRound(st.clone(s), D, s.roll, {});
  return { attackerLost: rep.attackerLost, defenderLost: rep.defenderLost, attackerHits: rep.attackerHits, defenderHits: rep.defenderHits };
}

// The computer plays the side whose turn it is, to the end of its half-turn.
export const playComputerSide = pure(playSide);

// The battle board's numbers before an attack is confirmed (§7): what each piece
// hits on, the expected hits, and the chance of taking it this turn and within 3.
export function battleOdds(s, D, tid, attacking, extra = {}) {
  const side = s.side;
  const dfn = st.land(s, tid, st.other(side));
  const b = s.battles[tid] || {};
  const ctx = { dug: st.dug(s, tid) && st.tside(s, tid) === st.other(side), barrage: barrageGuns(s, tid, side),
    bombard: b.landingSea ? st.ships(s, b.landingSea, side, 'dn') : 0,       // §5 the fleet offshore
    ...battleEffects(s, D, tid, byNation(s, tid, side), byNation(s, tid, st.other(side)), b), ...extra };
  const { A, D: Dp } = profile(attacking, dfn, ctx, D);
  const hits = (list) => list.reduce((a, e) => a + e.n * e.p, 0);
  return {
    attacker: A, defender: Dp, dug: ctx.dug, generals: ctx.generals, deep: !!ctx.deep, noTrenches: !!ctx.noTrenches,
    expectedHits: hits(A), expectedHitsAgainst: hits(Dp),
    thisTurn: estimate(attacking, dfn, ctx, D, 1).p,
    withinThree: estimate(attacking, dfn, ctx, D, 3).p,
  };
}

// Play a whole war computer against computer (the js-par check, tools/gw-par.mjs).
export function playWar(D, opts = {}) {
  let s = st.newGame(D, { ...opts, control: { cp: 'computer', entente: 'computer' } });
  beginSide(s, D, chooseEvent);
  let guard = 0;
  while (!s.result) {
    playSide(s, D);
    if (++guard > 100) throw new Error('the war did not end');
  }
  return s;
}

export { incomeLine as income, scoreLine as score };
