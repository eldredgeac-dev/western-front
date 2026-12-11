// tests.js — the game's tests. They run in the browser (tests.html) and in
// Node (run.mjs). Each test is a name plus a function that throws if it fails.
import { hasSave, SAVE_KEY, saveGame, loadGame, readSave, saveText } from '../js/storage.js';
import { checkMap, indexBoxes, boxName, trenchMax } from '../js/engine/boxes.js';
import { newGame, currentMonth, monthLabel, migrateState, checkState, STATE_VERSION, addMonths } from '../js/engine/state.js';
import { warForecast } from '../js/engine/forecast.js';
import { battleCounts, bigBattles, scarLevel, shortMonth } from '../js/engine/battles.js';
import { unitsIn, stepsIn, stackRoom, unitType } from '../js/engine/units.js';
import { moveTargets, railTargets, moveUnit, railMove, splitUnit, splitReason, mergeUnits, mergeReason, movableIn, groupTargets } from '../js/engine/moves.js';
import { next as rngNext, rollD6, roll2d6, parseSeed } from '../js/engine/rng.js';
import { resourcesFor } from '../js/engine/resources.js';
import { beginGame, endPhase, phaseOf, digIn, submitBudget, answerEvent, answerCommander } from '../js/engine/turn.js';
import { commandersPhase, applyCardResources, historicalCommanders, currentCard, successors, questionDue, sackReason,
  sackCommander, onceShift, cardWill, unseenCardNews } from '../js/engine/commanders.js';
import { manpower, industry, industryParts, cityEffects, researchOptions, techActive, checkBudget, applyBudget,
  autoBudget, warOfficePhase, expectedMonth, budgetChoice, buyOptions, production, purchasesLeft, warLimit, depotsFor,
  deliverUnits, trenchWeapons, nextResearch, researchManpower } from '../js/engine/systems/economy.js';
import { inSupply, rearColumn, supplySources } from '../js/engine/supply.js';
import { supplyPhase } from '../js/engine/systems/supply.js';
import { spendReplacements, threat } from '../js/engine/systems/replacements.js';
import { willPhase, armisticeScore, suddenVictory } from '../js/engine/systems/will.js';
import { runEvents, chooseOption, pendingChoice, eventDue, replacedByResearch } from '../js/engine/events.js';
import { aiMove, aiAttack, frontBoxes, idleRearUnits, weakFront, autoReinforceOn } from '../js/engine/ai.js';
import { SILHOUETTES, mix, isDark } from '../js/ui/counters.js';
import { boardLayout, boardEdge, BOARD_PIECE } from '../js/ui/board.js';
import { queueCheck, addOrder, cancelOrder, commitOrders, attackBoard, stagingBox, ordersPhase, addGroupMove } from '../js/engine/orders.js';
import { recordMonth, casualties, ledger, effectsOf, scoreReason } from '../js/engine/history.js';
import { unseenTelegrams, markSeen, openQuestion, fill, sendTelegram } from '../js/engine/telegrams.js';
import { rollOutcomes, attackAdvice, bestAttacks, battleReport, phaseGuide, phaseSummary, attackableBoxes, idleWarning } from '../js/engine/explain.js';
import { tutorialPlan } from '../js/engine/tutorial.js';
import { paperDate, readerSide, chooseHeadline, fillHeadline, templatesFor, monthBill, totalCasualties, quoteFires, knownTrigger, printPaper,
  unreadPapers, markPaperRead } from '../js/engine/newspaper.js';
import { addPlayTime, playPace, paceText, IDLE_MS } from '../js/engine/timer.js';
import { NOTES_KEY, BUNDLE_KIND, readNotes, writeNotes, noteTag, addNote, editNote, deleteNote, noteWhen, gameSummary,
  claudeText, bugBundle, bundleName } from '../js/notes.js';
import { reportCard, stampFor, billAgainstHistory, citiesAgainstHistory, willAgainstHistory } from '../js/engine/report.js';
import { addOrder as queueOrder, commitOrders as commitQueued } from '../js/engine/orders.js';
import { gunType, supportGun, minBarrage, gunsFallBack, idleSupport } from '../js/engine/artillery.js';
import { aiGuns } from '../js/engine/ai.js';
import { gunWanted } from '../js/engine/systems/economy.js';
import { columnAverages, ratioColumn, planAttack, oddsPreview, resolveAttack, applyCombatResult,
  barrageMax, eligibleAttackers } from '../js/engine/combat.js';

export const tests = [];

// Register a test.
function test(name, fn) {
  tests.push({ name, fn });
}

// Fail the test unless `condition` is true.
function check(condition, message) {
  if (!condition) throw new Error(message || 'check failed');
}

// A pretend localStorage, so tests don't touch the real one.
function fakeStorage(items = {}) {
  return {
    getItem: (key) => (key in items ? items[key] : null),
  };
}

// ---------- storage.js ----------
test('hasSave: false when nothing is saved', () => {
  check(hasSave(fakeStorage()) === false);
});

test('hasSave: true when a save exists', () => {
  check(hasSave(fakeStorage({ [SAVE_KEY]: '{"version":1}' })) === true);
});

test('hasSave: false (no crash) when storage throws', () => {
  const broken = { getItem: () => { throw new Error('blocked'); } };
  check(hasSave(broken) === false);
});

test('hasSave: false when there is no storage at all', () => {
  check(hasSave(null) === false);
});

// ---------- map data (data/boxes-west.json) ----------
// The data files are loaded once by runAll() and kept here for the tests.
const data = {};

// A deep copy, so a test can break the map without spoiling other tests.
const copy = (obj) => JSON.parse(JSON.stringify(obj));

test('map: checkMap finds no problems in boxes-west.json', () => {
  const problems = checkMap(data.map, data.terrain);
  check(problems.length === 0, problems.join('; '));
});

test('map: 72 boxes, ids like l07-e3, all unique', () => {
  check(data.map.boxes.length === 72, 'found ' + data.map.boxes.length + ' boxes');
  const ids = new Set();
  for (const b of data.map.boxes) {
    check(/^l(0[1-9]|1[0-2])-(e|g)[1-3]$/.test(b.id), 'bad id ' + b.id);
    check(b.id === `${b.lane}-${b.column}`, b.id + ' does not match its lane and column');
    ids.add(b.id);
  }
  check(ids.size === 72, 'duplicate ids');
});

test('map: every neighbour exists and adjacency goes both ways', () => {
  const byId = indexBoxes(data.map);
  for (const b of data.map.boxes) {
    for (const n of b.neighbours) {
      check(byId[n], `${b.id}: neighbour ${n} does not exist`);
      check(byId[n].neighbours.includes(b.id), `${b.id} → ${n} is one-way`);
    }
  }
});

test('map: neighbours share a side, no diagonals (RULES.md §2)', () => {
  const byId = indexBoxes(data.map);
  const cols = data.map.columns.map((c) => c.id);
  for (const b of data.map.boxes) {
    const lane = Number(b.lane.slice(1));
    const col = cols.indexOf(b.column);
    const expected = data.map.boxes.filter((o) => {
      const dl = Math.abs(Number(o.lane.slice(1)) - lane);
      const dc = Math.abs(cols.indexOf(o.column) - col);
      return dl + dc === 1;
    }).map((o) => o.id).sort();
    check(JSON.stringify([...b.neighbours].sort()) === JSON.stringify(expected),
      `${b.id} neighbours ${b.neighbours} should be ${expected}`);
    check(byId[b.id] === b);
  }
});

test('map: checkMap catches a one-way neighbour and a missing id', () => {
  const broken = copy(data.map);
  const a = broken.boxes.find((b) => b.id === 'l01-e1');
  const b = broken.boxes.find((x) => x.id === 'l02-e1');
  b.neighbours = b.neighbours.filter((n) => n !== 'l01-e1');   // now one-way
  a.neighbours.push('l99-x9');                                  // doesn't exist
  const problems = checkMap(broken, data.terrain).join(' | ');
  check(problems.includes('one-way'), 'missed the one-way neighbour');
  check(problems.includes('l99-x9 does not exist'), 'missed the missing id');
});

test('map: checkMap catches unknown terrain and a duplicate id', () => {
  const broken = copy(data.map);
  broken.boxes[0].terrain.push('lava');
  broken.boxes.push(copy(broken.boxes[1]));
  const problems = checkMap(broken, data.terrain).join(' | ');
  check(problems.includes('unknown terrain lava'));
  check(problems.includes('duplicate box id'));
});

test('map: named boxes and VP match RULES.md §2', () => {
  const expected = {
    'l01-e3': ['Channel Ports', 8], 'l01-g3': ['Bruges–Ghent', 2], 'l02-e3': ['Hazebrouck', 3],
    'l03-g2': ['Lille', 3], 'l05-g3': ['Cambrai', 2], 'l06-e3': ['Amiens', 5],
    'l06-g3': ['St-Quentin', 2], 'l07-e3': ['Paris', 15], 'l08-g3': ['Laon', 2],
    'l09-e2': ['Reims', 2], 'l09-e3': ['Châlons', 2], 'l10-g3': ['Sedan–Mézières rail', 5],
    'l11-e1': ['Verdun', 5], 'l11-e3': ['Bar-le-Duc', 2], 'l11-g3': ['Metz', 4],
    'l12-e3': ['Nancy–Belfort', 2], 'l12-g3': ['Strasbourg', 3],
  };
  for (const b of data.map.boxes) {
    const want = expected[b.id];
    if (want) check(b.name === want[0] && b.vp === want[1], `${b.id} should be ${want}`);
    else check(b.name === null && b.vp === 0, `${b.id} should have no name or VP`);
  }
});

test('map: terrain matches RULES.md §3', () => {
  for (const b of data.map.boxes) {
    const lane = Number(b.lane.slice(1));
    const c = b.column;
    const want = [];
    if (lane <= 3) want.push('mud');
    if ([4, 5, 6, 8, 9].includes(lane)) want.push('chalk');
    if ([5, 6, 9].includes(lane)) want.push('open');
    if (lane === 10) want.push('forest');
    if (lane === 12) want.push('mountains');
    if (lane === 1 && c === 'e1') want.push('flooded');
    if ((c === 'g1' && [2, 3, 4, 8, 9].includes(lane)) || (lane === 11 && (c === 'e1' || c === 'g1'))) want.push('ridge');
    if (b.id === 'l11-e1' || b.id === 'l11-g3') want.push('fortress');
    check(JSON.stringify([...b.terrain].sort()) === JSON.stringify(want.sort()),
      `${b.id} terrain ${b.terrain} should be ${want}`);
  }
});

// The colours docs/STYLE.md §2 allows (map, nations and desk).
export const PALETTE = ['#E8DCC0', '#D6C7A3', '#2B241C', '#6E6253', '#5F7F95', '#5E6B45', '#8A7454',
  '#8E1B1B', '#6F8FAF', '#9C8A5A', '#6B6E63', '#5E5B33', '#B58B3A', '#221D18', '#2E2721', '#B08D57',
  '#F1E6C8', '#A3241F'];
const inPalette = (c) => PALETTE.includes(String(c).toUpperCase());

test('map: every terrain type has a way to be drawn, in palette colours', () => {
  check(data.terrain.types.length === 8, 'RULES.md §3 lists 8 terrain types');
  check(inPalette(data.terrain.plainGround), 'plainGround must be a STYLE.md palette colour');
  for (const t of data.terrain.types) {
    const d = t.draw;
    check(d.ground || d.texture || d.badge || d.plain, t.id + ' needs a ground, texture, badge or plain');
    check(inPalette(d.color), t.id + ' colour must be in the STYLE.md palette');
    if (d.ground) check(inPalette(d.ground) && typeof d.priority === 'number', t.id + ' ground needs a palette colour and priority');
    check(t.effect && t.name, t.id + ' needs a name and effect');
  }
});

test('nations: side and nation colours are STYLE.md palette colours', () => {
  for (const s of data.nations.sides) check(inPalette(s.color), s.id + ' colour');
  for (const n of data.nations.nations) check(inPalette(n.color), n.id + ' colour');
});

// ---- The board (docs/STYLE.md §4.12): shaped territories, still easy to tap ----
// Is point p inside the outline `ring` (a list of [x, y])? (ray casting)
function insideRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

test('board: every territory contains its piece position, with room for the piece', () => {
  const L = boardLayout(data.map);
  for (const b of data.map.boxes) {
    const q = L.cells[b.id];
    check(insideRing([q.cx, q.cy], q.ring), b.id + ': anchor outside its shape');
    // the four corners of the piece (BOARD_PIECE wide) stand inside the territory too
    const h = BOARD_PIECE / 2;
    for (const [dx, dy] of [[-h, -h], [h, -h], [h, h], [-h, h]]) {
      check(insideRing([q.cx + dx * 0.9, q.cy + dy * 0.9], q.ring), `${b.id}: its piece pokes out of the territory`);
    }
  }
});

test('board: every territory is big enough to tap on a folded phone (≥ 44 px)', () => {
  const L = boardLayout(data.map);
  const scale = 390 / L.width;                       // "fill the width" on a 390 px phone
  for (const b of data.map.boxes) {
    const xs = L.cells[b.id].ring.map((p) => p[0]); const ys = L.cells[b.id].ring.map((p) => p[1]);
    // the narrowest width and height through the middle of the territory, roughly
    const w = (Math.max(...xs) - Math.min(...xs)) * scale; const hgt = (Math.max(...ys) - Math.min(...ys)) * scale;
    check(w >= 44 && hgt >= 44, `${b.id} is only ${w.toFixed(0)} × ${hgt.toFixed(0)} px`);
  }
});

test('board: every pair of neighbours shares one border, drawn on both outlines', () => {
  const L = boardLayout(data.map);
  const key = (p) => p.join(',');
  for (const b of data.map.boxes) {
    const mine = new Set(L.cells[b.id].ring.map(key));
    for (const n of b.neighbours) {
      const e = boardEdge(L, L.cells[b.id], L.cells[n]);
      check(e, `${b.id}–${n}: no border on the board`);
      if (!e) continue;
      const theirs = new Set(L.cells[n].ring.map(key));
      const pts = e.d.slice(1).split('L');
      check(pts.every((p) => mine.has(p) && theirs.has(p)), `${b.id}–${n}: the border isn't on both outlines`);
      check(/^M[0-9.,L-]+$/.test(e.d), `${b.id}–${n}: borders must be straight-line paths (map.js reads them)`);
    }
  }
});

test('board: the same shapes every time (no Math.random)', () => {
  check(JSON.stringify(boardLayout(data.map).cells) === JSON.stringify(boardLayout(data.map).cells));
});

test('boxName: named box uses its name, others the town they are named after (never "E1")', () => {
  const byId = indexBoxes(data.map);
  check(boxName(data.map, byId['l07-e3']) === 'Paris');
  check(boxName(data.map, byId['l02-e1']) === 'Ypres');
  check(boxName(data.map, byId['l03-e1']) === 'Laventie');
  for (const b of data.map.boxes) check(!/\b[EG][123]\b|lane/i.test(boxName(data.map, b)), b.id + ' name shows a grid label');
});

test('trenchMax: follows the RULES.md §9.5 table', () => {
  const byId = indexBoxes(data.map);
  const normal = byId['l07-e1'];   // Noyon: no special terrain
  const chalk = byId['l06-e1'];    // Somme
  const mud = byId['l02-e1'];      // Ypres
  const cases = [
    ['1914-12', 1, 1, 1], ['1915-05', 1, 1, 1],
    ['1915-06', 2, 3, 2], ['1916-05', 2, 3, 2],
    ['1916-06', 3, 3, 2], ['1918-11', 3, 3, 2],
  ];
  for (const [month, n, c, m] of cases) {
    check(trenchMax(normal, data.terrain, month) === n, `normal in ${month}`);
    check(trenchMax(chalk, data.terrain, month) === c, `chalk in ${month}`);
    check(trenchMax(mud, data.terrain, month) === m, `mud in ${month}`);
  }
});

// ---------- scenario and state ----------
test('scenario 1914: every box has a start; E is Entente, G is Germany', () => {
  const ids = Object.keys(data.scenario.boxes);
  check(ids.length === 72, 'scenario has ' + ids.length + ' boxes');
  for (const b of data.map.boxes) {
    const s = data.scenario.boxes[b.id];
    check(s, b.id + ' missing from scenario');
    check(s.owner === (b.column.startsWith('e') ? 'entente' : 'germany'), b.id + ' wrong owner');
  }
});

test('scenario 1914: E1 and G1 start at trench 1, the rest at 0 (RULES.md §9.5)', () => {
  for (const b of data.map.boxes) {
    const want = b.column === 'e1' || b.column === 'g1' ? 1 : 0;
    check(data.scenario.boxes[b.id].trench === want, b.id + ' wrong trench');
  }
});

test('newGame: copies owners and trenches, starts in December 1914', () => {
  const state = newGame(data.scenario, 12345);
  check(state.seed === 12345 && state.turn === 1 && state.version === STATE_VERSION);
  check(state.boxes['l07-e3'].owner === 'entente' && state.boxes['l07-g1'].trench === 1);
  check(currentMonth(state) === '1914-12');
  check(monthLabel(currentMonth(state)) === 'December 1914');
  state.boxes['l07-e3'].owner = 'germany';
  check(data.scenario.boxes['l07-e3'].owner === 'entente', 'changing the game changed the scenario');
});

test('currentMonth: turn 48 is November 1918', () => {
  const state = newGame(data.scenario, 1);
  state.turn = 2;
  check(currentMonth(state) === '1915-01');
  state.turn = 48;
  check(currentMonth(state) === '1918-11');
});

// Run every test and return the results.
// `loadJson(path)` reads a file relative to the project folder; the browser
// page and the Node runner each pass their own version.
// ---------------------------------------------------------------- the map picture
// (img/map-west.svg, made by tools/build-map.mjs from data/boxes-west.json and
// tools/map-extra.json; docs/STYLE.md §4 and §13)

const inFrame = ([lat, lon]) => {
  const [south, west, north, east] = data.extra.frame.bounds;
  return lat > south && lat < north && lon > west && lon < east;
};

test('map: every box has an anchor town inside the map area', () => {
  for (const b of data.map.boxes) {
    check(b.anchor && b.anchor.town, b.id + ' needs an anchor town');
    check(inFrame([b.anchor.lat, b.anchor.lon]), b.id + ' anchor is outside the map');
  }
});

test('map picture: one territory per box and one border per neighbour pair', () => {
  const ids = [...data.svg.matchAll(/class="territory" data-box="([a-z0-9-]+)"/g)].map((m) => m[1]);
  check(ids.length === data.map.boxes.length, `${ids.length} territories, expected ${data.map.boxes.length}`);
  for (const b of data.map.boxes) check(ids.includes(b.id), b.id + ' has no territory on the map');
  const borders = new Set([...data.svg.matchAll(/class="edge" data-a="([a-z0-9-]+)" data-b="([a-z0-9-]+)"/g)]
    .map((m) => m[1] + '|' + m[2]));
  const wanted = new Set();
  for (const b of data.map.boxes) for (const n of b.neighbours) wanted.add([b.id, n].sort().join('|'));
  for (const w of wanted) check(borders.has(w), `neighbours ${w} have no border on the map`);
  for (const e of borders) check(wanted.has(e), `border ${e} joins boxes that aren't neighbours`);
});

test('map picture: detail appears by zoom level (STYLE.md §13)', () => {
  for (const [id, level] of [['railways', 'lod-mid'], ['roads', 'lod-mid'], ['villages', 'lod-near'],
    ['landmarks', 'lod-near'], ['contours', 'lod-near']]) {
    check(data.svg.includes(`<g id="${id}" class="${level}">`), `${id} should be tagged ${level}`);
  }
  check(/class="label town map-label lod-mid"/.test(data.svg), 'town names appear from mid zoom');
  check(/class="river-label map-label lod-mid"/.test(data.svg), 'river names appear from mid zoom');
});

test('map extras: railways, roads, villages and landmarks are named and on the map', () => {
  for (const r of data.extra.railways.list) {
    check(r.id && r.name && r.points.length >= 2, 'railway needs an id, name and points');
    check(r.points.some(inFrame), r.id + ' is entirely off the map');
  }
  for (const r of data.extra.roads.list) check(r.name && r.points.every(inFrame), 'road ' + r.name);
  for (const v of data.extra.villages.list) check(v.name && inFrame(v.at), 'village ' + v.name);
  const landmarks = data.extra.landmarks.list.map((l) => l.name);
  for (const name of ['Fort Douaumont', 'Mort Homme', 'Hill 304', 'Vimy Ridge', 'Hill 60', 'Delville Wood',
    'Messines Ridge', 'Chemin des Dames', 'Butte de Vauquois']) {
    check(landmarks.includes(name), 'missing landmark ' + name);
  }
  for (const l of data.extra.landmarks.list) {
    check(['fort', 'hill', 'wood', 'ridge'].includes(l.kind) && inFrame(l.at), 'landmark ' + l.name);
  }
});

