// gw-par.mjs — the V3 par check (V3-DESIGN.md §11): the game engine (v3/js/engine)
// plays computer against computer, the simulator (tools/gwsim.py) does the same, and
// every number below must agree within 5 points.
//
//   node tools/gw-par.mjs [games=4000] [seed=1] [cores=4]   (about 1½ minutes)
//
// The engine's wars run on several processor cores at once. Exits with 1 if any
// number is more than 5 points apart (so it can be used as a test).
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cpus } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOLERANCE = 5;     // percentage points

// The same list as PAR_METRICS in tools/gwsim.py, read from the engine's state.
const T = (D, id) => D.tix[id];
export const METRICS = [
  ['Central Powers win', (s) => s.result.winner === 'cp'],
  ['Entente win', (s) => s.result.winner === 'entente'],
  ['Draw', (s) => s.result.winner === 'draw'],
  ['CP: Paris and another capital', (s) => s.result.winner === 'cp' && s.result.how === 'capitals'],
  ['CP: France and Russia out', (s) => s.result.winner === 'cp' && s.result.how === 'collapse'],
  ['CP: cities after a full turn', (s) => s.result.winner === 'cp' && s.result.how === 'cities'],
  ['CP: cities at the armistice', (s) => s.result.winner === 'cp' && s.result.how === 'armistice'],
  ['Entente: Berlin taken', (s) => s.result.winner === 'entente' && s.result.how === 'berlin'],
  ['Entente: Austria-Hungary and the Ottomans out', (s) => s.result.winner === 'entente' && s.result.how === 'collapse'],
  ['Entente: cities at the armistice', (s) => s.result.winner === 'entente' && s.result.how === 'armistice'],
  ['Wars that went the distance', (s) => s.result.how === 'armistice'],
  ['Belgium invaded', (s) => s.schlieffen === 'belgium'],
  ['Austria offers the Trentino', (s) => 'trentino' in s.fired],
  ['Italy joins', (s) => 'italy-joins' in s.fired],
  ['Bulgaria joins', (s) => 'bulgaria-joins' in s.fired],
  ['Salonika opens', (s) => 'salonika' in s.fired],
  ['Gallipoli landing', (s) => 'landing-constantinople' in s.fired],
  ['Romania joins the Entente', (s) => 'romania-entente' in s.fired],
  ['Romania joins the Central Powers', (s) => 'romania-cp' in s.fired],
  ['Unrestricted U-boats', (s) => 'unrestricted' in s.fired],
  ['US enters before 1918', (s, D) => (s.fired['usa-joins'] ?? 99) < T(D, '1918-spring')],
  ['Russian revolution (February)', (s) => 'revolution-february' in s.fired],
  ['Russia leaves the war', (s) => 'revolution-october' in s.fired || 'collapse-rus' in s.fired],
  ["The Kaiser's battle", (s) => 'kaisers-battle' in s.fired],
  ['French mutinies', (s) => 'mutinies' in s.fired],
  ['Italy collapses', (s) => 'collapse-ita' in s.fired],
  ['High Seas Fleet sorties', (s) => 'jutland' in s.fired],
  ['Austria-Hungary collapses', (s) => 'collapse-aut' in s.fired],
  ['Ottoman Empire collapses', (s) => 'collapse-ott' in s.fired],
  ['France collapses', (s) => 'collapse-fra' in s.fired],
  ['Britain develops tanks', (s) => 'tech-gbr-tanks' in s.fired],
  ['Germany gets stormtroopers', (s) => 'tech-ger-stormtroopers' in s.fired],
];

async function loadEngine() {
  const E = await import('../v3/js/engine/engine.js');
  const D = await E.loadData(async (f) => JSON.parse(readFileSync(join(root, f), 'utf8')));
  return { E, D };
}

// One war → which metrics were true, and its length.
function scoreWar(s, D) {
  return { turns: s.result.turn + 1, hits: METRICS.map(([, f]) => (f(s, D) ? 1 : 0)) };
}

// Run the engine's wars across worker threads.
function runEngine(games, seed, cores) {
  return new Promise((resolve, reject) => {
    const all = [];
    let done = 0;
    for (let c = 0; c < cores; c++) {
      const seeds = [];
      for (let i = c; i < games; i += cores) seeds.push(seed * 100003 + i);
      const w = new Worker(new URL(import.meta.url), { workerData: seeds });
      w.on('message', (list) => { all.push(...list); if (++done === cores) resolve(all); });
      w.on('error', reject);
    }
  });
}

async function main() {
  const games = Number(process.argv[2] || 4000);
  const seed = Number(process.argv[3] || 1);
  const cores = Number(process.argv[4] || Math.min(4, cpus().length));
  const t0 = Date.now();
  const wars = await runEngine(games, seed, cores);
  const tEngine = (Date.now() - t0) / 1000;
  const js = { turns: wars.reduce((a, w) => a + w.turns, 0) / games, metrics: {} };
  METRICS.forEach(([name], i) => { js.metrics[name] = wars.reduce((a, w) => a + w.hits[i], 0) / games; });
  const py = JSON.parse(execFileSync('python3', [join(root, 'tools', 'gwsim.py'), '--json', '--games', String(games), '--seed', String(seed), '--jobs', String(cores)],
    { cwd: root, encoding: 'utf8', maxBuffer: 1 << 24 }));
  const tAll = (Date.now() - t0) / 1000;
  const pct = (x) => `${(100 * x).toFixed(0)}%`;
  console.log(`## Engine against simulator: ${games} wars each (seed ${seed}), computer v computer at Regular\n`);
  console.log('| Number | Engine | gwsim.py | Apart | Within 5 |');
  console.log('|---|---|---|---|---|');
  let bad = 0;
  for (const [name] of METRICS) {
    const a = js.metrics[name], b = py.metrics[name];
    const gap = Math.abs(a - b) * 100;
    const ok = gap <= TOLERANCE;
    if (!ok) bad++;
    console.log(`| ${name} | ${pct(a)} | ${pct(b)} | ${gap.toFixed(1)} | ${ok ? 'yes' : '**NO**'} |`);
  }
  console.log(`\nAverage length: engine ${js.turns.toFixed(1)} turns, gwsim.py ${py.turns.toFixed(1)}.`);
  console.log(`Engine ${tEngine.toFixed(0)} s, all ${tAll.toFixed(0)} s.`);
  console.log(bad === 0 ? `\nPASS: every number within ${TOLERANCE} points.` : `\nFAIL: ${bad} numbers more than ${TOLERANCE} points apart.`);
  process.exit(bad === 0 ? 0 : 1);
}

if (isMainThread) {
  main().catch((err) => { console.error(err); process.exit(2); });
} else {
  const { E, D } = await loadEngine();
  parentPort.postMessage(workerData.map((sd) => scoreWar(E.playWar(D, { seed: sd }), D)));
}
