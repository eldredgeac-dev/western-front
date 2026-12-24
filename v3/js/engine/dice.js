// dice.js — what every piece in a battle hits on (RULES-V3 §4–§6), the order losses
// are taken in (§7), and the quick odds the battle board and the computer use.
//
// Every piece rolls one six-sided die and hits on its number or lower, so a piece
// that "hits on 2" hits a third of the time. One function, profile(), works out every
// number; the same function rolls the real dice and estimates the odds, so the board
// can never disagree with the battle.
import { LAND } from './state.js';

// What each piece hits on.
//   att, dfn: { unit: count } for the attacker and the defender (counts may be
//             fractions when estimating odds).
//   ctx: { dug, gas, storm, barrage (attacking guns with the creeping barrage),
//          landedArt (guns that came ashore this turn), bombard (dreadnoughts firing
//          from the sea, the turn of a landing), and what the generals change (§13,
//          generals.js battleEffects): infOn2, allInfOn2, noTrenches, extraCancel,
//          deep, steady, bombardOn }
//   D:   the data (unit numbers and rules.dice)
// Returns { A, D } — lists of { u, n (how many), on (hits on), p (chance) }.
export function profile(att, dfn, ctx, D) {
  const dice = D.rules.dice;
  const U = D.utype;
  const g = (o, u) => o[u] || 0;
  const inf = g(att, 'inf'), art = g(att, 'art'), cav = g(att, 'cav'), tank = g(att, 'tank'), air = g(att, 'air');
  const dair = g(dfn, 'air');
  // §6.3: an attack with a tank, or with gas, ignores "dug in" altogether.
  const isDug = !!ctx.dug && tank < 0.01 && !ctx.gas && !ctx.noTrenches;
  // §4 spotting: the side with more aircraft in the battle has its guns hit one higher.
  const aSpot = air > dair + 1e-9 ? dice.spottingBonus : 0;
  const dSpot = dair > air + 1e-9 ? dice.spottingBonus : 0;
  // §5 guns that came ashore this turn can't support infantry or cut wire.
  const guns = Math.max(0, art - (ctx.landedArt || 0));
  const A = [];
  const push = (list, u, n, on) => { if (n > 1e-9) list.push({ u, n, on, p: Math.max(0, on) / 6 }); };
  if (ctx.bombard) push(A, 'dn', ctx.bombard, ctx.bombardOn ?? dice.bombard);
  if (inf) {
    if (ctx.storm || ctx.allInfOn2) push(A, 'inf', inf, dice.stormtroopers);          // §8 stormtroopers
    else {
      const two = Math.min(inf, ctx.infOn2 || 0);                       // §13 on 2 without a gun
      const sup = two + Math.min(inf - two, guns);                      // §4 one gun, one infantry
      push(A, 'inf', sup, dice.supportedInfantry);
      push(A, 'inf', inf - sup, U.inf.attack);
    }
  }
  if (art) {
    const barr = Math.min(art, ctx.barrage || 0);                       // §8 creeping barrage
    push(A, 'art', barr, Math.min(dice.artilleryMax, U.art.attack + dice.barrageBonus + aSpot));
    push(A, 'art', art - barr, Math.min(dice.artilleryMax, U.art.attack + aSpot));
  }
  if (cav) push(A, 'cav', cav, isDug ? dice.cavalryAgainstDugIn : U.cav.attack);
  if (tank) push(A, 'tank', tank, U.tank.attack);
  if (air) push(A, 'air', air, U.air.attack);
  for (const u of ['dn', 'sub', 'tpt']) if (att[u]) push(A, u, att[u], U[u].attack);
  const Dl = [];
  const dinf = g(dfn, 'inf');
  if (dinf) {
    // §6.3 each attacking gun cancels "dug in" for one defending infantry.
    // §13 a general may make each gun cancel more, or none; 'steady' infantry hit on 3
    // whatever happens (so the guns are counted against the others first).
    const cancel = ctx.deep ? 0 : guns + Math.min(guns, ctx.extraCancel || 0);
    const steady = Math.min(dinf, ctx.steady || 0);
    const dugInf = steady + (isDug ? Math.max(0, dinf - steady - cancel) : 0);
    push(Dl, 'inf', dugInf, D.rules.dugIn.infantryDefence);
    push(Dl, 'inf', dinf - dugInf, U.inf.defence);
  }
  if (dfn.art) push(Dl, 'art', dfn.art, Math.min(dice.artilleryMax, U.art.defence + dSpot));
  for (const u of ['cav', 'tank', 'air', 'dn', 'sub', 'tpt']) if (dfn[u]) push(Dl, u, dfn[u], U[u].defence);
  return { A, D: Dl };
}

