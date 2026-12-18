// turn.js — the order of play (RULES-V3 §6): a turn is the Central Powers' half then
// the Entente's; each half runs research → buy → attack → battles → moves → place,
// then income. Events come first, at the start of the Central Powers' half.
// These functions change the working state s; engine.js copies the state first.
import { STEPS, other, sideOf, nland, nground, stack, ships, note, total, lock } from './state.js';
import { T } from './data.js';
import { resolveLand, seaBattle, capture } from './battle.js';
import { runEvents, answerChoice } from './events.js';
import { refundUnplaced } from './economy.js';
import { collectIncome, repair } from './income.js';
import { heavyLosses, minorsOut, suddenDeath, armistice } from './victory.js';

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
  s.lostAttacking = {};
  s.lastReports = s.reports || [];        // the other side's battles, for the screen
  s.reports = [];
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
export function fightBattles(s, D, choices = {}) {
  const side = s.side;
  const en = other(side);
  for (const sea of s.seaBattles) {
    if (!total(stack(s, sea, en)) || !total(stack(s, sea, side))) continue;
    const rep = seaBattle(s, D, sea, side, choices[sea] || {});
    s.reports.push(rep);
    for (const n of Object.keys(s.units[sea] || {})) {          // ships that fought can't move again
      if (sideOf(s, n) === side) for (const u of Object.keys(s.units[sea][n])) lock(s, sea, n, u, s.units[sea][n][u]);
    }
  }
  for (const [tid, b] of Object.entries(s.battles)) {
    if (nground(s, tid, side) === 0) continue;
    if (nland(s, tid, en) === 0) {
      if (s.owner[tid] && sideOf(s, s.owner[tid]) === en) capture(s, D, tid, side);
      continue;
    }
    const extra = { gas: !!b.gas, storm: !!b.storm, landedArt: b.landedArt || 0 };
    if (b.landingSea) extra.bombard = ships(s, b.landingSea, side, 'dn');
    s.reports.push(resolveLand(s, D, tid, side, extra, choices[tid] || {}));
  }
  mutinies(s, D);
}

// §6.4 a defender that withdrew every land piece from a contested battle loses the
// territory to the attackers still there.
function settleBattles(s, D) {
  for (const [tid, att] of Object.entries(s.contested)) {
    if (att === s.side) continue;
    if (nground(s, tid, s.side) === 0 && nground(s, tid, att) > 0) {
      for (const n of Object.keys(s.units[tid] || {})) if (sideOf(s, n) === s.side) delete s.units[tid][n];
      capture(s, D, tid, att);
    }
  }
}

// French mutinies (§9): after a turn in which the nation lost enough pieces
// attacking, it can't attack the next turn.
function mutinies(s, D) {
  const e = D.events.find((x) => x.kind === 'mutiny');
  if (!e || sideOf(s, e.nation) !== s.side || s.t < T(D, e.from)) return;
  if ((s.lostAttacking[e.nation] || 0) >= e.unitsLostAttacking) {
    s.mutinyTurn = s.t + 1;
    if (!(e.id in s.fired)) s.fired[e.id] = s.t;
    s.mutinyCount = (s.mutinyCount || 0) + 1;
    note(s, D, e.text);
  }
}

// The end of one side's half (§6.2 phases 7–8, §11.2).
function endSide(s, D, decide) {
  refundUnplaced(s, D);
  repair(s, D, s.side);
  collectIncome(s, D, s.side);
  minorsOut(s, D);
  if (s.side === D.rules.sideOrder[0]) s.kaiser = false;     // the Kaiser's battle lasts one turn
  if (suddenDeath(s, D, s.side)) { s.step = 'over'; return; }
  const order = D.rules.sideOrder;
  if (s.side === order[0]) {
    s.side = order[1];
  } else {
    heavyLosses(s, D);                                          // §11.1, once both sides have moved
    if (suddenDeath(s, D, s.side)) { s.step = 'over'; return; }
    s.t++;
    s.side = order[0];
    if (s.t >= D.turns.length) {
      s.t = D.turns.length - 1;
      armistice(s, D);
      s.step = 'over';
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
    s.step = 'battles';
    fightBattles(s, D, choices);
    return;
  }
  if (s.step === 'place') { endSide(s, D, decide); return; }
  if (s.step === 'moves') settleBattles(s, D);
  s.step = STEPS[i + 1];
}

