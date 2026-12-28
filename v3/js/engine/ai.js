// ai.js — the computer player (RULES-V3 §12). It plays the same way as the
// simulator tools/gwsim.py, so the two can be checked against each other
// (tools/gw-par.mjs), but every move it makes goes through the engine's own rules:
// research, buy, attack moves, landings, other moves, rail and placing all call the
// same functions a player's taps call, and those refuse anything illegal.
//
// All its settings are in data/v3/ai.json (openings, buy mixes, research, levels and
// "plan"), so it names no place itself.
import { LAND, other, sideOf, active, tside, passable, canAttack, stack, land, nland, ships, dug,
  nbrs, frontier, noEnemyFleet, vcs, rand, free, total, count, year } from './state.js';
import { T } from './data.js';
import { estimate } from './dice.js';
import { barrageGuns } from './battle.js';
import { fundResearch, buy, unlocked, buyOptions, placeSpots, shipSpots, placeUnit } from './economy.js';
import { attackMove, withdraw, landing, seaMove, declareSeaBattle, useGas, useStorm, otherMove, railMove,
  transportRoom, railLeft, giveOrder } from './moves.js';
import { byNation, battleEffects, orderProblem, mayAttack, railIntoBattle, withEffect, working, usedUp } from './generals.js';
import { endStep, answer } from './turn.js';

const P = (D) => D.ai.plan;
const level = (s, D, side) => D.ai.levels.find((l) => l.id === s.levels[side]);
const opening = (s, D, side) => D.ai.openings[side].find((o) => o.id === s.ai.opening[side]);
const frontOf = (D, tid, src) => {
  const f = D.terr[tid].front;
  if (f !== 'home') return f;
  return src ? (D.terr[src].front !== 'home' ? D.terr[src].front : P(D).homeFront) : P(D).homeFront;
};

// How much a front matters to the computer now: the opening's weights until its
// date, then even; once a nation is out, the 'pivot' weights (§12).
export function weight(s, D, side, front) {
  for (const pv of P(D).pivot) {
    if (pv.side !== side || !s.out[pv.whenOut]) continue;
    if (front in pv.weights) return pv.weights[front];
    if (pv.otherFronts !== 'opening') return pv.otherFronts;
  }
  const op = opening(s, D, side);
  if (s.t <= T(D, op.until)) return op.weights[front] ?? 1.0;
  return 1.0;
}

// How many turns this side has left to fight, counting this one (the computer knows
// the armistice is coming): 3 or more means "no hurry".
export function turnsLeft(s, D) {
  return D.turns.length - s.t;
}

// The war's very last half-turn: nobody moves after it, so nothing need be held back.
export function lastMove(s, D, side) {
  return turnsLeft(s, D) === 1 && side === D.rules.sideOrder[D.rules.sideOrder.length - 1];
}

// What a target is worth: its PP, victory city and capital, doubled for liberating
// your own side's land, times how much its front matters.
export function value(s, D, tid, side, src = null) {
  const t = D.terr[tid];
  const V = P(D).value;
  let v = t.pp + V.city * (t.vc ? 1 : 0) + V.capital * (t.capital && D.nat[s.orig[tid]].major ? 1 : 0);
  const f = t.front !== 'home' ? t.front : (src ? D.terr[src].front : P(D).homeFront);
  if (sideOf(s, s.orig[tid]) === side) v *= 2;
  return v * weight(s, D, side, f) + 0.5;
}

// ── Events (§12) ──
export function chooseEvent(s, D, e) {
  if (e.kind === 'schlieffen') return opening(s, D, sideOf(s, e.chooser)).choices[e.id];
  if (e.kind === 'italy') {
    const tr = P(D).trentino;
    const hurt = tr.watch.some((t) => tside(s, t) === other(sideOf(s, e.chooser)) || t in s.contested);
    return hurt || rand(s) < tr.chance ? e.options[0].id : e.options[1].id;
  }
  if (e.kind === 'unrestricted') {
    const u = P(D).unrestricted;
    const side = sideOf(s, e.chooser);
    let subs = 0;
    for (const sea of D.seaIds) subs += ships(s, sea, side, 'sub');
    const behind = vcs(s, D, side) <= u.behindAtMostVc;
    const p = u.base + u.perUboat * Math.min(subs, u.uboatsAtMost) + (behind ? u.behind : 0);
    return rand(s) < p ? e.options[0].id : e.options[1].id;
  }
  if (e.kind === 'general-offer') {
    const ins = P(D).generals.instead[e.id];
    return ins && s.morale[e.nation] <= ins.moraleAtMost ? ins.choose : e.historical;
  }
  return e.options[0].id;
}