test('map picture: uses only STYLE.md palette colours', () => {
  const hexes = new Set((data.svg.match(/#[0-9a-fA-F]{6}\b/g) || []).map((h) => h.toUpperCase()));
  for (const h of hexes) check(PALETTE.includes(h), h + ' is not a STYLE.md colour');
});

// ---------------------------------------------------------------- the battle record
const sampleBattles = {
  battles: [
    { box: 'l11-e1', month: '1916-02', stepsLost: 9 },
    { box: 'l11-e1', month: '1916-03', stepsLost: 2 },
    { box: 'l11-e1', month: '1916-10', stepsLost: 6 },
    { box: 'l06-g1', month: '1916-07', stepsLost: 12 },
    { box: 'l02-g1', month: '1917-10', stepsLost: 5 },
  ],
};

test('battles: counts how often each territory was fought over', () => {
  const c = battleCounts(sampleBattles);
  check(c['l11-e1'] === 3 && c['l06-g1'] === 1 && c['l02-g1'] === 1, JSON.stringify(c));
  check(Object.keys(battleCounts(newGame(data.scenario, 1))).length === 0, 'a new game has no battles');
});

test('battles: scar level grows with the number of battles', () => {
  check([0, 1, 2, 3, 4, 9].map(scarLevel).join() === '0,1,2,2,3,3', [0, 1, 2, 3, 4, 9].map(scarLevel).join());
});

test('battles: pencil notes only for 6+ steps lost, grouped by territory, oldest first', () => {
  const big = bigBattles(sampleBattles);
  check(big.length === 2, `${big.length} notes, expected 2`);
  check(big[0].box === 'l11-e1' && big[0].months.join() === '1916-02,1916-10', JSON.stringify(big[0]));
  check(big[1].box === 'l06-g1', JSON.stringify(big[1]));
  check(shortMonth('1916-02') === 'Feb 1916', shortMonth('1916-02'));
});

// ---------------------------------------------------------------- Milestone 3: units
// A deep copy, for tests that change a state by hand.
const copyOf = (x) => JSON.parse(JSON.stringify(x));
// The data bundle the engine expects.
const bundle = () => ({ map: data.map, terrain: data.terrain, nations: data.nations,
  unitTypes: data.unitTypes, phases: data.phases, combat: data.combat, victory: data.victory, events: data.events, ai: data.ai });
const game = (seed = 7) => newGame(data.scenario, seed, bundle());
const phaseIndex = (id) => data.phases.phases.findIndex((p) => p.id === id);

// ---------------------------------------------------------------- the war barometer (js/engine/forecast.js)
// A game set to `month` with these Will values, one player on `player`'s side.
function forecastGame(month, will, player = 'germany') {
  const s = newGame(data.scenario, 3, bundle(), { player, level: 'regular' });
  const [y, m] = month.split('-').map(Number);
  s.turn = (y * 12 + m) - (1914 * 12 + 12) + 1;
  Object.assign(s.will, will);
  return s;
}

test('barometer: the forecast data covers every month from December 1914', () => {
  const drift = data.victory.forecast.drift;
  for (let m = '1914-12'; m <= '1918-11'; m = addMonths(m, 1)) {
    const d = drift[m];
    check(d && d.length === 3 && d[0] <= d[1] && d[1] <= d[2], m);
  }
});

test('barometer: early on it forecasts where the war is heading, not the raw score', () => {
  const s = forecastGame('1914-12', {});
  const f = warForecast(s, bundle());
  check(Math.abs(f.score - 28) < 1e-9, 'the raw score starts at +28 for Germany: ' + f.score);
  const [lo, mid, hi] = data.victory.forecast.drift['1914-12'];
  check(Math.abs(f.projected - (28 + mid)) < 1e-9 && Math.abs(f.low - (28 + lo)) < 1e-9 && Math.abs(f.high - (28 + hi)) < 1e-9, 'score + drift');
  check(!f.sure && f.headline.startsWith('Too close to call'), f.headline);
  check(f.change === null, 'no change in the first month');
  // in words, never a bare signed number (the score is +28 for Germany)
  // as Germany: "(you)" on Germany, the first mention of the player's side
  check(f.standing === 'Germany (you) leads by 28', f.standing);
  check(f.words.startsWith('Now: Germany (you) leads by 28 · Forecast: ') && /edge|victory|stalemate/.test(f.outlook) &&
    !f.outlook.includes('(you)') && !/[+−]\d/.test(f.words), f.words);
  const e = warForecast(forecastGame('1914-12', {}, 'entente'), bundle());
  check(e.words === `Now: Germany leads by 28 · Forecast: ${e.lean === 'entente' ? 'Entente edge (you)' : e.outlook}`, e.words);
  check(!warForecast(forecastGame('1914-12', {}, 'both'), bundle()).words.includes('(you)'), 'two players: no "(you)"');
});

test('barometer: late in the war it says who is on course to win, and whether that is you', () => {
  // October 1918, Germany 40 Will, France and Britain 70: score about −30
  let f = warForecast(forecastGame('1918-10', { ger: 40, fra: 70, gbr: 70 }, 'entente'), bundle());
  check(f.sure && f.lean === 'entente' && f.headline === 'On course for an Entente victory' && f.you === 'winning', JSON.stringify(f));
  check(f.words === `Now: Entente (you) leads by ${Math.round(-f.score)} · Forecast: Entente victory`, f.words);
  f = warForecast(forecastGame('1918-10', { ger: 40, fra: 70, gbr: 70 }, 'germany'), bundle());
  check(f.you === 'losing', 'the same war from Germany: ' + f.you);
  f = warForecast(forecastGame('1918-10', { ger: 100, fra: 60, gbr: 60 }, 'germany'), bundle());
  check(f.sure && f.headline === 'On course for a German victory' && f.you === 'winning', f.headline);
  f = warForecast(forecastGame('1918-10', { ger: 72, fra: 70, gbr: 70 }, 'germany'), bundle());
  check(f.lean === 'draw' && f.headline === 'Heading for a stalemate peace' && f.you === 'level', f.headline);
  check(f.outlook === 'stalemate', f.outlook);
  const two = forecastGame('1918-10', { ger: 40, fra: 70, gbr: 70 }, 'both');
  check(warForecast(two, bundle()).you === null, 'two players: no "you"');
});

test('barometer: the change since last month comes from the monthly record', () => {
  const s = forecastGame('1916-05', { ger: 90, fra: 60, gbr: 70 });
  s.history = [{ month: '1916-04', score: 22 }];
  check(Math.abs(warForecast(s, bundle()).change - (90 - 65 - 22)) < 1e-9, 'score 25 now, 22 a month ago: +3');
});

test('units: unit types match RULES.md §5 (steps 4 / 5 / 2 / 4, stacking 3)', () => {
  const t = Object.fromEntries(data.unitTypes.types.map((x) => [x.id, x]));
  check(t.infantry.maxSteps === 4 && t['us-infantry'].maxSteps === 5 && t.tanks.maxSteps === 2 &&
    t.stormtroopers.maxSteps === 4, 'max steps');
  check(t.tanks.attackShift === 1 && t.tanks.cannotHoldAlone && t.tanks.rebuild === false, 'tank rules');
  check(data.unitTypes.stackLimit === 3, 'stacking limit 3');
});

test('scenario 1914: starting units match RULES.md §12', () => {
  const u = data.scenario.units;
  const count = (nat) => u.filter((x) => x.nation === nat).length;
  check(count('ger') === 17 && count('bel') === 1 && count('gbr') === 2 && count('fra') === 18,
    `GER ${count('ger')} BEL ${count('bel')} GBR ${count('gbr')} FRA ${count('fra')}`);
  const at = (nat, box) => u.some((x) => x.nation === nat && x.box === box);
  for (let l = 1; l <= 12; l++) check(at('ger', `l${String(l).padStart(2, '0')}-g1`), `GER in G1 lane ${l}`);
  for (const l of [2, 6, 7, 8, 11]) check(at('ger', `l${String(l).padStart(2, '0')}-g2`), `GER in G2 lane ${l}`);
  check(at('bel', 'l01-e1') && at('gbr', 'l02-e1') && at('gbr', 'l03-e1'), 'BEL and GBR places');
  for (let l = 4; l <= 12; l++) check(at('fra', `l${String(l).padStart(2, '0')}-e1`), `FRA in E1 lane ${l}`);
  for (const l of [1, 2, 4, 6, 7, 8, 9, 11, 12]) check(at('fra', `l${String(l).padStart(2, '0')}-e2`), `FRA in E2 lane ${l}`);
  check(new Set(u.map((x) => x.id)).size === u.length, 'unit ids are unique');
});

test('newGame: units start at full strength, on their own side, within stacking', () => {
  const s = game();
  for (const u of s.units) {
    check(u.steps === unitType(bundle(), u).maxSteps, u.id + ' full strength');
    const side = data.nations.nations.find((n) => n.id === u.nation).side;
    check(s.boxes[u.box].owner === side, u.id + ' is in a friendly box');
  }
  for (const b of data.map.boxes) check(unitsIn(s, b.id).length <= 3, b.id + ' within stacking');
  check(stepsIn(s, 'l06-g2') === 4 && stackRoom(s, bundle(), 'l06-g2') === 2, 'steps and room in a box');
});

test('newGame: starting Will and December 1914 resources match RULES.md §6 and §11', () => {
  const s = game();
  check(s.will.ger === 108 && s.will.fra === 75 && s.will.gbr === 85, JSON.stringify(s.will));
  check(s.will.usa === undefined, 'the USA has no Will until it enters the war');
  const r = s.resources;
  // V2c: no Offensive Points; every nation may make up to 3 attacks a month (§9.1)
  check(r.ger.attacks === 3 && r.ger.munitions === 3 && r.ger.rp === 3 && r.ger.rail === 3, 'GER ' + JSON.stringify(r.ger));
  check(r.fra.attacks === 3 && r.fra.munitions === 2 && r.fra.rp === 3 && r.fra.rail === 2, 'FRA ' + JSON.stringify(r.fra));
  check(r.gbr.attacks === 3 && r.gbr.munitions === 1 && r.gbr.rp === 2 && r.gbr.rail === 1, 'GBR ' + JSON.stringify(r.gbr));
  check(r.bel.attacks === 0 && r.ger.op === undefined, 'Belgium makes no attacks of its own; no OP anywhere');
});

test('resources: follow the RULES.md §6 table through the war', () => {
  const r = (m) => resourcesFor(bundle(), m);
  check(r('1917-01').ger.rp === 2 && r('1918-08').ger.rp === 1, 'GER');
  check(r('1915-06').fra.munitions === 2 && r('1916-06').fra.munitions === 3 && r('1917-06').fra.munitions === 4 &&
    r('1918-06').fra.munitions === 5, 'FRA munitions');
  check(r('1916-06').fra.rp === 2 && r('1918-06').fra.rp === 1, 'FRA RP');
  check(r('1915-06').gbr.munitions === 1 && r('1916-06').gbr.munitions === 3 && r('1917-06').gbr.munitions === 4, 'GBR munitions');
  check(r('1916-06').gbr.rp === 3, 'GBR RP');
  // the attack limit is the same every month (no OP schedules any more, V2c)
  for (const m of ['1915-01', '1916-06', '1918-01', '1918-08']) {
    check(['ger', 'fra', 'gbr', 'usa'].every((n) => r(m)[n].attacks === 3), `3 attacks a month in ${m}`);
  }
});

test('selection: a road move reaches friendly boxes up to 2 away (RULES.md §8)', () => {
  const s = { ...game(), phase: phaseIndex('entente-move') };
  const targets = moveTargets(s, bundle(), 'fra-01').sort();   // fra-01 is in l04-e1
  check(JSON.stringify(targets) === JSON.stringify(['l02-e1', 'l03-e1', 'l03-e2', 'l04-e2', 'l04-e3', 'l05-e1', 'l05-e2', 'l06-e1']), targets.join());
  check(!targets.some((b) => b.includes('-g')), 'never into an enemy box');
});

test('selection: a road move never passes through enemy territory; a full box on the way is fine', () => {
  const s = copyOf({ ...game(), phase: phaseIndex('entente-move') });
  s.boxes['l05-e1'].owner = 'germany';   // the way south along the front line is cut
  s.units = s.units.filter((u) => u.box !== 'l05-e1');
  check(!moveTargets(s, bundle(), 'fra-01').includes('l06-e1'), 'l06-e1 only reachable through German l05-e1');
  const t = copyOf({ ...game(), phase: phaseIndex('entente-move') });
  for (const id of ['fra-02', 'fra-11']) t.units.find((u) => u.id === id).box = 'l03-e1';   // l03-e1 full
  const reach = moveTargets(t, bundle(), 'fra-01');
  check(!reach.includes('l03-e1') && reach.includes('l02-e1'), 'through the full l03-e1 to l02-e1: ' + reach.join());
});

test('selection: a full box (3 units) is not a move target', () => {
  const s = { ...game(), phase: phaseIndex('entente-move') };
  for (const id of ['fra-02', 'fra-11']) s.units.find((u) => u.id === id).box = 'l03-e1';  // l03-e1 now holds 3
  check(!moveTargets(s, bundle(), 'fra-01').includes('l03-e1'), 'full box excluded');
});

test('selection: rail targets are friendly boxes joined by friendly boxes', () => {
  const s = { ...game(), phase: phaseIndex('germany-move') };
  const t = railTargets(s, bundle(), 'ger-06');                    // in l06-g1
  check(t.includes('l12-g3') && t.includes('l01-g3'), 'can rail the length of the German rear');
  check(!t.some((id) => id.includes('-e')), 'never into Entente boxes');
});

test('selection: no orders outside your own move phase', () => {
  const s = { ...game(), phase: phaseIndex('germany-move') };
  check(moveTargets(s, bundle(), 'fra-01').length === 0, 'French unit in the German phase');
  check(moveTargets(s, bundle(), 'ger-06').length > 0, 'German unit in the German phase');
});

// ---------------------------------------------------------------- the dice
test('rng: the same seed gives the same rolls; rolls are 1–6 and fair', () => {
  let a = 42; let b = 42; const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 6000; i++) {
    const ra = rollD6(a); const rb = rollD6(b);
    check(ra.roll === rb.roll, 'same seed, same roll');
    check(ra.roll >= 1 && ra.roll <= 6, 'roll in range');
    counts[ra.roll - 1]++; a = ra.rng; b = rb.rng;
  }
  for (const c of counts) check(c > 850 && c < 1150, 'each face about 1000 times: ' + counts.join());
  const two = roll2d6(1);
  check(two.total === two.dice[0] + two.dice[1], '2d6 adds up');
  check(rngNext(5).value !== rngNext(6).value, 'different seeds differ');
});

// ---------------------------------------------------------------- Milestone 4: turns
const started = (seed = 7) => beginGame(game(seed), bundle());
// Press End Phase until the phase with this id comes round.
function endUntil(state, id) {
  let s = state;
  for (let i = 0; i < 40 && phaseOf(s, bundle()).id !== id; i++) s = endPhase(s, bundle());
  return s;
}

test('turn: phases follow RULES.md §7 order', () => {
  const ids = data.phases.phases.map((p) => p.id);
  check(ids.join() === 'events,commanders,war-office,germany-move,germany-attack,entente-move,entente-attack,supply,dig-in,replacements,will,newspaper', ids.join());
});

test('turn: a new game waits at the German move; End Phase steps through the turn', () => {
  let s = started();
  check(phaseOf(s, bundle()).id === 'germany-move' && s.turn === 1, 'starts at the German move');
  const seen = [phaseOf(s, bundle()).id];
  for (let i = 0; i < 4; i++) { s = endPhase(s, bundle()); seen.push(phaseOf(s, bundle()).id); }
  check(seen.join() === 'germany-move,germany-attack,entente-move,entente-attack,germany-move', seen.join());
  check(s.turn === 2 && currentMonth(s) === '1915-01', 'January 1915 is turn 2');
});

test('turn: the war ends after November 1918 (48 turns)', () => {
  // Press End Phase all the way through, answering the 1917 questions on the way.
  let s = started();
  let presses = 0;
  while (currentMonth(s) < '1918-11' && presses < 400) {
    s = s.pendingChoice ? chooseOption(s, bundle(), pendingChoice(s, bundle()).aiChoice) : endPhase(s, bundle());
    presses++;
  }
  check(s.turn === 48 && currentMonth(s) === '1918-11' && !s.over, 'turn 48 is November 1918');
  for (let i = 0; i < 4; i++) s = endPhase(s, bundle());
  check(s.over && s.result, 'the game is over, with a result');
  check(endPhase(s, bundle()) === s, 'nothing happens after the end');
});

test('turn: End Phase never changes the state it is given', () => {
  const s = started(); const before = JSON.stringify(s);
  endPhase(s, bundle());
  check(JSON.stringify(s) === before, 'the old state was changed');
});

test('dig in: boxes with units gain +1 trench up to the month\'s maximum (RULES.md §9.5)', () => {
  let s = started();
  // Dec 1914: maximum 1 everywhere, so the front (trench 1) stays at 1; G2 with units goes 0 → 1
  s = endUntil(endPhase(s, bundle()), 'germany-move');
  check(s.boxes['l06-g1'].trench === 1, 'front stays at 1 in Dec 1914');
  check(s.boxes['l06-g2'].trench === 1, 'G2 with a unit dug in to 1');
  check(s.boxes['l05-g2'].trench === 0, 'empty boxes do not dig in');
  // run to June 1915: normal 2, chalk 3, mud 2
  while (currentMonth(s) < '1915-09') s = endUntil(endPhase(s, bundle()), 'germany-move');
  check(s.boxes['l11-g1'].trench === 2, 'normal ground reaches 2 by Sep 1915: ' + s.boxes['l11-g1'].trench);
  check(s.boxes['l06-g1'].trench === 3, 'chalk reaches 3 by Sep 1915: ' + s.boxes['l06-g1'].trench);
  check(s.boxes['l02-g1'].trench === 2, 'Flanders mud stops at 2: ' + s.boxes['l02-g1'].trench);
});

test('dig in: a box that was attacked this turn does not dig in', () => {
  const s = copyOf(started());
  s.boxes['l06-g2'].trench = 0;
  s.attackedBoxes = ['l06-g2'];
  digIn(s, bundle());
  check(s.boxes['l06-g2'].trench === 0, 'attacked box dug in');
});

test('move: a unit moves once per turn, and can move again next turn', () => {
  let s = endUntil(started(), 'entente-move');
  s = moveUnit(s, bundle(), 'fra-01', 'l04-e2');
  check(s.units.find((u) => u.id === 'fra-01').box === 'l04-e2', 'moved');
  check(moveTargets(s, bundle(), 'fra-01').length === 0, 'no second move this turn');
  let threw = false;
  try { moveUnit(s, bundle(), 'fra-01', 'l04-e1'); } catch (e) { threw = true; }
  check(threw, 'second move refused');
  s = endUntil(endPhase(s, bundle()), 'entente-move');
  check(moveTargets(s, bundle(), 'fra-01').length > 0, 'can move again next turn');
});

test('move: never into an enemy box, a full box, or out of turn', () => {
  const s = endUntil(started(), 'entente-move');
  for (const [unit, to] of [['fra-01', 'l04-g1'], ['ger-06', 'l06-g2']]) {
    let threw = false;
    try { moveUnit(s, bundle(), unit, to); } catch (e) { threw = true; }
    check(threw, `${unit} to ${to} should be refused`);
  }
});

test('rail: uses up the nation\'s rail moves; a railed unit has moved', () => {
  let s = started();                                  // German move
  check(s.resources.ger.rail === 3, 'GER has 3 rail moves');
  s = railMove(s, bundle(), 'ger-13', 'l12-g3');      // ger-13 is in l02-g2
  check(s.units.find((u) => u.id === 'ger-13').box === 'l12-g3' && s.resources.ger.rail === 2, 'railed');
  const u = s.units.find((x) => x.id === 'ger-13');
  check(u.railed && u.moved, 'marked as railed');
  for (const id of ['ger-14', 'ger-15']) s = railMove(s, bundle(), id, 'l01-g3');
  check(s.resources.ger.rail === 0 && railTargets(s, bundle(), 'ger-16').length === 0, 'no rail moves left');
  s = endUntil(endPhase(s, bundle()), 'germany-move');
  check(s.resources.ger.rail === 3, 'rail moves come back next turn');
});

test('rail: enemy boxes block the line', () => {
  const s = copyOf(started());
  // cut the German side in two: lane 6 G1–G3 become Entente
  for (const c of ['g1', 'g2', 'g3']) s.boxes['l06-' + c].owner = 'entente';
  s.units = s.units.filter((u) => !u.box.startsWith('l06-g'));
  const t = railTargets(s, bundle(), 'ger-01');       // lane 1
  check(t.includes('l05-g3') && !t.includes('l07-g3'), 'cannot rail past lane 6');
});

test('supply: units trace to their rear column; Britain to the Channel Ports or Hazebrouck', () => {
  const s = started();
  check(rearColumn(data.map, 'entente') === 'e3' && rearColumn(data.map, 'germany') === 'g3', 'rear columns');
  check(supplySources(bundle(), 'gbr').join() === 'l01-e3,l02-e3', 'GBR sources');
  for (const u of s.units) check(inSupply(s, bundle(), u), u.id + ' starts in supply');
  const cut = copyOf(s);
  for (const id of ['l01-e3', 'l02-e3']) cut.boxes[id].owner = 'germany';
  check(!inSupply(cut, bundle(), cut.units.find((u) => u.id === 'gbr-01')), 'GBR cut off from the ports');
  check(inSupply(cut, bundle(), cut.units.find((u) => u.id === 'fra-01')), 'FRA still traces to E3');
});

test('turn: the same seed and orders give the same game', () => {
  const play = () => {
    let s = started(99);
    s = railMove(s, bundle(), 'ger-13', 'l12-g3');
    for (let i = 0; i < 12; i++) s = endPhase(s, bundle());
    return JSON.stringify(s);
  };
  check(play() === play(), 'two runs differ');
});

// ---------------------------------------------------------------- Milestone 5: combat
// A game set in a given month, waiting at a side's attack phase.
function atWar(month, side = 'germany', seed = 3) {
  const s = copyOf(started(seed));
  const [y, m] = month.split('-').map(Number);
  s.turn = (y * 12 + m) - (1914 * 12 + 12) + 1;
  s.phase = phaseIndex(side + '-attack');
  s.resources = resourcesFor(bundle(), month);
  return s;
}
const unit = (s, id) => s.units.find((u) => u.id === id);
const place = (s, id, box, extra = {}) => Object.assign(unit(s, id), { box }, extra);
const shiftOf = (plan, label) => (plan.shifts.find((x) => x.label.startsWith(label)) || {}).value;

test('combat table: averages match RULES.md §9.3 exactly', () => {
  const want = [[2.75, 0.86, 0], [2.39, 1.44, 3], [1.75, 2.00, 17], [1.39, 2.28, 42], [1.00, 2.75, 58], [0.58, 3.28, 83]];
  want.forEach(([a, d, r], col) => {
    const got = columnAverages(data.combat, col);
    const label = data.combat.columns[col].label;
    check(Math.abs(got.a - a) < 0.006, `${label} attacker ${got.a.toFixed(3)} ≠ ${a}`);
    check(Math.abs(got.d - d) < 0.006, `${label} defender ${got.d.toFixed(3)} ≠ ${d}`);
    check(Math.round(got.r * 100) === r, `${label} retreat ${(got.r * 100).toFixed(1)}% ≠ ${r}%`);
  });
});

test('combat: odds give the highest column reached; below 1:2 is refused', () => {
  const t = data.combat;
  const cols = [[2, 4], [3, 4], [4, 4], [6, 4], [8, 4], [12, 4], [16, 4], [20, 4]].map(([a, d]) => ratioColumn(t, a, d));
  check(cols.join() === '0,0,1,2,3,4,5,5', cols.join());
  check(ratioColumn(t, 1, 4) === -1, '1:4 is below 1:2');
  const s = atWar('1916-06');
  place(s, 'ger-06', 'l06-g1', { steps: 1 });
  const plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'] });
  check(!plan.ok && plan.reasons.some((r) => r.includes('below 1:2')), 'a 1:4 attack is refused');
});

test('combat: trench, winter and the 1914 traits all shift the column (RULES.md §4, §9.2)', () => {
  const s = atWar('1914-12');
  // German 4 steps vs French 4 steps in the Somme E1 (trench 1), December 1914
  const plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'] });
  check(plan.ok, plan.reasons.join());
  check(plan.ratioColumn === 1, '4 v 4 is 1:1');
  check(shiftOf(plan, 'Trench') === -1 && shiftOf(plan, 'Winter') === -1, 'trench and winter −1');
  check(shiftOf(plan, 'Heavy howitzers') === 1 && shiftOf(plan, 'The 75s') === -1, 'howitzers +1, the 75s −1');
  check(plan.finalColumn === 0 && plan.columnLabel === '1:2', 'clamped to 1:2: ' + plan.columnLabel);
});

test('combat: terrain shifts — flooded, ridge, fortress, mud only in autumn', () => {
  let s = atWar('1915-04');
  let plan = planAttack(s, bundle(), { target: 'l01-e1', units: ['ger-01'] });
  check(shiftOf(plan, 'Flooded') === -2 && shiftOf(plan, 'Flanders mud') === undefined, 'flooded −2, no mud in April');
  s = atWar('1915-10');
  plan = planAttack(s, bundle(), { target: 'l01-e1', units: ['ger-01'] });
  check(shiftOf(plan, 'Flanders mud') === -1, 'mud −1 in October');
  s = atWar('1915-04', 'entente');
  plan = planAttack(s, bundle(), { target: 'l11-g1', units: ['fra-08'] });     // fra-08 holds Verdun E1
  check(shiftOf(plan, 'Ridge') === -1, 'ridge −1');
  s = atWar('1915-04');
  plan = planAttack(s, bundle(), { target: 'l11-e1', units: ['ger-11'] });
  check(shiftOf(plan, 'Ridge') === -1 && shiftOf(plan, 'Fortress') === -1, 'Verdun: ridge and fortress');
});

test('combat: the 75s stop at trench 2 and in 1917; howitzers end after 1915; exhaustion from Aug 1918', () => {
  let s = atWar('1916-04');
  s.boxes['l06-e1'].trench = 2;
  let plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'] });
  check(shiftOf(plan, 'The 75s') === undefined, 'no 75s at trench 2');
  check(shiftOf(plan, 'Heavy howitzers') === undefined, 'no howitzers in 1916');
  s = atWar('1917-04'); s.boxes['l06-e1'].trench = 1;
  plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'] });
  check(shiftOf(plan, 'The 75s') === undefined, 'no 75s in 1917');
  s = atWar('1918-08', 'entente');
  plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  check(shiftOf(plan, 'Exhaustion') === 1, 'Entente +1 from August 1918');
  s = atWar('1918-07', 'entente');
  plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  check(shiftOf(plan, 'Exhaustion') === undefined, 'not before August 1918');
});

test('combat: barrage +1 per munition, at most 2 (3 from June 1916; the Entente 4 from 1918)', () => {
  let s = atWar('1916-05');
  s.resources.ger.munitions = 6;
  let plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'], munitions: 2 });
  check(plan.ok && shiftOf(plan, 'Barrage') === 2, 'barrage of 2');
  plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'], munitions: 3 });
  check(!plan.ok, '3 munitions refused in May 1916');
  check(barrageMax(bundle(), '1916-05') === 2 && barrageMax(bundle(), '1916-06') === 3, 'limits');
  s = atWar('1916-06');
  s.resources.ger.munitions = 6;
  plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'], munitions: 3 });
  check(plan.ok && shiftOf(plan, 'Barrage') === 3, 'creeping barrage of 3 in June 1916');
  // V2c heavier barrages: the Entente's maximum is 1 more from January 1918; Germany's isn't
  check(barrageMax(bundle(), '1917-12', null, 'entente') === 3 && barrageMax(bundle(), '1918-01', null, 'entente') === 4, 'Entente 4 from 1918');
  check(barrageMax(bundle(), '1918-01', null, 'germany') === 3 && barrageMax(bundle(), '1918-01') === 3, 'Germany still 3');
  s = atWar('1918-01', 'entente');
  s.resources.fra.munitions = 6;
  plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'], munitions: 4 });
  check(plan.ok && shiftOf(plan, 'Barrage') === 4, 'an Entente barrage of 4 in 1918: ' + plan.reasons);
  check(!planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'], munitions: 5 }).ok, '5 refused');
});

test('combat: unit quality — Green majority −1, any Elite +1, stormtroopers cancel a trench level', () => {
  let s = atWar('1916-04', 'entente');
  place(s, 'gbr-01', 'l06-e1', { quality: 'green' });
  let plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['gbr-01', 'fra-03'] });
  check(shiftOf(plan, 'Green') === undefined, 'half Green is not more than half');
  unit(s, 'fra-03').quality = 'green';
  plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['gbr-01', 'fra-03'] });
  check(shiftOf(plan, 'Green') === -1, 'all Green −1');
  unit(s, 'fra-03').quality = 'elite';
  plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['gbr-01', 'fra-03'] });
  check(shiftOf(plan, 'Elite') === 1, 'any Elite +1');
  s = atWar('1918-03');
  unit(s, 'ger-06').type = 'stormtroopers';
  plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'] });
  check(shiftOf(plan, 'Stormtroopers') === 1, 'stormtroopers +1 against a trench');
});

test('combat: tanks +1, +2 on open ground, nothing in forest or mountains', () => {
  const s = atWar('1917-04', 'entente');
  const tank = { id: 'gbr-t1', nation: 'gbr', type: 'tanks', steps: 2, quality: 'regular', moved: false, railed: false, attacked: false };
  s.units.push({ ...tank, box: 'l06-e1' });                       // the Somme: open ground
  let plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['gbr-t1', 'fra-03'] });
  check(shiftOf(plan, 'Tanks') === 2, 'open ground +2: ' + shiftOf(plan, 'Tanks'));
  unit(s, 'gbr-t1').box = 'l10-e1';                                // the Argonne: forest
  plan = planAttack(s, bundle(), { target: 'l10-g1', units: ['gbr-t1', 'fra-07'] });
  check(shiftOf(plan, 'Tanks') === undefined, 'forest: no tank bonus');
  unit(s, 'gbr-t1').box = 'l04-e1';                                // Artois: chalk, not open
  plan = planAttack(s, bundle(), { target: 'l04-g1', units: ['gbr-t1', 'fra-01'] });
  check(shiftOf(plan, 'Tanks') === 1, 'elsewhere +1');
});

test('combat: costs 1 IP from the stockpile, 2 for a coalition, on top of the barrage; at most 3 a month', () => {
  const s = atWar('1916-04', 'entente');
  place(s, 'fra-02', 'l03-e1');
  s.resources.gbr.munitions = 3;
  let plan = planAttack(s, bundle(), { target: 'l03-g1', units: ['gbr-02'] });
  check(plan.ok && plan.ipCost === 1 && plan.payer === 'gbr', 'single nation 1 IP');
  plan = planAttack(s, bundle(), { target: 'l03-g1', units: ['gbr-02', 'fra-02'] });
  check(plan.ipCost === 2 && plan.nations.length === 2, 'coalition 2 IP');
  // the attack's own IP comes first: 3 in stock pays for the attack and a barrage of 2, not 3
  check(planAttack(s, bundle(), { target: 'l03-g1', units: ['gbr-02'], munitions: 2 }).ok, '1 + 2 = 3 fits');
  plan = planAttack(s, bundle(), { target: 'l03-g1', units: ['gbr-02'], munitions: 3 });
  check(!plan.ok && plan.reasons.some((r) => /Not enough munitions/.test(r)), '1 + 3 refused: ' + plan.reasons);
  const out = resolveAttack(s, bundle(), { target: 'l03-g1', units: ['gbr-02'], munitions: 2 });
  check(out.state.resources.gbr.munitions === 0 && out.state.resources.gbr.attacks === 2, 'paid 3 IP and 1 attack');
  s.resources.gbr.munitions = 0;
  check(!planAttack(s, bundle(), { target: 'l03-g1', units: ['gbr-02'] }).ok, 'refused with an empty stockpile');
  s.resources.gbr.munitions = 3; s.resources.gbr.attacks = 0;
  plan = planAttack(s, bundle(), { target: 'l03-g1', units: ['gbr-02'] });
  check(!plan.ok && plan.reasons.some((r) => /No attacks left/.test(r)), 'refused with no attacks left: ' + plan.reasons);
});

test('combat: who may attack — adjacent, in supply, own phase, not after rail; Belgium never', () => {
  let s = atWar('1915-04', 'entente');
  check(!planAttack(s, bundle(), { target: 'l01-g1', units: ['bel-01'] }).ok, 'Belgium can\'t attack');
  check(!planAttack(s, bundle(), { target: 'l08-g1', units: ['fra-01'] }).ok, 'not adjacent');
  unit(s, 'fra-01').railed = true;
  check(!planAttack(s, bundle(), { target: 'l04-g1', units: ['fra-01'] }).ok, 'railed this turn');
  s = atWar('1915-04', 'entente');
  for (const id of ['l04-e2', 'l03-e1', 'l05-e1']) s.boxes[id].owner = 'germany';
  check(!planAttack(s, bundle(), { target: 'l04-g1', units: ['fra-01'] }).ok, 'out of supply');
  s = atWar('1915-04', 'germany');
  check(!planAttack(s, bundle(), { target: 'l04-g1', units: ['fra-01'] }).ok, 'not the Entente phase');
});

test('combat results: losses come off the strongest unit first; destroyed units go to the pool', () => {
  const s = atWar('1915-04');
  place(s, 'fra-12', 'l06-e1', { steps: 2 });                       // l06-e1: fra-03 (4) + fra-12 (2)
  const plan = planAttack(s, bundle(), { target: 'l06-e1', units: ['ger-06'] });
  const r = applyCombatResult(s, bundle(), plan, { a: 0, d: 2, r: false });
  check(unit(s, 'fra-03').steps === 2 && unit(s, 'fra-12').steps === 2, 'strongest first, one at a time');
  check(r.defenderLost.fra === 2 && !r.taken, 'two steps lost, not taken');
  applyCombatResult(s, bundle(), plan, { a: 4, d: 0, r: false });
  check(!unit(s, 'ger-06') && s.pool.ger === 1, 'a unit at 0 steps is destroyed and goes to the pool');
});

test('combat results: R — defenders fall back deeper, up to 2 attackers advance, trench drops to 0', () => {
  const s = atWar('1915-04', 'entente');
  place(s, 'fra-12', 'l06-e1');
  place(s, 'fra-13', 'l06-e1');                                     // 3 French units attack
  const plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03', 'fra-12', 'fra-13'] });
  const r = applyCombatResult(s, bundle(), plan, { a: 1, d: 1, r: true });
  check(r.taken && s.boxes['l06-g1'].owner === 'entente' && s.boxes['l06-g1'].trench === 0, 'box taken, trench 0');
  check(unit(s, 'ger-06').box === 'l06-g2', 'defender fell back to G2');
  const inBox = s.units.filter((u) => u.box === 'l06-g1').length;
  check(inBox === 2, `${inBox} attackers advanced (max 2)`);
});

test('combat results: dug in (trench 2+) turns R into +1 D and no retreat', () => {
  const s = atWar('1916-04', 'entente');
  s.boxes['l06-g1'].trench = 2;
  const plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  const r = applyCombatResult(s, bundle(), plan, { a: 1, d: 2, r: true });
  check(!r.taken && unit(s, 'ger-06').box === 'l06-g1' && unit(s, 'ger-06').steps === 1, 'held, 3 steps lost');
  applyCombatResult(s, bundle(), plan, { a: 0, d: 1, r: true });
  check(s.boxes['l06-g1'].owner === 'entente', 'wiped out: the attacker may advance anyway');
});

test('combat results: defence in depth — +1 attacker loss vs German trench 2+ from 1917', () => {
  let s = atWar('1917-04', 'entente');
  s.boxes['l06-g1'].trench = 2;
  let plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  applyCombatResult(s, bundle(), plan, { a: 1, d: 0, r: false });
  check(unit(s, 'fra-03').steps === 2, 'lost 2 steps, not 1');
  s = atWar('1916-10', 'entente');
  s.boxes['l06-g1'].trench = 2;
  plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  applyCombatResult(s, bundle(), plan, { a: 1, d: 0, r: false });
  check(unit(s, 'fra-03').steps === 3, 'not before 1917');
});

test('combat results: a defender with nowhere to go is destroyed', () => {
  const s = atWar('1915-04', 'entente');
  for (const id of ['l06-g2', 'l05-g1', 'l07-g1']) s.boxes[id].owner = 'entente';
  s.units = s.units.filter((u) => !['l06-g2', 'l05-g1', 'l07-g1'].includes(u.box));
  const plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  const r = applyCombatResult(s, bundle(), plan, { a: 1, d: 1, r: true });
  check(r.taken && !unit(s, 'ger-06') && s.pool.ger === 1, 'cut off and destroyed');
});

test('combat: an empty enemy box is taken without a roll for 1 IP and 1 attack; tanks alone count as empty', () => {
  let s = atWar('1915-04', 'entente');
  place(s, 'ger-05', 'l05-g2');                                     // leave Arras G1 empty
  const before = s.rng;
  let out = resolveAttack(s, bundle(), { target: 'l05-g1', units: ['fra-02'] });
  check(out.result.empty && out.result.taken && out.state.boxes['l05-g1'].owner === 'entente', 'taken');
  check(out.state.resources.fra.attacks === s.resources.fra.attacks - 1 && out.state.rng === before, '1 attack, no dice');
  check(out.state.resources.fra.munitions === s.resources.fra.munitions - 1, '1 IP');
  check(unit(out.state, 'fra-02').box === 'l05-g1', 'the attacker moved in');
  s = atWar('1917-04', 'entente');
  place(s, 'ger-05', 'l05-g2');
  s.units.push({ id: 'ger-t1', nation: 'ger', type: 'tanks', box: 'l05-g1', steps: 2, quality: 'regular', moved: false, railed: false, attacked: false });
  out = resolveAttack(s, bundle(), { target: 'l05-g1', units: ['fra-02'] });
  check(out.result.empty && unit(out.state, 'ger-t1').box !== 'l05-g1', 'tanks alone: box counts as empty and they fall back');
});

