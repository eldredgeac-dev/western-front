// europe-svg.mjs — step 5 of the V3 map builder: write img/map-europe.svg.
//
// The picture holds only the geography (in STYLE.md's paper-map style):
//   sea (old-map hatch) → sea-zone lines → grey neutral countries → territories
//   (tappable, id "t-<territory>", tinted with the owner's colour at 60%) →
//   borders → coastline → cities.
// Each sea zone is a tappable shape too (id "s-<sea>"), drawn under the land.
// Names, unit badges and battlefield labels are drawn by the game from the
// anchors in data/v3/map.json, so they stay the same size at every zoom.
// Build-time only.

const PAPER = '#E8DCC0', PAPER_DARK = '#D6C7A3', INK = '#2B241C', INK_FADED = '#6E6253';
const RIVER = '#5F7F95', FRONT_RED = '#8E1B1B';

// Mix two hex colours: t = 1 gives `a`, t = 0 gives `b`.
export function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v * t + y[i] * (1 - t)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Points as compact SVG path data: the first point absolute ("M"), the rest as
// small relative steps ("l"), in tenths of a map unit. Repeated points are skipped.
function run(pts, close) {
  const q = pts.map(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);
  let d = `M${fmt(q[0][0])} ${fmt(q[0][1])}`, [px, py] = q[0], first = true;
  for (let i = 1; i < q.length; i++) {
    const dx = q[i][0] - px, dy = q[i][1] - py;
    if (!dx && !dy) continue;
    d += (first ? 'l' : ' ') + fmt(dx) + (dy < 0 ? '' : ' ') + fmt(dy);
    first = false; [px, py] = q[i];
  }
  return d + (close ? 'z' : '');
}
// Tenths as a short number: 12 → "1.2", -3 → "-.3".
function fmt(t) {
  const s = (t / 10).toString();
  return s.replace(/^(-?)0\./, '$1.');
}

// A MultiPolygon as an SVG path.
export function pathOf(multi) {
  return multi.map((poly) => poly.map((ring) => run(ring.slice(0, -1), true)).join('')).join('');
}

// Lines (list of point lists) as an SVG path.
function linesPath(lines) {
  return lines.map((l) => run(l, false)).join('');
}