// ── Defence: threat and garrisons ──
export function threat(s, D, tid, side) {
  const en = other(side);
  const ks = [];
  for (const m of nbrs(s, D, tid, en)) if (tside(s, m) === en || m in s.contested) ks.push(nland(s, m, en));
  for (const sea of D.terr[tid].seas) {          // landings: 2 pieces per enemy transport
    const tp = ships(s, sea, en, 'tpt');
    if (tp) ks.push(2 * tp);
  }
  if (!ks.length) return 0;
  return Math.max(Math.max(...ks), 0.5 * ks.reduce((a, b) => a + b, 0));
}

// The Central Powers hold enough cities to win at the end of this turn (§11.3), and this
// is the Entente's only half-turn to take one back.
export function mustRetake(s, D, side) {
  const V = D.rules.victory;
  return side === D.rules.sideOrder[D.rules.sideOrder.length - 1] && V.atOnce.includes('cp') && vcs(s, D, 'cp') >= V.cpWinAtLeast;
}

export function garrison(s, D, tid, side) {
  const g = P(D).garrison;
  if (lastMove(s, D, side)) return 0;
  if (mustRetake(s, D, side) && !D.terr[tid].vc) return 0;      // only its own cities stay manned
  let th = threat(s, D, tid, side);
  const t = D.terr[tid];
  if (t.capital && D.nat[s.orig[tid]].major) th = Math.max(th, g.capitalAtLeast);
  if (th === 0) return 0;
  let k = t.capital ? g.capital : t.vc ? g.vc : g.other;
  if (weight(s, D, side, frontOf(D, tid)) >= g.mainFrontWeight && !t.capital) k *= g.mainFrontFactor;
  k *= level(s, D, side).caution;                 // a timid level keeps more men at home
  return Math.max(1, Math.ceil(th * k));
}

// The pieces in a place as [nation, unit, count], always in the same order: by nation, then
// infantry, cavalry, guns, aircraft, tanks (as gwsim's in_order, so both pick the same ones).
function inOrder(s, D, tid) {
  const out = [];
  const place = s.units[tid] || {};
  for (const n of D.natIds) for (const u of LAND) if (place[n]?.[u] > 0) out.push([n, u, place[n][u]]);
  return out;
}

// Pieces that can leave a territory to attack: everything above the garrison, guns
// first. A list of [nation, unit] (one entry per piece).
export function surplus(s, D, tid, side) {
  const need = garrison(s, D, tid, side);
  const pieces = [];
  for (const [n, u, k] of inOrder(s, D, tid)) {
    if (sideOf(s, n) !== side || !canAttack(s, D, n)) continue;
    for (let i = 0; i < k; i++) pieces.push([n, u]);
  }
  const rank = { art: 0, tank: 1, air: 1, cav: 2, inf: 3 };
  pieces.sort((a, b) => rank[a[1]] - rank[b[1]]);
  return pieces.slice(0, Math.max(0, nland(s, tid, side) - need));
}

// Steps through own land to the nearest territory next to the enemy.
export function distToFront(s, D, tid, side) {
  const seen = new Set([tid]);
  const q = [[tid, 0]];
  while (q.length) {
    const [x, d] = q.shift();
    if (frontier(s, D, x, side).length) return d;
    for (const m of nbrs(s, D, x, side)) {
      if (!seen.has(m) && tside(s, m) === side) { seen.add(m); q.push([m, d + 1]); }
    }
  }
  return 9;
}

// ── Research (§8) ──
export function aiResearch(s, D, side) {
  for (const n of D.majors) {
    if (sideOf(s, n) !== side || !active(s, n)) continue;
    for (const [pid, start] of D.ai.research[n] || []) {
      const p = D.proj[pid];
      if (s.tech[n].includes(pid) || s.t < T(D, start)) continue;
      if (p.who && !p.who.includes(n)) continue;
      const c = p.costPerTurn + ((p.extraCost || {})[n] || 0);
      if (s.treasury[n] >= c + P(D).researchReserve) { fundResearch(s, D, n, pid); break; }
    }
  }
}

