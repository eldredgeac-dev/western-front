// turn.js — the order of play (RULES-V3 §6): a turn is the Central Powers' half then
// the Entente's; each half runs research → buy → attack → battles → moves → place,
// then income. Events come first, at the start of the Central Powers' half.
// These functions change the working state s; engine.js copies the state first.
import { STEPS, other, sideOf, nland, nground, stack, ships, note, total, lock } from './state.js';
import { T } from './data.js';
import { payForFailure, rollLand, finishLand, rollRound, finishSea, capture } from './battle.js';
import { runEvents, answerChoice } from './events.js';
import { refundUnplaced } from './economy.js';
import { collectIncome, repair } from './income.js';
import { recordBattle, goToPrint } from './chronicle.js';
import { startSecondRound } from './generals.js';
import { heavyLosses, minorsOut, suddenDeath, cityTarget, armistice } from './victory.js';

// Start one side's half of the turn. 'decide' answers events for a computer side.
export function beginSide(s, D, decide) {
  s.phaseNo = 2 * s.t + D.rules.sideOrder.indexOf(s.side);
  s.moved = {};
  s.battles = {};
  s.seaBattles = [];
  s.captured = [];
  s.transportUsed = {};
  s.railUsed = {};
  s.funded = {};
  s.stormUsed = false;
  s.newAttacks = {};
  s.lostAttacking = {};
  s.lastReports = s.reports || [];        // the other side's battles, for the screen
  s.reports = [];
  s.lastAttacks = s.attacksMade || [];    // and where its attacks came from
  s.attacksMade = [];
  s.battleQueue = null;
  s.roll = null;
  s.bought = {};
  if (s.side === D.rules.sideOrder[0]) {
    s.eventCursor = 0;
    s.step = 'events';
    if (!runEvents(s, D, decide)) return;     // a choice is waiting for the player
  }
  afterEvents(s);
}

// Once the events have run: battles this side started go on (§6.4) unless it
// withdraws, and the research step begins.
export function afterEvents(s) {
  for (const [tid, side] of Object.entries(s.contested)) if (side === s.side) s.battles[tid] = {};
  s.step = 'research';
}

// The player's (or computer's) answer to the waiting telegram.
export function answer(s, D, optionId, decide) {
  if (answerChoice(s, D, optionId, decide)) afterEvents(s);
}

// Fight every battle for one round (§6.2 phase 5): the sea first, then the land.
// 'choices' are the players' own losses: { place: { side: { unit: count } } }.
export function fightBattles(s, D, choices = {}) {
  startBattles(s);
  while (rollNext(s, D)) takeLosses(s, D, choices[s.roll.loc] || {});
}

// The battles step one battle at a time, for the battle board: startBattles lines
// them up, rollNext rolls the dice of the next one (s.roll), takeLosses takes the
// losses. fightBattles above does the same in one go, so the dice come out alike.
export function startBattles(s) {
  s.step = 'battles';
  s.battleQueue = [...s.seaBattles.map((loc) => ({ loc, sea: true })),
    ...Object.keys(s.battles).map((loc) => ({ loc, sea: false }))];
  s.roll = null;
}

// Roll the next battle that needs dice (empty territories fall without any). Returns
// false when no battles are left (then French mutinies are checked, §9).
export function rollNext(s, D) {
  const side = s.side;
  const en = other(side);
  while (s.battleQueue && s.battleQueue.length) {
    const { loc, sea } = s.battleQueue[0];
    if (sea) {
      if (!total(stack(s, loc, en)) || !total(stack(s, loc, side))) { s.battleQueue.shift(); continue; }
      s.roll = rollRound(s, D, loc, side, {}, true);
      return true;
    }
    const b = s.battles[loc] || {};
    if (nground(s, loc, side) === 0) { s.battleQueue.shift(); continue; }
    if (nland(s, loc, en) === 0) {
      if (s.owner[loc] && sideOf(s, s.owner[loc]) === en) capture(s, D, loc, side, true);
      s.battleQueue.shift();
      continue;
    }
    const extra = { gas: !!b.gas, storm: !!b.storm, landedArt: b.landedArt || 0 };
    if (b.landingSea && b.round !== 2) extra.bombard = ships(s, b.landingSea, side, 'dn');
    s.roll = rollLand(s, D, loc, side, extra) || { loc, none: true };
    if (b.round === 2) s.roll.round = 2;
    return true;
  }
  if (s.battleQueue) { s.battleQueue = null; mutinies(s, D); }
  s.roll = null;
  return false;
}

