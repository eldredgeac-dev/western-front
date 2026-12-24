// state.js — the V3 game state, newGame, and the small questions every rule asks
// ("which side owns this?", "how many infantry are here?", "is it dug in?").
//
// The state is plain data (it is saved as JSON). Places hold pieces like this:
//   state.units.paris = { fra: { inf: 2, art: 1 } }
// Every exported action elsewhere takes a state and returns a NEW state; the helpers
// here only read, except the few marked "changes s", which the engine uses on its own
// working copy.
import { next } from '../../../js/engine/rng.js';
import { T } from './data.js';
import { newStory } from './chronicle.js';

export const STATE_VERSION = 1;
export const LAND = ['inf', 'cav', 'art', 'air', 'tank'];   // land and air pieces
export const SEA = ['tpt', 'sub', 'dn'];                      // ships
export const GROUND = ['inf', 'cav', 'art', 'tank'];          // pieces that can hold ground (§4: not aircraft)
export const SIDES = ['cp', 'entente'];
// The steps of one side's turn (RULES-V3 §6.2). 'events' only while a choice waits.
export const STEPS = ['events', 'research', 'buy', 'attack', 'battles', 'moves', 'place'];

// A deep copy (the state is plain JSON data).
export function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

// ── Random numbers (always through js/engine/rng.js; changes s) ──
export function rand(s) {
  const r = next(s.rng);
  s.rng = r.rng;
  return r.value;
}
export function randInt(s, lo, hi) {           // lo..hi, both included
  return lo + Math.floor(rand(s) * (hi - lo + 1));
}
export function choice(s, list) {
  return list[Math.floor(rand(s) * list.length)];
}

// ── Counting helpers for { key: number } objects ──
export function inc(obj, key, k = 1) {
  const v = (obj[key] || 0) + k;
  if (v) obj[key] = v; else delete obj[key];
  return v;
}
export function total(obj) {
  let n = 0;
  for (const k in obj) n += obj[k];
  return n;
}

// ── newGame ──
// opts: { seed, control: { cp, entente } ('human' or 'computer'),
//         levels: { cp, entente } (difficulty ids), openings: { cp, entente } (ids) }
export function newGame(D, opts = {}) {
  const seed = (opts.seed >>> 0) || 1;
  const s = {
    version: STATE_VERSION,
    rng: seed,
    seed,
    t: 0,                         // turn number (0 = August 1914)
    side: D.rules.sideOrder[0],   // whose turn it is
    phaseNo: 0,                   // 2 × turn + (0 Central Powers, 1 Entente)
    step: 'events',
    control: { cp: 'human', entente: 'computer', ...(opts.control || {}) },
    levels: { cp: 'regular', entente: 'regular', ...(opts.levels || {}) },
    owner: {}, orig: {}, held: {},
    units: {}, damaged: {}, moved: {},
    sides: {}, atWar: {}, out: {}, neutralForever: {}, openTo: {}, warFrom: {}, joinAt: {},
    treasury: { ...D.scenario.treasury },
    morale: {},
    ppmod: {},                    // lasting income changes (the Trentino, the revolution)
    tech: {}, progress: {}, funded: {},
    contested: {},                // territory → the side that is attacking it
    battles: {}, seaBattles: [], captured: [], transportUsed: {}, railUsed: {},
    stormUsed: false, kaiser: false, gasYear: {},
    bought: {},                   // nation → { unit: count } waiting to be placed
    general: {}, genUsed: {}, newAttacks: {},   // §13: who commands, orders used, attacks started
    unrestricted: null, revStage: 0, revTurn: null, mutinyTurn: null,
    italyTurn: null, trentinoDone: false, schlieffen: null,
    eventCursor: 0, pendingChoice: null,
    fired: {},                    // event id → the turn it happened
    lost: {}, lostAttacking: {}, lostTotal: {},
    reports: [],                  // this step's battle results, for the battle board
    log: [],
    story: newStory(),            // the yearbook, for the newspaper and the report card
    result: null,
    ai: { opening: {}, contestedSea: {} },
  };
  for (const [id, t] of Object.entries(D.terr)) {
    s.owner[id] = t.owner;
    s.orig[id] = t.owner;
    s.held[id] = t.fortress ? -2 : 0;    // §2 fortresses are dug in from the start
  }
  for (const [loc, byNation] of Object.entries(D.scenario.units)) {
    for (const [n, us] of Object.entries(byNation)) {
      for (const [u, k] of Object.entries(us)) addUnits(s, loc, n, u, k);
    }
  }
  for (const [n, v] of Object.entries(D.nat)) {
    s.sides[n] = v.side;
    if (v.atWar) s.atWar[n] = true;
    if (v.major && v.morale !== null && v.morale !== undefined) s.morale[n] = v.morale;
    s.tech[n] = [];
    s.progress[n] = {};
  }
  for (const g of D.generals) if (g.from === 'start') s.general[g.nation] = g.id;
  // The computer's opening strategy for each side (RULES-V3 §12), at random unless given.
  for (const side of SIDES) {
    const ops = D.ai.openings[side];
    const want = (opts.openings || {})[side];
    s.ai.opening[side] = want ? ops.find((o) => o.id === want).id : choice(s, ops).id;
  }
  // Italy's turn to choose is drawn at the start: Spring or Summer 1915 (§9).
  const it = D.events.find((e) => e.kind === 'italy');
  if (it) s.italyTurn = randInt(s, T(D, it.from), T(D, it.to));
  return s;
}

