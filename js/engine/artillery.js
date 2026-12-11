// artillery.js — Heavy artillery (RULES.md §20; docs/V2-PLAN.md §4, Variant B).
// A gun has no combat strength. Once a month it adds a column to one attack into an
// enemy territory next to it, if that attack fires a barrage ("support"). Once a month
// it also takes a column off an enemy attack into a friendly territory next to it, if
// its nation pays a munition ("defensive fire"). The numbers live on the unit type in
// data/unit-types.json, so this file never names a nation or a place.
// The lookups here never change the state; markSupport() and gunsFallBack() do.

import { unitsIn, fightersIn, isGun, stackRoom, sideOfNation } from './units.js';
import { indexBoxes, boxName } from './boxes.js';
import { addLog, unitLabel } from './moves.js';

const boxIndex = new WeakMap();
function boxesOf(data) {
  if (!boxIndex.has(data.map)) boxIndex.set(data.map, indexBoxes(data.map));
  return boxIndex.get(data.map);
}

// The Heavy artillery type, or null if there's none or it's switched off
// ("enabled": false in data/unit-types.json).
export function gunType(data) {
  const t = ((data.unitTypes || {}).types || []).find((x) => x.noCombatStrength);
  return t && t.enabled !== false ? t : null;
}

// A side's guns in the territories next to `targetId` that it owns.
function gunsNextTo(state, data, side, targetId) {
  const target = boxesOf(data)[targetId];
  if (!target) return [];
  const out = [];
  for (const n of target.neighbours) {
    if (state.boxes[n].owner !== side) continue;
    for (const u of unitsIn(state, n)) if (isGun(data, u) && sideOfNation(data, u.nation) === side) out.push(u);
  }
  return out;
}

// The smallest barrage a nation's guns need before they support an attack (§20).
// support.minBarrage in data/unit-types.json is a number, or { nation: number,
// "default": number }. Without it, 1.
export function minBarrage(data, nationId) {
  const t = gunType(data);
  const m = t && t.support ? t.support.minBarrage : undefined;
  if (m && typeof m === 'object') return m[nationId] ?? m.default ?? 1;
  return m ?? 1;
}

// Support (§20): the first gun of `side` next to the target that hasn't supported an
// attack this month, or null. With `munitions` (the attack's barrage), only a gun that
// barrage is big enough for; without it, any unused gun.
export function supportGun(state, data, side, targetId, munitions = null) {
  const t = gunType(data);
  if (!t || !t.support) return null;
  return gunsNextTo(state, data, side, targetId).find((u) => (u.gunSupports || 0) < t.support.perMonth &&
    (munitions === null || munitions >= minBarrage(data, u.nation))) || null;
}

// Defensive fire (§20): the first gun of the defending side next to the attacked
// territory that hasn't fired in defence this month and whose nation has the munitions
// to pay for it, or null.
export function defenceGun(state, data, defSide, targetId) {
  const t = gunType(data);
  if (!t || !t.defensiveFire) return null;
  const cost = t.defensiveFire.munitions;
  return gunsNextTo(state, data, defSide, targetId).find((u) => (u.gunDefends || 0) < t.defensiveFire.perMonth &&
    ((state.resources[u.nation] || {}).munitions || 0) >= cost) || null;
}

// The shifts the guns give an attack: [{ label, value, gun, kind }]. `munitions` is the
// attack's barrage. Used by planAttack (combat.js).
export function gunShifts(state, data, side, targetId, munitions) {
  const t = gunType(data);
  if (!t) return [];
  const out = [];
  const name = (u) => boxName(data.map, boxesOf(data)[u.box]);
  const sup = t.support && munitions >= 1 ? supportGun(state, data, side, targetId, munitions) : null;
  if (sup) out.push({ label: `Heavy guns at ${name(sup)} (barrage fired)`, value: t.support.columns, gun: sup.id, kind: 'support' });
  const defSide = state.boxes[targetId].owner;
  const def = defSide !== side ? defenceGun(state, data, defSide, targetId) : null;
  if (def) out.push({ label: `Enemy guns at ${name(def)}: defensive fire`, value: t.defensiveFire.columns, gun: def.id, kind: 'defence' });
  return out;
}

