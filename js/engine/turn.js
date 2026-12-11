// turn.js — the turn loop (RULES.md §7). A turn is one month; its phases are listed
// in data/phases.json. Move and attack phases wait for orders; the others run by
// themselves when End Phase reaches them. Every function returns a NEW state.

import { copyState, currentMonth, monthLabel } from './state.js';
import { resourcesFor, applyDifficulty } from './resources.js';
import { aiMove, aiAttack } from './ai.js';
import { trenchMax, indexBoxes } from './boxes.js';
import { fightersIn } from './units.js';
import { addLog } from './moves.js';
import { supplyPhase } from './systems/supply.js';
import { replacementsPhase } from './systems/replacements.js';
import { willPhase } from './systems/will.js';
import { runEvents } from './events.js';
import { recordMonth } from './history.js';
import { hasEconomy, warOfficePhase, applyBudget } from './systems/economy.js';
import { commandersPhase, answerQuestion } from './commanders.js';
import { chooseOption } from './events.js';
import { fileUnread } from './telegrams.js';
import { newspaperPhase, printPaper } from './newspaper.js';
import { gunsFallBack } from './artillery.js';
import { recordPlanned } from './ai.js';

// Clear what units did last turn and hand out this month's resources.
// With the war economy (RULES.md §19) munitions aren't handed out: the stockpile
// carries over, and the War Office phase adds to it (systems/economy.js).
function startOfTurn(state, data) {
  for (const u of state.units) {
    // months in a row it hasn't moved (idle reserves, RULES.md §13; ai.js idleRearUnits)
    u.idle = u.moved || u.railed ? 0 : (u.idle || 0) + 1;
    u.moved = false; u.railed = false; u.attacked = false;
    if (u.gunSupports || u.gunDefends) { u.gunSupports = 0; u.gunDefends = 0; }   // Heavy artillery, once a month (§20)
  }
  state.attackedBoxes = [];
  state.lostDefending = {};             // steps lost defending each box (Falkenhayn, commanders.js)
  for (const id of Object.keys(state.lostThisTurn)) state.lostThisTurn[id] = 0;
  const fresh = applyDifficulty(resourcesFor(data, currentMonth(state)), data, state.resourceMult);
  if (hasEconomy(data)) {
    for (const [id, r] of Object.entries(fresh)) r.munitions = (state.resources[id] || {}).munitions || 0;
  }
  state.resources = fresh;
}

// Dig in (RULES.md §7 step 5): every box with units that was not attacked this turn
// gains +1 trench, up to the maximum for its terrain and the month (§9.5).
export function digIn(state, data) {
  const month = currentMonth(state);
  const boxes = indexBoxes(data.map);
  let deepened = 0;
  for (const [id, box] of Object.entries(state.boxes)) {
    // a territory with only guns in it doesn't dig in (they hold no ground, §20)
    if (fightersIn(state, data, id).length === 0 || state.attackedBoxes.includes(id)) continue;
    const max = trenchMax(boxes[id], data.terrain, month);
    if (box.trench < max) { box.trench += 1; deepened += 1; }
  }
  if (deepened) addLog(state, `Trenches were deepened in ${deepened} territor${deepened === 1 ? 'y' : 'ies'}.`);
}

// What each automatic phase does.
const AUTO = {
  events: runEvents,
  commanders: commandersPhase,
  'war-office': warOfficePhase,
  supply: supplyPhase,
  'dig-in': digIn,
  replacements: replacementsPhase,
  will: (state, data) => { if (data.victory) willPhase(state, data); },
  newspaper: newspaperPhase,
};

const phasesOf = (data) => data.phases.phases;

// Run automatic phases until we reach one that needs orders (or the game ends).
// Passing the last phase ends the month and starts the next one.
//   record — optional: passed to the computer's moves and attacks (see ai.js)
//   probe(state, side) — optional, for tools/count.mjs: called just before the computer
//            makes a side's attacks. It only looks; it never changes the game.
function settle(state, data, record = null, probe = null) {
  const phases = phasesOf(data);
  let guard = 0;
  while (!state.over && guard++ < 1000) {
    if (state.phase >= phases.length) {
      recordMonth(state, data);            // the War Office's records (history.js)
      if (state.turn >= state.turns) {
        if (!state.over) { state.over = true; addLog(state, 'The armistice: the war is over.'); }
        printPaper(state, data);           // the last paper (once a month, so no repeat)
        return state;
      }
      state.turn += 1;
      state.phase = 0;
      startOfTurn(state, data);
      addLog(state, `${monthLabel(currentMonth(state))} begins.`);
    }
    const phase = phases[state.phase];
    if (!phase.auto) {
      // The computer plays its own side's phases; a person's phase waits for orders.
      if (!data.ai || (state.controllers || {})[phase.side] !== 'ai') return state;
      if (phase.kind === 'move') aiMove(state, data, phase.side, record);
      if (phase.kind === 'attack') { if (probe) probe(state, phase.side); aiAttack(state, data, phase.side, record); }
      if (state.over) return state;
      state.phase += 1;
      continue;
    }
    if (AUTO[phase.id]) AUTO[phase.id](state, data);
    if (state.over) { printPaper(state, data); return state; }   // someone won: the last paper
    state.phase += 1;
    if (state.pendingChoice) return state; // a question for the player waits (events.js)
    if (state.pendingBudget) return state; // a War Office budget waits (systems/economy.js)
    if (state.pendingCommander) return state; // a commander question waits (commanders.js)
  }
  return state;
}