// The nation's usual mix, or the defensive one (mostly infantry) while its own land is
// short of the garrisons it needs: the bigger the gap, the more it leans that way.
export function buyMix(s, D, n, side) {
  const usual = D.ai.buy[n] || (D.nat[n].major ? D.ai.buy.default : D.ai.buy.minor);
  let gap = 0;
  for (const t of placeSpots(s, D, n)) gap += Math.max(0, garrison(s, D, t, side) - nland(s, t, side));
  const canBuy = s.treasury[n] / D.cost.inf;
  const lean = canBuy > 0 ? Math.min(1, gap / canBuy) : 0;
  const mix = {};
  for (const u of new Set([...Object.keys(usual), ...Object.keys(D.ai.buy.pressed)])) {
    mix[u] = (1 - lean) * (usual[u] || 0) + lean * (D.ai.buy.pressed[u] || 0);
  }
  return mix;
}

// ── Buying (§12): a fixed mix per nation; ships where the plan needs them ──
export function aiBuy(s, D, side) {
  const F = P(D).fleet;
  s.ai.plan = {};
  for (const n of D.natIds) {
    if (sideOf(s, n) !== side || !active(s, n)) continue;
    const plan = (s.ai.plan[n] = []);
    const opts = buyOptions(s, D, n);
    const order = (u, k, sea = null) => { buy(s, D, n, u, k); plan.push([u, k, sea]); };
    if (n === F.grandFleet) {
      const gdn = F.dreadnoughtWatch.reduce((a, sea) => a + ships(s, sea, other(side), 'dn'), 0);
      const ndn = ships(s, F.homeSea, side, 'dn');
      if (gdn >= ndn && s.treasury[n] >= D.cost.dn && opts.includes('dn')) order('dn', 1, F.homeSea);
      const tp = F.transports;
      if (tp.nation === n && s.ai.opening[side] === tp.opening && s.t >= T(D, tp.from) &&
          ships(s, tp.sea, side, 'tpt') < tp.atMost && s.treasury[n] >= D.cost.tpt && opts.includes('tpt')) {
        order('tpt', 1, tp.sea);
      }
    }
    if (n === F.uboats && opts.includes('sub')) {
      const us = F.uboatShare;
      const share = s.unrestricted !== null ? us.unrestricted : (s.t >= T(D, us.from) ? us.share : 0);
      const k = Math.floor(Math.floor(s.treasury[n] * share) / D.cost.sub);
      if (k) order('sub', k, F.homeSea);
    }
    const mix = buyMix(s, D, n, side);
    const allowed = Object.entries(mix).filter(([u]) => D.utype[u] && unlocked(s, D, n, u));
    const spent = {};
    let spentAll = 0;
    while (s.treasury[n] >= 3) {
      let best = null;
      for (const [u, sh] of allowed) {
        const c = D.cost[u];
        if (c > s.treasury[n] || sh <= 0) continue;
        const deficit = sh * (spentAll + c) - (spent[u] || 0);
        if (!best || deficit > best.d) best = { d: deficit, u };
      }
      if (!best) break;
      spent[best.u] = (spent[best.u] || 0) + D.cost[best.u];
      spentAll += D.cost[best.u];
      order(best.u, 1);
    }
  }
}

// ── Placing (§12): fill the most worrying gap first (capitals count double), then the
// front that matters most ──
export function aiPlace(s, D, side) {
  for (const n of Object.keys(s.ai.plan || {})) {
    const spots = placeSpots(s, D, n);
    const sea = shipSpots(s, D, n);
    for (const [u, k, where] of s.ai.plan[n]) if (where && sea.includes(where)) placeUnit(s, D, n, u, where, k);
    if (!spots.length) continue;
    const have = {};
    for (const t of spots) have[t] = nland(s, t, side);
    const score = (t) => {
      const T0 = D.terr[t];
      const gap = garrison(s, D, t, side) - have[t];
      const imp = T0.capital || T0.vc ? 2 : 1;
      const fr = frontier(s, D, t, side).length ? 1 : 0;
      return Math.max(0, gap) * imp * 5 + 1.5 * fr * weight(s, D, side, frontOf(D, t))
        - distToFront(s, D, t, side) + rand(s) * 0.5;
    };
    // One kind at a time, in the order first bought (as gwsim.py does): the first pieces
    // placed go where the need is greatest.
    const pieces = {};
    for (const [u, k, where] of s.ai.plan[n]) if (!where) pieces[u] = (pieces[u] || 0) + k;
    for (const [u, k] of Object.entries(pieces)) {
      for (let i = 0; i < k; i++) {
        let best = null;
        for (const t of spots) { const v = score(t); if (!best || v > best.v) best = { v, t }; }
        placeUnit(s, D, n, u, best.t, 1);
        have[best.t]++;
      }
    }
  }
  s.ai.plan = {};
}

