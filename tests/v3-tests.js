// v3-tests.js — tests for the V3 engine (v3/js/engine, milestone G2). One test (at
// least) for every rule in docs/RULES-V3.md; every test uses a fixed seed. They run
// in Node (tests/run.mjs) and in the browser (tests/tests.html).
import * as E from '../v3/js/engine/engine.js';
import { addUnits, count, clone } from '../v3/js/engine/state.js';
import { profile, lossOrder, estimate } from '../v3/js/engine/dice.js';
import { fightRound, resolveLand, capture } from '../v3/js/engine/battle.js';
import { removeNation, heavyLosses, suddenDeath, cityTarget, armistice, checkMorale } from '../v3/js/engine/victory.js';
import { runEvents } from '../v3/js/engine/events.js';
import { collectIncome, repair, baseIncome, raidLoss, blockadeLoss } from '../v3/js/engine/income.js';
import { beginSide, endStep as endStepRaw } from '../v3/js/engine/turn.js';
import { chooseEvent, playSide, garrison, buyMix, lastMove, mustRetake, aiAttacks } from '../v3/js/engine/ai.js';
import { recordBattle, goToPrint } from '../v3/js/engine/chronicle.js';
import { battleName, cost, findCable } from '../v3/js/engine/newspaper.js';
import * as P from '../v3/js/play.js';
import * as Save from '../v3/js/save.js';
import * as Notes from '../v3/js/notes.js';

const tests = [];
let D = null;
function test(name, fn) { tests.push({ name: 'v3: ' + name, fn }); }
function check(ok, message) { if (!ok) throw new Error(message); }
function eq(a, b, message) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${message}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}
function throwsWith(fn, words) {
  try { fn(); } catch (err) { if (err.message.includes(words)) return; throw new Error(`wrong reason: "${err.message}"`); }
  throw new Error(`no error (expected "${words}")`);
}

// A board with no pieces at all, at a given turn, side and step. Every nation in
// nations.json that starts at war is at war; tests add what they need.
function board({ turn = '1915-summer', side = 'cp', step = 'attack', seed = 1 } = {}) {
  const s = E.newGame(D, { seed, control: { cp: 'human', entente: 'human' } });
  s.units = {};
  s.t = E.T(D, turn);
  s.side = side;
  s.phaseNo = 2 * s.t + (side === 'cp' ? 0 : 1);
  s.step = step;
  for (const t of D.terrIds) s.held[t] = D.terr[t].fortress ? -2 : 0;   // everything dug in
  s.general = {};                                  // no generals, unless a test appoints one
  return s;
}
const put = (s, loc, n, u, k = 1) => addUnits(s, loc, n, u, k);
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const hitOn = (prof, u) => prof.filter((e) => e.u === u).map((e) => [e.n, e.on]);

// ── §2 the map, §3 the start ──
test('map: 34 territories, 5 seas, neighbours go both ways', () => {
  eq(D.terrIds.length, 34, 'territories');
  eq(D.seaIds.length, 5, 'seas');
  for (const t of D.terrIds) for (const n of D.terr[t].neighbours) check(D.terr[n].neighbours.includes(t), t + '→' + n);
});

test('start: income Entente 32, Central Powers 26 (30 with the Ottomans)', () => {
  const s = E.newGame(D, { seed: 1 });
  const inc = (ns) => ns.reduce((a, n) => a + baseIncome(s, D, n), 0);
  eq(inc(['gbr', 'fra', 'rus', 'srb']), 32, 'Entente');
  eq(inc(['ger', 'aut']), 26, 'Central Powers');
  eq(inc(['ger', 'aut', 'ott']), 30, 'with the Ottomans');
});

test('start: forces, treasuries and morale come from the scenario (§3, §11.1)', () => {
  const s = E.newGame(D, { seed: 1 });
  eq(count(s, 'rhineland', 'ger', 'inf'), 10, 'Rhineland infantry');
  eq(count(s, 'north-sea', 'gbr', 'dn'), 3, 'Grand Fleet');
  eq(s.treasury.ger, 15, 'German treasury');
  eq(s.morale, { ger: 9, aut: 6, ott: 6, gbr: 9, fra: 8, rus: 6, ita: 5 }, 'morale');
  check(!s.atWar.ita && !s.atWar.ott && !s.atWar.bel, 'neutrals wait');
});

test('calendar: 14 turns, the Central Powers move first (§6.1)', () => {
  eq(D.turns.length, 14, 'turns');
  eq(D.rules.sideOrder, ['cp', 'entente'], 'order');
});

test('trenches: only the fortresses are dug in during August 1914 (§2, §6.3)', () => {
  const s = E.newGame(D, { seed: 1 });
  s.phaseNo = 1;                       // the Entente's half of August: the CP attack later
  check(E.dug(s, 'lorraine') && E.dug(s, 'constantinople'), 'fortresses dug in');
  check(!E.dug(s, 'paris') && !E.dug(s, 'rhineland'), 'nothing else');
  s.phaseNo = 2;                       // Autumn 1914: everything held since the start is dug in
  check(E.dug(s, 'paris'), 'dug in by Autumn');
});

// ── §4 pieces and §6.3 dice ──
test('dice: infantry attack on 1; each artillery raises one infantry to 2 (§4)', () => {
  const { A } = profile({ inf: 3, art: 1 }, { inf: 1 }, {}, D);
  eq(hitOn(A, 'inf'), [[1, 2], [2, 1]], 'one supported');
  eq(hitOn(A, 'art'), [[1, 2]], 'artillery on 2');
});

test('dice: dug-in infantry defend on 3; each gun cancels it for one (§6.3)', () => {
  eq(hitOn(profile({ inf: 4 }, { inf: 3 }, { dug: true }, D).D, 'inf'), [[3, 3]], 'dug in');
  eq(hitOn(profile({ inf: 4, art: 2 }, { inf: 3 }, { dug: true }, D).D, 'inf'), [[1, 3], [2, 2]], 'two cancelled');
  eq(hitOn(profile({ inf: 4 }, { inf: 3 }, { dug: false }, D).D, 'inf'), [[3, 2]], 'open ground');
});

test('dice: cavalry attack on 1 against dug-in defenders (§4)', () => {
  eq(hitOn(profile({ cav: 2 }, { inf: 1 }, { dug: true }, D).A, 'cav'), [[2, 1]], 'dug in');
  eq(hitOn(profile({ cav: 2 }, { inf: 1 }, { dug: false }, D).A, 'cav'), [[2, 2]], 'open');
});

test('dice: one tank, or gas, ignores "dug in" altogether (§4, §8)', () => {
  eq(hitOn(profile({ inf: 2, tank: 1 }, { inf: 3 }, { dug: true }, D).D, 'inf'), [[3, 2]], 'tank');
  eq(hitOn(profile({ inf: 2 }, { inf: 3 }, { dug: true, gas: true }, D).D, 'inf'), [[3, 2]], 'gas');
  eq(hitOn(profile({ tank: 1 }, { inf: 1 }, {}, D).A, 'tank'), [[1, 3]], 'tank attacks on 3');
});

test('dice: aircraft spot for the guns; barrage adds one; never above 4 (§4, §8)', () => {
  eq(hitOn(profile({ art: 1, air: 1 }, { inf: 1 }, {}, D).A, 'art'), [[1, 3]], 'spotting');
  eq(hitOn(profile({ art: 1, air: 1 }, { inf: 1, air: 1 }, {}, D).A, 'art'), [[1, 2]], 'equal aircraft: no spotting');
  eq(hitOn(profile({ art: 2 }, { inf: 1 }, { barrage: 1 }, D).A, 'art'), [[1, 3], [1, 2]], 'barrage per gun');
  eq(hitOn(profile({ art: 1, air: 1 }, { inf: 1 }, { barrage: 1 }, D).A, 'art'), [[1, 4]], 'both: 4');
  eq(hitOn(profile({ inf: 1 }, { art: 1, air: 2 }, {}, D).D, 'art'), [[1, 3]], 'defenders spot too');
});

test('dice: stormtroopers make all the attack\'s infantry hit on 2 (§8)', () => {
  eq(hitOn(profile({ inf: 5 }, { inf: 1 }, { storm: true }, D).A, 'inf'), [[5, 2]], 'storm');
});

test('dice: landed guns can\'t support or cut wire; the fleet fires once on 3 (§5)', () => {
  const { A, D: Dp } = profile({ inf: 2, art: 1 }, { inf: 2 }, { dug: true, landedArt: 1, bombard: 2 }, D);
  eq(hitOn(A, 'inf'), [[2, 1]], 'no support');
  eq(hitOn(A, 'dn'), [[2, 3]], 'bombard');
  eq(hitOn(Dp, 'inf'), [[2, 3]], 'still dug in');
});

test('losses: cheapest first; among equals the one that hits least (§7)', () => {
  const att = profile({ inf: 1, cav: 1, art: 1, tank: 1 }, { inf: 1 }, {}, D).A;
  eq(lossOrder(att, D.cost), ['inf', 'cav', 'art', 'tank'], 'attacker');
  const dfn = profile({ inf: 1 }, { inf: 1, cav: 1, art: 1 }, {}, D).D;
  eq(lossOrder(dfn, D.cost), ['cav', 'inf', 'art'], 'defender: cavalry defend on 1');
});

test('odds: guns grind, infantry alone bleed, tanks break through (§6.3 table)', () => {
  const p = (att) => estimate(att, { inf: 4 }, { dug: true }, D).p;
  const guns = p({ inf: 6, art: 2 }), inf = p({ inf: 8 }), tanks = p({ inf: 4, art: 2, tank: 2 });
  check(inf < guns && guns < tanks, `${inf} < ${guns} < ${tanks}`);
  check(guns > 0.65 && guns < 0.95, 'guns about 80%: ' + guns);
  check(inf > 0.2 && inf < 0.55, 'infantry about 38%: ' + inf);
});

test('battle board: odds this turn and within 3 turns (§7)', () => {
  const s = board({ side: 'cp' });
  put(s, 'champagne', 'fra', 'inf', 4);
  s.owner.champagne = 'fra';
  const o = E.battleOdds(s, D, 'champagne', { inf: 6, art: 2 });
  check(o.dug, 'dug in');
  check(o.thisTurn < o.withinThree, 'more chance over 3 turns');
  check(o.expectedHits > 0 && o.expectedHitsAgainst > 0, 'expected hits');
});

// ── §6.2 attack moves ──
test('attack moves: infantry move 1; cavalry 2 through own ground (§6.2)', () => {
  const s = board({ side: 'cp' });
  put(s, 'rhineland', 'ger', 'inf', 1); put(s, 'rhineland', 'ger', 'cav', 1);
  put(s, 'champagne', 'fra', 'inf', 1); put(s, 'lorraine', 'fra', 'inf', 1);
  s.atWar.bel = true; s.sides.bel = 'entente';
  check(!E.attackTargets(s, D, 'rhineland', 'inf').includes('lorraine'), 'Lorraine is 2 away');
  check(E.attackTargets(s, D, 'rhineland', 'cav').includes('lorraine'), 'cavalry through Alsace');
  check(!E.attackTargets(s, D, 'rhineland', 'cav').includes('champagne'), 'not through enemy Belgium');
  throwsWith(() => E.attackMove(s, D, { from: 'rhineland', to: 'lorraine', nation: 'ger', unit: 'inf' }), 'out of reach');
});

test('attack moves: an empty enemy territory is taken at once (§6.2)', () => {
  const s = board({ side: 'cp' });
  put(s, 'alsace', 'ger', 'inf', 2);
  const s2 = E.attackMove(s, D, { from: 'alsace', to: 'burgundy', nation: 'ger', unit: 'inf' });
  eq(s2.owner.burgundy, 'ger', 'taken');
  eq(s.owner.burgundy, 'fra', 'the old state is unchanged');
  check(!E.dug(s2, 'burgundy'), 'not dug in for its new owner');
});

test('attack moves: neutrals can\'t be entered; Belgium neutral for the whole war (§2, §9)', () => {
  const s = board({ side: 'cp' });
  put(s, 'rhineland', 'ger', 'inf', 1);
  check(!E.attackTargets(s, D, 'rhineland', 'inf').includes('belgium'), 'neutral Belgium');
});

test('attack moves: a nation not yet at war, or mutinous, can\'t attack (§9)', () => {
  const s = board({ side: 'entente', turn: '1914-aug' });
  s.warFrom.gbr = E.T(D, '1914-autumn');
  put(s, 'picardy', 'gbr', 'inf', 1);
  s.owner.belgium = 'ger';
  throwsWith(() => E.attackMove(s, D, { from: 'picardy', to: 'belgium', nation: 'gbr', unit: 'inf' }), "can't attack");
  const m = board({ side: 'entente', turn: '1916-summer' });
  m.mutinyTurn = m.t;
  put(m, 'lorraine', 'fra', 'inf', 1);
  throwsWith(() => E.attackMove(m, D, { from: 'lorraine', to: 'alsace', nation: 'fra', unit: 'inf' }), "can't attack");
});

test('attack moves: the Channel crossing works only with no enemy dreadnought there (§2)', () => {
  const s = board({ side: 'entente' });
  put(s, 'london', 'gbr', 'inf', 1);
  s.owner.picardy = 'ger'; put(s, 'picardy', 'ger', 'inf', 1);
  check(E.attackTargets(s, D, 'london', 'inf').includes('picardy'), 'crossing open');
  put(s, 'channel', 'ger', 'dn', 1);
  check(!E.attackTargets(s, D, 'london', 'inf').includes('picardy'), 'crossing closed');
});