// Use up the guns an attack's plan counted (changes `state`): the supporting gun has
// supported for the month; the defending gun has fired, and its nation pays.
export function markGuns(state, data, plan) {
  const t = gunType(data);
  for (const g of plan.guns || []) {
    const u = state.units.find((x) => x.id === g.gun);
    if (!u) continue;
    // the record for the Nations screen: how often each nation's guns fired
    const uses = state.gunUses = state.gunUses || {};
    const mine = uses[u.nation] = uses[u.nation] || { support: 0, defence: 0 };
    mine[g.kind] += 1;
    if (g.kind === 'support') {
      u.gunSupports = (u.gunSupports || 0) + 1;
      gunNews(state, 'bombardment', plan.order.target, plan.side);
    }
    else {
      u.gunDefends = (u.gunDefends || 0) + 1;
      state.resources[u.nation].munitions -= t.defensiveFire.munitions;
    }
  }
}

// The month's Heavy artillery news for the newspaper (newspaper.js):
// state.gunNews = [{ turn, kind: 'bombardment' | 'taken', box, side }], this month only.
// `side` is the side the news is good for (the attacker, or the captor).
export function gunNews(state, kind, box, side) {
  state.gunNews = (state.gunNews || []).filter((n) => n.turn === state.turn);   // keep this month's only
  state.gunNews.push({ turn: state.turn, kind, box, side });
}

// An attack whose barrage is too small for an unused friendly gun next to the target:
// the order slip says so ("Heavy guns idle: fire a barrage of 1 to use them"). Returns
// { gun, need } or null.
export function idleSupport(state, data, side, targetId, munitions) {
  const t = gunType(data);
  if (!t || !t.support || supportGun(state, data, side, targetId, munitions)) return null;
  const gun = supportGun(state, data, side, targetId);
  return gun ? { gun, need: minBarrage(data, gun.nation) } : null;
}

// How deep a territory is for a side: higher = further behind its own front line.
function depth(data, boxId, side) {
  const map = data.map;
  const gap = map.columns.findIndex((c) => c.id === map.frontGapAfterColumn) + 0.5;
  const i = map.columns.findIndex((c) => c.id === boxesOf(data)[boxId].column);
  return map.columns[i].side === side ? Math.abs(i - gap) : -Math.abs(i - gap);
}

// Does a territory touch the enemy?
export function touchesEnemy(state, data, boxId, side) {
  return boxesOf(data)[boxId].neighbours.some((n) => state.boxes[n].owner !== side);
}

// Holding ground (§20): a gun that ends a move phase alone next to the enemy falls back
// 1 territory towards the rear (a friendly territory with room for it, one with pieces
// in it if possible). Changes `state`; returns the moves made [{ unit, from, to }].
export function gunsFallBack(state, data, side) {
  const moved = [];
  if (!gunType(data)) return moved;
  for (const u of state.units.filter((x) => isGun(data, x) && sideOfNation(data, x.nation) === side)) {
    const here = u.box;
    if (fightersIn(state, data, here).length || !touchesEnemy(state, data, here, side)) continue;
    const mine = boxesOf(data)[here].neighbours.filter((n) => state.boxes[n].owner === side && stackRoom(state, data, n, u) > 0);
    const deeper = mine.filter((n) => depth(data, n, side) > depth(data, here, side));
    const options = deeper.length ? deeper : mine;
    if (!options.length) continue;
    const to = options.reduce((a, b) => (fightersIn(state, data, b).length > fightersIn(state, data, a).length ? b : a));
    u.box = to;
    moved.push({ unit: u.id, from: here, to });
    addLog(state, `${unitLabel(data, u)}, left alone at the front, fell back to ${boxName(data.map, boxesOf(data)[to])}.`);
  }
  return moved;
}

// How many guns a nation has on the map, and has lost (captured) in the war.
export function gunsOf(state, data, nationId) {
  return state.units.filter((u) => u.nation === nationId && isGun(data, u)).length;
}
export const gunsLost = (state, nationId) => ((state.gunsLost || {})[nationId]) || 0;

// Will the captor gains for each gun it takes (§20).
export const capturedWill = (data) => (gunType(data) || {}).capturedWill || 0;