test('combat: a futile attack (1:1 or worse, box not taken) costs the attacking nation 3 Will', () => {
  let s = atWar('1915-04', 'entente');
  let plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  check(plan.finalColumn <= 1, 'this attack is at 1:1 or worse: ' + plan.columnLabel);
  let r = applyCombatResult(s, bundle(), plan, { a: 2, d: 1, r: false });
  check(r.futile && s.will.fra === 75 - 3, 'FRA Will ' + s.will.fra);
  s = atWar('1915-04', 'entente');
  place(s, 'fra-12', 'l06-e1');
  place(s, 'fra-13', 'l06-e1');
  plan = planAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03', 'fra-12', 'fra-13'], munitions: 2 });
  check(plan.finalColumn >= 2, 'a careful attack at 3:2 or better: ' + plan.columnLabel);
  r = applyCombatResult(s, bundle(), plan, { a: 1, d: 2, r: false });
  check(!r.futile && s.will.fra === 75, 'no Will cost beyond losses');
});

test('combat: taking a named box changes Will (RULES.md §11)', () => {
  // Germany takes Amiens (5 VP, lane 6): FRA −5, GER +2
  let s = atWar('1915-04');
  s.boxes['l06-e3'].owner = 'entente';
  place(s, 'ger-06', 'l06-e2'); s.boxes['l06-e2'].owner = 'germany';
  s.units = s.units.filter((u) => !['l06-e2'].includes(u.box) || u.nation === 'ger');
  let plan = planAttack(s, bundle(), { target: 'l06-e3', units: ['ger-06'] });
  let r = applyCombatResult(s, bundle(), plan, { a: 0, d: 0, r: true });
  check(r.taken && s.will.fra === 70 && s.will.ger === 110, `FRA ${s.will.fra} GER ${s.will.ger}`);
  // Germany takes the Channel Ports (8 VP, lane 1): GBR −8 −15, GER +4
  s = atWar('1915-04');
  s.boxes['l01-e2'].owner = 'germany';
  s.units = s.units.filter((u) => u.box !== 'l01-e2');
  place(s, 'ger-01', 'l01-e2');
  plan = planAttack(s, bundle(), { target: 'l01-e3', units: ['ger-01'] });
  applyCombatResult(s, bundle(), plan, { a: 0, d: 0, r: true });
  check(s.will.gbr === 85 - 8 - 15 && s.will.ger === 108 + 4, `GBR ${s.will.gbr} GER ${s.will.ger}`);
  // The Entente takes Lille (3 VP): GER −3; FRA and GBR +0 (¼ of 3, rounded down)
  s = atWar('1915-04', 'entente');
  s.boxes['l03-g1'].owner = 'entente';
  s.units = s.units.filter((u) => u.box !== 'l03-g1');
  place(s, 'gbr-02', 'l03-g1');
  plan = planAttack(s, bundle(), { target: 'l03-g2', units: ['gbr-02'] });
  applyCombatResult(s, bundle(), plan, { a: 0, d: 0, r: true });
  check(s.will.ger === 105 && s.will.fra === 75 && s.will.gbr === 85, `GER ${s.will.ger}`);
});

test('combat: every attack is recorded for the map (battle scars and pencil notes)', () => {
  const s = atWar('1916-02', 'germany');
  const plan = planAttack(s, bundle(), { target: 'l11-e1', units: ['ger-11', 'ger-17'] });
  applyCombatResult(s, bundle(), plan, { a: 3, d: 3, r: false });
  const last = s.battles[s.battles.length - 1];
  check(last.box === 'l11-e1' && last.month === '1916-02' && last.stepsLost === 6, JSON.stringify(last));
  check(bigBattles(s).some((b) => b.box === 'l11-e1'), '6 steps lost earns a pencil note');
});

test('combat: the same seed gives the same result, and the old state is untouched', () => {
  const s = atWar('1915-04', 'entente', 11);
  const before = JSON.stringify(s);
  const one = resolveAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  const two = resolveAttack(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  check(JSON.stringify(one.state) === JSON.stringify(two.state) && one.result.roll === two.result.roll, 'same seed, same battle');
  check(JSON.stringify(s) === before, 'the state passed in was changed');
  check(unit(one.state, 'fra-03').attacked && one.state.attackedBoxes.includes('l06-g1'), 'attacker marked, box marked');
  check(one.state.rng !== s.rng, 'the dice moved on');
});

test('combat: the order slip lists only units that may attack the target', () => {
  const s = atWar('1915-04', 'entente');
  place(s, 'fra-12', 'l06-e1');
  unit(s, 'fra-13').railed = true; place(s, 'fra-13', 'l05-e1');
  const ids = eligibleAttackers(s, bundle(), 'l06-g1').sort();
  check(ids.join() === 'fra-03,fra-12', ids.join());
  check(eligibleAttackers(s, bundle(), 'l06-e1').length === 0, 'not against a friendly box');
  check(eligibleAttackers(atWar('1915-04', 'germany'), bundle(), 'l06-g1').length === 0, 'not in the German phase');
});

test('combat: the odds preview — better columns mean better chances', () => {
  const s = atWar('1916-08', 'entente');
  place(s, 'fra-12', 'l06-e1');
  place(s, 'fra-13', 'l06-e1');
  const low = oddsPreview(s, bundle(), { target: 'l06-g1', units: ['fra-03'] });
  const high = oddsPreview(s, bundle(), { target: 'l06-g1', units: ['fra-03', 'fra-12', 'fra-13'], munitions: 3 });
  check(high.plan.finalColumn > low.plan.finalColumn, 'more men and guns, better column');
  check(high.pTake > low.pTake && high.attackerLoss < low.attackerLoss + 1, `pTake ${low.pTake.toFixed(2)} → ${high.pTake.toFixed(2)}`);
  check(low.pTake >= 0 && high.pTake <= 1, 'chances between 0 and 1');
});

// ---------------------------------------------------------------- Milestone 7: supply, replacements, Will
test('supply phase: a cut-off unit loses 1 step; at 0 it is destroyed', () => {
  const s = copyOf(started());
  for (const id of ['l01-e3', 'l02-e3']) s.boxes[id].owner = 'germany';   // cut GBR off from the ports
  unit(s, 'gbr-02').steps = 1;
  supplyPhase(s, bundle());
  check(unit(s, 'gbr-01').steps === 3, 'gbr-01 lost a step');
  check(!unit(s, 'gbr-02') && s.pool.gbr === 1, 'gbr-02 destroyed');
  check(s.lostThisTurn.gbr === 2 && unit(s, 'fra-01').steps === 4, 'losses counted; others untouched');
});

test('replacements: 1 RP = +1 step, weakest in the most threatened box first; 2 RP rebuild', () => {
  const s = copyOf(started());
  unit(s, 'fra-01').steps = 2; unit(s, 'fra-12').steps = 3;
  check(threat(s, bundle(), 'l04-e1') > threat(s, bundle(), 'l04-e2'), 'the front box is more threatened');
  let used = spendReplacements(s, bundle(), 'fra', 1);
  check(used === 1 && unit(s, 'fra-01').steps === 3 && unit(s, 'fra-12').steps === 3, 'front unit repaired first');
  s.pool.fra = 1;
  used = spendReplacements(s, bundle(), 'fra', 4);
  const rebuilt = s.units.find((u) => u.id.startsWith('fra-r'));
  check(unit(s, 'fra-01').steps === 4 && unit(s, 'fra-12').steps === 4, 'all repaired');
  check(rebuilt && rebuilt.steps === 1 && rebuilt.box.endsWith('-e3') && rebuilt.type === 'infantry' && s.pool.fra === 0,
    'rebuilt at 1 step in a rear box: ' + JSON.stringify(rebuilt));
  check(used === 4, 'used 2 to repair and 2 to rebuild: ' + used);
});

test('Will: 1 per 3 steps (GER) or 2 (FRA, GBR), rounded down; Belgian losses count against France', () => {
  const s = copyOf(started());
  s.lostThisTurn = { ger: 7, fra: 5, gbr: 1, bel: 2, usa: 0 };
  willPhase(s, bundle());
  check(s.will.ger === 108 - 2 && s.will.gbr === 85, `GER ${s.will.ger} GBR ${s.will.gbr}`);
  check(s.will.fra === 75 - 2 - 1, `FRA ${s.will.fra} (5 French steps → 2, 2 Belgian → 1)`);
});

test('mutinies: the first time FRA Will drops below 35 — no attacks for 3 turns, then +10, only once', () => {
  let s = copyOf(started());
  s.will.fra = 34;
  willPhase(s, bundle());
  check(s.cannotAttack.fra && s.mutinies.fra.left === 3, 'mutiny starts');
  const at = { ...atWar('1917-05', 'entente'), will: s.will, cannotAttack: s.cannotAttack, mutinies: s.mutinies };
  check(!planAttack(at, bundle(), { target: 'l06-g1', units: ['fra-03'] }).ok, 'French units can\'t attack');
  check(eligibleAttackers(at, bundle(), 'l06-g1').length === 0, 'none offered on the order slip');
  for (let i = 0; i < 3; i++) { s.lostThisTurn = {}; willPhase(s, bundle()); }
  check(!s.cannotAttack.fra && s.will.fra === 44, 'over after 3 turns, +10: ' + s.will.fra);
  s.will.fra = 20; willPhase(s, bundle());
  check(!s.cannotAttack.fra, 'it never happens twice');
});

test('victory: FRA or GBR Will at 0, or Paris taken — Germany wins; GER Will at 0 — Entente wins', () => {
  let s = copyOf(started()); s.will.fra = 1; s.lostThisTurn.fra = 2;
  willPhase(s, bundle());
  check(s.over && s.result.winner === 'germany', 'FRA collapse');
  s = copyOf(started()); s.boxes['l07-e3'].owner = 'germany';
  check(suddenVictory(s, bundle()).winner === 'germany', 'Paris taken');
  s = copyOf(started()); s.will.ger = 0;
  willPhase(s, bundle());
  check(s.result.winner === 'entente', 'GER collapse');
  check(phaseOf(s, bundle()).id === 'germany-move' && endPhase(s, bundle()) === s, 'the game stops when won');
});

test('victory: the Armistice Score after November 1918 (RULES.md §11)', () => {
  const s = copyOf(started());
  check(armisticeScore(s, bundle()) === 108 - 80, 'start: 108 − (75 + 85) / 2 = 28');
  s.boxes['l06-e3'].owner = 'germany';   // Amiens (5)
  s.boxes['l03-g2'].owner = 'entente';   // Lille (3)
  check(armisticeScore(s, bundle()) === 28 + 5 - 3, 'captured VP count');
  s.turn = 48; s.will = { ger: 70, fra: 70, gbr: 72 };
  s.boxes['l06-e3'].owner = 'entente';
  willPhase(s, bundle());
  check(s.over && s.result.winner === 'entente' && Math.abs(s.finalScore - (-4)) < 1e-9, 'score −4 is an Entente victory: ' + s.finalScore);
  const d = copyOf(started());
  d.turn = 48; d.will = { ger: 72, fra: 70, gbr: 72 };
  willPhase(d, bundle());
  check(d.result.winner === 'draw', '−2 to +2 is a stalemate peace: ' + d.finalScore);
});

test('USA: US units can\'t attack while US Will is 0 (pending rule fix 16)', () => {
  const s = copyOf(started());
  s.will.usa = 0; s.cannotAttack = {};
  willPhase(s, bundle());
  check(s.cannotAttack.usa, 'US units can\'t attack');
  s.will.usa = 5; willPhase(s, bundle());
  check(!s.cannotAttack.usa, 'they can again when Will returns');
});

// ---------------------------------------------------------------- Milestone 8: saves
// A pretend localStorage for tests (an object with getItem/setItem).
function fakeStore() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, raw: m };
}

test('saves: auto-save and load give back exactly the same game', () => {
  let s = started(5);
  s = railMove(s, bundle(), 'ger-13', 'l12-g3');
  for (let i = 0; i < 6; i++) s = endPhase(s, bundle());
  const store = fakeStore();
  check(saveGame(store, s) && hasSave(store), 'saved');
  const back = loadGame(store, data.scenario, bundle());
  check(back.ok && JSON.stringify(back.state) === JSON.stringify(s), 'identical after loading: ' + back.error);
  check(JSON.parse(store.raw[SAVE_KEY]).version === STATE_VERSION, 'stamped with the version');
});

test('saves: export and import round-trip; the game carries on identically', () => {
  const s = endPhase(started(8), bundle());
  const r = readSave(saveText(s), data.scenario, bundle());
  check(r.ok, r.error);
  check(JSON.stringify(endPhase(r.state, bundle())) === JSON.stringify(endPhase(s, bundle())), 'same next phase');
});

test('saves: a bad file gives a friendly error, not a crash', () => {
  for (const text of ['not json at all', '{"hello": 1}', '[]', 'null']) {
    const r = readSave(text, data.scenario, bundle());
    check(!r.ok && typeof r.error === 'string' && r.error.length > 10, `"${text}" → ${r.error}`);
  }
  const s = started();
  const broken = JSON.parse(saveText(s));
  broken.state.units[0].steps = 99; broken.state.boxes['l01-e1'].owner = 'martians';
  const r = readSave(JSON.stringify(broken), data.scenario, bundle());
  check(!r.ok && /damaged/.test(r.error), r.error);
  const future = JSON.parse(saveText(s)); future.state.version = 99;
  check(/newer version/.test(readSave(JSON.stringify(future), data.scenario, bundle()).error), 'a save from the future');
  check(!loadGame(fakeStore(), data.scenario, bundle()).ok, 'no save yet');
  check(!loadGame({ getItem: () => { throw new Error('blocked'); } }, data.scenario, bundle()).ok, 'blocked storage');
  check(saveGame({ setItem: () => { throw new Error('full'); } }, s) === false, 'a full store says no');
});

test('saves: an old version 1 save (owners and trenches only) is upgraded', () => {
  const v1 = { version: 1, scenario: '1914-west', seed: 3, turn: 5, startMonth: '1914-12', boxes: copyOf(started().boxes) };
  v1.boxes['l06-g1'].owner = 'entente'; v1.boxes['l06-g1'].trench = 0;
  const up = migrateState(v1, data.scenario, bundle());
  check(up.version === STATE_VERSION && up.turn === 5 && up.boxes['l06-g1'].owner === 'entente', 'kept month and owners');
  check(up.units.length === 37 && !up.units.some((u) => u.box === 'l06-g1') && up.will.ger === 108 &&
    checkState(up, bundle()).length === 0, 'filled in the rest (and no German unit left in the lost box)');
});

// ---------------------------------------------------------------- Milestone 9: events
// A game sitting at the start of a month, events not yet run, both sides human
// unless `ai` is given.
function monthStart(month, controllers = { germany: 'human', entente: 'human' }) {
  const s = atWar(month, 'germany');
  s.phase = 0; s.controllers = controllers; s.eventsDone = [];
  return s;
}
// Play End Phase straight through to `month`, answering choices the computer's way.
function playTo(state, month) {
  let s = state;
  for (let i = 0; i < 400 && currentMonth(s) < month && !s.over; i++) {
    if (s.pendingChoice) s = chooseOption(s, bundle(), pendingChoice(s, bundle()).aiChoice);
    else s = endPhase(s, bundle());
  }
  return s;
}

test('events: every event in RULES.md §10 is in data/events.json', () => {
  const ids = data.events.events.map((e) => e.id);
  for (const id of ['gas', 'blockade', 'turnip-winter', 'hunger', 'creeping-barrage', 'u-boats', 'hindenburg-line', 'vimy', 'russia', 'stormtroopers', 'kaiserschlacht']) {
    check(ids.includes(id), 'missing ' + id);
  }
  check(eventDue(data.events.events.find((e) => e.id === 'blockade'), '1916-02') &&
    !eventDue(data.events.events.find((e) => e.id === 'blockade'), '1916-03'), 'blockade every other month');
});

test('events: German Will drains — blockade 6 in 1916, Turnip Winter 12 in 1917, Hunger 2 a month in 1918', () => {
  const run = (from, to) => {
    let total = 0;
    for (let m = from; m <= to; m = addMonthsT(m, 1)) {
      const s = monthStart(m); const before = s.will.ger; runEvents(s, bundle()); total += before - s.will.ger;
    }
    return total;
  };
  check(run('1916-01', '1916-12') === 6, '1916: ' + run('1916-01', '1916-12'));
  check(run('1917-01', '1917-11') === 11 && run('1917-12', '1917-12') === 1 - 10, '1917 (Russia +10 in December)');
  check(run('1918-01', '1918-03') === 6, '1918: −2 a month');
});
const addMonthsT = (m, n) => { const [y, mo] = m.split('-').map(Number); const t = y * 12 + mo - 1 + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };

test('events: the first gas attack gives +2 to Germany\'s first attack in lane 2 in April 1915', () => {
  let s = monthStart('1915-04'); runEvents(s, bundle()); s.phase = phaseIndex('germany-attack');
  const plan = planAttack(s, bundle(), { target: 'l02-e1', units: ['ger-02'] });
  check(shiftOf(plan, 'Gas') === 2, 'gas +2');
  check(shiftOf(planAttack(s, bundle(), { target: 'l01-e1', units: ['ger-01'] }), 'Gas') === undefined, 'only lane 2');
  s = resolveAttack(s, bundle(), { target: 'l02-e1', units: ['ger-02'] }).state;
  check(shiftOf(planAttack(s, bundle(), { target: 'l02-e1', units: ['ger-13'] }), 'Gas') === undefined, 'only the first attack');
});

test('events: reinforcements arrive in the rear on time; Kitchener\'s men are Green until 1917', () => {
  let s = monthStart('1915-03'); runEvents(s, bundle());
  const ger = s.units.filter((u) => u.id.startsWith('ger-n'));
  const gbr = s.units.filter((u) => u.id.startsWith('gbr-n'));
  check(ger.length === 1 && ger[0].box.endsWith('-g3'), 'GER +1 in G3');
  check(gbr.length === 2 && gbr.every((u) => u.quality === 'green' && u.greenUntil === '1917-01'), 'GBR +2 Green');
  const lane = (u) => Number(u.box.slice(1, 3));
  check(gbr.every((u) => u.box.endsWith('-e3') && lane(u) <= 6), 'GBR in lanes 1–6 E3');
  s = monthStart('1917-01'); s.units.push({ ...gbr[0], id: 'gbr-x' }); runEvents(s, bundle());
  check(unit(s, 'gbr-x').quality === 'regular', 'Regular from January 1917');
  s = monthStart('1916-09'); runEvents(s, bundle());
  check(s.units.some((u) => u.type === 'tanks' && u.nation === 'gbr'), 'British tanks, September 1916');
});

test('events: the U-boat decision — Unrestricted brings the USA in April 1917; Restricted in January 1918', () => {
  let s = monthStart('1917-02'); runEvents(s, bundle());
  check(s.pendingChoice && pendingChoice(s, bundle()).event.id === 'u-boats', 'a human gets the question');
  check(endPhase(s, bundle()) === s, 'the turn waits for the answer');
  s = chooseOption(s, bundle(), 'unrestricted');
  check(s.will.gbr === 85 - 2 && s.usaEntry === '1917-04', 'GBR −2 now, USA in April');
  s = playTo(s, '1917-08');
  check(s.will.usa === 90, 'US Will starts on entry');
  check(s.will.gbr <= 85 - 12, 'six months of U-boat pressure: ' + s.will.gbr);
  s = playTo(s, '1917-11');
  const us = s.units.filter((u) => u.nation === 'usa');
  check(us.length === 1 && us[0].quality === 'green' && us[0].greenUntil === '1918-02' && Number(us[0].box.slice(1, 3)) >= 9,
    'first US unit in November 1917, Green 3 turns, lanes 9–12: ' + JSON.stringify(us));
  let r = monthStart('1917-02'); runEvents(r, bundle()); r = chooseOption(r, bundle(), 'restricted');
  check(r.usaEntry === '1918-01' && r.will.gbr === 85, 'restricted: USA in January 1918');
});

test('events: the computer answers its own questions; the Hindenburg Line withdraws lanes 5–8', () => {
  const s = monthStart('1917-03', { germany: 'ai', entente: 'human' });
  runEvents(s, bundle());
  check(!s.pendingChoice, 'no question for the computer');
  for (const l of ['05', '06', '07', '08']) {
    check(s.boxes[`l${l}-g1`].owner === 'entente' && s.boxes[`l${l}-g1`].trench === 0, `lane ${l} G1 given up`);
    check(s.boxes[`l${l}-g2`].trench === 3 && unitsIn(s, `l${l}-g1`).length === 0, `lane ${l} G2 trench 3`);
  }
  check(unit(s, 'ger-06').box === 'l06-g2' && s.resources.ger.rail === 5, 'units fell back; +2 rail');
});

test('events: Vimy makes 2 British units Elite; stormtroopers; the Kaiserschlacht gamble', () => {
  let s = monthStart('1917-04'); runEvents(s, bundle());
  check(s.units.filter((u) => u.nation === 'gbr' && u.quality === 'elite').length === 2, 'two Elite');
  s = monthStart('1918-01'); runEvents(s, bundle());
  check(s.units.filter((u) => u.type === 'stormtroopers').length === 4, 'four stormtrooper units');
  s = monthStart('1918-11'); s.attacks = []; let before = s.will.ger; runEvents(s, bundle());
  check(s.will.ger === before - 2 - 20, 'no attack Apr–Oct 1918: −20 (and Hunger −2)');
  s = monthStart('1918-11'); s.attacks = [{ side: 'germany', month: '1918-05' }]; before = s.will.ger; runEvents(s, bundle());
  check(s.will.ger === before - 2, 'an attack in May 1918 avoids it');
});

// ---------------------------------------------------------------- Milestone 9: event telegrams
const telegramsOf = (s, key) => (s.telegrams || []).filter((t) => t.key === key);

test('telegrams: every dated event sends its telegram in its month, with what it means', () => {
  for (const e of data.events.events.filter((x) => x.month && !x.choice)) {
    const s = monthStart(e.month); s.attacks = [];
    runEvents(s, bundle());
    const t = telegramsOf(s, e.id);
    check(t.length === 1, `${e.id}: one telegram in ${e.month} (got ${t.length})`);
    check(t[0].month === e.month && t[0].title && t[0].text && t[0].meaning, `${e.id}: date, title, text and meaning`);
  }
});

test('telegrams: none before an event is due; repeating drains send one only in their first month', () => {
  let s = monthStart('1915-03'); runEvents(s, bundle());
  check(telegramsOf(s, 'gas').length === 0, 'no gas telegram in March 1915');
  s = monthStart('1916-01'); runEvents(s, bundle());
  check(telegramsOf(s, 'blockade').length === 0, 'blockade not due in January 1916');
  s = monthStart('1916-02'); runEvents(s, bundle());
  check(telegramsOf(s, 'blockade').length === 1, 'blockade telegram in February 1916');
  s.turn += 2; s.eventsDone = []; runEvents(s, bundle());
  check(currentMonth(s) === '1916-04' && telegramsOf(s, 'blockade').length === 1, 'not again in April');
  s = monthStart('1918-11'); s.attacks = [{ side: 'germany', month: '1918-05' }]; runEvents(s, bundle());
  check(telegramsOf(s, 'kaiserschlacht').length === 0, 'no Kaiserschlacht penalty telegram when Germany attacked');
});

test('telegrams: the computer\'s choices are telegraphed ("Germany has declared …")', () => {
  let s = monthStart('1917-02', { germany: 'ai', entente: 'human' }); runEvents(s, bundle());
  const u = telegramsOf(s, 'u-boats:unrestricted');
  check(u.length === 1 && /declared unrestricted submarine warfare/.test(u[0].text), 'U-boat telegram: ' + JSON.stringify(u));
  check(/2 Will each month for 6 months/.test(u[0].meaning) && /April 1917/.test(u[0].meaning), 'says what it means');
  check(telegramsOf(s, 'u-boats').length === 0 && !openQuestion(s), 'no question for the computer');
  s = monthStart('1917-03', { germany: 'ai', entente: 'human' }); runEvents(s, bundle());
  check(telegramsOf(s, 'hindenburg-line:withdraw').length === 1, 'Hindenburg Line telegram');
});

test('telegrams: a player\'s question waits on its telegram; the answer\'s effects apply and are recorded', () => {
  let s = monthStart('1917-02'); runEvents(s, bundle());
  const q = openQuestion(s);
  check(q && q.key === 'u-boats' && q.choice.options.length === 2, 'a question telegram with two answers');
  check(q.choice.options.every((o) => o.label && o.text), 'each answer says its consequences');
  s = markSeen(s, 999);
  check(unseenTelegrams(s).some((t) => t.n === q.n), 'an unanswered question can\'t be dismissed');
  s = chooseOption(s, bundle(), 'restricted');
  check(!openQuestion(s) && s.telegrams.find((t) => t.n === q.n).choice.answer === 'restricted', 'answer recorded');
  check(s.usaEntry === '1918-01' && s.will.gbr === 85, 'restricted: its effects');
  check(unseenTelegrams(s).length === 0, 'nothing left to read');
  s = playTo(s, '1918-01');
  const usa = telegramsOf(s, 'usa-entry');
  check(usa.length === 1 && usa[0].month === '1918-01' && /August 1918/.test(usa[0].meaning), 'USA entry telegram: ' + JSON.stringify(usa));
  let r = monthStart('1917-02'); runEvents(r, bundle()); r = chooseOption(r, bundle(), 'unrestricted');
  check(r.will.gbr === 85 - 2 && r.usaEntry === '1917-04', 'unrestricted: its effects');
  r = playTo(r, '1917-04');
  check(/November 1917/.test(telegramsOf(r, 'usa-entry')[0].meaning), 'US troops in November 1917');
});

test('telegrams: unread ones are filed when the month ends; a question comes first and stays', () => {
  let s = copyOf(started());
  const msg = { title: 'GAS', text: 'Gas at Ypres.', meaning: 'Nothing.' };
  sendTelegram(s, 'test-a', msg);
  sendTelegram(s, 'test-q', msg, {}, { choice: { side: 'entente', question: 'Well?', answer: null, options: [{ id: 'x', label: 'X', text: 'x' }] } });
  sendTelegram(s, 'test-b', msg);
  const order = unseenTelegrams(s).map((t) => t.key);
  check(order.join() === 'test-q,test-a,test-b', 'the decision is on top: ' + order.join());
  const turn = s.turn;
  for (let i = 0; i < 20 && s.turn === turn; i++) s = endPhase(s, bundle());
  check(s.turn === turn + 1, 'the month ended');
  const left = unseenTelegrams(s).map((t) => t.key);
  check(!left.includes('test-a') && !left.includes('test-b'), 'read or not, last month\'s telegrams are filed: ' + left.join());
  check(left.includes('test-q'), 'an unanswered question is never filed');
  check(s.telegrams.some((t) => t.key === 'test-a'), 'filed telegrams stay in the log');
});

test('telegrams: the French mutinies start and end with a telegram', () => {
  const s = copyOf(started());
  s.will.fra = 34; willPhase(s, bundle());
  const start = telegramsOf(s, 'mutiny-start');
  check(start.length === 1 && /3 months/.test(start[0].meaning) && /10 Will/.test(start[0].meaning), 'start: ' + JSON.stringify(start));
  for (let i = 0; i < 3; i++) { s.lostThisTurn = {}; willPhase(s, bundle()); }
  check(telegramsOf(s, 'mutiny-end').length === 1, 'end telegram');
});

test('telegrams: old saves get an empty list; a waiting question becomes a telegram', () => {
  const old = monthStart('1917-02'); runEvents(old, bundle());
  delete old.telegrams; delete old.telegramsSeen; old.version = 5;
  const m = migrateState(old, data.scenario, bundle());
  check(m.version === STATE_VERSION && openQuestion(m) && openQuestion(m).key === 'u-boats', 'question kept');
  check(game().telegrams.length === 0 && game().telegramsSeen === 0, 'a new game starts with none');
  check(fill('in {n} months', { n: 7 }) === 'in 7 months', 'placeholders');
});

test('telegrams: wording uses dates in words, never 1917-04 (STYLE.md §10)', () => {
  const texts = [];
  for (const e of data.events.events) {
    if (e.telegram) texts.push(e.telegram.title, e.telegram.text, e.telegram.meaning);
    for (const o of (e.choice || { options: [] }).options) if (o.telegram) texts.push(o.telegram.text, o.telegram.meaning);
  }
  check(texts.length > 20 && texts.every((t) => t && !/\d{4}-\d{2}/.test(t)), 'bad date');
});

test('nations screen: active effects, Will history, countdowns and why someone is ahead', () => {
  const ger = data.nations.nations.find((n) => n.id === 'ger');
  let s = monthStart('1916-02'); runEvents(s, bundle());
  const fx = effectsOf(s, bundle(), ger, '1916-02');
  const status = (name) => (fx.find((x) => x.name === name) || {}).status;
  check(status('Blockade') === 'active' && status('Heavy howitzers') === 'ended' && status('Exhaustion') === 'coming', JSON.stringify(fx));
  // U-boats on Britain and its countdown
  s = monthStart('1917-02'); runEvents(s, bundle()); s = chooseOption(s, bundle(), 'unrestricted');
  let l = ledger(s, bundle());
  const gbr = l.nations.find((n) => n.id === 'gbr');
  check(gbr.effects.some((x) => x.name === 'The U-boat decision' && /5 more months/.test(x.text)), 'U-boat effect on Britain');
  check(l.countdowns.some((c) => c.key === 'ongoing-gbr' && c.months === 5), 'U-boat countdown');
  check(l.countdowns.some((c) => c.key === 'us-troops' && c.months === 9), 'US troops expected in 9 months (Nov 1917)');
  check(gbr.willSeries.length >= 1 && gbr.willSeries[gbr.willSeries.length - 1].will === s.will.gbr, 'Will history ends this month');
  check(l.others.some((n) => n.id === 'bel' && n.countsAgainst === 'fra'), 'Belgium has a page');
  // the Kaiserschlacht deadline
  s = monthStart('1918-06'); s.attacks = [];
  let k = ledger(s, bundle()).countdowns.find((c) => c.key === 'kaiserschlacht');
  check(k && k.months === 4 && /October 1918/.test(k.note), 'Kaiserschlacht countdown: ' + JSON.stringify(k));
  s.attacks = [{ side: 'germany', month: '1918-04' }];
  k = ledger(s, bundle()).countdowns.find((c) => c.key === 'kaiserschlacht');
  check(/no penalty/.test(k.note), 'no penalty once Germany attacked');
  check(!ledger(monthStart('1916-06'), bundle()).countdowns.some((c) => c.key === 'kaiserschlacht'), 'not shown in 1916');
  // who's ahead and why
  s = monthStart('1916-06'); s.will.fra = 31;
  check(/France|French/.test(scoreReason(s, bundle(), armisticeScore(s, bundle()))) &&
    /Germany is ahead, mainly because French Will \(31\) is low/.test(scoreReason(s, bundle(), armisticeScore(s, bundle()))), 'reason names France');
  s.will.ger = 0 + Math.round((s.will.fra + s.will.gbr) / 2);
  check(/^Too close to call/.test(scoreReason(s, bundle(), armisticeScore(s, bundle()))), 'close');
});

