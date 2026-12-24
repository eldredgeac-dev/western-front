// moves.js — moving pieces (RULES-V3 §5, §6.2, §6.4): attack moves, withdrawing from
// a battle, landings from transports, ships, other moves and rail, and declaring gas,
// stormtroopers and sea battles. Every function here changes the working state s and
// throws an Error with a plain-English reason when the move breaks a rule. (The
// exported actions in engine.js copy the state first.)
import { LAND, SEA, other, sideOf, active, tside, friendly, passable, canAttack, stack, land, nland, count,
  free, shift, addUnits, lock, nbrs, noEnemyFleet, ships, straitOpen, year, inc, total } from './state.js';
import { capture } from './battle.js';
import { T } from './data.js';
import { railUnits, railIntoBattle, mayAttack, rememberNewAttack, useOrder, generalOf } from './generals.js';

function rule(ok, reason) {
  if (!ok) throw new Error(reason);
}

function checkPieces(s, D, loc, nation, unit, k) {
  rule(D.nat[nation] && D.utype[unit], 'Unknown nation or piece.');
  rule(Number.isInteger(k) && k > 0, 'Move at least one piece.');
  rule(sideOf(s, nation) === s.side && active(s, nation), `It isn't ${D.nat[nation].name}'s turn.`);
  rule(free(s, loc, nation, unit) >= k, 'Those pieces have already moved, or are not there.');
}

// Was this territory the side's own at the start of this step? (Cavalry and tanks
// may move through it; a territory taken this turn doesn't count.)
function ownBefore(s, tid, side) {
  return tside(s, tid) === side && !(tid in s.contested) && !s.captured.includes(tid);
}

// Where can a piece go in an attack move from 'from'? (§6.2 phase 4)
// Infantry and artillery move 1. Cavalry and tanks 2, the first step through the
// side's own territory that isn't contested. Aircraft 3, over any territory that
// isn't contested or neutral. Returns a list of territory ids.
export function attackTargets(s, D, from, unit) {
  const side = s.side;
  const move = D.utype[unit].move;
  const air = D.utype[unit].domain === 'air';
  const out = new Set();
  let ring = [from];
  const seen = new Set([from]);
  for (let step = 1; step <= move; step++) {
    const nextRing = [];
    for (const x of ring) {
      for (const m of nbrs(s, D, x, side)) {
        if (seen.has(m)) continue;
        seen.add(m);
        if (isAttackTarget(s, m, side)) out.add(m);
        const through = air ? (passable(s, m, side) && !(m in s.contested) && tside(s, m) !== null)
          : ownBefore(s, m, side);
        if (through) nextRing.push(m);
      }
    }
    ring = nextRing;
  }
  return [...out];
}

function isAttackTarget(s, tid, side) {
  if (s.contested[tid] === side) return true;               // a battle this side started
  return tside(s, tid) === other(side) && passable(s, tid, side) && !(tid in s.contested);
}

// Move pieces into an enemy territory, or into a battle this side started.
// An empty enemy territory is taken at once.
export function attackMove(s, D, { from, to, nation, unit, count: k = 1 }) {
  attackGroup(s, D, { from, to, pieces: [{ nation, unit, count: k }] });
}

// Several kinds of piece making one attack move together (the screen sends a group):
// every piece is checked first, then they all move, and only then is an empty
// territory taken. pieces: [{ nation, unit, count }]
export function attackGroup(s, D, { from, to, pieces }) {
  rule(s.step === 'attack', 'Attack moves are made in the attack step.');
  rule(pieces.length > 0, 'Move at least one piece.');
  for (const { nation, unit, count: k } of pieces) {
    checkPieces(s, D, from, nation, unit, k);
    rule(LAND.includes(unit), 'Ships make sea moves.');
    rule(canAttack(s, D, nation), `${D.nat[nation].name} can't attack this turn.`);
    rule(friendly(s, from, s.side) && !(from in s.contested), 'Pieces in a battle can only withdraw.');
    rule(attackTargets(s, D, from, unit).includes(to), `${D.terr[to].name} is out of reach.`);
    checkNewAttack(s, D, nation, to);
  }
  for (const { nation } of pieces) if (nland(s, to, other(s.side))) rememberNewAttack(s, nation, to);
  for (const { nation, unit, count: k } of pieces) shift(s, from, to, nation, unit, k);
  rememberAttack(s, from, to);
  enterBattle(s, D, to);
}