// ── §6.4 battles over several turns ──
test('battles: one round a turn; survivors leave the territory contested (§6.4)', () => {
  const c = board({ side: 'cp', seed: 3 });
  put(c, 'alsace', 'ger', 'inf', 6); put(c, 'alsace', 'ger', 'art', 2);
  put(c, 'lorraine', 'fra', 'inf', 6);
  let x = E.attackMove(c, D, { from: 'alsace', to: 'lorraine', nation: 'ger', unit: 'inf', count: 6 });
  x = E.attackMove(x, D, { from: 'alsace', to: 'lorraine', nation: 'ger', unit: 'art', count: 2 });
  x = E.endStep(x, D);
  eq(x.step, 'battles', 'battles step');
  eq(x.reports.length, 1, 'one battle fought');
  check(x.contested.lorraine === 'cp', 'contested');
  eq(x.owner.lorraine, 'fra', 'still the defender\'s');
});

// ── the battle board, one battle at a time (G3b) ──
function twoBattles(seed = 3) {
  const c = board({ side: 'cp', seed });
  c.contested = {};
  put(c, 'alsace', 'ger', 'inf', 6); put(c, 'alsace', 'ger', 'art', 2);
  put(c, 'lorraine', 'fra', 'inf', 4); put(c, 'lorraine', 'fra', 'art', 1);
  put(c, 'east-prussia', 'ger', 'inf', 5); put(c, 'poland', 'rus', 'inf', 3);
  let x = E.attackMove(c, D, { from: 'alsace', to: 'lorraine', nation: 'ger', unit: 'inf', count: 6 });
  x = E.attackMove(x, D, { from: 'alsace', to: 'lorraine', nation: 'ger', unit: 'art', count: 2 });
  x = E.attackMove(x, D, { from: 'east-prussia', to: 'poland', nation: 'ger', unit: 'inf', count: 5 });
  return x;
}

test('battle board: one battle at a time gives the same dice as all at once (§7)', () => {
  const x = twoBattles();
  const all = E.endStep(x, D);
  let one = E.beginBattles(x, D);
  eq(one.step, 'battles', 'battles step');
  check(one.roll && one.roll.loc, 'the first battle is rolled');
  let guard = 0;
  while (one.roll) { one = E.takeLosses(one, D); if (++guard > 9) throw new Error('no end'); }
  eq(one.reports, all.reports, 'the same battles');
  eq(one.units, all.units, 'the same losses');
  eq(one.rng, all.rng, 'the same dice');
  eq(E.endStep(one, D).step, 'moves', 'then the moves');
});

test('battle board: the attacker\'s own pick of losses is taken (§7)', () => {
  let x = E.beginBattles(twoBattles(), D);
  let guard = 0;
  while (x.roll && x.roll.rd.hits === 0) { x = E.takeLosses(x, D); if (++guard > 9) break; }
  if (!x.roll) return;                                 // no hits on this seed: nothing to pick
  const pv = E.lossPreview(x, D);
  check(sum(pv.attackerLost) === Math.min(x.roll.rd.hits, 8), 'the preview counts every hit');
  const loc = x.roll.loc;
  const hasArt = (x.units[loc].ger.art || 0) > 0;
  if (!hasArt) return;
  const y = E.takeLosses(x, D, { cp: { art: 1 } });
  eq(y.reports[y.reports.length - 1].attackerLost.art, 1, 'a gun lost, as picked');
});

test('battle board: Next settles battles left on the board (§7)', () => {
  const x = twoBattles();
  const all = E.endStep(E.endStep(x, D), D);
  const one = E.endStep(E.beginBattles(x, D), D);
  eq(one.step, 'moves', 'moves');
  eq(one.units, all.units, 'same losses as the default');
  throwsWith(() => E.beginBattles(one, D), 'attack step');
});

test('battles: contested land gives no income and can\'t be moved or railed through (§6.4)', () => {
  const s = board({ side: 'entente', step: 'moves' });
  s.contested.champagne = 'cp';
  put(s, 'champagne', 'fra', 'inf', 1); put(s, 'champagne', 'ger', 'inf', 1);
  put(s, 'lorraine', 'fra', 'inf', 1); put(s, 'picardy', 'fra', 'cav', 1);
  eq(baseIncome(s, D, 'fra'), 8, 'France loses Champagne\'s 1 PP');
  check(!E.railTargets(s, D, 'lorraine').includes('picardy') || E.railTargets(s, D, 'lorraine').includes('burgundy'), 'rail goes round');
  check(!E.railTargets(s, D, 'lorraine').includes('champagne'), 'no rail into a battle');
  check(E.moveTargets(s, D, 'lorraine', 'inf').includes('champagne'), 'the defender may reinforce');
  check(!E.moveTargets(s, D, 'picardy', 'cav').includes('lorraine'), 'cavalry can\'t pass through Champagne');
});

test('battles: the attacker may withdraw to its own territory next door (§6.4)', () => {
  const s = board({ side: 'cp' });
  s.contested.lorraine = 'cp'; s.battles.lorraine = {};
  put(s, 'lorraine', 'ger', 'inf', 3); put(s, 'lorraine', 'fra', 'inf', 4);
  const x = E.withdraw(s, D, 'lorraine', 'alsace');
  eq(count(x, 'alsace', 'ger', 'inf'), 3, 'back in Alsace');
  check(!x.contested.lorraine && !x.battles.lorraine, 'battle over');
  throwsWith(() => E.withdraw(s, D, 'lorraine', 'burgundy'), 'own side');
});

test('battles: a defender that withdraws everyone loses the territory (§6.4)', () => {
  const s = board({ side: 'entente', step: 'moves' });
  s.contested.lorraine = 'cp';
  put(s, 'lorraine', 'ger', 'inf', 2); put(s, 'lorraine', 'fra', 'inf', 1);
  let x = E.otherMove(s, D, { from: 'lorraine', to: 'champagne', nation: 'fra', unit: 'inf' });
  x = E.endStep(x, D);
  eq(x.owner.lorraine, 'ger', 'taken');
});

test('capture: liberated land goes back to its first owner; morale −2/−3/+1 (§6.4, §11.1)', () => {
  const s = board({ side: 'entente' });
  s.owner.lorraine = 'ger';
  put(s, 'lorraine', 'gbr', 'inf', 2);
  capture(s, D, 'lorraine', 'entente');
  eq(s.owner.lorraine, 'fra', 'back to France');
  eq(s.morale.ger, 7, 'Germany lost a victory city: −2');
  eq(s.morale.fra, 9, 'France took a victory city: +1');
  const p = board({ side: 'cp' });
  put(p, 'paris', 'ger', 'inf', 1);
  capture(p, D, 'paris', 'cp');
  eq(p.morale.fra, 5, 'France lost its capital: −3');
  const b = board({ side: 'entente' });
  b.owner.romania = 'aut'; b.orig.romania = 'aut';
  put(b, 'romania', 'rus', 'inf', 1);
  capture(b, D, 'romania', 'entente');
  eq(b.morale.aut, 6, 'not its capital, not a victory city: no change');
  eq(b.owner.romania, 'rus', 'goes to the nation with the most pieces');
});

test('capture: aircraft can\'t hold a territory (§4)', () => {
  const s = board({ side: 'cp' });
  put(s, 'champagne', 'fra', 'air', 1);
  put(s, 'champagne', 'ger', 'inf', 1);
  s.battles.champagne = {};
  const r = resolveLand(s, D, 'champagne', 'cp');
  eq(r.outcome, 'captured', 'taken');
  eq(count(s, 'champagne', 'fra', 'air'), 0, 'aircraft lost');
});

test('trenches: a captured territory is dug in only after a whole enemy turn (§6.3)', () => {
  const s = board({ side: 'cp' });
  put(s, 'burgundy', 'ger', 'inf', 1);
  capture(s, D, 'burgundy', 'cp');
  s.phaseNo += 1; check(!E.dug(s, 'burgundy'), 'not in the Entente\'s next half');
  s.phaseNo += 2; check(E.dug(s, 'burgundy'), 'after one whole enemy turn');
});

test('battle: dice and losses are seeded and repeatable (§7)', () => {
  const mk = () => {
    const s = board({ side: 'cp', seed: 11 });
    put(s, 'lorraine', 'ger', 'inf', 6); put(s, 'lorraine', 'ger', 'art', 2); put(s, 'lorraine', 'fra', 'inf', 4);
    return fightRound(s, D, 'lorraine', 'cp');
  };
  eq(mk(), mk(), 'same seed, same battle');
  const r = mk();
  eq(r.attackerDice.reduce((a, d) => a + d.rolls.length, 0), 8, 'one die per attacker');
  check(r.attackerHits === r.attackerDice.reduce((a, d) => a + d.rolls.filter((x) => x <= d.on).length, 0), 'hits = dice at or under');
});

test('battle: the player may choose their own losses (§7)', () => {
  const s = board({ side: 'cp', seed: 4 });
  put(s, 'lorraine', 'ger', 'inf', 6); put(s, 'lorraine', 'ger', 'art', 3); put(s, 'lorraine', 'fra', 'inf', 6);
  const r = fightRound(s, D, 'lorraine', 'cp', {}, false, { cp: { art: 9 } });
  if (r.defenderHits > 0) eq(r.attackerLost.art || 0, Math.min(3, r.defenderHits), 'guns go first when chosen');
});

// ── §6.2 other moves and rail ──
test('other moves: only pieces that didn\'t move; only to own ground (§6.2)', () => {
  const s = board({ side: 'cp', step: 'moves' });
  put(s, 'berlin', 'ger', 'inf', 2);
  let x = E.otherMove(s, D, { from: 'berlin', to: 'silesia', nation: 'ger', unit: 'inf' });
  throwsWith(() => E.otherMove(x, D, { from: 'silesia', to: 'berlin', nation: 'ger', unit: 'inf' }), 'already moved');
  throwsWith(() => E.otherMove(s, D, { from: 'berlin', to: 'poland', nation: 'ger', unit: 'inf' }), 'out of reach');
});

test('rail: any distance through own connected land, 4 pieces per nation (§6.2)', () => {
  const s = board({ side: 'cp', step: 'moves' });
  put(s, 'alsace', 'ger', 'inf', 6);
  check(E.railTargets(s, D, 'alsace').includes('east-prussia'), 'Alsace to East Prussia');
  check(E.railTargets(s, D, 'alsace').includes('galicia'), 'allied railways too');
  let x = E.railMove(s, D, { from: 'alsace', to: 'east-prussia', nation: 'ger', unit: 'inf', count: 4 });
  throwsWith(() => E.railMove(x, D, { from: 'alsace', to: 'east-prussia', nation: 'ger', unit: 'inf' }), 'rail moves left');
  check(!E.railTargets(s, D, 'alsace').includes('london'), 'no rail across the sea');
});

// ── §6.2 buy and place, §8 research ──
test('buy: costs PP from the nation\'s own treasury; minors buy infantry only (§1, §4)', () => {
  const s = board({ side: 'cp', step: 'buy' });
  s.treasury.ger = 10;
  const x = E.buy(s, D, 'ger', 'art', 2);
  eq(x.treasury.ger, 2, '2 artillery = 8 PP');
  throwsWith(() => E.buy(x, D, 'ger', 'inf', 1), 'has 2 PP');
  check(!E.buyOptions(s, D, 'ger').includes('tank'), 'tanks need research');
  check(E.buyOptions(s, D, 'ger').includes('sub'), 'Germany builds U-boats');
  check(!E.buyOptions(s, D, 'aut').includes('sub'), 'only Germany');
  eq(E.buyOptions(s, D, 'srb'), ['inf'], 'Serbia buys infantry only');
});

test('place: home territories with income, not contested; ships next to a home port (§6.2)', () => {
  const s = board({ side: 'cp', step: 'place' });
  s.bought = { ger: { inf: 1, dn: 1 } };
  s.contested.alsace = 'entente';
  check(!E.placeSpots(s, D, 'ger').includes('alsace'), 'not contested');
  check(E.placeSpots(s, D, 'ger').includes('berlin'), 'Berlin');
  eq(E.shipSpots(s, D, 'ger').sort(), ['baltic', 'north-sea'], 'Kiel and East Prussia\'s seas');
  throwsWith(() => E.placeUnit(s, D, 'ger', 'dn', 'channel'), 'home port');
  const x = E.endStep(s, D);                  // unplaced pieces are paid back
  eq(x.treasury.ger >= s.treasury.ger + 3 + 14, true, 'refund');
});

test('place: the United States arrives only at London, Picardy or Marseille (§6.2, §14)', () => {
  const s = board({ side: 'entente', step: 'place' });
  s.atWar.usa = true;
  const spots = E.placeSpots(s, D, 'usa');
  check(spots.includes('london') && spots.includes('picardy') && spots.includes('burgundy'), spots.join());
  check(!spots.includes('paris') && !spots.includes('petrograd'), 'ports of Britain and France only');
  check(!spots.includes('egypt'), 'not Alexandria');
  eq(spots.length, 3, 'three ports');
  s.owner.picardy = 'ger';
  check(!E.placeSpots(s, D, 'usa').includes('picardy'), 'not a port the enemy holds');
});