// §7 "Take losses": cheapest first; among pieces that cost the same, the one that
// hits least goes first.
export function lossOrder(prof, cost) {
  const best = {};
  for (const e of prof) best[e.u] = Math.min(best[e.u] ?? 1, e.p);
  const rank = (u) => (LAND.includes(u) ? LAND.indexOf(u) : 9);
  return Object.keys(best).sort((a, b) => (cost[a] - cost[b]) || (best[a] - best[b]) || (rank(a) - rank(b)));
}

// Remove 'hits' (may be a fraction) of pieces in loss order. Returns the PP removed.
function takeFrac(units, hits, order, cost) {
  let pp = 0;
  for (const u of order) {
    if (hits <= 0) break;
    const k = Math.min(units[u] || 0, hits);
    units[u] = (units[u] || 0) - k;
    hits -= k;
    pp += k * cost[u];
  }
  return pp;
}

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

// The normal curve's area below z (for "enough hits to kill every defender").
function erf(x) {
  // Abramowitz and Stegun 7.1.26 (good to about 1 part in 10 million).
  const sgn = x < 0 ? -1 : 1;
  x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return sgn * y;
}

// Quick odds (§7, and the computer, §12): follow the expected losses round by round
// (one round a turn) and use a normal curve for "enough hits to kill every defender".
// The defenders dig in after the first turn. Returns
// { p: chance to take it within 'turns' turns, aLoss, dLoss: PP each side loses }.
// With ctx.secondRound (§13) the first turn has two rounds. What only works this turn
// (gas, the generals' orders, a landing's warships and guns) stops after it.
export function estimate(att, dfn, ctx, D, turns = 3, digs = true) {
  const first = ctx.secondRound ? 2 : 1;
  const rounds = turns + first - 1;
  const cost = D.cost;
  const a = {}; const d = {};
  for (const [k, v] of Object.entries(att)) if (v) a[k] = v;
  for (const [k, v] of Object.entries(dfn)) if (v) d[k] = v;
  const d0 = sum(d);
  if (d0 <= 0) return { p: 1, aLoss: 0, dLoss: 0 };
  let mean = 0, vr = 0, aLoss = 0, dLoss = 0;
  for (let r = 0; r < rounds; r++) {
    if (sum(a) < 0.3) break;
    if (r === 1 && ctx.bombard) ctx = { ...ctx, bombard: 0 };       // warships fire once
    if (r === first) ctx = { ...ctx, dug: ctx.dug || digs, gas: false, landedArt: 0, noTrenches: false, allInfOn2: false };
    const { A, D: Dp } = profile(a, d, ctx, D);
    const ha = A.reduce((x, e) => x + e.n * e.p, 0);
    const hd = Dp.reduce((x, e) => x + e.n * e.p, 0);
    mean += ha;
    vr += A.reduce((x, e) => x + e.n * e.p * (1 - e.p), 0);
    aLoss += takeFrac(a, hd, lossOrder(A, cost), cost);
    dLoss += takeFrac(d, ha, lossOrder(Dp, cost), cost);
  }
  const alive = sum(a) >= 0.6 ? 1 : 0.4;
  const z = (mean - d0 + 0.5) / Math.sqrt(vr + 0.25);
  return { p: alive * 0.5 * (1 + erf(z / Math.SQRT2)), aLoss, dLoss };
}
