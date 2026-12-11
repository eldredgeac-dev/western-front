// ai.js — the computer opponent (RULES.md §14). It uses the same rules and the same
// orders as a player. It mirrors the AI in tools/wfsim.py, where the game was
// balance-tested, with its weights in data/ai.json.
//   1. Repair: replacements already go to the weakest units in the most threatened
//      boxes (systems/replacements.js).
//   2. Defend (move phase): fill the most threatened front boxes, in two passes as
//      tools/wfsim.py does: a step next door, else rail, else a step along the way.
//   3. Attack (attack phase): score every possible attack and make the best ones while
//      the score is above 0, at 2:1 or better, until expected losses pass RP + 2.
//   Questions (U-boats, the Hindenburg Line) are answered in events.js.
// Every function changes the state it is given (turn.js passes a copy).

import { currentMonth, copyState, addMonths } from './state.js';
import { unitsIn, fightersIn, stackRoom, sideOfNation, nationOf, unitType, isGun } from './units.js';
import { indexBoxes } from './boxes.js';
import { moveUnit, railMove, railTargets, mergeUnits, mergeReason, addLog } from './moves.js';
import { threat } from './systems/replacements.js';
import { eligibleAttackers, oddsPreview, resolveAttack, barrageMax } from './combat.js';
import { next as rngNext } from './rng.js';
import { onceShift, cardById } from './commanders.js';
import { gunType, supportGun, gunsFallBack, touchesEnemy, minBarrage } from './artillery.js';
import { inSupply } from './supply.js';

const boxesOf = (data) => indexBoxes(data.map);

// Boxes a side owns that touch an enemy box.
export function frontBoxes(state, data, side) {
  const boxes = boxesOf(data);
  return Object.keys(state.boxes).filter((id) => state.boxes[id].owner === side &&
    boxes[id].neighbours.some((n) => state.boxes[n].owner !== side));
}

// Apply an order function to a copy and bring the result back into `state`
// (the engine's order functions return new states).
function apply(state, fn) {
  try {
    const next = fn(copyState(state));
    Object.assign(state, next);
    return true;
  } catch (err) {
    return false;
  }
}

// The path through friendly boxes from `from` to `to` (not including `from`), or null.
function pathTowards(state, data, from, to, side) {
  const boxes = boxesOf(data);
  const prev = { [from]: null };
  const queue = [from];
  while (queue.length) {
    const b = queue.shift();
    if (b === to) break;
    for (const n of boxes[b].neighbours) {
      if (!(n in prev) && state.boxes[n].owner === side) { prev[n] = b; queue.push(n); }
    }
  }
  if (!(to in prev)) return null;
  const path = [];
  for (let b = to; b !== from; b = prev[b]) { if (b === null) return null; path.unshift(b); }
  return path;
}

// Merge damaged pieces (RULES.md §14): in each territory, two of the side's pieces of
// the same nation and type whose steps fit in one become one. The computer never splits.
function aiMerge(state, data, side, record) {
  for (let guard = 0; guard < 40; guard++) {
    const mine = state.units.filter((u) => sideOfNation(data, u.nation) === side && u.steps < unitType(data, u).maxSteps);
    let pair = null;
    for (const a of mine) {
      const b = mine.find((x) => x !== a && !mergeReason(state, data, a.id, x.id));
      if (b) { pair = a.steps >= b.steps ? [a, b] : [b, a]; break; }
    }
    if (!pair) return;
    if (!apply(state, (s) => mergeUnits(s, data, pair[0].id, pair[1].id))) return;
    if (record) record({ kind: 'merge', side, unit: pair[0].id, other: pair[1].id }, state);
  }
}

// Where each of these units is (for recording an attack: which box it came from).
const unitsAt = (state, ids) => Object.fromEntries(ids.map((id) => [id, state.units.find((u) => u.id === id).box]));

// ---------------------------------------------------------------- 2. defend
// The move phase copies tools/wfsim.py's ai_move exactly (DECISIONS.md 137), because a
// different move made the game's computer fight about half as many battles as the
// simulator's, and fewer still the more pieces it had (DECISIONS.md 101, 136):
//   - two passes; at the start of each, rank the front by threat (most threatened first)
//   - each piece, in each pass: stay if it's in a front box alone or a threatened one;
//     otherwise pick the first box on the list with room and threat above
//     fillThreatAbove, and step 1 territory into it if it's next door, else go by rail
//     (if it hasn't stepped yet and the nation has a rail move left), else step 1
//     territory along the way.
// The passes are worked out on a scratch copy of the board. Then each piece gets ONE
// real order from where it started: a road move (its two steps make one move of up to 2
// territories, RULES.md §8) or a rail move.

