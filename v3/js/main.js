// main.js — The Great War (V3): start-up, the New war screen, and the game screen's
// controller. It keeps the game state, sends every order to the engine
// (v3/js/engine/engine.js, which checks the rules) and redraws the map, the top bar
// and the sheet. G3a: the map, the top bar, buying, moving and placing. G3b: the
// battle board, telegrams, research orders, saves and the end of the war.
//
// Address options: ?seed=N fixes the war's random seed; ?play=cp|entente|both and
// ?level=recruit|regular|veteran|field-marshal start a war at once (for the tests).
import * as E from './engine/engine.js';
import * as P from './play.js';
import { createMap, FRONT_LABEL } from './ui/map.js';
import * as S from './ui/sheets.js';
import { V3_LABEL, V3_VERSION } from './version.js';
import * as Save from './save.js';
import * as Notes from './notes.js';
import { showSlip, showList } from './ui/notes.js';
import { createSound } from '../../js/ui/sound.js';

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
let orders = {};         // standing research orders: { nation: project | 'none' }
let seenOpts = {};       // the research options when each order was given
let researchSeen = -1;   // the half-turn whose research step was last looked at
let board = null;        // the battle board: { stage, frame, pick, last }
let pendingAttack = null; // an attack waiting for the player to see the odds
let tall = false;        // the player has made the sheet bigger
let papersSeen = 0;       // newspapers the player has put down (G5b)
let incomeSeen = {};      // each nation's income at the player's last report
let savedRef = null;     // the state last saved

// The browser's storage (it can be missing or blocked: then nothing is saved).
function store() {
  try { return window.localStorage; } catch (err) { return null; }
}

// ---------------------------------------------------------------- sound (G5c)

// The switches kept on this phone: { sound, wind }. Sound is on unless switched off;
// the background wind is off unless switched on.
const settings = Save.readSettings(store());
const sound = createSound({
  version: V3_VERSION, base: '../sounds/',
  isOn: () => settings.sound !== false, background: () => Boolean(settings.wind),
});
let belled = false;      // the bell has rung for this war's end

function changeSetting(name, value) {
  settings[name] = value;
  Save.writeSettings(store(), settings);
  sound.unlock();
  sound.refresh();
  showMute();
}

// The brass speaker on the strip: crossed out when the sound is off.
function showMute() {
  const on = settings.sound !== false;
  $('mute').classList.toggle('off', !on);
  $('mute').setAttribute('aria-label', on ? 'Sound is on. Tap to switch it off' : 'Sound is off. Tap to switch it on');
}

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
      `<button data-level="${l.id}" aria-pressed="${startChoice.level === l.id}">${l.name}<small>${S.esc(l.manner)} ${l.bonusPP === 0 ? 'No extra PP.' : `${l.bonusPP > 0 ? '+' : '−'}${Math.abs(l.bonusPP)} PP a turn for each of its major nations.`}</small></button>`).join('')}</div>
      <p class="sub">PP are production points, the money each nation buys its pieces with.</p></fieldset>
    <button class="primary" id="begin">New war</button>
    ${Save.hasSave(store(), D) ? '<button class="secondary wide" id="continue">Continue the saved war</button>' : ''}
    <button class="secondary wide" id="import">Import a saved war</button>
    <button class="secondary wide" id="start-notes">Field notes</button>
    <p id="start-error" class="error" role="alert" hidden></p>`;
  $('start').hidden = false;
}

function startTap(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.play) { startChoice.play = b.dataset.play; showStart(); }
  else if (b.dataset.level) { startChoice.level = b.dataset.level; showStart(); }
  else if (b.id === 'begin') begin(startChoice.play, startChoice.level);
  else if (b.id === 'continue') { const g = Save.loadGame(store(), D); if (g) resume(g); }
  else if (b.id === 'import') $('import-file').click();
  else if (b.id === 'start-notes') openNotes();
}

// Carry on a saved (or imported) war where it stopped.
function resume(g) {
  s = g.s;
  const ui = g.ui || {};
  seenLog = Math.min(ui.seenLog ?? s.log.length, s.log.length);
  orders = ui.orders || {}; seenOpts = ui.seenOpts || {}; researchSeen = ui.researchSeen ?? -1;
  $('start').hidden = true; $('cover').hidden = true;
  clearStep(); board = null; pendingAttack = null; sheet = null;
  incomeSeen = ui.incomeSeen || {};
  papersSeen = Math.min(ui.papersSeen ?? 0, s.story.editions.length);
  belled = Boolean(s.result) && !paperDue();       // that report card has been opened before
  map.setView('sea', false);
  savedRef = s;
  if (paperDue()) { render(); showPaper(() => carryOn()); return; }
  carryOn();
}

// Where a saved war goes on from.
function carryOn() {
  if (s.result) { showOver(); return; }
  if (s.pendingChoice && s.control[P.choiceSide(s)] === 'human') { render(); openSheet('choice'); return; }
  if (!P.humanTurn(s)) { computerTurn(); return; }
  buyNation = P.sideNations(s, D)[0];
  if (s.step === 'battles' && (s.roll || s.battleQueue)) { startBoard(); return; }
  stepSheet();
}

function uiState() {
  return { incomeSeen, papersSeen, seenLog, orders, seenOpts, researchSeen };
}

// Keep the war in storage after every change (savedRef: don't save the same twice).
function persist() {
  if (!s || s === savedRef) return;
  savedRef = s;
  Save.saveGame(store(), s, uiState());
}

// Export: the save as a file (the real backup).
function exportSave() {
  download(new File([Save.saveText(s, uiState())], `great-war-${P.turnName(s, D).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, { type: 'application/json' }));
}

