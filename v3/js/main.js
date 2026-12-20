// main.js — The Great War (V3): start-up, the New war screen, and the game screen's
// controller. It keeps the game state, sends every order to the engine
// (v3/js/engine/engine.js, which checks the rules) and redraws the map, the top bar
// and the sheet. Milestone G3a: the map, the top bar, buying, moving and placing.
// The battle board, saves and the end-of-war screen come in G3b.
//
// Address options: ?seed=N fixes the war's random seed; ?play=cp|entente|both and
// ?level=recruit|regular|veteran|field-marshal start a war at once (for the tests).
import * as E from './engine/engine.js';
import * as P from './play.js';
import { createMap, FRONT_LABEL } from './ui/map.js';
import * as S from './ui/sheets.js';
import { V3_LABEL } from './version.js';

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

let D = null;            // the game data (never changes)
let map = null;          // the map on screen
let s = null;            // the game state
let undo = [];           // earlier states in this step, for Undo: [{ s, arrows }]
let arrows = [];         // this step's moves, drawn on the map
let sel = null;          // the place the player has tapped: { loc, mode, picks }
let placePick = null;    // the bought piece being placed: { key, nation, unit, count }
let buyNation = null;    // the nation whose shopping list is open
let sheet = null;        // what the sheet shows: 'choice', 'step', 'place', 'report', 'nations', 'over' or null
let report = null;       // { title, lines } for the report sheet
let seenLog = 0;         // log lines already shown to the player
let busy = false;        // the computer is moving

// ---------------------------------------------------------------- start-up

async function boot() {
  const loadJson = async (file) => {
    const r = await fetch('../' + file);
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    return r.json();
  };
  const [data, picture] = await Promise.all([
    E.loadData(loadJson),
    fetch('../img/map-europe.svg').then((r) => r.text()),
  ]);
  D = data;
  map = createMap({ host: $('map'), D, picture, onTap: tapPlace, onView: showFronts });
  buildFronts();
  wireButtons();
  $('version').textContent = V3_LABEL;
  const play = params.get('play');
  if (['cp', 'entente', 'both'].includes(play)) begin(play, params.get('level') || 'regular');
  else showStart();
}

// The seed only has to be different each war; every roll then goes through the
// seeded rng (js/engine/rng.js). "?seed=1234" fixes it.
function newSeed() {
  const fixed = Number(params.get('seed'));
  if (Number.isInteger(fixed) && fixed > 0 && fixed < 2147483647) return fixed;
  return (Date.now() % 2147483646) + 1;
}

// ---------------------------------------------------------------- the New war screen

const startChoice = { play: 'cp', level: 'regular' };

function showStart() {
  const sides = [
    ['cp', 'Central Powers', 'Germany and Austria-Hungary. The computer plays the Entente.'],
    ['entente', 'Entente', 'Britain, France and Russia. The computer plays the Central Powers.'],
    ['both', 'Both sides', 'Two players on one phone, taking turns.'],
  ];
  const levels = D.ai.levels;
  $('start-body').innerHTML = `
    <fieldset><legend>You play</legend><div class="pick">${sides.map(([id, name, what]) =>
      `<button data-play="${id}" aria-pressed="${startChoice.play === id}">${name}<small>${what}</small></button>`).join('')}</div></fieldset>
    <fieldset ${startChoice.play === 'both' ? 'hidden' : ''}><legend>The computer</legend><div class="pick">${levels.map((l) =>
      `<button data-level="${l.id}" aria-pressed="${startChoice.level === l.id}">${l.name}<small>${l.bonusPP === 0 ? 'No extra PP' : `${l.bonusPP > 0 ? '+' : '−'}${Math.abs(l.bonusPP)} PP a turn for each of its major nations`}</small></button>`).join('')}</div></fieldset>
    <button class="primary" id="begin">New war</button>`;
  $('start').hidden = false;
}

function startTap(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.play) { startChoice.play = b.dataset.play; showStart(); }
  else if (b.dataset.level) { startChoice.level = b.dataset.level; showStart(); }
  else if (b.id === 'begin') begin(startChoice.play, startChoice.level);
}

function begin(play, level) {
  const control = {
    cp: play === 'entente' ? 'computer' : 'human',
    entente: play === 'cp' ? 'computer' : 'human',
  };
  const levels = { cp: level, entente: level };
  s = E.startGame(D, { seed: newSeed(), control, levels });
  $('start').hidden = true;
  undo = []; arrows = []; sel = null; placePick = null; seenLog = 0;
  map.setView('sea', false);
  startSide(true);
}

// ---------------------------------------------------------------- turns