// ---------------------------------------------------------------- Milestone 9: the computer opponent
test('difficulty: Will bonuses and the computer\'s resources follow RULES.md §13', () => {
  const g = (player, level) => newGame(data.scenario, 1, bundle(), { player, level });
  let s = g('entente', 'recruit');
  check(s.will.fra === 90 && s.will.gbr === 100 && s.will.ger === 108, 'Recruit: +15 to each of your nations');
  check(s.resources.ger.munitions === Math.round(3 * 0.8) && s.resources.ger.rp === Math.round(3 * 0.8), 'computer ×0.8');
  check(s.controllers.germany === 'ai' && s.controllers.entente === 'human', 'who plays what');
  s = g('germany', 'field-marshal');
  check(s.will.fra === 85 && s.will.ger === 108 && s.aiSkill.entente === 'expert', 'Field Marshal: computer +10, Expert');
  check(s.resources.fra.munitions === Math.round(2 * 1.3), 'computer ×1.3');
  s = g('germany', 'veteran');
  check(s.will.gbr === 90 && s.resources.gbr.rp === Math.round(2 * 1.15), 'Veteran: +5, ×1.15');
  check(g('both').controllers.germany === 'human', 'hot seat: both human');
});

test('computer: plays its own phases and stops at the player\'s', () => {
  const s = beginGame(newGame(data.scenario, 2, bundle(), { player: 'entente', level: 'regular' }), bundle());
  check(phaseOf(s, bundle()).id === 'entente-move', 'Germany moved and attacked by itself: ' + phaseOf(s, bundle()).id);
  const t = beginGame(newGame(data.scenario, 2, bundle(), { player: 'germany', level: 'regular' }), bundle());
  check(phaseOf(t, bundle()).id === 'germany-move', 'a German player starts');
  const u = endPhase(endPhase(t, bundle()), bundle());
  check(phaseOf(u, bundle()).id === 'germany-move' && u.turn === 2, 'the Entente turn played itself');
});

test('computer: moves units up to fill threatened, empty front boxes (reserves gather there)', () => {
  const s = atWar('1915-04', 'germany');
  s.phase = phaseIndex('entente-move'); s.controllers = { germany: 'human', entente: 'ai' };
  s.units = s.units.filter((u) => u.id !== 'fra-03');                        // the Somme E1 is now empty
  aiMove(s, bundle(), 'entente');
  // the front is ranked once at the start of each pass (as tools/wfsim.py), so more than
  // one reserve goes to the most threatened territory, up to the stacking limit
  const n = unitsIn(s, 'l06-e1').length;
  check(n >= 2 && n <= data.unitTypes.stackLimit, `reserves gathered in the empty front box: ${n}`);
  check(frontBoxes(s, bundle(), 'entente').includes('l06-e1'), 'it is a front box');
});

test('computer: only attacks at 2:1 or better, never with no attacks left or an empty stockpile', () => {
  let s = atWar('1915-04', 'germany');
  aiAttack(s, bundle(), 'germany');
  for (const b of s.battles) check(true, b.box);
  const cols = (s.log || []).filter((l) => l.text.startsWith('Attack on')).map((l) => /at (\d:\d)/.exec(l.text)[1]);
  check(cols.every((c) => ['2:1', '3:1', '4:1'].includes(c)), 'columns: ' + cols.join());
  check(s.resources.ger.attacks >= 0 && s.resources.ger.munitions >= 0, 'never overspent: ' + JSON.stringify(s.resources.ger));
  s = atWar('1915-04', 'germany'); s.resources.ger.attacks = 0;
  const before = JSON.stringify(s.battles);
  aiAttack(s, bundle(), 'germany');
  check(JSON.stringify(s.battles) === before, 'no attacks left, no attack');
  s = atWar('1915-04', 'germany'); s.resources.ger.munitions = 0;
  aiAttack(s, bundle(), 'germany');
  check(JSON.stringify(s.battles) === before, 'empty stockpile, no attack');
  s = atWar('1915-04', 'germany'); s.resources.ger.munitions = 6; s.resources.ger.attacks = 3;
  aiAttack(s, bundle(), 'germany');
  check((s.attacks || []).length <= 3, `at most 3 attacks a month: ${(s.attacks || []).length}`);
});

test('computer: scores an empty territory at 4:1 plus shifts and needs 2:1, as tools/wfsim.py (DECISIONS.md 4)', () => {
  const setup = (trench) => {
    const s = atWar('1915-04', 'entente');
    place(s, 'ger-05', 'l05-g2');                                   // leave Arras G1 empty
    s.boxes['l05-g1'].trench = trench;
    s.resources.fra.munitions = 1; s.resources.fra.attacks = 3;      // the attack's IP, no barrage
    s.resources.gbr.attacks = 0;
    return s;
  };
  let s = setup(3);
  const est = oddsPreview(s, bundle(), { target: 'l05-g1', units: ['fra-02'], asDefended: true });
  check(est.plan.empty && est.plan.columnLabel === '3:2', `4:1 − trench 3 + nothing else = 3:2: ${est.plan.columnLabel}`);
  check(est.pTake === 1 && est.attackerLoss > 0 && est.defenderLoss === 0, `losses expected from the table: ${est.attackerLoss}`);
  const real = oddsPreview(s, bundle(), { target: 'l05-g1', units: ['fra-02'] });
  check(real.plan.empty && real.attackerLoss === 0, 'the player\'s preview is unchanged: no losses');
  aiAttack(s, bundle(), 'entente');
  check(!(s.attacks || []).some((a) => a.box === 'l05-g1'), 'below 2:1 after shifts: not attacked');
  s = setup(0);
  aiAttack(s, bundle(), 'entente');
  check((s.attacks || []).some((a) => a.box === 'l05-g1') && s.boxes['l05-g1'].owner === 'entente', 'no trench: taken');
  check(s.resources.fra.munitions === 0, 'an empty territory still costs just its 1 IP');
});

test('computer: a full computer-vs-computer war plays to a result, the same way every time', () => {
  const war = (seed) => {
    let s = newGame(data.scenario, seed, bundle());
    s.controllers = { germany: 'ai', entente: 'ai' };
    s = beginGame(s, bundle());
    for (let i = 0; i < 2000 && !s.over; i++) s = endPhase(s, bundle());
    return s;
  };
  const a = war(21); const b = war(21);
  check(a.over && a.result && ['germany', 'entente', 'draw'].includes(a.result.winner), 'finished: ' + JSON.stringify(a.result));
  check(JSON.stringify(a) === JSON.stringify(b), 'same seed, same war');
  check((a.attacks || []).length > 5, 'attacks were made: ' + (a.attacks || []).length);
});

// ---------------------------------------------------------------- commanders and headlines
test('commanders: all nine cards from RULES.md §15, with Strength, Flaw and history', () => {
  const ids = data.commanders.cards.map((c) => c.id).sort();
  check(ids.join() === 'falkenhayn,foch,french,haig,hindenburg-ludendorff,joffre,nivelle,pershing,petain', ids.join());
  const nations = new Set([...data.nations.nations.map((n) => n.id), ...data.nations.sides.map((s) => s.id)]);
  for (const c of data.commanders.cards) {
    check(nations.has(c.nation), c.id + ' nation');
    check(c.strength && c.strength.name && c.strength.effects.length, c.id + ' strength');
    check(c.flaw === null || (c.flaw.name && c.flaw.effects.length), c.id + ' flaw');
    check(c.history && c.history.length > 40, c.id + ' history note');
    for (const n of c.next) check(ids.includes(n), `${c.id} → ${n}`);
  }
  for (const list of Object.values(data.commanders.succession)) for (const id of list) check(ids.includes(id), id);
  const r = data.commanders.rules;
  check(r.keepOldCommanderWill === -3 && r.sackWill === -5 && r.noSackingFirstTurns === 3, 'choice costs');
});

test('commanders: only real historical nicknames (Papa Joffre, Black Jack); the rest have none', () => {
  const nick = Object.fromEntries(data.commanders.cards.map((c) => [c.id, c.nickname]));
  check(nick.joffre === 'Papa Joffre' && nick.pershing === 'Black Jack', 'Joffre and Pershing');
  const others = Object.entries(nick).filter(([id]) => !['joffre', 'pershing'].includes(id));
  for (const [id, n] of others) check(n === null, `${id} should have no nickname, has "${n}"`);
});

test('headlines: every RULES.md §17 type, in priority order, 2–3 versions each', () => {
  const types = data.headlines.types;
  // 4.5: Heavy artillery news (§20) sits between a capture and the biggest battle
  check(types.map((t) => t.priority).join() === '1,2,3,4,4.5,5,6', 'priorities 1–6, with 4.5 for the guns');
  for (const t of types) {
    for (const [v, list] of Object.entries(t.variants)) {
      check(list.length >= 2 && list.length <= 3, `${t.id}/${v} has ${list.length}`);
      for (const h of list) {
        check(h.head && h.deck, `${t.id}/${v} needs head and deck`);
        for (const ph of (h.head + h.deck).match(/\{[a-z]+\}/g) || []) check(ph in data.headlines.placeholders, `${t.id}: ${ph}`);
      }
    }
  }
});

// ---------------------------------------------------------------- orders, then commit
// Throws? Returns the error message, or '' if it didn't throw.
const errorOf = (fn) => { try { fn(); return ''; } catch (err) { return err.message; } };

test('orders: a queued move waits for COMMIT ORDERS', () => {
  const s = started();
  const u = s.units.find((x) => x.box === 'l06-g2');
  const q = addOrder(s, bundle(), { kind: 'move', unit: u.id, to: 'l06-g3' });
  check(unit(q, u.id).box === 'l06-g2', 'the unit has not moved yet');
  check(queueCheck(q, bundle()).state.units.find((x) => x.id === u.id).box === 'l06-g3', 'the preview shows it moved');
  const { state, actions } = commitOrders(q, bundle());
  check(unit(state, u.id).box === 'l06-g3' && state.orders.length === 0, 'moved after the commit');
  check(actions.length === 1 && actions[0].kind === 'move' && actions[0].from === 'l06-g2', 'one move action');
});

test('orders: a new move for the same unit replaces its old one', () => {
  const s = started();
  const u = s.units.find((x) => x.box === 'l06-g2');
  let q = addOrder(s, bundle(), { kind: 'move', unit: u.id, to: 'l06-g3' });
  q = addOrder(q, bundle(), { kind: 'move', unit: u.id, to: 'l06-g1' });
  check(q.orders.length === 1 && q.orders[0].to === 'l06-g1', JSON.stringify(q.orders));
});

test('orders: stacking counts the moves already queued (RULES.md §5)', () => {
  const s = copyOf(started());
  const target = 'l06-g3';
  const around = indexBoxes(data.map)[target].neighbours.filter((n) => s.boxes[n].owner === 'germany');
  const movers = s.units.filter((x) => x.nation === 'ger' && !around.includes(x.box) && x.box !== target).slice(0, 4);
  movers.forEach((m, i) => place(s, m.id, around[i % around.length]));
  for (const id of Object.keys(s.boxes)) if (id === target) check(unitsIn(s, id).length === 0, 'target starts empty');
  let q = s;
  for (const m of movers.slice(0, 3)) q = addOrder(q, bundle(), { kind: 'move', unit: m.id, to: target });
  const why = errorOf(() => addOrder(q, bundle(), { kind: 'move', unit: movers[3].id, to: target }));
  check(why !== '', 'a 4th unit is refused');
});

test('orders: a unit can only be in one queued attack, and its attack and IP are set aside', () => {
  const s = atWar('1915-05');
  const targets = ['l06-e1', 'l11-e1'];
  const units = targets.map((t) => eligibleAttackers(s, bundle(), t));
  check(units[0].length && units[1].length, 'both targets can be attacked');
  let q = addOrder(s, bundle(), { kind: 'attack', target: targets[0], units: units[0], munitions: 0 });
  check(errorOf(() => addOrder(q, bundle(), { kind: 'attack', target: targets[0], units: units[0], munitions: 0 })) !== '', 'same units twice');
  const poor = copyOf(s); poor.resources.ger.attacks = 1;
  q = addOrder(poor, bundle(), { kind: 'attack', target: targets[0], units: units[0], munitions: 0 });
  const why = errorOf(() => addOrder(q, bundle(), { kind: 'attack', target: targets[1], units: units[1], munitions: 0 }));
  check(/No attacks left/.test(why), 'the 2nd attack has no attacks left: ' + why);
  const shells = copyOf(s); shells.resources.ger.munitions = 1;
  const q2 = addOrder(shells, bundle(), { kind: 'attack', target: targets[0], units: units[0], munitions: 0 });
  const why2 = errorOf(() => addOrder(q2, bundle(), { kind: 'attack', target: targets[1], units: units[1], munitions: 0 }));
  check(/Not enough munitions/.test(why2), 'the 1st attack used the only IP: ' + why2);
  // cancelling the first makes room for the second
  q = cancelOrder(q, 0);
  q = addOrder(q, bundle(), { kind: 'attack', target: targets[1], units: units[1], munitions: 0 });
  check(q.orders.length === 1 && q.orders[0].target === targets[1], 'after cancelling, the 2nd fits');
});

test('orders: committing gives the same result as attacking one by one (same seed)', () => {
  const s = atWar('1915-05');
  const a = { kind: 'attack', target: 'l06-e1', units: eligibleAttackers(s, bundle(), 'l06-e1'), munitions: 1 };
  const b = { kind: 'attack', target: 'l11-e1', units: eligibleAttackers(s, bundle(), 'l11-e1'), munitions: 0 };
  const q = addOrder(addOrder(s, bundle(), a), bundle(), b);
  const committed = commitOrders(q, bundle());
  let byHand = resolveAttack(q, bundle(), a).state;
  byHand = resolveAttack(byHand, bundle(), b).state;
  byHand.orders = [];
  check(JSON.stringify(committed.state) === JSON.stringify(byHand), 'identical');
  check(committed.actions.length === 2 && committed.actions.every((x) => x.kind === 'attack' && x.result), 'two attack actions');
});

test('orders: an order that is no longer possible is skipped at commit', () => {
  const s = atWar('1915-05');
  const order = { kind: 'attack', target: 'l06-e1', units: eligibleAttackers(s, bundle(), 'l06-e1'), munitions: 0 };
  const q = copyOf(addOrder(s, bundle(), order));
  q.units = q.units.filter((x) => !order.units.includes(x.id));          // the attackers are gone
  const { state, actions } = commitOrders(q, bundle());
  check(actions.length === 1 && actions[0].kind === 'skipped', JSON.stringify(actions));
  check(state.log.some((l) => /cancelled/.test(l.text || l)), 'a dispatch says so');
});

test('orders: recording the computer\'s turn changes nothing (balance is untouched)', () => {
  const plain = newGame(data.scenario, 11, bundle(), { player: 'entente' });
  let a = beginGame(plain, bundle());
  const seen = [];
  let b = beginGame(plain, bundle(), { record: (action) => seen.push(action) });
  for (let i = 0; i < 16; i++) {
    if (a.pendingChoice) { a = chooseOption(a, bundle(), pendingChoice(a, bundle()).aiChoice); b = chooseOption(b, bundle(), pendingChoice(b, bundle()).aiChoice); continue; }
    a = endPhase(a, bundle());
    b = endPhase(b, bundle(), { record: (action) => seen.push(action) });
  }
  check(JSON.stringify(a) === JSON.stringify(b), 'same game with and without the recorder');
  check(seen.some((x) => x.kind === 'move' || x.kind === 'rail'), 'moves were recorded');
  check(seen.some((x) => x.kind === 'attack' && x.result && x.from), 'attacks were recorded');
});

test('saves: a version 2 save gets an empty order queue', () => {
  const v2 = copyOf(started()); v2.version = 2; delete v2.orders;
  const up = migrateState(v2, data.scenario, bundle());
  check(up.version === STATE_VERSION && Array.isArray(up.orders) && up.orders.length === 0, JSON.stringify(up.orders));
});

// ---------------------------------------------------------------- the War Office
const withCommanders = () => ({ ...bundle(), commanders: data.commanders });

test('war office: each month adds a history row and its losses to the totals', () => {
  const s = copyOf(started());
  s.lostThisTurn.fra = 3; s.lostThisTurn.ger = 2;
  recordMonth(s, bundle());
  check(s.history.length === 1 && s.history[0].month === '1914-12', 'one row for December 1914');
  check(s.history[0].steps.ger > 0 && s.history[0].will.fra === s.will.fra, 'strength and Will recorded');
  check(s.lossesTotal.fra === 3 && s.lossesTotal.ger === 2, JSON.stringify(s.lossesTotal));
});

test('war office: playing on records every month that ends', () => {
  const s = playTo(monthStart('1915-01'), '1915-04');
  check(s.history.map((h) => h.month).join(',') === '1915-01,1915-02,1915-03', s.history.map((h) => h.month).join(','));
});

test('rule: the Butcher\'s Bill is 85,000 casualties a step, 1 in 5 killed, to the nearest 1,000 (RULES.md §16)', () => {
  check(casualties(bundle(), 4).casualties === 340000 && casualties(bundle(), 4).killed === 68000, JSON.stringify(casualties(bundle(), 4)));
  check(casualties(bundle(), 1).killed === 17000, 'one step: 17,000 killed');
});

test('war office: the ledger figures come from the state', () => {
  const s = copyOf(atWar('1916-03'));
  s.lostThisTurn.fra = 2; s.lossesTotal = { fra: 10 };
  s.resources.fra.attacks = 1;
  const l = ledger(s, withCommanders());
  const fra = l.nations.find((n) => n.id === 'fra');
  check(fra.will === s.will.fra && fra.steps === s.units.filter((u) => u.nation === 'fra').reduce((a, u) => a + u.steps, 0), 'Will and strength');
  check(fra.bill.month.casualties === 170000 && fra.bill.total.casualties === 1020000, JSON.stringify(fra.bill));
  const att = fra.resources.find((r) => r.key === 'attacks');
  check(att.left === 1 && att.of === 3, `attacks: 1 left of 3: ${JSON.stringify(att)}`);
  check(fra.commander && fra.commander.name === 'Joffre', 'Joffre commands France in March 1916');
  const entente = l.sides.find((x) => x.id === 'entente');
  check(entente.cities.some((c) => c.vp === 15), 'the Entente holds Paris');
  check(l.series.length === 1 && l.series[0].germany > 0, 'one chart point (this month)');
});

test('war office: countdowns for a known month', () => {
  const s = copyOf(atWar('1916-03'));
  const l = ledger(s, withCommanders());
  const ends = l.countdowns.find((c) => c.key === 'war-ends');
  check(ends.months === s.turns - s.turn, 'months left in the war');
  check(l.countdowns.find((c) => c.key === 'us-troops').months === null, 'US troops: after the US declares war');
  s.usaEntry = '1917-04';
  const later = copyOf(atWar('1917-05')); later.usaEntry = '1917-04';
  const us = ledger(later, withCommanders()).countdowns.find((c) => c.key === 'us-troops');
  const first = Math.min(...data.events.reinforcements.afterEntry.map((d) => d.after));
  check(us.months === first - 1, `US troops in ${us.months} months, expected ${first - 1}`);
});

test('saves: a version 3 save gets empty War Office records', () => {
  const v3 = copyOf(started()); v3.version = 3; delete v3.history; delete v3.lossesTotal;
  const up = migrateState(v3, data.scenario, bundle());
  check(up.version === STATE_VERSION && Array.isArray(up.history) && up.lossesTotal && typeof up.lossesTotal === 'object', 'records added');
});

// ---------------------------------------------------------------- the war economy (RULES.md §19)
// The data bundle with the economy switched on (data/economy.json).
const eco = () => ({ ...bundle(), economy: data.economy });
// A game set to the start of `month`, both sides human, budgets not yet spent.
function ecoAt(month, options = {}) {
  const s = newGame(data.scenario, 5, eco(), options);
  const [y, m] = month.split('-').map(Number);
  s.turn = (y * 12 + m) - (1914 * 12 + 12) + 1;
  s.resources = resourcesFor(eco(), month);
  for (const r of Object.values(s.resources)) r.munitions = 0;
  return s;
}
const tanksOf = (s, nation) => s.units.filter((u) => u.nation === nation && u.type === 'tanks').length;

test('economy §19.1: Manpower is the replacements schedule (×difficulty) and goes to RP', () => {
  const s = ecoAt('1915-06');
  check(manpower(s, eco(), 'ger') === 3 && manpower(s, eco(), 'fra') === 3 && manpower(s, eco(), 'gbr') === 2, '1915');
  // (months that aren't a helmet month: helmets add +1 in March, June, September, December)
  check(manpower(s, eco(), 'ger', '1917-04') === 2 && manpower(s, eco(), 'ger', '1918-08') === 1, 'GER later');
  check(manpower(s, eco(), 'fra', '1916-04') === 2 && manpower(s, eco(), 'fra', '1918-04') === 1, 'FRA later');
  check(manpower(s, eco(), 'gbr', '1916-03') === 3 && manpower(s, eco(), 'usa') === 2, 'GBR 1916, USA');
  s.resourceMult = { germany: 1.3 };
  check(manpower(s, eco(), 'ger') === Math.round(3 * 1.3), 'difficulty ×1.3');
});

test('economy §19.2: Industry = old munitions + war-economy bonus', () => {
  const s = ecoAt('1915-06');
  const ip = (n, m) => industry(s, eco(), n, m);
  check(ip('ger', '1915-06') === 4 && ip('ger', '1918-06') === 4, 'GER 3 + 1');
  check(ip('fra', '1915-06') === 2 && ip('fra', '1916-06') === 4 && ip('fra', '1917-06') === 5 && ip('fra', '1918-06') === 6,
    'FRA 2 / 3+1 / 4+1 / 5+1');
  check(ip('gbr', '1915-06') === 1 && ip('gbr', '1916-06') === 3 && ip('gbr', '1917-06') === 4, 'GBR 1 / 3 / 4');
  check(ip('usa', '1918-06') === 1, 'USA 1');
});

test('economy §19.2: difficulty multiplies the base only, not the bonus', () => {
  const s = ecoAt('1916-06');
  s.resourceMult = { germany: 1.3, entente: 0.8 };
  check(industry(s, eco(), 'ger') === Math.round(3 * 1.3) + 1, 'GER ' + industry(s, eco(), 'ger'));
  check(industry(s, eco(), 'fra') === Math.round(3 * 0.8) + 1, 'FRA ' + industry(s, eco(), 'fra'));
});

test('economy §19.3: industrial cities change Industry when captured', () => {
  const s = ecoAt('1916-06');
  const before = Object.fromEntries(['ger', 'fra', 'gbr'].map((n) => [n, industry(s, eco(), n)]));
  const lose = (box, side, n, change) => {
    const t = copyOf(s); t.boxes[box].owner = side;
    check(industry(t, eco(), n) === before[n] + change, `${box}: ${n} ${industry(t, eco(), n)}`);
    return t;
  };
  lose('l07-e3', 'germany', 'fra', -3);   // Paris
  lose('l06-e3', 'germany', 'fra', -1);   // Amiens
  lose('l01-e3', 'germany', 'gbr', -2);   // Channel Ports
  const lille = lose('l03-g2', 'entente', 'ger', -1);
  check(industry(lille, eco(), 'fra') === before.fra + 1, 'Lille retaken: FRA +1');
  lose('l11-g3', 'entente', 'ger', -2);   // Metz
  lose('l10-g3', 'entente', 'ger', -1);   // Sedan–Mézières
  check(cityEffects(s, eco()).length === 6 && !cityEffects(s, eco()).some((c) => c.lost), 'six cities, none lost at the start');
});

test('economy §19.3: Industry never goes below 0', () => {
  const s = ecoAt('1915-06');
  s.boxes['l07-e3'].owner = 'germany'; s.boxes['l06-e3'].owner = 'germany';
  const p = industryParts(s, eco(), 'fra');
  check(p.base + p.bonus + p.cities === -2 && p.total === 0, JSON.stringify(p));
});

test('economy §19.4: the stockpile starts empty, holds at most 6 and carries over', () => {
  let s = newGame(data.scenario, 5, eco(), { player: 'germany', level: 'regular' });
  check(Object.values(s.resources).every((r) => r.munitions === 0), 'empty at the start');
  s.autoAllocate.germany = false;
  s = beginGame(s, eco());
  check(!s.pendingBudget && s.resources.ger.munitions === 4, 'no research in 1914: no choice, so all 4 IP bought munitions automatically');
  check(s.resources.fra.munitions === 2 && s.resources.gbr.munitions === 1, 'the computer bought munitions with all its Industry');
  // play on to January: the stockpile is still there, and now the budget page waits,
  // because Industry can pay for new units from January 1915 (§19.9)
  for (let i = 0; i < 20 && currentMonth(s) === '1914-12'; i++) s = endPhase(s, eco());
  check(currentMonth(s) === '1915-01' && s.pendingBudget, 'January: new units can be bought, so the budget page waits');
  check(s.resources.ger.munitions <= 4, 'carried over (less any attacks): ' + s.resources.ger.munitions);
  check(checkBudget(s, eco(), 'ger', { munitions: 6 - s.resources.ger.munitions, research: 0 }).length === 0, 'room up to 6');
  check(checkBudget(s, eco(), 'ger', { munitions: 7 - s.resources.ger.munitions, research: 0 }).length > 0, 'no room for more than 6');
});

test('economy §19.4: barrages spend the stockpile; unspent Industry is lost', () => {
  const s = ecoAt('1915-04', { player: 'both' });
  s.phase = phaseIndex('entente-attack');
  s.resources.fra.munitions = 3;
  const out = resolveAttack(s, eco(), { target: 'l06-g1', units: ['fra-03'], munitions: 2 });
  check(out.state.resources.fra.munitions === 0, 'the attack (1 IP) and its barrage (2) spent from the stockpile');
  const t = ecoAt('1916-06');
  applyBudget(t, eco(), 'ger', { munitions: 1, research: 0 });
  check(t.budget.ger.industry === 4 && t.budget.ger.unspent === 3 && t.resources.ger.munitions === 1, JSON.stringify(t.budget.ger));
});

test('economy §19.4: a budget that breaks the rules is refused', () => {
  const s = ecoAt('1916-06');
  check(checkBudget(s, eco(), 'ger', { munitions: 3, research: 2, tech: null }).some((p) => p.includes('more than')), 'overspending');
  check(checkBudget(s, eco(), 'ger', { munitions: 0, research: 2, tech: 'defence-in-depth' }).length > 0, 'before its earliest date');
  check(checkBudget(s, eco(), 'ger', { munitions: 0, research: 2, tech: 'landships' }).length > 0, 'another nation\'s tech');
  check(checkBudget(s, eco(), 'ger', { munitions: -1, research: 0 }).length > 0, 'negative');
  check(checkBudget(s, eco(), 'ger', { munitions: 2, research: 0 }).length === 0, 'a fair budget is fine');
  let threw = false;
  try { applyBudget(s, eco(), 'ger', { munitions: 9, research: 0 }); } catch (e) { threw = true; }
  check(threw && s.resources.ger.munitions === 0, 'applyBudget throws and changes nothing');
});

test('economy §19.5: research only between the earliest and historical dates', () => {
  const ids = (m, n) => researchOptions(ecoAt(m), eco(), n).map((t) => t.id).join();
  check(ids('1915-03', 'fra') === '' && ids('1915-03', 'ger') === 'flamethrowers', 'March 1915: flamethrowers only');
  check(ids('1915-04', 'fra') === 'adrian-helmet', 'April 1915: the Adrian helmet');
  check(ids('1915-12', 'fra') === 'trench-mortars' && ids('1915-12', 'gbr') === 'brodie-helmet,trench-mortars' && ids('1915-12', 'ger') === 'stahlhelm',
    'Dec 1915: ' + ids('1915-12', 'gbr'));
  check(ids('1916-01', 'fra') === 'creeping-barrage,heavy-artillery,trench-mortars' && ids('1916-01', 'gbr') === 'creeping-barrage,brodie-helmet,trench-mortars', 'Jan 1916');
  check(ids('1916-06', 'gbr') === 'landships', 'creeping barrage arrived historically in June 1916');
  check(ids('1916-06', 'ger') === '' && ids('1916-07', 'ger') === 'defence-in-depth', 'Defence in depth from Jul 1916');
  check(ids('1918-01', 'ger') === 'a7v' && ids('1918-01', 'fra') === 'renault-ft,heavy-artillery', '1918');
});

