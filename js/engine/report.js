// report.js — the END-OF-WAR REPORT CARD (RULES.md §16): when the war ends, the
// result stamped across the page, your Butcher's Bill against the real figures, and
// your nations' Will and the cities held against 11 November 1918. It only reads the
// state; the historical figures are in data/victory.json ("butchersBill.real" and
// "history").

import { currentMonth, monthLabel } from './state.js';
import { casualties } from './history.js';
import { armisticeScore } from './systems/will.js';
import { playPace, paceText } from './timer.js';

// "16.2 million" (one decimal) for the sentences on the card.
export const millions = (n) => `${(n / 1000000).toFixed(1)} million`;

// The stamp from the player's point of view: ARMISTICE (you won), PEACE NEGOTIATED
// (a draw) or DEFEAT. With two players (or none) there is no "you": a decided war is
// stamped ARMISTICE.
export function stampFor(state) {
  const winner = (state.result || {}).winner;
  if (winner === 'draw' || !winner) return { stamp: 'PEACE NEGOTIATED', outcome: 'draw' };
  const humans = Object.entries(state.controllers || {}).filter(([, c]) => c === 'human').map(([s]) => s);
  if (humans.length !== 1) return { stamp: 'ARMISTICE', outcome: 'won' };
  return humans[0] === winner ? { stamp: 'ARMISTICE', outcome: 'won' } : { stamp: 'DEFEAT', outcome: 'lost' };
}

// Steps lost in the whole war by each nation (earlier months + this one).
function stepsLost(state, nationId) {
  return ((state.lossesTotal || {})[nationId] || 0) + ((state.lostThisTurn || {})[nationId] || 0);
}

// The Butcher's Bill against history. A nation with no real figure of its own (Belgium)
// is counted with the nation its Will counts against, as in data/nations.json.
//   → { rows: [{ id, name, yours, real }], yours, real, sentence }
export function billAgainstHistory(state, data) {
  const real = data.victory.butchersBill.real || {};
  const rows = data.nations.nations.filter((n) => real[n.id] !== undefined).map((n) => {
    const with_ = data.nations.nations.filter((x) => x.id === n.id || (real[x.id] === undefined && x.willCountsAgainst === n.id));
    const steps = with_.reduce((s, x) => s + stepsLost(state, x.id), 0);
    const name = with_.length > 1 ? `${n.name} (with ${with_.filter((x) => x.id !== n.id).map((x) => x.name).join(', ')})` : n.name;
    return { id: n.id, name, yours: casualties(data, steps).casualties, real: real[n.id] };
  });
  const yours = rows.reduce((s, r) => s + r.yours, 0);
  const realTotal = rows.reduce((s, r) => s + r.real, 0);
  const gap = Math.abs(yours - realTotal);
  const sentence = gap < 50000
    ? `Your war cost ${millions(yours)} casualties, about as many as history.`
    : `Your war cost ${millions(yours)} casualties, ${millions(gap)} ${yours < realTotal ? 'fewer' : 'more'} than history.`;
  return { rows, yours, real: realTotal, sentence };
}

// Each nation's Will at the end against how it really stood on 11 November 1918.
//   → [{ id, name, start, end, history }]
export function willAgainstHistory(state, data) {
  const notes = (data.victory.history || {}).will || {};
  return data.nations.nations.filter((n) => state.will[n.id] !== undefined).map((n) => ({
    id: n.id, name: n.name,
    start: n.startWill + ((state.willBonus || {})[n.side] || 0),
    end: Math.max(0, state.will[n.id]),
    history: notes[n.id] || '',
  }));
}

// The named cities (VP territories): who holds each now against who held it on
// 11 November 1918. A city not listed in data/victory.json "history.cities" was
// held that day by the side it started on.
//   → { rows: [{ id, name, vp, yours, history }], same, total }
export function citiesAgainstHistory(state, data) {
  const said = (data.victory.history || {}).cities || {};
  const startSide = (box) => data.map.columns.find((c) => c.id === box.column).side;
  const rows = data.map.boxes.filter((b) => b.vp > 0).map((b) => ({
    id: b.id, name: b.name || b.anchor.town, vp: b.vp,
    yours: state.boxes[b.id].owner,
    history: said[b.id] || startSide(b),
  })).sort((a, b) => b.vp - a.vp);
  const same = rows.filter((r) => r.history === 'contested' || r.history === r.yours).length;
  return { rows, same, total: rows.length };
}

// Everything the report card shows.
export function reportCard(state, data) {
  const { stamp, outcome } = stampFor(state);
  const month = currentMonth(state);
  const history = data.victory.history || {};
  return {
    stamp, outcome,
    winner: (state.result || {}).winner || null,
    reason: (state.result || {}).reason || 'The war is over.',
    ended: monthLabel(month),
    early: state.turn < (state.turns || 48),        // ended before November 1918
    historyDate: history.date || '11 November 1918',
    historyWinner: history.result || null,
    score: armisticeScore(state, data),
    bill: billAgainstHistory(state, data),
    will: willAgainstHistory(state, data),
    cities: citiesAgainstHistory(state, data),
    // the turn timer (V2-PLAN.md §3.1): real minutes per month of the war
    pace: { ...playPace(state), text: paceText(state) },
  };
}
