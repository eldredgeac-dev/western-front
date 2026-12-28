"""
ui_playthrough_v3.py: plays a whole war of The Great War (V3, the game in v3/) through
its real screen in a phone-sized browser, and fails if anything breaks.

`python3 tools/ui_playthrough.py --all` runs it too (after the classic game's runs),
so the checklist in CLAUDE.md covers both games.

A run PASSES when:
  - the war ends and the end-of-war report card shows (an early defeat counts),
  - at least one newspaper came out (one each winter, and one at the end),
  - Play again opens the New war screen,
  - a field note written mid-war is in the Copy for Claude text on the report card, and the
    sound stays switched off after a reload,
  - there are no console or page errors, and no HTTP errors (missing files).
Who won is only printed.

It doesn't judge strategy. Each turn it:
  - answers every telegram with its first choice and closes every report,
  - when the research strip is shown, opens it and funds each nation's first project
    it can afford (the order then stands, so later turns skip the step),
  - buys as much infantry as each nation can afford,
  - makes up to 3 attack moves with everything in a territory, at the first target,
    and confirms the odds sheet,
  - plays the battle board: skips the dice, sometimes swaps one loss to another kind
    of piece, takes the losses, and goes on to the next battle,
  - makes one rail move,
  - places everything it bought at the first place that glows,
  - and presses the main button to go on.
Once, early in the war, it reloads the page without the start options and taps
Continue, and checks the saved war comes back at the same date and step.

Usage (from the repo root):
    python3 -m http.server 8765 &
    python3 tools/ui_playthrough_v3.py --play cp --seed 1914
    python3 tools/ui_playthrough_v3.py --all

Options:
    --url      the V3 game's address (default http://localhost:8765/v3/)
    --play     cp | entente | both (who the player is; the computer plays the rest)
    --level    recruit | regular | veteran | field-marshal
    --width    viewport width in CSS px (390 = folded phone, 760 = unfolded)
    --seed     fix the war's random seed (passed as "?seed=")
    --browser  path to a Chrome/Chromium binary (default: Playwright's own)
    --shots    folder for a screenshot of each turn (optional)
"""
import argparse, asyncio, os, sys, time

FALLBACK_BROWSERS = [os.environ.get("WF_BROWSER"), "/opt/pw-browsers/chromium"]

SUITE = [  # (play, level, width, seed): fixed seeds, so --all repeats exactly
    ("cp", "regular", 390, 1914),
    ("entente", "recruit", 390, 1915),
    ("both", "regular", 760, 1916),
]

# Runs inside the page: tap a place on the map the way a finger does (the map listens
# for clicks on the territory shapes), even when it is in another front's view.
TAP = """(id) => document.querySelector(`[data-id="${id}"].territory, [data-id="${id}"].sea`)
  .dispatchEvent(new MouseEvent('click', { bubbles: true }))"""

# Attack moves: try each territory; where "Attack" is offered, choose everything and
# tap the first glowing target. Returns the moves made.
ATTACK = """(max) => {
  const tap = (id) => document.querySelector(`[data-id="${id}"].territory`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const made = [];
  for (const p of [...document.querySelectorAll('#map .territory')]) {
    if (made.length >= max) break;
    const from = p.dataset.id;
    tap(from);
    const mode = document.querySelector('[data-act=mode][data-id=attack]');
    if (!mode) continue;
    mode.click();
    document.querySelector('[data-act=all]')?.click();
    const t = document.querySelector('#map .target-attack');
    if (!t) continue;
    tap(t.dataset.id);
    document.querySelector('[data-act=confirmattack]')?.click();   // the odds sheet
    tap(t.dataset.id);                                             // its sheet: a general's order, if any
    const order = document.querySelector('[data-act=special][data-id^="order:"]');
    if (order) order.click();
    made.push(from + '>' + t.dataset.id + (order ? ' (ordered)' : ''));
  }
  document.getElementById('sheet-close')?.click();
  return made;
}"""