// ── The fleets (§5), kept simple ──
function moveShips(s, D, a, b, side, u, k = null) {
  for (const n of Object.keys(s.units[a] || {})) {
    if (sideOf(s, n) !== side) continue;
    const c = free(s, a, n, u);
    if (!c) continue;
    const m = k === null ? c : Math.min(c, k);
    seaMove(s, D, { from: a, to: b, nation: n, unit: u, count: m });
    if (k !== null) return;
  }
}

function seaAttack(s, D, sea, side) {
  if (!total(stack(s, sea, other(side))) || !total(stack(s, sea, side))) return;
  const F = P(D).fleet;
  if (side !== sideOf(s, F.uboats) && !canAttack(s, D, F.grandFleet)) return;   // as gwsim: the Grand Fleet leads
  try { declareSeaBattle(s, D, sea); } catch (err) { /* none of its ships may attack this turn */ }
}

export function aiFleet(s, D, side) {
  const F = P(D).fleet;
  const dn = (sea, sd) => ships(s, sea, sd, 'dn');
  if (side === sideOf(s, F.uboats)) {
    const gd = dn(F.fleetBase, side), bd = dn(F.homeSea, other(side)), nd = dn(F.homeSea, side);
    if (nd && bd && s.ai.contestedSea[F.homeSea]) {
      if (nd < bd * F.retreatBelow) moveShips(s, D, F.homeSea, F.fleetBase, side, 'dn');
      else seaAttack(s, D, F.homeSea, side);
    } else if (gd && s.t >= T(D, F.sortieFrom)) {
      const sortie = gd >= bd * F.sortieAt || (gd >= bd * F.gambleAt && rand(s) < F.gambleChance);
      if (sortie) {
        moveShips(s, D, F.fleetBase, F.homeSea, side, 'dn');
        seaAttack(s, D, F.homeSea, side);
        if (!('jutland' in s.fired)) s.fired.jutland = s.t;
      }
    }
    moveShips(s, D, F.homeSea, F.raidSea, side, 'sub');
  } else {
    if (dn(F.homeSea, other(side)) && dn(F.homeSea, side)) seaAttack(s, D, F.homeSea, side);
    const subs = ships(s, F.raidSea, other(side), 'sub');
    const gtot = dn(F.fleetBase, other(side)) + dn(F.homeSea, other(side));
    if (subs >= 2 && dn(F.homeSea, side) > gtot + 1 && dn(F.raidSea, side) < 2) {
      moveShips(s, D, F.homeSea, F.raidSea, side, 'dn', 1);
    }
    if (subs && dn(F.raidSea, side)) seaAttack(s, D, F.raidSea, side);
    if (dn(F.medSea, other(side)) && dn(F.medSea, side) >= 2) seaAttack(s, D, F.medSea, side);
  }
}

// ── Attacks (§12) ──
// Pieces that can reach a target: from next door (1 move), cavalry, tanks and
// aircraft from 2 away through own land. A list of [source, [nation, unit]].
function sourcesFor(s, D, target, side, avail) {
  const out = [];
  const own = (m) => tside(s, m) === side && !(m in s.contested) && !s.captured.includes(m);
  const near = nbrs(s, D, target, side).filter(own);
  for (const src of near) for (const p of avail[src] || []) out.push([src, p]);
  const two = new Set();
  for (const src of near) {
    for (const m of nbrs(s, D, src, side)) if (m !== target && !near.includes(m) && own(m)) two.add(m);
  }
  for (const src of [...two].sort()) {
    for (const p of avail[src] || []) if (['cav', 'tank', 'air'].includes(p[1])) out.push([src, p]);
  }
  return out;
}

// The odds the battle board would show (§7): dug in, and the guns with the creeping
// barrage. 'extra' is a list of [source, [nation, unit]] on top of the pieces already
// there. Looks no further ahead than the armistice.
function boardOdds(s, D, tid, side, dfn, extra, orders = {}, turns = 3) {
  const force = land(s, tid, side);
  let barrage = barrageGuns(s, tid, side);
  for (const [, [n, u]] of extra) {
    force[u] = (force[u] || 0) + 1;
    if (u === 'art' && s.tech[n]?.includes('barrage')) barrage++;
  }
  const att = byNation(s, tid, side);
  for (const [, [n, u]] of extra) (att[n] = att[n] || {})[u] = (att[n][u] || 0) + 1;
  const ctx = { dug: dug(s, tid) && tside(s, tid) === other(side), barrage,
    ...battleEffects(s, D, tid, att, byNation(s, tid, other(side)), { orders }) };
  return { ...estimate(force, dfn, ctx, D, Math.min(turns, turnsLeft(s, D))), size: total(force) };
}