test('research: one project a turn, paid each turn, arrives after its turns (§8)', () => {
  let s = board({ side: 'entente', step: 'research' });
  s.treasury.gbr = 20;
  s = E.fundResearch(s, D, 'gbr', 'tanks');
  eq(s.treasury.gbr, 16, '4 PP');
  throwsWith(() => E.fundResearch(s, D, 'gbr', 'gas'), 'already funded');
  s.funded = {}; s = E.fundResearch(s, D, 'gbr', 'tanks');
  s.funded = {}; s = E.fundResearch(s, D, 'gbr', 'tanks');
  check(s.tech.gbr.includes('tanks'), 'tanks after 3 turns');
  s.step = 'buy';
  check(E.buyOptions(s, D, 'gbr').includes('tank'), 'the Tank piece unlocked');
  eq(E.researchCost(D, 'ger', 'tanks'), 5, 'Germany pays +1');
  throwsWith(() => E.fundResearch(board({ side: 'cp', step: 'research' }), D, 'aut', 'tanks'), "can't research");
});

// ── §10 income, §5 blockade and raids ──
test('income: halved while an enemy holds the capital; never below 0 (§10)', () => {
  const s = board();
  s.owner.paris = 'ger';
  eq(baseIncome(s, D, 'fra'), 3, '(9 − 3) / 2');
  s.ppmod.fra = -10;
  eq(baseIncome(s, D, 'fra'), 0, 'not below 0');
});

test('income: the blockade costs 1 PP from Spring 1915, 2 from Spring 1917 (§5)', () => {
  const s = board({ turn: '1914-autumn' });
  put(s, 'north-sea', 'gbr', 'dn', 1);
  eq(blockadeLoss(s, D, 'ger'), 0, '1914');
  s.t = E.T(D, '1915-spring'); eq(blockadeLoss(s, D, 'ger'), 1, '1915');
  s.t = E.T(D, '1917-spring'); eq(blockadeLoss(s, D, 'aut'), 2, '1917');
  put(s, 'north-sea', 'ger', 'dn', 1);
  eq(blockadeLoss(s, D, 'ger'), 0, 'no control, no blockade');
  put(s, 'north-sea', 'ger', 'sub', 3); addUnits(s, 'north-sea', 'ger', 'dn', -1);
  eq(blockadeLoss(s, D, 'ger'), 2, 'U-boats don\'t break control');
});

test('income: U-boat raids 1 PP each, 2 unrestricted, half with convoys (§5)', () => {
  const s = board();
  put(s, 'channel', 'ger', 'sub', 3);
  eq(raidLoss(s, D, 'gbr'), 3, '3 U-boats');
  s.unrestricted = 8; eq(raidLoss(s, D, 'gbr'), 6, 'doubled');
  s.tech.gbr.push('convoys'); eq(raidLoss(s, D, 'gbr'), 3, 'convoys halve');
  eq(raidLoss(s, D, 'fra'), 0, 'only Britain');
});

test('income: Russia loses 2 PP while the Central Powers hold the Straits (§9)', () => {
  const s = board();
  s.fired['ottoman-joins'] = 1; s.atWar.ott = true;
  eq(baseIncome(s, D, 'rus'), 10, '12 − 2');
  s.owner.constantinople = 'gbr';
  eq(baseIncome(s, D, 'rus'), 12, 'Gallipoli opened them');
});

test('income: the computer\'s bonus PP by difficulty (§12)', () => {
  const s = board({ side: 'cp', step: 'place' });
  s.control.cp = 'computer'; s.levels.cp = 'field-marshal';
  eq(E.incomeLine(s, D, 'ger').bonus, 2, 'Field Marshal +2');
  eq(E.incomeLine(s, D, 'aut').bonus, 2, 'each major');
  s.control.cp = 'human';
  eq(E.incomeLine(s, D, 'ger').bonus, 0, 'none for a player');
});

// ── §5 the sea ──
test('sea: control needs dreadnoughts and none of the enemy\'s; damaged ones repaired at port (§5)', () => {
  const s = board({ side: 'entente' });
  put(s, 'north-sea', 'gbr', 'dn', 2);
  put(s, 'north-sea', 'ger', 'dn', 1);
  s.damaged['north-sea'] = { gbr: 1 };
  repair(s, D, 'entente');
  check(!s.damaged['north-sea'].gbr, 'repaired next to London');
});

test('sea: dreadnoughts take 2 hits; damage before sinking (§4, §7)', () => {
  const s = board({ side: 'entente', seed: 2 });
  put(s, 'med', 'gbr', 'dn', 3); put(s, 'med', 'aut', 'dn', 1);
  let damagedSeen = false;
  for (let i = 0; i < 6 && count(s, 'med', 'aut', 'dn'); i++) {
    const r = fightRound(s, D, 'med', 'entente', {}, true);
    if (r.attackerHits === 1 && count(s, 'med', 'aut', 'dn') === 1) damagedSeen = true;
  }
  check(damagedSeen || count(s, 'med', 'aut', 'dn') === 0, 'one hit damages, two sink');
});

test('sea: ships pass the Straits only if their side holds Constantinople (§2)', () => {
  const s = board({ side: 'entente' });
  put(s, 'med', 'gbr', 'dn', 1);
  s.atWar.ott = true;
  check(!E.seaTargets(s, D, 'med', 'dn').includes('black-sea'), 'closed');
  s.owner.constantinople = 'gbr';
  check(E.seaTargets(s, D, 'med', 'dn').includes('black-sea'), 'open');
});

test('sea: landings carry 2 per transport, not past an enemy dreadnought, Gallipoli from Spring 1915 (§5, §9)', () => {
  const s = board({ side: 'entente', turn: '1914-autumn' });
  s.atWar.ott = true;
  put(s, 'med', 'gbr', 'tpt', 1);
  put(s, 'egypt', 'gbr', 'inf', 3);
  put(s, 'constantinople', 'ott', 'inf', 1);
  const go = (st, to, k = 2) => E.landing(st, D, { sea: 'med', from: 'egypt', to, pieces: [{ nation: 'gbr', unit: 'inf', count: k }] });
  throwsWith(() => go(s, 'constantinople'), 'No landing');
  s.t = E.T(D, '1915-spring'); s.phaseNo = 2 * s.t + 1;
  throwsWith(() => go(s, 'constantinople', 3), 'room');
  const x = go(s, 'constantinople');
  eq(count(x, 'constantinople', 'gbr', 'inf'), 2, 'landed');
  check(x.battles.constantinople.landingSea === 'med', 'a landing battle');
  put(s, 'med', 'aut', 'dn', 1);
  throwsWith(() => go(s, 'constantinople'), 'enemy dreadnought');
});

// ── §9 events ──
test('events: Schlieffen through Belgium: Belgium joins at once (§9)', () => {
  let s = E.startGame(D, { seed: 1, control: { cp: 'human', entente: 'human' } });
  eq(s.pendingChoice.event, 'schlieffen', 'telegram');
  s = E.answerEvent(s, D, 'belgium');
  check(s.atWar.bel && s.sides.bel === 'entente', 'Belgium at war');
  eq(s.step, 'research', 'play goes on');
  check(!s.warFrom.gbr, 'Britain at once');
});

test('events: straight at France: Belgium neutral for good, Britain attacks from Autumn (§9)', () => {
  let s = E.startGame(D, { seed: 1, control: { cp: 'human', entente: 'human' } });
  s = E.answerEvent(s, D, 'france');
  check(!s.atWar.bel && s.neutralForever.bel, 'Belgium neutral');
  eq(s.warFrom.gbr, E.T(D, '1914-autumn'), 'Britain');
});

test('events: a nation that joins gets one turn\'s income at once (§9 new)', () => {
  const s = board({ turn: '1914-autumn', step: 'events' });
  s.fired.schlieffen = 0; s.italyTurn = 99; s.eventCursor = 0;
  runEvents(s, D, chooseEvent);
  check(s.atWar.ott, 'Ottomans join in Autumn 1914');
  eq(s.treasury.ott, 4, 'one turn\'s income');
});

test('events: Italy chooses in Spring or Summer 1915; the Trentino costs Austria 1 PP (§9)', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const s = E.newGame(D, { seed });
    check([E.T(D, '1915-spring'), E.T(D, '1915-summer')].includes(s.italyTurn), 'Italy\'s turn');
  }
  const s = board({ turn: '1915-spring', step: 'events' });
  s.fired.schlieffen = 0; s.fired['ottoman-joins'] = 1; s.atWar.ott = true;
  s.italyTurn = s.t; s.eventCursor = 0;
  check(!runEvents(s, D, chooseEvent), 'Austria is asked');
  eq(s.pendingChoice.event, 'italy-joins', 'the Italy telegram');
  const r = E.answerEvent(s, D, 'refuse');
  check(r.atWar.ita && r.sides.ita === 'entente', 'Italy joins');
  const c = E.answerEvent(s, D, 'concede');
  eq(c.ppmod.aut, -1, 'Trentino');
  check(c.atWar.ita || c.italyTurn === s.t + 3, 'joins now, or a year later');
});

test('events: Bulgaria joins only if the Central Powers hold Bosnia, Hungary and Constantinople (§9)', () => {
  const s = board({ turn: '1915-autumn', step: 'events' });
  Object.assign(s.fired, { schlieffen: 0, 'ottoman-joins': 1 }); s.atWar.ott = true; s.atWar.ita = true; s.italyTurn = 2;
  s.owner.hungary = 'rus'; s.eventCursor = 0;
  runEvents(s, D, chooseEvent);
  check(!s.atWar.bul, 'waits');
  s.owner.hungary = 'aut'; s.eventCursor = 0;
  runEvents(s, D, chooseEvent);
  check(s.atWar.bul && s.sides.bul === 'cp', 'joins');
  s.t++; s.eventCursor = 0;
  runEvents(s, D, chooseEvent);
  check(s.openTo.gre === 'entente', 'Salonika opens once Bulgaria is at war');
});

test('events: Romania joins the side that looks stronger (§9)', () => {
  const s = board({ turn: '1916-summer', step: 'events' });
  Object.assign(s.fired, { schlieffen: 0 }); s.italyTurn = 2; s.atWar.ita = true; s.eventCursor = 0;
  runEvents(s, D, chooseEvent);
  eq(s.sides.rom, 'entente', 'few cities: Entente');
  const c = board({ turn: '1916-summer', step: 'events' });
  Object.assign(c.fired, { schlieffen: 0 }); c.italyTurn = 2; c.atWar.ita = true; c.eventCursor = 0;
  for (const t of ['paris', 'lorraine', 'poland', 'serbia', 'rome']) c.owner[t] = 'ger';
  runEvents(c, D, chooseEvent);
  eq(c.sides.rom, 'cp', '7 cities: Central Powers');
});

test('events: unrestricted U-boats bring the US 2 turns later; or Autumn 1918 anyway (§9)', () => {
  const s = board({ turn: '1917-spring', step: 'events' });
  Object.assign(s.fired, { schlieffen: 0 }); s.italyTurn = 2; s.atWar.ita = true; s.atWar.gre = true; s.eventCursor = 0;
  check(!runEvents(s, D, chooseEvent), 'Germany is asked');
  const y = E.answerEvent(s, D, 'yes');
  eq(y.unrestricted, s.t, 'chosen');
  eq(y.joinAt.usa, s.t + 2, 'US 2 turns later');
  const n = E.answerEvent(s, D, 'no');
  eq(n.unrestricted, null, 'not yet');
  const late = board({ turn: '1918-autumn', step: 'events' });
  Object.assign(late.fired, { schlieffen: 0 }); late.italyTurn = 2; late.atWar.ita = true; late.atWar.gre = true;
  late.unrestricted = 1; late.eventCursor = 0;
  runEvents(late, D, chooseEvent);
  check(late.atWar.usa, 'the US joins in Autumn 1918');
  eq(late.treasury.usa, 10, '10 PP');
});

test('events: the Russian revolution: February −3 PP, October 2 turns later leaves and cedes (§9)', () => {
  const s = board({ turn: '1917-spring', step: 'events' });
  Object.assign(s.fired, { schlieffen: 0 }); s.italyTurn = 2; s.atWar.ita = true; s.unrestricted = 1; s.eventCursor = 0;
  s.owner.poland = 'ger'; s.owner['baltic-lands'] = 'ger'; s.owner.caucasus = 'ott'; s.atWar.ott = true;
  runEvents(s, D, chooseEvent);          // Russia holds 3 of its 6: February
  eq(s.ppmod.rus, -3, 'February');
  s.t += 2; s.eventCursor = 0;
  runEvents(s, D, chooseEvent);
  check(s.out.rus, 'October: Russia leaves');
  eq(s.owner.ukraine, 'aut', 'Brest-Litovsk: Ukraine to Austria-Hungary');
  eq(E.tside(s, 'moscow'), null, 'the rest is neutral');
});

test('events: French mutinies after losing 4 pieces attacking, from 1916 (§9)', () => {
  const s = board({ side: 'entente', turn: '1916-spring', seed: 5 });
  put(s, 'lorraine', 'fra', 'inf', 8);
  s.owner.lorraine = 'fra';
  put(s, 'alsace', 'ger', 'inf', 8); put(s, 'alsace', 'ger', 'art', 4);
  let x = E.attackMove(s, D, { from: 'lorraine', to: 'alsace', nation: 'fra', unit: 'inf', count: 8 });
  x = E.endStep(x, D);
  if ((x.lostAttacking.fra || 0) >= 4) eq(x.mutinyTurn, x.t + 1, 'no French attacks next turn');
  else check(x.mutinyTurn === null, 'no mutiny under 4');
});

