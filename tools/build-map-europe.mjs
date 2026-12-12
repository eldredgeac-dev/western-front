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
import { Warp, CELL, rasterize, largestSquares, mapMulti } from './europe-warp.mjs';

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
const START_WEIGHT = { territory: 1, sea: 0.6, grey: 0.12, water: 0.12 };

// Find the poster stretch. `shapes` maps owner → MultiPolygon in [lon, lat].
// Returns { warp, sizes } where sizes[owner] is the biggest square at fit zoom.
export function optimise(shapes, ids, opts = {}) {
  const [W, S, E, N] = cfg.frame.bounds;
  const { width, height } = cfg.frame;
  const target = opts.target ?? cfg.fit.minSquare + 6;
  const rounds = opts.rounds ?? 80;
  const warp = new Warp(cfg.frame.bounds, width, height);

  // Category grid in degrees: what is at each 0.25° cell.
  const cellPolys = [];
  const order = [...shapes.keys()].sort((a, b) => kindRank(a) - kindRank(b));
  for (const o of order) {
    cellPolys.push({ id: ids.id.get(o), multi: mapMulti(shapes.get(o), (lon, lat) => [(lon - W) / CELL, (lat - S) / CELL]) });
  }
  const cat = rasterize(cellPolys, warp.nx, warp.ny);
  const waterId = ids.id.get('water');
  for (let i = 0; i < cat.length; i++) if (cat[i] < 0) cat[i] = waterId;

  const weight = new Float64Array(ids.list.length);
  ids.list.forEach((o, i) => { weight[i] = START_WEIGHT[kindOf(o)]; });
  if (opts.weights) for (const [o, w] of Object.entries(opts.weights)) weight[ids.id.get(o)] = w;
  const needs = ids.list.filter((o) => kindOf(o) === 'territory' || kindOf(o) === 'sea');

  let sizes = null;
  for (let round = 0; round < rounds; round++) {
    warp.setWeights(cat, (c) => weight[c], opts.smooth ?? 3);
    sizes = measure(warp, shapes, ids, order);
    const worst = Math.min(...needs.map((o) => sizes[o] ?? 0));
    if (opts.log) console.log(`round ${round}: smallest square ${worst} px`);
    if (worst >= target && round > 3) break;
    for (const o of needs) {
      const s = sizes[o] ?? 1;
      const i = ids.id.get(o);
      if (s < target) weight[i] *= Math.min(1.5, Math.pow(target / s, 0.9));
      else if (s > target * 2.2) weight[i] *= 0.93;
    }
  }
  return { warp, sizes, weight };
}

// The biggest square each territory and sea can hold under this stretch.
function measure(warp, shapes, ids, order) {
  const { width, height } = cfg.frame;
  const polys = order.map((o) => ({ id: ids.id.get(o), multi: mapMulti(shapes.get(o), (lon, lat) => warp.project(lon, lat)) }));
  const grid = rasterize(polys, width, height);
  const best = largestSquares(grid, width, height);
  const out = {};
  for (const [id, b] of Object.entries(best)) out[ids.list[id]] = b.side;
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { topo } = prepare();
  const shapes = roughShapes(topo);
  const ids = ownerIds(shapes.keys());
  const { sizes } = optimise(shapes, ids, { log: true });
  console.log(Object.entries(sizes).filter(([o]) => !o.startsWith('grey') && o !== 'water').sort((a, b) => a[1] - b[1]).map(([o, s]) => `${o} ${s}`).join(', '));
}
