// build-icons.mjs — makes the PNG icons from the SVG drawings, using the browser that
// Playwright drives (a tool for building the game, like tools/perf.mjs: the game
// itself never loads it). Run it after changing img/icon.svg or img/favicon.svg:
//   node tools/build-icons.mjs
// It writes:
//   img/icon-180.png  the iPhone home-screen icon (apple-touch-icon)
//   img/icon-192.png  img/icon-512.png  the icons in manifest.webmanifest
//   img/favicon-32.png  the browser-tab icon for browsers that don't take SVG

import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const jobs = [
  ['img/icon.svg', 'img/icon-180.png', 180],
  ['img/icon.svg', 'img/icon-192.png', 192],
  ['img/icon.svg', 'img/icon-512.png', 512],
  ['img/favicon.svg', 'img/favicon-32.png', 32],
];

const browser = await chromium.launch();
for (const [from, to, size] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const svg = readFileSync(join(root, from), 'utf8').replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.screenshot({ path: join(root, to), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  console.log(`${to}  ${size}×${size}`);
}
await browser.close();
