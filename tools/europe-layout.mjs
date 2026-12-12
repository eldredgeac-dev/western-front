// europe-layout.mjs — step 4 of the V3 map builder: where each name, unit badge and
// battlefield label goes, in every view, so that none of them overlap.
//
// Sizes are in screen pixels (they stay the same size whatever the zoom, like the
// game draws them); positions are in map units. In a view with zoom z, a thing w px
// wide is w / z map units wide.
//
//  - In a front view, each territory (and sea) played there gets its name across the
//    top of its 44 px square and a "piece box" (where its unit chips go) below.
//    Its battlefields are labelled near where they were fought.
//  - In the whole-map view, the seas get a name and a piece box; a territory big
//    enough for a 30 px square gets a unit badge there (and its name, if it holds a
//    44 px square); the rest of each front is "crowded" and shares one summary badge.
//
// Build-time only.

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { largestSquares } from './europe-warp.mjs';

const require = createRequire(import.meta.url);

export const FONTS = {
  name: { family: 'IM Fell English SC', file: 'im-fell-english-sc.woff2', size: 11, spacing: 0.6, style: 'normal' },
  sea: { family: 'IM Fell English', file: 'im-fell-english-italic.woff2', size: 11, spacing: 0.3, style: 'italic' },
  battle: { family: 'IM Fell English', file: 'im-fell-english-italic.woff2', size: 11, spacing: 0, style: 'italic' },
};
export const LABEL_H = 12;          // a name's height on screen (px)
export const LABEL_ROW = 14;        // the strip at the top of a square for the name
export const BADGE = [24, 16];      // one territory's unit badge (overview)
export const SUMMARY = [32, 16];    // a front's summary badge (overview)
// City markers (a star for a capital, a red ring for a victory city) are drawn at a
// fixed size on screen: CITY_SCALE times their size in img/map-europe.svg, in a front
// view and on the whole map. CITY_PX is the square each one covers, in screen px.
// v3/preview.js uses the same scales.
export const CITY_SCALE = { front: 2.6, overview: 1.6 };
export const CITY_PX = { front: { vc: 16, capital: 11 }, overview: { vc: 10, capital: 7 } };
export const MIN_PIECES = [44, 17]; // the smallest piece box: one row of chips or badges

// Measure how wide each text is on screen, in the game's real fonts, with Chromium.
// `items` is a list of [kind, text]; returns a Map 'kind|text' → width in px.
export async function measureTexts(root, items) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(join(root, 'tools', 'map-europe.json')).href);
    const faces = Object.values(FONTS).map((f) =>
      `@font-face { font-family: "${f.family}"; font-style: ${f.style}; src: url("${pathToFileURL(join(root, 'fonts', f.file)).href}"); }`).join('\n');
    const widths = await page.evaluate(async ({ faces, fonts, items }) => {
      const style = document.createElement('style');
      style.textContent = faces;
      document.head.appendChild(style);
      const out = {};
      for (const [kind, text] of items) {
        const f = fonts[kind];
        const span = document.createElement('span');
        span.textContent = text;
        span.style.cssText = `font-family: "${f.family}"; font-size: ${f.size}px; font-style: ${f.style}; letter-spacing: ${f.spacing}px; white-space: nowrap; position: absolute;`;
        document.body.appendChild(span);
      }
      await document.fonts.ready;
      const spans = [...document.body.querySelectorAll('span')];
      items.forEach(([kind, text], i) => { out[kind + '|' + text] = spans[i].getBoundingClientRect().width; });
      return out;
    }, { faces, fonts: FONTS, items });
    return new Map(Object.entries(widths));
  } finally {
    await browser.close();
  }
}

// ---------------------------------------------------------------- boxes

// A box is [x, y, w, h] in map units.
export function overlaps(a, b) {
  return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
}
function inside(a, r) {
  return a[0] >= r[0] - 1e-6 && a[1] >= r[1] - 1e-6 && a[0] + a[2] <= r[0] + r[2] + 1e-6 && a[1] + a[3] <= r[1] + r[3] + 1e-6;
}
function centred(cx, cy, w, h) { return [cx - w / 2, cy - h / 2, w, h]; }