test('events: the Kaiser\'s battle: 4 PP and stormtroopers in the West, if Russia is out (§9)', () => {
  const s = board({ turn: '1918-spring', step: 'events' });
  Object.assign(s.fired, { schlieffen: 0 }); s.italyTurn = 2; s.atWar.ita = true; s.atWar.gre = true; s.unrestricted = 1;
  s.out.rus = true; s.eventCursor = 0; s.treasury.ger = 0;
  runEvents(s, D, chooseEvent);
  check(s.kaiser, 'bonus');
  eq(s.treasury.ger, 4, '4 PP');
  s.step = 'attack';
  s.battles.galicia = {}; put(s, 'galicia', 'ger', 'inf', 1);
  throwsWith(() => E.useStorm(s, D, 'galicia', 'ger'), 'no stormtroopers');
  s.battles.champagne = {}; put(s, 'champagne', 'ger', 'inf', 1);
  const x = E.useStorm(s, D, 'champagne', 'ger');
  check(x.battles.champagne.storm && !x.kaiser, 'used in the West');
});

test('research: gas once a calendar year; stormtroopers once a turn (§8)', () => {
  const s = board({ side: 'cp' });
  s.tech.ger.push('gas', 'stormtroopers');
  for (const t of ['champagne', 'lorraine']) { s.battles[t] = {}; put(s, t, 'ger', 'inf', 1); }
  let x = E.useGas(s, D, 'champagne', 'ger');
  throwsWith(() => E.useGas(x, D, 'lorraine', 'ger'), 'this year');
  x = E.useStorm(x, D, 'champagne', 'ger');
  throwsWith(() => E.useStorm(x, D, 'lorraine', 'ger'), 'this turn');
});

// ── §11 morale and winning ──
test('morale: −1 after losing 6 pieces in a turn; at 0 the nation leaves (§11.1)', () => {
  const s = board();
  s.lost = { fra: 6, ger: 5 };
  heavyLosses(s, D);
  eq([s.morale.fra, s.morale.ger], [7, 9], 'only France');
  s.morale.ita = 0; s.atWar.ita = true;
  put(s, 'venetia', 'ita', 'inf', 3);
  checkMorale(s, D);
  check(s.out.ita && !count(s, 'venetia', 'ita', 'inf'), 'Italy sues for peace');
  eq(E.tside(s, 'rome'), null, 'its land is neutral');
});

test('morale: −1 a turn from Autumn 1917 (§11.1)', () => {
  const s = board({ turn: '1917-autumn', step: 'events' });
  Object.assign(s.fired, { schlieffen: 0 }); s.italyTurn = 2; s.atWar.ita = true; s.atWar.gre = true; s.unrestricted = 1;
  s.eventCursor = 0;
  runEvents(s, D, chooseEvent);
  eq(s.morale.gbr, 8, 'Britain 9 → 8');
});

test('leaving the war: land it took goes back to its first owner (§11.1)', () => {
  const s = board();
  s.owner.serbia = 'aut';
  removeNation(s, D, 'aut');
  eq(s.owner.serbia, 'srb', 'Serbia freed');
  eq(E.tside(s, 'vienna'), null, 'Vienna neutral');
});

test('sudden death: Paris and another capital at the end of an Entente turn (§11.2)', () => {
  const s = board({ side: 'entente' });
  s.owner.paris = 'ger';
  check(!suddenDeath(clone(s), D, 'entente'), 'Paris alone is not enough');
  s.owner.rome = 'aut'; s.atWar.ita = true;
  eq(suddenDeath(s, D, 'entente').winner, 'cp', 'Paris and Rome');
});

test('sudden death: Berlin taken; or two nations out (§11.2)', () => {
  const s = board({ side: 'cp' });
  s.owner.berlin = 'rus';
  eq(suddenDeath(s, D, 'cp').how, 'berlin', 'Berlin');
  const c = board();
  c.out.fra = true; c.out.rus = true;
  eq(suddenDeath(c, D, 'cp').how, 'collapse', 'France and Russia out');
  const e = board();
  e.out.aut = true; e.out.ott = true;
  eq(suddenDeath(e, D, 'entente').winner, 'entente', 'Austria and the Ottomans out');
});

test('armistice: 7 cities CP win, 6 a draw, 5 or fewer Entente (§11.3)', () => {
  const at = (extra) => {
    const s = board({ turn: '1918-autumn' });
    s.atWar.ott = true;                                     // Berlin, Vienna, Constantinople = 3
    for (const t of extra) s.owner[t] = 'ger';
    return armistice(s, D).winner;
  };
  eq(at(['belgium', 'poland']), 'entente', '5');
  eq(at(['belgium', 'poland', 'serbia']), 'draw', '6');
  eq(at(['belgium', 'poland', 'serbia', 'lorraine']), 'cp', '7');
  eq(E.scoreLine(board(), D).startsWith('Victory cities: Central Powers 2'), true, 'score chip');
});

test('computer: with the Central Powers on 7 cities the Entente throw everything at one (§12)', () => {
  const s = board({ turn: '1916-spring', side: 'entente', step: 'attack' });
  s.levels = { cp: 'regular', entente: 'regular' };
  s.ai.opening = { cp: 'schlieffen', entente: 'west' };
  for (const t of ['poland', 'serbia', 'lorraine', 'rome']) { s.owner[t] = 'ger'; put(s, t, 'ger', 'inf', 6); }
  s.owner.belgium = 'ger'; put(s, 'belgium', 'ger', 'inf', 3);
  put(s, 'picardy', 'fra', 'inf', 4); put(s, 'picardy', 'fra', 'art', 1);
  check(mustRetake(s, D, 'entente') && !mustRetake(s, D, 'cp'), 'only the Entente');
  eq(garrison(s, D, 'picardy', 'entente'), 0, 'nothing kept back outside its cities');
  aiAttacks(s, D, 'entente');
  check('belgium' in s.battles, 'attacks Brussels at poor odds');
  s.owner.rome = 'ita';
  check(!mustRetake(s, D, 'entente'), 'not at 6');
});

test('the city target: 7 after a full turn wins at once, not after half a turn (§11.3)', () => {
  const at = (turn, cities) => {
    const s = board({ turn, side: 'entente' });                 // Berlin and Vienna = 2
    for (const t of cities) s.owner[t] = 'ger';
    return cityTarget(s, D);
  };
  const five = ['belgium', 'poland', 'serbia', 'lorraine', 'rome'];
  eq(at('1916-spring', five).how, 'cities', '7 wins');
  eq(at('1916-spring', five).winner, 'cp', 'for the Central Powers');
  eq(at('1916-spring', five.slice(1)), null, '6 is not enough');
  eq(at('1914-aug', []), null, 'the Entente do not win for holding theirs');
  // Through the turn order: the war goes on after the Central Powers' half, and ends after the Entente's.
  let s = board({ turn: '1916-spring', side: 'cp', step: 'place' });
  for (const t of five) { s.owner[t] = 'ger'; put(s, t, 'ger', 'inf', 3); }
  s = E.endStep(s, D);
  eq(s.result, null, 'the Entente still have their half');
  while (!s.result && s.side === 'entente') s = E.endStep(s, D);
  eq(s.result?.how, 'cities', 'then it is over');
  eq(s.step, 'over', 'no more turns');
  check(P.resultWords(s, D).why.includes('7 victory cities'), 'the report card says why');
});

// ── the whole engine ──
test('engine: actions never change the state they are given', () => {
  const s = board({ side: 'cp', step: 'buy' });
  const before = JSON.stringify(s);
  E.buy(s, D, 'ger', 'inf', 1);
  eq(JSON.stringify(s), before, 'unchanged');
});

test('engine: steps go research → buy → attack → battles → moves → place (§6.2)', () => {
  let s = E.startGame(D, { seed: 2, control: { cp: 'human', entente: 'computer' } });
  s = E.answerEvent(s, D, 'belgium');
  const seen = [s.step];
  for (let i = 0; i < 5; i++) { s = E.endStep(s, D); seen.push(s.step); }
  eq(seen, ['research', 'buy', 'attack', 'battles', 'moves', 'place'], 'steps');
  s = E.endStep(s, D);
  eq(s.side, 'entente', 'then the Entente');
  s = E.playComputerSide(s, D);
  eq([s.t, s.side], [1, 'cp'], 'next turn, Central Powers first');
});

test('engine: a computer war ends, and the same seed plays the same war', () => {
  const a = E.playWar(D, { seed: 42 });
  const b = E.playWar(D, { seed: 42 });
  check(a.result && ['cp', 'entente', 'draw'].includes(a.result.winner), 'a result');
  eq(a.result, b.result, 'same result');
  eq(a.rng, b.rng, 'same dice');
});

// ── The screen's helpers (v3/js/play.js, milestone G3a) ──
test('attack group: pieces move together, and an empty territory falls once they are all in', () => {
  const s = board({ side: 'cp', step: 'attack' });
  put(s, 'alsace', 'ger', 'inf', 2); put(s, 'alsace', 'ger', 'art', 1);
  const after = E.attackGroup(s, D, { from: 'alsace', to: 'burgundy', pieces: [{ nation: 'ger', unit: 'inf', count: 2 }, { nation: 'ger', unit: 'art', count: 1 }] });
  eq(after.owner.burgundy, 'ger', 'taken');
  eq(after.units.burgundy.ger, { inf: 2, art: 1 }, 'all of them there');
  throwsWith(() => E.attackGroup(s, D, { from: 'alsace', to: 'burgundy', pieces: [{ nation: 'ger', unit: 'inf', count: 2 }, { nation: 'ger', unit: 'art', count: 5 }] }), 'already moved');
  eq(s.units.alsace.ger, { inf: 2, art: 1 }, 'a refused order changes nothing');
});

test('screen: the glowing targets are exactly the moves the rules allow', () => {
  const s = board({ side: 'cp', step: 'attack' });
  put(s, 'alsace', 'ger', 'inf', 2); put(s, 'alsace', 'ger', 'cav', 1);
  put(s, 'lorraine', 'fra', 'inf', 1);
  const inf = [{ nation: 'ger', unit: 'inf', count: 2 }];
  const t = P.targetsFor(s, D, 'alsace', inf, 'attack');
  check(t.includes('lorraine') && t.includes('burgundy'), 'neighbours: ' + t);
  for (const to of D.terrIds) {
    let legal = true;
    try { E.attackGroup(s, D, { from: 'alsace', to, pieces: inf }); } catch { legal = false; }
    eq(t.includes(to), legal, 'target ' + to);
  }
  // cavalry reaches further, but together with infantry only as far as the infantry
  const both = P.targetsFor(s, D, 'alsace', [...inf, { nation: 'ger', unit: 'cav', count: 1 }], 'attack');
  check(both.every((x) => t.includes(x)), 'mixed groups go where all can go');
  eq(P.targetsFor(s, D, 'alsace', [], 'attack'), [], 'nothing chosen, nothing glows');
});

test('screen: the ways to move from a place depend on the step', () => {
  const s = board({ side: 'entente', step: 'attack' });
  put(s, 'london', 'gbr', 'inf', 2); put(s, 'north-sea', 'gbr', 'tpt', 1);
  const atk = P.modesFor(s, D, 'london');
  check(atk.includes('attack') && atk.includes('land:north-sea'), 'attack, and by sea: ' + atk);
  s.step = 'moves';
  const mv = P.modesFor(s, D, 'london');
  check(mv.includes('move'), 'moves: ' + mv);
  check(P.modesFor(s, D, 'north-sea').includes('sea'), 'ships sail');
  s.step = 'buy';
  eq(P.modesFor(s, D, 'london'), [], 'nothing moves in the buy step');
});

test('screen: transports and rail limit how many pieces can be picked', () => {
  const s = board({ side: 'entente', step: 'moves' });
  put(s, 'london', 'gbr', 'inf', 5); put(s, 'north-sea', 'gbr', 'tpt', 1);
  const piece = P.movable(s, D, 'london')[0];
  eq(piece.free, 5, 'five free');
  eq(P.pickLimit(s, D, 'land:north-sea', piece), 2, 'one transport carries 2');
  eq(P.pickLimit(s, D, 'rail', piece), D.rules.rail.unitsPerNation, 'rail: 4 a nation');
});

test('screen: gas is offered only where the nation attacks with it', () => {
  const s = board({ side: 'cp', step: 'attack' });
  put(s, 'alsace', 'ger', 'inf', 3); put(s, 'lorraine', 'fra', 'inf', 1);
  let x = P.applyMove(s, D, 'alsace', 'lorraine', [{ nation: 'ger', unit: 'inf', count: 3 }], 'attack');
  eq(P.specials(x, D, 'lorraine').map((o) => o.id), [], 'no gas researched');
  x.tech.ger.push('gas');
  eq(P.specials(x, D, 'lorraine').map((o) => o.id), ['gas:ger'], 'gas once it is researched');
  x = P.specials(x, D, 'lorraine')[0].apply(x);
  eq(x.battles.lorraine.gas, 'ger', 'used');
  eq(P.specials(x, D, 'lorraine').map((o) => o.id), [], 'once a year');
});

test('screen: placing lists the pieces waiting and where they may go', () => {
  const s = board({ side: 'entente', step: 'place' });
  s.atWar.usa = true;
  s.bought = { usa: { inf: 2 }, fra: { inf: 1 } };
  eq(P.waitingList(s), [{ nation: 'usa', unit: 'inf', count: 2 }, { nation: 'fra', unit: 'inf', count: 1 }], 'waiting');
  eq(P.placeTargets(s, D, 'usa', 'inf').sort(), ['burgundy', 'london', 'picardy'], 'the three US ports');
});

