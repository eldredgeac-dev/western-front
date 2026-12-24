// battle.js — one round of battle (RULES-V3 §6.4, §7), taking losses, and capture.
// These change the working state s they are given; the exported actions in turn.js
// and moves.js copy the state first.
import { rollD6 } from '../../../js/engine/rng.js';
import { LAND, sideOf, other, active, stack, nland, nground, land, dug, tside, inc, note, total, canAttack } from './state.js';
import { profile, lossOrder } from './dice.js';
import { recordTaken } from './chronicle.js';
import { byNation, battleEffects, attackFailed, withEffect } from './generals.js';

// Roll one die for every piece. Returns { hits, dice: [{ u, on, rolls }] }.
export function rollDice(s, prof) {
  let hits = 0;
  const dice = [];
  for (const e of prof) {
    const rolls = [];
    for (let i = 0; i < Math.round(e.n); i++) {
      const r = rollD6(s.rng);
      s.rng = r.rng;
      rolls.push(r.roll);
      if (r.roll <= e.on) hits++;
    }
    dice.push({ u: e.u, on: e.on, rolls });
  }
  return { hits, dice };
}

// Remove k pieces of type u belonging to a side (from the nation with the most of
// them; 'nations' may limit who). Counts the losses for morale (§11.1).
export function removeType(s, loc, side, u, k = 1, nations = null) {
  let removed = 0;
  for (let i = 0; i < k; i++) {
    let best = null;
    for (const n in s.units[loc] || {}) {
      const c = s.units[loc][n][u] || 0;
      if (c <= 0 || sideOf(s, n) !== side || !active(s, n)) continue;
      if (nations && !nations.includes(n)) continue;
      if (!best || c > best.c || (c === best.c && n > best.n)) best = { c, n };
    }
    if (!best) break;
    const n = best.n;
    inc(s.units[loc][n], u, -1);
    if (!Object.keys(s.units[loc][n]).length) delete s.units[loc][n];
    inc(s.lost, n); inc(s.lostTotal, n);
    removed++;
    // a sunk dreadnought is a damaged one
    const left = ((s.units[loc] || {})[n] || {})[u] || 0;
    if (u === 'dn' && s.damaged[loc] && (s.damaged[loc][n] || 0) > left) s.damaged[loc][n] = left;
  }
  return removed;
}

// Take 'hits' losses for a side in a place. The default is §7 "Take losses":
// cheapest first. 'choose' (optional) is the player's own pick: { unit: count }.
// At sea, every undamaged dreadnought soaks up a hit first (§4, §5).
export function applyHits(s, D, loc, side, hits, prof, sea, nations = null, choose = null) {
  const lostByType = {};
  if (hits <= 0) return lostByType;
  if (sea) {
    for (const n in s.units[loc] || {}) {
      if (sideOf(s, n) !== side || (nations && !nations.includes(n))) continue;
      const k = s.units[loc][n].dn || 0;
      const dmg = (s.damaged[loc] || {})[n] || 0;
      const take = Math.min(k - dmg, hits);
      if (take > 0) {
        s.damaged[loc] = s.damaged[loc] || {};
        s.damaged[loc][n] = dmg + take;
        hits -= take;
        inc(lostByType, 'dn-damaged', take);
      }
    }
  }
  const order = [];
  if (choose) for (const u of Object.keys(choose)) for (let i = 0; i < choose[u]; i++) order.push(u);
  for (const u of lossOrder(prof, D.cost)) order.push(u);
  const have = () => stack(s, loc, side, null);
  if (choose) {
    for (const u of order) {
      if (hits <= 0) break;
      if ((have()[u] || 0) > 0 && removeType(s, loc, side, u, 1, nations)) { hits--; inc(lostByType, u); }
    }
  } else {
    for (const u of order) {
      while (hits > 0 && (have()[u] || 0) > 0) {
        if (!removeType(s, loc, side, u, 1, nations)) break;
        hits--; inc(lostByType, u);
      }
    }
  }
  return lostByType;
}

// How many attacking guns have the creeping barrage (§8: per nation).
export function barrageGuns(s, loc, side) {
  let k = 0;
  for (const n in s.units[loc] || {}) {
    if (sideOf(s, n) === side && s.tech[n].includes('barrage')) k += s.units[loc][n].art || 0;
  }
  return k;
}