# One rail move: the first territory offering rail, one piece, the first target.
RAIL = """() => {
  const tap = (id) => document.querySelector(`[data-id="${id}"].territory`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  for (const p of [...document.querySelectorAll('#map .territory')]) {
    tap(p.dataset.id);
    const mode = document.querySelector('[data-act=mode][data-id=rail]');
    if (!mode) continue;
    mode.click();
    const plus = document.querySelector('[data-act^="pick:"][data-d="1"]:not([disabled])');
    if (!plus) continue;
    plus.click();
    const t = document.querySelector('#map .target');
    if (!t) continue;
    tap(t.dataset.id);
    document.getElementById('sheet-close')?.click();
    return p.dataset.id + '>' + t.dataset.id;
  }
  document.getElementById('sheet-close')?.click();
  return null;
}"""

# Place everything bought, each at the first glowing place.
PLACE = """() => {
  const tap = (id) => document.querySelector(`[data-id="${id}"].territory, [data-id="${id}"].sea`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  let n = 0;
  for (let i = 0; i < 40; i++) {
    const b = document.querySelector('[data-act=placepick]:not([disabled])');
    if (!b) break;
    b.click();
    const t = document.querySelector('#map .target');
    if (!t) break;
    tap(t.dataset.id);
    n++;
  }
  return n;
}"""

# Buy as much infantry as each nation can afford.
BUY = """() => {
  let n = 0;
  const tabs = [...document.querySelectorAll('[data-act=nation]')].map((b) => b.dataset.n);
  for (const nat of tabs) {
    document.querySelector(`[data-act=nation][data-n="${nat}"]`).click();
    for (let i = 0; i < 30; i++) {
      const plus = document.querySelector(`[data-act="buy:${nat}:inf"][data-d="1"]:not([disabled])`);
      if (!plus) break;
      plus.click(); n++;
    }
  }
  return n;
}"""

# The research strip: open it and fund each nation's first project it can afford.
RESEARCH = """() => {
  document.querySelector('[data-act=research]')?.click();
  const funded = [];
  for (let i = 0; i < 6; i++) {
    const b = document.querySelector('[data-act=fund]:not([disabled])');
    if (!b) break;
    funded.push(b.dataset.n + ':' + b.dataset.id);
    b.click();
  }
  return funded;
}"""

# The battle board's losses: on odd calls, move one loss from the first kind of piece
# to another (when it can), then take the losses.
LOSSES = """(swap) => {
  let swapped = false;
  if (swap) {
    const minus = document.querySelector('[data-act^="loss:"][data-d="-1"]:not([disabled])');
    if (minus) {
      const u = minus.dataset.act;
      minus.click();
      const plus = [...document.querySelectorAll('[data-act^="loss:"][data-d="1"]:not([disabled])')].find((b) => b.dataset.act !== u);
      if (plus) { plus.click(); swapped = true; }
      else document.querySelector(`[data-act="${u}"][data-d="1"]`).click();
    }
  }
  document.querySelector('[data-act=takelosses]:not([disabled])')?.click();
  return swapped;
}"""

STATUS = """() => ({
  cover: !document.getElementById('cover').hidden,
  start: !document.getElementById('start').hidden,
  paper: document.getElementById('paper').hidden ? null : document.querySelector('.newspaper h2').innerText,
  again: !!document.querySelector('[data-act=again]'),
  result: document.getElementById('cover-body').innerText.split('\\n').filter(Boolean).slice(1, 3).join(' / '),
  rolling: !!document.querySelector('.board.rolling'),
  losses: !!document.querySelector('[data-act=takelosses]'),
  nextBattle: !!document.querySelector('[data-act=nextbattle]'),
  strip: !!document.querySelector('[data-act=research]'),
  answer: [...document.querySelectorAll('[data-act=answer]')].map((b) => b.dataset.id),
  close: !!document.querySelector('[data-act=close]'),
  next: !document.getElementById('next').disabled,
  side: document.getElementById('side').textContent,
  date: document.getElementById('date').textContent,
  sheet: document.getElementById('sheet-body').innerText.slice(0, 300),
})"""