test('screen: words for the top bar, the income line and a battle', () => {
  for (const st of ['research', 'buy', 'attack', 'battles', 'moves', 'place']) check(P.NEXT_LABEL[st] && P.STEP_SHORT[st] && P.STEP_HELP[st], st);
  eq(P.sideTurn(D, 'entente'), "The Entente's turn", 'Entente');
  eq(P.sideTurn(D, 'cp'), "The Central Powers' turn", 'Central Powers');
  eq(P.piecesText({ inf: 2, art: 1 }), '2 infantry and 1 artillery', 'pieces');
  const rep = { loc: 'lorraine', attacker: 'cp', attackerLost: { inf: 1 }, defenderLost: { inf: 2 }, outcome: 'contested' };
  eq(P.reportText(rep, D), 'Lorraine and Verdun: Central Powers lost 1 infantry; Entente lost 2 infantry. The battle goes on.', 'report');
  const s = E.newGame(D, { seed: 1 });
  eq(P.incomeText(s, D, 'ger'), String(E.incomeLine(s, D, 'ger').total), 'plain income');
});

test('screen: the other side\'s battles are kept for the turn report', () => {
  let s = E.startGame(D, { seed: 5, control: { cp: 'computer', entente: 'human' } });
  s = E.playComputerSide(s, D);
  eq(s.side, 'entente', 'the Entente to play');
  check(Array.isArray(s.lastReports), 'the Central Powers\' battles are kept');
  check(s.lastReports.every((r) => r.attacker === 'cp'), 'theirs');
});

test('screen: the report after the computer\'s turn adds up and says nothing twice', () => {
  const s = board({ side: 'cp', step: 'research' });
  s.owner.alsace = 'fra';
  s.lastReports = [
    { loc: 'alsace', attacker: 'entente', attackerLost: { inf: 2 }, defenderLost: { inf: 3, art: 1 }, outcome: 'captured' },
    { loc: 'med', attacker: 'entente', attackerLost: { 'dn-damaged': 1 }, defenderLost: { dn: 1 }, outcome: 'cleared' },
  ];
  const r = P.turnReport(s, D, ['France takes Alsace-Lorraine.', 'Italy joins the war.']);
  eq(r.summary, 'They fought 1 land battle and won 1. You lost 5 pieces in all; they lost 2.', 'summary');
  eq(r.lines, ['France takes Alsace-Lorraine. You lost 3 infantry and 1 artillery; they lost 2 infantry.',
    'Mediterranean: your ships there are gone. You lost 1 dreadnought; they lost nothing.',
    'Italy joins the war.'], 'lines, the worst first');
});

test('screen: where the computer\'s attacks came from is kept for the map', () => {
  let s = E.startGame(D, { seed: 1, control: { cp: 'computer', entente: 'human' } });
  s = E.playComputerSide(s, D);
  check(s.lastAttacks.length > 0, 'some attacks');
  check(s.lastAttacks.every((a) => D.terr[a.from] && D.terr[a.to]), 'from and to');
  eq(s.attacksMade, [], 'a clean list for the player');
});

// ── §12 the computer (G4) ──
test('computer: a bolder level keeps fewer men at home (§12)', () => {
  const s = board({ side: 'cp' });
  put(s, 'champagne', 'fra', 'inf', 20);
  const keep = D.ai.levels.map((l) => { s.levels.cp = l.id; return garrison(s, D, 'belgium', 'cp'); });
  s.owner.belgium = 'ger';
  for (let i = 1; i < keep.length; i++) check(keep[i] <= keep[i - 1], `level ${i} keeps ${keep[i]} after ${keep[i - 1]}`);
  check(keep[3] < keep[0], 'Field Marshal keeps fewer than Recruit');
});

test('computer: holds nothing back in the war\'s last half-turn (§12)', () => {
  const s = board({ side: 'entente', turn: '1918-autumn' });
  put(s, 'rhineland', 'ger', 'inf', 10);
  check(lastMove(s, D, 'entente') && !lastMove(s, D, 'cp'), 'only the Entente move last');
  eq(garrison(s, D, 'paris', 'entente'), 0, 'nothing kept in Paris');
  s.t--;
  check(!lastMove(s, D, 'entente') && garrison(s, D, 'paris', 'entente') >= 2, 'a turn earlier Paris is held');
});

test('computer: buys more infantry while its land is short of men (§12)', () => {
  const s = board({ side: 'cp', step: 'buy' });
  s.treasury.ger = 15;
  for (const t of D.terrIds) if (s.owner[t] === 'ger') put(s, t, 'ger', 'inf', 10);
  const calm = buyMix(s, D, 'ger', 'cp');
  eq(calm.inf, D.ai.buy.ger.inf, 'the usual mix when safe');
  for (const t of D.terrIds) if (s.owner[t] === 'ger') delete s.units[t];
  put(s, 'poland', 'rus', 'inf', 30); put(s, 'lorraine', 'fra', 'inf', 30);
  check(buyMix(s, D, 'ger', 'cp').inf > calm.inf, 'more infantry when pressed');
});

test('computer: attacks at long odds on its last move, but not before (§12)', () => {
  const attacks = (turn) => {
    const s = board({ side: 'entente', turn });
    put(s, 'lorraine', 'fra', 'inf', 3); put(s, 'alsace', 'ger', 'inf', 2);
    aiAttacks(s, D, 'entente');
    return 'alsace' in s.battles;
  };
  check(!attacks('1916-autumn'), 'not in 1916');
  check(attacks('1918-autumn'), 'on the last move');
});

// ── G3b: the screen's battle board, research orders, saves and the end ──
test('screen: an attack on enemy pieces shows the odds first; an empty one doesn\'t', () => {
  const c = twoBattles();
  check(P.needsOdds(c, D, 'lorraine', 'attack'), 'enemy pieces: odds');
  const e = board({ side: 'cp' });
  e.contested = {};
  check(!P.needsOdds(e, D, 'lorraine', 'attack'), 'nobody there: taken at once');
  check(!P.needsOdds(c, D, 'lorraine', 'move'), 'not an attack');
  const w = P.oddsWords(c, D, 'lorraine');
  check(/6 infantry|2 infantry hit on 2/.test(w.you), 'your dice: ' + w.you);
  check(/within 3 turns: \d+%/.test(w.chance), 'chances');
});

test('screen: the battle board\'s losses default to cheapest first (§7)', () => {
  const x = E.beginBattles(twoBattles(), D);
  const c = P.lossChoice(x, D);
  eq(c.need, x.roll.rd.hits, 'one loss per hit');
  eq(sum(c.pick), c.need, 'all chosen');
  check(!c.pick.art || c.pick.inf === c.pieces.inf, 'infantry before guns');
  check(P.rollingFace(3, 2) >= 1 && P.rollingFace(3, 2) <= 6 && P.rollingFace(3, 2) === P.rollingFace(3, 2), 'rolling faces are fixed');
});

test('screen: research orders carry on; the step is skipped when nothing changed', () => {
  const s = E.newGame(D, { seed: 1, control: { cp: 'human', entente: 'computer' } });
  s.step = 'research';
  const majors = P.sideNations(s, D).filter((n) => D.nat[n].major);
  const plan0 = P.researchPlan(s, D, {}, {});
  check(!plan0.skip && plan0.changed.length === majors.length, 'no orders yet: ask');
  const pid = E.researchOptions(s, D, majors[0])[0];
  const orders = {}, seen = {};
  for (const n of majors) { orders[n] = 'none'; seen[n] = E.researchOptions(s, D, n).join(','); }
  orders[majors[0]] = pid;
  const plan = P.researchPlan(s, D, orders, seen);
  check(plan.skip, 'nothing changed: skip');
  eq(plan.fund, [[majors[0], pid]], 'fund the standing order');
  const poor = clone(s); poor.treasury[majors[0]] = 0;
  check(!P.researchPlan(poor, D, orders, seen).skip, 'can\'t afford it: ask');
  const done = clone(s); done.tech[majors[0]] = [pid];
  check(!P.researchPlan(done, D, orders, seen).skip || !E.researchOptions(done, D, majors[0]).includes(pid), 'finished: ask');
  eq(P.researchLine(s, D, majors[0], pid), `${D.proj[pid].name} 0/${D.proj[pid].turns}`, 'progress words');
});

// ── Gate D's warnings ──
test('screen: moving everyone out warns when an enemy could walk in', () => {
  const s = board({ side: 'cp', step: 'attack' });
  s.owner.belgium = 'ger';
  put(s, 'belgium', 'ger', 'inf', 3);
  put(s, 'picardy', 'fra', 'inf', 2);
  const all = [{ nation: 'ger', unit: 'inf', count: 3 }];
  const w = P.emptyWarning(s, D, 'belgium', all, 'attack');
  check(/Nobody would be left in Belgium \(a victory city\)/.test(w) && w.includes('Picardy'), String(w));
  eq(P.emptyWarning(s, D, 'belgium', [{ ...all[0], count: 2 }], 'attack'), null, 'one stays: no warning');
  s.units.picardy = {};
  eq(P.emptyWarning(s, D, 'belgium', all, 'attack'), null, 'no enemy in reach: no warning');
  put(s, 'paris', 'fra', 'inf', 1);
  eq(P.emptyWarning(s, D, 'belgium', all, 'attack'), null, 'infantry two away can\'t reach it');
  s.side = 'entente'; s.step = 'moves'; s.t = D.turns.length - 1;
  put(s, 'picardy', 'fra', 'inf', 1); put(s, 'belgium', 'ger', 'inf', 1);
  eq(P.emptyWarning(s, D, 'picardy', [{ nation: 'fra', unit: 'inf', count: 1 }], 'move'), null, 'nobody moves after the last half-turn');
});

test('screen: research that leaves too little to buy a piece says so', () => {
  const s = board({ side: 'cp', step: 'research' });
  s.atWar.ott = true; s.treasury.ott = 4; s.treasury.ger = 15;
  check(P.fundWarning(s, D, 'ott', 'gas').startsWith('Leaves 1 PP'), 'before funding');
  eq(P.fundWarning(s, D, 'ger', 'gas'), '', 'Germany can still buy');
  check(P.fundWarningAll(s, D, 'ott') && !P.fundWarningAll(s, D, 'ger'), 'said once for the whole nation');
  let x = E.fundResearch(E.fundResearch(s, D, 'ott', 'gas'), D, 'ger', 'gas');
  eq(P.starvedByResearch(x, D), ['Ottoman Empire: research took 3 PP. The 1 PP left can\'t buy a piece.'], 'after funding');
  x = E.endStep(x, D);
  x = E.buy(x, D, 'ger', 'inf', 4);
  eq(P.starvedByResearch(x, D).length, 1, 'money spent on pieces is not research\'s fault');
});

test('screen: warnings about the city count, in 1918 and whenever the target is held (§11.3)', () => {
  eq(P.countWarning(board({ turn: '1917-autumn' }), D), null, 'not before 1918');
  check(P.countWarning(board({ turn: '1918-spring' }), D).startsWith('3 turns left'), 'spring');
  check(P.countWarning(board({ turn: '1918-autumn' }), D).startsWith('This is the last turn. The Central Powers win at once if they hold 7 cities'), 'autumn');
  const s = board({ turn: '1916-spring', side: 'entente' });
  for (const t of ['belgium', 'poland', 'serbia', 'lorraine', 'rome']) s.owner[t] = 'ger';
  check(P.countWarning(s, D).startsWith('The Central Powers hold 7 cities. Unless the Entente'), 'any year');
});

test('screen: the report says what changed each income, and it adds up', () => {
  const s = board({ side: 'cp', step: 'research' });
  const before = P.incomeNow(s, D);
  eq(P.incomeChanges(s, D, before), [], 'nothing changed: nothing said');
  eq(P.incomeChanges(s, D, {}), [], 'no earlier report to compare with');
  const x = clone(s);
  x.contested.rhineland = 'entente'; x.owner.alsace = 'fra';
  const was = before.ger.total;
  eq(P.incomeChanges(x, D, before), [`Germany's income ${was} → ${was - 6}: −5 Rhineland and Ruhr (a battle there), −1 Alsace-Lorraine (lost).`], 'a battle and a loss');
  eq(P.incomeChanges(s, D, P.incomeNow(x, D)), [`Germany's income ${was - 6} → ${was}: +5 from Rhineland and Ruhr, +1 from Alsace-Lorraine.`], 'and back');
  const y = clone(s); y.ppmod.aut = -1;
  check(P.incomeChanges(y, D, before)[0].endsWith('−1 the Trentino given up.'), 'the Trentino');
  y.ppmod.rus = -3; y.side = 'entente';
  check(P.incomeChanges(y, D, before)[0].endsWith('−3 the revolution.'), 'the revolution');
  let w = E.startGame(D, { seed: 9, control: { cp: 'computer', entente: 'computer' } });
  while (!w.result) {
    for (const [n, p] of Object.entries(P.incomeNow(w, D))) {
      const sum = Object.values(p.parts).reduce((a, b) => a + b, D.nat[n].placesAt === 'ports' ? D.nat[n].income : 0);
      check(Math.max(0, sum) === p.total, `${n} at ${w.t}: ${sum}, not ${p.total}`);
    }
    for (const t of P.incomeChanges(w, D, before)) check(!/undefined|NaN/.test(t), t);
    w = E.playComputerSide(w, D);
  }
});