// §13 a general may limit the new attacks his nation starts in a turn. Walking into
// empty land is not an attack.
function checkNewAttack(s, D, n, to) {
  rule(!nland(s, to, other(s.side)) || mayAttack(s, D, n, to),
    `${(generalOf(s, D, n) || {}).name} allows ${D.nat[n].name} only one new attack a turn.`);
}

// Where this side's attacks came from, so the other player can be shown them after
// the turn (a save from before this was kept has no list yet).
function rememberAttack(s, from, to) {
  s.attacksMade = s.attacksMade || [];
  if (!s.attacksMade.some((a) => a.from === from && a.to === to)) s.attacksMade.push({ from, to });
}

// After pieces arrive in an enemy territory: take it at once if it is empty,
// otherwise there will be a battle.
function enterBattle(s, D, to) {
  const en = other(s.side);
  if (nland(s, to, en) === 0 && !(to in s.contested)) {          // no pieces at all (aircraft fight)
    capture(s, D, to, s.side, true);
    delete s.battles[to];
    return;
  }
  s.battles[to] = s.battles[to] || {};
}

// §6.4 the attacker withdraws all its pieces from a contested battle to one
// neighbouring territory of its own side (then no round is fought there).
export function withdraw(s, D, tid, to) {
  rule(s.step === 'attack', 'The attacker withdraws in the attack step.');
  rule(s.contested[tid] === s.side, `There is no battle of yours at ${D.terr[tid].name}.`);
  rule(!Object.keys((s.battles[tid] || {}).orders || {}).length, 'The order to attack there has been given. Undo it first.');
  rule(nbrs(s, D, tid, s.side).includes(to) && tside(s, to) === s.side && !(to in s.contested),
    'Withdraw to a neighbouring territory of your own side.');
  for (const n of Object.keys(s.units[tid] || {})) {
    if (sideOf(s, n) !== s.side) continue;
    for (const u of Object.keys(s.units[tid][n])) shift(s, tid, to, n, u, s.units[tid][n][u]);
  }
  delete s.contested[tid];
  delete s.battles[tid];
}

// ── Transports (§5) ──
export function transportRoom(s, D, sea) {
  const cap = D.utype.tpt.capacity || 2;
  return cap * ships(s, sea, s.side, 'tpt') - (s.transportUsed[sea] || 0);
}

// The landing target rule for Gallipoli: no landing there before its date.
function landingAllowed(s, D, to) {
  for (const e of D.events) {
    if (e.kind === 'gallipoli' && e.target === to && e.side === s.side && s.t < T(D, e.from)) return false;
  }
  return true;
}