// ---------------------------------------------------------------- V2d: research from 1915
const techById = (id) => data.economy.techs.find((t) => t.id === id);
test('V2d: the new techs match RULES.md §19.5 (dates checked in HISTORY.md)', () => {
  const want = { 'adrian-helmet': ['fra', '1915-09', '1915-04', 4], 'brodie-helmet': ['gbr', '1916-04', '1915-09', 4],
    stahlhelm: ['ger', '1916-02', '1915-11', 4], 'trench-mortars': ['fra,gbr', '1916-04', '1915-09', 6], flamethrowers: ['ger', '1915-07', '1915-02', 6] };
  for (const [id, [n, h, e, c]] of Object.entries(want)) {
    const t = techById(id);
    check(t && t.nations.join() === n && t.historical === h && t.earliest === e && t.cost === c, id);
  }
  check(data.combat.trenchBreak.max === 2 && data.combat.trenchBreak.barrageAbove === 2, 'the trench-breaking limit is +2');
});

test('V2d: helmets give +1 Manpower every 3rd month (March, June, September, December) once they arrive', () => {
  const s = ecoAt('1915-06');
  check(manpower(s, eco(), 'fra', '1915-06') === 3, 'June 1915: no Adrian helmet yet');
  check(manpower(s, eco(), 'fra', '1915-09') === 4 && manpower(s, eco(), 'fra', '1915-10') === 3, 'September +1, October not');
  check(manpower(s, eco(), 'fra', '1918-06') === 2 && manpower(s, eco(), 'fra', '1918-05') === 1, 'France 1918: 1, or 2 in a helmet month');
  check(manpower(s, eco(), 'ger', '1916-03') === 4 && manpower(s, eco(), 'gbr', '1916-03') === 3 && manpower(s, eco(), 'gbr', '1916-06') === 4,
    'Stahlhelm from Feb 1916, Brodie from Apr 1916');
  s.techs = ['adrian-helmet']; s.techAt = { 'adrian-helmet': '1915-05' };
  check(manpower(s, eco(), 'fra', '1915-06') === 4, 'researched in May: +1 in June');
  // the War Office phase adds it to this month's replacements
  const t = ecoAt('1915-12');
  const before = t.resources.fra.rp;
  warOfficePhase(t, eco());
  check(t.resources.fra.rp === before + 1 && researchManpower(t, eco(), 'fra') === 1, `RP ${before} → ${t.resources.fra.rp}`);
});

// Germany attacks l06-e1 with ger-06 (dug in to trench 3), or France attacks l06-g1.
function trenchAttack(month, side = 'germany', setup = () => {}) {
  const s = ecoAt(month);
  s.phase = phaseIndex(side + '-attack');
  for (const r of Object.values(s.resources)) { r.munitions = 6; r.attacks = 3; }
  s.boxes['l06-e1'].trench = 3; s.boxes['l06-g1'].trench = 3;
  setup(s);
  return s;
}
const germanPlan = (s, munitions = 0) => planAttack(s, eco(), { target: 'l06-e1', units: ['ger-06'], munitions });

test('V2d: trench weapons give +1 against trench 3, only for 3 months after they arrive', () => {
  let s = trenchAttack('1915-08');
  check(shiftOf(germanPlan(s), 'Flamethrowers') === 1, 'Aug 1915 (arrived Jul): +1');
  check(germanPlan(s).shifts.some((x) => x.label === 'Flamethrowers: surprise (2 months left)'), germanPlan(s).shifts.map((x) => x.label).join());
  s.boxes['l06-e1'].trench = 2;
  check(shiftOf(germanPlan(s), 'Flamethrowers') === undefined, 'not against trench 2');
  check(shiftOf(germanPlan(trenchAttack('1915-10')), 'Flamethrowers') === undefined, 'Oct 1915: the surprise is over');
  check(trenchWeapons(trenchAttack('1915-09'), eco(), 'germany')[0].left === 1, 'September is the last month');
  // researched early: the surprise starts then, and doesn't come again on the historical date
  const early = (m) => trenchAttack(m, 'germany', (x) => { x.techs = ['flamethrowers']; x.techAt = { flamethrowers: '1915-03' }; });
  check(shiftOf(germanPlan(early('1915-05')), 'Flamethrowers') === 1, 'researched in March: +1 in May');
  check(shiftOf(germanPlan(early('1915-08')), 'Flamethrowers') === undefined, 'and not again in August');
  // the Entente's trench mortars (April 1916); Germany's weapon doesn't help the Entente
  const fr = trenchAttack('1916-05', 'entente');
  check(shiftOf(planAttack(fr, eco(), { target: 'l06-g1', units: ['fra-03'] }), 'Trench mortars') === 1, 'mortars +1 for France');
  check(trenchWeapons(fr, eco(), 'germany').length === 0, 'nothing for Germany in May 1916');
});

test('V2d: Stormtroopers, trench weapons and barrage above 2 add up to at most +2', () => {
  const s = trenchAttack('1918-03', 'germany', (x) => {
    x.techs = ['flamethrowers']; x.techAt = { flamethrowers: '1918-02' };
    unit(x, 'ger-06').type = 'stormtroopers';
  });
  let p = germanPlan(s, 3);
  check(shiftOf(p, 'Stormtroopers') === 1 && shiftOf(p, 'Flamethrowers') === 1 && shiftOf(p, 'Trench-breaking limit') === -1,
    p.shifts.map((x) => `${x.label} ${x.value}`).join(', '));
  p = germanPlan(s, 2);
  check(shiftOf(p, 'Trench-breaking limit') === undefined, 'storm + flame with a barrage of 2: exactly +2, no cut');
  // the Entente's heavy barrage of 4 in 1918 (2 above 2) is not cut on its own
  const e = trenchAttack('1918-03', 'entente', (x) => { x.techs = ['creeping-barrage']; });
  check(shiftOf(planAttack(e, eco(), { target: 'l06-g1', units: ['fra-03'], munitions: 4 }), 'Trench-breaking limit') === undefined, 'barrage 4 alone');
});

test('V2d: when research next opens, for the budget page', () => {
  const s = ecoAt('1915-01');
  const f = nextResearch(s, eco(), 'fra');
  check(f && f.month === '1915-04' && f.names.join() === 'Adrian helmet', JSON.stringify(f));
  check(nextResearch(s, eco(), 'ger').month === '1915-02', 'Germany: flamethrowers from February');
  check(nextResearch(ecoAt('1918-02'), eco(), 'gbr') === null, 'nothing left for Britain in 1918');
});

test('saves: a version 9 save gets the months its techs were researched', () => {
  const v9 = copyOf(ecoAt('1916-05'));
  v9.version = 9; v9.techs = ['creeping-barrage']; delete v9.techAt;
  const up = migrateState(v9, data.scenario, eco());
  check(up.version === STATE_VERSION && up.techAt['creeping-barrage'] === '1916-05', JSON.stringify(up.techAt));
});

test('economy §19.5: progress carries over; a tech completes when it reaches its cost', () => {
  const s = ecoAt('1916-03');
  applyBudget(s, eco(), 'gbr', { munitions: 0, research: 3, tech: 'landships' });
  check(s.research.landships === 3 && !s.techs.includes('landships'), '3 of 10');
  s.turn += 1;
  const tanks = tanksOf(s, 'gbr');
  applyBudget(s, eco(), 'gbr', { munitions: 0, research: 3, tech: 'landships' });
  s.research.landships = 7; s.turn += 1;
  applyBudget(s, eco(), 'gbr', { munitions: 0, research: 3, tech: 'landships' });
  check(s.techs.includes('landships') && tanksOf(s, 'gbr') === tanks + 1, 'Landships ready: the first British tank arrives');
  check(s.log.some((l) => (l.text || l).toString().includes('Landships')), 'logged');
});

test('economy §19.5: a researched tech\'s historical event doesn\'t happen twice', () => {
  const s = ecoAt('1916-09');
  s.phase = 0; s.eventsDone = []; s.techs = ['landships'];
  const before = tanksOf(s, 'gbr');
  runEvents(s, eco());
  check(tanksOf(s, 'gbr') === before, 'no September 1916 tank: ' + tanksOf(s, 'gbr'));
  check(replacedByResearch(s, eco(), { reinforcement: { month: '1916-09', nation: 'gbr', type: 'tanks' } }), 'replaced');
  const t = ecoAt('1916-09'); t.phase = 0; t.eventsDone = [];
  runEvents(t, eco());
  check(tanksOf(t, 'gbr') === before + 1, 'without research it arrives on time');
  const u = ecoAt('1918-01'); u.phase = 0; u.eventsDone = []; u.techs = ['stormtroop-tactics'];
  runEvents(u, eco());
  check(u.units.filter((x) => x.type === 'stormtroopers').length === 0, 'no second Stormtrooper conversion');
  const r = ecoAt('1918-06'); r.phase = 0; r.eventsDone = []; r.techs = ['renault-ft'];
  const fra = tanksOf(r, 'fra');
  runEvents(r, eco());
  check(tanksOf(r, 'fra') === fra, 'no second June 1918 Renault');
});

test('economy §19.5: each tech does what RULES.md says', () => {
  // Creeping barrage: max 3 for the Entente only, and France and Britain share it
  let s = ecoAt('1916-02');
  s.research = { 'creeping-barrage': 5 };
  applyBudget(s, eco(), 'gbr', { munitions: 0, research: 3, tech: 'creeping-barrage' });
  check(barrageMax(eco(), '1916-02', s, 'entente') === 3 && barrageMax(eco(), '1916-02', s, 'germany') === 2, 'max 3, Entente only');
  check(!researchOptions(s, eco(), 'fra').some((t) => t.id === 'creeping-barrage'), 'France has it too');
  check(barrageMax(eco(), '1916-06', ecoAt('1916-06'), 'entente') === 3, 'free in June 1916');
  // Heavy artillery programme: France +1 IP a month
  s = ecoAt('1916-06');
  const ip = industry(s, eco(), 'fra');
  s.research = { 'heavy-artillery': 9 };
  applyBudget(s, eco(), 'fra', { munitions: 0, research: 1, tech: 'heavy-artillery' });
  check(industry(s, eco(), 'fra') === ip + 1, 'FRA +1 IP');
  // Defence in depth: works from research, before Jan 1917
  s = atWar('1916-10', 'entente');
  s.techs = ['defence-in-depth'];
  s.boxes['l06-g1'].trench = 2;
  const plan = planAttack(s, eco(), { target: 'l06-g1', units: ['fra-03'] });
  applyCombatResult(s, eco(), plan, { a: 1, d: 0, r: false });
  check(unit(s, 'fra-03').steps === 2, 'researched early: +1 attacker loss in October 1916');
  check(techActive(ecoAt('1917-01'), eco(), 'defence-in-depth'), 'free in January 1917');
  // Stormtroop tactics: up to 4 infantry units convert
  s = ecoAt('1917-08');
  s.research = { 'stormtroop-tactics': 9 };
  applyBudget(s, eco(), 'ger', { munitions: 0, research: 1, tech: 'stormtroop-tactics' });
  check(s.units.filter((u) => u.type === 'stormtroopers').length === 4, 'four Stormtroopers');
  // A7V: Germany's one tank
  s = ecoAt('1918-02');
  s.research = { a7v: 10 };
  applyBudget(s, eco(), 'ger', { munitions: 0, research: 2, tech: 'a7v' });
  check(tanksOf(s, 'ger') === 1, 'one German tank');
});

test('economy §19.7: the computer tops up munitions to 6, then ≤3 IP into the cheapest tech', () => {
  let s = ecoAt('1916-08');
  s.resources.ger.munitions = 4;
  let b = autoBudget(s, eco(), 'ger', 3);
  check(b.munitions === 2 && b.research === 2 && b.tech === 'defence-in-depth', JSON.stringify(b));
  s = ecoAt('1918-02');
  s.resources.fra.munitions = 6;
  b = autoBudget(s, eco(), 'fra', 3);
  check(b.munitions === 0 && b.research === 3 && b.tech === 'renault-ft', 'cheapest tech, 3 IP: ' + JSON.stringify(b));
  b = autoBudget(s, eco(), 'fra');
  check(b.research === 6, 'a player\'s Auto-allocate has no 3 IP cap: ' + JSON.stringify(b));
  s.research = { 'renault-ft': 6 };
  check(autoBudget(s, eco(), 'fra').research === 2, 'never more than the tech still needs');
  check(autoBudget(ecoAt('1915-03'), eco(), 'gbr', 3).research === 0, 'nothing to research in 1915');
});

// ---------------------------------------------------------------- buying units (RULES.md §19.9)
const boughtOf = (s, nation) => s.units.filter((u) => u.nation === nation && /-b\d/.test(u.id));
// Move a state on to the start of the next month (only the date and the resources).
function nextMonth(s) {
  s.turn += 1;
  const month = currentMonth(s);
  const fresh = resourcesFor(eco(), month);
  for (const [id, r] of Object.entries(fresh)) r.munitions = (s.resources[id] || {}).munitions || 0;
  s.resources = fresh;
  return s;
}

test('buying §19.9: what each nation can buy, and when', () => {
  check(buyOptions(ecoAt('1914-12'), eco(), 'ger').length === 0, 'no orders before January 1915');
  const jan = ecoAt('1915-01');
  check(buyOptions(jan, gunData({ enabled: false }), 'ger').map((o) => o.type).join() === 'infantry', 'Jan 1915: Germany can buy infantry, no tanks (Heavy artillery switched off)');
  check(buyOptions(jan, gunData(), 'ger').map((o) => o.type).join() === 'infantry,heavy-artillery', 'with Heavy artillery on: infantry and guns');
  check(buyOptions(jan, eco(), 'usa').length === 0, 'the USA never buys units');
  const inf = buyOptions(jan, eco(), 'fra')[0];
  check(inf.ip === 6 && inf.mp === 2 && inf.steps === 2 && inf.left === 2, 'infantry: 6 IP + 2 MP, 2 steps, France 2 in the war');
  check(purchasesLeft(jan, eco(), 'ger', 'infantry') === 4 && purchasesLeft(jan, eco(), 'gbr', 'infantry') === 3, 'limits 4 / 3');
  check(!buyOptions(ecoAt('1916-08'), eco(), 'gbr').some((o) => o.type === 'tanks'), 'Britain: no tanks before Landships');
  const t = buyOptions(ecoAt('1916-09'), eco(), 'gbr').find((o) => o.type === 'tanks');
  check(t && t.ip === 8 && t.mp === 1 && t.left === 3, 'Britain: tanks from Sep 1916 (8 IP + 1 MP, 3 in the war)');
  const early = ecoAt('1916-05');
  early.techs = ['landships'];
  check(buyOptions(early, eco(), 'gbr').some((o) => o.type === 'tanks'), 'Landships researched early: tanks early');
  check(!buyOptions(ecoAt('1918-05'), eco(), 'ger').some((o) => o.type === 'tanks'), 'Germany: tanks only with the A7V');
  const a7v = ecoAt('1918-05');
  a7v.techs = ['a7v'];
  check(buyOptions(a7v, eco(), 'ger').find((o) => o.type === 'tanks').left === 1, 'with the A7V: one more German tank');
  check(buyOptions(ecoAt('1918-06'), eco(), 'fra').some((o) => o.type === 'tanks'), 'France: tanks with the Renault FT (June 1918)');
  check(depotsFor(jan, eco(), 'gbr').join() === 'l01-e3,l02-e3,l06-e3', 'British units arrive only at the Channel Ports, Hazebrouck, Amiens');
  check(depotsFor(jan, eco(), 'ger').length === 7, 'Germany has 7 rear cities');
});

test('buying §19.9: IP carries over; paid in full takes the MP; it arrives next month where you chose', () => {
  const s = ecoAt('1915-01');
  applyBudget(s, eco(), 'ger', { munitions: 0, research: 0, build: 4, buildType: 'infantry', city: 'l11-g3' });
  check(production(s, 'ger').progress === 4 && !(s.ordered || []).length, '4 of 6 IP: not ordered yet');
  const rp = s.resources.ger.rp;
  nextMonth(s);
  const mp = s.resources.ger.rp;
  applyBudget(s, eco(), 'ger', { munitions: 0, research: 0, build: 2, buildType: 'infantry' });
  check(production(s, 'ger').progress === 0 && s.ordered.length === 1, 'paid in full: ordered');
  check(s.resources.ger.rp === mp - 2 && rp === 3, '2 MP taken from this month\'s replacements');
  check(s.ordered[0].month === '1915-03' && s.ordered[0].box === 'l11-g3', 'arrives March 1915 at Metz');
  deliverUnits(s, eco());
  check(boughtOf(s, 'ger').length === 0, 'not before its month');
  nextMonth(s);
  deliverUnits(s, eco());
  const u = boughtOf(s, 'ger')[0];
  check(u && u.box === 'l11-g3' && u.steps === 2 && u.type === 'infantry' && u.quality === 'regular', JSON.stringify(u));
  check(!s.ordered.length && purchasesLeft(s, eco(), 'ger', 'infantry') === 3, 'one fewer left');
});

test('buying §19.9: no Manpower, no unit; it waits for a month with enough', () => {
  const s = ecoAt('1918-02');
  s.resources.fra.rp = 1;
  applyBudget(s, eco(), 'fra', { munitions: 0, research: 0, build: 6, buildType: 'infantry' });
  check(!(s.ordered || []).length && production(s, 'fra').progress === 6 && s.resources.fra.rp === 1, 'paid, but waits for 2 MP');
  nextMonth(s);
  s.resources.fra.rp = 2;
  applyBudget(s, eco(), 'fra', { munitions: 0, research: 0 });
  check(s.ordered.length === 1 && s.resources.fra.rp === 0, 'ordered once there is enough Manpower');
});

test('buying §19.9: the war limit, and where it goes when its city is lost or full', () => {
  let s = ecoAt('1915-05');
  s.purchased = { ger: { infantry: 4 } };
  check(!buyOptions(s, eco(), 'ger').some((o) => o.type === 'infantry'), 'Germany has bought all 4: no more');
  check(checkBudget(s, eco(), 'ger', { munitions: 0, research: 0, build: 2, buildType: 'infantry' }).length > 0, 'refused');
  s = ecoAt('1915-05');
  s.boxes['l11-g3'].owner = 'entente';
  check(checkBudget(s, eco(), 'ger', { munitions: 0, research: 0, build: 1, buildType: 'infantry', city: 'l11-g3' }).length > 0,
    'can\'t choose a city the enemy holds');
  s.ordered = [{ nation: 'ger', type: 'infantry', steps: 2, month: '1915-05', box: 'l11-g3' }];
  deliverUnits(s, eco());
  const u = boughtOf(s, 'ger')[0];
  check(u && depotsFor(s, eco(), 'ger').includes(u.box), 'city lost: it goes to another German rear city');
  s = ecoAt('1915-05');
  s.ordered = [{ nation: 'gbr', type: 'infantry', steps: 2, month: '1915-05', box: null }];
  for (const id of depotsFor(s, eco(), 'gbr')) for (let i = 0; i < 3; i++) s.units.push({ id: `x-${id}-${i}`, nation: 'gbr', type: 'infantry', box: id, steps: 1, quality: 'regular' });
  deliverUnits(s, eco());
  check(!boughtOf(s, 'gbr').length && s.ordered.length === 1, 'no room in any British rear city: it waits');
  check(checkBudget(ecoAt('1915-05'), eco(), 'ger', { munitions: 0, research: 0, build: 7, buildType: 'infantry' }).length > 0, 'no more than it needs');
  check(checkBudget(ecoAt('1915-05'), eco(), 'ger', { munitions: 3, research: 0, build: 2, buildType: 'infantry' }).length > 0, 'no more than this month\'s Industry');
});

test('buying §19.9: Auto-allocate and the computer save the rest towards a unit, a tank first', () => {
  let s = ecoAt('1915-08');                 // (no German research open in August 1915)
  s.resources.ger.munitions = 6;
  let b = autoBudget(s, eco(), 'ger', 3);
  check(b.munitions === 0 && b.research === 0 && b.build === 4 && b.buildType === 'infantry', JSON.stringify(b));
  s = ecoAt('1917-03');
  s.resources.gbr.munitions = 6;
  b = autoBudget(s, eco(), 'gbr', 3);
  check(b.buildType === 'tanks' && b.build === Math.min(8, industry(s, eco(), 'gbr')), 'Britain saves for a tank: ' + JSON.stringify(b));
  s = ecoAt('1916-02');
  s.resources.fra.munitions = 6;
  b = autoBudget(s, eco(), 'fra', 3);
  check(b.research === 3 && b.build === industry(s, eco(), 'fra') - 3, 'the computer: 3 IP research, the rest to a unit: ' + JSON.stringify(b));
  // a whole computer-vs-computer war: the limits hold
  let g = beginGame(newGame(data.scenario, 11, eco(), { player: 'none' }), eco());
  for (let i = 0; i < 2000 && !g.over; i++) g = endPhase(g, eco());
  check(g.over, 'the war ends');
  for (const [n, lim] of Object.entries(data.economy.units.limits)) {
    for (const type of Object.keys(lim)) check(((g.purchased[n] || {})[type] || 0) <= warLimit(g, eco(), n, type), `${n} ${type} within its limit`);
  }
  check(Object.values(g.purchased.ger || {}).reduce((a, b) => a + b, 0) > 0, 'the German computer bought units: ' + JSON.stringify(g.purchased));
});

test('saves: a version 7 save gets empty purchases', () => {
  const v7 = copyOf(started());
  v7.version = 7; delete v7.production; delete v7.purchased; delete v7.ordered;
  const up = migrateState(v7, data.scenario, eco());
  check(up.version === STATE_VERSION && up.ordered.length === 0 && Object.keys(up.purchased).length === 0, 'upgraded');
});

test('saves: a version 8 save (Offensive Points) gets this month\'s attacks, less those already made', () => {
  const d = cmd(true);
  const v8 = copyOf(commandGame('1916-04', 'both', d));
  v8.version = 8;
  for (const r of Object.values(v8.resources)) { r.op = 2; delete r.attacks; }
  v8.attacks = [{ side: 'entente', nations: ['gbr'], month: '1916-04', box: 'l03-g1' },
    { side: 'entente', nations: ['gbr', 'fra'], month: '1916-04', box: 'l04-g1' },
    { side: 'entente', nations: ['fra'], month: '1916-03', box: 'l05-g1' }];
  const up = migrateState(v8, data.scenario, d);
  check(up.version === STATE_VERSION && Object.values(up.resources).every((r) => r.op === undefined), 'no OP left in the save');
  // Britain under Haig: 3 + 1 = 4 a month, 2 made this month (it paid for both); France: 3 + Joffre 1, none made
  check(up.resources.gbr.attacks === 2 && up.resources.fra.attacks === 4 && up.resources.ger.attacks === 3, JSON.stringify(up.resources));
});

test('V2c: a coalition attack uses up one attack of the nation that pays (the one with the most steps)', () => {
  const s = atWar('1916-04', 'entente');
  const order = coalition(s, 'gbr-01', 'fra-01');
  s.resources.fra.munitions = 4; s.resources.gbr.munitions = 4;
  const plan = planAttack(s, bundle(), order);
  check(plan.ok && plan.ipCost === 2, plan.reasons.join(' '));
  const out = resolveAttack(s, bundle(), order);
  const other = plan.payer === 'fra' ? 'gbr' : 'fra';
  check(out.state.resources[plan.payer].attacks === 2 && out.state.resources[plan.payer].munitions === 2, 'the payer: 1 attack and 2 IP');
  check(out.state.resources[other].attacks === 3 && out.state.resources[other].munitions === 4, 'the other nation pays nothing');
});

test('V2c: the data matches RULES.md (3 attacks a month, 1 IP, 2 for a coalition, stockpile 6, Entente barrage +1 from 1918)', () => {
  const c = data.combat;
  check(c.attackLimit === 3 && c.attackCost.single === 1 && c.attackCost.coalition === 2 && c.attackCost.emptyBox === 1, JSON.stringify(c.attackCost));
  check(data.economy.stockCap === 6, 'stockpile 6');
  check(c.barrageBonus.length === 1 && c.barrageBonus[0].side === 'entente' && c.barrageBonus[0].from === '1918-01' && c.barrageBonus[0].extra === 1, 'heavy barrages');
  check(data.nations.nations.every((n) => !(n.resources || {}).op), 'no OP schedules');
});

test('V2c: under Pétain the computer makes at most 1 French attack a month', () => {
  const d = cmd(true);
  let g = beginGame(newGame(data.scenario, 11, d, { player: 'none' }), d);
  for (let i = 0; i < 2000 && !g.over && currentMonth(g) < '1918-06'; i++) g = endPhase(g, d);
  const french = {};
  for (const a of g.attacks || []) if (a.month >= '1917-06' && a.nations[0] === 'fra') french[a.month] = (french[a.month] || 0) + 1;
  check(Object.values(french).every((n) => n <= 1), JSON.stringify(french));
  const all = {};
  for (const a of g.attacks || []) { const k = `${a.month} ${a.nations[0]}`; all[k] = (all[k] || 0) + 1; }
  check(Object.values(all).every((n) => n <= 4), 'never more than 4 attacks a month by one nation: ' + JSON.stringify(all));
});

test('economy §19.4: the War Office phase — the computer spends; a player\'s budget waits only for a real choice', () => {
  const s = ecoAt('1916-08', { player: 'entente', level: 'regular' });
  check(s.autoAllocate.entente === true, 'Auto-allocate is on by default');
  s.autoAllocate.entente = false;
  check(budgetChoice(s, eco(), 'entente'), 'Aug 1916: research is open, so there is a choice');
  warOfficePhase(s, eco());
  check(s.pendingBudget.join() === 'entente' && s.budget.ger && !s.budget.fra, 'German budget spent, Entente waits');
  check(endPhase(s, eco()) === s, 'End Phase waits for the budget');
  const quiet = ecoAt('1915-03', { player: 'entente', level: 'regular' });
  quiet.autoAllocate.entente = false;
  quiet.purchased = { fra: { infantry: 2, 'heavy-artillery': 3 }, gbr: { infantry: 3, 'heavy-artillery': 2 } };
  check(!budgetChoice(quiet, eco(), 'entente'), 'Mar 1915: nothing to research and no units left to buy, no choice');
  warOfficePhase(quiet, eco());
  check(!quiet.pendingBudget && quiet.resources.fra.munitions > 0, 'no choice: spent automatically on munitions');
  const auto = ecoAt('1916-08', { player: 'entente', level: 'regular' });
  warOfficePhase(auto, eco());
  check(!auto.pendingBudget && auto.budget.fra, 'Auto-allocate on: never waits');
  for (const level of ['recruit', 'regular', 'veteran', 'field-marshal']) {
    check(newGame(data.scenario, 1, eco(), { player: 'germany', level }).autoAllocate.germany === true, level + ': Auto-allocate on');
  }
  check(newGame(data.scenario, 1, eco(), { player: 'both' }).autoAllocate.germany === true, 'hot seat: on');
});

test('economy §19.4: signing the budget carries on with the turn', () => {
  let s = ecoAt('1916-08', { player: 'entente', level: 'regular' });
  s.autoAllocate.entente = false;
  s.phase = 0;
  s = endPhase(s, eco());                                   // events, War Office: the Entente budget waits
  check(s.pendingBudget && s.pendingBudget.join() === 'entente' && phaseOf(s, eco()).id === 'germany-move', 'waits before Germany moves: ' + phaseOf(s, eco()).id);
  let threw = false;
  try { submitBudget(s, eco(), 'entente', { fra: { munitions: 9, research: 0 } }); } catch (e) { threw = true; }
  check(threw, 'a bad budget is refused');
  s = submitBudget(s, eco(), 'entente', { fra: { munitions: 3, research: 0 }, gbr: { munitions: 3, research: 0 } }, { auto: true });
  check(!s.pendingBudget && phaseOf(s, eco()).id === 'entente-move', 'Germany played its turn: ' + phaseOf(s, eco()).id);
  check(s.resources.fra.munitions === 3 && s.autoAllocate.entente, 'stockpile bought, Auto-allocate back on');
});

test('economy §19.6: research expected month at this month\'s rate, or its historical date', () => {
  const s = ecoAt('1916-03');
  s.research = { landships: 4 };
  check(expectedMonth(s, eco(), 'landships', 3) === '1916-05', '6 more IP at 3 a month');
  check(expectedMonth(s, eco(), 'landships', 0) === '1916-09', 'no spending: historical date');
  check(expectedMonth(s, eco(), 'heavy-artillery', 0) === null, 'never, without spending');
});

test('economy: German starting Will is 108 (RULES.md §11)', () => {
  check(data.nations.nations.find((n) => n.id === 'ger').startWill === 108, '108');
});

test('saves: a version 4 save gets the war economy (stockpile at most 6)', () => {
  const v4 = copyOf(started());
  v4.version = 4; delete v4.research; delete v4.techs; delete v4.budget; delete v4.autoAllocate;
  v4.resources.ger.munitions = 8;
  const up = migrateState(v4, data.scenario, eco());
  check(up.version === STATE_VERSION && up.resources.ger.munitions === 6 && up.techs.length === 0 && up.autoAllocate.germany,
    JSON.stringify(up.resources.ger));
  check(checkState(up, eco()).length === 0, checkState(up, eco()).join());
});

test('economy: the same seed gives the same war (computer vs computer, a year)', () => {
  const play = () => {
    let s = newGame(data.scenario, 11, eco());
    s.controllers = { germany: 'ai', entente: 'ai' };
    s.aiSkill = { germany: 'standard', entente: 'standard' };
    s = beginGame(s, eco());
    for (let i = 0; i < 400 && currentMonth(s) < '1916-12' && !s.over; i++) s = endPhase(s, eco());
    return s;
  };
  const a = play(); const b = play();
  check(JSON.stringify(a) === JSON.stringify(b), 'identical');
  check(Object.keys(a.research).length > 0, 'the computer researched: ' + JSON.stringify(a.research));
});