// Work out the two passes on `plan` (a copy of the state). Returns, in the order the
// pieces last moved, { id, from, to, rail }.
// `only` (optional): a Set of unit ids; only those pieces move (auto-reinforce).
function planMoves(plan, data, side, only = null) {
  const cfg = data.ai.move;
  const boxes = boxesOf(data);
  const front = new Set(frontBoxes(plan, data, side));
  const ids = plan.units.filter((u) => sideOfNation(data, u.nation) === side && mobile(data, u) &&
    (!only || only.has(u.id))).map((u) => u.id);
  const moves = new Map();                               // unit id → { id, from, to, rail }
  const stepped = new Set();                             // pieces that took a road step
  const note = (u, from, rail) => {
    const m = moves.get(u.id) || { id: u.id, from, rail };
    moves.delete(u.id);                                  // re-add so the order is "last moved"
    moves.set(u.id, { ...m, to: u.box, rail });
  };
  for (let pass = 0; pass < 2; pass++) {
    const ranked = [...front].sort((a, b) => threat(plan, data, b) - threat(plan, data, a));
    for (const id of ids) {
      const u = plan.units.find((x) => x.id === id);
      if (!u || u.moved || u.railed) continue;           // moved before the phase, or by rail
      const here = u.box;
      if (front.has(here) && (fightersIn(plan, data, here).length <= 1 || threat(plan, data, here) > cfg.keepThreatAbove)) continue;
      const target = ranked.find((b) => b !== here && stackRoom(plan, data, b) > 0 && threat(plan, data, b) > cfg.fillThreatAbove);
      if (!target) continue;
      if (boxes[here].neighbours.includes(target)) {     // next door: step in
        u.box = target; stepped.add(id); note(u, here, false); continue;
      }
      if (!stepped.has(id) && railTargets(plan, data, id).includes(target)) {
        plan.resources[u.nation].rail -= 1;               // the rail move itself is made later
        u.box = target; u.railed = true; note(u, here, true); continue;
      }
      const path = pathTowards(plan, data, here, target, side);
      if (path && path.length && stackRoom(plan, data, path[0]) > 0) {
        u.box = path[0]; stepped.add(id); note(u, here, false);
      }
    }
  }
  return [...moves.values()].filter((m) => m.to !== m.from);
}

// `record(action, state)` is optional: called after each move so the screen can play
// the computer's turn back (js/engine/orders.js describes actions). It only watches;
// it never changes what the computer decides.
export function aiMove(state, data, side, record = null) {
  aiMerge(state, data, side, record);
  giveOrders(state, data, side, planMoves(copyState(state), data, side), record);
  aiGuns(state, data, side, record);
  for (const m of gunsFallBack(state, data, side)) if (record) record({ kind: 'move', side, ...m }, state);
}

// Give the real orders for planned moves. Returns how many were made. A box can still
// be full for a moment (a piece that left it in the plan hasn't left yet), so anything
// that fails is tried again after the rest.
function giveOrders(state, data, side, todo, record) {
  let made = 0;
  for (let round = 0; round < 3 && todo.length; round++) {
    const left = [];
    for (const m of todo) {
      const order = m.rail ? (s) => railMove(s, data, m.id, m.to) : (s) => moveUnit(s, data, m.id, m.to);
      if (apply(state, order)) { made += 1; if (record) record({ kind: m.rail ? 'rail' : 'move', side, unit: m.id, from: m.from, to: m.to }, state); }
      else left.push(m);
    }
    if (left.length === todo.length) break;
    todo = left;
  }
  return made;
}

// A piece the computer may move with planMoves (not a nation that can't attack, like
// Belgium, and not Heavy artillery, which aiGuns places).
const mobile = (data, u) => !isGun(data, u) && !(nationOf(data, u.nation).traits || []).some((t) => t.kind === 'cannot-attack');

// ---------------------------------------------------------------- Heavy artillery
// (RULES.md §20, docs/V2-PLAN.md §4.3; it copies ai_guns in tools/wfsim.py.)

