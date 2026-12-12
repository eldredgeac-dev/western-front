// preview.js — the V3 map preview (v3-preview.html, milestone G1).
//
// Shows img/map-europe.svg with the fronts bar. The whole map is an overview:
// big territories show a unit badge, and each front's crowded territories share one
// summary badge. Tapping a front (or anything on the overview) zooms to that
// front's view, where every territory is at least 44 px and shows its name, its
// unit chips (or one badge if they don't fit) and its battlefields. Tapping a
// territory there opens a sheet about it.
//
// Everything comes from data/v3/map.json (the anchors are made by
// tools/build-map-europe.mjs). Address options: ?view=west, ?demo=crowded (sample
// stacks in the West and the Balkans), ?select=paris.

const NS = 'http://www.w3.org/2000/svg';
const params = new URLSearchParams(location.search);

const CHIP = { w: 25, h: 15, gap: 1 };      // one unit chip, in screen px
const BADGE = { w: 24, h: 16 };             // a territory's badge
const SUMMARY = { w: 32, h: 16 };           // a front's summary badge
const FRONT_LABEL = { west: 'West', east: 'East', italy: 'Italy', balkans: 'Balkans', 'middle-east': 'Middle East', sea: 'Sea' };
const TYPE_NAME = { inf: 'Infantry', art: 'Artillery', cav: 'Cavalry', tank: 'Tanks', air: 'Aircraft', dn: 'Dreadnoughts', sub: 'U-boats', tpt: 'Transports' };

// Sample stacks for ?demo=crowded: [nation, unit type, how many].
const DEMO = {
  picardy: [['fra', 'inf', 4], ['fra', 'art', 1], ['gbr', 'inf', 3], ['gbr', 'art', 1]],
  paris: [['fra', 'inf', 5], ['fra', 'art', 2]],
  champagne: [['fra', 'inf', 6], ['fra', 'art', 2], ['fra', 'cav', 1]],
  lorraine: [['fra', 'inf', 5], ['fra', 'art', 1]],
  burgundy: [['fra', 'inf', 2]],
  belgium: [['bel', 'inf', 2], ['ger', 'inf', 6], ['ger', 'art', 2]],
  rhineland: [['ger', 'inf', 8], ['ger', 'art', 3], ['ger', 'cav', 1]],
  alsace: [['ger', 'inf', 6], ['ger', 'art', 2]],
  london: [['gbr', 'inf', 4], ['gbr', 'art', 1]],
  'north-sea': [['gbr', 'dn', 4], ['gbr', 'tpt', 1]],
  serbia: [['srb', 'inf', 4]],
  bosnia: [['aut', 'inf', 4], ['aut', 'art', 1]],
  hungary: [['aut', 'inf', 5], ['aut', 'art', 2], ['aut', 'cav', 1]],
  bulgaria: [['bul', 'inf', 3]],
  romania: [['rom', 'inf', 3]],
  greece: [['gre', 'inf', 1], ['gbr', 'inf', 2]],
  berlin: [['ger', 'inf', 4]],
  galicia: [['aut', 'inf', 6]],
  poland: [['rus', 'inf', 7], ['rus', 'art', 1]],
};

let map, nations, svg, marks, view = 'sea', selected = null;
const stacks = params.get('demo') === 'crowded' ? DEMO : {};

// ---------------------------------------------------------------- start

async function start() {
  const [m, n, picture] = await Promise.all([
    fetch('./data/v3/map.json').then((r) => r.json()),
    fetch('./data/v3/nations.json').then((r) => r.json()),
    fetch('./img/map-europe.svg').then((r) => r.text()),
  ]);
  map = m; nations = Object.fromEntries(n.nations.map((x) => [x.id, x]));
  document.getElementById('map').innerHTML = picture;
  svg = document.querySelector('#map svg');
  svg.removeAttribute('width'); svg.removeAttribute('height');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  marks = el('g', { id: 'marks' }, svg);
  hatchNeutrals();
  buildFrontsBar();
  svg.addEventListener('click', onTap);
  document.getElementById('sheet-close').addEventListener('click', () => select(null));
  window.addEventListener('resize', () => renderMarks());
  setView(params.get('view') ?? 'sea', false);
  select(params.get('select'));
}

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