// One view's layout. `g` is the measured grid (measureXY), `ids` the owner ids.
// Things are placed in order; each must not overlap anything placed before it.
class Layout {
  constructor(view, zoom, rect, g, ids) {
    Object.assign(this, { view, zoom, rect, g, ids });
    this.items = [];          // { owner, kind, box }
    this.problems = [];
  }
  px(n) { return n / this.zoom; }           // screen px → map units
  free(box) { return inside(box, this.rect) && !this.items.some((i) => overlaps(i.box, box)); }
  // Put the city markers in first, so nothing else is placed over them.
  addCities(cities, size) {
    for (const [id, c] of Object.entries(cities)) {
      const w = this.px(size[c.kind]);
      const box = centred(c.x, c.y, w, w);
      if (overlaps(box, this.rect)) this.add(id, 'city', box);
    }
  }
  add(owner, kind, box, text) { const it = { owner, kind, box, text }; this.items.push(it); return it; }
  // Which owner is at a map point (from the measured grid)?
  at(x, y) {
    const { g } = this;
    const c = Math.floor(x * g.res), r = Math.floor(y * g.res);
    if (c < 0 || r < 0 || c >= g.gw || r >= g.gh) return null;
    const id = g.grid[r * g.gw + c];
    return id < 0 ? null : this.ids.list[id];
  }
  // Search outwards from (cx, cy) for a free spot for a w × h box whose middle is
  // on `owner`'s land (or sea). Steps of 2 screen px, up to `reach` px away.
  near(owner, cx, cy, w, h, reach = 40) {
    const step = this.px(2);
    for (let d = 0; d <= this.px(reach); d += step) {
      const n = Math.max(1, Math.round((2 * Math.PI * d) / step));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI;
        const x = cx + d * Math.cos(a), y = cy + d * Math.sin(a);
        const box = centred(x, y, w, h);
        if (this.at(x, y) === owner && this.free(box)) return box;
      }
    }
    return null;
  }
}

// The biggest square of the owner with this top-left corner, kept inside `rect`.
function grownSquare(q, g, rect) {
  const c = Math.round(q.x * g.res), r = Math.round(q.y * g.res);
  let side = g.sq[r * g.gw + c] / g.res;
  side = Math.min(side, rect[0] + rect[2] - q.x, rect[1] + rect[3] - q.y);
  return { x: q.x, y: q.y, side: Math.max(side, q.side) };
}

// ---------------------------------------------------------------- front views

