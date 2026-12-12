// build-map-europe.mjs — makes img/map-europe.svg, the V3 map of Europe, and writes
// each territory's label spot, piece spot and each front's zoom box into
// data/v3/map.json.
//
// Run it only after changing the map (data/v3/map.json or tools/map-europe.json):
//     cd tools && npm install && node build-map-europe.mjs
// It needs Natural Earth's provinces in tools/cache/ (see docs/DATA.md). The game
// never runs this file and never loads these npm packages: it just loads the
// finished SVG picture.
//
// How it works, in short:
//  1. tools/europe-geo.mjs turns Natural Earth's provinces into the 34 territories
//     of 1914 (plus grey neutral countries), as a topology with shared borders.
//  2. The water between them is cut into the five sea zones.
//  3. tools/europe-warp.mjs finds a "poster" stretch: the crowded middle of Europe
//     gets more room until every territory and sea holds a 44 × 44 px square on a
//     folded phone. Nothing is moved by hand, and the stretch never folds the map.
//  4. CHECKS (the map isn't written if any fails):
//       - every territory holds its own town (so no province went to the wrong side);
//       - territories share a border exactly when data/v3/map.json says they're
//         neighbours, and touch exactly the seas it lists;
//       - every territory and sea holds a 44 × 44 px square at fit zoom;
//       - no label or unit badge overlaps another, at fit zoom and in each front view.
//  5. Write the SVG and the anchors.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import polygonClipping from 'polygon-clipping';
import { merge } from 'topojson-client';
import { presimplify, simplify } from 'topojson-simplify';
import { loadProvinces, buildTopology, landBorders } from './europe-geo.mjs';
import { Warp, CELL, rasterize, largestSquares, squaresFromTopLeft, mapMulti } from './europe-warp.mjs';
import { measureTexts, layoutFront, layoutOverview, overlapsIn } from './europe-layout.mjs';
import { svgText } from './europe-svg.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const readJson = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

export const cfg = readJson('tools/map-europe.json');
export const map = readJson('data/v3/map.json');

// ---------------------------------------------------------------- owners

// Every owner gets a small number, used in the raster grids.
// Territories first, then seas, then grey countries, then plain water.
export function ownerIds(owners) {
  const list = [
    ...map.territories.map((t) => t.id),
    ...map.seas.map((s) => s.id),
    ...[...owners].filter((o) => o.startsWith('grey:')).sort(),
    'water',
  ];
  const id = new Map(list.map((o, i) => [o, i]));
  return { list, id };
}

// Merge the provinces of each owner into one MultiPolygon.
export function mergeOwners(topo) {
  const geoms = topo.objects.land.geometries;
  const byOwner = new Map();
  for (const g of geoms) {
    const t = g.properties.t;
    if (!byOwner.has(t)) byOwner.set(t, []);
    byOwner.get(t).push(g);
  }
  const out = new Map();
  for (const [t, gs] of byOwner) out.set(t, merge(topo, gs).coordinates);
  return out;
}

// Drop the tiny islands and slivers of a MultiPolygon (area below `min`).
export function dropSmall(multi, min) {
  return multi.filter((poly) => Math.abs(ringArea(poly[0])) >= min);
}

export function ringArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return a / 2;
}

// ---------------------------------------------------------------- water and seas

// The water inside the frame, cut into sea zones. `land` is a list of
// MultiPolygons; `toMap` turns a [lon, lat] point into the same coordinates as the
// land (identity before the warp). `cutWidth` is how wide the cut lines are.
export function seaZones(land, frameRing, toMap, cutWidth) {
  const allLand = polygonClipping.union(...land);
  let water = polygonClipping.difference([frameRing], allLand);
  // Cut the water along each cut line (a thin strip).
  for (const cut of cfg.cuts.list) {
    const strip = thickLine(cut.line.map(([lon, lat]) => toMap(lon, lat)), cutWidth);
    water = polygonClipping.difference(water, strip);
  }
  // Give each piece of water to the sea whose point is inside it.
  const seas = new Map(map.seas.map((s) => [s.id, []]));
  const other = [];
  for (const poly of water) {
    const sea = map.seas.find((s) => inPolygon(toMap(...cfg.seas[s.id]), poly));
    if (sea) seas.get(sea.id).push(poly); else other.push(poly);
  }
  return { seas, other, allLand };
}