// A scratch copy of the board where any of the side's fighting pieces may be scored as
// attackers (no phase, nothing used up this month), for looking ahead.
function lookAhead(state, data) {
  const s = copyState(state);
  for (const u of s.units) { u.attacked = false; u.railed = false; u.moved = false; }
  for (const r of Object.values(s.resources)) r.attacks = Math.max(1, r.attacks || 0);
  return { s, d: { ...data, phases: null } };
}

// The side's top `n` attack targets now, scored as the computer scores attacks
// (no noise, no gun bonus) as they would be with a gun's +1 and the best barrage the
// paying nation can afford.
export function gunTargets(state, data, side, n = 3) {
  const { s, d } = lookAhead(state, data);
  const skill = data.ai.skills[(state.aiSkill || {})[side] || 'standard'];
  const sup = (gunType(data) || {}).support || { columns: 1 };
  const month = currentMonth(state);
  const ipCost = data.combat.attackCost.single;
  const targets = new Set();
  for (const b of frontBoxes(s, d, side)) for (const t of boxesOf(d)[b].neighbours) if (s.boxes[t].owner !== side) targets.add(t);
  const scored = [];
  for (const target of targets) {
    let best = null;
    for (const nation of d.nations.nations.filter((x) => x.side === side).map((x) => x.id)) {
      const units = s.units.filter((u) => u.nation === nation && !isGun(d, u) && boxesOf(d)[target].neighbours.includes(u.box) &&
        s.boxes[u.box].owner === side && inSupply(s, d, u)).map((u) => u.id);
      if (!units.length) continue;
      const mun = Math.max(minBarrage(d, nation), Math.min(((s.resources[nation] || {}).munitions || 0) - ipCost, barrageMax(d, month, s, side)));
      const odds = oddsPreview(s, d, { target, units, munitions: mun, noGuns: true, extraShifts: [{ label: 'guns', value: sup.columns }] });
      if (odds.plan.ratioColumn === null || odds.plan.ratioColumn < 0) continue;
      const box = boxesOf(d)[target];
      const value = (box.vp > 0 ? box.vp : 1) + 0.5 * depthPast(d, target, side);
      const sc = odds.pTake * value - odds.attackerLoss * skill.lossWeight;
      if (best === null || sc > best) best = sc;
    }
    if (best !== null) scored.push({ target, score: best });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, n).map((x) => x.target);
}

// Steps through friendly territory from `from` to every territory it can reach.
function distances(state, data, from, side) {
  const dist = { [from]: 0 };
  const queue = [from];
  while (queue.length) {
    const b = queue.shift();
    for (const n of boxesOf(data)[b].neighbours) {
      if (!(n in dist) && state.boxes[n].owner === side) { dist[n] = dist[b] + 1; queue.push(n); }
    }
  }
  return dist;
}

// Move each gun towards a friendly territory next to one of the side's top 3 targets
// (and, with defensive fire, next to one of its 3 most threatened territories), one gun
// a spot: next door by road, else by a rail move the nation has left, else 1 step along
// the way. A gun never ends alone next to the enemy. Changes `state`.
export function aiGuns(state, data, side, record = null) {
  const t = gunType(data);
  if (!t) return;
  const guns = state.units.filter((u) => isGun(data, u) && sideOfNation(data, u.nation) === side && !u.moved && !u.railed);
  if (!guns.length) return;
  const want = {};
  for (const target of gunTargets(state, data, side)) {
    for (const b of boxesOf(data)[target].neighbours) if (state.boxes[b].owner === side) want[b] = (want[b] || 0) + 1;
  }
  if (t.defensiveFire) {
    const front = frontBoxes(state, data, side).sort((a, b) => threat(state, data, b) - threat(state, data, a)).slice(0, 3);
    for (const f of front) {
      for (const b of boxesOf(data)[f].neighbours) {
        if (state.boxes[b].owner === side && touchesEnemy(state, data, b, side)) want[b] = (want[b] || 0) + 1;
      }
    }
  }
  if (!Object.keys(want).length) return;
  const taken = new Set();
  const okEnd = (b, u) => stackRoom(state, data, b, u) > 0 && (fightersIn(state, data, b).length > 0 || !touchesEnemy(state, data, b, side));
  for (const gun of guns) {
    const u = state.units.find((x) => x.id === gun.id);
    const here = u.box;
    if (want[here] && !taken.has(here) && fightersIn(state, data, here).length) { taken.add(here); continue; }
    const dist = distances(state, data, here, side);
    const cands = Object.keys(want).filter((b) => !taken.has(b) && fightersIn(state, data, b).length && okEnd(b, u) && b in dist);
    if (!cands.length) continue;
    const dest = cands.reduce((a, b) => (want[b] > want[a] || (want[b] === want[a] && dist[b] < dist[a]) ? b : a));
    taken.add(dest);
    let to = null; let rail = false;
    if (boxesOf(data)[here].neighbours.includes(dest)) to = dest;
    else if ((state.resources[u.nation] || {}).rail > 0 && railTargets(state, data, u.id).includes(dest)) { to = dest; rail = true; }
    else {
      const path = pathTowards(state, data, here, dest, side);
      if (path && path.length && okEnd(path[0], u)) to = path[0];
    }
    if (!to) continue;
    const ok = apply(state, (s2) => (rail ? railMove(s2, data, u.id, to) : moveUnit(s2, data, u.id, to)));
    if (ok && record) record({ kind: rail ? 'rail' : 'move', side, unit: u.id, from: here, to }, state);
  }
}