// The chance of taking a battle this turn as it stands.
function chanceNow(s, D, tid, side) {
  return boardOdds(s, D, tid, side, land(s, tid, other(side)), [], {}, 1).p;
}

// A nation in this attack whose general's unused order would make it a good gamble
// this turn (§13): then the attack goes in even though the plain odds are poor.
function orderWorthIt(s, D, tid, side, take) {
  return [...new Set(take.map(([, [m]]) => m))].some((n) => orderWorth(s, D, tid, side, n, take, true) > 0);
}

// What a nation's general's unused order is worth in this battle, this turn: a better
// chance, or fewer PP lost. 0 when it isn't worth giving (ai.json plan.generals).
function orderWorth(s, D, tid, side, n, take = [], starting = false) {
  const g = withEffect(s, D, n, 'order');
  const want = g && P(D).generals.orders[g.id];
  if (!want || usedUp(s, D, g) || s.morale[n] < want.morale) return 0;
  const dfn = land(s, tid, other(side));
  const plain = boardOdds(s, D, tid, side, dfn, take, {}, 1);
  const ordered = boardOdds(s, D, tid, side, dfn, take, { [n]: g.id }, 1);
  const gain = ordered.p - plain.p;
  const saves = plain.aLoss - ordered.aLoss;
  const need = (starting && want.startChance) || want.chance;
  if (ordered.p < need || (gain < want.gain && saves < want.saves)) return 0;
  return gain + saves / 20;
}

// A nation low on morale whose general pays morale for a failed attack on tid (§13).
function cantAffordToFail(s, D, n, tid) {
  const g = working(s, D, n);
  const e = g && g.effect;
  return !!(e && e.kind !== 'order' && e.fail && e.fail.morale && e.at.includes(tid) && s.morale[n] <= P(D).generals.failMorale);
}

// The best neighbour to withdraw to: the one that needs the men most.
function retreatTo(s, D, tid, side) {
  let best = null;
  for (const m of D.terr[tid].neighbours) {
    if (tside(s, m) !== side || m in s.contested) continue;
    const v = garrison(s, D, m, side) - nland(s, m, side);
    if (!best || v > best.v) best = { v, m };
  }
  return best && best.m;
}

// Move the chosen pieces in. Like gwsim.py's commit(), a piece listed twice is
// moved only if one is still there.
function commit(s, D, tid, take, used) {
  for (const [src, [n, u]] of take) {
    const key = `${src}|${n}|${u}`;
    used[key] = (used[key] || 0) + 1;
    const target = tside(s, tid) === other(s.side) || s.contested[tid] === s.side;
    if (target && free(s, src, n, u) > 0) attackMove(s, D, { from: src, to: tid, nation: n, unit: u, count: 1 });
  }
}

