# research.py — the V2d check (research from 1915) in docs/BALANCE.md: Standard vs
# Standard, with results, French mutinies, captures per year, Manpower a month per
# year (France's 1918 squeeze) and when each V2d tech arrives.
#   python3 tools/research.py [games=200] ['{"v2d": true, "helmet_every": 2}'] …
# Each JSON is one row (it changes tools/wfsim.py's DEFAULT settings). No JSON = the
# defaults on their own.
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wfsim
from multiprocessing import Pool
YEARS = (1915, 1916, 1917, 1918)

def one(args):
    cfg, seed = args
    g = wfsim.Game('standard', 'standard', cfg, seed=seed); r = g.play()
    return r, g.mutinied, g.stats.get('caps_year', {}), g.stats.get('mp', {}), g.stats.get('tech_at', {}), g.t

# Months of year y a war played (turn 1 = January 1915; the last turn is o[5]).
def months(last, y):
    return max(0, min(12, last - 12 * (y - 1915)))

def row(cfg, n):
    with Pool() as p: out = p.map(one, [(cfg, i) for i in range(n)])
    res = {k: sum(1 for o in out if o[0] == k) / n for k in 'GED'}
    print(f"{json.dumps(cfg)}: Germany {res['G']:.0%} Entente {res['E']:.0%} draw {res['D']:.0%}"
          f" | French mutinies {sum(o[1] for o in out) / n:.0%}")
    print('  captures a year: ' + '  '.join(f"{y} {sum(o[2].get(y, 0) for o in out) / n:.1f}" for y in YEARS))
    for nat in ('FRA', 'GBR', 'GER'):
        # Manpower a month: the year's total ÷ the months played in it (1915: 12, 1918: 11)
        print(f"  {nat} Manpower a month: " + '  '.join(
            f"{y} {sum(o[3].get(nat, {}).get(y, 0) for o in out) / max(1, sum(months(o[5], y) for o in out)):.2f}"
            for y in YEARS))
    techs = sorted({t for o in out for t in o[4] if t in wfsim.V2D_TECHS})
    for t in techs:
        ks = sorted(o[4][t] for o in out if t in o[4])
        print(f"  {t}: researched in {len(ks) / n:.0%} of wars, median {ks[len(ks) // 2]} (free on {wfsim.TECHS[t][1]})")

if __name__ == '__main__':
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 200
    cfgs = [json.loads(a) for a in sys.argv[2:]] or [{}]
    for c in cfgs: row(c, n)
