"""
ui_playthrough.py: plays a whole war through the real game UI in a phone-sized,
touch-enabled browser, and fails if anything breaks.

It's a regression check for docs/V2-PLAN.md. Run it before every pull request.
It doesn't judge strategy: it presses COMMIT every month, answers every telegram,
commander card and choice, and reads every newspaper.

A run PASSES when:
  - the war reaches the report card (however it ends: an early defeat counts),
  - Play again opens the New Campaign screen,
  - there are no console or page errors, and no HTTP errors (missing files).
It prints how many papers came out and who won, but neither decides the result.

Usage (from the repo root):
    python3 -m http.server 8765 &          # serve the game
    pip install playwright --break-system-packages   # once, if needed
    python3 tools/ui_playthrough.py --side entente --level regular
    python3 tools/ui_playthrough.py --side both
    python3 tools/ui_playthrough.py --side germany --seed 1916   # the same war every time
    python3 tools/ui_playthrough.py --all   # the standard set (see SUITE), fixed seeds,
                                            # then the V3 game's set (tools/ui_playthrough_v3.py)

If Playwright's own browser isn't downloaded (or doesn't match the pip version), the
script falls back to a Chromium it can find: $WF_BROWSER, then /opt/pw-browsers/chromium
(the cloud sessions have it there). Or run `python3 -m playwright install chromium`.

Options:
    --url      game URL (default http://localhost:8765/)
    --side     entente | germany | both
    --level    recruit | regular | veteran | field-marshal
    --width    viewport width in CSS px (390 = folded phone, 760 = unfolded)
    --seed     fix the game's random seed (a whole number, 1–2147483646), so the run
               repeats exactly; it's passed to the game as "?seed=" in the address.
               Without it each run is a different war. --all always uses the fixed
               seeds in SUITE.
    --browser  path to a Chrome/Chromium binary (default: Playwright's own)
    --shots    folder for screenshots of every new screen (optional)

Exit code 0 = pass, 1 = fail. Prints a short log: each choice made, each telegram
and paper headline, the report card, the number of papers, who won, and any errors.

Choices it makes (so runs are repeatable): appoints the historical commander,
Unrestricted U-boats, falls back to the Hindenburg Line, otherwise the first option.
"""
import argparse, asyncio, os, re, sys, time

# Chromium builds to try when Playwright's own browser is missing (see the header).
FALLBACK_BROWSERS = [os.environ.get("WF_BROWSER"), "/opt/pw-browsers/chromium"]

SUITE = [  # (side, level, width, seed): fixed seeds, so --all repeats exactly
    ("entente", "recruit", 390, 1914),
    ("entente", "regular", 390, 1915),
    ("germany", "regular", 390, 1916),
    ("both", "regular", 760, 1917),
]
SIDE_NAMES = {"entente": "the Entente", "germany": "Germany", "draw": "nobody (a draw)"}


def with_seed(url, seed):
    """The game's address with "?seed=" added (js/main.js reads it)."""
    if seed is None:
        return url
    return url + ("&" if "?" in url else "?") + f"seed={seed}"
NAV = {"btn-menu", "btn-end-phase", "btn-barometer", "btn-guide", "btn-best", "btn-nations",
       "btn-view", "btn-zoom-in", "btn-zoom-out", "btn-zoom-fit", "sheet-handle", "btn-skip"}
PREFER = ["appoint", "unrestricted", "fall back", "accept", "replace", "confirm",
          "continue", "to the map", "done", "close", "ok"]
OVERLAYS = ["#commander-screen", "#war-office", "#budget"]


