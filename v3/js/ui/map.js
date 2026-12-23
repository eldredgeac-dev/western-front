// map.js — the V3 map of Europe on screen (grown from the G1 preview, v3/preview.js).
//
// The whole map is an overview: big territories show their pieces, and each front's
// crowded territories share one summary badge. Tapping a front (or a territory on the
// overview) zooms to that front's view, where every territory is at least 44 px and
// shows its name and its unit chips. Everything about places comes from
// data/v3/map.json; the pieces, owners and battles come from the game state.
//
//   const map = createMap({ host, D, picture, onTap, onView });
//   map.render({ s, selected, targets, targetKind, arrows });
//   map.setView('west', true);
import { el, chipBody, frame, inkOn, CHIP, landFill } from './pieces.js';
import { stacksAt, movedAt, frontsAtWar } from '../play.js';

const BADGE = { w: 26, h: 17 };             // a territory's badge (screen px)
const SUMMARY = { w: 34, h: 17 };           // a front's summary badge
export const FRONT_LABEL = { west: 'West', east: 'East', italy: 'Italy', balkans: 'Balkans', 'middle-east': 'Middle East', sea: 'Sea' };

export function createMap({ host, D, picture, onTap, onView = () => {} }) {
  host.innerHTML = picture;
  const svg = host.querySelector('svg');
  svg.removeAttribute('width'); svg.removeAttribute('height');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const hatch = el('g', { id: 'joining', 'pointer-events': 'none' });
  svg.getElementById('territories').after(hatch);
  const arrowsLayer = el('g', { id: 'arrows', 'pointer-events': 'none' }, svg);
  const marks = el('g', { id: 'marks' }, svg);
  defineArrowHeads(svg);

  const fronts = D.raw.map.fronts;
  const places = [...D.raw.map.territories, ...D.raw.map.seas];
  const byId = Object.fromEntries(places.map((p) => [p.id, p]));
  let view = 'sea';
  let model = null;
  let animating = false;

  // ---------------------------------------------------------------- views
  // Each view's box (map.json) is fitted to the full width of the map area. When the
  // area is wider than the box (a folded phone with a sheet open), the top and bottom
  // of the view are cut off instead of leaving empty sides, and a drag up or down
  // moves the map (panY, in map units from the middle).
  let base = null;
  let panY = 0;
  function frontBox(id) { return fronts.find((f) => f.id === id).viewBox; }
  function setBox(b) { svg.setAttribute('viewBox', b.map((n) => n.toFixed(2)).join(' ')); }

  function fit(b) {
    const r = host.getBoundingClientRect();
    const [x, y, w, h] = b;
    if (!r.width || !r.height || r.width / r.height <= w / h) { panY = 0; return b.slice(); }
    const h2 = w * r.height / r.width;           // the height the full width allows
    const room = (h - h2) / 2;
    panY = Math.max(-room, Math.min(room, panY));
    return [x, y + room + panY, w, h2];
  }

  function setView(v, animate = true, focus = null) {
    if (!fronts.some((f) => f.id === v)) v = 'sea';
    view = v;
    onView(v);
    base = frontBox(v);
    const c = focus && centre(focus);
    panY = c ? c[1] - (base[1] + base[3] / 2) : 0;
    const to = fit(base);
    const from = (svg.getAttribute('viewBox') || to.join(' ')).split(/[ ,]+/).map(Number);
    marks.replaceChildren();
    const still = !animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) { setBox(to); draw(); return; }
    animating = true;
    const t0 = performance.now(), ms = 400;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      setBox(from.map((a, i) => a + (to[i] - a) * e));
      if (t < 1) requestAnimationFrame(step); else { animating = false; setBox(fit(base)); draw(); }
    };
    requestAnimationFrame(step);
  }

  // Bring a place into the middle of the view (after a view change, e.g. a battle).
  function show(id) {
    const p = byId[id];
    if (!p) return;
    if (p.view !== view && !(view === 'sea' && p.view === 'sea')) { setView(p.view, true, id); return; }
    const c = centre(id);
    if (!c || !base) return;
    panY = c[1] - (base[1] + base[3] / 2);
    if (!animating) { setBox(fit(base)); draw(); }
  }

  // Screen px per map unit right now.
  function zoom() {
    const r = svg.getBoundingClientRect();
    const [, , w, h] = svg.getAttribute('viewBox').split(/[ ,]+/).map(Number);
    return Math.min(r.width / w, r.height / h) || 1;
  }

  // ---------------------------------------------------------------- drawing
  // The owners' colours and the glowing targets change at once (even while the map
  // is zooming); the names and pieces are drawn when it stops.
  function render(m) {
    model = m;
    colourOwners(m.s);
    hatchNotAtWar(m.s);
    markTargets();
    if (!animating) draw();
  }

  function draw() {
    if (!model) return;
    marks.replaceChildren();
    arrowsLayer.replaceChildren();
    const px = 1 / zoom();
    sizeCities(px);
    sizePatterns(px);
    if (view === 'sea') drawOverview(px); else drawFront(px);
    drawBattles(px);
    drawArrows(px);
  }

  // Each territory in its owner's colour (captures change it).
  function colourOwners(s) {
    for (const t of D.raw.map.territories) {
      const path = svg.getElementById('t-' + t.id);
      if (!path) continue;
      const owner = s.owner[t.id];
      if (path.dataset.owner === owner) continue;
      path.dataset.owner = owner;
      path.setAttribute('fill', landFill(D.nat[owner].color, Number(path.dataset.tint || 0.62)));
    }
  }

  // Hatch the territories of nations not in the war (yet, or any more).
  function hatchNotAtWar(s) {
    const want = D.raw.map.territories.filter((t) => !s.atWar[s.owner[t.id]] || s.out[s.owner[t.id]]).map((t) => t.id);
    const key = want.join(',');
    if (hatch.dataset.key === key) return;
    hatch.dataset.key = key;
    hatch.replaceChildren();
    for (const id of want) {
      const copy = svg.getElementById('t-' + id).cloneNode();
      copy.removeAttribute('id'); copy.removeAttribute('class'); delete copy.dataset.id;
      copy.setAttribute('fill', 'url(#join-hatch)');
      hatch.appendChild(copy);
    }
  }

  // The selected place, and the glowing places the chosen pieces can go.
  function markTargets() {
    for (const x of svg.querySelectorAll('.selected, .target, .target-attack')) x.classList.remove('selected', 'target', 'target-attack');
    if (model.selected) shape(model.selected)?.classList.add('selected');
    for (const id of model.targets || []) shape(id)?.classList.add(model.targetKind === 'attack' ? 'target-attack' : 'target');
  }

  function shape(id) {
    return svg.querySelector(`[data-id="${id}"].territory, [data-id="${id}"].sea`);
  }

  function drawFront(px) {
    for (const p of places.filter((q) => q.view === view)) {
      for (const [name, at] of Object.entries(p.battlefieldAt ?? {})) text(at, name, 'battle', px);
      text(p.label, p.short ?? p.name, D.seas[p.id] ? 'sea' : 'name', px);
      drawPieces(p, p.pieces, px);
    }
  }

  function drawOverview(px) {
    const crowded = {};
    for (const p of places) {
      const o = p.overview;
      if (o.label) text(o.label, p.short ?? p.name, D.seas[p.id] ? 'sea' : 'name', px);
      if (o.pieces) drawPieces(p, o.pieces, px);
      else if (o.badge) {
        const n = count(p.id);
        if (n) badge(o.badge, n, topColour(p.id), px, BADGE, null, topSide(p.id));
      } else (crowded[p.view] ??= []).push(p);
    }
    const busy = frontsAtWar(model.s, D);
    for (const f of fronts) {
      if (!f.summaryBadge) continue;
      const n = (crowded[f.id] ?? []).reduce((a, p) => a + count(p.id), 0);
      if (!n) continue;
      const g = badge(f.summaryBadge, n, busy[f.id] ? '#8E1B1B' : '#2B241C', px, SUMMARY, `${FRONT_LABEL[f.id]}: ${n} pieces`);
      g.dataset.view = f.id;
    }
  }

  // A burning-front mark on every contested territory, and a red ring on this turn's
  // battles (sea battles too).
  function drawBattles(px) {
    const s = model.s;
    const at = (id) => {
      const p = byId[id];
      if (view === 'sea' && !p.overview.pieces && !p.overview.badge && !p.overview.label) return null;
      if (view !== 'sea' && p.view !== view) return null;
      const box = view === 'sea' ? (p.overview.pieces ?? null) : p.pieces;
      if (box) return [box[0] + box[2], box[1]];
      const b = p.overview.badge ?? p.overview.label;
      return [b[0] + 14 * px, b[1] - 8 * px];
    };
    for (const id of new Set([...Object.keys(s.contested), ...Object.keys(s.battles), ...s.seaBattles])) {
      const xy = at(id);
      if (xy) battleMark(xy, px, id in s.contested);
    }
  }

  function battleMark([x, y], px, burning) {
    const g = el('g', { class: 'battle-mark', transform: `translate(${x} ${y}) scale(${px})` }, marks);
    el('circle', { cx: 0, cy: 0, r: 7.5, fill: burning ? '#8E1B1B' : '#F1E6C8', stroke: '#2B241C', 'stroke-width': 1 }, g);
    const ink = burning ? '#F1E6C8' : '#8E1B1B';
    el('path', { d: 'M-4,-4L4,4M4,-4L-4,4', stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round' }, g);
    el('title', {}, g).textContent = burning ? 'A battle goes on here' : 'A battle this turn';
  }

  // Arrows for this step's moves: dashed for moves, front red for attacks.
  function drawArrows(px) {
    for (const a of model.arrows || []) {
      // 'ends: land' draws between the territories themselves, not their pieces' badges.
      const at = (id) => (a.ends === 'land' && byId[id]?.label) || centre(id);
      const from = at(a.from), to = at(a.to);
      if (!from || !to || Math.hypot(to[0] - from[0], to[1] - from[1]) < 4 * px) continue;   // drawn on one badge
      const attack = a.kind === 'attack';
      el('path', {
        d: `M${from[0]} ${from[1]} L${to[0]} ${to[1]}`,
        stroke: attack ? '#8E1B1B' : '#2B241C', 'stroke-width': 2.6 * px,
        'stroke-dasharray': attack ? 'none' : `${5 * px} ${3 * px}`,
        fill: 'none', 'stroke-linecap': 'round', 'marker-end': attack ? 'url(#head-attack)' : 'url(#head-move)',
        opacity: 0.85,
      }, arrowsLayer);
    }
  }

  // The middle of a place's pieces (or its label) in map units.
  function centre(id) {
    const p = byId[id];
    if (!p) return null;
    const box = view === 'sea' ? p.overview.pieces : p.pieces;
    if (box) return [box[0] + box[2] / 2, box[1] + box[3] / 2];
    if (view === 'sea') return p.overview.badge ?? p.overview.label ?? summaryOf(p.view) ?? p.label;
    return p.label;
  }
  function summaryOf(v) { return fronts.find((f) => f.id === v)?.summaryBadge; }

  // Keep the city marks and hatching the same size on screen at every zoom.
  function sizeCities(px) {
    const k = view === 'sea' ? 1.6 : 2.6;
    for (const c of svg.querySelectorAll('#cities > *')) {
      if (!c.dataset.cx) {
        const b = c.getBBox();
        c.dataset.cx = b.x + b.width / 2; c.dataset.cy = b.y + b.height / 2;
      }
      const x = c.dataset.cx, y = c.dataset.cy;
      c.setAttribute('transform', `translate(${x} ${y}) scale(${k * px}) translate(${-x} ${-y})`);
    }
  }
  function sizePatterns(px) {
    const turn = { 'sea-hatch': '', 'neutral-hatch': 'rotate(45) ', 'join-hatch': 'rotate(-45) ' };
    for (const [id, r] of Object.entries(turn)) svg.getElementById(id)?.setAttribute('patternTransform', `${r}scale(${px})`);
  }

  // A name or battlefield, the same size on screen at every zoom.
  function text([x, y], s, kind, px) {
    const t = el('text', { x, y, class: 'mark-' + kind, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, marks);
    t.setAttribute('transform', `translate(${x} ${y}) scale(${px}) translate(${-x} ${-y})`);
    t.setAttribute('paint-order', 'stroke');
    t.textContent = s;
    return t;
  }

  // ---------------------------------------------------------------- pieces
  function count(id) { return stacksAt(model.s, id).reduce((a, [, , n]) => a + n, 0); }
  function bySide(id) {
    const out = {};
    for (const [n, , k] of stacksAt(model.s, id)) {
      const side = D.nat[n].side;
      out[side] = out[side] ?? { n: 0, nat: {} };
      out[side].n += k;
      out[side].nat[n] = (out[side].nat[n] ?? 0) + k;
    }
    return out;
  }
  function topSide(id) { return Object.entries(bySide(id)).sort((a, b) => b[1].n - a[1].n)[0]?.[0]; }
  function topNation(side) { return Object.entries(side.nat).sort((a, b) => b[1] - a[1])[0][0]; }
  function topColour(id) {
    const s = bySide(id)[topSide(id)];
    return s ? D.nat[topNation(s)].color : '#6E6253';
  }

  // A badge: a rounded box with a number, centred at `at` (map units).
  function badge([x, y], n, fill, px, size = BADGE, title, side) {
    const g = el('g', { class: 'badge', transform: `translate(${x} ${y}) scale(${px})` }, marks);
    frame(g, -size.w / 2, -size.h / 2, size.w, size.h, fill, side);
    const t = el('text', { x: 0, y: 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central', style: `font: 600 12px "Source Serif 4"; fill: ${inkOn(fill)};` }, g);
    t.textContent = String(n);
    if (title) el('title', {}, g).textContent = title;
    return g;
  }

  // A place's pieces in its piece box: one chip per nation and type if they fit,
  // otherwise one badge per side.
  function drawPieces(p, [bx, by, bw, bh], px) {
    const list = stacksAt(model.s, p.id);
    if (!list.length) return;
    const moved = movedAt(model.s, p.id);
    const w = bw / px, h = bh / px;
    const cols = Math.max(1, Math.floor((w + CHIP.gap) / (CHIP.w + CHIP.gap)));
    const rows = Math.max(1, Math.floor((h + CHIP.gap) / (CHIP.h + CHIP.gap)));
    if (list.length <= cols * rows) {
      const usedCols = Math.min(cols, list.length), usedRows = Math.ceil(list.length / usedCols);
      const ox = bx + (bw - (usedCols * (CHIP.w + CHIP.gap) - CHIP.gap) * px) / 2;
      const oy = by + (bh - (usedRows * (CHIP.h + CHIP.gap) - CHIP.gap) * px) / 2;
      list.forEach(([nat, unit, n], i) => {
        const cx = ox + (i % usedCols) * (CHIP.w + CHIP.gap) * px;
        const cy = oy + Math.floor(i / usedCols) * (CHIP.h + CHIP.gap) * px;
        const g = el('g', { class: 'chip', transform: `translate(${cx} ${cy}) scale(${px})` }, marks);
        chipBody(g, D.nat[nat].color, D.nat[nat].side, unit, n);
        if ((moved[nat + ':' + unit] ?? 0) >= n) g.setAttribute('opacity', '0.7');
        el('title', {}, g).textContent = `${D.nat[nat].name}: ${n} ${D.utype[unit].name.toLowerCase()}`;
      });
      return;
    }
    const entries = Object.entries(bySide(p.id));
    const bw1 = entries.length > 1 ? 21 : BADGE.w;
    entries.forEach(([side, s], i) => {
      const off = (i - (entries.length - 1) / 2) * (bw1 + 3) * px;
      badge([bx + bw / 2 + off, by + bh / 2], s.n, D.nat[topNation(s)].color, px, { w: bw1, h: BADGE.h }, null, side);
    });
  }

  // ---------------------------------------------------------------- tapping and dragging
  // A drag of more than 8 px moves the map up or down; anything less is a tap.
  let drag = null;
  let dragged = false;
  svg.addEventListener('pointerdown', (e) => {
    if (animating || !base) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: panY };
    dragged = false;
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    if (!dragged && Math.abs(dy) < 8 && Math.abs(e.clientX - drag.x) < 8) return;
    dragged = true;
    panY = drag.pan - dy / zoom();
    setBox(fit(base));
  });
  const endDrag = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', (e) => { endDrag(e); dragged = false; });

  svg.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }        // the end of a drag, not a tap
    const sum = e.target.closest('.badge[data-view]');
    if (sum) { setView(sum.dataset.view, true); return; }
    const sh = e.target.closest('.territory, .sea');
    if (!sh) return;
    const id = sh.dataset.id;
    const isTarget = (model?.targets || []).includes(id);
    const p = byId[id];
    // On the overview, a tap on a land territory zooms to its front first (unless it's
    // a glowing target, which takes the move at once).
    if (!isTarget && p.view !== view && !(view === 'sea' && p.view === 'sea')) setView(p.view, true);
    onTap(id);
  });
  // The map area changes size when the sheet opens or closes, or the phone unfolds.
  const refit = () => { if (!animating && base) { setBox(fit(base)); draw(); } };
  if (typeof ResizeObserver === 'function') new ResizeObserver(refit).observe(host);
  else window.addEventListener('resize', refit);

  return {
    svg, render, setView, show,
    get view() { return view; },
    redraw: () => draw(),
  };
}

// Arrowheads (front red for attacks, ink for moves).
function defineArrowHeads(svg) {
  const defs = svg.querySelector('defs') || el('defs', {}, svg);
  for (const [id, colour] of [['head-attack', '#8E1B1B'], ['head-move', '#2B241C']]) {
    const m = el('marker', { id, viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0 0L10 5L0 10Z', fill: colour }, m);
  }
}
