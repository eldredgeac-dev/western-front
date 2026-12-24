// gw-generals.mjs — what each general is worth (RULES-V3 §13). The engine plays
// computer against computer, all with the same seeds:
//   as they are · with one general's effect switched off · with each telegram answered
//   the other way.
//
//   node tools/gw-generals.mjs [games=600] [seed=1] [only=text]     (all of them: 1½ minutes)
//   'only' keeps the rows with that text in the name, or is a JSON list of variants to try:
//   '[{"name":"gentler","set":{"falkenhayn":{"pieces":5}}}]'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cpus } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));

// A variant changes the raw data before the wars start: { off: [ids] } takes generals'
// effects away; { set: { id: { key: value } } } changes numbers in effects; { answer: { offer: option } } makes the computer answer that way.
function change(raw, v) {
  for (const g of raw.generals.generals) if (v.off === 'all' || (v.off || []).includes(g.id)) g.effect = { kind: 'none' };
  for (const g of raw.generals.generals) Object.assign(g.effect, (v.set || {})[g.id]);
  Object.assign(raw.ai.plan.landings, v.landings);
  for (const o of raw.generals.offers) if ((v.answer || {})[o.id]) { o.historical = v.answer[o.id]; delete raw.ai.plan.generals.instead[o.id]; }
}

if (!isMainThread) {
  const E = await import('../v3/js/engine/engine.js');
  const { DATA_FILES } = await import('../v3/js/engine/data.js');
  for (const { i, v, seeds } of workerData) {
    const raw = {};
    for (const [k, f] of Object.entries(DATA_FILES)) raw[k] = read(f);
    change(raw, v);
    const D = E.indexData(raw);
    const n = { cp: 0, entente: 0, draw: 0 };
    for (const seed of seeds) {
      const s = E.playWar(D, { seed });
      n[s.result.winner]++;
      for (const k of ['collapse-fra', 'collapse-ita', 'collapse-aut', 'landing-constantinople', 'mutinies']) if (k in s.fired) n[k] = (n[k] || 0) + 1;
      if (s.owner.constantinople !== 'ott') n.con = (n.con || 0) + 1;
    }
    parentPort.postMessage({ i, n });
  }
} else {
  const games = Number(process.argv[2] || 600), seed = Number(process.argv[3] || 1), only = process.argv[4] || '';
  const { generals, offers } = read('data/v3/generals.json');
  let list = [{ name: 'As they are' }, { name: 'No generals at all', off: 'all' },
    ...generals.map((g) => ({ name: `Without ${g.name}`, off: [g.id] })),
    ...offers.flatMap((o) => [...o.options, 'keep'].filter((x) => x !== o.historical).map((x) => ({ name: `${o.id}: ${x}`, answer: { [o.id]: x } })))];
  if (only.startsWith('[')) list = JSON.parse(only);
  else if (only) list = list.filter((v, i) => i === 0 || v.name.includes(only));
  const cores = Math.min(4, cpus().length);
  const jobs = Array.from({ length: cores }, () => []);
  list.forEach((v, i) => jobs.forEach((job, c) => job.push({ i, v, seeds: Array.from({ length: games }, (_, k) => k).filter((k) => k % cores === c).map((k) => seed * 100003 + k) })));
  const sum = list.map(() => ({}));
  await Promise.all(jobs.map((workerData) => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData });
    w.on('message', ({ i, n }) => { for (const k in n) sum[i][k] = (sum[i][k] || 0) + n[k]; });
    w.on('error', no); w.on('exit', ok);
  })));
  const pct = (i, k) => `${Math.round(100 * (sum[i][k] || 0) / games)}%`;
  console.log(`${games} wars each, seed ${seed}\n\n| Wars | CP win | Entente win | Draw | France out | Italy out | Austria out | Gallipoli | Mutinies | Constantinople lost |\n|---|---|---|---|---|---|---|---|---|---|`);
  list.forEach((v, i) => console.log(`| ${v.name} | ${['cp', 'entente', 'draw', 'collapse-fra', 'collapse-ita', 'collapse-aut', 'landing-constantinople', 'mutinies', 'con'].map((k) => pct(i, k)).join(' | ')} |`));
}
