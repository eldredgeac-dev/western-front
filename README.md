# Western Front 1914–18

A single-player, turn-based strategy game of the First World War on the Western Front,
from December 1914 to the Armistice in November 1918. Play Germany or the Entente; the
computer plays the other side. It's built for an iPhone in Safari, folded or unfolded, and
uses plain HTML, CSS and JavaScript with no build step.

**Play:** https://eldredgeac-dev.github.io/western-front/

The rules are in [`docs/RULES.md`](docs/RULES.md) and the build plan is in
[`docs/MILESTONES.md`](docs/MILESTONES.md).

## Changelog

### v1.0 — 5 December 2026 (game Version 12.1)
Version 1 is complete: the Western Front, December 1914 to November 1918, as either side
against the computer, or two players on one phone.
- **The war:** 48 monthly turns on a map of 72 territories; road and rail moves; attacks
  on a combat table with barrages, trenches and retreats; supply, replacements and
  National Will; dated events (gas, tanks, the Americans, Russia leaving); a balanced
  computer opponent on four levels (`docs/BALANCE.md`).
- **The war economy:** Manpower and Industry each month, munitions, research from 1915
  and new units (RULES.md §19).
- **Commanders:** a card for each nation's commander, with historical changes you can
  accept or refuse, and sacking.
- **The board:** an Axis & Allies-style map of territories and the campaign map; orders
  as grease-pencil arrows, played out after COMMIT; the war barometer; the Nations
  screen (the War Office).
- **The newspaper:** a front page each month, spun by the censor, with the Butcher's
  Bill, real voices of the war and cables from abroad, and an end-of-war report card
  against history.
- **Feel and sound:** barrage, dice and captures animated (all skippable, fast mode,
  Reduce Motion respected); sounds with a top-bar switch and optional background wind.
- **On the phone:** made for the iPhone folded or unfolded; add it to the home screen
  and it opens full screen with its own icon; autosave, with Export and Import.
- **Playtest tools:** field notes (☰ → Field note), Copy for Claude, a bug bundle file
  and a turn timer on the report card, for reporting what you find while playing.

Built in 14 milestones (`docs/MILESTONES.md`). The one still open is milestone 11, your
own playtest. Every design decision is in `docs/DECISIONS.md`.

## Turn on GitHub Pages (one time)
1. On GitHub, open the repo and go to **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Pick branch **main** and folder **/ (root)**, then tap **Save**.
4. After about a minute, the game is live at the link above. Every push or merge to
   `main` updates it. On iPhone you may need to pull down to refresh, or close and reopen
   the tab.

## Run it on your computer
ES modules don't work if you just double-click `index.html`, so use a small local web
server instead. In the repo folder, run:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in a browser.

## Run the tests
- **In a browser:** with the server above running, open
  http://localhost:8000/tests/tests.html. Green means everything passes.
- **In the terminal** (needs Node.js):

```bash
node tests/run.mjs
```

## Rebuild the map (only after changing map data)
The campaign map `img/map-west.svg` is made by a build script. The game itself doesn't
need it. Re-run it only after changing anchor towns in `data/boxes-west.json`, terrain
looks in `data/terrain.json`, or `tools/map-extra.json`:

```bash
cd tools && npm install && node build-map.mjs
```

It downloads Natural Earth rivers and elevation tiles once into `tools/cache/` (not
committed). It refuses to write the map if any territory would touch a box that isn't
its neighbour.

Add `?demo` to the game's address to see a sample war on the map: battle scars, pencil
notes, deep trenches and a planned attack.

## Folder guide
- `index.html`: the page
- `css/`: styles (the look is set by `docs/STYLE.md`)
- `js/`: code (`js/engine/` is the game logic and never touches the page)
- `data/`: game content as JSON
- `img/`: the campaign map, made by `tools/build-map.mjs`, and the app icons, made by
  `tools/build-icons.mjs` (`manifest.webmanifest` tells the phone about them)
- `sounds/`: the sounds, made by `tools/build-sounds.py` (see `sounds/CREDITS.md`)
- `fonts/`: free OFL fonts (see `fonts/CREDITS.md`)
- `tests/`: tests
- `docs/`: rules, history, style, balance and plan
- `tools/`: the Python balance simulator, the map, icon and sound builders, and the
  speed test

## Credits
- **Map data:** Natural Earth (public domain).
- **Elevation:** Terrarium tiles from AWS Open Data (Mapzen; SRTM, ETOPO1, EU-DEM and
  others).
- **Fonts:** SIL Open Font License (`fonts/CREDITS.md`).
- **Sounds:** made for this game and dedicated to the public domain, CC0
  (`sounds/CREDITS.md`).
