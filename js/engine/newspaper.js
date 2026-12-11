// newspaper.js — the monthly newspaper, the Butcher's Bill line and Real Voices
// (RULES.md §16–18). At the end of every month (the Newspaper phase, after National
// Will) a front page is printed for the player's side and kept in state.papers (the
// last 12 are the Newspaper Archive). When the war ends, a last paper is printed at
// once. The screen shows it from js/ui/newspaper.js.
//
// A paper is a plain object:
//   { n, month, side, date, type, variant, head, deck, censored, final,
//     bill: { total, nations: [{ id, name, casualties, ours }], ours, theirs },
//     total, totalWithheld (your own losses are under the censor's bar this month),
//     milestone, quotes: [quote ids], cables: [{ date, headline }] }
// Everything comes from data/headlines.json, data/news.json and data/quotes.json; the
// engine knows no place names. Only the reader's side and the wording change with the
// spin: the true numbers are always kept (the censor's redaction bar hides ours).
// The paper never changes how the game plays. Its choices of wording use their own
// seeded stream (rng.js), never the game's dice.

import { currentMonth } from './state.js';
import { next as rngNext } from './rng.js';
import { casualties } from './history.js';
import { indexBoxes } from './boxes.js';

const KEEP = 12;                    // papers in the archive (RULES.md §17)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---------------------------------------------------------------- small helpers
// The last day of a month, as a paper dates it: "1915-09" → "Thursday, 30 September 1915".
// (The calendar only: no clock, no chance.)
export function paperDate(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0));          // day 0 of the next month
  return `${DAYS[last.getUTCDay()]}, ${last.getUTCDate()} ${MONTHS[m - 1]} ${y}`;
}

// The side whose paper it is: the one player's side, else the first side in the data.
export function readerSide(state, data) {
  const humans = Object.entries(state.controllers || {}).filter(([, c]) => c === 'human').map(([s]) => s);
  return humans.length === 1 ? humans[0] : data.nations.sides[0].id;
}

// A seeded stream for this month's wording, apart from the game's own dice:
// returns a function giving the next number in [0, 1).
function wordingStream(state, salt) {
  let r = ((state.seed || 1) * 31 + state.turn * 7919 + salt) >>> 0;
  return () => { const out = rngNext(r); r = out.rng; return out.value; };
}

const boxesOf = (data) => indexBoxes(data.map);
const terrainTypes = (data) => data.terrain.types || data.terrain.terrain || [];
const laneOf = (data, boxId) => data.map.lanes.find((l) => l.id === boxesOf(data)[boxId].lane);
const sideOfNation = (data, id) => (data.nations.nations.find((n) => n.id === id) || {}).side;
// the side a box started on (its column's side)
const homeSide = (data, boxId) => data.map.columns.find((c) => c.id === boxesOf(data)[boxId].column).side;
// "1-3" → [1, 2, 3]
const range = (text) => { const [a, b] = text.split('-').map(Number); const out = []; for (let i = a; i <= (b || a); i++) out.push(i); return out; };

// ---------------------------------------------------------------- what happened
// Everything the paper needs to know about this month (only reads the state).
export function monthDigest(state, data) {
  const month = currentMonth(state);
  const battles = (state.battles || []).filter((b) => b.month === month);
  const telegrams = new Set((state.telegrams || []).filter((t) => t.month === month).map((t) => t.key));
  const events = new Set((state.eventsDone || []).filter((id) => id.endsWith(month)).map((id) => id.slice(0, -month.length)));
  const commanders = (state.cardNews || []).filter((x) => x.month === month && x.how !== 'start');
  const guns = (state.gunNews || []).filter((n) => n.turn === state.turn);   // Heavy artillery (§20)
  return { month, turn: state.turn, battles, telegrams, events, commanders, guns, over: Boolean(state.over), result: state.result || null };
}

