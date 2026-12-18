// economy.js — research (RULES-V3 §8), buying (§6.2 phase 3) and placing new pieces
// (phase 7). These change the working state s and throw an Error with a plain-English
// reason when an order breaks a rule.
import { sideOf, active, tside, addUnits, inc, total } from './state.js';

function rule(ok, reason) {
  if (!ok) throw new Error(reason);
}

// ── Research ──
// What a project costs this nation each turn (Germany pays +1 for tanks).
export function researchCost(D, n, pid) {
  const p = D.proj[pid];
  return p.costPerTurn + ((p.extraCost || {})[n] || 0);
}

// Projects this nation may fund now (not yet arrived, and allowed for it).
export function researchOptions(s, D, n) {
  if (!D.nat[n].major || !active(s, n)) return [];
  return Object.keys(D.proj).filter((pid) => !s.tech[n].includes(pid) && (!D.proj[pid].who || D.proj[pid].who.includes(n)));
}

// Fund one turn of a project. After its number of funded turns it arrives at once.
export function fundResearch(s, D, n, pid) {
  rule(s.step === 'research', 'Research is funded in the research step.');
  rule(sideOf(s, n) === s.side && active(s, n), `It isn't ${D.nat[n].name}'s turn.`);
  rule(D.nat[n].major, 'Only major nations research.');
  rule(!s.funded[n], `${D.nat[n].name} has already funded a project this turn.`);
  rule(researchOptions(s, D, n).includes(pid), `${D.nat[n].name} can't research that.`);
  const c = researchCost(D, n, pid);
  rule(s.treasury[n] >= c, `${D.nat[n].name} needs ${c} PP for that.`);
  s.treasury[n] -= c;
  s.funded[n] = pid;
  s.progress[n][pid] = (s.progress[n][pid] || 0) + 1;
  if (s.progress[n][pid] >= D.proj[pid].turns) {
    s.tech[n].push(pid);
    s.fired[`tech-${n}-${pid}`] = s.t;
  }
}

// ── Buying ──
// Is this piece open to the nation? (start, or researched; U-boats only for Germany;
// minor nations buy infantry only.)
export function unlocked(s, D, n, u) {
  const ut = D.utype[u];
  if (ut.nations && !ut.nations.includes(n)) return false;
  if (!D.nat[n].major && u !== 'inf') return false;
  return ut.available === 'start' || s.tech[n].includes(ut.available);
}

// Home territories with income that aren't contested. A nation with no land of its
// own (the United States) places at its 'arrivesAt' ports while a 'portsOf' nation holds them.
export function placeSpots(s, D, n) {
  const nat = D.nat[n];
  if (nat.placesAt === 'ports') {
    return nat.arrivesAt.filter((t) => nat.portsOf.includes(s.owner[t]) &&
      !(t in s.contested) && active(s, s.owner[t]));
  }
  return D.terrIds.filter((t) => s.owner[t] === n && s.orig[t] === n && D.terr[t].pp > 0 && !(t in s.contested));
}

// Sea zones next to one of the nation's home ports, for new ships.
export function shipSpots(s, D, n) {
  if (D.nat[n].placesAt === 'ports') return [];
  const out = [];
  for (const t of placeSpots(s, D, n)) {
    if (!D.terr[t].port) continue;
    for (const sea of D.terr[t].seas) if (!out.includes(sea)) out.push(sea);
  }
  return out;
}

export function buyOptions(s, D, n) {
  return Object.keys(D.utype).filter((u) => unlocked(s, D, n, u) &&
    (D.utype[u].domain !== 'sea' || shipSpots(s, D, n).length > 0));
}

export function buy(s, D, n, u, k = 1) {
  rule(s.step === 'buy', 'Pieces are bought in the buy step.');
  rule(sideOf(s, n) === s.side && active(s, n), `It isn't ${D.nat[n].name}'s turn.`);
  rule(Number.isInteger(k) && k > 0, 'Buy at least one piece.');
  rule(buyOptions(s, D, n).includes(u), `${D.nat[n].name} can't buy that.`);
  const c = D.cost[u] * k;
  rule(s.treasury[n] >= c, `${D.nat[n].name} has ${s.treasury[n]} PP; that costs ${c}.`);
  s.treasury[n] -= c;
  inc((s.bought[n] = s.bought[n] || {}), u, k);
}

export function unbuy(s, D, n, u, k = 1) {
  rule(s.step === 'buy', 'Pieces are bought in the buy step.');
  rule(((s.bought[n] || {})[u] || 0) >= k, 'Nothing like that was bought.');
  inc(s.bought[n], u, -k);
  s.treasury[n] += D.cost[u] * k;
}

// ── Placing ──
export function placeUnit(s, D, n, u, loc, k = 1) {
  rule(s.step === 'place', 'New pieces are placed in the place step.');
  rule(((s.bought[n] || {})[u] || 0) >= k, 'Nothing like that is waiting to be placed.');
  if (D.utype[u].domain === 'sea') rule(shipSpots(s, D, n).includes(loc), 'New ships go to a sea zone next to a home port.');
  else rule(placeSpots(s, D, n).includes(loc), 'New pieces go to a home territory with income that isn\'t contested.');
  inc(s.bought[n], u, -k);
  addUnits(s, loc, n, u, k);
}

// Pieces bought but never placed are paid back (there was nowhere to put them).
export function refundUnplaced(s, D) {
  for (const n of Object.keys(s.bought)) {
    for (const [u, k] of Object.entries(s.bought[n])) s.treasury[n] += D.cost[u] * k;
  }
  s.bought = {};
}

export function waiting(s) {
  return Object.values(s.bought).reduce((a, o) => a + total(o), 0);
}
