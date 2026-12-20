// pieces.js — the small unit chips on the V3 map (docs/STYLE.md §5, simplified for a
// phone): a chip in the nation's colour with a flat silhouette of the unit type and
// how many there are. Gate B asked for silhouettes instead of the NATO symbols.
//
// Silhouettes are drawn facing right in a 22 × 22 box (0,0 top left), like the
// classic game's counters (js/ui/counters.js), which lends infantry, tanks and guns.
import { SILHOUETTES, mix } from '../../../js/ui/counters.js';

const NS = 'http://www.w3.org/2000/svg';
const INK = '#2B241C';
const TELEGRAM = '#F1E6C8';

export function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

const P = (d, extra = {}) => ['path', { d, ...extra }];

// The shapes for each V3 unit type.
export const SHAPES = {
  inf: SILHOUETTES.infantry,
  tank: SILHOUETTES.tank,
  art: SILHOUETTES.howitzer,
  // a horse at the trot with its rider and lance
  cav: [
    P('M3,12.5 Q3.6,9.4 7.6,9.2 L14.6,9.2 Q16.6,7.4 17.6,5 L20.4,6.2 L19.4,9.4 Q19.2,11.6 17,12.6 L16.4,13.4 L17.6,20.6 L15.8,20.6 L14.4,14.4 L8.6,14.4 L6.8,20.6 L5,20.6 L5.8,14 Q3.2,13.8 3,12.5 Z'),
    P('M9,9.4 L9.8,4.2 L12.6,4.2 L12.2,9.4 Z'),
    ['circle', { cx: 11.2, cy: 2.6, r: 1.7 }],
    P('M6.6,10.4 L19.4,0.4 L20,1.1 L7.2,11.1 Z'),
  ],
  // a biplane, side on
  air: [
    P('M5,5.6 L19,5.6 L19,7.2 L5,7.2 Z'),
    P('M6,12 L18,12 L18,13.4 L6,13.4 Z'),
    P('M1.5,9.2 L15.5,8.4 L20,9.6 L15.5,10.9 L1.5,10.4 Z'),
    P('M8,7 L9,7 L9.6,12.2 L8.6,12.2 Z'),
    P('M15,7 L16,7 L16.6,12.2 L15.6,12.2 Z'),
    P('M0.6,6.4 L2.8,6.4 L4,9.6 L0.6,9.6 Z'),
    P('M20.4,6.4 L21.4,6.4 L21.4,12.8 L20.4,12.8 Z'),
    ['circle', { cx: 12, cy: 16, r: 1.8 }],
  ],
  // a dreadnought: hull, turrets fore and aft, two funnels and a mast
  dn: [
    P('M0.5,13 L21.5,13 L19.4,17.4 L2.6,17.4 Z'),
    P('M7,9.6 L15,9.6 L15,13 L7,13 Z'),
    P('M2.6,11.2 L6.4,11.2 L6.4,13 L2.6,13 Z'),
    P('M15.6,11.2 L19.4,11.2 L19.4,13 L15.6,13 Z'),
    P('M0.4,11.4 L3,11.4 L3,12.2 L0.4,12.2 Z'),
    P('M19,11.4 L21.6,11.4 L21.6,12.2 L19,12.2 Z'),
    P('M8.6,5.6 L10.4,5.6 L10.4,9.6 L8.6,9.6 Z'),
    P('M11.6,6 L13.4,6 L13.4,9.6 L11.6,9.6 Z'),
    P('M14.1,2.6 L14.9,2.6 L14.9,9.6 L14.1,9.6 Z'),
  ],
  // a U-boat on the surface: the long hull, the conning tower and the periscope
  sub: [
    P('M0.8,13.4 Q2,11.2 6,11.2 L18,11.2 Q21,11.6 21.6,13.4 Q21,15 18,15.4 L6,15.4 Q2,15.4 0.8,13.4 Z'),
    P('M8.6,7.6 L13,7.6 L13.8,11.2 L8,11.2 Z'),
    P('M11.4,3.4 L12.2,3.4 L12.2,7.6 L11.4,7.6 Z'),
  ],
  // a steamer: hull, deckhouse, one tall funnel and two masts
  tpt: [
    P('M0.8,12 L21.2,12 L19.6,17.2 L2.8,17.2 Z'),
    P('M6,9 L16,9 L16,12 L6,12 Z'),
    P('M9.6,4 L12.4,4 L12.4,9 L9.6,9 Z'),
    P('M3.4,2.6 L4.2,2.6 L4.2,12 L3.4,12 Z'),
    P('M17.8,2.6 L18.6,2.6 L18.6,12 L17.8,12 Z'),
  ],
};

// Ink or paper, whichever reads better on this colour.
export function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? INK : TELEGRAM;
}

// A silhouette into g, `size` px across, its top left at (x, y).
export function silhouette(g, unit, x, y, size, color, cut) {
  const s = size / 22;
  const sg = el('g', { transform: `translate(${x} ${y}) scale(${s})` }, g);
  for (const [tag, attrs] of SHAPES[unit] || SHAPES.inf) {
    const { 'data-cut': isCut, ...rest } = attrs;
    el(tag, { ...rest, fill: isCut ? cut : color }, sg);
  }
  return sg;
}

// The side rim on a chip: light (telegram) for the Entente, dark (leather) for the
// Central Powers, as approved at Gate B.
const RIM = { entente: '#F1E6C8', cp: '#221D18' };

// A chip's body: a thin ink outline, then the rim.
export function frame(g, x, y, w, h, fill, side) {
  el('rect', { x: x - 1, y: y - 1, width: w + 2, height: h + 2, rx: 3, fill: INK }, g);
  el('rect', { x: x + 0.75, y: y + 0.75, width: w - 1.5, height: h - 1.5, rx: 2, fill, stroke: RIM[side] ?? '#6E6253', 'stroke-width': 1.5 }, g);
}

export const CHIP = { w: 30, h: 17, gap: 1 };

// One chip, CHIP.w × CHIP.h screen px, drawn at (0,0) of g: silhouette, then the count.
export function chipBody(g, color, side, unit, n) {
  frame(g, 0, 0, CHIP.w, CHIP.h, color, side);
  const ink = inkOn(color);
  silhouette(g, unit, 2, 1.5, 14, ink, color);
  const t = el('text', { x: CHIP.w - 3, y: CHIP.h / 2 + 0.5, 'text-anchor': 'end', 'dominant-baseline': 'central', style: `font: 600 12px "Source Serif 4"; fill: ${ink};` }, g);
  t.textContent = String(n);
}

// A small picture of a unit for the sheets (buy cards, piece lists): an HTML-ready SVG
// string in the nation's colour.
export function unitIcon(unit, color, side, size = 34) {
  const svg = el('svg', { viewBox: '-1 -1 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'unit-icon' });
  el('rect', { x: -0.5, y: -0.5, width: 23, height: 23, rx: 3, fill: color, stroke: RIM[side] ?? '#6E6253', 'stroke-width': 1.2 }, svg);
  silhouette(svg, unit, 1.5, 1.5, 19, inkOn(color), color);
  return svg.outerHTML;
}

// The territory's colour for its owner, at the map's tint (img/map-europe.svg mixes
// the nation colour with paper; data-tint is the share of nation colour).
export function landFill(color, tint) {
  return mix(color, '#E8DCC0', 1 - tint);
}