// Put a file in the phone's Downloads.
function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importSave(file) {
  let text;
  try { text = await file.text(); } catch (err) { toast('That file could not be read.'); return; }
  const r = Save.readSave(text, D);
  if (!r.ok) {
    if (!$('start').hidden) { const e = $('start-error'); e.textContent = r.error; e.hidden = false; } else toast(r.error, 5000);
    return;
  }
  resume(r);
  persist();
}

function begin(play, level) {
  const control = {
    cp: play === 'entente' ? 'computer' : 'human',
    entente: play === 'cp' ? 'computer' : 'human',
  };
  const levels = { cp: level, entente: level };
  s = E.startGame(D, { seed: newSeed(), control, levels });
  incomeSeen = P.incomeNow(s, D);
  Save.clearSave(store());
  $('start').hidden = true;
  undo = []; arrows = []; sel = null; placePick = null; seenLog = 0;
  orders = {}; seenOpts = {}; researchSeen = -1; board = null; pendingAttack = null; savedRef = null; papersSeen = 0; belled = false;
  map.setView('sea', false);
  startSide(true);
}

// ---------------------------------------------------------------- turns

// A side's half-turn begins (or the war has just started): let the computer play its
// sides, pass the phone between people, and show what happened.
function startSide(first = false) {
  clearStep();
  hideToast();
  if (paperDue()) { sheet = null; render(); showPaper(() => startSide(first)); return; }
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
    const income = incomeNews();
    if (lines.length || income.length) { report = { title: `${P.turnName(s, D)} · ${P.sideName(D, s.side)}`, lines, income }; openSheet('report'); }
    else stepSheet();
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
    report = { title: P.sideTurn(D, side), ...P.turnReport(s, D, lines), income: incomeNews() };
    // Show the whole map with their attacks as red arrows, until the player carries on.
    report.arrows = (s.lastAttacks || []).map((a) => ({ ...a, kind: 'attack', ends: 'land' }));
    map.setView('sea', false);
    if (s.pendingChoice && s.control[P.choiceSide(s)] === 'human') { report.then = 'choice'; }
    openSheet('report');
  }, 60);
}

// What changed the income of the player's nations since their last report, in words.
function incomeNews() {
  const news = P.incomeChanges(s, D, incomeSeen);
  const now = P.incomeNow(s, D);
  for (const n of P.sideNations(s, D)) incomeSeen[n] = now[n];
  return news;
}

function clearStep() {
  undo = []; arrows = []; sel = null; placePick = null; pendingAttack = null;
}

