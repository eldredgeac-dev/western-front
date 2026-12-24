// generals.js — the generals (RULES-V3 §13). Each nation has one general in command
// at a time, with one effect. The cards and the telegrams that offer them are in
// data/v3/generals.json; this file runs each kind of effect:
//   order                  given to one attack in the attack step (Conrad, Nivelle,
//                          Haig, Brusilov): useOrder, then the dice, then afterRound
//   infantry, gun-cancels, steady, deep-trenches, bombard
//                          change the dice by themselves: battleEffects
//   rail, rail-into-battle, no-morale-if-given-up, bleed, morale-now
//                          asked about where they matter
// The state keeps s.general = { nation: card id } and s.genUsed = { card id: when }.
import { LAND, sideOf, active, inc, note, total, year } from './state.js';
import { T } from './data.js';

// ── Who is in command ──
export function generalOf(s, D, n) {
  return D.gen[(s.general || {})[n]] || null;
}

// The general whose effect works now: the nation is in the war and his time isn't over.
export function working(s, D, n) {
  const g = generalOf(s, D, n);
  if (!g || !active(s, n)) return null;
  return g.until && s.t > T(D, g.until) ? null : g;
}

// The nation's general when he has this kind of effect, otherwise null.
export function withEffect(s, D, n, kind) {
  const g = working(s, D, n);
  return g && g.effect.kind === kind ? g : null;
}

// Put a general in command (changes s).
export function appoint(s, D, id) {
  const g = D.gen[id];
  s.general = s.general || {};
  s.general[g.nation] = id;
  note(s, D, `${D.nat[g.nation].name}: ${g.name} ${/ and /.test(g.name) ? 'take' : 'takes'} command.`);
  if (g.effect.kind === 'morale-now' && g.nation in s.morale) {
    s.morale[g.nation] = Math.min(D.rules.morale.max, s.morale[g.nation] + g.effect.morale);
  }
}

// A save from before the generals: give each nation the man history had in command.
export function fillGenerals(s, D) {
  if (s.general) return;
  s.general = {};
  s.genUsed = {};
  for (const g of D.generals) {
    if (g.from === 'start' || (g.from && active(s, g.nation) && s.t >= T(D, g.from))) s.general[g.nation] = g.id;
  }
  for (const o of D.offers) if (s.t > T(D, o.from) && active(s, o.nation)) s.general[o.nation] = o.historical;
}

// ── Used up? ── (once a turn, once a calendar year, or once in the war)
function stamp(s, D, limit) {
  return limit === 'turn' ? 't' + s.t : limit === 'year' ? year(s, D) : 'once';
}
export function usedUp(s, D, g) {
  return !!g.effect.limit && (s.genUsed || {})[g.id] === stamp(s, D, g.effect.limit);
}
function markUsed(s, D, g) {
  s.genUsed = s.genUsed || {};
  s.genUsed[g.id] = stamp(s, D, g.effect.limit);
}

// ── Orders ──
// Why this nation's general can't give his order to the battle at tid (null = he can).
export function orderProblem(s, D, tid, n) {
  const g = withEffect(s, D, n, 'order');
  if (s.step !== 'attack') return 'Orders are given in the attack step.';
  if (sideOf(s, n) !== s.side) return `It isn't ${D.nat[n].name}'s turn.`;
  if (!g) return `${D.nat[n].name}'s general has no order to give.`;
  if (usedUp(s, D, g)) return g.spent;
  const here = ((s.units[tid] || {})[n]) || {};
  const pieces = g.effect.infantry ? (here.inf || 0) : total(here);
  if (!s.battles[tid] || !pieces) return `${D.nat[n].name} isn't attacking there.`;
  return null;
}

export function useOrder(s, D, tid, n) {
  const problem = orderProblem(s, D, tid, n);
  if (problem) throw new Error(problem);
  const g = generalOf(s, D, n);
  const b = s.battles[tid];
  b.orders = { ...(b.orders || {}), [n]: g.id };
  markUsed(s, D, g);
}

// ── The dice ──
// One side's land pieces by nation at a place: { nation: { unit: count } }.
export function byNation(s, loc, side) {
  const out = {};
  for (const [n, us] of Object.entries(s.units[loc] || {})) {
    if (sideOf(s, n) !== side || !active(s, n)) continue;
    const mine = {};
    for (const u of LAND) if (us[u] > 0) mine[u] = us[u];
    if (total(mine)) out[n] = mine;
  }
  return out;
}

function appliesAt(g, tid) { return !g.effect.at || g.effect.at.includes(tid); }

