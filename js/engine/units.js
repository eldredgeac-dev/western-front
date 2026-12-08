// units.js — facts about units: what type they are, where they are, and how many
// fit in a box. Pure functions only: no page, no randomness.
// `data` is the bundle of data files: { map, unitTypes, nations, ... }.

// The unit type record (data/unit-types.json) for a unit.
export function unitType(data, unit) {
  return data.unitTypes.types.find((t) => t.id === unit.type);
}

// The nation record (data/nations.json) for a nation id, and the side it's on.
export function nationOf(data, nationId) {
  return data.nations.nations.find((n) => n.id === nationId);
}
export function sideOfNation(data, nationId) {
  return nationOf(data, nationId).side;
}
export function sideOfUnit(data, unit) {
  return sideOfNation(data, unit.nation);
}

// All units in a box, in the order they were placed (bottom of the stack first).
export function unitsIn(state, boxId) {
  return state.units.filter((u) => u.box === boxId);
}

// Does this unit have no combat strength (Heavy artillery, RULES.md §20)? Its steps
// never count in an attack or defence ratio, it can't attack, and it never takes
// losses while other pieces share its territory.
export function isGun(data, unit) {
  const t = unitType(data, unit);
  return Boolean(t && t.noCombatStrength);
}

// The pieces in a box that fight: all of them but Heavy artillery.
export function fightersIn(state, data, boxId) {
  return unitsIn(state, boxId).filter((u) => !isGun(data, u));
}

// Total steps in a box (attack and defence strength both equal steps, RULES.md §5).
// With `data`, Heavy artillery is left out (it has no strength, §20).
export function stepsIn(state, boxId, data = null) {
  return unitsIn(state, boxId).filter((u) => !data || !isGun(data, u)).reduce((sum, u) => sum + u.steps, 0);
}

// How many more units fit in a box (RULES.md §5: at most 3). Pieces whose type is
// 'stackFree' (Heavy artillery, §20) don't count. With a `unit` of such a type, the
// room is for that type instead: its 'maxPerBox' (1 gun a territory) less those there.
export function stackRoom(state, data, boxId, unit = null) {
  const here = unitsIn(state, boxId).filter((u) => !unit || u.id !== unit.id);
  const type = unit ? unitType(data, unit) : null;
  if (type && type.stackFree) return (type.maxPerBox || 1) - here.filter((u) => u.type === unit.type).length;
  return data.unitTypes.stackLimit - here.filter((u) => !(unitType(data, u) || {}).stackFree).length;
}

// Find a unit by id.
export function findUnit(state, unitId) {
  return state.units.find((u) => u.id === unitId);
}

// Take a unit off the map: it was destroyed. It goes to its nation's rebuild pool
// (RULES.md §9.4), unless its type can't be rebuilt (tanks).
export function destroyUnit(state, data, unit) {
  state.units = state.units.filter((u) => u.id !== unit.id);
  state.unitsDestroyed = (state.unitsDestroyed || 0) + 1;   // for Real Voices (newspaper.js)
  if (unitType(data, unit).rebuild) state.pool[unit.nation] = (state.pool[unit.nation] || 0) + 1;
}

// Count steps lost this turn (for National Will, RULES.md §11). Heavy artillery's
// steps are guns, not men, so callers leave them out (§20).
export function recordLoss(state, nationId, steps) {
  state.lostThisTurn[nationId] = (state.lostThisTurn[nationId] || 0) + steps;
}