// ---------------------------------------------------------------- bug check: a turn-1 attack, start to finish
// Entente, December 1914: three French units stacked in the Somme front line attack
// l06-g1 with a 2-munition barrage (France is given 3 IP: 1 for the attack, 2 for the
// barrage; Auto-allocate only buys 2 in December 1914). Every seed is tried in order until one takes the box
// and one is repulsed, so both outcomes are checked with fixed seeds.
function turnOneAttack(seed) {
  let s = newGame(data.scenario, seed, eco(), { player: 'entente', level: 'regular' });
  s = beginGame(s, eco());                                   // Auto-allocate: France 2, Britain 1 munitions
  s = endPhase(s, eco());                                    // Entente move → Entente attack
  const t = copyOf(s);
  const french = t.units.filter((u) => u.nation === 'fra' && ['l07-e1', 'l06-e2'].includes(u.box)).slice(0, 2);
  for (const u of french) u.box = 'l06-e1';                 // stack three in the Somme front line
  t.resources.fra.munitions = 3;                            // 1 IP for the attack + a barrage of 2
  return t;
}
function attackOutcome(seed) {
  const s = turnOneAttack(seed);
  const units = eligibleAttackers(s, eco(), 'l06-g1');
  const before = copyOf(s);
  const out = resolveAttack(s, eco(), { target: 'l06-g1', units, munitions: 2 });
  return { before, after: out.state, r: out.result, units };
}

test('bug check: a stacked turn-1 attack resolves fully (taken)', () => {
  let found = null;
  for (let seed = 1; seed < 80 && !found; seed++) { const o = attackOutcome(seed); if (o.r.taken) found = o; }
  check(found, 'some seed takes the box');
  const { before, after, r, units } = found;
  check(units.length === 3 && r.plan.columnLabel === '3:1', 'three units at 3:1: ' + r.plan.columnLabel);
  const steps = (st, ids) => ids.reduce((a, id) => a + ((st.units.find((u) => u.id === id) || {}).steps || 0), 0);
  check(steps(before, units) - steps(after, units) === Object.values(r.attackerLost).reduce((a, b) => a + b, 0), 'attacker losses applied');
  check(after.boxes['l06-g1'].owner === 'entente' && after.boxes['l06-g1'].trench === 0, 'owner changed, trench 0');
  check(r.advanced.length >= 1 && r.advanced.length <= 2 && r.advanced.every((m) => after.units.find((u) => u.id === m.unit).box === 'l06-g1'),
    'up to 2 attackers advanced: ' + JSON.stringify(r.advanced));
  for (const m of r.retreats) check(after.units.find((u) => u.id === m.unit).box === m.to && after.boxes[m.to].owner === 'germany', 'defender fell back to ' + m.to);
  check(!after.units.some((u) => u.nation === 'ger' && u.box === 'l06-g1'), 'no German left in the box');
  check(after.resources.fra.attacks === before.resources.fra.attacks - 1 && after.resources.fra.munitions === before.resources.fra.munitions - 3,
    'one attack used; 1 IP for it and 2 for the barrage spent');
  check(r.ownerBefore === 'germany' && r.ownerAfter === 'entente', 'owners recorded for the report');
});

test('bug check: a stacked turn-1 attack resolves fully (repulsed)', () => {
  let found = null;
  for (let seed = 1; seed < 80 && !found; seed++) { const o = attackOutcome(seed); if (!o.r.taken) found = o; }
  check(found, 'some seed is repulsed');
  const { after, r } = found;
  check(after.boxes['l06-g1'].owner === 'germany' && r.advanced.length === 0 && r.retreats.length === 0, 'nothing moved');
  check(Object.values(r.defenderLost).reduce((a, b) => a + b, 0) === r.d || r.d > 4, 'defender losses applied');
});

// ---------------------------------------------------------------- explaining attacks (js/engine/explain.js)
test('explain: each roll\'s outcome adds up to the slip\'s chance of taking it', () => {
  const s = turnOneAttack(4);
  const units = eligibleAttackers(s, eco(), 'l06-g1');
  for (const mun of [0, 1, 2]) {
    const order = { target: 'l06-g1', units, munitions: mun };
    const { rolls } = rollOutcomes(s, eco(), order);
    const p = rolls.filter((r) => r.taken).reduce((a, r) => a + r.chance, 0);
    check(rolls.length === 11 && Math.abs(p - oddsPreview(s, eco(), order).pTake) < 1e-9, `barrage ${mun}`);
  }
  const advice = attackAdvice(s, eco(), { target: 'l06-g1', units, munitions: 2 });
  check(advice.rollLine === 'You take it on a roll of 7 or more on two dice (58%).', advice.rollLine);
  check(advice.fixes.some((f) => f.startsWith('Winter \u22121: winter ends in March')), advice.fixes.join(' | '));
});

test('explain: a dug-in box with 8 steps is 0% and says why', () => {
  const s = atWar('1916-04', 'entente');
  s.boxes['l06-g1'].trench = 3;
  place(s, 'ger-07', 'l06-g1');   // two German units: 8 steps
  place(s, 'fra-04', 'l06-e1');
  const units = eligibleAttackers(s, eco(), 'l06-g1');
  const a = attackAdvice(s, eco(), { target: 'l06-g1', units, munitions: 0 });
  check(a.pTake === 0 && a.rollLine.startsWith('No roll'), a.rollLine);
  check(a.why[0].includes('dug in (trench 3)') && a.why[0].includes('all 8 steps'), a.why[0]);
  check(a.futileLine.includes('loses 3 Will'), 'futile warning: ' + a.futileLine);
});

test('explain: how many more steps reach the next column', () => {
  const s = turnOneAttack(4);
  const one = s.units.find((u) => u.box === 'l06-e1' && u.nation === 'fra').id;
  const a = attackAdvice(s, eco(), { target: 'l06-g1', units: [one], munitions: 0 });
  check(a.fixes.some((f) => f.includes('2 more steps would reach 3:2')), a.fixes.join(' | '));
});

test('explain: Best attacks picks the stacked Somme attack with a full barrage', () => {
  const s = turnOneAttack(4);
  const best = bestAttacks(s, eco(), 'entente');
  check(best.length === 3, 'three suggestions');
  check(best[0].target === 'l06-g1' && best[0].units.length === 3 && best[0].munitions === 2 && best[0].columnLabel === '3:1',
    JSON.stringify(best[0]));
  check(best[0].pTake >= best[1].pTake && best[1].pTake >= best[2].pTake, 'ranked');
});

// Idle reserves (RULES.md §13): a Recruit game as the Entente, waiting for the Entente's
// orders, with every Entente unit idle for 2 months and one front territory emptied.
function idleGame(level = 'recruit') {
  const s = copyOf(beginGame(newGame(data.scenario, 3, bundle(), { player: 'entente', level }), bundle()));
  for (const u of s.units) u.idle = 2;
  const front = frontBoxes(s, bundle(), 'entente').filter((b) => unitsIn(s, b).length && unitsIn(s, b)[0].nation !== 'bel');
  const empty = front[0];
  s.units = s.units.filter((u) => u.box !== empty);
  return { s, empty };
}

test('idle reserves: units count the months they haven\'t moved', () => {
  let s = started();
  check(s.units.every((u) => !u.idle), 'nobody is idle at the start');
  const turn = s.turn;
  for (let i = 0; i < 20 && s.turn === turn; i++) s = endPhase(s, bundle());
  check(s.units.every((u) => u.idle === 1), 'a month without moving: idle 1');
  const m = copyOf(s); m.units[0].moved = true;
  for (let i = 0; i < 20 && m.turn === s.turn; i++) Object.assign(m, endPhase(m, bundle()));
  check(m.units[0].idle === 0 && m.units[1].idle === 2, 'moving resets it: ' + m.units[0].idle + ' / ' + m.units[1].idle);
});

test('idle reserves: the advisor warns at Commit when rear units sit idle and the front is weak', () => {
  const { s, empty } = idleGame('regular');
  check(!autoReinforceOn(s, bundle(), 'entente'), 'auto-reinforce is only offered on Recruit');
  const idle = idleRearUnits(s, bundle(), 'entente');
  check(idle.length > 0 && idle.every((u) => !frontBoxes(s, bundle(), 'entente').includes(u.box) && u.nation !== 'bel'), 'rear units only');
  check(weakFront(s, bundle(), 'entente')[0] === empty, 'the emptied territory is the weakest');
  const w = idleWarning(s, bundle(), 'entente');
  check(w && w.text.startsWith(`ADVISOR: ${idle.length} unit`) && w.text.includes('idle in the rear') && w.weak[0] === empty, w && w.text);
  const ordered = copyOf(s); ordered.orders = idle.map((u) => ({ kind: 'move', unit: u.id, to: u.box }));
  check(idleWarning(ordered, bundle(), 'entente') === null, 'units with orders aren\'t idle');
  const quiet = copyOf(s); quiet.idleWarning = { entente: false };
  check(idleWarning(quiet, bundle(), 'entente') === null, 'switched off in the menu: no warning');
  const fresh = copyOf(s); for (const u of fresh.units) u.idle = 1;
  check(idleWarning(fresh, bundle(), 'entente') === null, 'one month in the rear is fine');
});

test('idle reserves: on Recruit, auto-reinforce moves idle rear units up when you commit', () => {
  const { s } = idleGame('recruit');
  check(autoReinforceOn(s, bundle(), 'entente') && !autoReinforceOn(s, bundle(), 'germany'), 'on by default, for the player only');
  check(idleWarning(s, bundle(), 'entente') === null, 'no warning: they will be moved');
  const before = idleRearUnits(s, bundle(), 'entente').map((u) => u.id);
  const out = commitOrders(s, bundle());
  const moved = out.actions.filter((a) => (a.kind === 'move' || a.kind === 'rail') && before.includes(a.unit));
  check(moved.length > 0 && moved.every((a) => a.side === 'entente' && a.after), 'idle units moved, with playback: ' + moved.length);
  check(out.state.log.some((l) => /Auto-reinforce: \d+ idle unit/.test(l.text || l)), 'logged');
  const off = copyOf(s); off.autoReinforce = { entente: false };
  check(!autoReinforceOn(off, bundle(), 'entente') && idleWarning(off, bundle(), 'entente') !== null, 'switched off: the advisor warns instead');
  check(commitOrders(off, bundle()).actions.length === 0, 'switched off: nothing moves');
});

test('explain: the battle report says what happened (taken)', () => {
  let found = null;
  for (let seed = 1; seed < 80 && !found; seed++) { const o = attackOutcome(seed); if (o.r.taken) found = o; }
  const rep = battleReport(eco(), { side: 'entente', target: 'l06-g1', result: found.r, after: found.after });
  const text = rep.lines.join(' ');
  check(rep.taken && rep.title.includes('attack on'), rep.title);
  const t = rep.tally;
  check(t && t.ours.steps === 12 && t.theirs.steps === 4 && t.theirs.lost >= 1 && t.theirs.lost <= 4 && t.ours.lost <= t.ours.steps,
    'the tally of steps and losses: ' + JSON.stringify(t));
  check(/Rolled \d \+ \d = \d+ on column 3:1/.test(text), text);
  check(text.includes('Advanced into') && text.includes('The front line moved'), text);
  check(text.includes('now belongs to the Entente.'), 'the Entente keeps its article: ' + text);
  const ger = battleReport(eco(), { side: 'germany', target: 'l06-g1', result: found.r, after: found.after }).lines.join(' ');
  check(ger.includes('now belongs to Germany.') && !ger.includes('the Germany'), 'no "the Germany": ' + ger);
  if (found.r.retreats.length) check(text.includes('Fell back to'), text);
});

test('explain: the battle report says what happened (repulsed)', () => {
  let found = null;
  for (let seed = 1; seed < 80 && !found; seed++) { const o = attackOutcome(seed); if (!o.r.taken) found = o; }
  const rep = battleReport(eco(), { side: 'entente', target: 'l06-g1', result: found.r, after: found.after });
  check(!rep.taken && rep.lines.includes('The line held.') && !rep.lines.join(' ').includes('Advanced'), rep.lines.join(' | '));
});

test('explain: the phase guide says what to do, with what\'s left', () => {
  const s = turnOneAttack(4);
  const g = phaseGuide(s, eco());
  check(g.startsWith('Entente attack') && g.includes('Attacks left: France 3 · Britain 3') && g.includes('Munitions stockpile: France 3 · Britain 1 IP'), g);
  check(!/\bOP\b|Offensive/.test(g), 'no Offensive Points: ' + g);
  const m = copyOf(s); m.phase = phaseIndex('entente-move');
  check(phaseGuide(m, eco()).includes('left: France 2 · Britain 1'), phaseGuide(m, eco()));
  check(attackableBoxes(s, eco(), 'entente').includes('l06-g1'), 'l06-g1 can be attacked');
  const ai = copyOf(s); ai.controllers.entente = 'ai';
  check(phaseGuide(ai, eco()) === '', 'nothing in the computer\'s phase');
});

test('explain: the one-line phase summary for the guide strip', () => {
  const s = turnOneAttack(4);
  check(phaseSummary(s, eco()) === 'Entente attack · IP: FRA 3 · GBR 1 · attacks: FRA 3 · GBR 3', phaseSummary(s, eco()));
  const m = copyOf(s); m.phase = phaseIndex('entente-move');
  check(phaseSummary(m, eco()) === 'Entente turn · IP: FRA 3 · GBR 1 · rail: FRA 2 · GBR 1', phaseSummary(m, eco()));
  check(phaseGuide(m, eco()).includes('red = attack it') && phaseGuide(m, eco()).includes('Moves happen first, then attacks'), phaseGuide(m, eco()));
  const ai = copyOf(s); ai.controllers.entente = 'ai';
  check(phaseSummary(ai, eco()) === '', 'nothing in the computer\'s phase');
  const b = copyOf(s); b.pendingBudget = ['entente'];
  check(phaseSummary(b, eco()) === 'War Office: sign the budget', phaseSummary(b, eco()));
});

test('tutorial: the guided first turn picks a good attack and its steps work (with every data file, as the game loads them)', () => {
  const game10 = () => ({ ...eco(), commanders: data.commanders });
  const tut = data.tutorial;
  let s = newGame(data.scenario, tut.seed, game10(), { player: tut.side, level: tut.level });
  s.autoAllocate[tut.side] = true;
  s = beginGame(s, game10());
  check(phaseOf(s, game10()).id === 'entente-move' && !s.pendingBudget, 'starts at the Entente move, no budget page');
  const p = tutorialPlan(s, game10());
  check(p && p.target === 'l06-g1' && p.front === 'l06-e1', JSON.stringify(p));
  s = queueOrder(s, game10(), { kind: 'move', unit: p.support.unit, to: p.front });
  s = queueOrder(s, game10(), { kind: 'move', unit: p.side.unit, to: p.front });
  s = queueOrder(s, game10(), { kind: 'move', unit: p.reserve.unit, to: p.side.box });   // a rail move
  // one orders phase: the attack is queued in the move phase, against the board after the moves
  const board = attackBoard(s, game10());
  const units = eligibleAttackers(board, game10(), p.target);
  check(units.length === 3 && !units.includes(p.reserve.unit), 'three attackers; the railed reserve can\'t attack');
  // France has 2 IP in its stockpile: 1 for the attack, 1 for the barrage (RULES.md §9.1)
  check(board.resources.fra.munitions === 2, 'France holds 2 IP: ' + board.resources.fra.munitions);
  check(!oddsPreview(board, game10(), { target: p.target, units, munitions: 2 }).plan.ok, 'a barrage of 2 is too dear');
  const odds = oddsPreview(board, game10(), { target: p.target, units, munitions: tut.steps.find((x) => x.id === 'attack').waitFor.munitions });
  check(odds.plan.ok && odds.plan.columnLabel === '2:1' && Math.round(odds.pTake * 100) === 42, odds.plan.columnLabel + ' ' + odds.pTake);
  const out = commitQueued(queueOrder(s, game10(), { kind: 'attack', target: p.target, units, munitions: 1 }), game10());
  check(out.state.boxes[p.target].owner === 'entente', 'with this seed, the attack succeeds');
  check(phaseOf(out.state, game10()).id === 'entente-attack', 'one COMMIT: moves, then the attack phase\'s attacks');
  // every placeholder in the steps is a role in the plan
  for (const step of tut.steps) for (const [, role] of step.text.matchAll(/\{(\w+)\}/g)) check(p[role], `${step.id}: {${role}}`);
});

// ---------------------------------------------------------------- one orders phase (RULES.md §7, milestone 10f)
const boxById = (id) => data.map.boxes.find((b) => b.id === id);
test('orders phase: attacks are queued in the move phase and carried out after the moves', () => {
  let s = movePhase('entente');
  check(ordersPhase(s, eco()), 'the Entente move phase is one orders phase');
  // fra-01 and fra-02 stand in l04-e1 and l05-e1; move fra-02 up beside fra-01, then attack l04-g1 with both
  const a = unit(s, 'fra-01'); const b = s.units.find((u) => u.nation === 'fra' && u.box !== a.box && moveTargets(s, eco(), u.id).includes(a.box));
  const target = boxById(a.box).neighbours.find((id) => s.boxes[id].owner === 'germany');
  s = addOrder(s, eco(), { kind: 'attack', target, units: [a.id], munitions: 0 });
  s = addOrder(s, eco(), { kind: 'move', unit: b.id, to: a.box });
  check(s.orders[0].kind === 'move' && s.orders[1].kind === 'attack', 'moves go before attacks in the queue');
  const both = eligibleAttackers(attackBoard(s, eco(), s.orders.filter((o) => o.kind === 'move')), eco(), target);
  check(both.includes(a.id) && both.includes(b.id), 'after the move, both can attack: ' + both.join());
  s = addOrder(cancelOrder(s, 1), eco(), { kind: 'attack', target, units: [a.id, b.id], munitions: 0 });
  check(queueCheck(s, eco()).state.phase === s.phase, 'checking the queue keeps the phase');
  const out = commitOrders(s, eco());
  check(out.actions[0].kind === 'move' && out.actions[1].kind === 'attack', out.actions.map((x) => x.kind).join());
  check(phaseOf(out.state, eco()).id === 'entente-attack' && out.state.orders.length === 0, 'left in the attack phase');
  check(phaseOf(endPhase(out.state, eco()), eco()).id !== 'entente-attack', 'End Phase moves on');
});

test('orders phase: a commit with only moves still ends the attack phase too', () => {
  const s = movePhase('entente');
  const out = commitOrders(s, eco());
  check(phaseOf(out.state, eco()).id === 'entente-attack', 'in the attack phase, ready for End Phase');
});

test('orders phase: the staging territory for a unit that must step up to attack', () => {
  const s = movePhase('entente');
  const front = unit(s, 'fra-01');
  const target = boxById(front.box).neighbours.find((id) => s.boxes[id].owner === 'germany');
  check(stagingBox(s, eco(), front.id, target) === front.box, 'already next to it: stay');
  const behind = s.units.find((u) => u.nation === 'fra' && moveTargets(s, eco(), u.id).includes(front.box) && !boxById(u.box).neighbours.includes(target));
  const stage = stagingBox(s, eco(), behind.id, target);
  check(stage && boxById(stage).neighbours.includes(target) && moveTargets(s, eco(), behind.id).includes(stage), 'steps up to a territory next to it: ' + stage);
  const rear = s.units.find((u) => u.nation === 'fra' && boxById(u.box).column === 'e3');
  check(!rear || stagingBox(s, eco(), rear.id, target) === null, 'too far by road: no staging territory');
});

test('help: every How to Play section has a title and text', () => {
  check(data.help.sections.length >= 6 && data.help.sections.every((x) => x.title && x.paragraphs.length), 'sections');
});

// ---------------------------------------------------------------- splitting and merging (RULES.md §8)
const movePhase = (side = 'entente') => copyOf({ ...game(), phase: phaseIndex(side + '-move') });

// ---------------------------------------------------------------- moving a group (milestone 10h)
// Two French pieces together in a support territory, ready to move as a group.
function twoTogether() {
  const s = movePhase('entente');
  for (const u of unitsIn(s, 'l07-e2')) u.box = 'l07-e3';
  place(s, 'fra-03', 'l07-e2'); place(s, 'fra-04', 'l07-e2');
  return s;
}

test('group: tapping a territory selects every piece there that can move', () => {
  const s = twoTogether();
  check(movableIn(s, bundle(), 'l07-e2').sort().join() === 'fra-03,fra-04', movableIn(s, bundle(), 'l07-e2').join());
  check(movableIn(s, bundle(), 'l07-e2', ['fra-04']).join() === 'fra-03', 'a piece with a queued move is left out');
  unit(s, 'fra-03').attacked = true;
  check(movableIn(s, bundle(), 'l07-e2').join() === 'fra-04', 'a piece that attacked is left out');
  check(movableIn(s, bundle(), 'l07-g2').length === 0, 'never the enemy\'s pieces');
});

test('group: it can go only where every piece can reach and all of them fit', () => {
  const s = twoTogether();
  const g = groupTargets(s, bundle(), ['fra-03', 'fra-04']);
  const one = moveTargets(s, bundle(), 'fra-03');
  check(g.road.length > 0 && g.road.every((b) => one.includes(b) && stackRoom(s, bundle(), b) >= 2), g.road.join());
  // a territory with room for one piece only is not offered to the pair
  const tight = g.road[0];
  const fill = s.units.filter((u) => u.nation === 'fra' && !['fra-03', 'fra-04'].includes(u.id) && u.box !== tight).slice(0, 3 - unitsIn(s, tight).length - 1);
  for (const u of fill) u.box = tight;
  check(stackRoom(s, bundle(), tight) === 1 && !groupTargets(s, bundle(), ['fra-03', 'fra-04']).road.includes(tight), 'room for 1: not for 2');
  check(groupTargets(s, bundle(), ['fra-03']).road.includes(tight), 'but fine for one piece');
});

test('group: rail only when each nation has a rail move for each piece', () => {
  const s = twoTogether();
  let g = groupTargets(s, bundle(), ['fra-03', 'fra-04']);
  check(g.rail.length > 0 && g.railShort === null && g.rail.every((b) => !g.road.includes(b)), 'France has 2 rail moves');
  s.resources.fra.rail = 1;
  g = groupTargets(s, bundle(), ['fra-03', 'fra-04']);
  check(g.rail.length === 0 && g.railShort && g.railShort.need === 2 && g.railShort.left === 1, JSON.stringify(g.railShort));
});

test('group: one move order each, all or nothing', () => {
  const s = twoTogether();
  const to = groupTargets(s, bundle(), ['fra-03', 'fra-04']).road[0];
  const q = addGroupMove(s, bundle(), ['fra-03', 'fra-04'], to);
  check(q.orders.length === 2 && q.orders.every((o) => o.kind === 'move' && o.to === to), JSON.stringify(q.orders));
  const out = commitOrders(q, bundle()).state;
  check(unit(out, 'fra-03').box === to && unit(out, 'fra-04').box === to, 'both moved on COMMIT');
  // somewhere only one fits: nothing is queued
  const tight = to;
  const t = twoTogether();
  const fill = t.units.filter((u) => u.nation === 'fra' && !['fra-03', 'fra-04'].includes(u.id) && u.box !== tight).slice(0, 3 - unitsIn(t, tight).length - 1);
  for (const u of fill) u.box = tight;
  check(errorOf(() => addGroupMove(t, bundle(), ['fra-03', 'fra-04'], tight)) !== '' && (t.orders || []).length === 0, 'refused, nothing queued');
});

test('split: a piece splits in two, keeping type and quality; each half moves on its own', () => {
  let s = movePhase();
  unit(s, 'fra-01').quality = 'green'; unit(s, 'fra-01').greenUntil = '1915-06';
  const out = splitUnit(s, bundle(), 'fra-01', 1);
  s = out.state;
  const a = unit(s, 'fra-01'); const b = unit(s, out.newId);
  check(a.steps === 3 && b.steps === 1 && b.box === a.box && b.type === a.type && b.quality === 'green' && b.greenUntil === '1915-06', JSON.stringify(b));
  s = moveUnit(s, bundle(), out.newId, 'l04-e2');
  check(unit(s, out.newId).box === 'l04-e2' && moveTargets(s, bundle(), 'fra-01').length > 0, 'the picket stays, the rest can still move');
});

test('split: needs 2+ steps, room, the move phase, and a type that splits', () => {
  const s = movePhase();
  unit(s, 'fra-01').steps = 1;
  check(splitReason(s, bundle(), 'fra-01') === 'It has only 1 step.', 'one step');
  const full = movePhase();
  for (const id of ['fra-02', 'fra-11']) unit(full, id).box = 'l04-e1';
  check(splitReason(full, bundle(), 'fra-01').startsWith('There’s no room') || splitReason(full, bundle(), 'fra-01').startsWith("There's no room"), splitReason(full, bundle(), 'fra-01'));
  const att = copyOf({ ...game(), phase: phaseIndex('entente-attack') });
  check(splitReason(att, bundle(), 'fra-01').includes('move phase'), 'only in the move phase');
  const tank = movePhase();
  tank.units.push({ id: 'gbr-t1', nation: 'gbr', type: 'tanks', box: 'l02-e2', steps: 2, quality: 'regular', moved: false, railed: false, attacked: false });
  check(splitReason(tank, bundle(), 'gbr-t1').includes("can't be split"), 'tanks don\'t split');
  let threw = false; try { splitUnit(movePhase(), bundle(), 'fra-01', 4); } catch (e) { threw = true; }
  check(threw, 'must leave at least 1 step in each');
});

test('split: halves of a piece that already moved count as moved', () => {
  let s = movePhase();
  s = moveUnit(s, bundle(), 'fra-01', 'l04-e2');
  const out = splitUnit(s, bundle(), 'fra-01', 2);
  check(unit(out.state, out.newId).moved && moveTargets(out.state, bundle(), out.newId).length === 0, 'no second move');
});

test('merge: same nation and type in one territory, within max steps; lower quality; not to the pool', () => {
  let s = movePhase();
  const out = splitUnit(s, bundle(), 'fra-01', 2);
  s = out.state;
  unit(s, out.newId).quality = 'green';
  s.orders = [{ kind: 'move', unit: out.newId, to: 'l04-e2' }];
  const pool = s.pool.fra;
  s = mergeUnits(s, bundle(), 'fra-01', out.newId);
  check(unit(s, 'fra-01').steps === 4 && !unit(s, out.newId) && unit(s, 'fra-01').quality === 'green', 'merged, lower quality');
  check(s.pool.fra === pool && s.orders.length === 0, 'no rebuild pool entry; its orders dropped');
  const t = movePhase();
  check(mergeReason(t, bundle(), 'fra-01', 'fra-02').includes('same territory'), 'different boxes');
  unit(t, 'fra-02').box = 'l04-e1';
  check(mergeReason(t, bundle(), 'fra-01', 'fra-02').includes('8 steps'), 'too many steps');
  unit(t, 'gbr-01').box = 'l04-e1'; unit(t, 'gbr-01').steps = 1; unit(t, 'fra-01').steps = 2;
  check(mergeReason(t, bundle(), 'fra-01', 'gbr-01').includes('same nation'), 'different nations');
});

test('computer: merges damaged pieces and moves up to 2 territories by road', () => {
  const s = movePhase('germany');
  s.controllers = { germany: 'ai', entente: 'human' }; s.aiSkill = { germany: 'standard' };
  unit(s, 'ger-01').steps = 2; unit(s, 'ger-02').steps = 1; unit(s, 'ger-02').box = unit(s, 'ger-01').box;
  aiMove(s, bundle(), 'germany');
  check(!unit(s, 'ger-02') && unit(s, 'ger-01').steps === 3, 'two damaged pieces became one');
});

// The move phase copies tools/wfsim.py's ai_move (DECISIONS.md 137): two passes of one
// step each, a rail move tried before a step along the way, one real order per piece.
function oneReserve(railLeft) {
  const s = atWar('1915-04', 'germany');
  s.phase = phaseIndex('entente-move'); s.controllers = { germany: 'human', entente: 'ai' };
  // the whole Entente front stays held, except the Somme E1; one reserve, two territories back
  s.units = s.units.filter((u) => u.nation === 'ger' || (u.box.endsWith('-e1') && u.id !== 'fra-03') || u.id === 'fra-13');
  place(s, 'fra-13', 'l06-e3');
  s.resources.fra.rail = railLeft;
  return s;
}
test('computer: a reserve two territories back steps up in two passes, as ONE road move', () => {
  const s = oneReserve(0);
  const seen = [];
  aiMove(s, bundle(), 'entente', (a) => seen.push(a));
  const u = unit(s, 'fra-13');
  check(u.box === 'l06-e1' && u.moved && !u.railed, `the reserve reached the empty front box: ${u.box}`);
  check(seen.length === 1 && seen[0].kind === 'move' && seen[0].from === 'l06-e3' && seen[0].to === 'l06-e1', JSON.stringify(seen));
});

test('computer: a reserve that is not next door goes by rail first, if it has a rail move', () => {
  const s = oneReserve(1);
  const seen = [];
  aiMove(s, bundle(), 'entente', (a) => seen.push(a));
  const u = unit(s, 'fra-13');
  check(u.box === 'l06-e1' && u.railed && s.resources.fra.rail === 0, `went by rail: ${u.box}`);
  check(seen.length === 1 && seen[0].kind === 'rail', JSON.stringify(seen));
});

// ---------------------------------------------------------------- pieces (STYLE.md §5)
test('rule: every unit type has a silhouette for its piece', () => {
  const types = data.unitTypes.types;
  for (const t of types) check(SILHOUETTES[t.symbol], `no silhouette for "${t.symbol}"`);
});