async def play(url, side, level, width, browser_path=None, shots=None, seed=None):
    from playwright.async_api import async_playwright
    log, errs = [], []
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if browser_path:
            kw["executable_path"] = browser_path
        try:
            b = await p.chromium.launch(**kw)
        except Exception as e:
            # Playwright's own browser isn't there: try a Chromium that is.
            found = next((f for f in FALLBACK_BROWSERS if f and os.path.exists(f)), None)
            if browser_path or not found or "Executable doesn't exist" not in str(e):
                raise
            b = await p.chromium.launch(executable_path=found, args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append("page error: " + str(e)))
        page.on("response", lambda r: errs.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
        await page.goto(with_seed(url, seed))
        await page.wait_for_timeout(1500)
        await page.click("#btn-new-game")
        await page.click(f"[data-side={side}]")
        if side != "both":
            await page.click(f"[data-level={level}]")
        await page.click("#btn-begin")
        await page.wait_for_timeout(600)
        await page.click("#btn-menu"); await page.click("#btn-fast"); await page.click("#btn-menu")

        seen, papers, shot_n, last, stuck = set(), 0, 0, "", 0
        report, play_again_ok, winner = None, False, None
        t0 = time.time()

        async def snap(tag):
            nonlocal shot_n
            if shots:
                shot_n += 1
                await page.screenshot(path=f"{shots}/{shot_n:03d}_{tag}.png")

        for _ in range(4000):
            title = await page.inner_text("#game-title")
            phase = await page.inner_text("#phase-label")
            cur = f"{title} / {phase}"
            if cur != last:
                last, stuck = cur, 0
            # End of the war: the report card.
            if await page.is_visible("#report"):
                report = (await page.inner_text("#report")).replace("\n", " | ")
                await snap("report")
                # who won, from the saved game (before Play again starts a new one)
                winner = await page.evaluate("""()=>{try{const s=JSON.parse(localStorage.getItem('western-front-save'));
                    const r=(s.state||s).result||{};return [r.winner||null,r.reason||''];}catch(e){return [null,''];}}""")
                btn = await page.query_selector('#report button:has-text("Play again"), #report button:has-text("PLAY AGAIN")')
                if btn:
                    await btn.click(); await page.wait_for_timeout(600)
                    play_again_ok = await page.is_visible("#setup")
                break
            # Opening/enemy playback.
            if await page.is_visible("#btn-skip"):
                try:
                    await page.click("#btn-skip", timeout=800)
                except Exception:
                    pass
                continue
            # Newspaper.
            if await page.is_visible("#newspaper"):
                lines = [l for l in (await page.inner_text("#newspaper")).split("\n") if l.strip()]
                papers += 1
                head = next((l for l in lines if l.isupper() and len(l) > 12 and "DISPATCH" not in l
                             and "KRIEGSZEITUNG" not in l and "PENNY" not in l and "PFENNIG" not in l), "?")
                log.append(f"  paper  {title}: {head[:80]}")
                if papers == 1:
                    await snap("first_paper")
                await page.click("#newspaper", position={"x": 20, "y": 20})
                await page.wait_for_timeout(100)
                continue
            # Telegrams (some carry choices).
            if await page.is_visible("#telegram"):
                txt = (await page.inner_text("#telegram")).replace("\n", " ")
                key = txt[:80]
                if key not in seen:
                    seen.add(key); log.append(f"  telegram [{cur}] {txt[:100]}")
                choices = await page.evaluate("""()=>[...document.querySelectorAll('#telegram button')]
                    .filter(b=>b.offsetParent&&!b.disabled).map(b=>b.textContent.trim().replace(/\\s+/g,' '))""")
                if choices:
                    pick = next((c for c in choices if any(w in c.lower() for w in PREFER)), choices[0])
                    log.append(f"  choice [{cur}] -> {pick[:50]}")
                    await page.click(f'#telegram button:has-text("{pick[:18]}")')
                else:
                    await page.click("#telegram")
                await page.wait_for_timeout(120)
                continue
            # Commander cards, War Office, budget.
            handled = False
            for ov in OVERLAYS:
                if await page.is_visible(ov):
                    opts = await page.evaluate("""(s)=>[...document.querySelectorAll(s+' button')]
                        .filter(b=>b.offsetParent&&!b.disabled).map(b=>b.textContent.trim().replace(/\\s+/g,' '))""", ov)
                    key = ov + str(opts)[:60]
                    if key not in seen:
                        seen.add(key); log.append(f"  screen {ov} [{cur}] options={[o[:30] for o in opts][:4]}")
                        await snap(ov.strip('#'))
                    pick = next((o for o in opts if any(w in o.lower() for w in PREFER)), opts[0] if opts else None)
                    if pick:
                        await page.click(f'{ov} button:has-text("{pick[:18]}")', timeout=3000)
                    else:
                        await page.keyboard.press("Escape")
                    await page.wait_for_timeout(150)
                    handled = True
                    break
            if handled:
                continue
            # Commit, or answer whatever is blocking it.
            if await page.evaluate("()=>!document.querySelector('#btn-end-phase').disabled"):
                await page.click("#btn-end-phase")
                await page.wait_for_timeout(120)
                continue
            cands = await page.evaluate("""(nav)=>{const all=[...document.querySelectorAll('button')];
                return all.filter(b=>b.offsetParent&&!b.disabled&&!nav.includes(b.id)&&b.textContent.trim()
                  &&(b.closest('[id]')||{}).id!=='locator')
                  .map(b=>({i:all.indexOf(b),t:b.textContent.trim().replace(/\\s+/g,' ')}))}""", list(NAV))
            pick = next((c for c in cands if any(w in c["t"].lower() for w in PREFER)), cands[0] if cands else None)
            if pick:
                log.append(f"  answer [{cur}] -> {pick['t'][:50]}")
                await page.evaluate("(i)=>document.querySelectorAll('button')[i].click()", pick["i"])
                await page.wait_for_timeout(150)
            stuck += 1
            if stuck > 40:
                log.append(f"STUCK at {cur}")
                await snap("stuck")
                break
        elapsed = round(time.time() - t0)
        await b.close()

    # PASS: the report card was reached, Play again works, and nothing went wrong.
    # The number of papers and who won are only printed (an early defeat still passes).
    ok = bool(report) and play_again_ok and not errs
    who, why = winner or (None, "")
    won = SIDE_NAMES.get(who, "unknown") if report else "no result (the war didn't end)"
    seed_text = f" / seed {seed}" if seed is not None else ""
    print(f"\n=== {side} / {level} / {width}px{seed_text} : {'PASS' if ok else 'FAIL'} "
          f"({elapsed}s, {papers} papers, won by {won})")
    for l in log:
        print(l)
    print("  report card:", (report or "NONE")[:400])
    print("  papers:", papers)
    print("  won by:", won + (f" ({why})" if why else ""))
    print("  play again opens New Campaign:", play_again_ok)
    print("  errors:", errs[:10] if errs else "none")
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://localhost:8765/")
    ap.add_argument("--side", default="entente", choices=["entente", "germany", "both"])
    ap.add_argument("--level", default="regular", choices=["recruit", "regular", "veteran", "field-marshal"])
    ap.add_argument("--width", type=int, default=390)
    ap.add_argument("--browser", default=None)
    ap.add_argument("--shots", default=None)
    ap.add_argument("--seed", type=int, default=None, help="fix the game's random seed (1-2147483646)")
    ap.add_argument("--all", action="store_true", help="run the standard SUITE")
    a = ap.parse_args()
    if a.seed is not None and not 1 <= a.seed <= 2147483646:
        ap.error("--seed must be a whole number from 1 to 2147483646")
    runs = SUITE if a.all else [(a.side, a.level, a.width, a.seed)]
    results = [asyncio.run(play(a.url, s, l, w, a.browser, a.shots, seed)) for s, l, w, seed in runs]
    if a.all:
        # The Great War (V3, in v3/) too: tools/ui_playthrough_v3.py, its own fixed seeds.
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import ui_playthrough_v3
        results += ui_playthrough_v3.run_suite(a.url.rstrip("/") + "/v3/", a.browser, a.shots)
    print(f"\n{sum(results)}/{len(results)} passed")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