// One round of battle (§7): everyone rolls at once, then each side takes its losses.
// extra: { gas, storm, landedArt, bombard } for this battle. sea: a sea battle.
// Returns the battle report for the battle board.
export function fightRound(s, D, loc, attSide, extra = {}, sea = false, choices = {}) {
  return applyRound(s, D, rollRound(s, D, loc, attSide, extra, sea), choices);
}

// The first half of a round: every piece rolls. Nothing is lost yet, so the screen
// can show the dice and let the player choose their losses. Returns the "roll"
// (plain data, kept in the state as s.roll while it waits).
export function rollRound(s, D, loc, attSide, extra = {}, sea = false) {
  const ds = other(attSide);
  let att, dfn, attNations = null;
  const ctx = { ...extra };
  if (sea) {
    // only nations that may attack open fire (§9 Britain before its war; mutinies)
    attNations = Object.keys(s.units[loc] || {}).filter((n) => sideOf(s, n) === attSide && canAttack(s, D, n));
    att = {};
    for (const n of attNations) for (const [u, k] of Object.entries(s.units[loc][n])) att[u] = (att[u] || 0) + k;
    dfn = stack(s, loc, ds);
  } else {
    att = land(s, loc, attSide);
    dfn = land(s, loc, ds);
    ctx.dug = dug(s, loc) && tside(s, loc) === ds;
    ctx.barrage = barrageGuns(s, loc, attSide);
    Object.assign(ctx, battleEffects(s, D, loc, byNation(s, loc, attSide), byNation(s, loc, ds), s.battles[loc]));
  }
  const { A, D: Dp } = profile(att, dfn, ctx, D);
  const ra = rollDice(s, A);
  const rd = rollDice(s, Dp);
  return { loc, sea, attacker: attSide, ctx, A, Dp, attNations, attPieces: att, defPieces: dfn, ra, rd };
}

// The second half: each side takes the hits it was dealt (the player's own pick in
// choices[side], otherwise cheapest first). Returns the battle report.
export function applyRound(s, D, r, choices = {}) {
  const { loc, sea, attacker: attSide, ctx, A, Dp, attNations, ra, rd } = r;
  const ds = other(attSide);
  const before = {};
  for (const n in s.units[loc] || {}) if (sideOf(s, n) === attSide) before[n] = total(s.units[loc][n]);
  const lostA = applyHits(s, D, loc, attSide, rd.hits, A, sea, attNations, choices[attSide]);
  const lostD = applyHits(s, D, loc, ds, ra.hits, Dp, sea, null, choices[ds]);
  for (const n in before) {
    const k = before[n] - total((s.units[loc] || {})[n] || {});
    if (k > 0) inc(s.lostAttacking, n, k);
  }
  return {
    loc, sea, attacker: attSide, turn: s.t,
    ctx: { dug: !!ctx.dug, gas: !!ctx.gas, storm: !!ctx.storm, landing: !!ctx.landedArt || !!ctx.bombard, generals: ctx.generals || [] },
    attackerDice: ra.dice, defenderDice: rd.dice,
    attackerHits: ra.hits, defenderHits: rd.hits,
    attackerLost: lostA, defenderLost: lostD,
  };
}

// Clear one side's pieces from a place (changes s).
function clearSide(s, loc, side, kinds = null) {
  for (const n of Object.keys(s.units[loc] || {})) {
    if (sideOf(s, n) !== side) continue;
    for (const u of Object.keys(s.units[loc][n])) {
      if (!kinds || kinds.includes(u)) { delete s.units[loc][n][u]; }
    }
    if (!Object.keys(s.units[loc][n]).length) delete s.units[loc][n];
  }
}

// Fight one round of a land battle and settle what happens next (§6.4):
// the defenders' ground pieces gone → capture (aircraft can't hold a territory, §4);
// the attackers' gone → the battle ends; otherwise the territory is contested.
// Returns the report (with .outcome).
export function resolveLand(s, D, tid, attSide, extra = {}, choices = {}) {
  const r = rollLand(s, D, tid, attSide, extra);
  return finishLand(s, D, tid, attSide, r, choices);
}

// The roll of a land battle, or null when no round is fought (one side has no
// pieces that fight).
export function rollLand(s, D, tid, attSide, extra = {}) {
  const ds = other(attSide);
  if (nland(s, tid, ds) > 0 && nground(s, tid, attSide) > 0) return rollRound(s, D, tid, attSide, extra, false);
  return null;
}