// Planned attacks (V2-PLAN.md §4.3 buying): note a nation's best attack score this
// month (state.topScore[nation][month]); the War Office buys guns once it was above 0
// in one of the last 2 months. An attack a gun's +1 would make worth taking counts too.
export function notePlanned(state, nation, score) {
  const month = currentMonth(state);
  state.topScore = state.topScore || {};
  const mine = state.topScore[nation] = state.topScore[nation] || {};
  if (mine[month] === undefined) {
    for (const m of Object.keys(mine)) if (m < addMonths(month, -3)) delete mine[m];   // keep it small
    mine[month] = score;
  } else if (score > mine[month]) mine[month] = score;
}

// For a person's side (Auto-allocate buys guns by the same rule): the best score the
// computer would give any attack its pieces could make now, with and without a gun's +1.
export function recordPlanned(state, data, side) {
  if (!gunType(data) || !data.ai) return;
  const { s, d } = lookAhead(state, data);
  const skill = data.ai.skills.standard;
  const sup = (gunType(data).support || { columns: 1 }).columns;
  const month = currentMonth(state);
  const ipCost = data.combat.attackCost.single;
  const targets = new Set();
  for (const b of frontBoxes(s, d, side)) for (const t of boxesOf(d)[b].neighbours) if (s.boxes[t].owner !== side) targets.add(t);
  for (const nation of d.nations.nations.filter((x) => x.side === side && state.will[x.id] !== undefined).map((x) => x.id)) {
    const mun = Math.min(((s.resources[nation] || {}).munitions || 0) - ipCost, barrageMax(d, month, s, side));
    if (mun < 0) continue;
    for (const target of targets) {
      const units = s.units.filter((u) => u.nation === nation && !isGun(d, u) && boxesOf(d)[target].neighbours.includes(u.box) &&
        s.boxes[u.box].owner === side && inSupply(s, d, u)).map((u) => u.id);
      if (!units.length) continue;
      const plain = scoreAttack(s, d, side, nation, target, units, mun, skill);
      if (plain) notePlanned(state, nation, plain.score);
      if (mun >= minBarrage(d, nation) && !supportGun(s, d, side, target)) {
        const withGun = scoreAttack(s, d, side, nation, target, units, mun, skill, false, [{ label: 'guns', value: sup }]);
        if (withGun) notePlanned(state, nation, withGun.score);
      }
    }
  }
}

// ---------------------------------------------------------------- idle reserves
// (RULES.md §13) A side's pieces in rear territories (not touching the enemy) that
// haven't moved for data.ai.idle.turns months or more, haven't moved this month, and
// have no move queued in state.orders. Belgian pieces don't count.
export function idleRearUnits(state, data, side) {
  const front = new Set(frontBoxes(state, data, side));
  const queued = new Set((state.orders || []).filter((o) => o.kind === 'move').map((o) => o.unit));
  const turns = (data.ai.idle || {}).turns || 2;
  return state.units.filter((u) => sideOfNation(data, u.nation) === side && mobile(data, u) && !front.has(u.box) &&
    (u.idle || 0) >= turns && !u.moved && !u.railed && !queued.has(u.id));
}