// A polyline as a thin polygon of width w.
function thickLine(pts, w) {
  const polys = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * w / 2, ny = ((x1 - x0) / len) * w / 2;
    polys.push([[[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny], [x0 + nx, y0 + ny]]]);
  }
  return polys.length === 1 ? polys[0] : polygonClipping.union(...polys);
}

// Is a point inside a polygon (outer ring minus holes)?
export function inPolygon([x, y], poly) {
  let inside = false;
  for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < xj + ((y - yi) * (xi - xj)) / (yj - yi)) inside = !inside;
    }
  }
  return inside;
}

export function inMulti(pt, multi) {
  return multi.some((poly) => inPolygon(pt, poly));
}

// ---------------------------------------------------------------- the stretch

// Weights the optimiser starts from: a territory or sea needs room; grey
// countries and other water can be squeezed.
const START_WEIGHT = { territory: 1, sea: 0.7, grey: 0.45, water: 0.45 };

// A view's box on the map: the stretched outline of its geographic box, made the
// shape of the folded screen. Returns { box: [x, y, w, h], zoom } (map units).
export function viewBox(view, warp, screen = cfg.fit.folded) {
  const { width: W, height: H } = cfg.frame;
  if (!view.box) return { box: [0, 0, W, H], zoom: Math.min(screen.width / W, screen.height / H) };
  const [w0, s0, e0, n0] = view.box;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i <= 20; i++) {
    const f = i / 20;
    for (const [lon, lat] of [[w0 + f * (e0 - w0), s0], [w0 + f * (e0 - w0), n0], [w0, s0 + f * (n0 - s0)], [e0, s0 + f * (n0 - s0)]]) {
      const [x, y] = warp.project(lon, lat);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  }
  // Grow the short side so the box has the screen's shape, centred.
  const aspect = screen.width / screen.height;
  let w = x1 - x0, h = y1 - y0;
  if (w / h < aspect) { const nw = h * aspect; x0 -= (nw - w) / 2; w = nw; }
  else { const nh = w / aspect; y0 -= (nh - h) / 2; h = nh; }
  if (w <= W) x0 = Math.min(Math.max(x0, 0), W - w);
  if (h <= H) y0 = Math.min(Math.max(y0, 0), H - h);
  return { box: [x0, y0, w, h], zoom: screen.width / w };
}

export function views() {
  return Object.entries(cfg.views.list).filter(([v]) => !v.startsWith('_'));
}

// How far each territory and sea is from what it needs (> 1 = too small): a
// 44 px square on screen in its front view, seas in the whole-map view.
// `fit` is measure()'s result.
export function shortfalls(fit) {
  const out = {};
  for (const [, f] of Object.entries(fit.views)) for (const [o, r] of Object.entries(f.short)) out[o] = Math.max(out[o] ?? 0, r);
  return out;
}