export function aiAttacks(s, D, side) {
  const A = P(D).attack;
  const en = other(side);
  const lvl = level(s, D, side);
  // 1. Battles already going on: keep going, or withdraw (§6.4).
  for (const tid of Object.keys(s.battles)) {
    const r = boardOdds(s, D, tid, side, land(s, tid, en), []);
    const tired = Object.keys(byNation(s, tid, side)).some((n) => cantAffordToFail(s, D, n, tid)) &&
      chanceNow(s, D, tid, side) < P(D).generals.failChance;
    if (((r.p < A.withdrawBelow && r.dLoss < r.aLoss * A.withdrawLossRatio) || tired) && !lastMove(s, D, side) && !(mustRetake(s, D, side) && D.terr[tid].vc)) {
      const back = retreatTo(s, D, tid, side);
      if (back) withdraw(s, D, tid, back);
    }
  }
  // 2. New attacks, best targets first.
  const avail = {};
  for (const t of D.terrIds) if (tside(s, t) === side && !(t in s.contested)) avail[t] = surplus(s, D, t, side);
  const targets = [];
  for (const tid of D.terrIds) {
    if (tside(s, tid) !== en || !passable(s, tid, side) || tid in s.contested) continue;
    if (D.nat[s.owner[tid]].placesAt) continue;
    const src = nbrs(s, D, tid, side).find((m) => tside(s, m) === side);
    if (src === undefined) continue;
    targets.push([value(s, D, tid, side, src) * (1 + A.targetJitter * rand(s)), tid]);
  }
  for (const tid of Object.keys(s.battles)) targets.push([value(s, D, tid, side) * A.reinforceBonus, tid]);
  const urgent = mustRetake(s, D, side);
  if (urgent) {                                            // a city back now, or the war is lost: the likeliest first
    for (const x of targets) {
      if (!D.terr[x[1]].vc) continue;
      const all = sourcesFor(s, D, x[1], side, avail).filter(([, [n]]) => mayAttack(s, D, n, x[1]));
      x[0] += 1000 * (1 + boardOdds(s, D, x[1], side, land(s, x[1], en), all, {}, 1).p);
    }
  }
  targets.sort((a, b) => (b[0] - a[0]) || (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0));
  const used = {};
  const order = { art: 0, tank: 1, inf: 2, air: 3, cav: 4 };
  for (const [, tid] of targets) {
    const inBattle = tid in s.battles;
    if (!inBattle && tside(s, tid) !== en) continue;      // taken already this turn
    let cand = sourcesFor(s, D, tid, side, avail).filter(([src, [n, u]]) =>
      (used[`${src}|${n}|${u}`] || 0) < avail[src].filter((p) => p[0] === n && p[1] === u).length);
    const dfn = land(s, tid, en);
    if (total(dfn)) cand = cand.filter(([, [n]]) => mayAttack(s, D, n, tid) && (!cantAffordToFail(s, D, n, tid) || lastMove(s, D, side) || urgent));
    if (!total(dfn) && !stack(s, tid, en, ['air']).air) {
      if (!cand.length) continue;
      let best = cand[0];
      for (const c of cand) if (D.cost[c[1][1]] < D.cost[best[1][1]]) best = c;
      commit(s, D, tid, [best], used);                     // walk in with one piece
      continue;
    }
    cand = cand.map((c, i) => [c, i]).sort((a, b) => (order[a[0][1][1]] - order[b[0][1][1]]) || (a[1] - b[1])).map((x) => x[0]);
    const take = [];
    let r = { p: 0, aLoss: 0, dLoss: 0, size: 0 };
    for (const c of cand) {
      take.push(c);
      if (take.length % 2 === 0 || take.length === cand.length) {
        r = boardOdds(s, D, tid, side, dfn, take, {}, urgent && D.terr[tid].vc ? 1 : 3);
        if (r.p >= A.enough) break;
      }
    }
    if (!take.length && !inBattle) continue;
    const w = weight(s, D, side, frontOf(D, tid));
    const grind = r.dLoss > r.aLoss * A.grindRatio && w >= A.grindWeight && r.size >= total(dfn);
    const needP = lvl.minChance + (w < 1 ? A.weakFrontExtra : 0);
    const lastChance = (lastMove(s, D, side) || (urgent && D.terr[tid].vc)) && r.p >= A.lastMoveAtLeast;
    if (r.p >= needP || lastChance || grind || (inBattle && r.p >= A.keepGoingAtLeast) ||
      orderWorthIt(s, D, tid, side, take)) commit(s, D, tid, take, used);
  }
  // 3. Landings from transports.
  if (side === P(D).landings.side) aiLandings(s, D, side);
  // 4. Stormtroopers and gas go to the biggest dug-in attacks.
  aiSpecials(s, D, side);
}

function aiLandings(s, D, side) {
  const L = P(D).landings;
  const en = other(side);
  if (s.ai.opening[side] !== L.opening && s.t < T(D, L.othersFrom)) return;
  for (const sea of D.seaIds) {
    if (!ships(s, sea, side, 'tpt') || !noEnemyFleet(s, sea, side)) continue;
    const cap = transportRoom(s, D, sea);
    const ports = D.terrIds.filter((t) => D.terr[t].port && D.terr[t].seas.includes(sea) && tside(s, t) === side && !(t in s.contested));
    const tgts = D.terrIds.filter((t) => D.terr[t].seas.includes(sea) && tside(s, t) === en && !(t in s.contested) &&
      !D.events.some((e) => e.kind === 'gallipoli' && e.target === t && e.side === side && s.t < T(D, e.from)));
    if (!ports.length || !tgts.length || cap <= 0) continue;
    let best = null;
    for (const tid of tgts) {
      let pieces = [];
      for (const pt of ports) for (const p of surplus(s, D, pt, side)) if (mayAttack(s, D, p[0], tid)) pieces.push([pt, p]);
      pieces = pieces.slice(0, cap);
      if (!pieces.length) continue;
      const force = {};
      for (const [, p] of pieces) force[p[1]] = (force[p[1]] || 0) + 1;
      const bomb = ships(s, sea, side, 'dn');
      const guns = withEffect(s, D, s.owner[tid], 'bombard');         // §13 the warships hit less
      const dfn = land(s, tid, en);
      const p1 = estimate(force, dfn, { dug: dug(s, tid), landedArt: force.art || 0, bombard: bomb, bombardOn: guns ? guns.effect.on : undefined }, D, 1).p;
      const p3 = estimate(force, dfn, { dug: dug(s, tid) }, D).p;
      const p = Math.max(p1, L.threeTurnShare * p3);
      const sc = p * value(s, D, tid, side);
      const need = s.ai.opening[side] === L.opening ? L.need : L.needOthers;
      if (p >= need && (!best || sc > best.sc)) best = { sc, tid, pieces };
    }
    if (!best) continue;
    // one landing per port the pieces come from
    const byPort = {};
    for (const [pt, [n, u]] of best.pieces) {
      const list = (byPort[pt] = byPort[pt] || []);
      const e = list.find((x) => x.nation === n && x.unit === u);
      if (e) e.count++; else list.push({ nation: n, unit: u, count: 1 });
    }
    for (const [pt, pieces] of Object.entries(byPort)) {
      const ok = pieces.filter((p) => free(s, pt, p.nation, p.unit) >= p.count);
      const target = tside(s, best.tid) === en || s.contested[best.tid] === side;
      if (ok.length && target) landing(s, D, { sea, from: pt, to: best.tid, pieces: ok });
    }
    if (!(('landing-' + best.tid) in s.fired)) s.fired['landing-' + best.tid] = s.t;
  }
}