test('rule: each side says which way its soldiers face', () => {
  for (const side of data.nations.sides) check(['left', 'right'].includes(side.faces), `${side.id} has no "faces"`);
});

test('rule: piece shades are palette colours mixed with paper or ink', () => {
  check(mix('#6B6E63', '#2B241C', 0) === '#6B6E63', 'mixing 0 keeps the colour');
  check(mix('#6B6E63', '#2B241C', 1) === '#2B241C', 'mixing 1 gives the other colour');
  check(isDark('#6B6E63') && !isDark('#6F8FAF'), 'field grey is dark, horizon blue is light');
});

// ---------------------------------------------------------------- Milestone 12: commander cards (RULES.md §15)
// The data bundle with the commander cards (and, for Industry, the economy).
const cmd = (economy = false) => ({ ...bundle(), commanders: data.commanders, ...(economy ? { economy: data.economy } : {}) });
const turnOf = (month) => { const [y, m] = month.split('-').map(Number); return (y * 12 + m) - (1914 * 12 + 12) + 1; };
// A game in `month`, at the Commanders phase, with the historical cards for that date.
//   player — who plays ('both' by default: every side is asked its questions)
function commandGame(month, player = 'both', d = cmd()) {
  const s = copyOf(beginGame(newGame(data.scenario, 7, d, { player, level: 'regular' }), d));
  s.turn = turnOf(month);
  s.phase = phaseIndex('commanders');
  if (month >= '1917-04') s.will.usa = 90;          // the USA in the war (for Pershing)
  s.commanders = {};
  historicalCommanders(s, d);
  s.resources = resourcesFor(d, month);
  return s;
}
// Two units of different nations stacked together next to a German territory:
// the order for their attack together.
function coalition(s, a, b, at = 'l04-e1') {
  for (const u of unitsIn(s, at)) u.box = 'l04-e3';
  place(s, a, at); place(s, b, at);
  const target = data.map.boxes.find((x) => x.id === at).neighbours.find((n) => s.boxes[n].owner === 'germany');
  return { target, units: [a, b] };
}
// This month's resources with the cards applied.
const withCards = (s, d = cmd()) => { s.resources = resourcesFor(d, currentMonth(s)); applyCardResources(s, d); return s.resources; };

test('commanders: the opening cards, and the Old Contemptibles are Elite', () => {
  const s = started(7);
  check(!s.commanders || !s.commanders.fra, 'no cards without data/commanders.json');
  const c = beginGame(newGame(data.scenario, 7, cmd()), cmd());
  check(c.commanders.fra.card === 'joffre' && c.commanders.gbr.card === 'french' && c.commanders.ger.card === 'falkenhayn', JSON.stringify(c.commanders));
  check(!c.commanders.usa && !c.commanders.entente, 'no Pershing or Foch in 1914');
  check(unit(c, 'gbr-01').quality === 'elite' && unit(c, 'gbr-02').quality === 'elite', 'Old Contemptibles');
  check(unseenCardNews(c).length === 0, 'the opening cards make no news');
});

test('commanders: every effect in data/commanders.json is one the engine knows', () => {
  const known = ['attacks', 'will-if-no-attack', 'industry', 'once-attack-shift', 'mutiny-if-once-attack-fails', 'steps-per-will',
    'mutiny-length', 'mutiny-end-will', 'attacks-max', 'coalition-ip-cost', 'rail', 'elite-units', 'no-coalition-with', 'rp',
    'extra-will-per-steps', 'rail-max', 'green-turns', 'no-coalition'];
  for (const c of data.commanders.cards) {
    for (const part of [c.strength, c.flaw]) for (const e of (part && part.effects) || []) check(known.includes(e.kind), `${c.id}: ${e.kind}`);
  }
});

test('Joffre: +1 attack a month every March–October, not in winter', () => {
  check(withCards(commandGame('1915-03')).fra.attacks === 4, 'March');
  check(withCards(commandGame('1915-10')).fra.attacks === 4, 'October');
  check(withCards(commandGame('1915-01')).fra.attacks === 3, 'January');
});

test('Joffre: −2 Will in a March–October month with no French attack', () => {
  const s = commandGame('1915-05');
  const will = s.will.fra;
  cardWill(s, cmd());
  check(s.will.fra === will - 2, `no attack: ${s.will.fra}`);
  const t = commandGame('1915-05');
  t.attacks = [{ side: 'entente', nations: ['fra', 'gbr'], month: '1915-05', box: 'l06-g1' }];
  cardWill(t, cmd());
  check(t.will.fra === will, 'a coalition attack with French units counts');
  const w = commandGame('1915-12');
  cardWill(w, cmd());
  check(w.will.fra === will, 'not in December');
});

test('Sir John French: British units can\'t join French attacks (Prickly ally); under Haig they can', () => {
  const s = commandGame('1915-06');
  s.phase = phaseIndex('entente-attack');
  const order = coalition(s, 'gbr-01', 'fra-01');
  const plan = planAttack(s, cmd(), order);
  check(plan.reasons.some((r) => r.includes('Prickly ally')), plan.reasons.join(' '));
  s.commanders.gbr = { card: 'haig', since: 1, askAt: null };
  check(!planAttack(s, cmd(), order).reasons.some((r) => r.includes('Prickly')), 'Haig lets them');
});

test('Haig: +1 attack a month from 1916, −1 Manpower in January–April 1918', () => {
  check(withCards(commandGame('1916-02')).gbr.attacks === 4, 'GBR 3 + 1 in 1916');
  check(withCards(commandGame('1915-11')).gbr.attacks === 3, 'Sir John French: 3');
  const s = commandGame('1918-02');
  check(withCards(s).gbr.rp === 2 && manpower(s, cmd(), 'gbr') === 2, 'GBR 3 − 1 in Feb 1918');
  check(withCards(commandGame('1918-05')).gbr.rp === 3, 'back to 3 in May 1918');
});

test('Falkenhayn: at most 2 German rail moves; French steps lost defending Verdun cost extra Will', () => {
  check(withCards(commandGame('1915-06')).ger.rail === 2, 'rail 3 → 2');
  const s = commandGame('1916-03');
  s.lostDefending = { 'l11-e1': { fra: 9 } };
  const will = s.will.fra;
  s.attacks = [{ side: 'entente', nations: ['fra'], month: '1916-03' }];   // (so Joffre's flaw doesn't count)
  cardWill(s, cmd());
  check(s.will.fra === will - 2, `9 steps → −2: ${s.will.fra}`);
  check(withCards(commandGame('1916-10')).ger.rail === 3, 'Hindenburg & Ludendorff: 3 rail moves again');
});

test('Hindenburg & Ludendorff: +1 Manpower; −3 Will in Mar–Jul 1918 months with no German attack', () => {
  const s = commandGame('1917-02');
  check(withCards(s).ger.rp === 3 && manpower(s, cmd(), 'ger') === 3, 'GER 2 + 1 in 1917');
  const t = commandGame('1918-04');
  const will = t.will.ger;
  cardWill(t, cmd());
  check(t.will.ger === will - 3, 'no attack in April 1918');
  const u = commandGame('1918-08');
  cardWill(u, cmd());
  check(u.will.ger === will, 'not in August');
});

test('Nivelle: +1 Industry; his +2 columns once, chosen on one attack', () => {
  const d = cmd(true);
  const s = commandGame('1917-02', 'both', d);
  check(s.commanders.fra.card === 'nivelle', s.commanders.fra.card);
  check(industryParts(s, d, 'fra').commander === 1, JSON.stringify(industryParts(s, d, 'fra')));
  s.phase = phaseIndex('entente-attack');
  s.resources.fra.attacks = 4; s.resources.fra.munitions = 2;    // 1 IP per attack, no barrage
  const target = 'l09-g1';
  const from = data.map.boxes.find((b) => b.id === target).neighbours.find((n) => s.boxes[n].owner === 'entente');
  for (const u of unitsIn(s, from)) u.box = 'l09-e3';
  place(s, 'fra-01', from, { steps: 4, attacked: false });
  const plain = planAttack(s, d, { target, units: ['fra-01'] });
  const niv = planAttack(s, d, { target, units: ['fra-01'], cardShift: true });
  const total = (p) => p.shifts.reduce((t, x) => t + x.value, 0);
  check(shiftOf(niv, 'The Nivelle Method') === 2 && total(niv) === total(plain) + 2, niv.shifts.map((x) => x.label).join());
  check(!shiftOf(plain, 'The Nivelle Method'), 'only when chosen');
  check(onceShift(s, d, 'fra').value === 2, 'available');
  // queued twice: the second is refused (once only)
  const q = queueCheck(s, d, [{ kind: 'attack', target, units: ['fra-01'], cardShift: true },
    { kind: 'attack', target: 'l09-g1', units: ['fra-01'], cardShift: true }]);
  check(q.checks[0].ok && !q.checks[1].ok, 'the second use is refused');
});

test('Nivelle: if his +2 attack fails, the French mutinies start at once (and only once)', () => {
  const d = cmd();
  const s = commandGame('1917-03', 'both', d);
  s.phase = phaseIndex('entente-attack');
  // a hopeless attack: 4 steps against a dug-in box of 8
  const target = 'l09-g1';
  const from = data.map.boxes.find((b) => b.id === target).neighbours.find((n) => s.boxes[n].owner === 'entente');
  for (const u of unitsIn(s, from)) u.box = 'l09-e3';
  for (const u of unitsIn(s, target)) u.box = 'l09-g3';
  place(s, 'fra-01', from, { steps: 4 });
  place(s, 'ger-01', target, { steps: 4 }); place(s, 'ger-02', target, { steps: 4 });
  s.boxes[target].trench = 3;
  const order = { target, units: ['fra-01'], cardShift: true };
  check(oddsPreview(s, d, order).pTake === 0, 'cannot be taken');
  const out = resolveAttack(s, d, order);
  check(out.result.mutiny === true && out.state.mutinies.fra && out.state.cannotAttack.fra, 'mutinies started');
  check(out.state.commanders.fra.shiftUsed, 'used');
  check(!onceShift(out.state, d, 'fra'), 'gone');
  // without the shift, a failed attack starts nothing
  const plain = resolveAttack(s, d, { target, units: ['fra-01'] });
  check(!(plain.state.mutinies || {}).fra, 'no mutiny without the Nivelle Method');
});

test('Pétain: at most 1 attack a month; 1 Will per 3 French steps; mutinies last 2 turns, then +15', () => {
  const s = commandGame('1917-06');
  check(s.commanders.fra.card === 'petain', s.commanders.fra.card);
  check(withCards(s).fra.attacks === 1, 'at most 1 attack a month');
  const t = commandGame('1917-06');
  t.phase = phaseIndex('will');
  const will = t.will.fra;
  t.lostThisTurn.fra = 6;
  t.attacks = [{ side: 'entente', nations: ['fra'], month: '1917-06' }];
  willPhase(t, cmd());
  check(t.will.fra === will - 2, `6 steps → −2 (not −3): ${t.will.fra}`);
  // mutinies under Pétain: 2 turns, then +15
  const m = commandGame('1917-06');
  m.will.fra = 30;
  willPhase(m, cmd());
  check(m.mutinies.fra && m.mutinies.fra.left === 2, JSON.stringify(m.mutinies));
  const w0 = m.will.fra;
  m.turn += 1; m.lostThisTurn = {}; willPhase(m, cmd());
  check(m.cannotAttack.fra, 'still mutinying after 1 turn');
  m.turn += 1; willPhase(m, cmd());
  check(!m.cannotAttack.fra && m.will.fra === w0 + 15, `over after 2 turns, +15: ${m.will.fra - w0}`);
  // without Pétain: 3 turns and +10
  const j = commandGame('1915-12');
  j.will.fra = 30;
  willPhase(j, cmd());
  for (let i = 0; i < 2; i++) { j.turn += 1; willPhase(j, cmd()); }
  check(j.cannotAttack.fra, 'Joffre: still mutinying after 2 turns');
});

test('Foch: from April 1918, coalition attacks cost 1 IP, not 2; France and Britain +1 rail move', () => {
  const s = commandGame('1918-04');
  check(s.commanders.entente && s.commanders.entente.card === 'foch', 'Foch arrives');
  const r = withCards(s);
  check(r.fra.rail === 3 && r.gbr.rail === 2, `rail ${r.fra.rail} / ${r.gbr.rail}`);
  s.phase = phaseIndex('entente-attack');
  const plan = planAttack(s, cmd(), coalition(s, 'gbr-01', 'fra-01'));
  check(plan.ipCost === 1, `coalition costs ${plan.ipCost}`);
  const before = commandGame('1918-03');
  before.phase = phaseIndex('entente-attack');
  check(planAttack(before, cmd(), coalition(before, 'gbr-01', 'fra-01')).ipCost === 2, 'March 1918: 2 IP');
});

test('Pershing: US units are Green for 2 turns; no US coalition attacks until September 1918', () => {
  const d = cmd();
  const s = commandGame('1918-05', 'both', d);
  check(s.commanders.usa.card === 'pershing', 'Pershing arrives with the USA');
  s.phase = phaseIndex('events');
  s.usaEntry = '1917-04';
  runEvents(s, d);
  const us = s.units.filter((u) => u.nation === 'usa');
  check(us.length && us.every((u) => u.greenUntil === '1918-07'), us.map((u) => u.greenUntil).join());
  check(!sackReason(s, d, 'usa') || sackReason(s, d, 'usa').includes('can\'t be sacked'), 'Pershing can\'t be sacked');
  const plan = (month) => {
    const t = commandGame(month, 'both', d);
    t.phase = phaseIndex('entente-attack');
    t.units.push({ id: 'usa-x', nation: 'usa', type: 'us-infantry', box: 'l10-e3', steps: 5, quality: 'regular' });
    return planAttack(t, d, coalition(t, 'usa-x', 'fra-01', 'l10-e1'));
  };
  check(plan('1918-08').reasons.some((r) => r.includes('No amalgamation')), 'August 1918: not allowed');
  check(!plan('1918-09').reasons.some((r) => r.includes('No amalgamation')), 'September 1918: allowed');
});

test('choices: "Replace Sir John French with Haig?" waits for the player; accepting carries on the turn', () => {
  const d = cmd();
  let s = beginGame(newGame(data.scenario, 7, d, { player: 'both' }), d);
  for (let i = 0; i < 200 && !s.pendingCommander; i++) s = endPhase(s, d);
  check(currentMonth(s) === '1915-12' && s.pendingCommander[0].key === 'gbr', `${currentMonth(s)} ${JSON.stringify(s.pendingCommander)}`);
  check(s.pendingCommander[0].offers.join() === 'haig', 'Haig offered');
  check(endPhase(s, d) === s, 'End Phase waits for the answer');
  const next = answerCommander(s, d, 'gbr', 'haig');
  check(next.commanders.gbr.card === 'haig' && next.commanders.gbr.since === next.turn, 'Haig appointed');
  check(!next.pendingCommander && phaseOf(next, d).id === 'germany-move', phaseOf(next, d).id);
  check(next.resources.gbr.attacks === 3, `Haig's extra attack only from 1916: ${next.resources.gbr.attacks}`);
  check(s.commanders.gbr.card === 'french', 'the old state is unchanged');
});

test('choices: keeping the old commander costs 3 Will, and the question returns every 3 turns', () => {
  const d = cmd();
  const s = commandGame('1915-12');
  s.commanders.gbr = { card: 'french', since: 1, askAt: null };
  commandersPhase(s, d);
  check(s.pendingCommander && s.pendingCommander[0].key === 'gbr', 'asked');
  const will = s.will.gbr;
  const kept = answerCommander(s, d, 'gbr', 'keep');
  check(kept.will.gbr === will - 3 && kept.commanders.gbr.card === 'french', `${kept.will.gbr}`);
  check(kept.commanders.gbr.askAt === kept.turn + 3, 'asked again in 3 turns');
  const later = copyOf(kept);
  later.turn += 1;
  check(!questionDue(later, d, 'gbr'), 'not next month');
  later.turn += 2;
  check(questionDue(later, d, 'gbr'), '3 turns later');
});

test('choices: Nivelle or Pétain in December 1916; skip Nivelle and Pétain is offered in May 1917', () => {
  const d = cmd();
  const s = commandGame('1916-12');
  s.commanders.fra = { card: 'joffre', since: 1, askAt: null };
  check(successors(s, d, 'fra').join() === 'nivelle,petain', successors(s, d, 'fra').join());
  check(successors(commandGame('1916-06'), d, 'fra').length === 0, 'neither before December 1916');
  commandersPhase(s, d);
  const ask = s.pendingCommander.find((a) => a.key === 'fra');
  check(ask && ask.offers.join() === 'nivelle,petain', JSON.stringify(s.pendingCommander));
  const kept = answerCommander(s, d, 'fra', 'keep');
  const may = copyOf(kept);
  may.turn = turnOf('1917-05');            // before the 3 turns are up from March, Pétain's own date
  may.commanders.fra.askAt = turnOf('1917-06');
  check(questionDue(may, d, 'fra') && successors(may, d, 'fra').join() === 'petain', 'May 1917: Pétain only (Nivelle\'s dates are over)');
  const p = answerCommander(s, d, 'fra', 'petain');
  check(p.commanders.fra.card === 'petain', 'Pétain instead of Nivelle');
});

test('choices: the computer follows history', () => {
  const d = cmd();
  const s = commandGame('1916-12', 'germany');
  s.commanders.fra = { card: 'joffre', since: 1, askAt: null };
  s.commanders.ger = { card: 'hindenburg-ludendorff', since: 22, askAt: null };
  commandersPhase(s, d);
  check(!s.pendingCommander && s.commanders.fra.card === 'nivelle', 'Nivelle in December 1916');
  check(unseenCardNews(s).some((x) => x.card === 'nivelle' && x.replaced === 'joffre'), 'the card arrives full screen');
  s.turn = turnOf('1917-05');
  commandersPhase(s, d);
  check(s.commanders.fra.card === 'petain', 'Pétain in May 1917');
});

test('sacking: −5 Will, never in the first 3 turns, never Foch or Pershing, only with a successor', () => {
  const d = cmd();
  const s = commandGame('1915-02');
  s.phase = phaseIndex('germany-move');
  for (const c of Object.values(s.commanders)) c.since = 1;
  check(sackReason(s, d, 'ger') && sackReason(s, d, 'ger').includes('first 3'), sackReason(s, d, 'ger'));
  s.turn = 4;
  check(sackReason(s, d, 'fra') && sackReason(s, d, 'fra').includes('No successor'), 'Joffre: Nivelle not yet available');
  check(sackReason(s, d, 'ger') === null, sackReason(s, d, 'ger'));
  const will = s.will.ger;
  const next = sackCommander(s, d, 'ger', 'hindenburg-ludendorff');
  check(next.will.ger === will - 5 && next.commanders.ger.card === 'hindenburg-ludendorff' && next.commanders.ger.since === 4, 'sacked');
  check(sackReason(next, d, 'ger') !== null, 'no one left after H&L');
  const f = commandGame('1918-06');
  f.phase = phaseIndex('entente-move');
  check(sackReason(f, d, 'entente').includes('can\'t be sacked'), 'Foch');
  const ai = commandGame('1915-06', 'entente');
  ai.phase = phaseIndex('germany-move');
  check(sackReason(ai, d, 'ger').includes('computer'), 'not the computer\'s commander');
});

test('choices: answering an event question carries the turn on through the War Office budget', () => {
  const d = { ...cmd(true) };
  let s = beginGame(newGame(data.scenario, 3, d, { player: 'germany', level: 'regular' }), d);
  for (let i = 0; i < 400 && !s.pendingChoice; i++) {
    s = s.pendingCommander ? answerCommander(s, d, s.pendingCommander[0].key, s.pendingCommander[0].offers[0]) : endPhase(s, d);
  }
  check(currentMonth(s) === '1917-02', currentMonth(s));
  const option = pendingChoice(s, d).options[0].id;
  const next = answerEvent(s, d, option);
  check(next.budget.ger.month === '1917-02', `this month's budget was spent: ${JSON.stringify(next.budget.ger)}`);
  check(phaseOf(next, d).id === 'germany-move', phaseOf(next, d).id);
});

test('saves: a version 6 save gets the Commanders phase and the historical cards', () => {
  const d = cmd();
  const v6 = copyOf(started());
  v6.version = 6; delete v6.commanders; delete v6.cardNews;
  v6.turn = turnOf('1917-02');
  v6.phase = 2;                            // the German move in the old list of phases
  const up = migrateState(v6, data.scenario, d);
  check(up.version === STATE_VERSION && up.phase === 3 && phaseOf(up, d).id === 'germany-move', `phase ${up.phase}`);
  check(up.commanders.fra.card === 'nivelle' && up.commanders.ger.card === 'hindenburg-ludendorff', JSON.stringify(up.commanders));
});

test('computer: uses the Nivelle Method in April 1917 (as tools/wfsim.py), never before', () => {
  const d = cmd();
  const s = commandGame('1917-03', 'germany', d);
  s.phase = phaseIndex('entente-attack');
  s.resources = withCards(s, d);
  aiAttack(s, d, 'entente');
  check(onceShift(s, d, 'fra'), 'kept in March');
  const a = commandGame('1917-04', 'germany', d);
  a.phase = phaseIndex('entente-attack');
  a.resources = withCards(a, d);
  aiAttack(a, d, 'entente');
  const french = (a.attacks || []).some((x) => x.nations.includes('fra'));
  check(!french || a.commanders.fra.shiftUsed, 'used on a French attack in April');
});

// ---------------------------------------------------------------- Milestone 13: the newspaper
// The data bundle with the newspaper files.
const paperData = () => ({ ...bundle(), commanders: data.commanders, headlines: data.headlines, quotes: data.quotes, news: data.news });
// A month's digest (newspaper.js monthDigest) made by hand.
const digestOf = (extra = {}) => ({ month: '1916-06', turn: 19, battles: [], telegrams: new Set(), events: new Set(), commanders: [],
  over: false, result: null, ...extra });
const headlineOf = (extra, reader = 'entente', state = started()) => chooseHeadline(digestOf(extra), state, paperData(), reader);

test('newspaper: the date is the last day of the month, with its weekday', () => {
  check(paperDate('1915-09') === 'Thursday, 30 September 1915', paperDate('1915-09'));
  check(paperDate('1914-12') === 'Thursday, 31 December 1914', paperDate('1914-12'));
  check(paperDate('1918-11') === 'Saturday, 30 November 1918', paperDate('1918-11'));
});

test('newspaper: the headline is the highest-priority thing that happened (RULES.md §17)', () => {
  check(headlineOf({}).type === 'quiet', 'nothing happened: quiet');
  // the biggest battle: who held whom
  const battle = (box, side, steps, taken = false) => ({ box, side, stepsLost: steps, taken, attackerLost: steps });
  let h = headlineOf({ battles: [battle('l06-e1', 'germany', 3), battle('l11-e1', 'germany', 8)] });
  check(h.type === 'biggest-battle' && h.variant === 'we-held' && h.values.box === 'Verdun', 'the biggest battle: ' + JSON.stringify(h));
  h = headlineOf({ battles: [battle('l11-e1', 'germany', 8)] }, 'germany');
  check(h.variant === 'we-were-held', 'from Germany\'s paper the failed attack is spun: ' + h.variant);
  // a territory taken beats a bigger battle; a named one beats both, the biggest VP first
  h = headlineOf({ battles: [battle('l11-e1', 'germany', 12), battle('l06-g1', 'entente', 3, true)] });
  check(h.type === 'box-captured' && h.variant === 'ours', JSON.stringify(h));
  h = headlineOf({ battles: [battle('l06-g1', 'entente', 3, true), battle('l09-e2', 'germany', 2, true), battle('l07-e3', 'germany', 2, true)] });
  check(h.type === 'named-box-captured' && h.variant === 'theirs' && h.values.box === 'Paris', 'Paris (15 VP) before Reims: ' + JSON.stringify(h));
  // the big events, from their telegrams and events (data/headlines.json triggers)
  check(headlineOf({ telegrams: new Set(['usa-entry']) }).variant === 'us-entry-ours', 'the Americans, from the Entente');
  check(headlineOf({ telegrams: new Set(['usa-entry']) }, 'germany').variant === 'us-entry-theirs', 'the Americans, from Germany');
  check(headlineOf({ telegrams: new Set(['mutiny-start']) }).variant === 'mutiny-ours', 'our own mutiny');
  check(headlineOf({ events: new Set(['russia']) }, 'germany').variant === 'russia-leaves-ours', 'Russia, from Germany');
  h = headlineOf({ commanders: [{ key: 'fra', card: 'petain', replaced: 'nivelle', how: 'chosen' }] });
  check(h.type === 'big-event' && h.variant === 'new-commander' && h.values.old === 'Nivelle' && h.values.new === 'Pétain', JSON.stringify(h));
  check(headlineOf({ telegrams: new Set(['usa-entry']), battles: [battle('l06-g1', 'entente', 3, true)] }).type === 'big-event', 'a big event beats a plain capture');
});

test('newspaper: the end of the war has its own headlines', () => {
  const over = (result) => ({ over: true, result });
  check(headlineOf(over({ winner: 'germany', how: 'owns' })).variant === 'paris-falls-theirs', 'Paris falls, Entente paper');
  check(headlineOf(over({ winner: 'germany', how: 'owns' }), 'germany').variant === 'paris-falls-ours', 'Paris falls, German paper');
  check(headlineOf(over({ winner: 'entente', how: 'will-zero', nation: 'ger' })).variant === 'enemy-collapse', 'Germany collapses');
  check(headlineOf(over({ winner: 'entente', how: 'will-zero', nation: 'ger' }), 'germany').variant === 'our-collapse', 'from Berlin');
  check(headlineOf(over({ winner: 'draw', how: 'armistice' })).variant === 'stalemate', 'a stalemate peace');
  check(headlineOf(over({ winner: 'entente', how: 'armistice' })).variant === 'armistice-won', 'won');
  check(headlineOf(over({ winner: 'entente', how: 'armistice' }), 'germany').variant === 'armistice-lost', 'lost');
  const f = fillHeadline({ head: '{box} TAKEN!', deck: '{side} drive forward' }, { box: 'Amiens', side: 'the Allies' });
  check(f.head === 'AMIENS TAKEN!' && f.deck === 'The Allies drive forward', JSON.stringify(f));
  for (const t of data.headlines.types) for (const v of Object.keys(t.variants)) check(v, t.id);
  for (const c of data.headlines.censored) {
    const [type, variant] = c.split(':');
    check(data.headlines.types.find((t) => t.id === type).variants[variant], 'censored entry exists: ' + c);
  }
});

test('newspaper: the Butcher\'s Bill maths (RULES.md §16: 85,000 a step, to the nearest 1,000)', () => {
  const s = copyOf(started());
  s.lostThisTurn = { fra: 2, ger: 1, gbr: 0, bel: 1 };
  const b = monthBill(s, paperData(), 'entente');
  check(b.total === 4 * 85000 && b.ours === 3 * 85000 && b.theirs === 85000, JSON.stringify(b));
  check(b.nations[0].id === 'fra' && b.nations[0].casualties === 170000 && !b.nations.some((n) => n.id === 'gbr'), 'biggest first, none for 0');
  s.lossesTotal = { fra: 10, ger: 6 };
  check(totalCasualties(s, paperData()) === (10 + 6 + 4) * 85000, 'the running total: earlier months + this one');
  check(casualties(paperData(), 3).killed === 51000, 'killed: 1 in 5 of 255,000');
});

test('newspaper: Real Voices triggers (data/quotes.json), each understood', () => {
  for (const q of data.quotes.quotes) check(knownTrigger(q.trigger), 'unknown trigger ' + q.trigger);
  const s = copyOf(started());
  const ctx = (extra = {}, more = {}) => ({ digest: digestOf(extra), state: s, data: paperData(), type: 'biggest-battle', total: 0, ...more });
  const fight = (box, side, month, extra = {}) => ({ box, side, month, stepsLost: 3, taken: false, attackerLost: 1, ...extra });
  check(quoteFires('game_start', ctx({ turn: 1 })) && !quoteFires('game_start', ctx()), 'game start');
  check(quoteFires('month:1916-06', ctx()) && !quoteFires('month:1916-07', ctx()), 'a month');
  check(quoteFires('quiet_month', ctx({}, { type: 'quiet' })) && !quoteFires('quiet_month', ctx()), 'a quiet month');
  const flanders = 'first_attack_in_lanes:1-3_from:1915-05';
  check(quoteFires(flanders, ctx({ month: '1915-06', battles: [fight('l02-e1', 'germany', '1915-06')] })), 'Flanders attack in June 1915');
  check(!quoteFires(flanders, ctx({ month: '1915-04', battles: [fight('l02-e1', 'germany', '1915-04')] })), 'not before May 1915');
  check(!quoteFires(flanders, ctx({ month: '1915-06', battles: [fight('l06-e1', 'germany', '1915-06')] })), 'not on the Somme');
  check(quoteFires('verdun_attacked_in:1916', ctx({ battles: [fight('l11-e1', 'germany', '1916-06')] })), 'Verdun attacked in 1916');
  check(!quoteFires('verdun_attacked_in:1916', ctx({ month: '1917-06', battles: [fight('l11-e1', 'germany', '1917-06')] })), 'not 1917');
  s.battles = [1, 2, 3].map(() => fight('l11-e1', 'germany', '1916-06'));
  check(quoteFires('verdun_holds_after_3_attacks', ctx({ battles: s.battles })), 'Verdun holds after 3 attacks');
  const lost = copyOf(s); lost.boxes['l11-e1'].owner = 'germany';
  check(!quoteFires('verdun_holds_after_3_attacks', { ...ctx({ battles: s.battles }), state: lost }), 'not once it fell');
  check(quoteFires('failed_attack_with_4plus_steps_lost', ctx({ battles: [fight('l06-g1', 'entente', '1916-06', { attackerLost: 4 })] })), 'a bloody failure');
  check(!quoteFires('failed_attack_with_4plus_steps_lost', ctx({ battles: [fight('l06-g1', 'entente', '1916-06', { attackerLost: 4, taken: true })] })), 'not if it worked');
  check(quoteFires('attack_in_mud', ctx({ month: '1917-10', battles: [fight('l02-g1', 'entente', '1917-10')] })), 'Passchendaele mud in October');
  check(!quoteFires('attack_in_mud', ctx({ month: '1917-06', battles: [fight('l02-g1', 'entente', '1917-06')] })), 'no mud in June');
  check(quoteFires('butchers_bill_total:5000000', ctx({}, { total: 5000000 })) && !quoteFires('butchers_bill_total:5000000', ctx({}, { total: 4999000 })), '5 million');
  const drive = 'ger_takes_box_in_lanes:1-6_in:1918';
  check(quoteFires(drive, ctx({ month: '1918-04', battles: [fight('l04-e1', 'germany', '1918-04', { taken: true })] })), 'the 1918 drive');
  check(!quoteFires(drive, ctx({ month: '1918-04', battles: [fight('l10-e1', 'germany', '1918-04', { taken: true })] })), 'not in lane 10');
  const usa = copyOf(s); usa.usaEntry = '1916-06';
  check(quoteFires('usa_declares_war', { ...ctx(), state: usa }) && !quoteFires('usa_declares_war', ctx()), 'the USA declares war');
  check(!quoteFires('first_unit_destroyed', ctx()), 'no unit destroyed yet');
});