// Find the poster stretch. `shapes` maps owner → MultiPolygon in [lon, lat].
// Raises the weight of whatever is too small, a little each round, until
// nothing is (or the rounds run out). Returns { warp, squares, short }.
export function optimise(shapes, ids, opts = {}) {
  const [W, S] = cfg.frame.bounds;
  const { width, height } = cfg.frame;
  const rounds = opts.rounds ?? 120;
  const warp = new Warp(cfg.frame.bounds, width, height);

  // Category grid in degrees: what is at each 0.25° cell.
  const order = [...shapes.keys()].sort((a, b) => kindRank(a) - kindRank(b));
  const cellPolys = order.map((o) => ({ id: ids.id.get(o), multi: mapMulti(shapes.get(o), (lon, lat) => [(lon - W) / CELL, (lat - S) / CELL]) }));
  const cat = rasterize(cellPolys, warp.nx, warp.ny);
  const waterId = ids.id.get('water');
  for (let i = 0; i < cat.length; i++) if (cat[i] < 0) cat[i] = waterId;

  const weight = new Float64Array(ids.list.length);
  ids.list.forEach((o, i) => { weight[i] = START_WEIGHT[kindOf(o)]; });

  let squares = null, short = null, best = null;
  for (let round = 0; round < rounds; round++) {
    warp.setWeights(cat, (c) => weight[c], opts.smooth ?? 3);
    warp.setLenses(cfg.lenses.list);
    squares = measure(warp, shapes, ids, order);
    short = shortfalls(squares);
    const worst = Math.max(...Object.values(short));
    if (opts.log) console.log(`round ${round}: worst shortfall ${worst.toFixed(2)} (${Object.entries(short).sort((a, b) => b[1] - a[1])[0][0]})`);
    if (!best || worst < best.worst) best = { worst, weight: Float64Array.from(weight) };
    if (worst <= 1 / (opts.margin ?? cfg.views.margin)) break;
    for (const [o, r] of Object.entries(short)) {
      const i = ids.id.get(o);
      const goal = r * (opts.margin ?? cfg.views.margin);
      if (goal > 1) weight[i] *= Math.min(opts.cap ?? 1.15, Math.pow(goal, opts.rate ?? 0.5));
    }
  }
  // Use the best round.
  warp.setWeights(cat, (c) => best.weight[c], opts.smooth ?? 3);
  warp.setLenses(cfg.lenses.list);
  squares = measure(warp, shapes, ids, order);
  short = shortfalls(squares);
  return { warp, squares, short, weight: best.weight };
}

// Measure a stretch. For each front view, find the closest zoom at which a box
// the shape of the screen holds a 44 px square of every member (each member's
// square is the one nearest the members' towns). Returns
// { views: { v: { box, zoom, squares: { owner: { side, x, y } }, short: { owner: ratio } } } }
// in map units; `short` > 1 means too small. Measured on a grid of `res` cells per unit.
export function measure(warp, shapes, ids, order, res = 1) {
  const xy = new Map(order.map((o) => [o, mapMulti(shapes.get(o), (lon, lat) => warp.project(lon, lat))]));
  return measureXY(xy, ids, order, warp, res);
}

// The same, for shapes already in map units.
export function measureXY(xy, ids, order, warp, res, withCities = false) {
  const { width, height } = cfg.frame;
  const polys = order.map((o) => ({ id: ids.id.get(o), multi: mapMulti(xy.get(o), (x, y) => [x * res, y * res]) }));
  const gw = width * res, gh = height * res;
  const grid = rasterize(polys, gw, gh);
  const sq = squaresFromTopLeft(grid, gw, gh);
  const best = largestSquares(grid, gw, gh);
  // The cells of each owner.
  const cells = ids.list.map(() => []);
  for (let i = 0; i < grid.length; i++) if (grid[i] >= 0) cells[grid[i]].push(i);
  const out = { views: {}, grid, sq, cells, res, gw, gh, warp };
  for (const [v, view] of views()) {
    const g = { grid, sq, cells, best, gw, gh, res };
    // With room for the city names if a zoom allows it; if not (Berlin's city lies
    // west of the East view), without: that name then goes in its square.
    let fitted = view.box && withCities ? fitView(view, g, ids, warp, true) : null;
    if (view.box && !fitted?.box) fitted = fitView(view, g, ids, warp, false);
    out.views[v] = view.box ? fitted : seaView(view, ids, best, res);
  }
  return out;
}

// The whole-map view (the fronts bar's 'Sea'): its members (the open seas) must
// hold a 44 px square at fit zoom.
function seaView(view, ids, best, res) {
  const { width, height } = cfg.frame;
  const zoom = Math.min(cfg.fit.folded.width / width, cfg.fit.folded.height / height);
  const squares = {}, short = {};
  for (const m of view.members) {
    const b = best[ids.id.get(m)] ?? { side: 1, x: 0, y: 0 };
    squares[m] = { side: b.side / res, x: b.x / res, y: b.y / res };
    short[m] = cfg.fit.minSquare / (squares[m].side * zoom);
  }
  return { box: [0, 0, width, height], zoom, squares, short };
}