// Show the sheet for the step the player is on. At the research step the standing
// orders are checked first: if nothing has changed they are funded again and the
// step is skipped (Undo, or "change ▸" on the buy sheet, goes back to it).
function stepSheet() {
  if (s.step === 'research' && P.humanTurn(s) && researchSeen !== s.phaseNo) {
    researchSeen = s.phaseNo;
    const plan = P.researchPlan(s, D, orders, seenOpts);
    if (plan.skip) {
      const ok = act((x) => {
        for (const [n, pid] of plan.fund) x = E.fundResearch(x, D, n, pid);
        return E.endStep(x, D);
      });
      if (ok) { openSheet('step'); return; }
    }
  }
  if (s.step === 'battles' && s.roll) { startBoard(); return; }
  openSheet('step');
}

// Leaving the research step: what each nation funded (or not) becomes its standing
// order, until the player changes it or something new can be researched.
function keepOrders() {
  for (const n of P.sideNations(s, D).filter((x) => D.nat[x].major)) {
    orders[n] = s.funded[n] || 'none';
    seenOpts[n] = E.researchOptions(s, D, n).join(',');
  }
}

// "change ▸" on the buy sheet: back to this turn's research step.
function changeResearch() {
  const i = undo.findIndex((u) => u.s.step === 'research' && u.s.phaseNo === s.phaseNo);
  if (i < 0) { for (const n of P.sideNations(s, D)) delete orders[n]; toast('You can change research at the start of your next turn.'); return; }
  s = undo[i].s; arrows = undo[i].arrows; undo = undo.slice(0, i);
  openSheet('research');
}

// The main button: finish this step.
function next() {
  if (busy || !s || s.result) return;
  if (s.step === 'events') { openSheet('choice'); return; }
  hideToast();
  const side = s.side, t = s.t;
  if (s.step === 'research') keepOrders();
  try {
    s = s.step === 'attack' ? E.beginBattles(s, D) : E.endStep(s, D);
  } catch (err) { toast(err.message); return; }
  clearStep();
  board = null;
  if (s.result) { showOver(); return; }
  if (s.side !== side || s.t !== t) { startSide(); return; }
  if (s.step === 'battles') { startBoard(); return; }
  stepSheet();
}

// ---------------------------------------------------------------- the battle board

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let rollTimer = null;

// Show the next battle: the map goes to it and its dice roll (under a second).
function startBoard() {
  clearInterval(rollTimer);
  if (!s.roll) { board = { stage: 'result', last: board?.last || null }; openSheet('battle'); return; }
  const c = P.lossChoice(s, D);
  board = { stage: 'rolling', frame: 0, pick: c ? { ...c.pick } : {}, last: null };
  map.show(s.roll.loc);
  sound.play('barrage');
  openSheet('battle');
  if (still()) { stopRoll(); return; }
  rollTimer = setInterval(() => {
    board.frame++;
    if (board.frame >= 12) stopRoll(); else renderSheet();
  }, 60);
}

function stopRoll() {
  clearInterval(rollTimer);
  if (board && board.stage === 'rolling') {
    board.stage = 'losses';
    renderSheet();
    // Bring the losses (and Take losses) into view in a short sheet; the dice are
    // above them.
    const losses = $('sheet-body').querySelector('.losses');
    if (losses) $('sheet').scrollTop = losses.offsetTop - 4;
  }
}