// Take the losses of a land battle's roll (if there was one) and settle what happens.
export function finishLand(s, D, tid, attSide, r, choices = {}) {
  const ds = other(attSide);
  let report = { loc: tid, sea: false, attacker: attSide, turn: s.t, attackerHits: 0, defenderHits: 0, attackerLost: {}, defenderLost: {} };
  if (r) report = applyRound(s, D, r, choices);
  if (nground(s, tid, attSide) === 0) {
    delete s.contested[tid];
    clearSide(s, tid, attSide);          // stray attacking aircraft are lost (as tools/gwsim.py)
    report.outcome = 'repulsed';
    note(s, D, `The attack on ${D.terr[tid].name} fails.`);
    return report;
  }
  if (nground(s, tid, ds) === 0) {
    clearSide(s, tid, ds);               // §4 defending aircraft are lost with the ground
    capture(s, D, tid, attSide);
    report.outcome = 'captured';
    return report;
  }
  s.contested[tid] = attSide;
  report.outcome = 'contested';
  return report;
}

// §6.4 a territory changes hands. Land that first belonged to a nation of the
// capturing side goes back to it; otherwise to the nation with the most land pieces
// in the attack. Morale changes (§11.1). 'givenUp': nobody fought for it (§13).
export function capture(s, D, tid, side, givenUp = false) {
  const prev = s.owner[tid];
  const orig = s.orig[tid];
  let nu;
  if (sideOf(s, orig) === side && active(s, orig)) nu = orig;
  else {
    let best = null;
    for (const n of D.natIds) {           // ties go to the first nation in nations.json
      if (sideOf(s, n) !== side) continue;
      let k = 0;
      for (const u of LAND) k += ((s.units[tid] || {})[n] || {})[u] || 0;
      if (k > 0 && (!best || k > best.k)) best = { n, k };
    }
    nu = best ? best.n : prev;
  }
  s.owner[tid] = nu;
  s.held[tid] = s.phaseNo;
  recordTaken(s, tid, side);
  delete s.contested[tid];
  if (!s.captured.includes(tid)) s.captured.push(tid);
  const t = D.terr[tid];
  const mr = D.rules.morale;
  if (givenUp && t.vc && prev in s.morale && withEffect(s, D, prev, 'no-morale-if-given-up')) {
    note(s, D, `${D.nat[prev].name} gives up ${t.vcName || t.name} in good order: no morale lost.`);
  } else if (prev in s.morale) {
    if (D.nat[prev].capital === tid) s.morale[prev] += mr.lostCapital;
    else if (t.vc) s.morale[prev] += mr.lostVc;
  }
  if (nu in s.morale && t.vc) s.morale[nu] = Math.min(mr.max, s.morale[nu] + mr.tookVc);
  note(s, D, `${D.nat[nu].name} takes ${t.name}.`);
}

// §13 the turn's fighting at tid is over and the attackers didn't take it: their
// generals pay. An extra infantry lost can end the battle. Returns the nation that
// mutinies, or null. 'who' is the nations that attacked.
export function payForFailure(s, D, tid, side, who, rep) {
  if (rep.outcome === 'captured') return null;
  const r = attackFailed(s, D, tid, who, (n) => {
    const k = removeType(s, tid, side, 'inf', 1, [n]);
    if (k) { inc(s.lostAttacking, n, k); inc(rep.attackerLost, 'inf', k); }
    return k;
  });
  rep.notes = r.notes;
  if (rep.outcome === 'contested' && nground(s, tid, side) === 0) {
    delete s.contested[tid];
    clearSide(s, tid, side);
    rep.outcome = 'repulsed';
  }
  return r.mutiny;
}

// A sea battle: one round (§5).
export function seaBattle(s, D, sea, side, choices = {}) {
  return finishSea(s, D, sea, side, rollRound(s, D, sea, side, {}, true), choices);
}

export function finishSea(s, D, sea, side, r, choices = {}) {
  const rep = applyRound(s, D, r, choices);
  rep.outcome = stack(s, sea, other(side)) && Object.keys(stack(s, sea, other(side))).length ? 'goes on' : 'cleared';
  return rep;
}