// One front view (see measure).
// How much room a city marker needs round it in a front view, for its name: [x, y] px.
const CITY_ROOM = [45, 22];

function fitView(view, g, ids, warp, withCities) {
  const { gw, gh, res, sq, cells } = g;
  const screen = cfg.fit.folded;
  const need = cfg.fit.minSquare * (cfg.views.margin ?? 1);
  const members = view.members.map((m) => ids.id.get(m));
  // The point the view gathers round: the middle of the member territories' towns.
  const towns = view.members.filter((m) => cfg.towns[m]).map((m) => warp.project(cfg.towns[m][1], cfg.towns[m][2]).map((c) => c * res));
  const ax = towns.reduce((s, t) => s + t[0], 0) / towns.length;
  const ay = towns.reduce((s, t) => s + t[1], 0) / towns.length;
  // Each member's cells, nearest the middle first.
  const sorted = members.map((id) => {
    const list = Array.from(cells[id]);
    const d = (i) => { const x = i % gw - ax, y = Math.floor(i / gw) - ay; return x * x + y * y; };
    return list.sort((a, b) => d(a) - d(b));
  });
  // The nearest square of side s (cells) for each member, or null.
  const pick = (s) => sorted.map((list) => {
    for (const i of list) if (sq[i] >= s) return { x: i % gw, y: Math.floor(i / gw), side: s };
    return null;
  });
  // Members' city markers, with room round them for the name beside the marker
  // (CITY_ROOM screen px each way): they must be in the view too. Only for the final
  // views: the stretch is found without them.
  const cityPts = !withCities ? [] : view.members.filter((m) => map.territories.some((t) => t.id === m && (t.capital || t.vc)))
    .map((m) => warp.project(cfg.towns[m][1], cfg.towns[m][2]).map((c) => c * res));
  const boxFor = (squares, z) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const rx = CITY_ROOM[0] / z * res, ry = CITY_ROOM[1] / z * res;
    for (const [x, y] of cityPts) { x0 = Math.min(x0, x - rx); y0 = Math.min(y0, y - ry); x1 = Math.max(x1, x + rx); y1 = Math.max(y1, y + ry); }
    for (const q of squares) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x + q.side); y1 = Math.max(y1, q.y + q.side); }
    const w = screen.width / z * res, h = screen.height / z * res;
    const fits = x1 - x0 <= w && y1 - y0 <= h;
    let bx = (x0 + x1) / 2 - w / 2, by = (y0 + y1) / 2 - h / 2;
    bx = Math.min(Math.max(bx, 0), Math.max(0, gw - w)); by = Math.min(Math.max(by, 0), Math.max(0, gh - h));
    return { fits: fits && bx <= x0 && by <= y0 && bx + w >= x1 && by + h >= y1, box: [bx, by, w, h] };
  };
  // Try zooms from close to far; take the first that works.
  const zMin = Math.min(screen.width / cfg.frame.width, screen.height / cfg.frame.height);
  for (let z = 8; z >= zMin; z *= 0.97) {
    const s = Math.ceil(need / z * res);
    const squares = pick(s);
    if (squares.some((q) => !q)) continue;
    const b = boxFor(squares, z);
    if (!b.fits) continue;
    const out = { box: b.box.map((c) => c / res), zoom: z, squares: {}, short: {} };
    view.members.forEach((m, k) => { out.squares[m] = { side: squares[k].side / res, x: squares[k].x / res, y: squares[k].y / res }; out.short[m] = need / (squares[k].side / res * z) / (cfg.views.margin ?? 1); });
    return out;
  }
  // Nothing works: report how short each member is at the zoom that would show
  // all the members' towns (with room round them).
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of towns) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const span = Math.max((x1 - x0) / screen.width, (y1 - y0) / screen.height) / res;
  const z = 1 / (span * 1.6 + 1 / 8);
  const out = { box: null, zoom: z, squares: {}, short: {}, failed: true };
  view.members.forEach((m) => {
    const b = g.best[ids.id.get(m)];
    const side = b ? b.side / res : 1;
    out.squares[m] = { side, x: b ? b.x / res : 0, y: b ? b.y / res : 0 };
    out.short[m] = Math.max(1.0001, need / (side * z) / (cfg.views.margin ?? 1));
  });
  return out;
}

