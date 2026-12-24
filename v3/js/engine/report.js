// report.js — the facts on the report card when the war ends: this war beside the real
// one, city by city, and what it cost. History's side is in data/v3/newspaper.json
// (sources in docs/HISTORY.md). Plain data; the screen turns it into a page.
import { tside } from './state.js';
import { battleName, battleEnd, cityName, cost } from './newspaper.js';

const turnName = (D, t) => D.rules.calendar[t].name;

export function reportCard(s, D) {
  const H = D.paper.history;
  const ed = s.story.editions[s.story.editions.length - 1] || { open: {} };

  // When things happened here, and when they really did.
  const timeline = H.timeline.map((x) => {
    const t = x.fired.map((id) => s.fired[id]).filter((v) => v !== undefined).sort((a, b) => a - b)[0];
    const other = (x.sideNote || {})[x.fired.find((id) => id in s.fired && id in (x.sideNote || {}))];
    return { what: x.what, yours: t === undefined ? 'Never' : turnName(D, t) + (other ? ` (${other})` : ''), history: x.history };
  });
  timeline.push({ what: 'The war ends', yours: turnName(D, s.result.turn ?? s.t), history: H.end });

  // Who holds each victory city now, and who did on 11 November 1918.
  const cities = D.cities.map((tid) => {
    const n = s.owner[tid];
    const side = tside(s, tid);
    const was = H.cities[tid];
    return { city: cityName(D, tid), yours: D.nat[n].name + (side ? '' : s.out[n] ? ' (out of the war)' : ' (neutral)'), history: was.who, changed: n !== was.nation };
  });

  const losses = D.natIds.filter((n) => (s.lostTotal[n] || 0) > 0 || (s.atWar[n] && H.dead[n]))
    .map((n) => ({ nation: D.nat[n].name, side: s.sides[n], pieces: s.lostTotal[n] || 0, dead: H.dead[n] || null }))
    .sort((a, b) => b.pieces - a.pieces);

  const worst = [...s.story.battles].sort((a, b) => cost(b) - cost(a))[0];
  return {
    timeline, cities, losses,
    total: { cp: sumSide(losses, 'cp'), entente: sumSide(losses, 'entente') },
    worst: worst && cost(worst) ? { name: battleName(s, D, worst), from: turnName(D, worst.from), to: turnName(D, worst.to), pieces: cost(worst), end: battleEnd(worst, ed) } : null,
  };
}

const sumSide = (list, side) => list.filter((x) => x.side === side).reduce((a, x) => a + x.pieces, 0);