test('screen: an attack with under 10% says so', () => {
  const s = board({ side: 'cp' });
  s.battles.picardy = {};
  put(s, 'picardy', 'ger', 'inf', 1); put(s, 'picardy', 'fra', 'inf', 8);
  check(/^Under 10% to take it, even in 3 turns/.test(P.oddsWords(s, D, 'picardy').slim), 'hopeless');
  put(s, 'picardy', 'ger', 'inf', 14); put(s, 'picardy', 'ger', 'art', 6);
  eq(P.oddsWords(s, D, 'picardy').slim, null, 'a real attack: no warning');
  s.units.picardy.ger = { inf: 4 };
  s.t = D.turns.length - 1;
  check(/last turn/.test(P.oddsWords(s, D, 'picardy').slim), 'four dice can\'t score eight hits');
});

test('screen: a nation with no project says "nothing funded"', () => {
  eq(P.researchLine(board(), D, 'aut', 'none'), 'nothing funded', 'words');
});

test('screen: the end of the war in words, with the report card\'s stamp', () => {
  const s = E.newGame(D, { seed: 1, control: { cp: 'human', entente: 'computer' } });
  s.result = { winner: 'entente', how: 'armistice', cities: 4, turn: 13 };
  let w = P.resultWords(s, D);
  eq(w.title, 'Entente win', 'title');
  eq(w.stamp, 'DEFEAT', 'the player\'s side lost');
  s.control = { cp: 'computer', entente: 'human' };
  eq(P.resultWords(s, D).stamp, 'ARMISTICE', 'the player\'s side won at the armistice');
  s.control = { cp: 'human', entente: 'computer' };
  check(w.why.includes('4 victory cities'), 'why');
  s.result = { winner: 'entente', how: 'berlin', turn: 9 };
  w = P.resultWords(s, D);
  eq(w.stamp, 'DEFEAT', 'the player lost');
  check(w.why.includes('Berlin'), 'Berlin');
  s.result = { winner: 'draw', how: 'armistice', cities: 6, turn: 13 };
  eq(P.resultWords(s, D).stamp, 'PEACE NEGOTIATED', 'a draw');
});

// A pretend localStorage for the save tests.
function fakeStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('saves: the war and the screen\'s notes come back exactly; Play again clears them', () => {
  const st = fakeStore();
  let s = E.newGame(D, { seed: 9, control: { cp: 'human', entente: 'computer' } });
  s.step = 'research';
  s = E.endStep(s, D);
  check(!Save.hasSave(st, D), 'nothing saved yet');
  check(Save.saveGame(st, s, { seenLog: 3, orders: { ger: 'gas' } }), 'saved');
  const g = Save.loadGame(st, D);
  eq(g.s, s, 'the same state');
  eq(g.ui.orders, { ger: 'gas' }, 'the research orders');
  Save.clearSave(st);
  check(!Save.hasSave(st, D), 'cleared');
});

test('saves: a bad file, another version or a broken store is refused kindly', () => {
  check(!Save.readSave('not json', D).ok, 'not JSON');
  check(/isn’t a Great War save/.test(Save.readSave('{"app":"x"}', D).error), 'another app');
  const s = E.newGame(D, { seed: 2 });
  const old = JSON.parse(Save.saveText(s));
  old.version = 0; old.state.version = 0;
  check(/another version/.test(Save.readSave(JSON.stringify(old), D).error), 'old version');
  const bad = JSON.parse(Save.saveText(s));
  bad.state.side = 'nobody';
  check(/damaged/.test(Save.readSave(JSON.stringify(bad), D).error), 'damaged');
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('no'); } };
  check(!Save.saveGame(broken, s), 'a full store: false, no crash');
  check(Save.loadGame(broken, D) === null, 'a blocked store: nothing');
  Save.clearSave(broken);
});

// ── §13 the generals ──
// A board at a date with one general in command, and both sides' pieces at a place.
function withGeneral(id, turn, side, step = 'attack') {
  const s = board({ turn, side, step });
  const n = D.gen[id].nation;
  s.atWar[n] = true;
  s.general = { [n]: id };
  return s;
}
const oddsAt = (s, loc) => E.battleOdds(s, D, loc, E.land(s, loc, s.side));
const attack = (s, from, to, nation, unit, count) => E.attackMove(s, D, { from, to, nation, unit, count });
// Fight this turn's battles; the seed is searched so the attack fails (or not).
function fightUntil(make, want) {
  for (let seed = 1; seed < 400; seed++) {
    const s = make();
    s.rng = seed;
    const x = E.endStep(s, D);
    if (want(x)) return x;
  }
  throw new Error('no seed gives that result');
}

test('generals: every card and telegram is complete, and each nation starts with its first man (§13)', () => {
  eq(D.generals.length, 15, 'cards');
  for (const g of D.generals) check(D.nat[g.nation] && g.text && g.card && g.history, g.id);
  for (const o of D.offers) {
    check(o.title && o.text && E.T(D, o.from) > 0 && o.options.includes(o.historical), o.id);
    for (const x of o.options) eq(D.gen[x].nation, o.nation, x);
  }
  eq(E.newGame(D, { seed: 1 }).general, { aut: 'conrad', fra: 'joffre', gbr: 'french', rus: 'nicholas' }, 'August 1914');
});

test('generals: Falkenhayn in Autumn 1914, Enver when the Ottomans join, without a telegram (§13)', () => {
  const s = board({ turn: '1914-autumn', step: 'events' });
  s.fired.schlieffen = 0; s.italyTurn = 99;
  check(runEvents(s, D, chooseEvent), 'nobody is asked');
  eq([s.general.ger, s.general.ott], ['falkenhayn', 'enver'], 'in command');
  check(!s.general.ita, 'no Cadorna before Italy joins');
});

test('generals: a telegram offers Haig: appoint him or keep Sir John French; it comes once (§13)', () => {
  let s = E.startGame(D, { seed: 1, control: { cp: 'computer', entente: 'human' } });
  s.t = E.T(D, '1916-spring'); s.side = 'cp'; s.italyTurn = 99; s.fired['ottoman-joins'] = 1;
  beginSide(s, D, chooseEvent);
  eq(s.pendingChoice.event, 'offer-haig', 'the offer');
  const names = P.choiceOptions(s, D, D.ev['offer-haig']);
  eq(names.map((o) => o.name), ['Appoint Haig', 'Keep Sir John French'], 'answers');
  check(/loses 1 morale/.test(names[0].effect), 'the price is on the telegram');
  check(/adds nothing now/.test(names[1].effect), 'and that his bonus is over');
  eq(E.answerEvent(s, D, 'haig').general.gbr, 'haig', 'appointed');
  const kept = E.answerEvent(s, D, 'keep');
  eq(kept.general.gbr, 'french', 'kept');
  kept.eventCursor = 0; kept.step = 'events';
  check(runEvents(kept, D, chooseEvent), 'not offered twice');
});

test('generals: France chooses between Nivelle, Pétain and Joffre; Pétain is offered again unless he is in command (§13)', () => {
  const s = board({ turn: '1917-spring', side: 'cp', step: 'events' });
  s.general = { fra: 'joffre' }; s.italyTurn = 99; s.unrestricted = 1; s.fired.schlieffen = 0;
  s.eventCursor = D.events.findIndex((e) => e.id === 'offer-france-1917');
  check(!runEvents(s, D, chooseEvent), 'asked');
  eq(s.pendingChoice.options, ['nivelle', 'petain', 'keep'], 'three answers');
  for (const [first, asked] of [['nivelle', true], ['keep', true], ['petain', false]]) {
    const x = E.answerEvent(s, D, first);
    x.t++; x.step = 'events'; x.pendingChoice = null;
    x.eventCursor = D.events.findIndex((e) => e.id === 'offer-petain');
    eq(!runEvents(x, D, chooseEvent) && x.pendingChoice.event === 'offer-petain', asked, 'after ' + first);
  }
});

test('generals: Falkenhayn: France loses 1 morale once a year after losing 8 pieces in a turn (§13)', () => {
  const s = withGeneral('falkenhayn', '1915-spring', 'entente');
  const lose = (k) => { s.lost = { fra: k }; const m = s.morale.fra; heavyLosses(s, D); return m - s.morale.fra; };
  eq(lose(7), 1, '7 pieces: only the heavy losses');
  eq(lose(8), 2, '8 pieces: 1 for heavy losses, 1 for Falkenhayn');
  eq(lose(8), 1, 'only once a year');
  s.t = E.T(D, '1916-spring');
  eq(lose(8), 2, 'again next year');
});

test('generals: Hindenburg and Ludendorff: 6 rail moves for Germany only (§13)', () => {
  const s = withGeneral('hindenburg', '1916-autumn', 'cp', 'moves');
  eq([E.railLeft(s, D, 'ger'), E.railLeft(s, D, 'aut')], [6, 4], 'rail moves');
});

test('generals: Conrad: once a year an attack\'s infantry hit on 2; failing costs 1 morale (§13)', () => {
  const make = () => {
    let s = withGeneral('conrad', '1915-spring', 'cp');
    put(s, 'galicia', 'aut', 'inf', 4); put(s, 'poland', 'rus', 'inf', 6);
    s = attack(s, 'galicia', 'poland', 'aut', 'inf', 4);
    const before = oddsAt(s, 'poland').thisTurn;
    s = E.giveOrder(s, D, 'poland', 'aut');
    check(oddsAt(s, 'poland').thisTurn > before, 'the odds show it');
    eq(hitOn(oddsAt(s, 'poland').attacker, 'inf'), [[4, 2]], 'all on 2');
    throwsWith(() => E.giveOrder(s, D, 'poland', 'aut'), 'this year');
    return s;
  };
  const x = fightUntil(make, (r) => r.reports[0].outcome !== 'captured');
  eq(x.morale.aut, 5, 'one morale lost');
  check(/Conrad/.test(x.reports[0].notes[0]) && /Conrad/.test(P.reportText(x.reports[0], D)), 'the report says why');
});

test('generals: an attack that takes the territory costs nothing (§13)', () => {
  let s = withGeneral('conrad', '1915-spring', 'cp');
  put(s, 'galicia', 'aut', 'inf', 12); put(s, 'poland', 'rus', 'inf', 1);
  s = E.giveOrder(attack(s, 'galicia', 'poland', 'aut', 'inf', 12), D, 'poland', 'aut');
  const x = E.endStep(s, D);
  eq([x.reports[0].outcome, x.morale.aut], ['captured', 7], 'taken: only the +1 for a victory city');
});

test('generals: a battle with an order can\'t be withdrawn from (§13)', () => {
  const s = withGeneral('conrad', '1915-spring', 'cp');
  put(s, 'poland', 'aut', 'inf', 4); put(s, 'poland', 'rus', 'inf', 6); put(s, 'galicia', 'aut', 'inf', 1);
  s.contested.poland = 'cp'; s.battles.poland = {};
  throwsWith(() => E.withdraw(E.giveOrder(s, D, 'poland', 'aut'), D, 'poland', 'galicia'), 'order');
});

test('generals: Arz: Austrian infantry hit on 2 beside 2 or more German pieces (§13)', () => {
  const s = withGeneral('arz', '1917-spring', 'cp');
  put(s, 'poland', 'aut', 'inf', 3); put(s, 'poland', 'ger', 'inf', 1); put(s, 'poland', 'rus', 'inf', 3);
  s.contested.poland = 'cp'; s.battles.poland = {};
  eq(hitOn(oddsAt(s, 'poland').attacker, 'inf'), [[4, 1]], 'one German is not enough');
  put(s, 'poland', 'ger', 'art', 1);
  eq(hitOn(oddsAt(s, 'poland').attacker, 'inf'), [[4, 2]], 'three by Arz, one by the gun');
});

test('generals: Enver: on 2 against the Caucasus; a failed attack loses 1 extra infantry (§13)', () => {
  const make = (g = 'enver') => {
    const s = withGeneral(g, '1914-autumn', 'cp');
    put(s, 'anatolia', 'ott', 'inf', 5); put(s, 'caucasus', 'rus', 'inf', 6);
    return attack(s, 'anatolia', 'caucasus', 'ott', 'inf', 5);
  };
  eq(hitOn(oddsAt(make(), 'caucasus').attacker, 'inf'), [[5, 2]], 'on 2');
  const x = fightUntil(make, (r) => r.reports[0].outcome === 'contested');
  eq(5 - count(x, 'caucasus', 'ott', 'inf'), x.reports[0].defenderHits + 1, 'one more than the Russians hit');
  eq(x.reports[0].attackerLost.inf, x.reports[0].defenderHits + 1, 'and the report counts him');
  const last = fightUntil(make, (r) => r.reports[0].defenderHits === 4 && r.reports[0].outcome !== 'captured');
  eq([last.reports[0].outcome, last.contested.caucasus], ['repulsed', undefined], 'the last man lost ends the battle');
});

test('generals: Liman: warships hit on 2, not 3, when troops land on Ottoman soil (§13)', () => {
  const make = (g) => {
    const s = withGeneral('liman', '1915-spring', 'entente');
    if (!g) s.general = {};
    put(s, 'med', 'gbr', 'tpt', 2); put(s, 'med', 'gbr', 'dn', 2); put(s, 'egypt', 'gbr', 'inf', 4);
    put(s, 'constantinople', 'ott', 'inf', 3);
    return E.landing(s, D, { sea: 'med', from: 'egypt', to: 'constantinople', pieces: [{ nation: 'gbr', unit: 'inf', count: 4 }] });
  };
  eq(hitOn(oddsAt(make(true), 'constantinople').attacker, 'dn'), [[2, 2]], 'with Liman');
  eq(hitOn(oddsAt(make(false), 'constantinople').attacker, 'dn'), [[2, 3]], 'without (the odds count the warships)');
  const r = E.beginBattles(make(true), D);
  eq(hitOn(r.roll.A, 'dn'), [[2, 2]], 'and the real dice agree');
});