export function kindOf(o) {
  if (o === 'water') return 'water';
  if (o.startsWith('grey:')) return 'grey';
  if (map.seas.some((s) => s.id === o)) return 'sea';
  return 'territory';
}
function kindRank(o) { return { water: 0, sea: 1, grey: 2, territory: 3 }[kindOf(o)]; }

// ---------------------------------------------------------------- run

export function prepare() {
  const provinces = loadProvinces(root, cfg);
  const topo = buildTopology(provinces);
  return { provinces, topo };
}

// A rough copy of the map in degrees, for the optimiser (fast to stretch).
export function roughShapes(topo) {
  const simple = simplify(presimplify(structuredClone(topo)), 2e-4);
  const merged = mergeOwners(simple);
  const shapes = new Map();
  for (const [o, m] of merged) shapes.set(o, dropSmall(m, 0.02));
  const [W, S, E, N] = cfg.frame.bounds;
  const frameRing = [[W, S], [E, S], [E, N], [W, N], [W, S]];
  const { seas, other } = seaZones([...shapes.values()], frameRing, (lon, lat) => [lon, lat], 0.03);
  for (const [s, polys] of seas) shapes.set(s, polys);
  shapes.set('water', other);
  return shapes;
}

// ---------------------------------------------------------------- the finished map

// The detailed map in map units: stretch every border of the topology, simplify
// (shared borders stay shared), merge each owner, and cut the water into seas.
export function finalGeometry(topo, warp) {
  const { width: W, height: H } = cfg.frame;
  const t = structuredClone(topo);
  t.arcs = t.arcs.map((arc) => arc.map(([lon, lat]) => warp.project(lon, lat)));
  const simple = simplify(presimplify(t), 0.06);
  const shapes = new Map();
  for (const [o, m] of mergeOwners(simple)) shapes.set(o, dropSmall(m, 0.25));
  const frameRing = [[0, 0], [W, 0], [W, H], [0, H], [0, 0]];
  const { seas, other, allLand } = seaZones([...shapes.values()], frameRing, (lon, lat) => warp.project(lon, lat), 0.6);
  for (const [s, polys] of seas) shapes.set(s, polys);
  shapes.set('water', other);
  // Sea zones are drawn under the land, so their coast is hidden: a rougher copy
  // is enough for tapping and highlighting (and much smaller).
  const seaOutlines = new Map([...seas].map(([s, polys]) => [s, roughen(polys, 0.8)]));
  return { shapes, topo: simple, coast: allLand, seaOutlines };
}

// Simplify the rings of a MultiPolygon (Douglas–Peucker, tolerance in map units),
// keeping rings that still have an area.
function roughen(multi, tol) {
  const simplifyLine = (pts) => {
    if (pts.length < 3) return pts;
    const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1];
    let worst = 0, at = 0;
    const len = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst <= tol) return [pts[0], pts[pts.length - 1]];
    return [...simplifyLine(pts.slice(0, at + 1)).slice(0, -1), ...simplifyLine(pts.slice(at))];
  };
  return multi.map((poly) => poly.map((ring) => {
    const half = Math.floor(ring.length / 2);
    const r = [...simplifyLine(ring.slice(0, half + 1)).slice(0, -1), ...simplifyLine(ring.slice(half))];
    return r.length >= 4 ? r : null;
  }).filter(Boolean)).filter((poly) => poly.length && poly[0].length >= 4);
}