// ---------------------------------------------------------------- the headline
// Which headline type and variant (RULES.md §17): the highest-priority thing that
// happened. Returns { type, variant, values } where values fill the placeholders.
export function chooseHeadline(digest, state, data, reader) {
  const H = data.headlines;
  const paper = H.papers[reader];
  const base = { side: paper.side, enemy: paper.enemy };
  const ours = (side) => (side === reader ? 'ours' : 'theirs');
  const box = (id) => ({ ...base, box: boxesOf(data)[id].name || boxesOf(data)[id].anchor.town, lane: laneOf(data, id).name });

  // 1. the war is over
  if (digest.over && digest.result) {
    const r = digest.result;
    let variant;
    if (r.how === 'owns') variant = r.winner === reader ? 'paris-falls-ours' : 'paris-falls-theirs';
    else if (r.how === 'will-zero') variant = sideOfNation(data, r.nation) === reader ? 'our-collapse' : 'enemy-collapse';
    else variant = r.winner === 'draw' ? 'stalemate' : r.winner === reader ? 'armistice-won' : 'armistice-lost';
    return { type: 'game-over', variant, values: base };
  }
  const taken = digest.battles.filter((b) => b.taken);
  // 2. a named territory captured (the most valuable)
  const named = taken.filter((b) => boxesOf(data)[b.box].vp > 0).sort((a, b) => boxesOf(data)[b.box].vp - boxesOf(data)[a.box].vp);
  if (named.length) return { type: 'named-box-captured', variant: ours(named[0].side), values: box(named[0].box) };
  // 3. mutinies, the Americans, Russia, a new commander (triggers in data/headlines.json)
  const big = H.types.find((t) => t.id === 'big-event');
  for (const t of big.triggers || []) {
    const fired = (t.telegram && digest.telegrams.has(t.telegram)) || (t.event && digest.events.has(t.event));
    if (fired) return { type: 'big-event', variant: `${t.variant}-${ours(t.side)}`, values: base };
  }
  if (digest.commanders.length) {
    const cards = data.commanders.cards;
    const name = (id) => (cards.find((c) => c.id === id) || {}).name || '';
    // your own side's change first
    const x = digest.commanders.find((c) => (sideOfNation(data, c.key) || c.key) === reader) || digest.commanders[0];
    if (x.replaced) return { type: 'big-event', variant: 'new-commander', values: { ...base, old: name(x.replaced), new: name(x.card) } };
  }
  // 4. any territory captured
  if (taken.length) {
    const b = [...taken].sort((p, q) => q.stepsLost - p.stepsLost)[0];
    return { type: 'box-captured', variant: ours(b.side), values: box(b.box) };
  }
  // 4b. Heavy artillery (§20): enemy guns taken, then a great bombardment
  const guns = digest.guns || [];
  const gunType_ = H.types.find((t) => t.id === 'guns');
  const taken_ = guns.find((n) => n.kind === 'taken');
  if (gunType_ && taken_) return { type: 'guns', variant: `taken-${ours(taken_.side)}`, values: box(taken_.box) };
  const bomb = guns.find((n) => n.kind === 'bombardment');
  if (gunType_ && bomb) return { type: 'guns', variant: `bombardment-${ours(bomb.side)}`, values: box(bomb.box) };
  // 5. the biggest battle
  if (digest.battles.length) {
    const b = [...digest.battles].sort((p, q) => q.stepsLost - p.stepsLost)[0];
    return { type: 'biggest-battle', variant: b.side === reader ? 'we-were-held' : 'we-held', values: box(b.box) };
  }
  // 6. nothing to report
  return { type: 'quiet', variant: 'any', values: base };
}

// Fill a headline template: the big headline in capitals, the deck with a capital first.
export function fillHeadline(template, values) {
  const fill = (text) => String(text).replace(/\{(\w+)\}/g, (all, k) => (values[k] !== undefined ? String(values[k]) : all));
  const deck = fill(template.deck || '');
  return { head: fill(template.head).toUpperCase(), deck: deck.charAt(0).toUpperCase() + deck.slice(1) };
}

// Pick one of the variant's 2–3 versions, never the same headline as last month's.
function pickTemplate(list, random, lastHead, values) {
  let i = Math.floor(random() * list.length);
  if (list.length > 1 && fillHeadline(list[i], values).head === lastHead) i = (i + 1) % list.length;
  return list[i];
}

// The versions of a headline for this paper: a type may give its own versions per
// paper ("bySide", used by the final paper so the headline always says the result,
// spun for that paper's readers); otherwise the shared "variants".
export function templatesFor(type, variant, reader) {
  const own = type.bySide && type.bySide[reader] && type.bySide[reader][variant];
  return own || type.variants[variant];
}

// Is this headline spun by the censor (a defeat dressed up)? data/headlines.json "censored".
const isCensored = (data, type, variant) => (data.headlines.censored || []).includes(`${type}:${variant}`);

// ---------------------------------------------------------------- the Butcher's Bill
// This month's casualties by nation (RULES.md §16), biggest first, and the totals for
// the reader's side and the other side. Belgium is listed under its own name.
export function monthBill(state, data, reader) {
  const nations = data.nations.nations
    .map((n) => ({ id: n.id, name: n.name, casualties: casualties(data, (state.lostThisTurn || {})[n.id] || 0).casualties, ours: n.side === reader }))
    .filter((n) => n.casualties > 0).sort((a, b) => b.casualties - a.casualties);
  const sum = (list) => list.reduce((s, n) => s + n.casualties, 0);
  return { total: sum(nations), nations, ours: sum(nations.filter((n) => n.ours)), theirs: sum(nations.filter((n) => !n.ours)) };
}