// Lay out one front view. `names` gives each owner's printed name, `widths` the
// measured text widths, `battles` each owner's battlefields as [[name, x, y]].
export function layoutFront(v, fit, ids, names, widths, battles, cities) {
  const f = fit.views[v];
  const L = new Layout(v, f.zoom, f.box, fit, ids);
  const anchors = {};
  if (!f.box) { L.problems.push(`${v} view: no zoom fits it (see the size problems)`); return { layout: L, anchors }; }
  const members = Object.keys(f.squares);
  L.addCities(cities, CITY_PX.front);
  // A member's name goes by its city only if the city (with a little room) is in view.
  const byCity = (m) => cities[m] && inside(centred(cities[m].x, cities[m].y, L.px(40), L.px(20)), f.box);
  // Each member's biggest square inside the view (the zoom was chosen so that
  // every member has at least a 44 px one).
  const cellRect = [Math.ceil(f.box[0] * fit.res), Math.ceil(f.box[1] * fit.res), Math.floor(f.box[2] * fit.res), Math.floor(f.box[3] * fit.res)];
  const biggest = largestSquares(fit.grid, fit.gw, fit.gh, cellRect);
  for (const m of members) {
    const b = biggest[ids.id.get(m)];
    anchors[m] = { square: b ? { x: b.x / fit.res, y: b.y / fit.res, side: b.side / fit.res } : grownSquare(f.squares[m], fit, f.box) };
  }
  // 1. Names of places with a city: right next to the marker (right, left, above or
  //    below it), on the place's own land, keeping clear of its square if it can.
  for (const m of members.filter(byCity)) {
    const w = L.px(widths.get('name|' + names[m])), h = L.px(LABEL_H);
    const c = cities[m], r = L.px(CITY_PX.front[c.kind]) / 2 + L.px(2);
    const tries = [[c.x + r + w / 2, c.y], [c.x - r - w / 2, c.y], [c.x, c.y - r - h / 2], [c.x, c.y + r + h / 2]]
      .map(([x, y]) => centred(x, y, w, h))
      .filter((b) => L.free(b) && L.at(b[0] + w / 2, b[1] + h / 2) === m);
    const sq = anchors[m].square, sqBox = [sq.x, sq.y, sq.side, sq.side];
    tries.sort((a, b) => overlapArea(a, sqBox) - overlapArea(b, sqBox));
    // If none of the four fits, the nearest free spot (within 30 px) instead.
    const box = tries[0] ?? L.near(m, c.x, c.y + r + h / 2, w, h, 30);
    if (!box) { L.problems.push(`${v} view: no room for the name "${names[m]}" next to its city (city ${c.x.toFixed(1)},${c.y.toFixed(1)}; view ${L.rect.map((n) => n.toFixed(1))}; own land there: ${L.at(c.x, c.y)})`); continue; }
    L.add(m, 'label', box, names[m]);
    anchors[m].label = [box[0] + w / 2, box[1] + h / 2];
  }
  // 2. Piece boxes: each member's square (under a strip for the name, if the name
  //    isn't by a city), cut back to keep clear of markers and names already placed.
  for (const m of members) {
    const q = anchors[m].square;
    const row = byCity(m) ? 0 : L.px(LABEL_ROW);
    let box = [q.x, q.y + row, q.side, q.side - row];
    for (const it of L.items) if (overlaps(it.box, box)) box = clearOf(box, it.box);
    if (box[2] < L.px(MIN_PIECES[0]) || box[3] < L.px(MIN_PIECES[1])) {
      L.problems.push(`${v} view: the piece box of ${m} is only ${Math.round(box[2] * L.zoom)} × ${Math.round(box[3] * L.zoom)} px`);
    }
    L.add(m, 'pieces', box);
    anchors[m].pieces = box;
  }
  // 3. Other names: across the top of the square, or as near as possible.
  for (const m of members.filter((o) => !byCity(o))) {
    const kind = fit.isSea(m) ? 'sea' : 'name';
    const w = L.px(widths.get(kind + '|' + names[m])), h = L.px(LABEL_H);
    const q = anchors[m].square;
    let box = centred(q.x + q.side / 2, q.y + L.px(LABEL_ROW) / 2, w, h);
    if (!L.free(box)) box = L.near(m, q.x + q.side / 2, q.y + L.px(LABEL_ROW) / 2, w, h, 60);
    if (!box) { L.problems.push(`${v} view: no room for the name "${names[m]}" without overlapping`); continue; }
    L.add(m, 'label', box, names[m]);
    anchors[m].label = [box[0] + w / 2, box[1] + h / 2];
  }
  // 4. Battlefields: near where they were fought, on the territory's own land.
  for (const m of members) {
    anchors[m].battlefields = {};
    for (const [name, x, y] of battles[m] ?? []) {
      const w = L.px(widths.get('battle|' + name)), h = L.px(LABEL_H);
      // Start from the site, or the nearest point of the territory inside the view.
      let [sx, sy] = [x, y];
      if (L.at(sx, sy) !== m || !inside(centred(sx, sy, 0, 0), f.box)) [sx, sy] = nearestOwn(L, m, x, y);
      const box = L.near(m, sx, sy, w, h, 70);
      if (!box) { L.problems.push(`${v} view: no room for the battlefield "${name}" (${m})`); continue; }
      L.add(m, 'battle', box, name);
      anchors[m].battlefields[name] = [box[0] + w / 2, box[1] + h / 2];
    }
  }
  return { layout: L, anchors };
}

// How much two boxes overlap (area).
function overlapArea(a, b) {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
}

// The biggest part of `box` left above, below, left of or right of `ob`.
function clearOf(box, ob) {
  const [x, y, w, h] = box;
  const parts = [
    [x, y, w, ob[1] - y],                                // above
    [x, ob[1] + ob[3], w, y + h - (ob[1] + ob[3])],      // below
    [x, y, ob[0] - x, h],                                // left
    [ob[0] + ob[2], y, x + w - (ob[0] + ob[2]), h],      // right
  ].filter((p) => p[2] > 0 && p[3] > 0);
  // Prefer the part that holds the most two-chip rows: a wide box over a tall one.
  parts.sort((a, b) => Math.min(b[2], b[3] * 3) * b[3] - Math.min(a[2], a[3] * 3) * a[3]);
  return parts[0] ?? [x, y, 0, 0];
}

// The nearest point of `owner` inside the view to (x, y).
function nearestOwn(L, owner, x, y) {
  const { g } = L;
  const id = L.ids.id.get(owner);
  const [rx, ry, rw, rh] = L.rect;
  let best = null, bd = Infinity;
  for (const i of g.cells[id]) {
    const cx = (i % g.gw + 0.5) / g.res, cy = (Math.floor(i / g.gw) + 0.5) / g.res;
    if (cx < rx || cy < ry || cx > rx + rw || cy > ry + rh) continue;
    const d = (cx - x) ** 2 + (cy - y) ** 2;
    if (d < bd) { bd = d; best = [cx, cy]; }
  }
  return best ?? [x, y];
}

// ---------------------------------------------------------------- the whole map