// The border lines for the picture, from the topology's arcs: between two
// nations, between two territories of one nation, and round neutral countries.
function borderLines(topo) {
  const owner = Object.fromEntries(map.territories.map((t) => [t.id, t.owner]));
  const geoms = topo.objects.land.geometries;
  const users = topo.arcs.map(() => new Set());
  geoms.forEach((g) => {
    const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    for (const poly of polys) for (const ring of poly) for (const a of ring) users[a < 0 ? ~a : a].add(g.properties.t);
  });
  const out = { national: [], internal: [], neutral: [] };
  topo.arcs.forEach((arc, i) => {
    const u = [...users[i]];
    if (u.length !== 2 || arc.length < 2) return;
    const grey = u.some((o) => o.startsWith('grey:'));
    if (grey) out.neutral.push(arc);
    else if (owner[u[0]] === owner[u[1]]) out.internal.push(arc);
    else out.national.push(arc);
  });
  return out;
}

// ---------------------------------------------------------------- checks

// Every territory holds its own town.
function checkTowns(final, warp, problems) {
  for (const t of map.territories) {
    const town = cfg.towns[t.id];
    if (!town) { problems.push(`${t.id} has no town in tools/map-europe.json`); continue; }
    if (!inMulti(warp.project(town[1], town[2]), final.shapes.get(t.id))) problems.push(`${t.id} doesn't contain ${town[0]}: a province went to the wrong territory`);
  }
}

// Land borders match data/v3/map.json: every listed pair shares a border you can
// see (at least 1 map unit, 1 px at fit zoom), and no other pair shares more than a
// point (under 0.5 map units counts as touching at a corner).
function checkBorders(topo, problems, notes) {
  const ids = new Set(map.territories.map((t) => t.id));
  const borders = landBorders(topo);
  const want = new Set();
  for (const t of map.territories) for (const n of t.neighbours) want.add([t.id, n].sort().join('|'));
  for (const k of want) {
    const len = borders[k] ?? 0;
    if (len < 1) problems.push(`${k.replace('|', ' and ')} are neighbours in map.json but share ${len ? 'only ' + len.toFixed(2) + ' map units of' : 'no'} border on the map`);
  }
  for (const [k, len] of Object.entries(borders)) {
    const [a, b] = k.split('|');
    if (!ids.has(a) || !ids.has(b) || want.has(k)) continue;
    if (len >= 0.5) problems.push(`${a} and ${b} share a border (${len.toFixed(1)} map units) but aren't neighbours in map.json`);
    else notes.push(`${a} and ${b} touch at a corner (${len.toFixed(2)} map units), which doesn't count`);
  }
}

// Coastal territories touch exactly the seas map.json lists (on the measured grid:
// at least 1 map unit of coast). Extra seas are only noted.
function checkSeas(fit, ids, problems, notes) {
  const { grid, gw, gh, res } = fit;
  const seaIds = new Set(map.seas.map((s) => ids.id.get(s.id)));
  const terrIds = new Set(map.territories.map((t) => ids.id.get(t.id)));
  const contact = {};
  const touch = (a, b) => {
    if (terrIds.has(a) && seaIds.has(b)) { const k = ids.list[a] + '|' + ids.list[b]; contact[k] = (contact[k] || 0) + 1; }
  };
  for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
    const i = r * gw + c, a = grid[i];
    if (c + 1 < gw) { touch(a, grid[i + 1]); touch(grid[i + 1], a); }
    if (r + 1 < gh) { touch(a, grid[i + gw]); touch(grid[i + gw], a); }
  }
  for (const t of map.territories) {
    for (const s of t.seas) {
      const n = (contact[t.id + '|' + s] || 0) / res;
      if (n < 1) problems.push(`${t.id} should touch the ${s} (map.json) but has ${n.toFixed(1)} map units of coast on it`);
    }
    for (const s of map.seas) {
      const n = (contact[t.id + '|' + s.id] || 0) / res;
      if (!t.seas.includes(s.id) && n >= 3) notes.push(`${t.id} has ${n.toFixed(0)} map units of coast on the ${s.id}, which map.json doesn't list (no effect on play)`);
    }
  }
}