// What the generals change in a land battle, for dice.js profile():
//   infOn2       attacking infantry that hit on 2 without a gun
//   allInfOn2    every attacking infantry does (an order)
//   noTrenches   the attack ignores "dug in" (an order)
//   extraCancel  extra trenches the guns cancel
//   deep         guns can't cancel the trenches
//   steady       defending infantry that hit on 3 even when not dug in
//   secondRound  a second round this turn, if it's needed (an order)
//   bombardOn    what warships hit on at a landing (0 = they don't fire)
//   generals     the ids of the cards that count here, for the words
// att, dfn: byNation() of each side (the computer adds pieces it is thinking of).
export function battleEffects(s, D, tid, att, dfn, battle = {}) {
  const out = { generals: [] };
  const on = (g) => out.generals.push(g.id);
  for (const n of Object.keys(att)) {
    const g = working(s, D, n);
    if (!g || !appliesAt(g, tid)) continue;
    const e = g.effect;
    if (e.kind === 'infantry' && att[n].inf && (!e.with || total(att[e.with.nation] || {}) >= e.with.pieces)) {
      out.infOn2 = (out.infOn2 || 0) + att[n].inf; on(g);
    }
    // his price is paid even in an attack without guns, so the card always shows
    if (e.kind === 'gun-cancels') { out.extraCancel = (att[n].art || 0) * e.extra; on(g); }
  }
  for (const id of Object.values(battle.orders || {})) {
    const e = D.gen[id].effect;
    if (e.infantry) out.allInfOn2 = true;
    if (e.trenches) out.noTrenches = true;
    if (e.secondRound) out.secondRound = true;
    on(D.gen[id]);
  }
  for (const n of Object.keys(dfn)) {
    const g = withEffect(s, D, n, 'steady');
    if (g && dfn[n].inf) { out.steady = (out.steady || 0) + dfn[n].inf; on(g); }
  }
  const owner = s.owner[tid];
  const og = working(s, D, owner);
  if (og && s.orig[tid] === owner && og.effect.kind === 'deep-trenches') { out.deep = true; on(og); }
  if (og && og.effect.kind === 'bombard' && battle.landingSea) { out.bombardOn = og.effect.on; on(og); }
  return out;
}

// ── After a round ──
// Does the battle at tid fight a second round now (Haig)? Pays for it (changes s).
export function startSecondRound(s, D, tid) {
  const b = s.battles[tid];
  if (!b || b.round === 2) return null;
  for (const [n, id] of Object.entries(b.orders || {})) {
    const sr = D.gen[id].effect.secondRound;
    if (!sr || !((s.units[tid] || {})[n])) continue;
    b.round = 2;
    changeMorale(s, D, n, sr.morale, `${D.gen[id].name} orders one more push at ${D.terr[tid].name}`);
    return id;
  }
  return null;
}

function changeMorale(s, D, n, k, why) {
  if (!(n in s.morale)) return '';
  s.morale[n] += k;
  const text = `${why}: ${D.nat[n].name} loses ${-k} morale.`;
  note(s, D, text);
  return text;
}

// The attack at tid didn't take the territory this turn: what its generals pay.
// 'who' is the nations that attacked. removeOne(n) takes one infantry of a nation
// there, if any is left. Returns { notes, mutiny: nation or null }.
export function attackFailed(s, D, tid, who, removeOne) {
  const out = { notes: [], mutiny: null };
  const place = D.terr[tid].name;
  const orders = Object.values((s.battles[tid] || {}).orders || {});
  const cards = orders.map((id) => D.gen[id]);
  for (const n of who) {
    const g = working(s, D, n);
    if (g && g.effect.kind !== 'order' && g.effect.fail && appliesAt(g, tid)) cards.push(g);
  }
  for (const g of cards) {
    const f = g.effect.fail;
    if (!f) continue;
    const n = g.nation;
    if (f.morale) out.notes.push(changeMorale(s, D, n, f.morale, `${g.name}'s attack on ${place} fails`));
    if (f.mutiny) out.mutiny = n;
    if (f.infantry && removeOne(n)) {
      const text = `${g.name}'s attack on ${place} fails: ${D.nat[n].name} loses 1 more infantry.`;
      note(s, D, text);
      out.notes.push(text);
    }
  }
  out.notes = out.notes.filter(Boolean);
  return out;
}

// ── Elsewhere ──
export function railUnits(s, D, n) {
  const g = withEffect(s, D, n, 'rail');
  return g ? g.effect.units : D.rules.rail.unitsPerNation;
}

// May this nation's pieces go by rail into this battle (one it is defending)?
export function railIntoBattle(s, D, n, tid) {
  return !!withEffect(s, D, n, 'rail-into-battle') && s.owner[tid] === n &&
    tid in s.contested && s.contested[tid] !== sideOf(s, n);
}

// May this nation start (or join) an attack on tid? A general may limit how many new
// ones it starts in a turn; battles from earlier turns don't count.
export function mayAttack(s, D, n, tid) {
  const g = withEffect(s, D, n, 'deep-trenches');
  if (!g || tid in s.contested) return true;
  const made = (s.newAttacks || {})[n] || [];
  return made.includes(tid) || made.length < g.effect.newAttacks;
}
export function rememberNewAttack(s, n, tid) {
  if (tid in s.contested) return;
  s.newAttacks = s.newAttacks || {};
  const made = (s.newAttacks[n] = s.newAttacks[n] || []);
  if (!made.includes(tid)) made.push(tid);
}

// §11.1 with Falkenhayn: checked with the turn's losses, before they are cleared.
export function bleed(s, D) {
  for (const n of D.natIds) {
    const g = withEffect(s, D, n, 'bleed');
    if (!g || usedUp(s, D, g)) continue;
    const e = g.effect;
    if ((s.lost[e.target] || 0) < e.pieces || !active(s, e.target)) continue;
    markUsed(s, D, g);
    s.morale[e.target] += e.morale;
    note(s, D, `${g.name} bleeds ${D.nat[e.target].name} white: it loses ${-e.morale} morale.`);
  }
}