// Carry land pieces by transport from a port on a sea zone to a coastal territory on
// the same zone. In the attack step a landing in enemy land is an attack; in the
// moves step pieces land on their own side's ground. pieces: [{ nation, unit, count }]
export function landing(s, D, { sea, from, to, pieces }) {
  const side = s.side;
  rule(s.step === 'attack' || s.step === 'moves', 'Landings are made in the attack or moves step.');
  rule(D.seas[sea] && D.terr[from] && D.terr[to], 'Unknown place.');
  rule(D.terr[from].port && D.terr[from].seas.includes(sea) && tside(s, from) === side && !(from in s.contested),
    `${D.terr[from].name} is not one of your ports on that sea.`);
  rule(D.terr[to].seas.includes(sea), `${D.terr[to].name} is not on that sea.`);
  rule(noEnemyFleet(s, sea, side), 'No landing while an enemy dreadnought is in that sea zone.');
  const k = pieces.reduce((a, p) => a + p.count, 0);
  rule(k > 0 && k <= transportRoom(s, D, sea), 'Not enough room on your transports there.');
  for (const p of pieces) {
    checkPieces(s, D, from, p.nation, p.unit, p.count);
    rule(LAND.includes(p.unit) && D.utype[p.unit].domain === 'land', 'Transports carry land pieces.');
  }
  if (s.step === 'attack') {
    rule(isAttackTarget(s, to, side), `${D.terr[to].name} is not an enemy territory you can attack.`);
    rule(landingAllowed(s, D, to), `No landing at ${D.terr[to].name} yet.`);
    for (const p of pieces) {
      rule(canAttack(s, D, p.nation), `${D.nat[p.nation].name} can't attack this turn.`);
      checkNewAttack(s, D, p.nation, to);
    }
    for (const p of pieces) if (nland(s, to, other(side))) rememberNewAttack(s, p.nation, to);
  } else {
    rule(friendly(s, to, side) && !(to in s.contested), 'Land on your own side\'s ground in the moves step.');
  }
  for (const p of pieces) shift(s, from, to, p.nation, p.unit, p.count);
  inc(s.transportUsed, sea, k);
  if (s.step === 'attack') {
    rememberAttack(s, from, to);
    enterBattle(s, D, to);
    if (s.battles[to]) {
      const b = s.battles[to];
      b.landingSea = sea;                     // the fleet offshore fires once (§5)
      b.landedArt = (b.landedArt || 0) + pieces.filter((p) => p.unit === 'art').reduce((a, p) => a + p.count, 0);
    }
  }
}

// ── Ships ──
// Sea zones a ship can reach (move 2), passing the Straits only if its side holds them.
export function seaTargets(s, D, from, unit) {
  const out = new Set();
  let ring = [from];
  const seen = new Set([from]);
  for (let step = 1; step <= D.utype[unit].move; step++) {
    const nextRing = [];
    for (const x of ring) {
      for (const m of D.seas[x].neighbours) {
        if (seen.has(m) || !straitOpen(s, D, x, m, s.side)) continue;
        seen.add(m); out.add(m); nextRing.push(m);
      }
    }
    ring = nextRing;
  }
  return [...out];
}

export function seaMove(s, D, { from, to, nation, unit, count: k = 1 }) {
  rule(s.step === 'attack' || s.step === 'moves', 'Ships move in the attack or moves step.');
  checkPieces(s, D, from, nation, unit, k);
  rule(SEA.includes(unit), 'Only ships move at sea.');
  rule(seaTargets(s, D, from, unit).includes(to), `${D.seas[to].name} is out of reach.`);
  // damaged dreadnoughts sail with the squadron first
  const dmg = (s.damaged[from] || {})[nation] || 0;
  const moveDmg = unit === 'dn' ? Math.min(dmg, k) : 0;
  shift(s, from, to, nation, unit, k);
  if (moveDmg) {
    s.damaged[from][nation] -= moveDmg;
    s.damaged[to] = s.damaged[to] || {};
    s.damaged[to][nation] = (s.damaged[to][nation] || 0) + moveDmg;
  }
}

// §5 a side attacks the enemy ships in a sea zone (fought in the battles step).
export function declareSeaBattle(s, D, sea) {
  rule(s.step === 'attack', 'Sea battles are declared in the attack step.');
  const en = other(s.side);
  rule(total(stack(s, sea, en)) > 0, 'There are no enemy ships there.');
  const mine = Object.keys(s.units[sea] || {}).filter((n) => sideOf(s, n) === s.side && canAttack(s, D, n));
  rule(mine.length > 0, 'None of your ships there can attack this turn.');
  if (!s.seaBattles.includes(sea)) s.seaBattles.push(sea);
}

// ── Gas and stormtroopers (§8, §9) ──
function hasInfantry(s, tid, n) {
  return count(s, tid, n, 'inf') > 0;
}

// Poison gas: once a calendar year, one of the nation's attacks ignores "dug in".
export function useGas(s, D, tid, n) {
  rule(s.step === 'attack', 'Gas is chosen in the attack step.');
  rule(s.tech[n].includes('gas'), `${D.nat[n].name} has no poison gas.`);
  rule(s.gasYear[n] !== year(s, D), `${D.nat[n].name} has used gas this year.`);
  rule(s.battles[tid] && hasInfantry(s, tid, n), `${D.nat[n].name} isn't attacking there.`);
  s.battles[tid].gas = n;
  s.gasYear[n] = year(s, D);
}