test('generals: Joffre: French pieces go by rail into a battle France defends; the British can\'t (§13)', () => {
  const s = withGeneral('joffre', '1914-autumn', 'entente', 'moves');
  put(s, 'burgundy', 'fra', 'inf', 2); put(s, 'burgundy', 'gbr', 'inf', 1);
  put(s, 'picardy', 'fra', 'inf', 1); put(s, 'picardy', 'ger', 'inf', 3);
  s.contested.picardy = 'cp';
  const go = (x, nation) => E.railMove(x, D, { from: 'burgundy', to: 'picardy', nation, unit: 'inf', count: 1 });
  eq(count(go(s, 'fra'), 'picardy', 'fra', 'inf'), 2, 'arrived');
  throwsWith(() => go(s, 'gbr'), 'railways');
  check(P.targetsFor(s, D, 'burgundy', [{ nation: 'fra', unit: 'inf', count: 1 }], 'rail').includes('picardy'), 'it glows');
  s.general = {};
  throwsWith(() => go(s, 'fra'), 'railways');
});

test('generals: Nivelle: once, no trenches and all infantry on 2; failing starts the mutinies (§13)', () => {
  const make = () => {
    const s = withGeneral('nivelle', '1917-spring', 'entente');
    put(s, 'paris', 'fra', 'inf', 5); put(s, 'alsace', 'ger', 'inf', 8);
    const from = D.terr.alsace.neighbours.find((t) => D.terr[t].owner === 'fra');
    s.units[from] = s.units.paris; if (from !== 'paris') delete s.units.paris;
    const x = E.giveOrder(attack(s, from, 'alsace', 'fra', 'inf', 5), D, 'alsace', 'fra');
    eq(hitOn(oddsAt(x, 'alsace').attacker, 'inf'), [[5, 2]], 'on 2');
    eq(hitOn(oddsAt(x, 'alsace').defender, 'inf'), [[8, 2]], 'trenches ignored');
    return x;
  };
  const x = fightUntil(make, (r) => r.reports[0].outcome === 'contested' && (r.lostAttacking.fra || 0) < 4);
  x.t++;
  check(!E.canAttack(x, D, 'fra'), 'France can\'t attack next turn');
  x.t += 3;
  put(x, 'alsace', 'fra', 'inf', 1); x.step = 'attack'; x.battles.alsace = {};
  throwsWith(() => E.giveOrder(x, D, 'alsace', 'fra'), 'used his formula');
});

test('generals: Pétain: guns can\'t cancel trenches in France, tanks can; one new French attack a turn (§13)', () => {
  const s = withGeneral('petain', '1917-summer', 'cp');
  put(s, 'paris', 'ger', 'inf', 2); put(s, 'paris', 'ger', 'art', 2); put(s, 'paris', 'fra', 'inf', 3);
  s.contested.paris = 'cp'; s.battles.paris = {};
  eq(hitOn(oddsAt(s, 'paris').defender, 'inf'), [[3, 3]], 'all still on 3');
  put(s, 'paris', 'ger', 'tank', 1);
  eq(hitOn(oddsAt(s, 'paris').defender, 'inf'), [[3, 2]], 'a tank ignores them');
  const f = withGeneral('petain', '1917-summer', 'entente');
  const pairs = [];
  for (const a of D.terrIds) for (const b of D.terr[a].neighbours) if (D.terr[a].owner === 'fra' && D.terr[b].owner === 'ger') pairs.push([a, b]);
  const [a, b] = pairs[0];
  const c = D.terr[a].neighbours.find((t) => t !== b);
  f.owner[c] = 'ger';
  put(f, a, 'fra', 'inf', 4); put(f, a, 'gbr', 'inf', 1); put(f, b, 'ger', 'inf', 1); put(f, c, 'ger', 'inf', 1);
  let x = attack(f, a, b, 'fra', 'inf', 1);
  x = attack(x, a, b, 'fra', 'inf', 1);                       // more men for the same attack
  throwsWith(() => attack(x, a, c, 'fra', 'inf', 1), 'only one new attack');
  check(attack(x, a, c, 'gbr', 'inf', 1), 'the British may');
});

test('generals: Sir John French: British infantry defend on 3 in the open, in 1914 and 1915 only (§13)', () => {
  const make = (turn) => {
    const s = withGeneral('french', turn, 'cp');
    put(s, 'picardy', 'ger', 'inf', 4); put(s, 'picardy', 'gbr', 'inf', 2); put(s, 'picardy', 'fra', 'inf', 2);
    s.contested.picardy = 'cp'; s.battles.picardy = {}; s.held.picardy = s.phaseNo;
    return s;
  };
  eq(hitOn(oddsAt(make('1915-autumn'), 'picardy').defender, 'inf'), [[2, 3], [2, 2]], '1915');
  eq(hitOn(oddsAt(make('1916-spring'), 'picardy').defender, 'inf'), [[4, 2]], '1916');
});

