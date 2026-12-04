// forecast.js — the war barometer (RULES.md §11): who is winning, and where the war is
// heading. The Armistice Score starts far in Germany's favour (+28) and the blockade and
// the Americans wear it down, so the score on its own says little until 1918. Instead
// we add how far the score usually moves from this month to the armistice (data/
// victory.json "forecast", measured by tools/par.mjs) and forecast the result.
// It only reads the state.

import { currentMonth } from './state.js';
import { armisticeScore } from './systems/will.js';

// The forecast's [25th percentile, median, 75th percentile] drift for a month: the
// month's own entry, or the latest one before it, or no drift at all (the war is over).
function driftFor(data, month) {
  const table = (data.victory.forecast || {}).drift || {};
  let best = null;
  for (const m of Object.keys(table)) if (m <= month && (!best || m > best)) best = m;
  return best ? table[best] : [0, 0, 0];
}

// Who a score favours: 'germany' above the margin, 'entente' below it, else 'draw'.
function sideOf(data, score) {
  const a = data.victory.armistice;
  if (score > a.margin) return a.aboveMargin;
  if (score < -a.margin) return a.belowMargin;
  return 'draw';
}

// Everything the barometer shows:
//   score      — the Armistice Score now
//   change     — since the end of last month (null in the first month)
//   projected  — the likely score at the armistice (the median war from here)
//   low, high  — the middle half of wars from here
//   lean       — 'germany', 'entente' or 'draw': where the median war ends
//   sure       — true when even the middle half of wars agree on the result
//   headline   — e.g. "On course for an Entente victory", "Too close to call, leaning Germany"
//   standing   — who leads on the score now: "Germany leads by 28", "level"
//   outlook    — the forecast in a word or two: "Entente edge", "German victory", "stalemate"
//   words      — the line: "Now: Germany leads by 28 · Forecast: Entente edge (you)"
//   you        — for one player against the computer: 'winning', 'ahead', 'level', 'behind'
//                or 'losing' (null with two players)
export function warForecast(state, data) {
  const score = armisticeScore(state, data);
  const history = state.history || [];
  const last = history.length ? history[history.length - 1] : null;
  const change = last && last.score !== undefined ? score - last.score : null;
  const [lo, mid, hi] = driftFor(data, currentMonth(state));
  const projected = score + mid;
  const low = score + lo;
  const high = score + hi;
  const lean = sideOf(data, projected);
  const sure = lean !== 'draw' && sideOf(data, low) === lean && sideOf(data, high) === lean;
  const sideRec = (side) => data.nations.sides.find((s) => s.id === side) || {};
  const name = (side) => sideRec(side).name || side;
  const adjective = (side) => sideRec(side).adjective || name(side);   // "German victory"
  const article = (side) => (/^[AEIOU]/i.test(adjective(side)) ? 'an' : 'a');
  let headline;
  if (state.over && state.result) headline = state.result.reason;
  else if (sure) headline = `On course for ${article(lean)} ${adjective(lean)} victory`;
  else if (lean === 'draw') headline = 'Heading for a stalemate peace';
  else headline = `Too close to call, leaning ${name(lean)}`;
  // One clear line in words, never a bare signed number:
  //   "Now: Germany leads by 29 · Forecast: Entente edge (you)"
  // "(you)" marks the first mention of the player's side (one player only).
  const a = data.victory.armistice;
  const player = humanSide(state);
  let tagged = false;
  const you = (side, text) => { if (side !== player || tagged) return text; tagged = true; return `${text} (you)`; };
  const ahead = Math.round(Math.abs(score));
  const leader = score > 0 ? a.aboveMargin : a.belowMargin;
  const standing = ahead === 0 ? 'level' : `${you(leader, name(leader))} leads by ${ahead}`;
  const outlook = lean === 'draw' ? 'stalemate' : you(lean, `${adjective(lean)} ${sure ? 'victory' : 'edge'}`);
  const words = `Now: ${standing} · Forecast: ${outlook}`;
  return { score, change, projected, low, high, lean, sure, headline, standing, outlook, words, you: youAre(state, lean, sure) };
}

// The one player's side against the computer, or null (two players, or none).
function humanSide(state) {
  const humans = Object.entries(state.controllers || {}).filter(([, c]) => c === 'human').map(([side]) => side);
  return humans.length === 1 ? humans[0] : null;
}

// From the player's side, when one player plays against the computer.
function youAre(state, lean, sure) {
  const player = humanSide(state);
  if (!player) return null;
  if (lean === 'draw') return 'level';
  if (lean === player) return sure ? 'winning' : 'ahead';
  return sure ? 'losing' : 'behind';
}
