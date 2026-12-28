// run.mjs — run the tests from the terminal:  node tests/run.mjs
// Runs the shared tests in tests.js, then checks the project rules from CLAUDE.md
// by reading the source files.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAll, PALETTE } from './tests.js';
import { runV3 } from './v3-tests.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// List every file under a folder (skipping .git and node_modules).
function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

const files = listFiles(root).map((f) => relative(root, f).split('\\').join('/'));
const webFiles = files.filter((f) => /\.(js|mjs|html|css)$/.test(f));
const read = (f) => readFileSync(join(root, f), 'utf8');

// Each rule check returns a list of problems (empty = pass).
const ruleChecks = [
  ['rule: no Math.random() (use js/engine/rng.js)', () =>
    webFiles.filter((f) => f.startsWith('js/') && /Math\.random\s*\(/.test(read(f)))],

  ['rule: no paths starting with / in src or href', () =>
    webFiles.filter((f) => /(src|href)\s*=\s*["']\/(?!\/)/.test(read(f)))],

  ['rule: imports use relative paths', () =>
    webFiles.filter((f) => /from\s+["']\/(?!\/)/.test(read(f)))],

  ['rule: game files are lowercase-with-hyphens', () =>
    files.filter((f) => /^(js|css|data|tests)\//.test(f) || f === 'index.html')
      .filter((f) => !/^[a-z0-9\-./]+$/.test(f))],

  ['rule: js/engine/ never touches the page', () =>
    webFiles.filter((f) => f.startsWith('js/engine/') && /\b(document|window)\b/.test(read(f)))],

  ['rule: every data/*.json file is valid JSON', () =>
    files.filter((f) => f.startsWith('data/') && f.endsWith('.json')).filter((f) => {
      try { JSON.parse(read(f)); return false; } catch (err) { return true; }
    })],

  ['rule: js/engine/ never hard-codes place names', () =>
    webFiles.filter((f) => f.startsWith('js/engine/') && /Verdun|Paris|France/.test(read(f)))],

  // V3 (milestone G2): the new engine keeps the same rules as the old one.
  ['rule: v3 — no Math.random() in v3/js (use js/engine/rng.js)', () =>
    webFiles.filter((f) => f.startsWith('v3/js/') && /Math\.random\s*\(/.test(read(f)))],

  ['rule: v3 — v3/js/engine/ never touches the page', () =>
    webFiles.filter((f) => f.startsWith('v3/js/engine/') && /\b(document|window)\b/.test(read(f)))],

  ['rule: v3 — v3/js/engine/ never hard-codes place names', () =>
    webFiles.filter((f) => f.startsWith('v3/js/engine/') && /Verdun|Paris|France|London|Berlin|north-sea|'channel'|constantinople/.test(read(f)))],

  // V3 (milestone G3a): the game's screen in v3/
  ['rule: v3 — play.js, save.js and notes.js never touch the page (the tests run them in Node)', () =>
    ['v3/js/play.js', 'v3/js/save.js', 'v3/js/notes.js'].filter((f) => /\b(document|window)\b/.test(read(f)))],

  ['rule: v3 — the screen never hard-codes place names (they are in data/v3/map.json)', () =>
    webFiles.filter((f) => /^v3\/js\/(main|play|ui\/)/.test(f) && /Verdun|Paris|Picardy|London|Berlin|'north-sea'|'channel'|constantinople/.test(read(f)))],

  ['rule: v3 — every v3/js file has the version stamp from v3/js/version.js (no stale copies on phones)', () => {
    const version = (read('v3/js/version.js').match(/V3_VERSION = '([^']+)'/) || [])[1];
    const html = read('v3/index.html');
    const problems = [];
    for (const f of webFiles.filter((x) => x.startsWith('v3/js/') && x.endsWith('.js') && x !== 'v3/js/main.js')) {
      const rel = f.slice(3);
      if (!html.includes(`"./${rel}": "./${rel}?v=${version}"`)) problems.push(`${f} is missing from the import map in v3/index.html (or has an old version)`);
    }
    for (const f of ['css/game.css', 'js/main.js']) if (!html.includes(`./${f}?v=${version}`)) problems.push(`v3/${f} in v3/index.html needs ?v=${version}`);
    for (const f of ['js/engine/rng.js', 'js/ui/counters.js', 'js/ui/sound.js']) if (!html.includes(`"../${f}": "../${f}?v=${version}"`)) problems.push(`../${f} (shared with the classic game) needs ?v=${version} in v3/index.html`);
    return problems;
  }],

  ['rule: v3/css/game.css only uses docs/STYLE.md palette colours', () => {
    const hexes = read('v3/css/game.css').match(/#[0-9a-fA-F]{6}\b/g) || [];
    return [...new Set(hexes.filter((h) => !PALETTE.includes(h.toUpperCase())))];
  }],

  ['rule: v3 — engine and data file names are lowercase-with-hyphens', () =>
    files.filter((f) => /^(v3|data\/v3)\//.test(f)).filter((f) => !/^[a-z0-9\-./]+$/.test(f))],

  // V2c: attacks cost Industry; the player never sees Offensive Points (OP) any more
  ['rule: no Offensive Points (OP) anywhere the player sees', () =>
    files.filter((f) => /^(data\/.*\.json|js\/ui\/.*\.js|js\/main\.js|js\/engine\/(explain|telegrams|history)\.js|index\.html)$/.test(f))
      .filter((f) => /Offensive Point|\bOP\b/.test(read(f)))],

  ['rule: css/style.css only uses docs/STYLE.md palette colours', () => {
    const hexes = read('css/style.css').match(/#[0-9a-fA-F]{6}\b/g) || [];
    return [...new Set(hexes.filter((h) => !PALETTE.includes(h.toUpperCase())))];
  }],

  ['rule: every js file has the version stamp from js/version.js (no stale copies on phones)', () => {
    const version = (read('js/version.js').match(/VERSION = '([^']+)'/) || [])[1];
    const html = read('index.html');
    const problems = [];
    for (const f of files.filter((x) => x.startsWith('js/') && x.endsWith('.js') && x !== 'js/main.js')) {
      if (!html.includes(`"./${f}": "./${f}?v=${version}"`)) problems.push(`${f} is missing from the import map in index.html (or has an old version)`);
    }
    for (const f of ['css/style.css', 'js/main.js']) if (!html.includes(`./${f}?v=${version}`)) problems.push(`${f} in index.html needs ?v=${version}`);
    return problems;
  }],

  ['rule: index.html has the phone viewport tag', () => {
    const html = read('index.html');
    return html.includes('width=device-width, initial-scale=1, viewport-fit=cover') ? [] : ['index.html'];
  }],

  // Milestone 6 (STYLE.md §9): every sound the game plays exists, is under 100 KB, and
  // is credited (public domain or CC0) in sounds/CREDITS.md.
  ['rule: sounds — each file exists, is under 100 KB and is credited', () => {
    const names = [...read('js/ui/sound.js').matchAll(/^  (\w+): \{ gain/gm)].map((m) => m[1]);
    const credits = read('sounds/CREDITS.md');
    const problems = names.length >= 6 ? [] : ['js/ui/sound.js lists only ' + names.length + ' sounds'];
    for (const n of names) {
      const f = `sounds/${n}.mp3`;
      let size = -1;
      try { size = statSync(join(root, f)).size; } catch (e) { problems.push('missing ' + f); continue; }
      if (size > 100 * 1024) problems.push(`${f} is ${Math.round(size / 1024)} KB`);
      if (!credits.includes('`' + n + '.mp3`')) problems.push(`${f} is not in sounds/CREDITS.md`);
    }
    return problems;
  }],

  // Milestone 14: added to the home screen, the game opens full screen with its icon.
  ['rule: home screen — manifest, icons and favicon are linked and exist (relative paths)', () => {
    const html = read('index.html');
    const problems = [];
    for (const tag of ['rel="manifest" href="./manifest.webmanifest"', 'rel="apple-touch-icon" href="./img/icon-180.png"',
      'rel="icon" href="./img/favicon.svg"', 'name="apple-mobile-web-app-capable" content="yes"']) {
      if (!html.includes(tag)) problems.push('index.html: ' + tag);
    }
    let m = {};
    try { m = JSON.parse(read('manifest.webmanifest')); } catch (e) { problems.push('manifest.webmanifest: ' + e.message); }
    if (m.display !== 'standalone') problems.push('manifest display');
    if (m.start_url !== './') problems.push('manifest start_url');
    const files = [...(m.icons || []).map((i) => i.src), './img/icon-180.png', './img/favicon.svg', './img/favicon-32.png'];
    for (const f of files) {
      if (!f.startsWith('./')) problems.push('not relative: ' + f);
      try { read(f.slice(2)); } catch (e) { problems.push('missing ' + f); }
    }
    return problems;
  }],
];

// Node reads the data files straight from disk.
const results = await runAll(async (f) => JSON.parse(read(f)), async (f) => read(f));
results.push(...await runV3(async (f) => JSON.parse(read(f))));
for (const [name, fn] of ruleChecks) {
  const problems = fn();
  results.push(problems.length === 0
    ? { name, ok: true }
    : { name, ok: false, error: 'in ' + problems.join(', ') });
}

let failed = 0;
for (const r of results) {
  if (r.ok) console.log('  PASS  ' + r.name);
  else { failed++; console.log('  FAIL  ' + r.name + ' — ' + r.error); }
}
console.log(failed === 0
  ? `\nAll ${results.length} tests pass.`
  : `\n${failed} of ${results.length} tests FAILED.`);
process.exit(failed === 0 ? 0 : 1);
