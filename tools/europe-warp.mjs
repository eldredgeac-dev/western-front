// europe-warp.mjs — step 2 of the V3 map builder: the "poster" stretch.
//
// A true-to-scale map of Europe 390 px wide makes Belgium or Serbia about 20 px
// across, too small to tap. So, like the map on a board-game box, we stretch the
// crowded middle and squeeze the empty edges. The stretch never folds or tears the
// map: it works in two steps, each one only moving points along one direction and
// never changing their order:
//   1. across:  u = U(lon; lat)  — for each latitude, longitude is spread out by a
//               "density" (more density = more room), then scaled to 0…1;
//   2. down:    v = V(lat; u)    — for each u, latitude is spread out the same way.
// Both are increasing, so neighbours stay neighbours and borders stay borders.
//
// Every place on the map has a weight (a territory, a sea, a grey neutral country,
// or other water). The density is the weight of whatever is there, smoothed. The
// optimiser raises the weight of any territory or sea that can't hold a 44 × 44 px
// square at fit zoom, until all of them can. Build-time only.

export const CELL = 0.25;        // density grid size in degrees

// ---------------------------------------------------------------- rasterizing

// Fill polygons into a grid of cell ids. `polys` is a list of { id, multi }
// (MultiPolygon coordinates, already in grid units: x right, y down, 1 = 1 cell).
// Even-odd fill per polygon, sampled at cell centres. Later polygons win.
export function rasterize(polys, w, h, grid = new Int16Array(w * h).fill(-1)) {
  for (const { id, multi } of polys) {
    for (const poly of multi) {
      // Collect the edges of all rings of this polygon (holes included).
      const edges = [];
      let minY = Infinity, maxY = -Infinity;
      for (const ring of poly) {
        for (let i = 0; i < ring.length - 1; i++) {
          const [x0, y0] = ring[i], [x1, y1] = ring[i + 1];
          if (y0 === y1) continue;
          edges.push(x0, y0, x1, y1);
          minY = Math.min(minY, y0, y1); maxY = Math.max(maxY, y0, y1);
        }
      }
      const r0 = Math.max(0, Math.floor(minY - 0.5)), r1 = Math.min(h - 1, Math.ceil(maxY));
      const xs = [];
      for (let r = r0; r <= r1; r++) {
        const y = r + 0.5;
        xs.length = 0;
        for (let e = 0; e < edges.length; e += 4) {
          const y0 = edges[e + 1], y1 = edges[e + 3];
          if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
            const x0 = edges[e], x1 = edges[e + 2];
            xs.push(x0 + (y - y0) * (x1 - x0) / (y1 - y0));
          }
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const c0 = Math.max(0, Math.ceil(xs[k] - 0.5)), c1 = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
          for (let c = c0; c <= c1; c++) grid[r * w + c] = id;
        }
      }
    }
  }
  return grid;
}

// The side of the biggest square of one id that fits, for every id (in cells),
// and where it is: { id: { side, x, y } } with x, y its top-left cell.
// `rect` [x, y, w, h] limits the search to part of the grid.
export function largestSquares(grid, w, h, rect = [0, 0, w, h]) {
  const dp = new Int32Array(w * h);
  const best = {};
  const r0 = Math.max(0, rect[1]), r1 = Math.min(h, rect[1] + rect[3]);
  const c0 = Math.max(0, rect[0]), c1 = Math.min(w, rect[0] + rect[2]);
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const i = r * w + c, id = grid[i];
      if (id < 0) continue;
      let s = 1;
      if (r > r0 && c > c0 && grid[i - 1] === id && grid[i - w] === id && grid[i - w - 1] === id) {
        s = 1 + Math.min(dp[i - 1], dp[i - w], dp[i - w - 1]);
      }
      dp[i] = s;
      if (!best[id] || s > best[id].side) best[id] = { side: s, x: c - s + 1, y: r - s + 1 };
    }
  }
  return best;
}

// ---------------------------------------------------------------- the warp

export class Warp {
  // frame = [west, south, east, north]; W, H = size of the finished map.
  constructor(frame, W, H) {
    this.frame = frame; this.W = W; this.H = H;
    this.nx = Math.round((frame[2] - frame[0]) / CELL);   // lon cells
    this.ny = Math.round((frame[3] - frame[1]) / CELL);   // lat cells (row 0 = south)
    this.nu = 160;                                        // u columns for step 2
  }

  // Set the densities from a category grid (cat[row * nx + col] = category id,
  // row 0 = south) and a weight per category.
  setWeights(cat, weight, smooth = 3) {
    const { nx, ny, nu } = this;
    this.cat = cat;
    // Step 1: density along each latitude row.
    // East-west distances shrink towards the pole (cos of latitude), so shapes
    // keep their real proportions before anything is stretched.
    let rx = new Float64Array(nx * ny);
    for (let i = 0; i < nx * ny; i++) {
      const lat = this.frame[1] + (Math.floor(i / nx) + 0.5) * CELL;
      rx[i] = weight(cat[i]) * Math.cos(lat * Math.PI / 180);
    }
    rx = blur(rx, nx, ny, smooth);
    this.cumX = cumulative(rx, nx, ny);
    // Step 2: density along latitude, in each u column: look up what's there.
    let ry = new Float64Array(nu * ny);
    for (let row = 0; row < ny; row++) {
      for (let k = 0; k < nu; k++) {
        const col = this.colAt((k + 0.5) / nu, row);
        ry[k * ny + row] = weight(cat[row * nx + col]);
      }
    }
    ry = blur(ry, ny, nu, smooth);
    this.cumY = cumulative(ry, ny, nu);
  }