// Every territory and sea is played in exactly one view, and holds a 44 px
// square there (on the folded phone; the unfolded one is always bigger).
function checkSizes(fit, problems, notes) {
  const seen = {};
  for (const [v, view] of views()) for (const m of view.members) (seen[m] ??= []).push(v);
  for (const o of [...map.territories.map((t) => t.id), ...map.seas.map((s) => s.id)]) {
    if (!seen[o]) problems.push(`${o} isn't in any view (tools/map-europe.json "views")`);
    else if (seen[o].length > 1) problems.push(`${o} is in more than one view: ${seen[o].join(', ')}`);
  }
  const un = cfg.fit.unfolded;
  for (const [v, f] of Object.entries(fit.views)) {
    if (f.failed) { problems.push(`${v} view: no zoom gives every member a 44 px square`); continue; }
    const unZoom = Math.min(un.width / f.box[2], un.height / f.box[3]);
    for (const [m, q] of Object.entries(f.squares)) {
      const px = q.side * f.zoom;
      if (px < cfg.fit.minSquare) problems.push(`${m}: ${px.toFixed(0)} px square in the ${v} view (needs ${cfg.fit.minSquare})`);
    }
    notes.push(`${v} view: zoom ${f.zoom.toFixed(2)} folded, ${unZoom.toFixed(2)} unfolded; smallest square ${Math.min(...Object.values(f.squares).map((q) => q.side * f.zoom)).toFixed(0)} px`);
  }
}

// ---------------------------------------------------------------- writing

const round1 = (n) => Math.round(n * 10) / 10;
const r1 = (a) => a.map(round1);

// Put the anchors into data/v3/map.json (keeping everything else as it is).
function writeAnchors(fronts, over, towns, viewOf) {
  const out = structuredClone(map);
  const anchorsOf = (o) => fronts[viewOf[o]].anchors[o];
  const put = (obj) => {
    const a = anchorsOf(obj.id);
    obj.view = viewOf[obj.id];
    obj.label = r1(a.label);
    obj.pieces = r1(a.pieces);
    const ov = over.anchors[obj.id];
    obj.overview = { label: ov?.label ? r1(ov.label) : null, badge: ov?.badge ? r1(ov.badge) : null, pieces: ov?.pieces ? r1(ov.pieces) : null };
    if (towns[obj.id]) obj.city = r1(towns[obj.id]);
    if (Object.keys(a.battlefields ?? {}).length) obj.battlefieldAt = Object.fromEntries(Object.entries(a.battlefields).map(([n, p]) => [n, r1(p)]));
  };
  out.territories.forEach(put);
  out.seas.forEach(put);
  for (const f of out.fronts) {
    const v = fronts[f.id];
    f.viewBox = r1(v.box);
    f.summaryBadge = over.summaries[f.id] ? r1(over.summaries[f.id].at) : null;
  }
  out.mapSize = [cfg.frame.width, cfg.frame.height];
  writeFileSync(join(root, 'data/v3/map.json'), JSON.stringify(out, null, 1));
}

// ---------------------------------------------------------------- run

