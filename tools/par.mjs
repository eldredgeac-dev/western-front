// par.mjs — the war barometer's forecast data: from the start of each month, how much
// the Armistice Score (RULES.md §11) moves by the armistice, over many
// computer-vs-computer wars (Standard vs Standard) played by the game's own engine.
// The game adds it to your score to forecast where the war is heading
// (js/engine/forecast.js).
//   node tools/par.mjs [games=200] [cores=4]   → prints the JSON for data/victory.json "par"
// Re-run it whenever a balance change moves the results (docs/BALANCE.md).
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { data } from './js-sim.mjs';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newGame, addMonths } from '../js/engine/state.js';
import { beginGame, endPhase } from '../js/engine/turn.js';
import { armisticeScore } from '../js/engine/systems/will.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const scenario = JSON.parse(readFileSync(join(root, 'data/scenarios/1914-west.json'), 'utf8'));
const FIRST = '1914-12'; const LAST = '1918-12';   // 1918-12 = the end of November 1918: the armistice

// One war: the score at the start of each month. A war that ends early keeps its
// final score for the months after (so sudden endings count, not just survivors).
function scores(seed) {
  let s = newGame(scenario, seed, data);
  s.controllers = { germany: 'ai', entente: 'ai' };
  s.aiSkill = { germany: 'standard', entente: 'standard' };
  const out = { [FIRST]: armisticeScore(s, data) };
  s = beginGame(s, data);
  for (let i = 0; i < 2000 && !s.over; i++) s = endPhase(s, data);
  // each history row is the end of a month, so it's the score at the start of the next
  for (const row of s.history) out[addMonths(row.month, 1)] = row.score;
  for (let m = FIRST, last = out[FIRST]; m <= LAST; m = addMonths(m, 1)) {
    if (out[m] === undefined) out[m] = last; else last = out[m];
  }
  return out;
}

if (isMainThread) {
  const games = Number(process.argv[2] || 200); const cores = Number(process.argv[3] || 4);
  const all = []; let done = 0;
  for (let c = 0; c < cores; c++) {
    const seeds = []; for (let s = 1 + c; s <= games; s += cores) seeds.push(s);
    new Worker(new URL(import.meta.url), { workerData: seeds }).on('message', (list) => {
      all.push(...list);
      if (++done < cores) return;
      // For each month: how far the final score moved from that month's score, in the
      // middle half of wars: [25th percentile, median, 75th percentile]. The game adds
      // these to your score to forecast the armistice (js/engine/forecast.js).
      const drift = {};
      for (let m = FIRST; m < LAST; m = addMonths(m, 1)) {
        const d = all.map((w) => w[LAST] - w[m]).sort((a, b) => a - b);
        const q = (p) => Math.round(d[Math.min(d.length - 1, Math.floor(p * d.length))] * 10) / 10;
        drift[m] = [q(0.25), q(0.5), q(0.75)];
      }
      console.log(JSON.stringify({ games: all.length, drift }));
    });
  }
} else {
  parentPort.postMessage(workerData.map(scores));
}