# The field notes (G5c): write one with the pencil, as a player would.
NOTE = "Playthrough note"
WRITE_NOTE = """(text) => {
  document.getElementById('note').click();
  const box = document.querySelector('#notes textarea');
  box.value = text;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('#notes [type=submit]').click();
  return document.getElementById('notes').hidden;
}"""


async def notes_on_report(page):
    """On the report card: open the notes, copy them, and check the text has the note."""
    await page.click("#cover [data-act=notes]")
    await page.click("#notes button.primary:text('Copy for Claude')")
    await page.wait_for_function("document.querySelector('.notes-status').textContent.startsWith('Copied')")
    text = await page.evaluate("navigator.clipboard.readText()")
    await page.click("#notes .paper-bar button")
    return NOTE in text and "**Result:**" in text


async def launch(p, browser_path):
    tries = [browser_path] if browser_path else [None] + [b for b in FALLBACK_BROWSERS if b]
    last = None
    for path in tries:
        try:
            return await p.chromium.launch(**({"executable_path": path} if path else {}))
        except Exception as e:  # Playwright's browser missing: try the next one
            last = e
    raise last


async def play(url, who, level, width, browser_path=None, shots=None, seed=None):
    from playwright.async_api import async_playwright
    errs, log = [], []
    result, again_ok = None, False
    t0 = time.time()
    address = url + ("&" if "?" in url else "?") + f"play={who}&level={level}" + (f"&seed={seed}" if seed else "")
    async with async_playwright() as p:
        b = await launch(p, browser_path)
        page = await b.new_page(viewport={"width": width, "height": 844 if width < 700 else 640}, has_touch=True)
        await page.context.grant_permissions(["clipboard-read", "clipboard-write"])
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append("page: " + str(e)))
        page.on("response", lambda r: errs.append(f"http {r.status}: {r.url}") if r.status >= 400 else None)
        await page.goto(address)
        await page.wait_for_selector("#next", state="attached")
        await page.wait_for_timeout(600)
        last_date, stuck, steps, battles, swaps, funded = None, 0, 0, 0, 0, 0
        continued = None
        papers = 0
        notes_ok = False
        while steps < 3000:
            steps += 1
            st = await page.evaluate(STATUS)
            if st["paper"]:
                papers += 1
                log.append(f"  newspaper: {st['paper']}")
                if shots:
                    os.makedirs(shots, exist_ok=True)
                    await page.wait_for_timeout(500)
                    await page.screenshot(path=os.path.join(shots, f"{who}-paper-{papers}.png"))
                await page.click("[data-act=closepaper]"); continue
            if st["again"]:
                if shots:
                    await page.screenshot(path=os.path.join(shots, f"{who}-report.png"))
                result = st["result"]
                notes_ok = await notes_on_report(page)
                await page.click("[data-act=again]")
                await page.wait_for_timeout(200)
                again_ok = (await page.evaluate(STATUS))["start"]
                break
            if st["cover"]:
                await page.click("#ready"); continue
            if st["answer"]:
                log.append(f"  telegram ({st['date']}): {st['answer'][0]}")
                await page.click(f"[data-act=answer][data-id=\"{st['answer'][0]}\"]"); continue
            if st["close"]:
                await page.click("[data-act=close]"); continue
            if st["rolling"]:
                await page.click("[data-act=skiproll]"); continue
            if st["losses"]:
                battles += 1
                swaps += 1 if await page.evaluate(LOSSES, battles % 2 == 1) else 0
                await page.wait_for_timeout(20); continue
            if st["nextBattle"]:
                await page.click("[data-act=nextbattle]"); continue
            if not st["next"]:
                stuck += 1
                if stuck > 200:
                    log.append(f"STUCK at {st['date']} / {st['side']}")
                    break
                await page.wait_for_timeout(100)
                continue
            stuck = 0
            if st["date"] != last_date:
                last_date = st["date"]
                log.append(f"{st['date']}: {st['side']}")
                if shots:
                    os.makedirs(shots, exist_ok=True)
                    await page.screenshot(path=os.path.join(shots, f"{who}-{len(log):02d}.png"))
            step = st["side"].split("·")[-1].strip()
            # Once, in the second turn: write a field note, switch the sound off, then reload and Continue the saved war.
            if continued is None and st["date"] != log[0].split(":")[0] and step == "Buy":
                filed = await page.evaluate(WRITE_NOTE, NOTE)
                await page.click("#mute")
                await page.goto(url)
                await page.wait_for_selector("#continue", timeout=5000)
                await page.click("#continue")
                await page.wait_for_timeout(300)
                back = await page.evaluate(STATUS)
                continued = back["date"] == st["date"] and back["side"] == st["side"]
                muted = await page.evaluate("document.getElementById('mute').classList.contains('off')")
                log.append(f"  field note filed: {filed}, still muted: {muted}")
                continued = continued and filed and muted
                await page.click("#mute")
                log.append(f"  continued the saved war: {continued}")
                continue
            if step == "Research" and st["strip"]:
                got = await page.evaluate(RESEARCH)
                funded += len(got)
                if got:
                    log.append("  research: " + ", ".join(got))
            if step == "Buy":
                n = await page.evaluate(BUY)
                log.append(f"  bought {n} infantry")
            elif step == "Attack":
                made = await page.evaluate(ATTACK, 3)
                if made:
                    log.append("  attacks: " + ", ".join(made))
            elif step == "Move":
                r = await page.evaluate(RAIL)
                if r:
                    log.append("  rail: " + r)
            elif step == "Place":
                await page.evaluate(PLACE)
            await page.click("#next")
            await page.wait_for_timeout(30)
        elapsed = round(time.time() - t0)
        await b.close()

    ok = bool(result) and papers > 0 and again_ok and not errs and continued is True and notes_ok
    seed_text = f" / seed {seed}" if seed else ""
    print(f"\n=== V3 {who} / {level} / {width}px{seed_text} : {'PASS' if ok else 'FAIL'} ({elapsed}s)")
    for line in log[-12:]:
        print(line)
    print("  attack moves made:", sum(l.count(">") for l in log if l.startswith("  attacks")),
          "· generals' orders:", sum(l.count("(ordered)") for l in log),
          "· rail moves:", sum(1 for l in log if l.startswith("  rail")))
    print("  battles on the board:", battles, "· losses chosen by hand:", swaps, "· projects funded:", funded)
    print("  newspapers read:", papers)
    print("  continue after a reload:", continued)
    print("  field note in Copy for Claude:", notes_ok)
    print("  result:", result or "NONE (the war didn't end)")
    print("  play again opens New war:", again_ok)
    print("  errors:", errs[:10] if errs else "none")
    return ok


def run_suite(url="http://localhost:8765/v3/", browser=None, shots=None):
    """The fixed-seed runs (tools/ui_playthrough.py --all calls this too)."""
    return [asyncio.run(play(url, w, l, wd, browser, shots, s)) for w, l, wd, s in SUITE]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://localhost:8765/v3/")
    ap.add_argument("--play", default="cp", choices=["cp", "entente", "both"])
    ap.add_argument("--level", default="regular", choices=["recruit", "regular", "veteran", "field-marshal"])
    ap.add_argument("--width", type=int, default=390)
    ap.add_argument("--browser", default=None)
    ap.add_argument("--shots", default=None)
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--all", action="store_true", help="run the standard SUITE")
    a = ap.parse_args()
    if a.all:
        results = run_suite(a.url, a.browser, a.shots)
    else:
        results = [asyncio.run(play(a.url, a.play, a.level, a.width, a.browser, a.shots, a.seed))]
    print(f"\n{sum(results)}/{len(results)} passed")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