// Lay out the whole-map view: the open seas, the big territories, and one
// summary badge per front for the crowded rest. `frontOf` maps a territory or sea
// to the front view it's played in; `towns` maps it to its town point.
export function layoutOverview(fit, ids, names, widths, frontOf, towns, cities) {
  const f = fit.views.sea;
  const L = new Layout('sea', f.zoom, f.box, fit, ids);
  L.addCities(cities, CITY_PX.overview);
  const anchors = {};
  const best = bestSquares(fit, ids);
  // 1. The open seas: like a front view's members.
  for (const m of Object.keys(f.squares)) {
    const q = grownSquare(f.squares[m], fit, f.box);
    const box = [q.x, q.y + L.px(LABEL_ROW), q.side, q.side - L.px(LABEL_ROW)];
    L.add(m, 'pieces', box);
    anchors[m] = { pieces: box, square: q };
  }
  // 2. Territories (and the narrow seas) with room for a badge get one.
  const crowded = {};
  const owners = [...Object.keys(frontOf)].filter((o) => !f.squares[o]);
  for (const o of owners) {
    const q = best[o];
    const side = q ? q.side * f.zoom : 0;
    let placed = null;
    if (side >= 30) {
      const bw = L.px(BADGE[0]), bh = L.px(BADGE[1]);
      const box = centred(q.x + q.side / 2, q.y + q.side / 2 + (side >= 44 ? L.px(5) : 0), bw, bh);
      if (L.free(box)) placed = L.add(o, 'badge', box);
    }
    if (placed) anchors[o] = { badge: [placed.box[0] + placed.box[2] / 2, placed.box[1] + placed.box[3] / 2], square: q };
    else (crowded[frontOf[o]] ??= []).push(o);
  }
  // 3. Names: for the seas, and territories that hold a 44 px square.
  for (const o of Object.keys(anchors)) {
    const q = anchors[o].square;
    if (!f.squares[o] && q.side * f.zoom < 44) continue;
    const kind = fit.isSea(o) ? 'sea' : 'name';
    const w = L.px(widths.get(kind + '|' + names[o])), h = L.px(LABEL_H);
    const box = L.near(o, q.x + q.side / 2, q.y + L.px(LABEL_ROW) / 2, w, h, 30);
    if (!box) continue;           // the name shows when zoomed in
    L.add(o, 'label', box, names[o]);
    anchors[o].label = [box[0] + w / 2, box[1] + h / 2];
  }
  // 4. One summary badge per front for its crowded territories, near their middle.
  const summaries = {};
  for (const [front, list] of Object.entries(crowded)) {
    const pts = list.filter((o) => towns[o]).map((o) => towns[o]);
    if (!pts.length) continue;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const w = L.px(SUMMARY[0]), h = L.px(SUMMARY[1]);
    const box = spiral(L, cx, cy, w, h, 80);
    if (!box) { L.problems.push(`whole map: no room for the ${front} summary badge`); continue; }
    L.add(front, 'summary', box);
    summaries[front] = { at: [box[0] + w / 2, box[1] + h / 2], members: list };
  }
  return { layout: L, anchors, summaries };
}

// Like Layout.near, but anywhere (land or sea).
function spiral(L, cx, cy, w, h, reach) {
  const step = L.px(2);
  for (let d = 0; d <= L.px(reach); d += step) {
    const n = Math.max(1, Math.round((2 * Math.PI * d) / step));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI;
      const box = centred(cx + d * Math.cos(a), cy + d * Math.sin(a), w, h);
      if (L.free(box)) return box;
    }
  }
  return null;
}

// Each owner's biggest square on the whole map: { owner: { side, x, y } } (map units).
function bestSquares(fit, ids) {
  const out = {};
  const { sq, gw, res } = fit;
  for (let i = 0; i < sq.length; i++) {
    const id = fit.grid[i];
    if (id < 0) continue;
    const o = ids.list[id];
    if (!out[o] || sq[i] / res > out[o].side) out[o] = { side: sq[i] / res, x: (i % gw) / res, y: Math.floor(i / gw) / res };
  }
  return out;
}

// The final check: in this layout, does anything overlap anything else?
export function overlapsIn(L) {
  const out = [];
  for (let i = 0; i < L.items.length; i++) {
    for (let j = i + 1; j < L.items.length; j++) {
      if (L.items[i].kind === 'city' && L.items[j].kind === 'city') continue;   // two markers may touch on the whole map
      if (overlaps(L.items[i].box, L.items[j].box)) out.push(`${L.view} view: ${describe(L.items[i])} overlaps ${describe(L.items[j])}`);
    }
  }
  return out;
}
function describe(it) { return `${it.kind} of ${it.owner}${it.text ? ` ("${it.text}")` : ''}`; }
