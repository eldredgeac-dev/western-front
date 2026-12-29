// income.js — production points (RULES-V3 §10), the blockade and U-boat raids (§5),
// and repairing dreadnoughts (§4). collectIncome and repair change the working state s.
import { sideOf, active, tside, controls, ships, other } from './state.js';
import { T } from './data.js';

// §9 the Straits: a nation loses PP while the side that closed them holds the
// territory guarding them (Russia, while the Central Powers hold Constantinople).
function straitsLoss(s, D, n) {
  let pp = 0;
  for (const e of D.events) {
    const sc = e.straitsClosed;
    if (!sc || sc.nation !== n || !(e.id in s.fired)) continue;
    const held = (D.straits[0] || {}).heldBy;
    if (held && tside(s, held) === e.side) pp += sc.pp;
  }
  return pp;
}

// A nation's income before the blockade and raids (§10 steps 1–3).
// 'withoutLasting' leaves out the lasting changes (the revolution's own check, §9).
export function baseIncome(s, D, n, withoutLasting = false) {
  const nat = D.nat[n];
  let base = 0;
  if (nat.placesAt === 'ports') base = nat.income;
  else for (const t of D.terrIds) if (s.owner[t] === n && !(t in s.contested)) base += D.terr[t].pp;
  if (nat.capital && nat.major && s.owner[nat.capital] !== n) {
    base = Math.trunc(base * D.rules.capitalHeld.incomeFactor);    // halved, rounded down
  }
  if (!withoutLasting) base += s.ppmod[n] || 0;
  base += straitsLoss(s, D, n);
  return Math.max(0, base);
}

// The blockade this turn for one nation (§5), before it is capped by its income.
export function blockadeLoss(s, D, n) {
  const b = D.rules.blockade;
  if (!b.nations.includes(n) || !controls(s, b.sea, b.by)) return 0;
  let v = 0;
  for (const step of b.pp) if (s.t >= T(D, step.from)) v = step.value;
  return v;
}

// U-boat raids this turn (§5): each U-boat in a raiding zone costs 1 PP, double with
// unrestricted U-boat war, half (rounded down) with convoys.
export function raidLoss(s, D, n) {
  const r = D.rules.raids;
  if (n !== r.nation) return 0;
  let subs = 0;
  for (const sea of r.seas) subs += ships(s, sea, other(sideOf(s, n)), 'sub');
  let loss = subs * r.ppPerSub * (s.unrestricted !== null ? unrestrictedMultiplier(D) : 1);
  if (s.tech[n].includes('convoys')) loss = Math.floor(loss / 2);
  return loss;
}
function unrestrictedMultiplier(D) {
  const e = D.events.find((x) => x.kind === 'unrestricted');
  return (e && e.options[0].raidMultiplier) || 2;
}

// The computer's bonus PP by difficulty (§12), for a major nation on a computer side.
export function bonusPP(s, D, n) {
  const side = sideOf(s, n);
  if (s.control[side] !== 'computer' || !D.nat[n].major || D.nat[n].placesAt === 'ports') return 0;
  const lv = D.ai.levels.find((l) => l.id === s.levels[side]);
  return lv ? lv.bonusPP : 0;
}

// The income line for one nation: { base, blockade, raids, bonus, total } (§10).
export function incomeLine(s, D, n) {
  let inc = baseIncome(s, D, n);
  const blockade = Math.min(blockadeLoss(s, D, n), inc);
  inc -= blockade;
  const raids = Math.min(raidLoss(s, D, n), inc);
  inc -= raids;
  const bonus = bonusPP(s, D, n);
  return { base: baseIncome(s, D, n), blockade, raids, bonus, total: Math.max(0, inc + bonus) };
}

// The same income as a list of what it is made of, so the screen can say what changed:
// { total, parts: { <territory id>: PP, capital, lasting, straits, blockade, raids, bonus } }.
export function incomeParts(s, D, n) {
  const nat = D.nat[n];
  const parts = {};
  let land = 0;
  if (nat.placesAt !== 'ports') {
    for (const t of D.terrIds) if (s.owner[t] === n && !(t in s.contested) && D.terr[t].pp) { parts[t] = D.terr[t].pp; land += D.terr[t].pp; }
    if (nat.capital && nat.major && s.owner[nat.capital] !== n) parts.capital = Math.trunc(land * D.rules.capitalHeld.incomeFactor) - land;
  }
  const L = incomeLine(s, D, n);
  Object.assign(parts, { lasting: s.ppmod[n] || 0, straits: straitsLoss(s, D, n), blockade: -L.blockade, raids: -L.raids, bonus: L.bonus });
  return { total: L.total, parts };
}

// §6.2 phase 8: at the end of its side's turn, each nation in the war collects.
export function collectIncome(s, D, side) {
  for (const n of D.natIds) {
    if (sideOf(s, n) !== side || !active(s, n)) continue;
    s.treasury[n] = (s.treasury[n] || 0) + incomeLine(s, D, n).total;
  }
}

// §4 damaged dreadnoughts next to one of their side's ports are repaired.
export function repair(s, D, side) {
  for (const sea of D.seaIds) {
    const port = D.terrIds.some((t) => D.terr[t].port && D.terr[t].seas.includes(sea) && tside(s, t) === side);
    if (!port || !s.damaged[sea]) continue;
    for (const n of Object.keys(s.damaged[sea])) if (sideOf(s, n) === side) delete s.damaged[sea][n];
  }
}