// Start a fresh game: run the opening automatic phases so it waits at the first
// phase that needs orders (the German move).
export function beginGame(state, data, options = {}) {
  const next = copyState(state);
  addLog(next, `${monthLabel(currentMonth(next))} begins.`);
  return settle(next, data, options.record || null, options.probe || null);
}

// The player presses End Phase: move on to the next phase that needs orders,
// running any automatic phases (and the end of the month) on the way.
//   options.record(action, state) — optional, see ai.js (the screen uses it to play
//   the computer's turn back). Queued orders that weren't committed are dropped.
export function endPhase(state, data, options = {}) {
  if (state.over || state.pendingChoice || state.pendingBudget || state.pendingCommander) return state;
  const next = copyState(state);
  // Leaving a person's move or attack phase. Heavy artillery (§20): a gun left alone
  // next to the enemy falls back (commitOrders already did it if orders were committed),
  // and the side's best possible attack is noted for Auto-allocate's gun buying.
  const leaving = phaseOf(next, data);
  if (leaving && !leaving.auto && leaving.kind === 'move') gunsFallBack(next, data, leaving.side);
  if (leaving && !leaving.auto && data.ai && (next.controllers || {})[leaving.side] !== 'ai') recordPlanned(next, data, leaving.side);
  next.phase += 1;
  next.orders = [];
  const sent = (state.telegrams || []).length;
  const after = settle(next, data, options.record || null, options.probe || null);
  // the month ended: file the telegrams the player left unread (telegrams.js)
  if (after.turn > state.turn) fileUnread(after, sent);
  return after;
}

// The current phase record from data/phases.json.
export function phaseOf(state, data) {
  return phasesOf(data)[state.phase] || null;
}

// The player signs a side's War Office budget (RULES.md §19.4). Returns a NEW state,
// and carries on with the turn (the computer may move next).
//   budgets — { nationId: { munitions, research, tech } } for each of the side's nations
//   options.auto — true/false turns Auto-allocate on or off for later months
//   options.record — as for endPhase
// Throws an Error if a budget breaks the rules (nothing is changed then).
export function submitBudget(state, data, sideId, budgets, options = {}) {
  if (!(state.pendingBudget || []).includes(sideId)) throw new Error('No budget is waiting for this side.');
  const next = copyState(state);
  for (const [nationId, budget] of Object.entries(budgets)) applyBudget(next, data, nationId, budget);
  if (options.auto !== undefined) next.autoAllocate = { ...(next.autoAllocate || {}), [sideId]: Boolean(options.auto) };
  next.pendingBudget = next.pendingBudget.filter((s) => s !== sideId);
  if (next.pendingBudget.length) return next;
  delete next.pendingBudget;
  return settle(next, data, options.record || null);
}

// The player answers an event's question (the U-boats, the Hindenburg Line). Returns a
// NEW state, and carries on with the turn from the phase after the events (so the
// commanders and the War Office budget still happen this month).
//   options.record — as for endPhase
export function answerEvent(state, data, optionId, options = {}) {
  const next = chooseOption(state, data, optionId);
  return settle(next, data, options.record || null);
}

// The player answers "Replace X with Y?" (RULES.md §15.2) for a holder (a nation, or
// a side for a card like Foch's). `choice` is a card id, or 'keep'. Returns a NEW
// state and carries on with the turn once no commander question is left.
// Throws an Error if the answer isn't allowed (nothing is changed then).
export function answerCommander(state, data, key, choice, options = {}) {
  const next = copyState(state);
  answerQuestion(next, data, key, choice);
  if (next.pendingCommander) return next;
  return settle(next, data, options.record || null);
}