function takeLosses() {
  const r = s.roll;
  if (!r) return;
  const choices = r.sea ? {} : { [r.attacker]: board.pick };
  try {
    s = E.takeLosses(s, D, choices);
  } catch (err) { toast(err.message); return; }
  board = { stage: 'result', last: s.reports[s.reports.length - 1] };
  refresh();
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

function moveTo(to, confirmed = false) {
  const from = sel.loc, mode = sel.mode, picks = picksList();
  const kind = mode === 'attack' || (mode.startsWith('land:') && s.step === 'attack') ? 'attack' : 'move';
  // An attack on enemy pieces: show the odds first, and attack only on Confirm.
  if (!confirmed && P.needsOdds(s, D, to, mode)) {
    try {
      const after = P.applyMove(s, D, from, to, picks, mode);
      pendingAttack = { to, words: { ...P.oddsWords(after, D, to), warning: P.emptyWarning(s, D, from, picks, mode) } };
      openSheet('odds');
      if (pendingAttack.words.warning || pendingAttack.words.slim) { tall = true; refresh(); }      // room for the warning and the Attack button
    } catch (err) { toast(err.message); }
    return;
  }
  pendingAttack = null;
  if (act((x) => P.applyMove(x, D, from, to, picks, mode), { from, to, kind })) {
    if (confirmed) sound.play('whistle');          // over the top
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

// Sheets the player asked for open big; the others leave the map at least half the
// screen on a folded phone (the ▴ button makes any of them bigger).
const BIG = ['choice', 'research', 'nations'];
// What each sheet sounds like when it opens (STYLE.md §9).
const SHEET_SOUND = { choice: 'telegraph', report: 'typewriter', odds: 'typewriter' };
function openSheet(kind) {
  if (kind !== sheet) tall = BIG.includes(kind);
  sheet = kind;
  if (SHEET_SOUND[kind]) sound.play(SHEET_SOUND[kind]);
  refresh();
}

function closeSheet() {
  if (sheet === 'choice') return;                 // a telegram must be answered
  if (sheet === 'odds') { pendingAttack = null; openSheet('place'); return; }
  if (sheet === 'research') { openSheet('step'); return; }
  if (sheet === 'battle' && s.roll) return;       // the battle's losses come first
  if (sheet === 'report') {
    const then = report?.then;
    report = null;
    // After the enemy's last report of the year comes the winter newspaper.
    if (paperDue()) { sheet = null; render(); showPaper(() => { if (then === 'choice') openSheet('choice'); else stepSheet(); }); return; }
    if (then === 'choice') { openSheet('choice'); return; }
    if (!P.humanTurn(s)) { sheet = null; refresh(); return; }
    stepSheet();
    return;
  }
  if (sheet === 'place') { sel = null; openSheet(['research', 'buy', 'battles', 'place'].includes(s.step) ? 'step' : null); return; }
  sheet = null;
  refresh();
}

function sheetHtml() {
  if (!s) return '';
  if (sheet === 'choice' && s.pendingChoice) return S.choiceSheet(s, D);
  if (sheet === 'report' && report) return S.reportSheet(report.title, report.lines, report.summary, P.countWarning(s, D), report.income);
  if (sheet === 'nations') return S.nationsSheet(s, D, settings);
  if (sheet === 'place' && sel) return S.placeSheet(s, D, { ...sel, warning: P.emptyWarning(s, D, sel.loc, picksList(), sel.mode) }, P.specials(s, D, sel.loc), targets());
  if (sheet === 'odds' && pendingAttack) return S.oddsSheet(P.placeName(D, pendingAttack.to), pendingAttack.words);
  if (sheet === 'battle' && board) return S.battleBoard(s, D, board);
  if (sheet === 'research' && s.step === 'research') return S.researchSheet(s, D, orders);
  if (sheet === 'step') {
    if (s.step === 'research') return S.researchStrip(s, D, orders) + `<p class="muted">Tap the line to choose, or ${S.esc(P.NEXT_LABEL.research)} to carry on.</p>`;
    if (s.step === 'buy') return S.buySheet(s, D, buyNation || P.sideNations(s, D)[0], orders);
    if (s.step === 'battles') return board ? S.battleBoard(s, D, board) : S.battlesSheet(s, D);
    if (s.step === 'place') return S.placeStepSheet(s, D, placePick);
  }
  return null;
}

function sheetTap(e) {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.id === 'sheet-close') { closeSheet(); return; }
  if (b.id === 'sheet-grow') { tall = !tall; refresh(); return; }
  const a = b.dataset.act;
  if (!a) return;
  const d = Number(b.dataset.d || 0);
  if (['mode', 'all', 'none', 'special'].includes(a) || a.startsWith('pick:')) { if (!sel) return; }
  if (a === 'placek' && !placePick) return;
  if (['takelosses', 'skiproll', 'nextbattle'].includes(a) || a.startsWith('loss:')) { if (!board) return; }
  if (a === 'answer') {
    s = E.answerEvent(s, D, b.dataset.id);
    seenLog = Math.min(seenLog, s.log.length);
    if (s.pendingChoice) { openSheet('choice'); return; }
    sheet = null;
    startSide();
  } else if (a === 'close') closeSheet();
  else if (a === 'research') { openSheet('research'); return; }
  else if (a === 'rechange') { changeResearch(); return; }
  else if (a === 'fund') { if (act((x) => E.fundResearch(x, D, b.dataset.n, b.dataset.id))) { orders[b.dataset.n] = b.dataset.id; } }
  else if (a === 'nofund') orders[b.dataset.n] = 'none';
  else if (a === 'confirmattack') { if (pendingAttack && sel) { const to = pendingAttack.to; sheet = 'place'; tall = false; moveTo(to, true); } return; }
  else if (a === 'cancelattack') { pendingAttack = null; openSheet('place'); return; }
  else if (a === 'skiproll') { if (board.stage === 'rolling') stopRoll(); return; }
  else if (a.startsWith('loss:')) { const u = a.slice(5); board.pick[u] = Math.max(0, (board.pick[u] || 0) + d); }
  else if (a === 'takelosses') { takeLosses(); return; }
  else if (a === 'nextbattle') { startBoard(); return; }
  else if (a === 'export') { exportSave(); return; }
  else if (a === 'wind') changeSetting('wind', !settings.wind);
  else if (a === 'notes') { openNotes(); return; }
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
    if (sp && act(sp.apply)) toast(sp.id.startsWith('order:') ? 'The order is given.' : sp.label + ': done.', 1600);
  } else if (a === 'placepick') {
    const [nation, unit] = b.dataset.id.split(':');
    const w = P.waitingList(s).find((x) => x.nation === nation && x.unit === unit);
    placePick = { key: b.dataset.id, nation, unit, count: w.count };
  } else if (a === 'placek') {
    const w = P.waitingList(s).find((x) => x.nation === placePick.nation && x.unit === placePick.unit);
    placePick.count = Math.max(1, Math.min(w.count, placePick.count + d));
  }
  refresh();
}

// ---------------------------------------------------------------- drawing

function refresh() { render(); }

function render() {
  if (!s) return;
  // Top bar
  $('date').textContent = P.turnName(s, D);
  // A telegram is answered for the nation it names, whoever's turn it is.
  const asked = s.pendingChoice && s.control[P.choiceSide(s)] === 'human' ? s.pendingChoice.chooser : null;
  const who = busy ? `The ${P.sideName(D, s.side)} are moving` :
    s.result ? 'The war is over' : asked ? `${D.nat[asked].name} must choose` : `${P.sideName(D, s.side)} · ${P.STEP_SHORT[s.step]}`;
  $('side').textContent = who;
  const n = asked || (buyNation && P.sideNations(s, D).includes(buyNation) ? buyNation : P.sideNations(s, D)[0]);
  $('purse').innerHTML = n ? `<span class="pp">${s.treasury[n]} PP</span><span class="who">${S.esc(D.nat[n].name)}</span>` : '';
  const human = P.humanTurn(s) && !busy;
  $('next').textContent = s.step === 'events' ? 'Telegram' : (P.NEXT_LABEL[s.step] || 'Next');
  $('next').disabled = !human || s.step === 'over';
  $('undo').disabled = !undo.length || !human;
  // The strip
  const sc = P.scoreShort(s, D);
  $('score').innerHTML = `Cities: <b>CP ${sc.cp}</b> · need ${sc.need} to win`;
  // Folded, the money above already names the nation, so the line is shorter.
  $('income').innerHTML = n ? `<span class="wide-only">${S.esc(D.nat[n].name)} income ${S.esc(P.incomeText(s, D, n))}</span><span class="narrow-only">Income ${S.esc(P.incomeShort(s, D, n))}</span>` : '';
  // Fronts
  const war = P.frontsAtWar(s, D);
  for (const b of document.querySelectorAll('#fronts button')) {
    b.querySelector('.dot').hidden = !war[b.dataset.view];
  }
  // The map
  const glow = sheet === 'odds' ? [] : sel ? targets() : placeTargetsNow();
  const kind = sel && (sel.mode === 'attack' || (sel.mode?.startsWith('land:') && s.step === 'attack')) ? 'attack' : 'move';
  const focus = sel?.loc || (sheet === 'battle' && s.roll ? s.roll.loc : null) || (sheet === 'odds' && pendingAttack ? pendingAttack.to : null);
  map.render({ s, selected: focus, targets: glow, targetKind: kind, arrows: sheet === 'report' && report?.arrows ? report.arrows : arrows });
  // Hint over the map
  if (!busy) {
    if (glow.length) {
      // The warning is said here too: on a folded phone its full words are below the pieces.
      const empty = sel && P.emptyWarning(s, D, sel.loc, picksList(), sel.mode);
      hint(sel?.mode === 'withdraw' ? 'Tap a glowing territory to withdraw to' :
        empty ? `This leaves ${P.placeName(D, sel.loc)} empty. Tap a glowing place` : 'Tap a glowing place');
    }
    else if (P.humanTurn(s) && (s.step === 'attack' || s.step === 'moves') && !sel) hint(P.MAP_HINT[s.step]);
    else hint(null);
  }
  renderSheet();
  persist();
  requestAnimationFrame(() => map.redraw());
}

// The sheet on its own (the dice redraw it many times a second).
function renderSheet() {
  const html = sheetHtml();
  const show = html !== null && html !== '';
  $('sheet').hidden = !show;
  $('sheet').classList.toggle('tall', tall);
  $('app').classList.toggle('no-sheet', !show);
  $('sheet-close').hidden = sheet === 'choice' || (sheet === 'battle' && !!s.roll);
  $('sheet-grow').setAttribute('aria-pressed', String(tall));
  $('sheet-grow').textContent = tall ? '▾' : '▴';
  if (!show) { $('sheet-body').replaceChildren(); $('sheet-body').dataset.kind = ''; }
  if (show) {
    const body = $('sheet-body');
    // A new telegram counts as a new sheet, so it always opens at its first line.
    const kind = sheet + ':' + s.step + ':' + (s.pendingChoice?.event || '');
    const keep = body.dataset.kind === kind ? $('sheet').scrollTop : 0;
    body.innerHTML = html;
    body.dataset.kind = kind;
    $('sheet').scrollTop = keep;
  }
  // ▴ only when there is more to see (never on a telegram, which must be answered).
  const more = show && ($('sheet').scrollHeight > $('sheet').clientHeight + 4 || tall);
  $('sheet-grow').hidden = !more || sheet === 'choice';
}

// ---------------------------------------------------------------- the newspaper (G5b)

const paperDue = () => s.story.editions.length > papersSeen;
let afterPaper = null;

// The latest front page lands on the desk; 'then' runs when the player puts it down.
// With two people on one phone it is the first side's paper.
function showPaper(then) {
  const both = s.control.cp === 'human' && s.control.entente === 'human';
  const reader = both || s.control.cp === 'human' ? D.rules.sideOrder[0] : D.rules.sideOrder[1];
  afterPaper = then;
  sound.play('paper');
  $('paper-body').innerHTML = S.newspaper(E.frontPage(s, D, s.story.editions.length - 1, reader));
  $('paper').hidden = false;
  $('paper').scrollTop = 0;
}

function closePaper() {
  papersSeen = s.story.editions.length;
  $('paper').hidden = true;
  $('paper-body').replaceChildren();
  Save.saveGame(store(), s, uiState());          // so a reload doesn't bring it back
  const then = afterPaper;
  afterPaper = null;
  if (then) then();
}

// The end of the war: a card over the map. Play again opens the New war screen.
function showOver() {
  hint(null);
  hideToast();
  sheet = null;
  render();
  if (paperDue()) { showPaper(showOver); return; }     // the last edition comes first
  if (!belled) sound.play('bell');                     // a single church bell, once
  belled = true;
  $('cover-body').innerHTML = S.overCard(s, D);
  $('cover').hidden = false;
  $('cover').classList.add('over');
  $('cover').scrollTop = 0;
}

function playAgain() {
  Save.clearSave(store());
  $('cover').hidden = true;
  $('cover').classList.remove('over');
  s = null; savedRef = null;
  $('app').classList.add('no-sheet'); $('sheet').hidden = true;
  showStart();
}

// ---------------------------------------------------------------- field notes (G5c)

let draft = '';          // a half-written note, kept while the player looks at the list

// The war the notes are about: the one on screen, or on the start screen the saved one.
function warNow() {
  return s ? { s, ui: uiState() } : Save.loadGame(store(), D) || { s: null, ui: {} };
}

function closeNotes() {
  $('notes').hidden = true;
  $('notes').replaceChildren();
}

// Change the notes and keep them. False (and a word to the player) if the phone won't.
function keepNotes(change) {
  return Notes.writeNotes(store(), change(Notes.readNotes(store())));
}

// The pencil slip: a new note (note = null) or a change to one. back: where it goes next.
function openSlip(note = null, back = closeNotes) {
  const tag = note || Notes.noteTag(s, D, V3_VERSION);
  showSlip($('notes'), {
    heading: 'FIELD NOTE', tag, text: note ? note.text : draft,
    saveLabel: note ? 'Keep the change' : 'File the note',
    count: note || back !== closeNotes ? null : Notes.readNotes(store()).length,
    onSave: (text) => {
      const kept = keepNotes((list) => (note ? Notes.editNote(list, note.id, text) : Notes.addNote(list, text, tag, new Date().toISOString())));
      if (!kept) { alert('This phone wouldn’t keep the note: its storage is full or blocked.'); return; }
      if (!note) draft = '';
      back();
      if (back === closeNotes) toast('Note filed.', 1600);
    },
    onCancel: () => { if (!note) draft = ''; back(); },
    onAll: (text) => { draft = text; openNotes(); },
  });
}

// The list, with Copy for Claude and the bug bundle.
function openNotes() {
  showList($('notes'), Notes.readNotes(store()), {
    back: !$('start').hidden ? 'Back to the start' : !$('cover').hidden ? 'Back to the report' : 'Back to the map',
    onNew: () => openSlip(null, openNotes),
    onEdit: (note) => openSlip(note, openNotes),
    onDelete: (note) => { keepNotes((list) => Notes.deleteNote(list, note.id)); openNotes(); },
    onCopy: copyForClaude, onBundle: giveBundle, onClose: closeNotes,
  });
}

// Copy for Claude: one block of text on the clipboard. → { ok, text }
async function copyForClaude() {
  const text = Notes.claudeText(Notes.readNotes(store()), warNow().s, D, { version: V3_VERSION, settings });
  try {
    await navigator.clipboard.writeText(text);
    return { ok: true, text };
  } catch (err) {
    return { ok: false, text };
  }
}

// The bug bundle: one file through the phone's share sheet, or a download where there is
// none. → words for the page.
async function giveBundle() {
  const war = warNow();
  const device = { userAgent: navigator.userAgent, width: window.innerWidth, height: window.innerHeight };
  const bundle = Notes.bugBundle(Notes.readNotes(store()), war.s, D, { version: V3_VERSION, settings, device, now: new Date().toISOString(), ui: war.ui });
  const file = new File([JSON.stringify(bundle)], Notes.bundleName(war.s, D), { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'The Great War bug bundle' });
      return 'Shared.';
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return '';      // the player closed the share sheet
  }
  download(file);
  return `Saved as ${file.name}.`;
}