// Stormtroopers: once a turn with the research, plus one attack in the named front
// in the Kaiser's battle (§9). The attack's infantry all hit on 2.
export function useStorm(s, D, tid, n) {
  rule(s.step === 'attack', 'Stormtroopers are chosen in the attack step.');
  rule(s.battles[tid] && hasInfantry(s, tid, n), `${D.nat[n].name} isn't attacking there.`);
  rule(!s.battles[tid].storm, 'That attack already has stormtroopers.');
  const kb = D.events.find((e) => e.kind === 'kaisers-battle');
  if (s.kaiser && kb && kb.nation === n && D.terr[tid].front === kb.freeStormtroopers) {
    s.kaiser = false;
  } else {
    rule(s.tech[n].includes('stormtroopers'), `${D.nat[n].name} has no stormtroopers.`);
    rule(!s.stormUsed, 'Stormtroopers have been used this turn.');
    s.stormUsed = true;
  }
  s.battles[tid].storm = true;
}

// A general's order to one attack (§13).
export function giveOrder(s, D, tid, n) {
  useOrder(s, D, tid, n);
}

// ── Other moves (§6.2 phase 6) ──
// Where a piece can go in the moves step: up to its move, through the side's own
// ground that isn't contested, ending on own ground (a battle it defends counts).
export function moveTargets(s, D, from, unit) {
  const side = s.side;
  const out = new Set();
  let ring = [from];
  const seen = new Set([from]);
  for (let step = 1; step <= D.utype[unit].move; step++) {
    const nextRing = [];
    for (const x of ring) {
      for (const m of nbrs(s, D, x, side)) {
        if (seen.has(m) || !friendly(s, m, side)) continue;
        seen.add(m);
        out.add(m);
        if (!(m in s.contested)) nextRing.push(m);
      }
    }
    ring = nextRing;
  }
  return [...out];
}

export function otherMove(s, D, { from, to, nation, unit, count: k = 1 }) {
  rule(s.step === 'moves', 'Other moves are made in the moves step.');
  checkPieces(s, D, from, nation, unit, k);
  rule(LAND.includes(unit), 'Ships make sea moves.');
  rule(friendly(s, from, s.side), 'Pieces attacking a territory can only withdraw, in the attack step.');
  rule(moveTargets(s, D, from, unit).includes(to), `${D.terr[to].name} is out of reach.`);
  shift(s, from, to, nation, unit, k);
}

// Rail (§6.2): within the side's connected territory, not through or out of a
// contested one, any distance; up to 4 pieces per nation a turn. With 'n', also the
// battles that nation's general lets its pieces go into (§13).
export function railTargets(s, D, from, n = null) {
  const side = s.side;
  if (tside(s, from) !== side || from in s.contested) return [];
  const seen = new Set([from]);
  const battles = new Set();
  const q = [from];
  while (q.length) {
    const x = q.shift();
    for (const m of D.terr[x].neighbours) {
      if (n && railIntoBattle(s, D, n, m)) battles.add(m);
      if (!seen.has(m) && tside(s, m) === side && !(m in s.contested)) { seen.add(m); q.push(m); }
    }
  }
  seen.delete(from);
  return [...seen, ...battles];
}

export function railLeft(s, D, n) {
  return railUnits(s, D, n) - (s.railUsed[n] || 0);
}

export function railMove(s, D, { from, to, nation, unit, count: k = 1 }) {
  rule(s.step === 'moves', 'Rail moves are made in the moves step.');
  checkPieces(s, D, from, nation, unit, k);
  rule(LAND.includes(unit), 'Only land pieces go by rail.');
  rule(railLeft(s, D, nation) >= k, `${D.nat[nation].name} has ${railLeft(s, D, nation)} rail moves left this turn.`);
  rule(railTargets(s, D, from, nation).includes(to), `${D.terr[to].name} isn't joined to ${D.terr[from].name} by your own railways.`);
  shift(s, from, to, nation, unit, k);
  inc(s.railUsed, nation, k);
}

