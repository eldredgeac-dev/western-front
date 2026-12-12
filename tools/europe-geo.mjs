// europe-geo.mjs — step 1 of the V3 map builder (tools/build-map-europe.mjs):
// turn Natural Earth's modern provinces into the 34 territories of 1914.
//
// What it does, in short:
//  1. Read every province (admin-1) of Natural Earth inside the map's frame.
//  2. Give each one to a territory, a grey neutral country, or nothing, using the
//     rules in tools/map-europe.json ("assign"). A province no rule matches stops
//     the build, so nothing goes missing quietly.
//  3. Cut a few provinces in two ("carve"), where the 1914 border ran through them.
//  4. Build a topology: every border is stored once and shared by the two sides,
//     so simplifying it later can't open gaps between neighbours.
//
// Build-time only: the game never loads this file.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import polygonClipping from 'polygon-clipping';
import { topology } from 'topojson-server';

// Is this [west, south, east, north] box touching that one?
function boxesTouch(a, b) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

// The [west, south, east, north] box round a Polygon or MultiPolygon.
function bboxOf(geom) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  for (const poly of polys) for (const ring of poly) for (const [x, y] of ring) {
    if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y;
    if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
  }
  return box;
}

// A box as a polygon-clipping polygon.
function boxPolygon([w, s, e, n]) {
  return [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
}

// Polygon or MultiPolygon coordinates, always as a MultiPolygon.
function asMulti(geom) {
  return geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
}

// Which territory (or 'grey:Name', or 'drop') a province belongs to.
function assignProvince(props, rules) {
  for (const rule of rules) {
    if (!rule.adm0.includes(props.adm0_a3)) continue;
    if (rule.names && !rule.names.includes(props.name)) continue;
    if (rule.regions && !rule.regions.includes(props.region)) continue;
    return rule.to;
  }
  return null;
}

// Load the provinces and give each one an owner. Returns GeoJSON features with
// properties { t: 'paris' | 'grey:Spain', name }.
export function loadProvinces(root, cfg) {
  const file = join(root, 'tools', cfg.source.file);
  if (!existsSync(file)) {
    throw new Error(`Natural Earth file missing: ${file}\nGet it with:\n  curl -L -o ${file} ${cfg.source.url}`);
  }
  const ne = JSON.parse(readFileSync(file, 'utf8'));
  const frame = cfg.frame.bounds;
  const rules = cfg.assign.rules;
  const carves = cfg.carve.list;
  const out = [];
  const unmatched = [];

  for (const f of ne.features) {
    if (!f.geometry) continue;
    const box = bboxOf(f.geometry);
    if (!boxesTouch(box, frame)) continue;
    const p = f.properties;
    const to = assignProvince(p, rules);
    if (to === null) { unmatched.push(`${p.adm0_a3} ${p.admin}: ${p.name} (${p.region})`); continue; }
    if (to === 'drop') continue;

    // Clip to the frame (only provinces that cross its edge need it).
    let parts = asMulti(f.geometry);
    const inside = box[0] >= frame[0] && box[1] >= frame[1] && box[2] <= frame[2] && box[3] <= frame[3];
    if (!inside) parts = polygonClipping.intersection(parts, boxPolygon(frame));
    if (parts.length === 0) continue;

    // Carve: the part inside the carve box goes to another territory.
    const carve = carves.find((c) => c.names.includes(p.name));
    if (carve) {
      const moved = polygonClipping.intersection(parts, boxPolygon(carve.box));
      const kept = polygonClipping.difference(parts, boxPolygon(carve.box));
      if (moved.length) out.push(feature(moved, carve.to, p.name + ' (carved)'));
      if (kept.length) out.push(feature(kept, to, p.name));
      continue;
    }
    out.push(feature(parts, to, p.name));
  }
  if (unmatched.length) {
    throw new Error('Provinces with no rule in tools/map-europe.json "assign":\n  ' + unmatched.join('\n  '));
  }
  return out;
}

function feature(multi, t, name) {
  return { type: 'Feature', properties: { t, name }, geometry: { type: 'MultiPolygon', coordinates: multi.map(windPolygon) } };
}

// Signed area of a ring (positive = anticlockwise with y up).
function signedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return a / 2;
}

// Make every outline wind the same way: the outer ring anticlockwise, holes
// clockwise. Natural Earth and the clipping library disagree, and merging
// provinces only works when all of them agree.
function windPolygon(poly) {
  return poly.map((ring, i) => {
    const anticlockwise = signedArea(ring) > 0;
    return anticlockwise === (i === 0) ? ring : [...ring].reverse();
  });
}

// Build a topology from the provinces, then turn its arcs back into plain
// [lon, lat] points (no quantization), so the warp can move them directly.
export function buildTopology(features) {
  const topo = topology({ land: { type: 'FeatureCollection', features } }, 1e6);
  const [kx, ky] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  topo.arcs = topo.arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * kx + tx, y * ky + ty]; });
  });
  delete topo.transform;
  return topo;
}

// Planar length of an arc.
function arcLength(arc) {
  let len = 0;
  for (let i = 1; i < arc.length; i++) len += Math.hypot(arc[i][0] - arc[i - 1][0], arc[i][1] - arc[i - 1][1]);
  return len;
}

// For every arc, which features use it (one = coast or frame edge, two = a border).
function arcUsers(topo) {
  const users = topo.arcs.map(() => []);
  const geoms = topo.objects.land.geometries;
  geoms.forEach((g, gi) => {
    const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    for (const poly of polys) for (const ring of poly) for (const a of ring) {
      users[a < 0 ? ~a : a].push(gi);
    }
  });
  return users;
}

// Land borders between different owners: { 'a|b': length } with a < b, measured
// on the topology's current coordinates (degrees before the warp, map units after).
export function landBorders(topo) {
  const users = arcUsers(topo);
  const geoms = topo.objects.land.geometries;
  const borders = {};
  topo.arcs.forEach((arc, i) => {
    const u = [...new Set(users[i].map((gi) => geoms[gi].properties.t))];
    if (u.length !== 2) return;
    const key = u.sort().join('|');
    borders[key] = (borders[key] || 0) + arcLength(arc);
  });
  return borders;
}