// The side's weak front territories, most threatened first: threat (RULES.md §14)
// above data.ai.idle.weakThreatAbove.
export function weakFront(state, data, side) {
  const above = (data.ai.idle || {}).weakThreatAbove || 0;
  return frontBoxes(state, data, side).map((b) => ({ b, t: threat(state, data, b) }))
    .filter((x) => x.t > above).sort((a, b) => b.t - a.t).map((x) => x.b);
}

// Is auto-reinforce on for this side? Only for a person's side on a level that offers
// it (Recruit); the player can switch it off (state.autoReinforce, the ☰ menu).
export function autoReinforceOn(state, data, side) {
  if ((state.controllers || {})[side] !== 'human') return false;
  const level = ((data.ai || {}).levels || []).find((l) => l.id === state.level);
  if (!level || !level.autoReinforce) return false;
  const choice = (state.autoReinforce || {})[side];
  return choice === undefined ? true : Boolean(choice);
}

// Auto-reinforce (RULES.md §13, Recruit): send the side's idle rear pieces toward the
// most threatened front territories with the computer's own move logic (planMoves).
// Changes `state`; `record` as for aiMove. Returns how many pieces moved.
export function reinforceIdle(state, data, side, record = null) {
  const idle = idleRearUnits(state, data, side);
  if (!idle.length) return 0;
  const made = giveOrders(state, data, side, planMoves(copyState(state), data, side, new Set(idle.map((u) => u.id))), record);
  if (made) addLog(state, `Auto-reinforce: ${made} idle unit${made === 1 ? '' : 's'} moved up from the rear.`);
  return made;
}

// ---------------------------------------------------------------- 3. attack
// How many columns past the attacker's start line a box lies, toward the enemy's rear
// (0.5 VP per column). A box on the attacker's own side of the start line (one it lost
// and is taking back) gets no bonus, as in tools/wfsim.py.
function depthPast(data, boxId, side) {
  const cols = data.map.columns;
  const gap = cols.findIndex((c) => c.id === data.map.frontGapAfterColumn);
  const i = cols.findIndex((c) => c.id === boxesOf(data)[boxId].column);
  // the columns run from one side's rear to the other's: count away from my own rear
  const mineFirst = cols[0].side === side;
  const past = mineFirst ? i - gap : (gap + 1) - i;
  return Math.max(0, past);
}

// Historical urges (RULES.md §14 step 4).
function urge(data, side, nation, boxId, month) {
  const lane = data.map.lanes.find((l) => l.id === boxesOf(data)[boxId].lane).number;
  let bonus = 0;
  for (const u of data.ai.urges) {
    if ((u.side && u.side !== side) || (u.nation && u.nation !== nation)) continue;
    if (month < u.from || month > u.to) continue;
    if (u.box && u.box !== boxId) continue;
    if (u.lanes && !u.lanes.includes(lane)) continue;
    bonus += u.bonus;
  }
  return bonus;
}

// Score one possible attack (RULES.md §14 step 3). Returns null if not worth a look.
function scoreAttack(state, data, side, nation, target, units, munitions, skill, cardShift = false, extraShifts = []) {
  // asDefended: an empty territory is scored at 4:1 plus every shift, with the table's
  // expected losses, and needs 2:1 after shifts like any other attack, as tools/wfsim.py
  // scores it (RULES.md §8, §14). Without this the computer took every empty territory
  // as a free win, attacking far more often than the simulator (DECISIONS.md 4).
  const odds = oddsPreview(state, data, { target, units, munitions, cardShift, extraShifts, asDefended: true });
  if (!odds.plan.ok) return null;
  const minCol = data.combat.columns.findIndex((c) => c.label === skill.minColumn);
  if (odds.plan.finalColumn < minCol) return null;
  const box = boxesOf(data)[target];
  let value = box.vp > 0 ? box.vp : 1;
  value += 0.5 * depthPast(data, target, side);
  if (skill.nearbyVpShare) {
    for (const n of box.neighbours) {
      if (state.boxes[n].owner !== side && boxesOf(data)[n].vp > 0) value += boxesOf(data)[n].vp * skill.nearbyVpShare;
    }
  }
  const month = currentMonth(state);
  // Will lost: expected steps lost ÷ each nation's steps-per-Will.
  const defNation = (fightersIn(state, data, target)[0] || {}).nation;
  const enemyRate = defNation ? (nationOf(data, defNation).stepsPerWill || 2) : 2;
  const ownRate = nationOf(data, nation).stepsPerWill || 2;
  const willSwing = odds.defenderLoss / enemyRate - odds.attackerLoss / ownRate;
  const score = odds.pTake * (value + urge(data, side, nation, target, month)) + skill.attackWill * willSwing * 3 -
    skill.lossWeight * odds.attackerLoss - skill.munitionCost * munitions;
  return { score, odds };
}

