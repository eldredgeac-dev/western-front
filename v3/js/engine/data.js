// data.js — turns the raw data/v3/*.json files into quick lookups (the "D" object
// every engine function takes). D never changes during a game, so it is kept out of
// the saved state: the state holds only what changes.
//
//   const D = indexData({ map, units, research, events, rules, nations, scenario, generals, ai });

// The data files the V3 engine needs, by the name indexData expects.
export const DATA_FILES = {
  map: 'data/v3/map.json', units: 'data/v3/units.json', research: 'data/v3/research.json',
  events: 'data/v3/events.json', rules: 'data/v3/rules.json', nations: 'data/v3/nations.json',
  scenario: 'data/v3/scenario-1914.json', generals: 'data/v3/generals.json', ai: 'data/v3/ai.json',
  newspaper: 'data/v3/newspaper.json', news: 'data/news.json', quotes: 'data/quotes.json',   // G5b; real news and quotes are the classic game's
};

// Build a lookup { id: item } from a list of items that have an 'id'.
function byId(list) {
  const out = {};
  for (const item of list) out[item.id] = item;
  return out;
}

// Load every data file with a loader function (fetch in the browser, readFile in Node).
export async function loadData(loadJson) {
  const raw = {};
  for (const [name, file] of Object.entries(DATA_FILES)) raw[name] = await loadJson(file);
  return indexData(raw);
}

// The generals' arrivals and telegrams (§13) as events, checked after the others: first
// the men who take over by themselves, then the offers.
function generalEvents({ generals, offers }) {
  const first = generals.filter((g) => g.from && g.from !== 'start')
    .map((g) => ({ id: 'first-' + g.id, kind: 'first-general', from: g.from, nation: g.nation, general: g.id }));
  const asked = offers.map((o) => ({ ...o, kind: 'general-offer', to: o.from, chooser: o.nation,
    options: [...o.options, 'keep'].map((id) => ({ id })) }));
  return [...first, ...asked];
}

export function indexData(raw) {
  const D = {
    raw,
    rules: raw.rules, ai: raw.ai, scenario: raw.scenario,
    terr: byId(raw.map.territories),          // land territories
    seas: byId(raw.map.seas),                 // sea zones
    utype: byId(raw.units.units),             // unit types
    nat: byId(raw.nations.nations),           // nations
    proj: byId(raw.research.projects),        // research projects
    ev: byId(raw.events.events),              // events
    events: [...raw.events.events, ...generalEvents(raw.generals)],   // in the order they are checked
    generals: raw.generals.generals,          // the generals' cards (§13)
    gen: byId(raw.generals.generals),
    offers: raw.generals.offers,              // the telegrams that offer them
    paper: raw.newspaper,                     // the newspaper's words, and history for the report card
    fronts: raw.map.fronts.map((f) => f.id),
    turns: raw.rules.calendar.map((c) => c.id),
    cities: raw.rules.victory.cities,         // the victory cities (§11.3)
    straits: raw.map.straits || [],
  };
  for (const e of D.events) D.ev[e.id] = e;
  D.terrIds = Object.keys(D.terr);
  D.seaIds = Object.keys(D.seas);
  D.natIds = Object.keys(D.nat);
  D.majors = D.natIds.filter((n) => D.nat[n].major);
  D.tix = {};
  D.turns.forEach((id, i) => { D.tix[id] = i; });
  D.cost = {};
  for (const u of Object.keys(D.utype)) D.cost[u] = D.utype[u].cost;
  // Land links across water (the Channel crossing, §2): territory → [{ to, via }].
  D.ferry = {};
  for (const l of raw.map.links || []) {
    (D.ferry[l.a] = D.ferry[l.a] || []).push({ to: l.b, via: l.via });
    (D.ferry[l.b] = D.ferry[l.b] || []).push({ to: l.a, via: l.via });
  }
  checkData(D);
  return D;
}

// The turn number (0 = August 1914) of a turn id like '1915-spring'.
export function T(D, turnId) {
  if (!(turnId in D.tix)) throw new Error('unknown turn ' + turnId);
  return D.tix[turnId];
}

// Neighbours must go both ways, and every place in the scenario must exist.
export function checkData(D) {
  for (const t of Object.values(D.terr)) {
    for (const n of t.neighbours) {
      if (!D.terr[n] || !D.terr[n].neighbours.includes(t.id)) throw new Error(`map: ${t.id} → ${n} is one-way`);
    }
    for (const s of t.seas) if (!D.seas[s]) throw new Error(`map: ${t.id} touches unknown sea ${s}`);
  }
  for (const s of Object.values(D.seas)) {
    for (const n of s.neighbours) {
      if (!D.seas[n] || !D.seas[n].neighbours.includes(s.id)) throw new Error(`map: sea ${s.id} → ${n} is one-way`);
    }
  }
  for (const loc of Object.keys(D.scenario.units)) {
    if (!D.terr[loc] && !D.seas[loc]) throw new Error('scenario: unknown place ' + loc);
  }
}