test('generals: Haig: a second round if the first doesn\'t settle it, for 1 morale; once a turn (§13)', () => {
  const make = () => {
    const s = withGeneral('haig', '1916-summer', 'entente');
    const [a, b] = ['picardy', D.terr.picardy.neighbours.find((t) => D.terr[t].owner === 'bel')];
    s.atWar.bel = true; s.owner[b] = 'ger';
    put(s, a, 'gbr', 'inf', 8); put(s, b, 'ger', 'inf', 5);
    let x = attack(s, a, b, 'gbr', 'inf', 8);
    const before = oddsAt(x, b).thisTurn;
    x = E.giveOrder(x, D, b, 'gbr');
    check(oddsAt(x, b).thisTurn > before + 0.05, 'the odds count both rounds');
    return x;
  };
  const x = fightUntil(make, (r) => r.reports.length === 2);
  eq([x.reports[0].again, x.reports[1].round], ['haig', 2], 'two rounds');
  eq(x.morale.gbr - (x.reports[1].outcome === 'captured' ? 1 : 0), 8, 'one morale');
  const one = P.mergeRounds(x.reports);
  eq([one.length, one[0].outcome], [1, x.reports[1].outcome], 'told as one battle');
  eq(sum(one[0].defenderLost), sum(x.reports[0].defenderLost) + sum(x.reports[1].defenderLost), 'with all its losses');
  check(/Haig orders a second round. Britain loses 1 morale/.test(P.reportText(x.reports[0], D)), 'the first report');
  check(/two rounds, on Haig's order/.test(P.reportText(one[0], D)), 'the summary');
  const quick = fightUntil(make, (r) => r.reports.length === 1);
  check(quick.morale.gbr >= 9, 'no second round, no price');
});

test('generals: Grand Duke Nicholas: no morale lost for a city given up without a fight (§13)', () => {
  const make = (g) => {
    const s = withGeneral('nicholas', '1915-summer', 'entente', 'moves');
    if (!g) s.general = {};
    put(s, 'poland', 'rus', 'inf', 2); put(s, 'poland', 'ger', 'inf', 5);
    s.contested.poland = 'cp';
    const to = D.terr.poland.neighbours.find((t) => D.terr[t].owner === 'rus');
    return E.endStep(E.otherMove(s, D, { from: 'poland', to, nation: 'rus', unit: 'inf', count: 2 }), D);
  };
  const x = make(true);
  eq([x.owner.poland, x.morale.rus], ['ger', 6], 'Warsaw given up for nothing');
  eq(make(false).morale.rus, 4, 'without him, 2 morale');
});

test('generals: Brusilov: once a year, an attack ignores trenches, at no price (§13)', () => {
  let s = withGeneral('brusilov', '1916-summer', 'entente');
  put(s, 'ukraine', 'rus', 'inf', 6); put(s, 'galicia', 'aut', 'inf', 4);
  s = attack(s, 'ukraine', 'galicia', 'rus', 'inf', 6);
  eq(hitOn(oddsAt(s, 'galicia').defender, 'inf'), [[4, 3]], 'dug in');
  s = E.giveOrder(s, D, 'galicia', 'rus');
  eq(hitOn(oddsAt(s, 'galicia').defender, 'inf'), [[4, 2]], 'not any more');
  const o = P.specials(E.newGame(D, { seed: 1 }), D, 'galicia');
  eq(o, [], 'only in the attack step');
  eq(E.endStep(s, D).morale.rus, 6, 'no price');
});

test('generals: Cadorna: guns cancel double at Tyrol; every turn it doesn\'t fall costs 1 morale; Diaz ends that (§13)', () => {
  const make = (g = 'cadorna') => {
    const s = withGeneral(g, '1915-summer', 'entente');
    s.units.tyrol = { ita: { inf: 5, art: 2 }, aut: { inf: 7 } };
    s.contested.tyrol = 'entente'; s.battles.tyrol = {};
    return s;
  };
  eq(hitOn(oddsAt(make(), 'tyrol').defender, 'inf'), [[3, 3], [4, 2]], 'two guns cancel four');
  eq(hitOn(oddsAt(make('diaz'), 'tyrol').defender, 'inf'), [[5, 3], [2, 2]], 'with Diaz, two');
  const x = fightUntil(() => make(), (r) => r.reports[0].outcome === 'contested');
  eq(x.morale.ita, 4, 'the battle goes on: 1 morale');
  eq(fightUntil(() => make('diaz'), (r) => r.reports[0].outcome === 'contested').morale.ita, 5, 'not with Diaz');
});

test('generals: Diaz: 2 morale when he is appointed (§13)', () => {
  const s = withGeneral('cadorna', '1918-spring', 'cp', 'events');
  s.morale.ita = 3; s.italyTurn = 0;
  s.eventCursor = D.events.findIndex((e) => e.id === 'offer-diaz');
  runEvents(s, D, chooseEvent);
  const x = E.answerEvent(s, D, 'diaz');
  eq([x.general.ita, x.morale.ita], ['diaz', 5 + D.rules.morale.wearinessPerTurn], '3 + 2, less this turn\'s war-weariness');
});

test('generals: "within 3 turns" doesn\'t count this turn\'s order again next turn (§13)', () => {
  const ctx = { dug: true, allInfOn2: true };
  const once = estimate({ inf: 6 }, { inf: 5 }, ctx, D, 3).p;
  const always = estimate({ inf: 6 }, { inf: 5 }, { dug: true, storm: true }, D, 3).p;
  check(once < always, `${once} < ${always}`);
});

test('generals: a war saved before them gets the men history had in command (§13)', () => {
  const s = board({ turn: '1916-summer', side: 'entente' });
  s.atWar.ott = true; s.atWar.ita = true;
  const file = JSON.parse(Save.saveText(s));
  delete file.state.general; delete file.state.genUsed; delete file.state.newAttacks;
  const r = Save.readSave(JSON.stringify(file), D);
  check(r.ok, r.error);
  eq(r.s.general, { ger: 'falkenhayn', aut: 'conrad', ott: 'liman', fra: 'joffre', gbr: 'haig', rus: 'nicholas', ita: 'cadorna' }, 'in command');
});

test('computer: appoints the historical general, or Pétain when France is worn out (§12, §13)', () => {
  const s = board({ turn: '1917-spring' });
  eq(chooseEvent(s, D, D.ev['offer-france-1917']), 'nivelle', 'history');
  s.morale.fra = 2;
  eq(chooseEvent(s, D, D.ev['offer-france-1917']), 'petain', 'worn out');
});

test('computer: gives an order when it makes a good chance, and starts the attack for it (§12, §13)', () => {
  const make = (g) => {
    const s = withGeneral('brusilov', '1916-summer', 'entente');
    if (!g) s.general = {};
    put(s, 'ukraine', 'rus', 'inf', 20); put(s, 'galicia', 'aut', 'inf', 4);
    aiAttacks(s, D, 'entente');
    return s;
  };
  eq((make(true).battles.galicia || {}).orders, { rus: 'brusilov' }, 'the order');
});

test('screen: a general\'s order is offered with its price and what it does to the odds (§13)', () => {
  let s = withGeneral('conrad', '1915-spring', 'cp');
  put(s, 'galicia', 'aut', 'inf', 6); put(s, 'poland', 'rus', 'inf', 4);
  s = attack(s, 'galicia', 'poland', 'aut', 'inf', 6);
  const o = P.specials(s, D, 'poland').find((x) => x.id === 'order:aut');
  check(/loses 1 morale/.test(o.detail), o.detail);
  const [a, b] = o.odds.match(/\d+/g).map(Number);
  check(b > a, o.odds);
  check(P.battleNow(o.apply(s), D, 'poland').notes.some((t) => /Conrad/.test(t)), 'and shown once given');
});

// ── G5b: the yearbook, the winter newspaper and the report card ──
// A whole war between computers, for the papers it prints.
function wholeWar(seed) {
  let s = E.startGame(D, { seed, control: { cp: 'computer', entente: 'computer' } });
  while (!s.result) s = E.playComputerSide(s, D);
  return s;
}
// A yearbook with these battles, gone to print at the end of a year.
function yearbook(battles, turn = '1916-autumn', open = {}) {
  const s = board({ turn, side: 'entente' });
  s.story.battles = battles.map((b) => ({ loc: 'lorraine', by: 'cp', lost: { cp: 5, entente: 6 }, end: 'contested', ...b, from: E.T(D, b.from), to: E.T(D, b.to) }));
  s.contested = open;
  goToPrint(s, D);
  return s;
}

test('newspaper: a paper each winter and a last edition; none in the middle of a year (§9)', () => {
  const s = wholeWar(3);
  const last = s.story.editions[s.story.editions.length - 1];
  check(last.final && last.turn === s.result.turn, 'the last edition');
  for (const e of s.story.editions.slice(0, -1)) check(/autumn/.test(D.turns[e.turn]) && !e.final, D.turns[e.turn]);
  const mid = board({ turn: '1916-summer', side: 'entente' });
  goToPrint(mid, D);
  eq(mid.story.editions.length, 0, 'summer');
});

test('newspaper: a battle that goes on for turns is one battle, with its losses added up', () => {
  const s = board({ turn: '1916-spring' });
  const rep = (t, outcome, attacker = 'cp') => { s.t = E.T(D, t); recordBattle(s, { loc: 'lorraine', attacker, outcome, attackerLost: { inf: 2 }, defenderLost: { inf: 3 } }); };
  rep('1916-spring', 'contested'); rep('1916-summer', 'contested'); rep('1916-autumn', 'repulsed');
  eq(s.story.battles.map((b) => [b.from, b.to, b.lost, b.end]), [[E.T(D, '1916-spring'), E.T(D, '1916-autumn'), { cp: 6, entente: 9 }, 'repulsed']], 'one battle');
  rep('1917-spring', 'contested', 'entente');
  eq(s.story.battles.length, 2, 'a new attack is a new battle');
});

test('newspaper: THE BATTLE OF VERDUN, MONTH 9 leads when it is still going on (§6.4)', () => {
  const s = yearbook([{ from: '1916-spring', to: '1916-autumn' }], '1916-autumn', { lorraine: 'cp' });
  for (const side of ['cp', 'entente']) eq(E.frontPage(s, D, 0, side).head, 'THE BATTLE OF VERDUN, MONTH 9', side);
  const w = yearbook([{ from: '1915-autumn', to: '1916-spring' }], '1916-autumn');
  check(!/MONTH/.test(JSON.stringify(E.frontPage(w, D, 0, 'cp'))), 'over: no month');
});

test('newspaper: battlefields take turns, then count up; a small fight has no name', () => {
  const at = (from, to = from, lost = { cp: 5, entente: 5 }) => ({ loc: 'picardy', from, to, lost, end: 'repulsed' });
  const s = yearbook([at('1914-aug'), at('1914-autumn', undefined, { cp: 1, entente: 0 }), at('1915-spring'), at('1915-autumn'), at('1916-summer')]);
  const names = s.story.battles.filter((b) => cost(b) > 5).map((b) => battleName(s, D, b));
  eq(names, ['The Battle of Ypres', 'The Battle of the Somme', 'The Second Battle of Ypres', 'The Second Battle of the Somme'], 'names');
});

test('newspaper: each side reads its own paper; a defeat told softly is stamped by the censor', () => {
  const s = board({ turn: '1915-autumn', side: 'entente' });
  s.owner.belgium = 'ger';
  s.story.taken.push({ t: s.t, tid: 'belgium', side: 'cp' });
  goToPrint(s, D);
  const [cp, en] = ['cp', 'entente'].map((side) => E.frontPage(s, D, 0, side));
  check(/BRUSSELS (IS OURS|TAKEN)/.test(cp.head) && !cp.stamp, cp.head);
  check(/BRUSSELS (GIVEN UP|LOST)|FALL OF BRUSSELS/.test(en.head), en.head);
  eq(!!en.stamp, /GIVEN UP/.test(en.head), 'stamped only when spun');
  eq(E.frontPage(s, D, 0, 'cp'), cp, 'the same every time it is read');
});

test('newspaper: every event has a headline for both sides, and every cable and quote exists', () => {
  const ids = Object.keys(D.paper.stories);
  for (const e of D.raw.events.events) {
    const want = { schlieffen: e.options?.map((o) => 'schlieffen-' + o.id), 'italy-joins': ['italy-joins', 'trentino'], 'romania-joins': ['romania-cp', 'romania-entente'], gallipoli: [], revolution: ['revolution-february', 'revolution-october'] }[e.id] || [e.id];
    for (const id of want) check(ids.includes(id), 'no headline for ' + id);
  }
  for (const [id, w] of Object.entries(D.paper.stories)) check(w.ours.length && (w.theirs?.length || /draw|quiet/.test(id)), id);
  for (const c of D.paper.cables) check(findCable(D, c), c.starts);
  for (const q of D.paper.quotes) check(D.raw.quotes.quotes.some((x) => x.id === q.id), q.id);
  for (const t of Object.keys({ ...D.paper.places, ...D.paper.battlefields })) check(D.terr[t] || D.seas[t], t);
});

test('newspaper: real news that this war has made untrue isn\'t printed', () => {
  for (const [turn, tid, word] of [['1916-autumn', 'petrograd', 'RASPUTIN'], ['1916-autumn', 'vienna', 'FRANZ JOSEPH']]) {
    for (let seed = 1; seed < 40; seed++) {
      const s = board({ turn, side: 'entente', seed });
      s.owner[tid] = tid === 'vienna' ? 'ita' : 'ger';
      goToPrint(s, D);
      check(!E.frontPage(s, D, 0, 'cp').cables.some((c) => c.headline.includes(word)), word);
    }
  }
});

test('newspaper and report card: whole wars print with no gaps in the words, and their losses add up', () => {
  for (const seed of [3, 8, 21]) {
    const s = wholeWar(seed);
    const before = JSON.stringify(s);
    const total = sum(s.lostTotal);
    for (const side of ['cp', 'entente']) {
      const pages = s.story.editions.map((_, i) => E.frontPage(s, D, i, side));
      check(!/[{]\w+[}]|undefined|NaN/.test(JSON.stringify(pages)), 'a gap in the words');
      eq(pages.reduce((a, p) => a + p.losses.total, 0), total, 'the years add up to the war');
      const quotes = pages.map((p) => p.quote?.id).filter(Boolean);
      eq(new Set(quotes).size, quotes.length, 'each quote once');
    }
    const r = E.reportCard(s, D);
    eq(r.total.cp + r.total.entente, total, 'the report card too');
    eq(r.cities.length, D.cities.length, 'every victory city');
    eq(JSON.stringify(s), before, 'reading changes nothing');
  }
});

test('saves: a war from before the newspapers starts a yearbook and still ends', () => {
  let s = E.startGame(D, { seed: 4, control: { cp: 'computer', entente: 'computer' } });
  for (let i = 0; i < 6; i++) s = E.playComputerSide(s, D);
  const file = JSON.parse(Save.saveText(s));
  delete file.state.story;
  const r = Save.readSave(JSON.stringify(file), D);
  check(r.ok, r.error);
  let x = r.s;
  while (!x.result) x = E.playComputerSide(x, D);
  check(x.story.editions.length > 0 && E.frontPage(x, D, 0, 'cp').head, 'papers');
  check(E.reportCard(x, D).cities.length, 'report card');
});

// ── G5c: field notes, Copy for Claude, the bug bundle, the sound switch ──
// A war three turns in, Central Powers against a Regular computer.
function noteWar() {
  let s = E.startGame(D, { seed: 11, control: { cp: 'computer', entente: 'computer' } });
  for (let i = 0; i < 6; i++) s = E.playComputerSide(s, D);
  s.control = { cp: 'human', entente: 'computer' };
  return s;
}

test('field notes: tagged with where you were, kept apart from the save, changed and deleted', () => {
  const st = fakeStore(), s = noteWar();
  const tag = Notes.noteTag(s, D, 'g5c');
  eq([tag.side, tag.level, tag.turn], ['Central Powers', 'Regular', P.turnName(s, D)], 'the tag');
  let notes = Notes.addNote([], '  The odds sheet is confusing ', tag, '2026-12-28T10:00:00.000Z');
  notes = Notes.addNote(notes, '   ', tag, 'x');
  notes = Notes.addNote(notes, 'Good barrage', Notes.noteTag(null, D, 'g5c'), 'y');
  eq(notes.map((n) => [n.id, n.text]), [[1, 'The odds sheet is confusing'], [2, 'Good barrage']], 'blank adds nothing');
  eq(Notes.noteWhen(notes[0]), `${tag.turn} · ${tag.step}`, 'when');
  eq([Notes.noteWho(notes[0]), Notes.noteWhen(notes[1])], ['Central Powers, Regular level', 'Start screen'], 'who, and outside a war');
  check(Notes.writeNotes(st, notes), 'kept');
  Save.saveGame(st, s); Save.clearSave(st);
  eq(Notes.readNotes(st), notes, 'a new war leaves the notes');
  eq(Notes.editNote(notes, 1, 'Clear now')[0], { ...notes[0], text: 'Clear now' }, 'changed, same tag');
  eq(Notes.editNote(notes, 1, ' '), notes, 'a blank change changes nothing');
  eq(Notes.deleteNote(notes, 1).map((n) => n.id), [2], 'deleted');
  st.setItem(Notes.NOTES_KEY, '{oops');
  eq(Notes.readNotes(st), [], 'broken storage reads as none');
  check(!Notes.writeNotes({ setItem() { throw new Error('full'); } }, notes) && !Notes.writeNotes(null, notes), 'a full or missing store');
  eq(Notes.noteWho(Notes.noteTag({ ...s, control: { cp: 'human', entente: 'human' } }, D, 'x')), 'Both sides', 'two players');
});

test('Copy for Claude: the version, the settings, how the war stands and every note', () => {
  const s = noteWar();
  const notes = Notes.addNote(Notes.addNote([], 'Too many taps\nto rail', Notes.noteTag(s, D, 'g5c'), 'a'), 'Loved the paper', Notes.noteTag(s, D, 'g5c'), 'b');
  const before = JSON.stringify(s);
  const text = Notes.claudeText(notes, s, D, { version: 'g5c', settings: { sound: false } });
  eq(JSON.stringify(s), before, 'reading changes nothing');
  for (const words of ['## The Great War (V3) field notes', '**Version:** g5c', 'sound off', 'Central Powers, Regular level (seed 11)', `${P.turnName(s, D)} (turn 4 of 14)`,
    'Victory cities:**', '**Morale (of 10):**', '**Money:**', '**Pieces:**', '### Notes (2)', 'Too many taps / to rail', '2. **']) check(text.includes(words), `missing "${words}" in\n${text}`);
  check(!/undefined|NaN|\[object/.test(text), text);
  const none = Notes.claudeText([], null, D, { version: 'g5c' });
  check(none.includes('no war in progress') && none.includes('No notes yet.'), none);
  let end = E.startGame(D, { seed: 3, control: { cp: 'computer', entente: 'computer' } });
  while (!end.result) end = E.playComputerSide(end, D);
  const over = Notes.claudeText([], end, D, { version: 'g5c' });
  check(over.includes('the war is over') && over.includes('**Result:**') && !/undefined|NaN/.test(over), over);
});

test('the bug bundle: Import opens the war inside it, exactly', () => {
  const s = noteWar();
  const notes = Notes.addNote([], 'Stuck', Notes.noteTag(s, D, 'g5c'), 'a');
  const file = JSON.stringify(Notes.bugBundle(notes, s, D, { version: 'g5c', device: { width: 390 }, now: 'now', ui: { seenLog: 2 } }));
  const r = Save.readSave(file, D);
  check(r.ok, r.error);
  eq(r.s, s, 'the same war');
  eq(r.ui.seenLog, 2, 'and the screen\'s own notes');
  const b = JSON.parse(file);
  eq([b.notes.length, b.version, b.device.width, b.summary.includes('Stuck')], [1, 'g5c', 390, true], 'notes, version, phone and summary');
  check(/^great-war-bug-[a-z]+-19\d\d\.json$/.test(Notes.bundleName(s, D)), Notes.bundleName(s, D));
  check(/no war in it/.test(Save.readSave(JSON.stringify(Notes.bugBundle(notes, null, D, {})), D).error), 'a bundle without a war is refused kindly');
});

test('settings: the sound switch is kept, and broken storage means sound on', () => {
  const st = fakeStore();
  eq(Save.readSettings(st), {}, 'nothing yet');
  check(Save.writeSettings(st, { sound: false, wind: true }), 'kept');
  Save.clearSave(st);
  eq(Save.readSettings(st), { sound: false, wind: true }, 'read back, after a new war too');
  st.setItem(Save.SETTINGS_KEY, 'null');
  eq([Save.readSettings(st), Save.readSettings(null), Save.writeSettings(null, {})], [{}, {}, false], 'broken or missing');
});

test('the strip: the short income line adds up', () => {
  const s = noteWar();
  for (const n of P.sideNations(s, D, 'cp').concat(P.sideNations(s, D, 'entente'))) {
    const L = E.incomeLine(s, D, n), t = P.incomeShort(s, D, n);
    check(t.endsWith(String(L.total)) && t.startsWith(String(L.base)), `${n}: ${t}`);
  }
});

export async function runV3(loadJson) {
  const results = [];
  try {
    D = await E.loadData(loadJson);
  } catch (err) {
    return [{ name: 'v3: load data/v3', ok: false, error: err.message }];
  }
  for (const t of tests) {
    try { await t.fn(); results.push({ name: t.name, ok: true }); } catch (err) { results.push({ name: t.name, ok: false, error: err.message }); }
  }
  return results;
}