// The war's total casualties so far, all nations (earlier months + this one).
export function totalCasualties(state, data) {
  let steps = 0;
  for (const n of data.nations.nations) steps += ((state.lossesTotal || {})[n.id] || 0) + ((state.lostThisTurn || {})[n.id] || 0);
  return casualties(data, steps).casualties;
}

// A Butcher's Bill milestone passed this month and not shown before (1, 5, 10, 15
// million), as its headline, or null. Changes `state` (remembers it was shown).
function billMilestone(state, data, total) {
  const b = data.victory.butchersBill;
  state.billMilestones = state.billMilestones || [];
  const passed = (b.milestones || []).filter((m) => total >= m && !state.billMilestones.includes(m));
  if (!passed.length) return null;
  state.billMilestones.push(...passed);
  const top = Math.max(...passed);
  return b.milestoneText.replace('{millions}', String(top / 1000000));
}

// ---------------------------------------------------------------- Real Voices
// Does a quote's trigger (data/quotes.json) fire this month? `ctx` = { digest, state,
// data, type, total }. Each trigger is written as words joined by "_", with ":"
// arguments (e.g. "first_attack_in_lanes:1-3_from:1915-05"); see docs/DATA.md.
export function quoteFires(trigger, ctx) {
  const { digest, state, data } = ctx;
  const month = digest.month;
  const year = month.slice(0, 4);
  const lanesOf = (b) => laneOf(data, b.box).number;
  const arg = (name) => { const m = trigger.match(new RegExp(`${name}:([^_]+)`)); return m ? m[1] : null; };
  let m0;
  const boxNamed = (word) => data.map.boxes.find((b) => (b.name || '').toLowerCase() === word);
  if (trigger === 'game_start') return digest.turn === 1;
  if (trigger.startsWith('month:')) return month === trigger.slice(6);
  if (trigger === 'quiet_month') return ctx.type === 'quiet';
  if (trigger === 'first_unit_destroyed') return (state.unitsDestroyed || 0) > 0;
  if (trigger.startsWith('butchers_bill_total:')) return ctx.total >= Number(trigger.split(':')[1]);
  if (trigger === 'failed_attack_with_4plus_steps_lost') return digest.battles.some((b) => !b.taken && (b.attackerLost || 0) >= 4);
  m0 = trigger.match(/^attack_in_(\w+)$/);            // e.g. attack_in_mud: a terrain in its bad months
  if (m0) {
    const t = terrainTypes(data).find((x) => x.id === m0[1]);
    const months = (t && t.combat && t.combat.months) || [];
    return months.includes(Number(month.slice(5))) && digest.battles.some((b) => (boxesOf(data)[b.box].terrain || []).includes(m0[1]));
  }
  let m = trigger.match(/^first_green_(\w+)_reinforcement$/);
  if (m) return state.units.some((u) => u.nation === m[1] && u.quality === 'green');
  m = trigger.match(/^(\w+)_declares_war$/);
  if (m) return Boolean(state.usaEntry) && state.usaEntry === month && data.nations.nations.some((n) => n.id === m[1] && n.entersLater);
  m = trigger.match(/^first_(\w+)_unit_arrives$/);
  if (m) {
    const last = (state.history || [])[state.history.length - 1];
    return state.units.some((u) => u.nation === m[1]) && !((last && last.steps[m[1]]) > 0);
  }
  if (trigger.startsWith('first_attack_in_lanes:')) {
    const lanes = range(arg('lanes'));
    const from = arg('from');
    return (!from || month >= from) && digest.battles.some((b) => lanes.includes(lanesOf(b)));
  }
  m = trigger.match(/^(\w+?)_attacked_in:(\d{4})$/);
  if (m) {
    const box = boxNamed(m[1]);
    return Boolean(box) && year === m[2] && digest.battles.some((b) => b.box === box.id);
  }
  m = trigger.match(/^(\w+?)_holds_after_(\d+)_attacks$/);
  if (m) {
    const box = boxNamed(m[1]);
    if (!box || state.boxes[box.id].owner !== homeSide(data, box.id)) return false;
    const all = (state.battles || []).filter((b) => b.box === box.id && b.side !== homeSide(data, box.id));
    return all.length >= Number(m[2]) && digest.battles.some((b) => b.box === box.id);
  }
  m = trigger.match(/^(\w+?)_takes_box_in_lanes:([\d-]+)_in:(\d{4})$/);
  if (m) {
    const side = sideOfNation(data, m[1]);
    const lanes = range(m[2]);
    return year === m[3] && digest.battles.some((b) => b.taken && b.side === side && lanes.includes(lanesOf(b)));
  }
  return false;
}

