// victory.js — morale (war-weariness), nations leaving the war, sudden death and the
// armistice (RULES-V3 §11). These change the working state s.
import { LAND, sideOf, other, active, tside, vcs, note, addUnits } from './state.js';
import { capture } from './battle.js';
import { bleed } from './generals.js';

// Move one side's land pieces off a territory to the first neighbouring territory of
// their side that isn't contested; with nowhere to go, they are lost.
function evacuate(s, D, tid, side) {
  for (const m of Object.keys(s.units[tid] || {})) {
    if (sideOf(s, m) !== side) continue;
    for (const u of Object.keys(s.units[tid][m])) {
      if (!LAND.includes(u)) continue;
      const k = s.units[tid][m][u];
      const dest = D.terr[tid].neighbours.filter((x) => tside(s, x) === side && !(x in s.contested));
      addUnits(s, tid, m, u, -k);
      if (dest.length) addUnits(s, dest[0], m, u, k);
    }
  }
}

// §11.1 a nation leaves the war (morale 0, or Russia's October revolution §9).
// Its pieces are removed; its land that the enemy doesn't hold becomes neutral; land
// it had taken goes back to its first owner. 'cede' gives some of its land to named
// enemy nations instead (Brest-Litovsk).
export function removeNation(s, D, n, cede = null) {
  s.out[n] = true;
  note(s, D, `${D.nat[n].name} leaves the war.`);
  for (const loc of Object.keys(s.units)) {
    if (s.units[loc][n]) delete s.units[loc][n];
    if (s.damaged[loc]) delete s.damaged[loc][n];
  }
  const side = sideOf(s, n);
  for (const tid of D.terrIds) {
    if (cede && cede[tid] && s.owner[tid] === n) {
      s.owner[tid] = cede[tid];
      s.held[tid] = s.phaseNo;
      delete s.contested[tid];
      evacuate(s, D, tid, side);           // allied pieces leave land given to the enemy
      continue;
    }
    if (s.owner[tid] === n && s.orig[tid] !== n && active(s, s.orig[tid])) {
      s.owner[tid] = s.orig[tid];
      s.held[tid] = s.phaseNo;
    }
    if (s.owner[tid] === n && tid in s.contested) capture(s, D, tid, s.contested[tid]);
    else if (s.owner[tid] === n) evacuate(s, D, tid, side);   // allies must leave neutral land
  }
}

// At 0 a nation sues for peace (§11.1).
export function checkMorale(s, D) {
  for (const n of Object.keys(s.morale)) {
    if (s.morale[n] <= 0 && active(s, n)) {
      s.fired['collapse-' + n] = s.t;
      removeNation(s, D, n);
    }
  }
}

// §11.1: −1 after a turn in which a nation lost 6 or more pieces. Called once both
// sides have moved.
export function heavyLosses(s, D) {
  const hl = D.rules.morale.heavyLosses;
  for (const n of Object.keys(s.lost)) {
    if (n in s.morale && s.lost[n] >= hl.units && active(s, n)) s.morale[n] += hl.change;
  }
  bleed(s, D);                                   // §13
  s.lost = {};
  checkMorale(s, D);
}

// A minor nation that has lost all its land is out (§11.1).
export function minorsOut(s, D) {
  for (const n of D.natIds) {
    if (active(s, n) && !D.nat[n].major && !D.terrIds.some((t) => s.owner[t] === n)) s.out[n] = true;
  }
}

// §11.2 sudden death, checked at the end of each side's turn.
export function suddenDeath(s, D, side) {
  const V = D.rules.victory;
  const cpc = V.cpSuddenDeath;
  const enc = V.ententeSuddenDeath;
  if (!s.result && side === 'entente') {
    if (cpc.holdAll.every((t) => tside(s, t) === 'cp') && cpc.plusOneOf.some((t) => tside(s, t) === 'cp')) {
      s.result = { winner: 'cp', how: 'capitals' };
    } else if (cpc.orNationsOut.every((n) => s.out[n])) s.result = { winner: 'cp', how: 'collapse' };
  }
  if (!s.result && side === 'cp') {
    if (enc.hold.every((t) => tside(s, t) === 'entente')) s.result = { winner: 'entente', how: 'berlin' };
  }
  if (!s.result && enc.orNationsOut.every((n) => s.out[n])) s.result = { winner: 'entente', how: 'collapse' };
  if (!s.result && cpc.orNationsOut.every((n) => s.out[n])) s.result = { winner: 'cp', how: 'collapse' };
  if (s.result) s.result.turn = s.t;
  return s.result;
}

// §11.3 the city target, checked once both sides have moved: a side in 'atOnce' that holds
// its target wins there and then. The last turn is left to the armistice below. Only the
// Central Powers are in it: the Entente's target (5 or fewer) is met from the first day.
export function cityTarget(s, D) {
  const V = D.rules.victory;
  if (s.result || s.t >= D.turns.length - 1 || !V.atOnce.includes('cp')) return null;
  const k = vcs(s, D, 'cp');
  if (k >= V.cpWinAtLeast) s.result = { winner: 'cp', how: 'cities', cities: k, turn: s.t };
  return s.result;
}

// §11.3 the armistice after the last turn: count the Central Powers' victory cities.
export function armistice(s, D) {
  const V = D.rules.victory;
  const k = vcs(s, D, 'cp');
  const winner = k >= V.cpWinAtLeast ? 'cp' : k <= V.ententeWinAtMost ? 'entente' : 'draw';
  s.result = { winner, how: 'armistice', cities: k, turn: s.t };
  return s.result;
}

// The score chip (§11.3): "Victory cities: Central Powers 5 · they need 7 to win; 5 or
// fewer is an Entente win."
export function scoreLine(s, D) {
  const V = D.rules.victory;
  return `Victory cities: Central Powers ${vcs(s, D, 'cp')} · they need ${V.cpWinAtLeast} to win; ` +
    `${V.ententeWinAtMost} or fewer is an Entente win.`;
}