function aiSpecials(s, D, side) {
  const en = other(side);
  const battles = Object.keys(s.battles);
  if (!battles.length) return;
  aiOrders(s, D, side, battles);
  const inf = (tid, n) => count(s, tid, n, 'inf');
  const kb = D.events.find((e) => e.kind === 'kaisers-battle');
  for (const n of D.majors) {
    if (sideOf(s, n) !== side) continue;
    const hasTech = s.tech[n].includes('stormtroopers');
    const kaiser = s.kaiser && kb && kb.nation === n;
    if (!hasTech && !kaiser) continue;
    let cands = battles.filter((t) => inf(t, n) > 0 && (!kaiser || [kb.freeStormtroopers, 'home'].includes(D.terr[t].front)));
    if (!cands.length && kaiser && hasTech) cands = battles.filter((t) => inf(t, n) > 0);
    if (!hasTech) cands = cands.filter((t) => D.terr[t].front === kb.freeStormtroopers);
    if (!cands.length) continue;
    let best = cands[0];
    for (const t of cands) if (inf(t, n) > inf(best, n)) best = t;
    useStorm(s, D, best, n);
    s.kaiser = false;
  }
  for (const n of D.majors) {
    if (sideOf(s, n) !== side || !s.tech[n].includes('gas') || s.gasYear[n] === year(s, D)) continue;
    const cands = battles.filter((t) => dug(s, t) && tside(s, t) === en && inf(t, n) > 0);
    if (!cands.length) continue;
    let best = cands[0];
    for (const t of cands) if (nland(s, t, en) > nland(s, best, en)) best = t;
    useGas(s, D, best, n);
  }
}

// The generals' orders (§13): each goes to the battle where it is worth most.
function aiOrders(s, D, side, battles) {
  for (const n of D.majors) {
    if (sideOf(s, n) !== side) continue;
    let best = null;
    for (const t of battles) {
      if (orderProblem(s, D, t, n) || !nland(s, t, other(side))) continue;
      const v = orderWorth(s, D, t, side, n);
      if (v > 0 && (!best || v > best.v)) best = { v, t };
    }
    if (best) giveOrder(s, D, best.t, n);
  }
}

// Give up a city that is about to fall, when the nation's general makes that free (§13).
function aiGiveUp(s, D, side) {
  for (const t of Object.keys(s.contested)) {
    if (tside(s, t) !== side || !D.terr[t].vc || !withEffect(s, D, s.owner[t], 'no-morale-if-given-up')) continue;
    const mine = movable(s, D, t, side);
    if (!mine.length || mine.length < nland(s, t, side)) continue;
    const to = retreatTo(s, D, t, side);
    if (!to || chanceNow(s, D, t, other(side)) < P(D).generals.giveUpAt) continue;
    for (const [n, u] of mine) otherMove(s, D, { from: t, to, nation: n, unit: u, count: 1 });
  }
}

// ── Other moves (§6.2): rail up to 4 pieces a nation, then step toward the front ──
function connected(s, D, start, side) {
  const seen = new Set([start]);
  const q = [start];
  while (q.length) {
    const x = q.shift();
    for (const m of D.terr[x].neighbours) {
      if (!seen.has(m) && tside(s, m) === side && !(m in s.contested)) { seen.add(m); q.push(m); }
    }
  }
  return seen;
}

