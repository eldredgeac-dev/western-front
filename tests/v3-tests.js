// v3-tests.js — tests for the V3 engine (v3/js/engine, milestone G2). One test (at
// least) for every rule in docs/RULES-V3.md; every test uses a fixed seed. They run
// in Node (tests/run.mjs) and in the browser (tests/tests.html).
import * as E from '../v3/js/engine/engine.js';
import { addUnits, count, clone } from '../v3/js/engine/state.js';
import { profile, lossOrder, estimate } from '../v3/js/engine/dice.js';
import { fightRound, resolveLand, capture } from '../v3/js/engine/battle.js';
import { removeNation, heavyLosses, suddenDeath, armistice, checkMorale } from '../v3/js/engine/victory.js';
import { runEvents } from '../v3/js/engine/events.js';
import { collectIncome, repair, baseIncome, raidLoss, blockadeLoss } from '../v3/js/engine/income.js';
import { beginSide, endStep as endStepRaw } from '../v3/js/engine/turn.js';
import { chooseEvent, playSide, garrison, buyMix, lastMove, aiAttacks } from '../v3/js/engine/ai.js';
import * as P from '../v3/js/play.js';
import * as Save from '../v3/js/save.js';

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
  eq(E.incomeLine(s, D, 'ger').bonus, 4, 'Field Marshal +4');
  eq(E.incomeLine(s, D, 'aut').bonus, 4, 'each major');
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
  let s = E.startGame(D, { seed: 5, control: { cp: 'computer', entente: 'human' } });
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

