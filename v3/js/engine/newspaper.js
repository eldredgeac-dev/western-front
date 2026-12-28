// newspaper.js — writes the front page from the yearbook (chronicle.js): a paper each
// winter and a last edition when the war ends. Every word it can print is in
// data/v3/newspaper.json; the news from abroad and the quotes are real (data/news.json,
// data/quotes.json). It returns plain data and never touches the page or the war's dice.
import { next } from '../../../js/engine/rng.js';

const other = (side) => (side === 'cp' ? 'entente' : 'cp');
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const fill = (text, v) => text.replace(/\{(\w+)\}/g, (all, k) => (k in v ? v[k] : all));
const yearOf = (D, t) => Number(D.turns[t].slice(0, 4));

// ---------------------------------------------------------------- dates

// The first and last month of a turn, counted from year 0 (so they can be subtracted).
function monthsOf(D, t) {
  const [y, season] = D.turns[t].split('-');
  const [a, b] = D.paper.seasons[season];
  return { first: 12 * Number(y) + a, last: 12 * Number(y) + b };
}

// ---------------------------------------------------------------- the battles' names

export const cost = (b) => b.lost.cp + b.lost.entente;
// Worth a name: it cost enough, or went on for more than a turn.
const named = (D, b) => cost(b) >= D.paper.namedBattle || (cost(b) > 0 && b.to > b.from);

// "the Baltic and Courland", for the middle of a sentence.
function placeName(D, loc) {
  if (D.paper.places[loc]) return D.paper.places[loc];
  const p = D.terr[loc] || D.seas[loc];
  return (D.terr[loc] ? p.name : 'the ' + p.name).replace(/^The /, 'the ');
}
export const cityName = (D, tid) => D.terr[tid].vcName || D.terr[tid].name;

// "The Second Battle of Ypres": a place's battlefields take turns, and when they have all
// been used the count goes up.
export function battleName(s, D, b) {
  const fields = D.paper.battlefields[b.loc] || (D.terr[b.loc] || {}).battlefields || [];
  const before = s.story.battles.filter((x) => x.loc === b.loc && named(D, x));
  const k = Math.max(0, before.indexOf(b));
  const round = fields.length ? Math.floor(k / fields.length) : k;
  const nth = round ? (D.paper.ordinals[round] || `${round + 1}th`) + ' ' : '';
  return fields.length ? `The ${nth}Battle of ${fields[k % fields.length]}` : `The ${nth}Battle for ${placeName(D, b.loc)}`;
}

// ---------------------------------------------------------------- the stories

// How a battle stands as the paper goes to print.
export function battleEnd(b, ed) {
  if (b.end === 'captured') return 'taken';
  if (b.end === 'repulsed') return 'held';
  if (b.end === 'cleared') return 'cleared';
  if (b.end === 'goes on') return 'sea';
  return ed.open[b.loc] === b.by ? 'on' : 'broken-off';
}

// Every story of the year: { key, good (the side it is good news for), score, vars }.
function stories(s, D, i) {
  const ed = s.story.editions[i];
  const old = s.story.editions[i - 1] || null;
  const since = old ? old.turn : -1;
  const now = (t) => t > since && t <= ed.turn;
  const words = D.paper.stories;
  const nation = (n) => D.paper.nations[n] || D.nat[n].name;       // "the Ottoman Empire"
  const out = [];

  // The events that happened (s.fired: event → turn).
  for (const [id, t] of Object.entries(s.fired)) {
    if (!now(t)) continue;
    if (id.startsWith('collapse-')) {
      const n = id.slice('collapse-'.length);
      out.push({ key: ed.final ? 'collapse-final' : 'collapse', order: 2, good: other(s.sides[n]), score: 95, t, vars: { nation: nation(n) } });
      continue;
    }
    const e = D.ev[id];
    if (e && e.kind === 'general-offer') {                    // was the new man appointed?
      const g = D.gen[ed.general[e.nation]];
      if (g && e.options.some((o) => o.id === g.id)) {
        out.push({ key: 'general', good: s.sides[e.nation], score: 20, t, vars: { general: g.name, nation: D.nat[e.nation].name } });
      }
      continue;
    }
    const key = id === 'schlieffen' ? `schlieffen-${s.schlieffen}` : id;
    if (words[key]) out.push({ key, good: words[key].good, score: words[key].score, t, vars: {} });
  }

  // Cities and capitals that changed sides in the fighting and are still held.
  for (const tid of D.terrIds) {
    const t = D.terr[tid];
    if (!t.vc && !t.capital) continue;
    const side = ed.sides[tid];
    const before = old ? old.sides[tid] : D.nat[t.owner].atWar ? D.nat[t.owner].side : null;
    const taken = s.story.taken.findLast((x) => x.tid === tid && now(x.t) && x.side === side);
    if (!side || side === before || !taken) continue;
    const home = s.sides[s.orig[tid]] === side;
    const great = t.capital && D.nat[t.owner].major;
    out.push({ key: home ? 'city-free' : great ? 'capital-taken' : t.vc ? 'city-taken' : 'country-taken', good: side, order: 1, score: great ? 90 : 75,
      loc: tid, t: taken.t, vars: { city: cityName(D, tid) } });
  }

  // The named battles. One still going on at the year's end is the bigger news.
  for (const b of s.story.battles.filter((x) => now(x.to) && named(D, x))) {
    const end = battleEnd(b, ed);
    const key = { on: 'battle-on', sea: 'battle-sea', cleared: 'battle-sea', taken: 'battle-taken' }[end] || 'battle-held';
    const good = end === 'taken' || end === 'on' || end === 'cleared' ? b.by : other(b.by);
    out.push({ key, good, score: Math.min(89, (end === 'on' ? 60 : 40) + 1.5 * cost(b)), t: b.to, loc: b.loc, battle: b, end, vars: battleVars(s, D, b, end) });
  }
  return out.sort((a, b) => b.score - a.score);
}

