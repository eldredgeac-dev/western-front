// sheets.js — what the bottom sheet (the side panel when unfolded) shows, as HTML.
// Each function returns a string; buttons carry data-act="..." and main.js answers
// the tap. Nothing here changes the game.
import * as E from '../engine/engine.js';
import * as P from '../play.js';
import { unitIcon } from './pieces.js';

// Escape text for HTML.
export function esc(t) {
  return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// A warning before something the player may not expect ('' when there is none).
function warn(text) {
  return text ? `<p class="warn">${esc(text)}</p>` : '';
}

function icon(D, n, u, size) {
  return unitIcon(u, D.nat[n].color, D.nat[n].side, size);
}

function stepper(act, value, max, min = 0) {
  return `<div class="stepper">
    <button data-act="${act}" data-d="-1" aria-label="One fewer" ${value <= min ? 'disabled' : ''}>−</button>
    <output>${value}</output>
    <button data-act="${act}" data-d="1" aria-label="One more" ${value >= max ? 'disabled' : ''}>+</button>
  </div>`;
}

// ---------------------------------------------------------------- telegram choice
// A telegram on paper with its choices below: they slide up together (CSS, .wire).
export function choiceSheet(s, D) {
  const e = D.ev[s.pendingChoice.event];
  return `<div class="wire"><div class="telegram"><div class="head">TELEGRAM — URGENT</div>
    <div class="subject">${esc(e.title.toUpperCase())}</div>
    <p>${esc(e.text)}</p>
    <p class="to">${esc(D.nat[e.chooser].name.toUpperCase())} MUST CHOOSE. STOP.</p></div>
    <div class="choice">${P.choiceOptions(s, D, e).map((o) => `<button data-act="answer" data-id="${o.id}"><b>${esc(o.name)}</b><small>${esc(o.effect)}</small></button>`).join('')}</div></div>`;
}

// ---------------------------------------------------------------- research
// The strip: a line for each nation with its project and its progress, and "change ▸", which
// opens the full sheet. orders: the player's standing orders { nation: project | 'none' }.
export function researchStrip(s, D, orders = {}, act = 'research') {
  const nations = P.sideNations(s, D).filter((n) => D.nat[n].major);
  const parts = nations.map((n) => {
    const pid = s.funded[n] || orders[n];
    const what = pid ? P.researchLine(s, D, n, pid) : 'choose';
    return `<i class="nat" style="background:${D.nat[n].color}" title="${esc(D.nat[n].name)}"></i>${esc(D.nat[n].name)}: ${esc(what)}`;
  }).map((t) => `<span class="fund">${t}</span>`);
  const label = nations.map((n) => `${D.nat[n].name}: ${P.researchLine(s, D, n, s.funded[n] || orders[n])}`).join('; ');
  return `<button class="strip-line" data-act="${act}" aria-label="Research. ${esc(label)}. Change"><span>${parts.join(' ')}</span><b>change ▸</b></button>`;
}

export function researchSheet(s, D, orders = {}) {
  const nations = P.sideNations(s, D).filter((n) => D.nat[n].major);
  let h = `<h2>Research</h2><p class="muted">${P.STEP_HELP.research} Your choice carries on each turn until you change it.</p>`;
  for (const n of nations) {
    const opts = E.researchOptions(s, D, n);
    const done = s.tech[n].map((pid) => D.proj[pid].name);
    h += `<h3>${esc(D.nat[n].name)} · ${s.treasury[n]} PP</h3>`;
    if (done.length) h += `<p class="muted">Has: ${esc(done.join(', '))}.</p>`;
    if (s.funded[n]) { h += `<p>Funded this turn: <b>${esc(D.proj[s.funded[n]].name)}</b>. Undo to change it.</p>`; continue; }
    if (!opts.length) { h += '<p class="muted">Nothing left to research.</p>'; continue; }
    const all = P.fundWarningAll(s, D, n);
    h += `${warn(all)}<div class="items">`;
    for (const pid of opts) {
      const p = D.proj[pid];
      const have = (s.progress[n] || {})[pid] || 0;
      const cost = E.researchCost(D, n, pid);
      const bar = `<span class="bar"><i style="width:${Math.round(100 * have / p.turns)}%"></i></span>${have}/${p.turns}`;
      h += `<div class="item ${orders[n] === pid ? 'on' : ''}"><span></span><div class="what"><b>${esc(p.name)}</b> ${bar}
        <small>${esc(p.effect)} ${cost} PP a turn. Historically: ${esc(p.historically)}.</small>${all ? '' : warn(P.fundWarning(s, D, n, pid))}</div>
        <button class="secondary" data-act="fund" data-n="${n}" data-id="${pid}" ${s.treasury[n] < cost ? 'disabled' : ''}>Fund</button></div>`;
    }
    h += `</div><div class="row"><button class="secondary" data-act="nofund" data-n="${n}" aria-pressed="${orders[n] === 'none'}">No research</button></div>`;
  }
  return h;
}

// ---------------------------------------------------------------- buying
export function buySheet(s, D, nation, orders = {}) {
  const nations = P.sideNations(s, D);
  let h = `${researchStrip(s, D, orders, 'rechange')}${P.starvedByResearch(s, D).map(warn).join('')}<h2>Buy</h2><div class="tabs">${nations.map((n) =>
    `<button data-act="nation" data-n="${n}" aria-pressed="${n === nation}">${esc(D.nat[n].name)} ${s.treasury[n]}</button>`).join('')}</div>`;
  const opts = E.buyOptions(s, D, nation);
  const bought = s.bought[nation] || {};
  const spent = Object.entries(bought).reduce((a, [u, k]) => a + D.cost[u] * k, 0);
  h += `<p class="total">Spent ${spent} PP · left ${s.treasury[nation]} PP</p>`;
  if (!opts.length) h += '<p class="muted">Nothing to buy.</p>';
  h += '<div class="items">';
  for (const u of opts) {
    const t = D.utype[u];
    const k = bought[u] || 0;
    const can = Math.floor(s.treasury[nation] / t.cost) + k;
    const sea = t.domain === 'sea' ? ' (at sea)' : '';
    h += `<div class="item ${k ? 'on' : ''}">${icon(D, nation, u, 36)}
      <div class="what"><b>${esc(t.name)}</b> · ${t.cost} PP
        <small>Attack ${t.attack} · defence ${t.defence} · move ${t.move}${sea}. ${esc(t.job)}</small></div>
      ${stepper(`buy:${nation}:${u}`, k, can)}</div>`;
  }
  h += '</div>';
  const thumb = D.raw.units.rulesOfThumb;
  if (thumb) h += `<p class="muted">${esc(Array.isArray(thumb) ? thumb.join(' ') : thumb)}</p>`;
  return h;
}

// ---------------------------------------------------------------- a place and its pieces
// sel: { loc, mode, picks: { 'nation:unit': count }, warning }
// Gas, stormtroopers, a general's order or attacking ships, each with its price and odds.
function specialButtons(specials) {
  return specials.map((sp) => {
    const more = [sp.detail, sp.odds].filter(Boolean).map((t) => `<small>${esc(t)}</small>`).join('');
    return `<div class="choice"><button data-act="special" data-id="${sp.id}"><b>${esc(sp.label)}</b>${more}</button></div>`;
  }).join('');
}

export function placeSheet(s, D, sel, specials, targets) {
  const loc = sel.loc;
  const sea = P.isSea(D, loc);
  const name = P.placeName(D, loc);
  let h = `<h2>${esc(name)}</h2>`;
  if (!sea) {
    const t = D.terr[loc];
    const owner = s.owner[loc];
    const flags = [t.capital && 'capital', t.vc && 'victory city', t.port && 'port'].filter(Boolean);
    const status = loc in s.contested ? ' · <b>battle goes on</b>' : E.dug(s, loc) ? ' · dug in' : '';
    h += `<p class="muted">${esc(D.nat[owner].name)}${E.active(s, owner) ? '' : ' (not in the war)'} · ${t.pp} PP${flags.length ? ' · ' + flags.join(', ') : ''}${status}</p>`;
  }
  // An attack set up here comes first: its odds, and what could still be added to it.
  const now = P.battleNow(s, D, loc);
  if (now) {
    for (const g of now.ordered) h += `<p class="ordered">Order given: ${esc(g)}. Undo takes it back.</p>`;
    h += `<p class="odds">${esc(now.chance)}</p>${specialButtons(specials)}`;
    h += now.notes.map((t) => `<p class="muted">${esc(t)}</p>`).join('');
  }
  // Every piece here, both sides.
  const all = P.stacksAt(s, loc);
  const mine = P.movable(s, D, loc);
  const others = all.filter(([n, u]) => !mine.some((m) => m.nation === n && m.unit === u));
  if (sel.mode && mine.length && sel.mode !== 'withdraw') {
    h += `<div class="modes">${P.modesFor(s, D, loc).map((m) =>
      `<button data-act="mode" data-id="${m}" aria-pressed="${m === sel.mode}">${esc(P.modeLabel(s, D, m))}</button>`).join('')}</div>`;
    h += '<div class="items">';
    for (const p of mine) {
      const key = p.nation + ':' + p.unit;
      const max = P.pickLimit(s, D, sel.mode, p);
      const k = Math.min(sel.picks[key] || 0, max);
      h += `<div class="item ${k ? 'on' : ''}">${icon(D, p.nation, p.unit, 34)}
        <div class="what"><b>${p.free} ${esc(P.TYPE_NAME[p.unit])}</b><small>${esc(D.nat[p.nation].name)}${max < p.free ? ` · up to ${max} this way` : ''}</small></div>
        ${stepper('pick:' + key, k, max)}</div>`;
    }
    h += '</div>';
    const n = Object.values(sel.picks).reduce((a, b) => a + b, 0);
    h += `<div class="row"><button class="secondary" data-act="all">All</button><button class="secondary" data-act="none">None</button>
      <span class="muted">${n ? (targets.length ? 'Now tap a glowing place.' : 'They can\'t go anywhere together that way.') : 'Choose pieces to move.'}</span></div>`;
    h += warn(sel.warning);
  } else if (mine.length && (s.step === 'attack' || s.step === 'moves')) {
    h += `<p class="muted">These pieces can't move from here in this step.</p>`;
  }
  if (P.modesFor(s, D, loc).includes('withdraw')) {
    h += `<div class="modes"><button data-act="mode" data-id="withdraw" aria-pressed="${sel.mode === 'withdraw'}">Withdraw from this battle</button></div>`;
    if (sel.mode === 'withdraw') h += `<p class="muted">${targets.length ? 'Tap a glowing territory to withdraw to.' : 'There is nowhere to withdraw to.'}</p>`;
  }
  if (!now) h += specialButtons(specials);
  const lockedHere = all.filter(([n, u, k]) => P.sideNations(s, D).includes(n) && !mine.some((m) => m.nation === n && m.unit === u));
  const listed = [...others.filter((x) => !lockedHere.includes(x))];
  if (lockedHere.length) h += `<p class="muted">Moved already: ${esc(lockedHere.map(([n, u, k]) => `${k} ${D.nat[n].adjective} ${P.TYPE_NAME[u]}`).join(', '))}.</p>`;
  if (listed.length) h += `<p>${esc(listed.map(([n, u, k]) => `${k} ${D.nat[n].adjective} ${P.TYPE_NAME[u]}`).join(', '))}.</p>`;
  if (!all.length) h += '<p class="muted">No pieces here.</p>';
  return h;
}

// ---------------------------------------------------------------- the odds before an attack
// w: P.oddsWords(); name: the target.
export function oddsSheet(name, w) {
  return `<h2>Attack ${esc(name)}?</h2>
    <p><b>Yours:</b> ${esc(w.you)}.</p>
    <p><b>Theirs:</b> ${esc(w.them)}.</p>
    ${w.notes.map((t) => `<p class="muted">${esc(t)}</p>`).join('')}
    <p class="odds">${esc(w.hits)}<br>${esc(w.chance)}</p>
    ${warn(w.slim)}${warn(w.warning)}
    <div class="row end"><button class="secondary" data-act="cancelattack">Cancel</button><button class="${w.slim ? 'secondary' : 'primary'}" data-act="confirmattack">${w.slim ? 'Attack anyway' : 'Attack'}</button></div>`;
}

// ---------------------------------------------------------------- the battle board
// One battle at a time. b: { stage: 'rolling' | 'losses' | 'result', frame, pick,
// last (the report of the battle just finished) }.
export function battleBoard(s, D, b) {
  if (b.stage === 'result' || !s.roll) return battleResult(s, D, b);
  const r = s.roll;
  const name = P.placeName(D, r.loc);
  const done = s.reports.filter((x) => !x.again).length;
  const all = done + (s.battleQueue ? s.battleQueue.length : 0);
  const rolling = b.stage === 'rolling';
  let h = `<div class="board ${rolling ? 'rolling' : ''}" data-act="skiproll">`;
  h += `<h2>${r.sea ? 'Sea battle' : 'Battle'}: ${esc(name)}</h2>`;
  h += `<p class="muted">Battle ${done + 1} of ${all} · ${esc(P.sideName(D, r.attacker))} attacking${r.round === 2 ? ' · <b>second round</b>' : ''}${r.ctx.dug ? ' · dug in' : ''}${r.ctx.gas ? ' · gas' : ''}${r.ctx.storm ? ' · stormtroopers' : ''}</p>`;
  for (const id of r.ctx.generals || []) h += `<p class="muted">${esc(D.gen[id].battle)}</p>`;
  h += diceSide(D, P.sideName(D, r.attacker), r.A, r.ra, rolling, b.frame, 0, flagNation(s, r, r.attacker));
  h += diceSide(D, P.sideName(D, E.other(r.attacker)), r.Dp, r.rd, rolling, b.frame, 50, flagNation(s, r, E.other(r.attacker)));
  h += '</div>';
  if (rolling) return h + '<p class="muted">Tap the dice to see them at once.</p>';
  h += `<div class="losses"><p class="hits">${esc(P.sideName(D, r.attacker))} ${r.ra.hits} hit${r.ra.hits === 1 ? '' : 's'} · ${esc(P.sideName(D, E.other(r.attacker)))} ${r.rd.hits}</p>`;
  if (r.sea) {
    const pv = E.lossPreview(s, D);
    h += `<div class="row spread"><p>${esc(lossWords(pv.attackerLost, P.sideName(D, r.attacker)))} ${esc(lossWords(pv.defenderLost, P.sideName(D, E.other(r.attacker))))}</p>
      <button class="primary" data-act="takelosses">Take losses</button></div></div>`;
    return h;
  }
  const c = P.lossChoice(s, D);
  const pv = E.lossPreview(s, D);
  if (c.need > 0) {
    const chosen = Object.values(b.pick).reduce((a, k) => a + k, 0);
    h += `<div class="row spread"><h3>Your losses: ${c.need} · chosen ${chosen}</h3>
      <button class="primary" data-act="takelosses" ${chosen === c.need ? '' : 'disabled'}>Take losses</button></div>`;
    h += `<p class="muted">${esc(lossWords(pv.defenderLost, P.sideName(D, E.other(r.attacker))))} Cheapest first is chosen for you; change it below.</p><div class="items">`;
    for (const [u, have] of Object.entries(c.pieces)) {
      const k = b.pick[u] || 0;
      const max = Math.min(have, k + c.need - chosen);
      h += `<div class="item ${k ? 'on' : ''}">${icon(D, flagNation(s, r, r.attacker), u, 30)}
        <div class="what"><b>${have} ${esc(P.TYPE_NAME[u])}</b><small>${D.cost[u]} PP each</small></div>
        ${stepper('loss:' + u, k, max)}</div>`;
    }
    h += '</div>';
  } else {
    h += `<div class="row spread"><p>${r.ra.hits ? 'No losses for you. ' + esc(lossWords(pv.defenderLost, P.sideName(D, E.other(r.attacker)))) : 'No losses on either side.'}</p>
      <button class="primary" data-act="takelosses">Carry on</button></div>`;
  }
  return h + '</div>';
}

function battleResult(s, D, b) {
  let h = '<h2>Battles</h2>';
  if (s.roll) {
    if (b.last) h += `<p class="result">${esc(P.reportText(b.last, D))}</p>`;
    return h + `<div class="row end"><button class="primary" data-act="nextbattle">${b.last?.again ? 'Second round' : 'Next battle'} ▸</button></div>`;
  }
  return h + battleList(s, D);
}

function battleList(s, D) {
  if (!s.reports.length) return '<p class="muted">No battles this turn.</p>';
  return `<ul class="lines">${P.mergeRounds(s.reports).map((r) => `<li>${esc(P.reportText(r, D))}</li>`).join('')}</ul>
    <p class="muted">All battles fought. Tap ${esc(P.NEXT_LABEL.battles)} to move.</p>`;
}

function lossWords(lost, who) {
  const real = Object.fromEntries(Object.entries(lost).filter(([u]) => u !== 'dn-damaged'));
  const dmg = lost['dn-damaged'] ? ` (${lost['dn-damaged']} dreadnought${lost['dn-damaged'] > 1 ? 's' : ''} damaged)` : '';
  return Object.keys(real).length ? `${who} lose ${P.piecesText(real)}${dmg}.` : `${who} lose nothing${dmg}.`;
}

// The nation whose colours a side's dice wear: the one with the most pieces there.
function flagNation(s, r, side) {
  let best = null, k = -1;
  for (const [n, us] of Object.entries(s.units[r.loc] || {})) {
    if (E.sideOf(s, n) !== side) continue;
    const t = Object.values(us).reduce((a, b) => a + b, 0);
    if (t > k) { k = t; best = n; }
  }
  return best;
}

// One side's dice, a row for each kind of piece: "6 infantry · hit on 2 ⚀⚁…".
function diceSide(D, who, prof, roll, rolling, frame, offset, nation) {
  let i = offset;
  const rows = roll.dice.map((d) => {
    const dice = d.rolls.map((f) => {
      const face = rolling ? P.rollingFace(i++, frame) : f;
      return `<span class="die ${!rolling && f <= d.on ? 'hit' : ''}">${face}</span>`;
    }).join('');
    return `<div class="dice-row">${nation ? icon(D, nation, d.u, 26) : ''}<span class="dice-what">${d.rolls.length} ${esc(P.TYPE_NAME[d.u])} · hit on ${d.on}</span><span class="dice">${dice}</span></div>`;
  }).join('');
  return `<div class="dice-side"><h3>${esc(who)}${rolling ? '' : ` · ${roll.hits} hit${roll.hits === 1 ? '' : 's'}`}</h3>${rows}</div>`;
}

export function battlesSheet(s, D) {
  return '<h2>Battles</h2>' + battleList(s, D);
}

// ---------------------------------------------------------------- placing
export function placeStepSheet(s, D, pick) {
  const list = P.waitingList(s);
  let h = `<h2>Place</h2><p class="muted">${P.STEP_HELP.place}</p>`;
  if (!list.length) return h + '<p>Nothing waiting. Tap End turn.</p>';
  h += '<div class="items">';
  for (const w of list) {
    const key = w.nation + ':' + w.unit;
    const on = pick && pick.key === key;
    const spots = P.placeTargets(s, D, w.nation, w.unit);
    h += `<div class="item ${on ? 'on' : ''}">${icon(D, w.nation, w.unit, 34)}
      <div class="what"><b>${w.count} ${esc(P.TYPE_NAME[w.unit])}</b><small>${esc(D.nat[w.nation].name)}${spots.length ? '' : ' · nowhere to place them: paid back'}</small></div>
      ${on ? stepper('placek', pick.count, w.count, 1) : `<button class="secondary" data-act="placepick" data-id="${key}" ${spots.length ? '' : 'disabled'}>Place</button>`}</div>`;
  }
  h += '</div>';
  if (pick) h += '<p class="muted">Now tap a glowing place.</p>';
  return h;
}

// ---------------------------------------------------------------- reports and nations
export function reportSheet(title, lines, summary = '', warning = '', income = []) {
  return `<h2>${esc(title)}</h2>${warn(warning)}${summary ? `<p><b>${esc(summary)}</b></p>` : ''}${income.map((t) => `<p class="muted">${esc(t)}</p>`).join('')}${lines.length ? `<ul class="lines">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="muted">Nothing new.</p>'}
    <div class="row end stay"><button class="primary" data-act="close">Carry on</button></div>`;
}

// The general in command and what he does.
function generalLine(s, D, n) {
  const g = E.generalOf(s, D, n);
  return g ? `<br><span class="general"><b>${esc(g.name)}.</b> ${esc(P.generalText(s, D, g))}</span>` : '';
}

export function nationsSheet(s, D, settings = {}) {
  let h = `<h2>The war</h2><p>${esc(E.scoreLine(s, D))} ${esc(P.countRule(D))}</p>`;
  for (const side of ['cp', 'entente']) {
    h += `<h3>${esc(P.sideName(D, side))}</h3><ul class="lines">`;
    for (const n of D.natIds.filter((x) => D.nat[x].side === side)) {
      if (!s.atWar[n] && !s.out[n]) continue;
      if (s.out[n]) { h += `<li>${esc(D.nat[n].name)}: out of the war.</li>`; continue; }
      const m = s.morale[n];
      const bar = m === undefined ? '' : `<br><span class="gauge">morale <span class="bar"><i style="width:${m * 10}%"></i></span>${m} of 10</span>`;
      h += `<li><b>${esc(D.nat[n].name)}</b>: ${s.treasury[n]} PP · income ${esc(P.incomeText(s, D, n))}${bar}${generalLine(s, D, n)}</li>`;
    }
    h += '</ul>';
  }
  h += `<h3>Your save</h3><p class="muted">The war is saved on this phone after every order. Export keeps a copy as a file (Import it from the start screen).</p>
    <div class="row"><button class="secondary" data-act="export">Export the save</button></div>
    <h3>Sound</h3><p class="muted">${settings.sound === false ? 'The sound is off: tap the speaker at the top to switch it on.' : 'The speaker at the top switches all sound off.'}</p>
    <div class="row"><button class="secondary" data-act="wind">${settings.wind ? 'Stop the background wind and far guns' : 'Play background wind and far guns'}</button></div>
    <h3>Field notes</h3><p class="muted">Tap the pencil at the top to write one. Open the list to copy them for Claude.</p>
    <div class="row"><button class="secondary" data-act="notes">Your field notes</button></div>`;
  return h;
}

// ---------------------------------------------------------------- the newspaper (G5b)
// p: E.frontPage(). STYLE.md §7: masthead, one big headline, narrow columns.
export function newspaper(p) {
  const story = (x) => `<div class="story"><h4>${esc(x.head)}</h4><p>${x.when ? `<b>${esc(x.when)}.</b> ` : ''}${esc(x.text)}</p></div>`;
  const q = p.quote;
  return `<article class="newspaper" aria-label="${esc(p.masthead)}, ${esc(p.date)}">
    <header class="mast"><p class="mast-place">${esc(p.place)}</p><h1>${esc(p.masthead)}</h1>
      <p class="mast-line"><span>${esc(p.date)}</span>${p.final ? '<span>LAST EDITION</span>' : ''}<span>${esc(p.price)}</span></p></header>
    <h2>${esc(p.head)}</h2>
    <p class="deck">${esc(p.deck)}${p.note ? ` ${esc(p.note)}` : ''}</p>
    ${p.stamp ? `<p class="censor">${esc(p.stamp)}</p>` : ''}
    <div class="columns">
      ${p.battles.length ? `<section><h3>The battles</h3>${p.battles.map(story).join('')}</section>` : ''}
      ${p.news.length ? `<section><h3>The year’s war</h3>${p.news.map(story).join('')}</section>` : ''}
      <section class="bill"><h3>Lost this year</h3><p><b>${p.losses.total} pieces.</b> ${esc(p.losses.sides)}.</p>
        ${p.losses.nations.length ? `<p>${p.losses.nations.map((x) => `${esc(x.name)} ${x.pieces}`).join(' · ')}</p>` : ''}</section>
      ${p.cables.length ? `<section><h3>Cables from abroad</h3>${p.cables.map((c) => `<p class="cable"><b>${esc(c.date)}.</b> ${esc(c.headline)}</p>`).join('')}</section>` : ''}
    </div>
    ${q ? `<blockquote><p>“${esc(q.text.replace(/[,—]$/, '…')).replace(/ \/ /g, '<br>')}”</p><footer>${esc(q.who)}, ${esc(q.when)}</footer></blockquote>` : ''}
  </article>
  <div class="paper-bar"><button class="primary" data-act="closepaper">${p.final ? 'To the report card' : 'Carry on'}</button></div>`;
}

// 2037000 → "2.04 million", 88000 → "88,000"
function people(k) {
  return k >= 1e6 ? `${Number((k / 1e6).toFixed(2))} million` : k.toLocaleString('en-GB');
}

// The end of the war: the War Office's report, over the map.
export function overCard(s, D) {
  const w = P.resultWords(s, D);
  const r = E.reportCard(s, D);
  const table = (heads, rows) => `<table><thead><tr>${heads.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const row = (cells, cls = '') => `<tr class="${cls}">${cells.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`;
  const w1 = r.worst;
  return `<article class="report"><p class="kicker">WAR OFFICE · REPORT ON THE WAR</p>
    <h2>${esc(w.title)}</h2>
    <div class="stamp">${esc(w.stamp)}</div>
    <p class="typed">${esc(w.why)}</p>
    <h3>Your war against history</h3>
    ${table(['', 'Your war', 'History'], r.timeline.map((x) => row([x.what, x.yours, x.history])))}
    <h3>City by city</h3>
    <p class="note">Who held each victory city at the end, and on 11 November 1918. Bold: not as in history.</p>
    ${table(['', 'Your war', 'History'], r.cities.map((x) => row([x.city, x.yours, x.history], x.changed ? 'changed' : '')))}
    <h3>The losses</h3>
    ${w1 ? `<p class="typed">The costliest battle: ${esc(w1.name.replace(/^The/, 'the'))}, ${esc(w1.from === w1.to ? w1.from : `${w1.from} to ${w1.to}`)}. ${w1.pieces} pieces lost.</p>` : ''}
    <p class="note">Your war in pieces, beside the soldiers who really died (estimates).</p>
    ${table(['', 'Pieces lost', 'Really died'], [...r.losses.map((x) => row([x.nation, x.pieces, x.dead ? people(x.dead) : 'not listed'])),
      row(['Central Powers', r.total.cp, ''], 'sum first'), row(['Entente', r.total.entente, ''], 'sum')])}
    </article><div class="paper-bar two"><button class="primary" data-act="again">Play again</button><button class="secondary" data-act="notes">Field notes</button></div>`;
}