test('newspaper: a paper each month for the player, each quote once, the last 12 kept', () => {
  let s = beginGame(newGame(data.scenario, 6, paperData(), { player: 'entente', level: 'regular' }), paperData());
  check(!(s.papers || []).length, 'no paper before the first month ends');
  const turn = s.turn;
  for (let i = 0; i < 20 && s.turn === turn; i++) s = endPhase(s, paperData());
  const first = s.papers[0];
  check(first && first.month === '1914-12' && first.side === 'entente' && first.date === 'Thursday, 31 December 1914', JSON.stringify(first));
  check(first.quotes.join() === 'grey-lamps' && first.head && first.cables.length >= 2 && first.cables.length <= 3, 'Grey, a headline, 2–3 cables');
  check(unreadPapers(s).length === 1 && unreadPapers(markPaperRead(s, first.n)).length === 0, 'unread until put down');
  for (let i = 0; i < 400 && currentMonth(s) < '1916-03' && !s.over; i++) {
    if (s.pendingCommander) s = answerCommander(s, paperData(), s.pendingCommander[0].key, s.pendingCommander[0].offers[0]);
    else s = s.pendingChoice ? chooseOption(s, paperData(), pendingChoice(s, paperData()).aiChoice) : endPhase(s, paperData());
  }
  check(s.papers.length === 12 && s.papers[11].month === '1916-02' && s.papersPrinted === 15, `${s.papers.length} kept, ${s.papersPrinted} printed, ${currentMonth(s)} ${s.over ? s.result.how : ''}`);
  check(new Set(s.quotesUsed).size === s.quotesUsed.length, 'no quote twice');
  check(!s.papers.some((p, i) => i && p.head === s.papers[i - 1].head), 'never the same headline two months running');
  const ai = beginGame(newGame(data.scenario, 5, paperData(), { player: 'both' }), paperData());
  ai.controllers = { entente: 'ai', germany: 'ai' };
  check(printPaper(ai, paperData()) === null, 'no paper when the computer plays both sides');
});

test('newspaper: when the war ends, a last paper and the report card', () => {
  let s = beginGame(newGame(data.scenario, 5, paperData(), { player: 'entente', level: 'regular' }), paperData());
  s = copyOf(s); s.will.ger = 1; s.lostThisTurn.ger = 6;     // 6 steps: Germany's Will reaches 0
  for (let i = 0; i < 20 && !s.over; i++) s = endPhase(s, paperData());
  check(s.over && s.result.winner === 'entente' && s.result.how === 'will-zero', JSON.stringify(s.result));
  const last = s.papers[s.papers.length - 1];
  check(last.final && last.type === 'game-over' && last.variant === 'enemy-collapse' && /GERMANY|COLLAPSE/.test(last.head), JSON.stringify(last));
  const r = reportCard(s, paperData());
  check(r.stamp === 'ARMISTICE' && r.outcome === 'won' && r.early, r.stamp);
  check(r.bill.real === 7500000 + 7900000 + 3900000 + 450000 && /fewer than history/.test(r.bill.sentence), r.bill.sentence);
  check(r.will.find((w) => w.id === 'ger').end === 0 && /abdicated/.test(r.will.find((w) => w.id === 'ger').history), 'Will against history');
  const lost = copyOf(s); lost.controllers = { entente: 'ai', germany: 'human' };
  check(stampFor(lost).stamp === 'DEFEAT', 'from Germany: DEFEAT');
  const draw = copyOf(s); draw.result = { winner: 'draw' };
  check(stampFor(draw).stamp === 'PEACE NEGOTIATED', 'a draw');
});

test('rng: a seed from the address (?seed=) is a whole number from 1 to 2147483646', () => {
  check(parseSeed('1914') === 1914 && parseSeed(' 7 ') === 7 && parseSeed('2147483646') === 2147483646, 'whole numbers');
  for (const bad of ['', '0', '-5', '3.5', 'abc', '2147483647', '99999999999', null, undefined]) {
    check(parseSeed(bad) === null, 'refused: ' + bad);
  }
});

test('newspaper: the final headline always says the result, spun for each paper', () => {
  // every way the war can end × both papers: an Entente win reads GERMANY YIELDS/ACCEPTS,
  // a German win PEACE ON GERMAN TERMS, a draw AN UNEASY PEACE — every version of it
  const s = copyOf(started());
  const nationOf = (side) => data.nations.nations.find((n) => n.side === side).id;
  const ends = [
    { winner: 'entente', how: 'score' }, { winner: 'germany', how: 'score' }, { winner: 'draw', how: 'score' },
    { winner: 'germany', how: 'owns' },
    { winner: 'entente', how: 'will-zero', nation: nationOf('germany') },
    { winner: 'germany', how: 'will-zero', nation: nationOf('entente') },
  ];
  const want = { entente: /GERMANY (YIELDS|ACCEPTS)/, germany: /GERMAN TERMS/, draw: /UNEASY PEACE/ };
  const type = data.headlines.types.find((t) => t.id === 'game-over');
  for (const result of ends) {
    for (const reader of ['entente', 'germany']) {
      const pick = chooseHeadline({ ...digestOf(), over: true, result }, s, paperData(), reader);
      for (const t of templatesFor(type, pick.variant, reader)) {
        const { head } = fillHeadline(t, pick.values);
        check(want[result.winner].test(head), `${result.winner} by ${result.how}, ${reader} paper: ${head}`);
      }
    }
  }
  // other types still use the shared versions
  const quiet = data.headlines.types.find((t) => t.id === 'quiet');
  check(templatesFor(quiet, 'any', 'germany') === quiet.variants.any, 'no bySide: the shared variants');
});

test('newspaper: "The war so far" is withheld when your own losses are', () => {
  const s = copyOf(started());
  s.controllers = { entente: 'human', germany: 'ai' };
  s.lostThisTurn = { fra: 2, ger: 1 };
  const p = printPaper(s, paperData());
  check(p.bill.ours > 0 && p.totalWithheld === true, 'own losses this month: withheld');
  const t = copyOf(started());
  t.controllers = { entente: 'human', germany: 'ai' };
  t.lostThisTurn = { ger: 2 }; t.lossesTotal = { fra: 5 };
  const q = printPaper(t, paperData());
  check(q.bill.ours === 0 && q.totalWithheld === false && q.total > 0, 'only enemy losses this month: shown');
});

test('report card: the Butcher\'s Bill and the cities against history', () => {
  const s = copyOf(started());
  s.lossesTotal = { ger: 10, fra: 4, bel: 2, gbr: 3 };
  const b = billAgainstHistory(s, paperData());
  const fra = b.rows.find((r) => r.id === 'fra');
  check(fra.yours === 6 * 85000 && /Belgium/.test(fra.name), 'Belgium counted with France: ' + JSON.stringify(fra));
  check(b.yours === 19 * 85000 && b.sentence === `Your war cost 1.6 million casualties, ${((b.real - b.yours) / 1e6).toFixed(1)} million fewer than history.`, b.sentence);
  s.lossesTotal = { ger: 120, fra: 110, gbr: 60, usa: 10 };
  check(/more than history/.test(billAgainstHistory(s, paperData()).sentence), 'more than history');
  const c = citiesAgainstHistory(started(), paperData());
  const row = (name) => c.rows.find((r) => r.name === name);
  check(row('Lille').yours === 'germany' && row('Lille').history === 'entente', 'Lille: German-held in 1914, retaken by 11 November 1918');
  check(row('Metz').history === 'germany' && row('Paris').history === 'entente' && row('Paris').vp === 15, 'Metz German, Paris French');
  check(c.rows[0].name === 'Paris' && c.same < c.total, 'biggest first; the 1914 line differs from 1918');
  check(willAgainstHistory(started(), paperData()).every((w) => w.history), 'a note for every nation at war');
});

// ---------------------------------------------------------------- V2.0: playtest tools
// Field notes (js/notes.js) and the turn timer (js/engine/timer.js), V2-PLAN.md §3.1.
const MIN = 60 * 1000;
// A one-player game (Germany on Recruit) at the start of its first orders phase.
const playtestGame = () => beginGame(newGame(data.scenario, 11, bundle(), { player: 'germany', level: 'recruit' }), bundle());

test('turn timer: gaps between taps add up per month; a gap over 5 minutes is ignored', () => {
  let s = playtestGame();
  check(JSON.stringify(s.playTime) === '{}' && playPace(s).average === null, 'a new war has no time yet');
  s = addPlayTime(s, null, 1000);                  // the first tap: nothing to add
  check(JSON.stringify(s.playTime) === '{}', 'first tap adds nothing');
  s = addPlayTime(s, 0, 2 * MIN);                  // 2 minutes
  s = addPlayTime(s, 2 * MIN, 3 * MIN);            // +1 minute
  const before = s;
  s = addPlayTime(s, 3 * MIN, 3 * MIN + IDLE_MS + 1);   // put down for just over 5 minutes
  check(s === before, 'an idle gap changes nothing');
  s = addPlayTime(s, 10 * MIN, 10 * MIN + IDLE_MS);     // exactly 5 minutes still counts
  check(s.playTime['1914-12'] === 8 * MIN, JSON.stringify(s.playTime));
  check(addPlayTime(s, 5 * MIN, 4 * MIN) === s, 'time running backwards adds nothing');
  // the next month gets its own count
  const next = { ...s, turn: 2 };
  const t = addPlayTime(next, 0, MIN);
  check(t.playTime['1915-01'] === MIN && t.playTime['1914-12'] === 8 * MIN, JSON.stringify(t.playTime));
  check(s.playTime['1915-01'] === undefined, 'the old state is unchanged');
  const p = playPace(t);
  check(p.months === 2 && p.minutes === 9 && p.average === 4.5, JSON.stringify(p));
  check(paceText(t) === '4.5 minutes per month on average (2 months timed)', paceText(t));
  check(addPlayTime({ ...t, over: true }, 0, MIN).playTime['1915-01'] === MIN, 'nothing timed once the war is over');
});

test('turn timer: kept in the save, shown on the report card; old saves start with none', () => {
  const s = addPlayTime(playtestGame(), 0, 3 * MIN);
  const back = readSave(saveText(s), data.scenario, bundle());
  check(back.ok && back.state.playTime['1914-12'] === 3 * MIN, 'saved and loaded');
  const old = copyOf(s); old.version = 10; delete old.playTime;
  const up = migrateState(old, data.scenario, bundle());
  check(up.version === STATE_VERSION && JSON.stringify(up.playTime) === '{}' && checkState(up, bundle()).length === 0, 'old save upgraded');
  const r = reportCard({ ...s, over: true, result: { winner: 'germany', reason: 'test' } }, paperData());
  check(r.pace.average === 3 && r.pace.months === 1 && /3 minutes per month/.test(r.pace.text), JSON.stringify(r.pace));
});

test('field notes: kept on the phone, tagged, edited and deleted; broken storage reads as none', () => {
  const store = fakeStore();
  check(readNotes(store).length === 0, 'none yet');
  const s = playtestGame();
  const tag = noteTag(s, bundle(), '12.0');
  check(tag.version === '12.0' && tag.side === 'Germany' && tag.level === 'Recruit' && tag.month === '1914-12' &&
    tag.phase === 'German turn', JSON.stringify(tag));
  check(noteTag(started(), bundle(), '12.0').side === 'Two players' && noteTag(started(), bundle(), '12.0').level === '—', 'two players');
  let notes = addNote([], '  The budget page is confusing  ', tag, '2026-12-05T10:00:00.000Z');
  notes = addNote(notes, '   ', tag, 'x');                       // blank: nothing added
  notes = addNote(notes, 'Good barrage sound', tag, '2026-12-05T10:05:00.000Z');
  check(notes.length === 2 && notes[0].id === 1 && notes[1].id === 2 && notes[0].text === 'The budget page is confusing', JSON.stringify(notes));
  check(notes[0].side === 'Germany' && notes[0].at === '2026-12-05T10:00:00.000Z', 'tag and time kept');
  check(writeNotes(store, notes) && JSON.parse(store.raw[NOTES_KEY]).length === 2, 'written');
  check(JSON.stringify(readNotes(store)) === JSON.stringify(notes), 'read back');
  const edited = editNote(notes, 1, 'The budget page is clear now');
  check(edited[0].text === 'The budget page is clear now' && edited[0].month === '1914-12' && notes[0].text !== edited[0].text, 'edited (the old list unchanged)');
  check(editNote(notes, 2, '  ').length === 1, 'blanked = deleted');
  check(deleteNote(notes, 1).map((n) => n.id).join() === '2', 'deleted');
  check(addNote(deleteNote(notes, 1), 'again', tag, 'x').at(-1).id === 3, 'ids never repeat');
  check(noteWhen(notes[0]) === 'December 1914 · German turn', noteWhen(notes[0]));
  // broken or blocked storage never crashes
  check(readNotes({ getItem: () => 'not json' }).length === 0, 'bad JSON');
  check(readNotes({ getItem: () => '{"a":1}' }).length === 0, 'not a list');
  check(readNotes({ getItem: () => { throw new Error('blocked'); } }).length === 0, 'blocked');
  check(readNotes(null).length === 0 && writeNotes(null, notes) === false, 'no storage');
  check(writeNotes({ setItem: () => { throw new Error('full'); } }, notes) === false, 'full');
});

test('field notes: Copy for Claude gives one Markdown block with the settings, every note and a game summary', () => {
  let s = addPlayTime(playtestGame(), 0, 2 * MIN);
  const tag = noteTag(s, bundle(), '12.0');
  const notes = addNote(addNote([], 'Too many taps\nto rail', tag, 'a'), 'Loved the paper', tag, 'b');
  const text = claudeText(notes, s, paperData(), { version: '12.0', settings: { fast: true } });
  const g = gameSummary(s, paperData());
  check(g.month === 'December 1914' && g.will.find((w) => w.name === 'Germany').will === s.will.ger, JSON.stringify(g.will));
  check(g.units.length === 2 && g.units.every((u) => u.pieces > 0 && u.steps >= u.pieces), JSON.stringify(g.units));
  check(text.startsWith('## Western Front field notes'), 'a Markdown heading');
  for (const want of ['**Version:** 12.0', '**Game:** Germany, Recruit', 'fast mode on', 'sound on', 'auto budget on',
    '**Now:** December 1914 (month 1 of 48)', `Germany ${s.will.ger}`, '**Armistice Score:**', `Germany ${g.units[1].pieces} pieces`,
    '**Pace:** 2 minutes per month on average (1 month timed)', '### Notes (2)',
    '1. **December 1914 · ', '(Germany, Recruit, v12.0): Too many taps / to rail', '2. **December 1914']) {
    check(text.includes(want), `missing "${want}" in:\n${text}`);
  }
  check(!text.includes('Two players'), 'one player');
  check(claudeText([], null, paperData(), { version: '12.0' }).includes('no war in progress'), 'works with no game');
  check(claudeText([], s, paperData(), { version: '12.0' }).includes('No notes yet.'), 'no notes');
});

test('field notes: the bug bundle holds the notes, a loadable save and the version', () => {
  const s = endPhase(playtestGame(), bundle());
  const notes = addNote([], 'Stuck on the budget', noteTag(s, bundle(), '12.0'), 'a');
  const b = JSON.parse(JSON.stringify(bugBundle(notes, s, paperData(), { version: '12.0', settings: { fast: false },
    device: { userAgent: 'test', width: 390, height: 844 }, now: '2026-12-05T10:00:00.000Z' })));
  check(b.kind === BUNDLE_KIND && b.version === '12.0' && b.createdAt === '2026-12-05T10:00:00.000Z', 'stamped');
  check(b.notes.length === 1 && b.notes[0].text === 'Stuck on the budget' && b.device.width === 390, 'notes and phone');
  check(b.summary.startsWith('## Western Front field notes'), 'the Copy-for-Claude text too');
  const back = readSave(JSON.stringify(b.save), data.scenario, bundle());
  check(back.ok && JSON.stringify(back.state) === JSON.stringify(s), 'the save inside loads as the same game: ' + back.error);
  check(bundleName(s) === 'western-front-bug-1914-12.json' && bundleName(null) === 'western-front-bug-no-game.json', bundleName(s));
  check(bugBundle(notes, null, paperData(), { version: '12.0' }).save === null, 'no game: no save');
});

// ---------------------------------------------------------------- Heavy artillery (RULES.md §20)
// These tests switch the gun on in a copy of the data, so they hold whether or not
// data/unit-types.json has it "enabled".
function gunData(change = {}) {
  const d = eco();
  const types = data.unitTypes.types.map((t) => (t.id === 'heavy-artillery'
    ? { ...t, enabled: true, ...change, support: { ...t.support, ...(change.support || {}) } } : t));
  return { ...d, unitTypes: { ...data.unitTypes, types } };
}
const addGun = (s, id, nation, box) => {
  s.units.push({ id, nation, type: 'heavy-artillery', box, steps: 2, quality: 'regular', moved: false, railed: false, attacked: false });
  return s;
};
const gunPlan = (s, d, munitions = 0, extra = {}) => planAttack(s, d, { target: 'l06-e1', units: ['ger-06'], munitions, ...extra });

test('§20 Heavy artillery is switched on in the data (Version 12.5, DECISIONS.md question 13)', () => {
  check(gunType(data) !== null && data.unitTypes.types.find((t) => t.id === 'heavy-artillery').enabled === true, 'enabled: true');
});

test('§20 Heavy artillery: switched off ("enabled": false) it is not bought and adds nothing', () => {
  const d = gunData({ enabled: false });
  check(gunType(d) === null, 'no gun type');
  const s = addGun(trenchAttack('1916-06'), 'ger-g1', 'ger', 'l06-g1');
  check(shiftOf(gunPlan(s, d, 1), 'Heavy guns') === undefined, 'no support');
  check(!buyOptions(ecoAt('1916-06'), d, 'ger').some((o) => o.type === 'heavy-artillery'), 'not on the War Office list');
});

test('§20 support: +1 column next to the target, only with a barrage, once a month per gun', () => {
  const d = gunData();
  const s = addGun(trenchAttack('1916-06'), 'ger-g1', 'ger', 'l06-g1');
  check(shiftOf(gunPlan(s, d, 0), 'Heavy guns') === undefined, 'no barrage: no support');
  check(shiftOf(gunPlan(s, d, 1), 'Heavy guns') === 1, 'barrage 1: +1');
  check(idleSupport(s, d, 'germany', 'l06-e1', 0).need === 1, 'the slip says the guns are idle without a barrage');
  const far = addGun(trenchAttack('1916-06'), 'ger-g1', 'ger', 'l06-g3');
  check(shiftOf(gunPlan(far, d, 1), 'Heavy guns') === undefined, 'not next to the target: nothing');
  const out = resolveAttack(s, d, { target: 'l06-e1', units: ['ger-06'], munitions: 1 });
  check(unit(out.state, 'ger-g1').gunSupports === 1, 'used for the month');
  check(supportGun(out.state, d, 'germany', 'l06-e1') === null, 'no second support this month');
  // one bonus only, even with two guns next to the target
  const two = addGun(addGun(trenchAttack('1916-06'), 'ger-g1', 'ger', 'l06-g1'), 'ger-g2', 'ger', 'l05-g1');
  check(gunPlan(two, d, 1).shifts.filter((x) => x.kind === 'support').length === 1, 'one +1 per attack');
});

test('§20 support: outside the +2 trench-breaking limit, but still clamped to the table', () => {
  const d = gunData();
  const s = addGun(trenchAttack('1918-03', 'germany', (x) => {
    x.techs = ['flamethrowers']; x.techAt = { flamethrowers: '1918-02' };
    unit(x, 'ger-06').type = 'stormtroopers';
  }), 'ger-g1', 'ger', 'l06-g1');
  const p = gunPlan(s, d, 3);
  check(shiftOf(p, 'Trench-breaking limit') === -1 && shiftOf(p, 'Heavy guns') === 1, p.shifts.map((x) => `${x.label} ${x.value}`).join(', '));
  check(p.finalColumn <= d.combat.columns.length - 1, 'clamped');
  // at odds below 1:2 the guns can't make an attack allowed
  const weak = addGun(trenchAttack('1916-06'), 'ger-g1', 'ger', 'l06-g1');
  unit(weak, 'ger-06').steps = 1;
  check(!gunPlan(weak, d, 1).ok, 'still not allowed below 1:2');
});

test('§20 support: a nation may need a bigger barrage (support.minBarrage)', () => {
  const d = gunData({ support: { minBarrage: { default: 1, ger: 2 } } });
  check(minBarrage(d, 'ger') === 2 && minBarrage(d, 'fra') === 1, 'per nation');
  const s = addGun(trenchAttack('1916-06'), 'ger-g1', 'ger', 'l06-g1');
  check(shiftOf(gunPlan(s, d, 1), 'Heavy guns') === undefined, 'barrage 1 is not enough');
  check(shiftOf(gunPlan(s, d, 2), 'Heavy guns') === 1, 'barrage 2 is');
  check(idleSupport(s, d, 'germany', 'l06-e1', 1).need === 2, 'the slip asks for 2');
});

test('§20 defensive fire: −1 column for 1 munition from the defender, once a month per gun', () => {
  const d = gunData();
  let s = addGun(trenchAttack('1916-06'), 'fra-g1', 'fra', 'l06-e2');
  check(shiftOf(gunPlan(s, d, 0), 'Enemy guns') === -1, '−1 with munitions in the French stockpile');
  const out = resolveAttack(s, d, { target: 'l06-e1', units: ['ger-06'], munitions: 0 });
  check(out.state.resources.fra.munitions === s.resources.fra.munitions - 1, 'France pays 1 munition');
  check(unit(out.state, 'fra-g1').gunDefends === 1, 'fired for the month');
  s = addGun(trenchAttack('1916-06'), 'fra-g1', 'fra', 'l06-e2');
  s.resources.fra.munitions = 0;
  check(shiftOf(gunPlan(s, d, 0), 'Enemy guns') === undefined, 'no munitions: no defensive fire');
});

test('§20 a gun has no combat strength: it can’t attack, isn’t counted, and doesn’t count for stacking', () => {
  const d = gunData();
  const s = addGun(trenchAttack('1916-06'), 'ger-g1', 'ger', 'l06-g1');
  check(!planAttack(s, d, { target: 'l06-e1', units: ['ger-g1'] }).ok, 'it can’t attack');
  check(!eligibleAttackers(s, d, 'l06-e1').includes('ger-g1'), 'not offered as an attacker');
  check(stackRoom(s, d, 'l06-g1') === stackRoom(trenchAttack('1916-06'), d, 'l06-g1'), 'no room taken from the other pieces');
  check(stackRoom(s, d, 'l06-g1', { type: 'heavy-artillery' }) === 0, 'but only one gun a territory');
});

test('§20 moving: road 1, rail as normal; left alone next to the enemy it falls back', () => {
  const d = gunData();
  let s = addGun(copyOf({ ...trenchAttack('1916-06'), phase: phaseIndex('germany-move') }), 'ger-g1', 'ger', 'l06-g2');
  const road = moveTargets(s, d, 'ger-g1');
  check(road.length && road.every((b) => boxById('l06-g2').neighbours.includes(b)), 'road: next door only: ' + road.join());
  check(railTargets(s, d, 'ger-g1').length > 0, 'it can go by rail');
  s = addGun(trenchAttack('1916-06'), 'ger-g1', 'ger', 'l05-g1');
  place(s, 'ger-05', 'l05-g2');
  const moves = gunsFallBack(s, d, 'germany');
  check(moves.length === 1 && unit(s, 'ger-g1').box !== 'l05-g1', 'alone at the front: falls back');
});

test('§20 retreat and capture: guns go with their defenders, or are taken (+1 Will to the captor)', () => {
  const d = gunData();
  // alone in an empty box that is attacked: taken
  let s = atWar('1915-04', 'entente');
  place(s, 'ger-05', 'l05-g2');
  addGun(s, 'ger-g1', 'ger', 'l05-g1');
  const will = s.will.fra;
  const out = resolveAttack(s, d, { target: 'l05-g1', units: ['fra-02'] });
  check(!unit(out.state, 'ger-g1'), 'captured');
  check(out.state.gunsLost.ger === 1 && out.state.will.fra === will + 1, 'Germany lost a gun; France +1 Will');
  check(out.result.gunsTaken.length === 1, 'the battle report knows');
  check(battleReport(d, { side: 'entente', target: 'l05-g1', result: out.result, after: out.state }).lines.some((l) => l.startsWith('Heavy guns captured')), 'and says so');
});

test('§20 buying: 6 IP + 1 MP, war limits 3/3/2/0, +2 for France with the Heavy artillery programme', () => {
  const d = gunData();
  const t = d.economy.units.types.find((x) => x.type === 'heavy-artillery');
  check(t.ip === 6 && t.mp === 1 && t.steps === 2, 'cost');
  const s = ecoAt('1916-06');
  check(['ger', 'fra', 'gbr', 'usa'].map((n) => warLimit(s, d, n, 'heavy-artillery')).join() === '3,3,2,0', 'limits');
  s.techs = ['heavy-artillery'];
  check(warLimit(s, d, 'fra', 'heavy-artillery') === 5, 'the programme adds 2');
  // a later first month for some nations (economy units.types[].from)
  const late = { ...d, economy: { ...d.economy, units: { ...d.economy.units,
    types: d.economy.units.types.map((x) => (x.type === 'heavy-artillery' ? { ...x, from: { fra: '1916-07' } } : x)) } } };
  check(!buyOptions(ecoAt('1916-06'), late, 'fra').some((o) => o.type === 'heavy-artillery'), 'France: not before July 1916');
  check(buyOptions(ecoAt('1916-07'), late, 'fra').some((o) => o.type === 'heavy-artillery'), 'France: from July 1916');
});

test('§20 the computer buys guns once it has planned attacks, and places them next to its targets', () => {
  const d = gunData();
  const s = ecoAt('1916-06');
  check(gunWanted(s, d, 'ger') === null, 'no planned attacks: no gun');
  s.topScore = { ger: { '1916-05': 0.8 } };
  check(gunWanted(s, d, 'ger') && gunWanted(s, d, 'ger').type === 'heavy-artillery', 'a planned attack last month: buy one');
  const m = copyOf({ ...trenchAttack('1916-06'), phase: phaseIndex('germany-move') });
  addGun(m, 'ger-g1', 'ger', 'l06-g3');
  aiGuns(m, { ...d, ai: data.ai }, 'germany');
  const at = unit(m, 'ger-g1').box;
  check(at !== 'l06-g3', 'it moved up from the rear: ' + at);
});

test('§20 saves: a version 11 save loads, with no guns lost and no planned attacks', () => {
  const old = copyOf(started());
  old.version = 11; delete old.gunsLost; delete old.topScore;
  const s = migrateState(old);
  check(s.version === STATE_VERSION && s.gunsLost && s.topScore, 'migrated');
});

export async function runAll(loadJson, loadText) {
  const results = [];
  try {
    data.extra = await loadJson('tools/map-extra.json');
    data.svg = await loadText('img/map-west.svg');
    data.map = await loadJson('data/boxes-west.json');
    data.terrain = await loadJson('data/terrain.json');
    data.nations = await loadJson('data/nations.json');
    data.scenario = await loadJson('data/scenarios/1914-west.json');
    data.unitTypes = await loadJson('data/unit-types.json');
    data.phases = await loadJson('data/phases.json');
    data.combat = await loadJson('data/combat-table.json');
    data.commanders = await loadJson('data/commanders.json');
    data.victory = await loadJson('data/victory.json');
    data.events = await loadJson('data/events.json');
    data.ai = await loadJson('data/ai.json');
    data.headlines = await loadJson('data/headlines.json');
    data.quotes = await loadJson('data/quotes.json');
    data.news = await loadJson('data/news.json');
    data.economy = await loadJson('data/economy.json');
    data.tutorial = await loadJson('data/tutorial.json');
    data.help = await loadJson('data/help.json');
  } catch (err) {
    results.push({ name: 'load data files', ok: false, error: err.message });
    return results;
  }
  for (const t of tests) {
    try {
      await t.fn();
      results.push({ name: t.name, ok: true });
    } catch (err) {
      results.push({ name: t.name, ok: false, error: err.message });
    }
  }
  return results;
}