// A side's half-turn begins (or the war has just started): let the computer play its
// sides, pass the phone between people, and show what happened.
function startSide(first = false) {
  clearStep();
  if (s.result) { showOver(); return; }
  if (s.pendingChoice) {
    // A telegram for a person (the computer answers its own inside the engine).
    if (s.control[P.choiceSide(s)] === 'human') { coverThen(P.choiceSide(s), first, () => openSheet('choice')); return; }
  }
  if (!P.humanTurn(s)) { computerTurn(); return; }
  coverThen(s.side, first, () => {
    const lines = P.logSince(s, seenLog).map((l) => l.text);
    seenLog = s.log.length;
    buyNation = P.sideNations(s, D)[0];
    if (lines.length) { report = { title: `${P.turnName(s, D)} · ${P.sideName(D, s.side)}`, lines }; openSheet('report'); }
    else openSheet('step');
  });
}

// With two people on one phone, a cover screen between their turns.
function coverThen(side, first, then) {
  const both = s.control.cp === 'human' && s.control.entente === 'human';
  if (!both || first && side === D.rules.sideOrder[0] && s.t === 0 && !s.log.length) { render(); then(); return; }
  $('cover-body').innerHTML = `<h2>${S.esc(P.sideName(D, side))}</h2>
    <p>${S.esc(P.turnName(s, D))}. Pass the phone to the ${S.esc(P.sideName(D, side))} player.</p>
    <button class="primary" id="ready">I'm ready</button>`;
  $('cover').hidden = false;
  render();
  $('ready').onclick = () => { $('cover').hidden = true; then(); render(); };
}

// The computer plays its side to the end of its half-turn, then we show what it did.
function computerTurn() {
  busy = true;
  const side = s.side;
  render();
  hint(`The ${P.sideName(D, side)} are moving…`);
  setTimeout(() => {
    try {
      s = E.playComputerSide(s, D);
    } catch (err) {
      toast('The computer could not move: ' + err.message);
      busy = false; return;
    }
    busy = false;
    hint(null);
    const lines = P.logSince(s, seenLog).map((l) => l.text);
    seenLog = s.log.length;
    if (s.result) { showOver(); return; }
    clearStep();
    buyNation = P.sideNations(s, D)[0];
    report = { title: P.sideTurn(D, side), lines: [...lines, ...s.lastReports.map((r) => P.reportText(r, D))] };
    if (s.pendingChoice && s.control[P.choiceSide(s)] === 'human') { report.then = 'choice'; }
    openSheet('report');
  }, 60);
}

function clearStep() {
  undo = []; arrows = []; sel = null; placePick = null;
}

// The main button: finish this step.
function next() {
  if (busy || !s || s.result) return;
  if (s.step === 'events') { openSheet('choice'); return; }
  const side = s.side, t = s.t;
  try {
    s = E.endStep(s, D);
  } catch (err) { toast(err.message); return; }
  clearStep();
  if (s.result) { showOver(); return; }
  if (s.side !== side || s.t !== t) { startSide(); return; }
  if (s.step === 'battles') seenLog = s.log.length;
  openSheet('step');
}

// ---------------------------------------------------------------- orders

// Do something to the game, keeping the old state for Undo.
function act(fn, arrow) {
  try {
    const before = s;
    s = fn(s);
    undo.push({ s: before, arrows: arrows.slice() });
    if (arrow) arrows.push(arrow);
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  }
}

function doUndo() {
  const last = undo.pop();
  if (!last) return;
  s = last.s; arrows = last.arrows;
  sel = sel && { ...sel, picks: {} };
  placePick = null;
  refresh();
}

// A place on the map was tapped.
function tapPlace(id) {
  if (!s || busy || s.result) return;
  // A glowing target: carry out the order.
  if (sel && targets().includes(id)) { moveTo(id); return; }
  if (placePick && placeTargetsNow().includes(id)) { placeAt(id); return; }
  if (s.step === 'place') { toast(placePick ? 'Pieces can\'t be placed there.' : 'Choose a piece to place first.'); return; }
  const modes = P.modesFor(s, D, id);
  sel = { loc: id, mode: modes.find((m) => m !== 'withdraw') || (modes.includes('withdraw') ? null : null), picks: {} };
  openSheet('place');
}

function targets() {
  if (!sel || !sel.mode) return [];
  return P.targetsFor(s, D, sel.loc, picksList(), sel.mode);
}

function picksList() {
  return Object.entries(sel.picks).filter(([, k]) => k > 0).map(([key, k]) => {
    const [nation, unit] = key.split(':');
    return { nation, unit, count: k };
  });
}