// `record` as for aiMove: called after each attack with its result.
export function aiAttack(state, data, side, record = null) {
  const skill = data.ai.skills[(state.aiSkill || {})[side] || 'standard'];
  const month = currentMonth(state);
  const spent = {};
  for (let guard = 0; guard < 60; guard++) {
    let best = null;
    const targets = new Set();
    for (const b of frontBoxes(state, data, side)) for (const n of boxesOf(data)[b].neighbours) if (state.boxes[n].owner !== side) targets.add(n);
    for (const nation of data.nations.nations.filter((n) => n.side === side).map((n) => n.id)) {
      const res = state.resources[nation];
      // V2c: an attack uses 1 of the month's attacks and 1 IP from the stockpile
      // (the computer never attacks as a coalition), as tools/wfsim.py plays it
      const ipCost = data.combat.attackCost.single;
      if (!res || res.attacks < 1 || res.munitions < ipCost) continue;
      // stop at this month's Manpower + 2: the full Manpower, before any went to a
      // new unit (RULES.md §19.9), as tools/wfsim.py counts it
      if ((spent[nation] || 0) > res.rp + (res.unitMP || 0) + skill.stopLoss) continue;
      // A once-only commander shift (the Nivelle Method): the computer follows history
      // and uses it in the card's last month (April 1917), as tools/wfsim.py does.
      const shift = onceShift(state, data, nation);
      const cardShift = Boolean(shift && month >= cardById(data, shift.card).to);
      for (const target of targets) {
        const units = eligibleAttackers(state, data, target).filter((id) => state.units.find((u) => u.id === id).nation === nation);
        if (!units.length) continue;
        const maxMun = Math.min(res.munitions - ipCost, barrageMax(data, month, state, side));
        // Heavy artillery (§20, V2-PLAN §4.3): with a gun next to the target, always
        // fire a barrage of at least 1, so the gun counts
        // (the smallest barrage its guns need, minBarrage)
        const near = supportGun(state, data, side, target);
        const need = near ? minBarrage(data, near.nation) : 1;
        const gunNear = Boolean(near) && maxMun >= need;
        const sup = ((gunType(data) || {}).support || {}).columns || 0;
        for (let mun = gunNear ? need : 0; mun <= maxMun; mun++) {
          const s = scoreAttack(state, data, side, nation, target, units, mun, skill, cardShift);
          // planned attacks for buying guns: one a gun's +1 would make worth taking counts
          if (!s && sup && !gunNear && mun >= minBarrage(data, nation) && guard === 0) {
            const g = scoreAttack(state, data, side, nation, target, units, mun, skill, cardShift, [{ label: 'guns', value: sup }]);
            if (g) notePlanned(state, nation, g.score);
          }
          if (!s) continue;
          const { value: r, rng } = rngNext(state.rng);
          state.rng = rng;
          const noisy = s.score * (1 + (r * 2 - 1) * skill.noise);
          if (sup) notePlanned(state, nation, noisy);
          if (!best || noisy > best.score) best = { score: noisy, nation, target, units, mun: s.odds.plan.empty ? 0 : mun, cardShift, loss: s.odds.attackerLoss };
        }
      }
    }
    if (!best || best.score <= 0) break;
    const before = record ? unitsAt(state, best.units) : null;
    const out = resolveAttack(state, data, { target: best.target, units: best.units, munitions: best.mun, cardShift: best.cardShift });
    Object.assign(state, out.state);
    if (record) record({ kind: 'attack', side, target: best.target, units: best.units, munitions: best.mun, from: before, result: out.result }, state);
    spent[best.nation] = (spent[best.nation] || 0) + best.loss;
    if (state.over) break;
  }
}