// ---------------------------------------------------------------- fronts bar and views

function buildFrontsBar() {
  const bar = document.getElementById('fronts');
  for (const f of map.fronts) {
    const b = document.createElement('button');
    b.textContent = FRONT_LABEL[f.id] ?? f.name;
    b.dataset.view = f.id;
    b.addEventListener('click', () => setView(view === f.id && f.id !== 'sea' ? 'sea' : f.id, true));
    bar.appendChild(b);
  }
}

function frontById(id) { return map.fronts.find((f) => f.id === id); }

// Zoom to a view: its viewBox from map.json (the whole map for 'sea').
function setView(v, animate) {
  view = v;
  for (const b of document.querySelectorAll('#fronts button')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
  const to = frontById(v).viewBox;
  const from = svg.getAttribute('viewBox').split(/[ ,]+/).map(Number);
  marks.replaceChildren();
  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { setBox(to); renderMarks(); return; }
  const t0 = performance.now(), ms = 450;
  const step = (now) => {
    const t = Math.min(1, (now - t0) / ms), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    setBox(from.map((a, i) => a + (to[i] - a) * e));
    if (t < 1) requestAnimationFrame(step); else renderMarks();
  };
  requestAnimationFrame(step);
}
function setBox(b) { svg.setAttribute('viewBox', b.map((n) => n.toFixed(2)).join(' ')); }

// Screen px per map unit right now.
function zoom() {
  const r = svg.getBoundingClientRect();
  const [, , w, h] = svg.getAttribute('viewBox').split(/[ ,]+/).map(Number);
  return Math.min(r.width / w, r.height / h);
}

// ---------------------------------------------------------------- names, badges, chips

function places() { return [...map.territories, ...map.seas]; }
function isSea(p) { return map.seas.includes(p); }

function renderMarks() {
  marks.replaceChildren();
  const px = 1 / zoom();
  sizeCities(px);
  sizePatterns(px);
  if (view === 'sea') renderOverview(px); else renderFront(px);
}

function renderFront(px) {
  for (const p of places().filter((q) => q.view === view)) {
    for (const [name, at] of Object.entries(p.battlefieldAt ?? {})) text(at, name, 'battle', px);
    text(p.label, mapName(p), isSea(p) ? 'sea' : 'name', px);
    drawPieces(p, p.pieces, px);
  }
}

function renderOverview(px) {
  const crowded = {};
  for (const p of places()) {
    const o = p.overview;
    if (o.label) text(o.label, mapName(p), isSea(p) ? 'sea' : 'name', px);
    if (o.pieces) drawPieces(p, o.pieces, px);
    else if (o.badge) { const n = count(p); if (n) badge(o.badge, n, sideColour(p), px, BADGE, null, topSide(p)); }
    else (crowded[p.view] ??= []).push(p);
  }
  for (const f of map.fronts) {
    if (!f.summaryBadge) continue;
    const n = (crowded[f.id] ?? []).reduce((s, p) => s + count(p), 0);
    if (!n) continue;
    const g = badge(f.summaryBadge, n, '#2B241C', px, SUMMARY, `${FRONT_LABEL[f.id]}: ${n}`);
    g.dataset.view = f.id;
  }
}

// Keep the city stars and victory-city roundels the same size on screen at every
// zoom (they are drawn in map units in img/map-europe.svg).
// (The same scales as CITY_SCALE in tools/europe-layout.mjs, which keeps names clear of them.)
function sizeCities(px) {
  const k = view === 'sea' ? 1.6 : 2.6;
  for (const c of svg.querySelectorAll('#cities > *')) {
    const b = c.getBBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    c.setAttribute('transform', `translate(${x} ${y}) scale(${k * px}) translate(${-x} ${-y})`);
  }
}

// Keep the hatching (sea, neutral countries, nations not yet at war) the same size on
// screen at every zoom, as on the whole map.
function sizePatterns(px) {
  const turn = { 'sea-hatch': '', 'neutral-hatch': 'rotate(45) ', 'join-hatch': 'rotate(-45) ' };
  for (const [id, r] of Object.entries(turn)) svg.getElementById(id)?.setAttribute('patternTransform', `${r}scale(${px})`);
}

// Hatch the territories of nations not yet in the war (at the start: the Ottomans,
// Italy, Belgium, Bulgaria, Romania, Greece). A copy of each shape with ink lines is
// laid over it; taps go through to the shape underneath.
function hatchNeutrals() {
  const over = el('g', { id: 'joining', 'pointer-events': 'none' });
  svg.getElementById('territories').after(over);
  for (const t of map.territories) {
    if (nations[t.owner]?.atWar) continue;
    const copy = svg.getElementById('t-' + t.id).cloneNode();
    copy.removeAttribute('id'); copy.removeAttribute('class');
    copy.setAttribute('fill', 'url(#join-hatch)');
    over.appendChild(copy);
  }
}

function mapName(p) {
  const short = { picardy: 'Picardy', burgundy: 'Burgundy', lorraine: 'Lorraine', rhineland: 'Rhineland', 'east-prussia': 'E. Prussia', tyrol: 'Tyrol', venetia: 'Venetia', 'baltic-lands': 'Baltic', poland: 'Poland', syria: 'Syria', egypt: 'Egypt', channel: 'Atlantic', baltic: 'Baltic Sea', med: 'Mediterranean' };
  return short[p.id] ?? p.name;
}

// A name or battlefield, the same size on screen at every zoom.
function text([x, y], s, kind, px) {
  const t = el('text', { x, y, class: 'mark-' + kind, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, marks);
  const style = {
    name: `font: 11px "IM Fell English SC"; letter-spacing: 0.6px; fill: #2B241C;`,
    sea: `font: italic 11px "IM Fell English"; letter-spacing: 0.3px; fill: #2B241C;`,
    battle: `font: italic 11px "IM Fell English"; fill: #8E1B1B;`,
  }[kind];
  t.setAttribute('style', style);
  // Write at 11 px on screen: scale the text down by the zoom.
  t.setAttribute('transform', `translate(${x} ${y}) scale(${px}) translate(${-x} ${-y})`);
  t.setAttribute('paint-order', 'stroke');
  t.setAttribute('stroke', '#E8DCC0'); t.setAttribute('stroke-width', '3'); t.setAttribute('stroke-opacity', '0.7');
  t.textContent = s;
  return t;
}

// How many units in a place, and the colour of whoever has most there.
function count(p) { return (stacks[p.id] ?? []).reduce((s, [, , n]) => s + n, 0); }
function topSide(p) {
  const by = {};
  for (const [nat, , n] of stacks[p.id] ?? []) by[nations[nat].side] = (by[nations[nat].side] ?? 0) + n;
  return Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0];
}
function sideColour(p) {
  const by = {};
  for (const [nat, , n] of stacks[p.id] ?? []) by[nat] = (by[nat] ?? 0) + n;
  const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  return top ? nations[top[0]].color : '#6E6253';
}

// A badge: a rounded box with a number, centred at `at` (map units).
function badge([x, y], n, fill, px, size = BADGE, title, side) {
  const g = el('g', { class: 'badge', transform: `translate(${x} ${y}) scale(${px})` }, marks);
  frame(g, -size.w / 2, -size.h / 2, size.w, size.h, fill, side);
  const t = el('text', { x: 0, y: 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central', style: `font: 600 11px "Source Serif 4"; fill: ${inkOn(fill)};` }, g);
  t.textContent = String(n);
  if (title) el('title', {}, g).textContent = title;
  return g;
}

// A place's units in its piece box: one chip per nation and type if they fit,
// otherwise one badge per side.
function drawPieces(p, [bx, by, bw, bh], px) {
  const list = stacks[p.id] ?? [];
  if (!list.length) return;
  const w = bw / px, h = bh / px;               // the box in screen px
  const cols = Math.floor((w + CHIP.gap) / (CHIP.w + CHIP.gap)), rows = Math.floor((h + CHIP.gap) / (CHIP.h + CHIP.gap));
  if (list.length <= cols * rows) {
    const usedCols = Math.min(cols, list.length), usedRows = Math.ceil(list.length / usedCols);
    const ox = bx + (bw - (usedCols * (CHIP.w + CHIP.gap) - CHIP.gap) * px) / 2;
    const oy = by + (bh - (usedRows * (CHIP.h + CHIP.gap) - CHIP.gap) * px) / 2;
    list.forEach(([nat, type, n], i) => {
      const cx = ox + (i % usedCols) * (CHIP.w + CHIP.gap) * px, cy = oy + Math.floor(i / usedCols) * (CHIP.h + CHIP.gap) * px;
      chip(cx, cy, nat, type, n, px);
    });
    return;
  }
  // Too many: one badge per side, side by side.
  const sides = {};
  for (const [nat, , n] of list) { const s = nations[nat].side; sides[s] = sides[s] ?? { n: 0, nat }; sides[s].n += n; }
  const entries = Object.entries(sides);
  const bw1 = entries.length > 1 ? 20 : BADGE.w;      // two sides fit a 44 px box
  entries.forEach(([side, s], i) => {
    const off = (i - (entries.length - 1) / 2) * (bw1 + 4) * px;
    badge([bx + bw / 2 + off, by + bh / 2], s.n, nations[s.nat].color, px, { w: bw1, h: BADGE.h }, null, side);
  });
}

// One unit chip: a wargame unit symbol and how many, in the nation's colour.
function chip(x, y, nat, type, n, px) {
  const g = el('g', { class: 'chip', transform: `translate(${x} ${y}) scale(${px})` }, marks);
  const fill = nations[nat].color;
  frame(g, 0, 0, CHIP.w, CHIP.h, fill, nations[nat].side);
  unitSymbol(g, type, inkOn(fill));
  const t = el('text', { x: CHIP.w - 2.5, y: CHIP.h / 2 + 0.5, 'text-anchor': 'end', 'dominant-baseline': 'central', style: `font: 600 11px "Source Serif 4"; fill: ${inkOn(fill)};` }, g);
  t.textContent = String(n);
  el('title', {}, g).textContent = `${nations[nat].name}: ${n} ${TYPE_NAME[type] ?? type}`;
}

// A chip's or badge's body with its side marker: a thin ink outline, then a rim, light
// (telegram) for the Entente and dark (leather) for the Central Powers.
const RIM = { entente: '#F1E6C8', cp: '#221D18' };
function frame(g, x, y, w, h, fill, side) {
  el('rect', { x: x - 1, y: y - 1, width: w + 2, height: h + 2, rx: 3, fill: '#2B241C' }, g);
  el('rect', { x: x + 0.75, y: y + 0.75, width: w - 1.5, height: h - 1.5, rx: 2, fill, stroke: RIM[side] ?? '#6E6253', 'stroke-width': 1.5 }, g);
}

// Ink or paper writing, whichever reads better on this colour.
function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#2B241C' : '#F1E6C8';
}

// The symbol inside a chip (an 11 × 8 box at 2,3.5): infantry ✕, cavalry ╱,
// artillery •, tanks ⬭; ships and aircraft get a simple outline.
function unitSymbol(g, type, ink) {
  const s = { fill: 'none', stroke: ink, 'stroke-width': 1 };
  const box = () => el('rect', { x: 2, y: 3.5, width: 11, height: 8, ...s }, g);
  if (type === 'inf') { box(); el('path', { d: 'M2 3.5L13 11.5M13 3.5L2 11.5', ...s }, g); }
  else if (type === 'cav') { box(); el('path', { d: 'M2 11.5L13 3.5', ...s }, g); }
  else if (type === 'art') { box(); el('circle', { cx: 7.5, cy: 7.5, r: 1.6, fill: ink }, g); }
  else if (type === 'tank') { box(); el('rect', { x: 4, y: 5.5, width: 7, height: 4, rx: 2, ...s }, g); }
  else if (type === 'dn' || type === 'tpt' || type === 'sub') el('path', { d: 'M2 9.5H13L11.5 12H3.5ZM6 9.5V6.5H9V9.5', ...s }, g);
  else el('path', { d: 'M2 7.5H13M7.5 4V11', ...s }, g);
}

// ---------------------------------------------------------------- tapping

function onTap(e) {
  const sum = e.target.closest('.badge[data-view]');
  if (sum) { setView(sum.dataset.view, true); return; }
  const shape = e.target.closest('.territory, .sea');
  if (!shape) return;
  const p = places().find((q) => q.id === shape.dataset.id);
  if (p.view !== view && !(view === 'sea' && p.view === 'sea')) setView(p.view, true);
  select(p.id);
}

function select(id) {
  if (id && !places().some((q) => q.id === id)) id = null;
  selected = id;
  for (const s of svg.querySelectorAll('.selected')) s.classList.remove('selected');
  const sheet = document.getElementById('sheet');
  document.getElementById('app').classList.toggle('no-sheet', !id);
  if (!id) { sheet.hidden = true; return; }
  const p = places().find((q) => q.id === id);
  svg.querySelector(`[data-id="${id}"].territory, [data-id="${id}"].sea`)?.classList.add('selected');
  sheet.hidden = false;
  document.getElementById('sheet-body').innerHTML = isSea(p) ? seaSheet(p) : territorySheet(p);
  requestAnimationFrame(() => renderMarks());
}

function territorySheet(t) {
  const owner = nations[t.owner];
  const flags = [];
  if (t.capital) flags.push('capital');
  if (t.vc) flags.push(`victory city${t.vcName ? ' (' + t.vcName + ')' : ''}`);
  if (t.port) flags.push(`port${t.portName ? ' (' + t.portName + ')' : ''}`);
  if (t.fortress) flags.push('fortress (dug in from the start)');
  const nameOf = (id) => places().find((q) => q.id === id)?.name ?? id;
  const units = (stacks[t.id] ?? []).map(([nat, type, n]) => `${nations[nat].adjective} ${TYPE_NAME[type].toLowerCase()}: ${n}`);
  return `<h2>${t.name}</h2>
    <p>${owner.name}${owner.atWar ? '' : ' (neutral at the start)'} · ${t.pp} PP a turn · ${t.front === 'home' ? 'Home territory (counts for no single front)' : FRONT_LABEL[t.front] + ' front'}</p>
    ${flags.length ? `<p>${cap(flags.join(', '))}.</p>` : ''}
    <p class="muted">Next to: ${t.neighbours.map(nameOf).join(', ') || 'none by land'}${t.seas.length ? '. Coast on: ' + t.seas.map(nameOf).join(', ') : ''}.</p>
    ${t.battlefields.length ? `<p class="muted">Battlefields: ${t.battlefields.join(', ')}.</p>` : ''}
    ${units.length ? `<p>${units.join('; ')}.</p>` : ''}`;
}

function seaSheet(s) {
  const coasts = map.territories.filter((t) => t.seas.includes(s.id)).map((t) => t.name);
  const units = (stacks[s.id] ?? []).map(([nat, type, n]) => `${nations[nat].adjective} ${TYPE_NAME[type].toLowerCase()}: ${n}`);
  return `<h2>${s.name}</h2>
    <p class="muted">Coasts: ${coasts.join(', ')}.</p>
    ${s.battlefields.length ? `<p class="muted">Battles: ${s.battlefields.join(', ')}.</p>` : ''}
    ${units.length ? `<p>${units.join('; ')}.</p>` : ''}`;
}

function cap(s) { return s[0].toUpperCase() + s.slice(1); }

start().catch((e) => {
  document.getElementById('map').textContent = 'The map could not load: ' + e.message;
});