  // Which lon cell sits at position u (0…1) on a latitude row (inverse of step 1).
  colAt(u, row) {
    const { nx } = this, cum = this.cumX, base = row * (nx + 1), total = cum[base + nx];
    const target = u * total;
    let lo = 0, hi = nx;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[base + mid] <= target) lo = mid; else hi = mid; }
    return Math.min(nx - 1, lo);
  }

  // Lenses: local magnifiers on top of the stretch. Each is { lon, lat, radius,
  // magnify }: inside `radius` (map units) round the point, things grow up to
  // `magnify` times at the middle, fading to normal at the edge. The magnifier
  // never folds the map (magnify must stay below 4).
  setLenses(lenses) {
    this.lenses = [];
    for (const l of lenses) {
      const [cx, cy] = this.project(l.lon, l.lat);
      this.lenses.push({ cx, cy, R: l.radius, m: l.magnify });
    }
  }

  // [lon, lat] → [x, y] on the finished map (y down).
  project(lon, lat) {
    let [x, y] = this.stretch(lon, lat);
    for (const l of this.lenses ?? []) [x, y] = lens(l, x, y);
    return [x, y];
  }

  // The stretch alone, without lenses.
  stretch(lon, lat) {
    const { frame, nx, ny, nu } = this;
    const fx = clamp((lon - frame[0]) / CELL, 0, nx);
    const fy = clamp((lat - frame[1]) / CELL - 0.5, 0, ny - 1);
    const r0 = Math.floor(fy), r1 = Math.min(ny - 1, r0 + 1), wr = fy - r0;
    const u = (1 - wr) * along(this.cumX, nx, r0, fx) + wr * along(this.cumX, nx, r1, fx);
    // Step 2 in column space.
    const fu = clamp(u * nu - 0.5, 0, nu - 1);
    const k0 = Math.floor(fu), k1 = Math.min(nu - 1, k0 + 1), wk = fu - k0;
    const fl = clamp((lat - frame[1]) / CELL, 0, ny);
    const v = (1 - wk) * along(this.cumY, ny, k0, fl) + wk * along(this.cumY, ny, k1, fl);
    return [u * this.W, (1 - v) * this.H];
  }
}

// A lens (see setLenses): radius r becomes R·g(r/R), with
// g(t) = t + (m − 1)·t·(1 − t)², which grows m times at the middle, ends at the
// edge with no step, and always increases (so nothing folds) while m < 4.
function lens({ cx, cy, R, m }, x, y) {
  const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
  if (r >= R || r === 0) return [x, y];
  const t = r / R, g = t + (m - 1) * t * (1 - t) * (1 - t);
  const k = g / t;
  return [cx + dx * k, cy + dy * k];
}

// Position (0…1) of fractional cell f along line `line` of a cumulative table.
function along(cum, n, line, f) {
  const base = line * (n + 1);
  const i = Math.min(n - 1, Math.floor(f));
  const a = cum[base + i], b = cum[base + i + 1];
  return (a + (f - i) * (b - a)) / cum[base + n];
}

// Running totals along each line: cum has n + 1 entries per line.
function cumulative(d, n, lines) {
  const cum = new Float64Array((n + 1) * lines);
  for (let l = 0; l < lines; l++) {
    let s = 0;
    cum[l * (n + 1)] = 0;
    for (let i = 0; i < n; i++) { s += d[l * n + i]; cum[l * (n + 1) + i + 1] = s; }
  }
  return cum;
}

// Box blur (radius r) along both directions of an n × lines grid, so the stretch
// changes gently instead of in steps at every border.
function blur(d, n, lines, r) {
  if (r <= 0) return d;
  let out = new Float64Array(d.length);
  for (let l = 0; l < lines; l++) for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = -r; k <= r; k++) { const j = i + k; if (j >= 0 && j < n) { s += d[l * n + j]; c++; } }
    out[l * n + i] = s / c;
  }
  const out2 = new Float64Array(d.length);
  for (let l = 0; l < lines; l++) for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = -r; k <= r; k++) { const m = l + k; if (m >= 0 && m < lines) { s += out[m * n + i]; c++; } }
    out2[l * n + i] = s / c;
  }
  return out2;
}

function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

// Move every point of a MultiPolygon through a function.
export function mapMulti(multi, fn) {
  return multi.map((poly) => poly.map((ring) => ring.map(([x, y]) => fn(x, y))));
}

// For every cell, the side of the biggest square of the same id whose top-left
// corner is that cell (counting cells to the right and down).
export function squaresFromTopLeft(grid, w, h) {
  const sq = new Int32Array(w * h);
  for (let r = h - 1; r >= 0; r--) {
    for (let c = w - 1; c >= 0; c--) {
      const i = r * w + c, id = grid[i];
      if (id < 0) continue;
      let s = 1;
      if (r < h - 1 && c < w - 1 && grid[i + 1] === id && grid[i + w] === id && grid[i + w + 1] === id) {
        s = 1 + Math.min(sq[i + 1], sq[i + w], sq[i + w + 1]);
      }
      sq[i] = s;
    }
  }
  return sq;
}