function movable(s, D, t, side) {
  const out = [];
  for (const [n, u] of inOrder(s, D, t)) {
    if (sideOf(s, n) !== side || !active(s, n)) continue;
    for (let i = 0; i < free(s, t, n, u); i++) out.push([n, u]);
  }
  return out;
}

export function aiMoves(s, D, side) {
  const en = other(side);
  aiGiveUp(s, D, side);
  const need = {};
  for (const t of D.terrIds) {
    if (tside(s, t) !== side || t in s.contested) continue;
    const w = weight(s, D, side, frontOf(D, t));
    need[t] = garrison(s, D, t, side) + (frontier(s, D, t, side).length ? Math.trunc(2 * w) : 0);
  }
  // hold the battles we defend (but not a city just given up)
  for (const t of Object.keys(s.contested)) if (tside(s, t) === side && nland(s, t, side)) need[t] = nland(s, t, en) + 1;
  const have = {};
  for (const t in need) have[t] = nland(s, t, side);
  // Rail
  const deficits = Object.keys(need).filter((t) => have[t] < need[t] && (!(t in s.contested) || railIntoBattle(s, D, s.owner[t], t)))
    .map((t, i) => [t, i]).sort((a, b) => ((need[b[0]] - have[b[0]]) - (need[a[0]] - have[a[0]])) || (a[1] - b[1])).map((x) => x[0]);
  for (const dst of deficits) {
    const only = dst in s.contested ? s.owner[dst] : null;    // §13 a battle only its general's own pieces reach
    const reach = [...connected(s, D, dst, side)].filter((t) => !(t in s.contested)).sort();
    const donors = reach.filter((t) => t in need && have[t] > need[t]).map((t, i) => [t, i])
      .sort((a, b) => ((have[b[0]] - need[b[0]]) - (have[a[0]] - need[a[0]])) || (a[1] - b[1])).map((x) => x[0]);
    for (const src of donors) {
      for (const [n, u] of movable(s, D, src, side)) {
        if (have[dst] >= need[dst] || have[src] <= need[src]) break;
        if (railLeft(s, D, n) <= 0 || (only && n !== only)) continue;
        railMove(s, D, { from: src, to: dst, nation: n, unit: u, count: 1 });
        have[src]--; have[dst]++;
      }
    }
  }
  // Steps toward the nearest need
  for (const src of Object.keys(need)) {
    const extra = have[src] - need[src];
    if (extra <= 0) continue;
    let best = null;
    for (const m of nbrs(s, D, src, side)) {
      if (m in need && tside(s, m) === side && have[m] < need[m]) {
        const gap = need[m] - have[m];
        if (!best || gap > best.gap) best = { gap, m };
      }
    }
    if (!best) {
      const d0 = distToFront(s, D, src, side);
      for (const m of nbrs(s, D, src, side)) {
        if (m in need && !(m in s.contested) && distToFront(s, D, m, side) < d0) { best = { gap: 0, m }; break; }
      }
    }
    if (!best) continue;
    for (const [n, u] of movable(s, D, src, side).slice(0, extra)) {
      if (u === 'inf' && have[src] - 1 < need[src]) continue;
      otherMove(s, D, { from: src, to: best.m, nation: n, unit: u, count: 1 });
      have[src]--; have[best.m]++;
    }
  }
}

// After the battles: remember which seas still hold both fleets (the High Seas Fleet
// decides next turn whether to fight on or go home).
function rememberSeas(s, D) {
  for (const sea of s.seaBattles) {
    if (ships(s, sea, 'cp', 'dn') && ships(s, sea, 'entente', 'dn')) s.ai.contestedSea[sea] = true;
    else delete s.ai.contestedSea[sea];
  }
}

// Play the computer's whole half-turn, from research to placing (changes s).
export function playSide(s, D) {
  const side = s.side;
  while (s.step === 'events') answer(s, D, chooseEvent(s, D, D.ev[s.pendingChoice.event]), chooseEvent);
  aiResearch(s, D, side);
  endStep(s, D, chooseEvent);          // → buy
  aiBuy(s, D, side);
  endStep(s, D, chooseEvent);          // → attack
  aiFleet(s, D, side);
  aiAttacks(s, D, side);
  endStep(s, D, chooseEvent);          // → battles (fought now)
  rememberSeas(s, D);
  endStep(s, D, chooseEvent);          // → moves
  aiMoves(s, D, side);
  endStep(s, D, chooseEvent);          // → place
  aiPlace(s, D, side);
  endStep(s, D, chooseEvent);          // → the other side, or the war's end
}