function moveTo(to) {
  const from = sel.loc, mode = sel.mode, picks = picksList();
  const kind = mode === 'attack' || (mode.startsWith('land:') && s.step === 'attack') ? 'attack' : 'move';
  if (act((x) => P.applyMove(x, D, from, to, picks, mode), { from, to, kind })) {
    sel = { loc: from, mode: P.modesFor(s, D, from).includes(mode) ? mode : P.modesFor(s, D, from)[0] || null, picks: {} };
    if (!P.movable(s, D, from).length && !P.modesFor(s, D, from).length) sel = null;
    refresh();
    toast(`${P.piecesText(Object.fromEntries(picks.map((p) => [p.unit, p.count])))} → ${P.placeName(D, to)}`, 1600);
  }
}

function placeTargetsNow() {
  return placePick ? P.placeTargets(s, D, placePick.nation, placePick.unit) : [];
}

function placeAt(id) {
  const { nation, unit, count } = placePick;
  if (act((x) => E.placeUnit(x, D, nation, unit, id, count))) {
    placePick = null;
    refresh();
  }
}

// ---------------------------------------------------------------- the sheet

function openSheet(kind) {
  sheet = kind;
  refresh();
}

function closeSheet() {
  if (sheet === 'choice') return;                 // a telegram must be answered
  if (sheet === 'report') {
    const then = report?.then;
    report = null;
    if (then === 'choice') { openSheet('choice'); return; }
    if (!P.humanTurn(s)) { sheet = null; refresh(); return; }
    openSheet('step');
    return;
  }
  if (sheet === 'place') { sel = null; openSheet(['research', 'buy', 'battles', 'place'].includes(s.step) ? 'step' : null); return; }
  sheet = null;
  refresh();
}

function sheetHtml() {
  if (!s) return '';
  if (sheet === 'choice' && s.pendingChoice) return S.choiceSheet(s, D);
  if (sheet === 'report' && report) return S.reportSheet(report.title, report.lines);
  if (sheet === 'nations') return S.nationsSheet(s, D);
  if (sheet === 'over' && s.result) return S.overSheet(s, D);
  if (sheet === 'place' && sel) return S.placeSheet(s, D, sel, P.specials(s, D, sel.loc), targets());
  if (sheet === 'step') {
    if (s.step === 'research') return S.researchSheet(s, D);
    if (s.step === 'buy') return S.buySheet(s, D, buyNation || P.sideNations(s, D)[0]);
    if (s.step === 'battles') return S.battlesSheet(s, D);
    if (s.step === 'place') return S.placeStepSheet(s, D, placePick);
  }
  return null;
}

function sheetTap(e) {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.id === 'sheet-close') { closeSheet(); return; }
  const a = b.dataset.act;
  if (!a) return;
  const d = Number(b.dataset.d || 0);
  if (['mode', 'all', 'none', 'special'].includes(a) || a.startsWith('pick:')) { if (!sel) return; }
  if (a === 'placek' && !placePick) return;
  if (a === 'answer') {
    s = E.answerEvent(s, D, b.dataset.id);
    seenLog = Math.min(seenLog, s.log.length);
    if (s.pendingChoice) { openSheet('choice'); return; }
    sheet = null;
    startSide();
  } else if (a === 'close') closeSheet();
  else if (a === 'fund') act((x) => E.fundResearch(x, D, b.dataset.n, b.dataset.id));
  else if (a === 'nation') buyNation = b.dataset.n;
  else if (a.startsWith('buy:')) {
    const [, n, u] = a.split(':');
    act((x) => (d > 0 ? E.buy(x, D, n, u, 1) : E.unbuy(x, D, n, u, 1)));
  } else if (a === 'mode') { sel.mode = b.dataset.id; if (sel.mode === 'withdraw') sel.picks = {}; }
  else if (a.startsWith('pick:')) {
    const key = a.slice(5);
    sel.picks[key] = Math.max(0, (sel.picks[key] || 0) + d);
  } else if (a === 'all' || a === 'none') {
    sel.picks = {};
    if (a === 'all') for (const p of P.movable(s, D, sel.loc)) sel.picks[p.nation + ':' + p.unit] = P.pickLimit(s, D, sel.mode, p);
  } else if (a === 'special') {
    const sp = P.specials(s, D, sel.loc).find((x) => x.id === b.dataset.id);
    if (sp && act(sp.apply)) toast(sp.label + ': done.', 1600);
  } else if (a === 'placepick') {
    const [nation, unit] = b.dataset.id.split(':');
    const w = P.waitingList(s).find((x) => x.nation === nation && x.unit === unit);
    placePick = { key: b.dataset.id, nation, unit, count: w.count };
  } else if (a === 'placek') {
    const w = P.waitingList(s).find((x) => x.nation === placePick.nation && x.unit === placePick.unit);
    placePick.count = Math.max(1, Math.min(w.count, placePick.count + d));
  } else if (a === 'again') { $('app').classList.add('no-sheet'); $('sheet').hidden = true; showStart(); return; }
  refresh();
}