// ── Pieces (changes s) ──
export function addUnits(s, loc, n, u, k = 1) {
  const place = (s.units[loc] = s.units[loc] || {});
  const mine = (place[n] = place[n] || {});
  inc(mine, u, k);
  if (!Object.keys(mine).length) delete place[n];
}
export function count(s, loc, n, u) {
  return ((s.units[loc] || {})[n] || {})[u] || 0;
}
// Mark pieces as moved this turn (they can't move again).
export function lock(s, loc, n, u, k = 1) {
  const place = (s.moved[loc] = s.moved[loc] || {});
  inc((place[n] = place[n] || {}), u, k);
}
export function locked(s, loc, n, u) {
  return ((s.moved[loc] || {})[n] || {})[u] || 0;
}
export function free(s, loc, n, u) {     // pieces here that haven't moved this turn
  return Math.max(0, count(s, loc, n, u) - locked(s, loc, n, u));
}
// Move k pieces between places and lock them at the destination (changes s).
export function shift(s, from, to, n, u, k = 1) {
  addUnits(s, from, n, u, -k);
  addUnits(s, to, n, u, k);
  const l = locked(s, from, n, u);
  if (l > count(s, from, n, u)) inc(s.moved[from][n], u, count(s, from, n, u) - l);
  lock(s, to, n, u, k);
}

// ── Sides and nations ──
export function other(side) { return side === 'cp' ? 'entente' : 'cp'; }
export function sideOf(s, n) { return s.sides[n] || null; }
// In the war (a nation that may not attack yet, like Britain after Germany's
// Schlieffen choice, is in the war: it buys and moves, but doesn't attack).
export function active(s, n) { return !!s.atWar[n] && !s.out[n]; }
// The side that owns a territory, or null while its owner is neutral or out.
export function tside(s, tid) {
  const n = s.owner[tid];
  return active(s, n) ? sideOf(s, n) : null;
}
// May this side's land pieces enter the territory at all? (§2 neutrals; Salonika §9)
export function passable(s, tid, side) {
  const n = s.owner[tid];
  if (s.out[n]) return false;
  if (s.atWar[n]) return true;
  return s.openTo[n] === side;
}
// Own ground for moving: the side's territory, or a neutral opened to it (Greece).
export function friendly(s, tid, side) {
  return tside(s, tid) === side || (s.openTo[s.owner[tid]] === side && !s.out[s.owner[tid]]);
}
// May this nation make attacks this turn? (war not started yet; French mutinies)
export function canAttack(s, D, n) {
  if (!active(s, n) || (s.warFrom[n] || 0) > s.t) return false;
  const mut = D.events.find((e) => e.kind === 'mutiny');
  if (mut && n === mut.nation && s.mutinyTurn === s.t) return false;
  return true;
}

// { unit: count } of one side's pieces in a place (only nations in the war).
export function stack(s, loc, side, kinds = null) {
  const c = {};
  const place = s.units[loc] || {};
  for (const n in place) {
    if (sideOf(s, n) !== side || !active(s, n)) continue;
    for (const u in place[n]) {
      if (place[n][u] > 0 && (!kinds || kinds.includes(u))) c[u] = (c[u] || 0) + place[n][u];
    }
  }
  return c;
}
export function land(s, loc, side) { return stack(s, loc, side, LAND); }
export function nland(s, loc, side) { return total(land(s, loc, side)); }
export function nground(s, loc, side) { return total(stack(s, loc, side, GROUND)); }
export function ships(s, sea, side, u) { return stack(s, sea, side, [u])[u] || 0; }

// §6.3 dug in: the owner has held it since before the start of the previous turn.
export function dug(s, tid) { return s.held[tid] <= s.phaseNo - 2; }

// §5 a side controls a sea zone with dreadnoughts there and none of the enemy's.
export function controls(s, sea, side) {
  return ships(s, sea, side, 'dn') > 0 && ships(s, sea, other(side), 'dn') === 0;
}
export function noEnemyFleet(s, sea, side) { return ships(s, sea, other(side), 'dn') === 0; }

// Victory cities a side holds (§11.3).
export function vcs(s, D, side) {
  return D.cities.filter((c) => tside(s, c) === side).length;
}

// Land neighbours, plus the Channel crossing while no enemy dreadnought is in the
// Channel (§2).
export function nbrs(s, D, tid, side) {
  const out = D.terr[tid].neighbours.slice();
  for (const f of D.ferry[tid] || []) if (noEnemyFleet(s, f.via, side)) out.push(f.to);
  return out;
}
// Enemy territories next to this one.
export function frontier(s, D, tid, side) {
  return nbrs(s, D, tid, side).filter((m) => tside(s, m) === other(side));
}

// Does the side hold the territory that guards a strait between two seas? (§2)
export function straitOpen(s, D, a, b, side) {
  for (const st of D.straits) {
    if (st.seas.includes(a) && st.seas.includes(b)) return tside(s, st.heldBy) === side;
  }
  return true;
}

// The calendar
export function turnId(s, D) { return D.turns[s.t]; }
export function year(s, D) { return D.turns[s.t].slice(0, 4); }
// Is this the last turn of its year?
export function nextYearStarts(s, D) {
  const next = D.turns[s.t + 1];
  return !!next && next.slice(0, 4) !== year(s, D);
}
export function inWindow(s, D, e) {
  const lo = T(D, e.from);
  const hi = e.to ? T(D, e.to) : 99;
  return s.t >= lo && s.t <= hi;
}

// A line for the game's log (the turn report reads it).
export function note(s, D, text) {
  s.log.push({ turn: s.t, side: s.side, text });
}
