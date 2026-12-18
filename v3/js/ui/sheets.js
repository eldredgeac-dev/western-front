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
export function choiceSheet(s, D) {
  const e = D.ev[s.pendingChoice.event];
  return `<div class="telegram"><div class="head">TELEGRAM — ${esc(e.title)}</div>
    <p>${esc(e.text)}</p></div>
    <p class="muted">${esc(D.nat[e.chooser].name)} must choose.</p>
    <div class="choice">${e.options.map((o) => `<button data-act="answer" data-id="${o.id}"><b>${esc(o.name)}</b><small>${esc(o.effect)}</small></button>`).join('')}</div>`;
}

// ---------------------------------------------------------------- research
export function researchSheet(s, D) {
  const nations = P.sideNations(s, D).filter((n) => D.nat[n].major);
  let h = `<h2>Research</h2><p class="muted">${P.STEP_HELP.research}</p>`;
  for (const n of nations) {
    const opts = E.researchOptions(s, D, n);
    const done = s.tech[n].map((pid) => D.proj[pid].name);
    h += `<h3>${esc(D.nat[n].name)} · ${s.treasury[n]} PP</h3>`;
    if (done.length) h += `<p class="muted">Has: ${esc(done.join(', '))}.</p>`;
    if (s.funded[n]) { h += `<p>Funded this turn: <b>${esc(D.proj[s.funded[n]].name)}</b>.</p>`; continue; }
    if (!opts.length) { h += '<p class="muted">Nothing left to research.</p>'; continue; }
    h += '<div class="items">';
    for (const pid of opts) {
      const p = D.proj[pid];
      const have = (s.progress[n] || {})[pid] || 0;
      const cost = E.researchCost(D, n, pid);
      const bar = `<span class="bar"><i style="width:${Math.round(100 * have / p.turns)}%"></i></span>${have}/${p.turns}`;
      h += `<div class="item"><span></span><div class="what"><b>${esc(p.name)}</b> ${bar}
        <small>${esc(p.effect)} ${cost} PP a turn. Historically: ${esc(p.historically)}.</small></div>
        <button class="secondary" data-act="fund" data-n="${n}" data-id="${pid}" ${s.treasury[n] < cost ? 'disabled' : ''}>Fund</button></div>`;
    }
    h += '</div>';
  }
  return h;
}

// ---------------------------------------------------------------- buying
export function buySheet(s, D, nation) {
  const nations = P.sideNations(s, D);
  let h = `<h2>Buy</h2><div class="tabs">${nations.map((n) =>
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
// sel: { loc, mode, picks: { 'nation:unit': count } }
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
  } else if (mine.length && (s.step === 'attack' || s.step === 'moves')) {
    h += `<p class="muted">These pieces can't move from here in this step.</p>`;
  }
  if (P.modesFor(s, D, loc).includes('withdraw')) {
    h += `<div class="modes"><button data-act="mode" data-id="withdraw" aria-pressed="${sel.mode === 'withdraw'}">Withdraw from this battle</button></div>`;
    if (sel.mode === 'withdraw') h += `<p class="muted">${targets.length ? 'Tap a glowing territory to withdraw to.' : 'There is nowhere to withdraw to.'}</p>`;
  }
  for (const sp of specials) h += `<div class="modes"><button data-act="special" data-id="${sp.id}">${esc(sp.label)}</button></div>`;
  const lockedHere = all.filter(([n, u, k]) => P.sideNations(s, D).includes(n) && !mine.some((m) => m.nation === n && m.unit === u));
  const listed = [...others.filter((x) => !lockedHere.includes(x))];
  if (lockedHere.length) h += `<p class="muted">Moved already: ${esc(lockedHere.map(([n, u, k]) => `${k} ${D.nat[n].adjective} ${P.TYPE_NAME[u]}`).join(', '))}.</p>`;
  if (listed.length) h += `<p>${esc(listed.map(([n, u, k]) => `${k} ${D.nat[n].adjective} ${P.TYPE_NAME[u]}`).join(', '))}.</p>`;
  if (!all.length) h += '<p class="muted">No pieces here.</p>';
  return h;
}

// ---------------------------------------------------------------- battles (G3a: a list)
export function battlesSheet(s, D) {
  let h = '<h2>Battles</h2>';
  if (!s.reports.length) return h + '<p class="muted">No battles this turn.</p>';
  h += `<ul class="lines">${s.reports.map((r) => `<li>${esc(P.reportText(r, D))}</li>`).join('')}</ul>`;
  h += '<p class="muted">The battle board, with the dice, comes in the next update (G3b).</p>';
  return h;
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
export function reportSheet(title, lines) {
  return `<h2>${esc(title)}</h2>${lines.length ? `<ul class="lines">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="muted">Nothing new.</p>'}
    <div class="row end"><button class="primary" data-act="close">Carry on</button></div>`;
}

export function nationsSheet(s, D) {
  let h = `<h2>The war</h2><p>${esc(E.scoreLine(s, D))}</p>`;
  for (const side of ['cp', 'entente']) {
    h += `<h3>${esc(P.sideName(D, side))}</h3><ul class="lines">`;
    for (const n of D.natIds.filter((x) => D.nat[x].side === side)) {
      if (!s.atWar[n] && !s.out[n]) continue;
      if (s.out[n]) { h += `<li>${esc(D.nat[n].name)}: out of the war.</li>`; continue; }
      const m = s.morale[n];
      const bar = m === undefined ? '' : `<br><span class="gauge">morale <span class="bar"><i style="width:${m * 10}%"></i></span>${m} of 10</span>`;
      h += `<li><b>${esc(D.nat[n].name)}</b>: ${s.treasury[n]} PP · income ${esc(P.incomeText(s, D, n))}${bar}</li>`;
    }
    h += '</ul>';
  }
  return h;
}

export function overSheet(s, D) {
  const r = s.result;
  const who = r.winner === 'draw' ? 'A negotiated peace' : `${P.sideName(D, r.winner)} win`;
  return `<h2>${esc(who)}</h2><p>${esc(E.scoreLine(s, D))}</p>
    <p class="muted">The full report card comes in the next update (G3b).</p>
    <div class="row end"><button class="primary" data-act="again">Play again</button></div>`;
}
