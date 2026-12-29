// play.js — what the screen needs to know about the game, worked out from the engine:
// which pieces can move from a place, where they can go, what the main button says,
// how a battle result reads in words. It never touches the page, so the tests run
// it in Node (tests/v3-tests.js).
//
// A "pick" is some pieces the player has chosen to move together:
//   { nation: 'ger', unit: 'inf', count: 2 }
// A "mode" is how they move:
//   'attack'   an attack move (attack step)
//   'move'     an other move (moves step)
//   'rail'     by rail (moves step)
//   'sea'      ships moving at sea
//   'land:<sea>'  carried by transport over that sea zone
//   'withdraw' the attacker leaves a battle (attack step; all its pieces go)
import * as E from './engine/engine.js';

// ---------------------------------------------------------------- names

export const STEP_NAME = {
  events: 'Telegram', research: 'Research', buy: 'Buy', attack: 'Attack moves',
  battles: 'Battles', moves: 'Other moves', place: 'Place', over: 'The war is over',
};

// The step's name in the top bar (short, to fit a folded phone).
export const STEP_SHORT = {
  events: 'Telegram', research: 'Research', buy: 'Buy', attack: 'Attack',
  battles: 'Battles', moves: 'Move', place: 'Place', over: 'Over',
};

// "The Entente's turn", "The Central Powers' turn"
export function sideTurn(D, side) {
  const n = sideName(D, side);
  return `The ${n}${n.endsWith('s') ? '\'' : '\'s'} turn`;
}

// What the main button in the top bar says in each step.
export const NEXT_LABEL = {
  research: 'Buy ›', buy: 'Attack ›', attack: 'Fight ›', battles: 'Move ›',
  moves: 'Place ›', place: 'End turn',
};

// One line for each step: what to do now.
export const STEP_HELP = {
  research: 'Fund one project for each nation, or none.',
  buy: 'Buy new pieces. They are placed at the end of your turn.',
  attack: 'Tap a territory with your pieces, choose them, then tap a glowing target.',
  battles: 'Every battle has been fought for one round.',
  moves: 'Move pieces that didn\'t attack. Rail moves any distance inside your own land.',
  place: 'Tap a piece you bought, then a glowing territory to place it.',
};

// The short line over the map while nothing is chosen.
export const MAP_HINT = {
  attack: 'Tap a territory with your pieces',
  moves: 'Tap a territory to move its pieces',
};

export const TYPE_NAME = { inf: 'infantry', art: 'artillery', cav: 'cavalry', tank: 'tanks', air: 'aircraft', dn: 'dreadnoughts', sub: 'U-boats', tpt: 'transports' };
export const TYPE_ONE = { inf: 'infantry', art: 'artillery', cav: 'cavalry', tank: 'tank', air: 'aircraft', dn: 'dreadnought', sub: 'U-boat', tpt: 'transport' };

export function turnName(s, D) {
  return D.rules.calendar[s.t].name;
}

export function sideName(D, side) {
  return D.raw.nations.sides.find((x) => x.id === side).name;
}

export function placeName(D, id) {
  return (D.terr[id] || D.seas[id]).name;
}

export function isSea(D, id) {
  return !!D.seas[id];
}