// The top of the screen (top bar, strip, fronts) as a CSS number, so a sheet that
// opens by itself leaves the map at least half the screen.
function measureChrome() {
  const cs = getComputedStyle($('app'));
  const h = ['top', 'strip', 'fronts'].reduce((a, id) => a + $(id).offsetHeight, 0) +
    parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  document.documentElement.style.setProperty('--chrome', `${Math.round(h)}px`);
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

function hideToast() {
  clearTimeout(toastTimer);
  $('toast').hidden = true;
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
  // A phone only allows sound after a tap, so every tap makes sure it is awake.
  for (const kind of ['pointerdown', 'pointerup', 'click', 'keydown']) document.addEventListener(kind, () => sound.unlock(), { capture: true });
  $('mute').addEventListener('click', () => { changeSetting('sound', settings.sound === false); if (sheet === 'nations') renderSheet(); });
  $('note').addEventListener('click', () => openSlip());
  showMute();
  $('next').addEventListener('click', next);
  $('undo').addEventListener('click', doUndo);
  $('sheet').addEventListener('click', sheetTap);
  $('start').addEventListener('click', startTap);
  $('cover').addEventListener('click', (e) => { if (e.target.closest('[data-act=again]')) playAgain(); else if (e.target.closest('[data-act=notes]')) openNotes(); });
  $('paper').addEventListener('click', (e) => { if (e.target.closest('[data-act=closepaper]')) closePaper(); });
  $('import-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importSave(f); });
  window.addEventListener('resize', measureChrome);
  measureChrome();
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