function battleVars(s, D, b, end) {
  const month = monthsOf(D, b.to).last - monthsOf(D, b.from).first + 1;
  return { battle: battleName(s, D, b), month, place: placeName(D, b.loc), when: D.rules.calendar[b.from].name, pieces: cost(b), end };
}

// ---------------------------------------------------------------- the front page

// Is a piece of real news (or a quote) safe to print in this war? Conditions in
// newspaper.json: inWar (nations still fighting), holds { place: side }, battleAt.
function fits(s, D, i, when = {}) {
  const ed = s.story.editions[i];
  const since = i ? s.story.editions[i - 1].turn : -1;
  if (when.year && !when.year.includes(yearOf(D, ed.turn))) return false;
  if (when.final !== undefined && when.final !== ed.final) return false;
  if (when.fired && !(s.fired[when.fired] <= ed.turn)) return false;
  if (Object.entries(when.owns || {}).some(([t, n]) => ed.owner[t] !== n)) return false;
  if (Object.entries(when.holds || {}).some(([t, side]) => ed.sides[t] !== side)) return false;
  if (when.battleAt && !s.story.battles.some((b) => when.battleAt.includes(b.loc) && b.to > since && b.to <= ed.turn)) return false;
  return true;
}

// The quote for edition i: the first that fits and hasn't been printed before.
function quoteFor(s, D, i) {
  const used = [];
  let q = null;
  for (let k = 0; k <= i; k++) {
    q = D.paper.quotes.find((x) => !used.includes(x.id) && fits(s, D, k, x.when)) || null;
    if (q) used.push(q.id);
  }
  return q ? D.raw.quotes.quotes.find((x) => x.id === q.id) : null;
}

// Up to three pieces of real news from the year, none from after the paper's date.
function cablesFor(s, D, i, pick) {
  const ed = s.story.editions[i];
  const upTo = lastMonth(s, D, i);
  const list = D.paper.cables.filter((c) => Number(c.month.slice(0, 4)) === yearOf(D, ed.turn) &&
    12 * Number(c.month.slice(0, 4)) + Number(c.month.slice(5)) <= upTo && fits(s, D, i, c.when));
  while (list.length > 3) list.splice(Math.floor(pick() * list.length), 1);
  return list.map((c) => findCable(D, c));
}
export function findCable(D, c) {
  return (D.raw.news[c.month] || []).find((x) => x.headline.startsWith(c.starts));
}

// The month on the masthead: December for a winter paper, the turn's last month at the end.
function lastMonth(s, D, i) {
  const ed = s.story.editions[i];
  return ed.final ? monthsOf(D, ed.turn).last : 12 * yearOf(D, ed.turn) + 12;
}

// The pieces each nation has lost since the last paper, the most first.
export function lostSince(s, D, i) {
  const ed = s.story.editions[i];
  const old = i ? s.story.editions[i - 1].lost : {};
  return D.natIds.map((n) => ({ nation: n, side: s.sides[n], pieces: (ed.lost[n] || 0) - (old[n] || 0) }))
    .filter((x) => x.pieces > 0).sort((a, b) => b.pieces - a.pieces);
}