// "2 infantry", "1 tank"
export function piecesText(byType) {
  const parts = Object.entries(byType).filter(([, k]) => k > 0)
    .map(([u, k]) => `${k} ${k === 1 ? (TYPE_ONE[u] || u) : (TYPE_NAME[u] || u)}`);
  if (!parts.length) return 'nothing';
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

// ---------------------------------------------------------------- who is playing

// The nations of a side that are in the war now.
export function sideNations(s, D, side = s.side) {
  return D.natIds.filter((n) => E.sideOf(s, n) === side && E.active(s, n));
}

// Is it a person's turn (rather than the computer's)?
export function humanTurn(s) {
  return !s.result && s.control[s.side] === 'human';
}

// The side that must answer the waiting telegram, if any.
export function choiceSide(s) {
  return s.pendingChoice ? E.sideOf(s, s.pendingChoice.chooser) : null;
}

// ---------------------------------------------------------------- moving

// Pieces of the side to move whose turn it is that haven't moved yet, at a place:
// [{ nation, unit, free }]. Land places list land pieces; sea zones list ships.
export function movable(s, D, loc) {
  const kinds = isSea(D, loc) ? E.SEA : E.LAND;
  const out = [];
  for (const n of Object.keys(s.units[loc] || {})) {
    if (E.sideOf(s, n) !== s.side || !E.active(s, n)) continue;
    for (const u of kinds) {
      const k = E.free(s, loc, n, u);
      if (k > 0) out.push({ nation: n, unit: u, free: k });
    }
  }
  return out;
}

// The ways pieces can leave this place in the current step (see 'mode' above).
export function modesFor(s, D, loc) {
  const side = s.side;
  const out = [];
  if (s.step !== 'attack' && s.step !== 'moves') return out;
  if (isSea(D, loc)) {
    if (movable(s, D, loc).length) out.push('sea');
    return out;
  }
  if (s.step === 'attack' && s.contested[loc] === side) out.push('withdraw');
  if (!movable(s, D, loc).length) return out;
  if (s.step === 'attack') {
    if (E.friendly(s, loc, side) && !(loc in s.contested)) out.push('attack');
  } else {
    if (E.friendly(s, loc, side)) out.push('move');
    if (sideNations(s, D).some((n) => E.railLeft(s, D, n) > 0 && E.railTargets(s, D, loc, n).length)) out.push('rail');
  }
  const t = D.terr[loc];
  if (t.port && E.tside(s, loc) === side && !(loc in s.contested)) {
    for (const sea of t.seas) if (E.transportRoom(s, D, sea) > 0) out.push('land:' + sea);
  }
  return out;
}

// Do these moves, one after another, and return the new state (or throw why not).
export function applyMove(s, D, from, to, picks, mode) {
  const ps = picks.filter((p) => p.count > 0);
  if (mode === 'withdraw') return E.withdraw(s, D, from, to);
  if (!ps.length) throw new Error('Choose some pieces first.');
  if (mode === 'attack') return E.attackGroup(s, D, { from, to, pieces: ps });
  if (mode.startsWith('land:')) return E.landing(s, D, { sea: mode.slice(5), from, to, pieces: ps });
  const act = { move: E.otherMove, rail: E.railMove, sea: E.seaMove }[mode];
  if (!act) throw new Error('Unknown kind of move.');
  let next = s;
  for (const p of ps) next = act(next, D, { from, to, nation: p.nation, unit: p.unit, count: p.count });
  return next;
}

// Places these picks could go: the quick reach of each piece first, then each
// candidate is checked by really trying the move on a copy (so what glows is exactly
// what the rules allow).
export function targetsFor(s, D, from, picks, mode) {
  const ps = picks.filter((p) => p.count > 0);
  if (mode !== 'withdraw' && !ps.length) return [];
  let cands;
  const meet = (lists) => lists.reduce((a, b) => a.filter((x) => b.includes(x)));
  if (mode === 'attack') cands = meet(ps.map((p) => E.attackTargets(s, D, from, p.unit)));
  else if (mode === 'move') cands = meet(ps.map((p) => E.moveTargets(s, D, from, p.unit)));
  else if (mode === 'rail') cands = meet(ps.map((p) => E.railTargets(s, D, from, p.nation)));
  else if (mode === 'sea') cands = meet(ps.map((p) => E.seaTargets(s, D, from, p.unit)));
  else if (mode.startsWith('land:')) cands = D.terrIds.filter((t) => t !== from && D.terr[t].seas.includes(mode.slice(5)));
  else if (mode === 'withdraw') cands = D.terr[from].neighbours;
  else cands = [];
  return cands.filter((to) => {
    try { applyMove(s, D, from, to, ps, mode); return true; } catch { return false; }
  });
}

// The words on a mode's button.
export function modeLabel(s, D, mode) {
  if (mode === 'attack') return 'Attack';
  if (mode === 'move') return 'Move';
  if (mode === 'rail') {
    const left = sideNations(s, D).map((n) => E.railLeft(s, D, n)).reduce((a, b) => Math.max(a, b), 0);
    return `By rail (${left} left)`;
  }
  if (mode === 'sea') return 'Sail';
  if (mode === 'withdraw') return 'Withdraw';
  if (mode.startsWith('land:')) return `By sea: ${placeName(D, mode.slice(5))} (room ${E.transportRoom(s, D, mode.slice(5))})`;
  return mode;
}

// How many of these pieces the mode lets the player pick (transports and rail limit it).
export function pickLimit(s, D, mode, piece) {
  if (mode === 'rail') return Math.min(piece.free, E.railLeft(s, D, piece.nation));
  if (mode.startsWith('land:')) return Math.min(piece.free, E.transportRoom(s, D, mode.slice(5)));
  if (mode === 'sea') return E.SEA.includes(piece.unit) ? piece.free : 0;
  if (mode === 'attack') return E.canAttack(s, D, piece.nation) ? piece.free : 0;
  return piece.free;
}

// The other things a player can do at a place in the attack step: gas, stormtroopers,
// a general's order and attacking ships. Each is { id, label, detail, apply(s) } and only listed when it's legal.
export function specials(s, D, loc) {
  if (s.step !== 'attack') return [];
  const out = [];
  if (isSea(D, loc)) {
    out.push({ id: 'seabattle', label: 'Attack the enemy ships here', apply: (x) => E.declareSeaBattle(x, D, loc) });
  } else if (s.battles[loc]) {
    for (const n of sideNations(s, D)) {
      out.push({ id: 'gas:' + n, label: `Use ${D.nat[n].adjective} gas here`, apply: (x) => E.useGas(x, D, loc, n) });
      out.push({ id: 'storm:' + n, label: `${D.nat[n].adjective} stormtroopers here`, apply: (x) => E.useStorm(x, D, loc, n) });
      const g = E.working(s, D, n);
      if (g && g.effect.kind === 'order') out.push({ id: 'order:' + n, label: `Give ${g.name}'s order here`, detail: g.battle, apply: (x) => E.giveOrder(x, D, loc, n) });
    }
  }
  return out.filter((o) => {
    if (o.id === 'seabattle' && s.seaBattles.includes(loc)) return false;
    try {
      const after = o.apply(s);
      if (!isSea(D, loc)) o.odds = oddsChange(s, after, D, loc);
      return true;
    } catch { return false; }
  });
}

// What an order, gas or stormtroopers would do to a battle this turn: the chance of
// taking it, and the hits the enemy is expected to score (only what changes).
function oddsChange(before, after, D, loc) {
  const at = (x) => E.battleOdds(x, D, loc, E.land(x, loc, x.side), battleExtras(x, loc));
  const [a, b] = [at(before), at(after)];
  const pct = (o) => `${Math.round(100 * o.thisTurn)}%`;
  const three = (o) => `${Math.round(100 * o.withinThree)}%`;
  const hits = (o) => o.expectedHitsAgainst.toFixed(1);
  const out = [];
  if (pct(a) !== pct(b)) out.push(`Chance of taking it this turn: ${pct(a)} → ${pct(b)}.`);
  if (three(a) !== three(b)) out.push(`Within 3 turns: ${three(a)} → ${three(b)}.`);
  if (hits(a) !== hits(b)) out.push(`Hits they score on you: ${hits(a)} → ${hits(b)}.`);
  return out.join(' ') || 'It would change nothing here this turn.';
}

// A battle the player has set up in the attack step: its odds in words, or null.
export function battleNow(s, D, loc) {
  if (s.step !== 'attack' || !s.battles[loc] || !E.nland(s, loc, E.other(s.side)) || !E.nland(s, loc, s.side)) return null;
  return { ...oddsWords(s, D, loc), ordered: Object.values(s.battles[loc].orders || {}).map((id) => D.gen[id].name) };
}

// ---------------------------------------------------------------- the generals (§13)

// The answers on a telegram as { id, name, effect }. A telegram offering a general says
// what each man does, the one in command too.
export function choiceOptions(s, D, e) {
  if (e.kind !== 'general-offer') return e.options;
  const now = E.generalOf(s, D, e.nation);
  return e.options.filter((o) => !now || o.id !== now.id).map((o) => {
    if (o.id !== 'keep') return { id: o.id, name: `Appoint ${D.gen[o.id].name}`, effect: generalText(s, D, D.gen[o.id]) };
    return { id: 'keep', name: `Keep ${now.name}`, effect: generalText(s, D, now) };
  });
}

// "One more push. Once a turn, …", or what is left of him once his effect is over.
export function generalText(s, D, g) {
  const mine = E.generalOf(s, D, g.nation) === g;
  const over = mine && (!E.working(s, D, g.nation) || g.effect.kind === 'morale-now' || (g.effect.limit === 'once' && E.usedUp(s, D, g)));
  if (over && g.spent) return `${g.card}. ${g.spent}`;
  return `${g.card}. ${g.text}${mine && g.spent && g.effect.limit && E.usedUp(s, D, g) ? ' ' + g.spent : ''}`;
}

// ---------------------------------------------------------------- placing

// Bought pieces waiting to be placed: [{ nation, unit, count }]
export function waitingList(s) {
  const out = [];
  for (const [n, us] of Object.entries(s.bought)) {
    for (const [u, k] of Object.entries(us)) if (k > 0) out.push({ nation: n, unit: u, count: k });
  }
  return out;
}

export function placeTargets(s, D, n, u) {
  return D.utype[u].domain === 'sea' ? E.shipSpots(s, D, n) : E.placeSpots(s, D, n);
}

// ---------------------------------------------------------------- warnings (Gate D)

// Would these picks leave their territory with nothing to hold it, where an enemy could
// walk in on its next move? The warning in words, or null. "Could walk in" asks the
// engine's own rule for attack moves, as if it were the enemy's turn.
export function emptyWarning(s, D, from, picks, mode) {
  if (!mode || mode === 'withdraw' || isSea(D, from) || E.tside(s, from) !== s.side) return null;
  if (s.side === 'entente' && s.t === D.turns.length - 1) return null;      // nobody moves after this
  const ground = (o) => Object.entries(o).reduce((a, [u, k]) => a + (E.GROUND.includes(u) ? k : 0), 0);
  const going = picks.reduce((a, p) => a + (E.GROUND.includes(p.unit) ? p.count : 0), 0);
  if (!going || ground(E.land(s, from, s.side)) > going) return null;
  const name = placeName(D, from) + (D.terr[from].vc ? ' (a victory city)' : '');
  if (from in s.contested) return `Nobody would be left in ${name}: the enemy fighting there takes it at once.`;
  const enemy = E.other(s.side);
  const theirs = { ...s, side: enemy, captured: [] };
  const near = D.terrIds.filter((t) => E.friendly(s, t, enemy) && !(t in s.contested) &&
    Object.keys(E.land(s, t, enemy)).some((u) => E.GROUND.includes(u) && E.land(s, t, enemy)[u] > 0 && E.attackTargets(theirs, D, t, u).includes(from)));
  if (!near.length) return null;
  const where = near.length > 2 ? `${near.length} territories` : near.map((t) => placeName(D, t)).join(' or ');
  const fix = s.step === 'attack' ? 'Leave a piece, or move one in after the battles.' : 'Leave a piece behind.';
  return `Nobody would be left in ${name}. The enemy could walk in from ${where} without a battle. ${fix}`;
}

// The price of the cheapest piece: with less than this a nation can't buy anything.
const cheapest = (D) => D.cost.inf;

// The same for a whole nation: true when every project it can afford would do that, so
// the research sheet says it once and not on every line.
export function fundWarningAll(s, D, n) {
  const can = E.researchOptions(s, D, n).filter((pid) => s.treasury[n] >= E.researchCost(D, n, pid));
  return can.length > 0 && can.every((pid) => fundWarning(s, D, n, pid))
    ? `Any project leaves too little for a piece this turn (infantry cost ${cheapest(D)} PP).` : '';
}

// Funding this project would leave the nation too poor to buy a piece: words, or ''.
export function fundWarning(s, D, n, pid) {
  const left = s.treasury[n] - E.researchCost(D, n, pid);
  return left >= 0 && left < cheapest(D) ? `Leaves ${left} PP: not enough for a piece this turn (infantry cost ${cheapest(D)}).` : '';
}

// The nations whose research this turn left them too poor to buy a piece, in words, for
// the buy sheet (a standing order is funded again without asking).
export function starvedByResearch(s, D) {
  return sideNations(s, D).filter((n) => s.funded[n]).map((n) => {
    const spent = Object.entries(s.bought[n] || {}).reduce((a, [u, k]) => a + D.cost[u] * k, 0);
    const left = s.treasury[n] + spent;
    if (left >= cheapest(D)) return null;
    return `${D.nat[n].name}: research took ${E.researchCost(D, n, s.funded[n])} PP. The ${left} PP left can't buy a piece.`;
  }).filter(Boolean);
}

// Every nation's income now, to compare with at the next turn report.
export function incomeNow(s, D) {
  return Object.fromEntries(D.natIds.filter((n) => E.active(s, n)).map((n) => [n, E.incomeParts(s, D, n)]));
}

// Why each nation's income is not what it was at the last report ('before' is that
// report's incomeNow): "Germany's income 13 → 8: −5 Rhineland and Ruhr (a battle there)."
export function incomeChanges(s, D, before = {}) {
  const out = [];
  for (const n of sideNations(s, D)) {
    const was = before[n];
    const now = E.incomeParts(s, D, n);
    if (!was || was.total === now.total) continue;
    const why = [...new Set([...Object.keys(was.parts), ...Object.keys(now.parts)])]
      .map((key) => ({ key, by: (now.parts[key] || 0) - (was.parts[key] || 0), left: now.parts[key] || 0 }))
      .filter((x) => x.by).sort((a, b) => Math.abs(b.by) - Math.abs(a.by))
      .map((x) => `${x.by > 0 ? '+' : '−'}${Math.abs(x.by)} ${incomeReason(s, D, n, x)}`);
    const name = D.nat[n].name;
    out.push(`${name}${name.endsWith('s') ? '\'' : '\'s'} income ${was.total} → ${now.total}: ${why.join(', ')}.`);
  }
  return out;
}

// One reason in words. A key that isn't a territory is named in E.incomeParts.
function incomeReason(s, D, n, { key, by, left }) {
  if (D.terr[key]) {
    if (by > 0) return `from ${placeName(D, key)}`;
    return `${placeName(D, key)} (${s.owner[key] === n ? 'a battle there' : 'lost'})`;
  }
  if (key === 'capital') return left ? `the enemy holds ${placeName(D, D.nat[n].capital)}` : `${placeName(D, D.nat[n].capital)} is free`;
  if (key === 'lasting') {                          // the event that did it (events.json, "incomeWords")
    const e = D.events.map((x) => (x.nation === n && x.february) || (x.chooser === n && (x.options || []).find((o) => o.ppPerTurn)))
      .find((x) => x && x.incomeWords);
    return e ? e.incomeWords : 'lasting changes';
  }
  return { straits: 'the Straits', blockade: 'blockade', raids: 'U-boats', bonus: 'level' }[key];
}

// When the victory cities are counted, and who moves last (RULES-V3 §11.3).
export function countRule(D) {
  const V = D.rules.victory;
  return `The Central Powers win at once if they hold ${V.cpWinAtLeast} cities at the end of a turn, after the Entente have moved. ` +
    `If they never do, the cities are counted at the armistice after ${D.rules.calendar[D.turns.length - 1].name}: ${V.ententeWinAtMost} or fewer is an Entente win.`;
}

// A warning on the turn report: in any year when the Central Powers hold enough cities
// to win at the end of this turn, and in the war's last year. Null otherwise.
export function countWarning(s, D) {
  const left = D.turns.length - s.t;
  const k = E.vcs(s, D, 'cp');
  if (!s.result && s.side === 'entente' && k >= D.rules.victory.cpWinAtLeast) {
    return `The Central Powers hold ${k} cities. Unless the Entente bring them below ${D.rules.victory.cpWinAtLeast} this turn, the Central Powers win the war.`;
  }
  if (left > 3) return null;
  return `${left === 1 ? 'This is the last turn.' : `${left} turns left, this one included.`} ${countRule(D)}`;
}

// ---------------------------------------------------------------- the map's numbers

// The pieces at a place as [[nation, unit, count]], for the map chips (nations in the
// war only; the ones that haven't joined show their pieces too, greyed by hatching).
export function stacksAt(s, loc) {
  const out = [];
  for (const [n, us] of Object.entries(s.units[loc] || {})) {
    for (const u of [...E.LAND, ...E.SEA]) if (us[u] > 0) out.push([n, u, us[u]]);
  }
  return out;
}

// Pieces at a place that have moved this turn: { 'nation:unit': count }.
export function movedAt(s, loc) {
  const out = {};
  for (const [n, us] of Object.entries(s.moved[loc] || {})) {
    for (const [u, k] of Object.entries(us)) if (k > 0) out[n + ':' + u] = k;
  }
  return out;
}

// Which fronts have a battle on: { west: true, ... } (contested, or fought this turn).
export function frontsAtWar(s, D) {
  const out = {};
  for (const tid of [...Object.keys(s.contested), ...Object.keys(s.battles)]) {
    if (D.terr[tid]) out[D.terr[tid].view] = true;
  }
  for (const sea of s.seaBattles) out.sea = true;
  return out;
}

// The score in a short line for the strip: "VC 3 · need 8".
export function scoreShort(s, D) {
  const V = D.rules.victory;
  return { cp: E.vcs(s, D, 'cp'), need: V.cpWinAtLeast, ententeAtMost: V.ententeWinAtMost };
}

// The income line for one nation in words: "12 PP − 1 blockade − 2 U-boats = 9".
export function incomeText(s, D, n) {
  const L = E.incomeLine(s, D, n);
  let t = `${L.base}`;
  if (L.blockade) t += ` − ${L.blockade} blockade`;
  if (L.raids) t += ` − ${L.raids} U-boats`;
  if (L.bonus) t += ` ${L.bonus > 0 ? '+' : '−'} ${Math.abs(L.bonus)} level`;
  if (t !== String(L.total)) t += ` = ${L.total}`;
  return t;
}

// The same, short enough for a folded phone: "26 − 2 = 24", or just "15".
export function incomeShort(s, D, n) {
  const L = E.incomeLine(s, D, n);
  const change = L.total - L.base;
  return change ? `${L.base} ${change > 0 ? '+' : '−'} ${Math.abs(change)} = ${L.total}` : String(L.total);
}

// ---------------------------------------------------------------- battle results

// One battle's result in words, for the list after the battles step (G3a; the battle
// board in G3b shows it die by die).
export function reportText(rep, D) {
  const name = placeName(D, rep.loc);
  const att = sideName(D, rep.attacker);
  const dfn = sideName(D, E.other(rep.attacker));
  const lost = (o) => piecesText(Object.fromEntries(Object.entries(o).filter(([u]) => u !== 'dn-damaged')));
  let t = `${name}: ${att} lost ${lost(rep.attackerLost)}; ${dfn} lost ${lost(rep.defenderLost)}.`;
  const how = {
    captured: ` ${name} falls.`, repulsed: ' The attack fails.', contested: ' The battle goes on.',
    cleared: ' The enemy ships are gone.', 'goes on': ' The fleets fight on.',
  }[rep.outcome];
  const g = rep.again && D.gen[rep.again];
  if (g) return `${t} ${g.name} orders a second round. ${D.nat[g.nation].name} loses ${-g.effect.secondRound.morale} morale.`;
  if (rep.twoRounds) t += ` That was two rounds, on ${D.gen[rep.twoRounds].name}'s order.`;
  return t + (how || '') + (rep.notes || []).map((x) => ' ' + x).join('');
}

// Two rounds of one battle in a turn (Haig, §13) told as one: the losses added up, and
// how the second one ended.
export function mergeRounds(reps) {
  const out = [];
  const add = (a, b) => { const c = { ...a }; for (const [u, k] of Object.entries(b)) c[u] = (c[u] || 0) + k; return c; };
  for (const r of reps) {
    const first = r.round === 2 ? out.findIndex((x) => x.loc === r.loc && x.again) : -1;
    if (first < 0) { out.push(r); continue; }
    const a = out[first];
    out[first] = { ...r, twoRounds: a.again, attackerLost: add(a.attackerLost, r.attackerLost), defenderLost: add(a.defenderLost, r.defenderLost) };
  }
  return out;
}

// The report after the computer's turn, for the player it was up against: a headline
// that adds it up, then what happened without saying anything twice (a territory taken
// in a battle is told by its battle line). Returns { summary, lines }. lines: the log since the player last looked.
export function turnReport(s, D, lines) {
  const reps = mergeRounds(s.lastReports || []);
  const land = reps.filter((r) => D.terr[r.loc]);
  const sum = (o) => Object.entries(o).reduce((a, [u, k]) => a + (u === 'dn-damaged' ? 0 : k), 0);
  let summary = '';
  if (land.length) {
    const taken = land.filter((r) => r.outcome === 'captured').length;
    const yours = reps.reduce((a, r) => a + sum(r.defenderLost), 0);
    const theirs = reps.reduce((a, r) => a + sum(r.attackerLost), 0);
    summary = `They fought ${land.length} land battle${land.length === 1 ? '' : 's'} and won ${taken}. You lost ${yours} piece${yours === 1 ? '' : 's'} in all; they lost ${theirs}.`;
  }
  const told = new Set();
  for (const r of land) {
    const name = placeName(D, r.loc);
    if (r.outcome === 'captured') told.add(`${D.nat[s.owner[r.loc]].name} takes ${name}.`);
    if (r.outcome === 'repulsed') told.add(`The attack on ${name} fails.`);
  }
  // The worst news first: land lost (capitals, cities, then income), then battles still
  // going on (the costliest first), then the rest.
  const worth = (loc) => { const t = D.terr[loc]; return t ? (t.capital ? 40 : 0) + (t.vc ? 20 : 0) + t.pp : 0; };
  const rank = (r) => (r.outcome === 'captured' ? 1000 : 0) + worth(r.loc) + sum(r.defenderLost);
  const news = lines.filter((t) => !told.has(t));
  const walkedIn = news.filter((t) => / takes /.test(t));
  const fights = [...reps].sort((a, b) => rank(b) - rank(a));
  const say = (list) => list.map((r) => reportToYou(r, s, D));
  return { summary, lines: [...say(fights.filter((r) => r.outcome === 'captured')), ...walkedIn,
    ...say(fights.filter((r) => r.outcome !== 'captured')), ...news.filter((t) => !walkedIn.includes(t))] };
}

// One battle from the defending player's side, the result first: "France takes
// Alsace-Lorraine. You lost 3 infantry; they lost 2 infantry."
function reportToYou(r, s, D) {
  const lost = (o) => piecesText(Object.fromEntries(Object.entries(o).filter(([u]) => u !== 'dn-damaged')));
  const name = placeName(D, r.loc);
  const t = D.terr[r.loc];
  const flag = t && t.capital ? ' (a capital)' : t && t.vc ? ' (a victory city)' : '';
  const head = {
    captured: `${t ? D.nat[s.owner[r.loc]].name : 'The enemy'} takes ${name}${flag}.`, repulsed: `${name} holds: their attack fails.`,
    contested: `${name}: the battle goes on.`, cleared: `${name}: your ships there are gone.`, 'goes on': `${name}: the fleets fight on.`,
  }[r.outcome] || `${name}.`;
  return `${head} You lost ${lost(r.defenderLost)}; they lost ${lost(r.attackerLost)}.`;
}

// The log lines since a point (for the turn report): [{ turn, side, text }]
export function logSince(s, from) {
  return s.log.slice(from);
}

// ---------------------------------------------------------------- the battle board (G3b)

// Would this move start (or join) a battle, so the player sees the odds first?
// True when the target is an enemy territory with enemy land pieces in it.
export function needsOdds(s, D, to, mode) {
  const attacking = mode === 'attack' || (mode.startsWith('land:') && s.step === 'attack');
  if (!attacking || isSea(D, to)) return false;
  return E.nland(s, to, E.other(s.side)) > 0;
}

// The extras a battle there would have (as the engine rolls them): gas, stormtroopers,
// guns that came ashore.
export function battleExtras(s, to) {
  const b = s.battles[to] || {};
  return { gas: !!b.gas, storm: !!b.storm, landedArt: b.landedArt || 0 };
}

// The odds of an attack, after the move 'after' (the state with the pieces moved in):
// lines in words for the preview sheet.
// How many of the dug-in infantry still defend on 3 once your guns have fired.
function trenchWords(o) {
  const inf = o.defender.filter((e) => e.u === 'inf');
  const all = Math.round(inf.reduce((a, e) => a + e.n, 0));
  const on3 = Math.round(inf.filter((e) => e.on === 3).reduce((a, e) => a + e.n, 0));
  if (on3 === all) return 'Dug in: their infantry defend on 3.';
  if (!on3) return 'Dug in, but your guns cancel their trenches.';
  return `Dug in: ${on3} of their ${all} infantry defend on 3. Your guns cancel it for the rest.`;
}

export function oddsWords(after, D, to) {
  const side = after.side;
  const attacking = E.land(after, to, side);
  const o = E.battleOdds(after, D, to, attacking, battleExtras(after, to));
  const list = (prof) => prof.map((e) => `${Math.round(e.n)} ${TYPE_NAME[e.u]} hit on ${e.on}`).join(', ');
  const pct = (p) => `${Math.round(100 * p)}%`;
  const notes = [];
  if (o.dug) {
    const ex = battleExtras(after, to);
    if ((attacking.tank || 0) > 0) notes.push('Your tanks ignore the trenches.');
    else if (ex.gas) notes.push('Gas: the trenches don\'t count.');
    else if (!o.noTrenches) notes.push(trenchWords(o));
  }
  if (battleExtras(after, to).storm) notes.push('Stormtroopers: your infantry hit on 2.');
  for (const id of o.generals) notes.push(D.gen[id].battle);
  return {
    you: list(o.attacker), them: list(o.defender),
    hits: `${o.expectedHits.toFixed(1)} hits expected · they score ${o.expectedHitsAgainst.toFixed(1)}`,
    chance: `Taking it this turn: ${pct(o.thisTurn)} · within 3 turns: ${pct(o.withinThree)}`,
    notes,
    slim: slimChance(after, D, o),
  };
}

// An attack that will almost certainly not take the place: a warning in words, or null.
// On the last turn only this turn's round counts.
const SLIM = 0.1;
function slimChance(s, D, o) {
  const last = s.t === D.turns.length - 1;
  if ((last ? o.thisTurn : o.withinThree) >= SLIM) return null;
  return `Under ${100 * SLIM}% to take it${last ? ', and this is the last turn' : ', even in 3 turns'}. Bring more pieces, or attack somewhere else.`;
}

// The attacking side's pieces in the waiting roll, and how many losses it must take.
// Returns { need, pieces: { unit: count }, pick: { unit: count } (the default) }.
export function lossChoice(s, D) {
  const r = s.roll;
  if (!r || r.none || r.sea) return null;
  const pv = E.lossPreview(s, D);
  const pieces = { ...r.attPieces };
  for (const u of Object.keys(pieces)) if (!(pieces[u] > 0)) delete pieces[u];
  const have = Object.values(pieces).reduce((a, b) => a + b, 0);
  return { need: Math.min(r.rd.hits, have), pieces, pick: { ...pv.attackerLost } };
}

// A die face that changes while the dice roll: the same every time (no random), so
// the board can't disagree with itself.
export function rollingFace(i, frame) {
  return ((i * 7 + frame * 5 + Math.floor(i / 3)) % 6) + 1;
}

// ---------------------------------------------------------------- research orders (G3b)

// The project a nation is funding, in words: "Poison gas 1/2" or "nothing funded".
export function researchLine(s, D, n, pid) {
  if (!pid || pid === 'none' || !D.proj[pid]) return 'nothing funded';
  const have = (s.progress[n] || {})[pid] || 0;
  return `${D.proj[pid].name} ${have}/${D.proj[pid].turns}`;
}

// What to do at the research step with the player's standing orders
// (orders: { nation: projectId | 'none' }; seen: { nation: 'the options last time' }).
// Returns { skip, fund: [[nation, project]], changed: [nation] }: skip when every
// major nation has an order that still stands and nothing new can be researched.
export function researchPlan(s, D, orders = {}, seen = {}) {
  const fund = [];
  const changed = [];
  for (const n of sideNations(s, D).filter((x) => D.nat[x].major)) {
    const opts = E.researchOptions(s, D, n);
    const order = orders[n];
    const same = seen[n] === opts.join(',');
    if (!order || !same) { changed.push(n); continue; }
    if (order === 'none') continue;
    if (!opts.includes(order) || s.treasury[n] < E.researchCost(D, n, order)) { changed.push(n); continue; }
    fund.push([n, order]);
  }
  return { skip: changed.length === 0, fund, changed };
}

// ---------------------------------------------------------------- the end of the war (G3b)

// Who won and why, in words: { title, why }.
export function resultWords(s, D) {
  const r = s.result;
  const V = D.rules.victory;
  const names = (ids) => ids.map((t) => placeName(D, t)).join(', ');
  const nats = (ids) => ids.map((n) => D.nat[n].name).join(' and ');
  const title = r.winner === 'draw' ? 'A negotiated peace' : `${sideName(D, r.winner)} win`;
  const when = turnName({ ...s, t: r.turn ?? s.t }, D);
  const why = {
    capitals: `The Central Powers took ${names(V.cpSuddenDeath.holdAll)} and one of ${names(V.cpSuddenDeath.plusOneOf)}.`,
    berlin: `The Entente took ${names(V.ententeSuddenDeath.hold)}.`,
    collapse: r.winner === 'cp' ? `${nats(V.cpSuddenDeath.orNationsOut)} are out of the war.` : `${nats(V.ententeSuddenDeath.orNationsOut)} are out of the war.`,
    cities: `The Central Powers held ${r.cities} victory cities at the end of a full turn (${V.cpWinAtLeast} wins the war at once).`,
    armistice: `At the armistice the Central Powers held ${r.cities} victory cities (${V.cpWinAtLeast} or more is their win; ${V.ententeWinAtMost} or fewer is the Entente's).`,
  }[r.how] || '';
  // The stamp on the report card (STYLE.md §12): a person's own win or loss when one
  // side is the computer's.
  const humans = ['cp', 'entente'].filter((x) => s.control[x] === 'human');
  let stamp = r.how === 'armistice' ? 'ARMISTICE' : 'VICTORY';
  if (r.winner === 'draw') stamp = 'PEACE NEGOTIATED';
  else if (humans.length === 1 && humans[0] !== r.winner) stamp = 'DEFEAT';
  return { title, why, when, stamp };
}