// Take the losses of the waiting roll: choices = { side: { unit: count } } (a side
// left out takes cheapest first). Adds the battle report.
export function takeLosses(s, D, choices = {}) {
  const r = s.roll;
  if (!r) throw new Error('No battle is waiting for its losses.');
  const side = s.side;
  let rep;
  if (r.sea) {
    rep = finishSea(s, D, r.loc, side, r, choices);
    for (const n of Object.keys(s.units[r.loc] || {})) {          // ships that fought can't move again
      if (sideOf(s, n) === side) for (const u of Object.keys(s.units[r.loc][n])) lock(s, r.loc, n, u, s.units[r.loc][n][u]);
    }
  } else {
    const who = Object.keys(s.units[r.loc] || {}).filter((n) => sideOf(s, n) === side);
    rep = finishLand(s, D, r.loc, side, r.none ? null : r, choices);
    if (r.round) rep.round = r.round;
    const again = rep.outcome === 'contested' && startSecondRound(s, D, r.loc);   // §13: roll it again
    if (again) {
      rep.again = again;                       // the general who ordered it
      s.reports.push(rep);
      recordBattle(s, rep);
      s.roll = null;
      return rep;
    }
    const mutiny = payForFailure(s, D, r.loc, side, who, rep);
    if (mutiny) startMutiny(s, D, D.events.find((x) => x.kind === 'mutiny'));
  }
  s.reports.push(rep);
  recordBattle(s, rep);
  s.battleQueue.shift();
  s.roll = null;
  return rep;
}

// §6.4 a defender that withdrew every land piece from a contested battle loses the
// territory to the attackers still there.
function settleBattles(s, D) {
  for (const [tid, att] of Object.entries(s.contested)) {
    if (att === s.side) continue;
    if (nground(s, tid, s.side) === 0 && nground(s, tid, att) > 0) {
      for (const n of Object.keys(s.units[tid] || {})) if (sideOf(s, n) === s.side) delete s.units[tid][n];
      capture(s, D, tid, att, true);
    }
  }
}

// French mutinies (§9): after a turn in which the nation lost enough pieces
// attacking, it can't attack the next turn.
function mutinies(s, D) {
  const e = D.events.find((x) => x.kind === 'mutiny');
  if (!e || sideOf(s, e.nation) !== s.side || s.t < T(D, e.from)) return;
  if ((s.lostAttacking[e.nation] || 0) >= e.unitsLostAttacking) startMutiny(s, D, e);
}

function startMutiny(s, D, e) {
  if (s.mutinyTurn === s.t + 1) return;            // it has started already this turn
  s.mutinyTurn = s.t + 1;
  if (!(e.id in s.fired)) s.fired[e.id] = s.t;
  s.mutinyCount = (s.mutinyCount || 0) + 1;
  note(s, D, e.text);
}

function endWar(s, D) {
  s.step = 'over';
  goToPrint(s, D);                               // the last edition
}

// The end of one side's half (§6.2 phases 7–8, §11.2).
function endSide(s, D, decide) {
  refundUnplaced(s, D);
  repair(s, D, s.side);
  collectIncome(s, D, s.side);
  minorsOut(s, D);
  if (s.side === D.rules.sideOrder[0]) s.kaiser = false;     // the Kaiser's battle lasts one turn
  if (suddenDeath(s, D, s.side)) { endWar(s, D); return; }
  const order = D.rules.sideOrder;
  if (s.side === order[0]) {
    s.side = order[1];
  } else {
    heavyLosses(s, D);                                          // §11.1, once both sides have moved
    if (suddenDeath(s, D, s.side) || cityTarget(s, D)) { endWar(s, D); return; }
    goToPrint(s, D);                                            // the winter newspaper
    s.t++;
    s.side = order[0];
    if (s.t >= D.turns.length) {
      s.t = D.turns.length - 1;
      armistice(s, D);
      endWar(s, D);
      return;
    }
  }
  beginSide(s, D, decide);
}

// Finish the current step and go on to the next (§6.2).
export function endStep(s, D, decide, choices = {}) {
  if (s.result) throw new Error('The war is over.');
  if (s.step === 'events') throw new Error('Answer the telegram first.');
  const i = STEPS.indexOf(s.step);
  if (s.step === 'attack') {
    fightBattles(s, D, choices);
    return;
  }
  if (s.step === 'battles' && s.battleQueue) {     // battles left on the board: default losses
    if (s.roll) takeLosses(s, D, choices[s.roll.loc] || {});
    while (rollNext(s, D)) takeLosses(s, D, choices[s.roll.loc] || {});
  }
  if (s.step === 'place') { endSide(s, D, decide); return; }
  if (s.step === 'moves') settleBattles(s, D);
  s.step = STEPS[i + 1];
}