// Is a trigger one quoteFires() understands? (A test checks every quote in the data.)
const TRIGGERS = [/^game_start$/, /^month:\d{4}-\d{2}$/, /^quiet_month$/, /^first_unit_destroyed$/, /^butchers_bill_total:\d+$/,
  /^failed_attack_with_4plus_steps_lost$/, /^attack_in_\w+$/, /^first_green_\w+_reinforcement$/, /^\w+_declares_war$/,
  /^first_\w+_unit_arrives$/, /^first_attack_in_lanes:[\d-]+(_from:\d{4}-\d{2})?$/, /^\w+?_attacked_in:\d{4}$/,
  /^\w+?_holds_after_\d+_attacks$/, /^\w+?_takes_box_in_lanes:[\d-]+_in:\d{4}$/];
export const knownTrigger = (trigger) => TRIGGERS.some((re) => re.test(trigger));

// Triggers that stay true once they've happened (a unit destroyed, the Bill's total, the
// first green troops): their quote can wait for a later paper if another quote fires.
const LASTING = [/^first_unit_destroyed$/, /^butchers_bill_total:/, /^first_green_/];
const lasting = (trigger) => LASTING.some((re) => re.test(trigger));

// The quote for this paper: one a month, so each gets its moment. A quote tied to this
// month comes first; a lasting one waits. Data order breaks ties. Changes `state`
// (each quote appears once per game).
function quotesFor(state, data, ctx) {
  state.quotesUsed = state.quotesUsed || [];
  const firing = data.quotes.quotes.filter((q) => !state.quotesUsed.includes(q.id) && quoteFires(q.trigger, ctx));
  const q = firing.find((x) => !lasting(x.trigger)) || firing[0];
  if (!q) return [];
  state.quotesUsed.push(q.id);
  return [q.id];
}

// ---------------------------------------------------------------- cables from abroad
// 2 or 3 real headlines for the month from data/news.json, in date order.
function cablesFor(data, month, random) {
  const list = (data.news && data.news[month]) || [];
  const want = Math.min(list.length, random() < 0.5 ? 2 : 3);
  const idx = list.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx.slice(0, want).sort((a, b) => a - b).map((i) => ({ date: list[i].date, headline: list[i].headline }));
}

// ---------------------------------------------------------------- printing
// Is there a paper to print? Only in a game with a person playing, and the data loaded.
const printing = (state, data) => Boolean(data.headlines && data.quotes) &&
  Object.values(state.controllers || {}).includes('human');

// Print this month's paper (changes `state`). Returns the paper, or null.
export function printPaper(state, data) {
  if (!printing(state, data)) return null;
  const month = currentMonth(state);
  state.papers = state.papers || [];
  if (state.papers.some((p) => p.month === month)) return null;      // once a month
  const reader = readerSide(state, data);
  const digest = monthDigest(state, data);
  const pick = chooseHeadline(digest, state, data, reader);
  const random = wordingStream(state, 1);
  const type = data.headlines.types.find((t) => t.id === pick.type);
  const last = state.papers[state.papers.length - 1];
  const template = pickTemplate(templatesFor(type, pick.variant, reader), random, last ? last.head : null, pick.values);
  const { head, deck } = fillHeadline(template, pick.values);
  const total = totalCasualties(state, data);
  const bill = monthBill(state, data, reader);
  const paper = {
    n: (state.papersPrinted || 0) + 1, month, side: reader, date: paperDate(month),
    type: pick.type, variant: pick.variant, head, deck,
    censored: isCensored(data, pick.type, pick.variant), final: Boolean(state.over),
    bill, total,
    totalWithheld: bill.ours > 0,      // the censor hides the war-to-date figure too
    milestone: billMilestone(state, data, total),
    quotes: quotesFor(state, data, { digest, state, data, type: pick.type, total }),
    cables: cablesFor(data, month, random),
  };
  state.papersPrinted = paper.n;
  state.papers.push(paper);
  if (state.papers.length > KEEP) state.papers = state.papers.slice(-KEEP);
  return paper;
}

// The Newspaper phase (turn.js): print the month's paper.
export function newspaperPhase(state, data) {
  printPaper(state, data);
}

// The papers the player hasn't read yet (oldest first), and marking them read.
export function unreadPapers(state) {
  return (state.papers || []).filter((p) => p.n > (state.papersSeen || 0));
}
export function markPaperRead(state, n) {
  return { ...state, papersSeen: Math.max(state.papersSeen || 0, n) };
}