// ---------------------------------------------------------------- drawing

function refresh() { render(); }

function render() {
  if (!s) return;
  // Top bar
  $('date').textContent = P.turnName(s, D);
  const who = busy ? `The ${P.sideName(D, s.side)} are moving` :
    s.result ? 'The war is over' : `${P.sideName(D, s.side)} · ${P.STEP_SHORT[s.step]}`;
  $('side').textContent = who;
  const n = buyNation && P.sideNations(s, D).includes(buyNation) ? buyNation : P.sideNations(s, D)[0];
  $('purse').innerHTML = n ? `<span class="pp">${s.treasury[n]} PP</span><span class="who">${S.esc(D.nat[n].name)}</span>` : '';
  const human = P.humanTurn(s) && !busy;
  $('next').textContent = s.step === 'events' ? 'Telegram' : (P.NEXT_LABEL[s.step] || 'Next');
  $('next').disabled = !human || s.step === 'over';
  $('undo').disabled = !undo.length || !human;
  // The strip
  const sc = P.scoreShort(s, D);
  $('score').innerHTML = `Cities: <b>CP ${sc.cp}</b> · need ${sc.need}`;
  $('income').textContent = n ? `${D.nat[n].name} income ${P.incomeText(s, D, n)}` : '';
  // Fronts
  const war = P.frontsAtWar(s, D);
  for (const b of document.querySelectorAll('#fronts button')) {
    b.querySelector('.dot').hidden = !war[b.dataset.view];
  }
  // The map
  const glow = sel ? targets() : placeTargetsNow();
  const kind = sel && (sel.mode === 'attack' || (sel.mode?.startsWith('land:') && s.step === 'attack')) ? 'attack' : 'move';
  map.render({ s, selected: sel?.loc || null, targets: glow, targetKind: kind, arrows });
  // Hint over the map
  if (!busy) {
    if (glow.length) hint(sel?.mode === 'withdraw' ? 'Tap a glowing territory to withdraw to' : 'Tap a glowing place');
    else if (P.humanTurn(s) && (s.step === 'attack' || s.step === 'moves') && !sel) hint(P.MAP_HINT[s.step]);
    else hint(null);
  }
  // The sheet
  const html = sheetHtml();
  const show = html !== null && html !== '';
  $('sheet').hidden = !show;
  $('app').classList.toggle('no-sheet', !show);
  $('sheet-close').hidden = sheet === 'choice';
  if (!show) { $('sheet-body').replaceChildren(); $('sheet-body').dataset.kind = ''; }
  if (show) {
    const body = $('sheet-body');
    const keep = body.dataset.kind === sheet ? $('sheet').scrollTop : 0;
    body.innerHTML = html;
    body.dataset.kind = sheet;
    $('sheet').scrollTop = keep;
  }
  requestAnimationFrame(() => map.redraw());
}

function showOver() {
  hint(null);
  render();
  openSheet('over');
}

function buildFronts() {
  const bar = $('fronts');
  for (const f of D.raw.map.fronts) {
    const b = document.createElement('button');
    b.innerHTML = `${FRONT_LABEL[f.id] ?? f.name}<span class="dot" hidden></span>`;
    b.dataset.view = f.id;
    b.addEventListener('click', () => map.setView(map.view === f.id && f.id !== 'sea' ? 'sea' : f.id, true));
    bar.appendChild(b);
  }
}

function showFronts(v) {
  for (const b of document.querySelectorAll('#fronts button')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
}

let toastTimer = null;
function toast(text, ms = 3000) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

function hint(text) {
  const h = $('hint');
  h.hidden = !text;
  if (text) h.textContent = text;
}

function wireButtons() {
  $('next').addEventListener('click', next);
  $('undo').addEventListener('click', doUndo);
  $('sheet').addEventListener('click', sheetTap);
  $('start').addEventListener('click', startTap);
  $('score').addEventListener('click', () => openSheet(sheet === 'nations' ? 'step' : 'nations'));
  $('income').addEventListener('click', () => openSheet(sheet === 'nations' ? 'step' : 'nations'));
  $('purse').addEventListener('click', () => {
    const list = P.sideNations(s, D);
    buyNation = list[(list.indexOf(buyNation) + 1) % list.length];
    refresh();
  });
}

boot().catch((err) => {
  document.body.innerHTML = `<p style="padding:16px">The game could not load: ${S.esc(err.message)}</p>`;
});