async function main() {
  const t0 = Date.now();
  console.log('Reading Natural Earth and building the 1914 territories…');
  const { topo } = prepare();
  const rough = roughShapes(topo);
  const ids = ownerIds(rough.keys());
  console.log('Finding the poster stretch…');
  const { warp } = optimise(rough, ids, { rounds: 150, smooth: 2 });
  console.log('Drawing the detailed map…');
  const final = finalGeometry(topo, warp);
  const order = [...final.shapes.keys()].sort((a, b) => kindRankOf(a) - kindRankOf(b));
  const fit = measureXY(final.shapes, ids, order, warp, 2, true);   // the final views also hold each city's name
  fit.isSea = (o) => kindOf(o) === 'sea';

  const problems = [], notes = [];
  checkTowns(final, warp, problems);
  checkBorders(final.topo, problems, notes);
  checkSeas(fit, ids, problems, notes);
  checkSizes(fit, problems, notes);

  // Names, badges and battlefields.
  const names = {};
  for (const t of map.territories) names[t.id] = cfg.labels[t.id] ?? t.name;
  for (const s of map.seas) names[s.id] = cfg.labels[s.id] ?? s.name;
  const texts = [];
  for (const o of Object.keys(names)) texts.push([kindOf(o) === 'sea' ? 'sea' : 'name', names[o]]);
  const battles = {};
  const seaBattles = new Set(map.seas.flatMap((s) => s.battlefields));
  for (const o of [...map.territories, ...map.seas]) {
    const list = o.battlefields.filter((b) => kindOf(o.id) === 'sea' || !seaBattles.has(b));
    battles[o.id] = list.map((b) => {
      const at = cfg.battlefields[b];
      if (!at) { problems.push(`battlefield "${b}" (${o.id}) has no place in tools/map-europe.json`); return null; }
      texts.push(['battle', b]);
      return [b, ...warp.project(at[0], at[1])];
    }).filter(Boolean);
  }
  const widths = await measureTexts(root, texts);
  const viewOf = {};
  for (const [v, view] of views()) for (const m of view.members) viewOf[m] = v;
  const towns = {};
  for (const t of map.territories) if (cfg.towns[t.id]) towns[t.id] = warp.project(cfg.towns[t.id][1], cfg.towns[t.id][2]);

  // City markers, which names, badges and battlefields must keep clear of.
  const cityAt = {};
  for (const t of map.territories) if (t.capital || t.vc) cityAt[t.id] = { x: towns[t.id][0], y: towns[t.id][1], kind: t.vc ? 'vc' : 'capital' };
  const fronts = {};
  for (const [v, view] of views()) {
    if (!view.box) { fronts[v] = { box: fit.views[v].box, anchors: {} }; continue; }
    const { layout, anchors } = layoutFront(v, fit, ids, names, widths, battles, cityAt);
    problems.push(...layout.problems, ...overlapsIn(layout));
    fronts[v] = { box: fit.views[v].box, anchors, layout };
  }
  const over = layoutOverview(fit, ids, names, widths, viewOf, towns, cityAt);
  problems.push(...over.layout.problems, ...overlapsIn(over.layout));
  // The open seas are played in the whole-map view: their anchors come from there.
  fronts.sea.anchors = over.anchors;
  for (const s of cfg.views.list.sea.members) {
    const a = over.anchors[s];
    if (!a?.label) problems.push(`whole map: no room for the name of ${s}`);
    a.battlefields = {};
  }

  for (const n of notes) console.log('  note: ' + n);
  if (problems.length) {
    console.log('\nThe map was NOT written. Problems:');
    for (const p of problems) console.log('  - ' + p);
    process.exit(1);
  }

  // Write the picture and the anchors.
  const cities = map.territories.filter((t) => t.capital || t.vc).map((t) => ({ id: t.id, x: towns[t.id][0], y: towns[t.id][1], capital: t.capital, vc: t.vc }));
  const cuts = cfg.cuts.list.map((c) => c.line.map(([lon, lat]) => warp.project(lon, lat)));
  const svg = svgText({
    width: cfg.frame.width, height: cfg.frame.height, map, nations: readJson('data/v3/nations.json'),
    shapes: final.shapes, seaOutlines: final.seaOutlines, coast: final.coast, borders: borderLines(final.topo), cuts, cities,
  });
  writeFileSync(join(root, 'img/map-europe.svg'), svg);
  writeAnchors(fronts, over, towns, viewOf);
  console.log(`\nAll checks passed. Wrote img/map-europe.svg (${(svg.length / 1024).toFixed(0)} KB) and the anchors in data/v3/map.json, in ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
}

function kindRankOf(o) { return { water: 0, sea: 1, grey: 2, territory: 3 }[kindOf(o)]; }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