// Write the SVG text. `g` holds everything the builder made:
//   shapes (owner → MultiPolygon), coast (MultiPolygon of all land), borders
//   ({ national: lines, internal: lines }), cuts (lines), cities ([{ id, x, y, kind }]),
//   map, nations, width, height.
export function svgText(g) {
  const { width: W, height: H, map, nations } = g;
  const colour = Object.fromEntries(nations.nations.map((n) => [n.id, n.color]));
  const out = [];
  const line = (s) => out.push(s);
  line(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" id="europe">`);
  line(`<!-- Made by tools/build-map-europe.mjs from data/v3/map.json. Map data: Natural Earth (public domain), naturalearthdata.com. Borders are those of 1914 (docs/HISTORY.md). Don't edit by hand. -->`);
  line('<defs>');
  // The old-map sea hatch: thin horizontal river-blue lines.
  line(`<pattern id="sea-hatch" width="4" height="1.6" patternUnits="userSpaceOnUse"><rect width="4" height="1.6" fill="${mix(RIVER, PAPER, 0.22)}"/><path d="M0 0.8H4" stroke="${RIVER}" stroke-width="0.25" stroke-opacity="0.45"/></pattern>`);
  // Neutral countries: paper-dark with a faint diagonal.
  line(`<pattern id="neutral-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" fill="${PAPER_DARK}"/><path d="M0 1.5H3" stroke="${INK_FADED}" stroke-width="0.2" stroke-opacity="0.5"/></pattern>`);
  // A nation not yet in the war: ink diagonals laid over its territories by the game
  // (the other way from the grey neutral countries' lines).
  line(`<pattern id="join-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><path d="M0 1.5H3" stroke="${INK}" stroke-width="0.45" stroke-opacity="0.45"/></pattern>`);
  line('</defs>');
  line(`<rect width="${W}" height="${H}" fill="url(#sea-hatch)"/>`);

  // Sea zones (tappable; drawn under the land, so their coast is the land's).
  line('<g id="seas">');
  for (const s of map.seas) {
    line(`<path id="s-${s.id}" class="sea" data-id="${s.id}" fill="url(#sea-hatch)" d="${pathOf(g.seaOutlines.get(s.id))}"/>`);
  }
  line('</g>');
  line(`<path id="sea-lines" d="${linesPath(g.cuts)}" fill="none" stroke="${RIVER}" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`);

  // Grey neutral countries (can't be entered).
  line('<g id="neutrals">');
  for (const [o, multi] of g.shapes) {
    if (!o.startsWith('grey:') || !multi.length) continue;
    line(`<path class="neutral" data-name="${o.slice(5)}" fill="url(#neutral-hatch)" d="${pathOf(multi)}"/>`);
  }
  line('</g>');

  // Territories: the owner's colour over paper. Next-door territories of one nation
  // get slightly different strengths (TINTS), so each game space stands out; the
  // strength is kept in data-tint for the game to reuse when the owner changes.
  line('<g id="territories">');
  const tint = tintsOf(map);
  for (const t of map.territories) {
    const fill = mix(colour[t.owner] ?? INK_FADED, PAPER, TINTS[tint[t.id]]);
    line(`<path id="t-${t.id}" class="territory" data-id="${t.id}" data-owner="${t.owner}" data-tint="${TINTS[tint[t.id]]}" fill="${fill}" d="${pathOf(g.shapes.get(t.id))}"/>`);
  }
  line('</g>');

  // Borders: every territory is its own game space, so solid ink between all of them,
  // and a heavier line between nations.
  line(`<path id="borders-internal" d="${linesPath(g.borders.internal)}" fill="none" stroke="${INK}" stroke-width="1" stroke-opacity="0.85" vector-effect="non-scaling-stroke"/>`);
  line(`<path id="borders-national" d="${linesPath(g.borders.national)}" fill="none" stroke="${INK}" stroke-width="2.4" vector-effect="non-scaling-stroke"/>`);
  line(`<path id="borders-neutral" d="${linesPath(g.borders.neutral)}" fill="none" stroke="${INK_FADED}" stroke-width="1" stroke-dasharray="5 2 1 2" vector-effect="non-scaling-stroke"/>`);
  line(`<path id="coast" d="${pathOf(g.coast)}" fill="none" stroke="${RIVER}" stroke-width="1" vector-effect="non-scaling-stroke"/>`);

  // Cities: a star for a capital, a red roundel for a victory city.
  line('<g id="cities">');
  for (const c of g.cities) {
    if (c.capital) line(`<path class="capital" data-id="${c.id}" d="${star(c.x, c.y, 1.9, 0.8)}" fill="${INK}"/>`);
    else line(`<circle class="town" data-id="${c.id}" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="0.9" fill="${INK}"/>`);
    if (c.vc) line(`<circle class="vc" data-id="${c.id}" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="2.6" fill="none" stroke="${FRONT_RED}" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`);
  }
  line('</g>');
  line('</svg>');
  return out.join('\n') + '\n';
}

// How strongly each territory is tinted: its nation colour mixed with paper.
const TINTS = [0.62, 0.46, 0.74, 0.54, 0.68];

// Give each territory a tint index so that no two next-door territories of the same
// nation share one (greedy, in map order).
function tintsOf(map) {
  const out = {};
  for (const t of map.territories) {
    const used = new Set(t.neighbours.map((n) => map.territories.find((u) => u.id === n)).filter((u) => u && u.owner === t.owner && u.id in out).map((u) => out[u.id]));
    out[t.id] = [...TINTS.keys()].find((i) => !used.has(i));
  }
  return out;
}

// A five-pointed star path round (x, y): outer radius r, inner radius r * k.
function star(x, y, r, k) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * k * 0.6 : r;
    pts.push(`${(x + rr * Math.cos(a)).toFixed(2)} ${(y + rr * Math.sin(a)).toFixed(2)}`);
  }
  return 'M' + pts.join('L') + 'Z';
}