// The front page of edition i, for a reader on one side.
export function frontPage(s, D, i, reader) {
  const ed = s.story.editions[i];
  const mast = D.paper.papers[reader];
  // Which of several wordings: from the war's seed, never from its dice (s.rng).
  let rng = (s.seed + 7919 * (i + 1)) >>> 0;
  const pick = () => { const r = next(rng); rng = r.rng; return r.value; };
  const printed = new Set();
  const word = (st) => {
    const forms = D.paper.stories[st.key][st.good === reader ? 'ours' : 'theirs'];
    const fresh = forms.filter((x) => !printed.has(x.text));      // don't say the same thing twice
    const from = fresh.length ? fresh : forms;
    const f = from[Math.floor(pick() * from.length)];
    printed.add(f.text);
    const vars = { ...st.vars, us: mast.us, enemy: mast.enemy, Us: capital(mast.us), Enemy: capital(mast.enemy) };
    return { when: st.t === undefined ? '' : D.rules.calendar[st.t].name, head: fill(f.head, vars).toUpperCase(), text: fill(f.text, vars), censored: !!f.censored };
  };

  const all = stories(s, D, i);
  let lead = all[0] || { key: 'quiet', good: reader, vars: {} };
  if (ed.final) {
    const w = s.result.winner;
    lead = { key: `end-${s.result.how === 'armistice' ? 'armistice' : 'collapse'}${w === 'draw' ? '-draw' : ''}`, good: w === 'draw' ? reader : w, vars: { why: whyItEnded(s, D) } };
  }
  const first = word(lead);

  // The battles: the one behind the headline first, then the costliest. An end-of-war
  // paper says how the unfinished ones stood when the guns stopped.
  const fights = all.filter((x) => x.battle && x !== lead).sort((a, b) => (b.loc === lead.loc) - (a.loc === lead.loc) || cost(b.battle) - cost(a.battle));
  const battles = fights.slice(0, D.paper.show.battles).map((x) => {
    const going = x.end === 'on' || x.end === 'sea';
    const how = D.paper.battleEnds[going && ed.final ? x.end + '-final' : x.end];
    const text = fill(how, { ...x.vars, attacker: D.paper.sideNames[x.battle.by], defender: D.paper.sideNames[other(x.battle.by)] });
    return {
      head: (x.vars.battle + (x.end === 'on' ? `, month ${x.vars.month}` : '')).toUpperCase(),
      text: `${text} Lost${going && !ed.final ? ' so far' : ''}: ${sidesText(D, x.battle.lost)}.`,
    };
  });
  // The rest of the news, in the order it happened.
  const news = all.filter((x) => !x.battle && x !== lead).slice(0, D.paper.show.news)
    .sort((a, b) => a.t - b.t || (a.order || 0) - (b.order || 0)).map(word);

  const lost = lostSince(s, D, i);
  const total = { cp: 0, entente: 0 };
  for (const x of lost) total[x.side] += x.pieces;
  const m = lastMonth(s, D, i) - 1;                 // 0 = January
  return {
    masthead: mast.name, place: mast.place, price: mast.price,
    date: `${D.paper.months[m % 12]} ${Math.floor(m / 12)}`, final: ed.final,
    head: first.head, deck: first.text, stamp: first.censored ? D.paper.censor : '',
    note: leadNote(s, D, ed, lead),
    battles, news,
    losses: { total: sum(total), sides: sidesText(D, total), nations: lost.map((x) => ({ name: D.nat[x.nation].name, pieces: x.pieces })) },
    cables: cablesFor(s, D, i, pick), quote: quoteFor(s, D, i),
  };
}

// A line under the headline that ties it to the fighting: what the battle cost, or that
// the place fell without one.
function leadNote(s, D, ed, lead) {
  if (lead.battle) return `Pieces lost${lead.end === 'on' ? ' so far' : ''}: ${sidesText(D, lead.battle.lost)}.`;
  if (!lead.loc) return '';
  const b = s.story.battles.findLast((x) => x.loc === lead.loc && x.to <= lead.t);
  if (!b || b.to < lead.t || !cost(b)) return 'It fell without a battle.';
  return named(D, b) ? `${battleName(s, D, b)} is over.` : `Pieces lost there: ${sidesText(D, b.lost)}.`;
}

// Why the war ended, in a sentence: who gave up, or which capital fell.
function whyItEnded(s, D) {
  const V = D.rules.victory;
  const won = s.result.winner === 'cp' ? V.cpSuddenDeath : V.ententeSuddenDeath;
  const list = (names) => names.join(' and ');
  if (s.result.how === 'collapse') return `${list(won.orNationsOut.map((n) => D.nat[n].name))} are out of the war.`;
  if (s.result.how === 'cities') return `The ${D.paper.sideNames[s.result.winner]} hold ${s.result.cities} of the great cities.`;
  if (s.result.how === 'armistice') return '';
  return `${list((won.holdAll || won.hold).map((t) => cityName(D, t)))} has fallen.`;
}

const capital = (text) => text[0].toUpperCase() + text.slice(1);

function sidesText(D, lost) {
  return ['cp', 'entente'].map((side) => `${D.paper.sideNames[side]} ${lost[side]}`).join(', ');
}
