# artillery.py — V2.1 heavy artillery: the full metric set of docs/V2-PLAN.md §4.2
# for one setting of tools/wfsim.py.
#   python3 tools/artillery.py [heavy_art=A] [ha_capset=3320] [ha_stack=1] [--quick] [--json out.json]
# heavy_art='' (or leaving it out) is the Version 1.11 baseline.
# What it plays (fixed seeds, so it repeats exactly):
#   - Standard vs Standard and Expert vs Expert, 600 wars each, with the detailed counts;
#   - the other six matchups of tools/matchups.py, 200 wars each;
#   - the difficulty table of tools/levels.py, 80 wars a row (left out with --quick).
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
import wfsim
from sweep import sweep

YEARS = (1915, 1916, 1917, 1918)
NATS = ('GER', 'FRA', 'GBR', 'USA')

def parse(args):
    cfg = {}
    for a in args:
        k, v = a.split('=', 1)
        if k in ('heavy_art', 'ha_capset'): cfg[k] = v          # these two are text
        else: cfg[k] = float(v) if '.' in v else int(v)
    return cfg

def detail(job):
    """One war with everything counted."""
    skG, skE, cfg, seed = job
    g = wfsim.Game(skG, skE, cfg, seed=seed); r = g.play()
    st = g.stats
    return dict(r=r, t=g.t, mut=g.mutinied, att=st['attacks']['G'] + st['attacks']['E'],
                attG=st['attacks']['G'], attE=st['attacks']['E'],
                caps={y: st.get('caps_year', {}).get(y, 0) for y in YEARS},
                waste={n: {y: st.get('waste', {}).get(n, {}).get(y, 0) for y in YEARS} for n in NATS},
                bought=st.get('guns_bought', {}), guns=st['guns'])

def detailed(skG, skE, cfg, n):
    with Pool() as p: out = p.map(detail, [(skG, skE, cfg, i) for i in range(n)])
    m = {}
    for k in 'GED': m[k] = sum(o['r'] == k for o in out) / n
    m['turns'] = sum(o['t'] for o in out) / n + 1            # months played (Dec 1914 = month 1)
    m['mutiny'] = sum(o['mut'] for o in out) / n
    m['attacks'] = sum(o['att'] for o in out) / n
    m['caps'] = {y: sum(o['caps'][y] for o in out) / n for y in YEARS}
    m['waste'] = {nat: {y: sum(o['waste'][nat][y] for o in out) / n for y in YEARS} for nat in NATS}
    m['bought'] = {nat: sum(o['bought'].get(nat, 0) for o in out) / n for nat in NATS}
    m['captured'] = {s: sum(o['guns']['captured'][s] for o in out) / n for s in 'GE'}   # guns LOST by side s
    sup = {s: sum(o['guns']['support'][s] for o in out) for s in 'GE'}
    att = {'G': sum(o['attG'] for o in out), 'E': sum(o['attE'] for o in out)}
    m['support'] = {s: (sup[s] / att[s] if att[s] else 0) for s in 'GE'}
    m['defence'] = {s: sum(o['guns']['defence'][s] for o in out) / n for s in 'GE'}
    return m

OTHER = [('Turtle Germany vs Standard', 'turtle', 'standard'), ('Standard vs Turtle Entente', 'standard', 'turtle'),
         ('Beginner Germany vs Standard', 'beginner', 'standard'), ('Standard vs Beginner Entente', 'standard', 'beginner'),
         ('Reckless Germany vs Standard', 'novice', 'standard'), ('Standard vs Reckless Entente', 'standard', 'novice')]

def levels(cfg):
    # The same cases as tools/levels.py, with this cfg on top.
    saved = sys.argv; sys.argv = [saved[0]]
    import levels as L
    sys.argv = saved
    cases = []
    for lv in L.LEVELS:
        for ps in 'GE':
            for proxy in ('standard', 'beginner'):
                c, ask = L.cfg_for(lv, ps); c.update(cfg)
                g, e = (proxy, ask) if ps == 'G' else (ask, proxy)
                cases.append((f"{lv}|{ps}|{proxy}", g, e, c))
    out = sweep(cases, n=80, chunks=4)
    res = {}
    for (name, g, e), m in out:
        lv, ps, proxy = name.split('|'); res[name] = m[ps]
    return res

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    quick = '--quick' in sys.argv
    jpath = sys.argv[sys.argv.index('--json') + 1] if '--json' in sys.argv else None
    args = [a for a in args if a != jpath]
    cfg = parse(args)
    R = dict(cfg=cfg)
    R['std'] = detailed('standard', 'standard', cfg, 600)
    R['exp'] = detailed('expert', 'expert', cfg, 600)
    R['other'] = {name: {k: m[k] for k in 'GED'} for (name, g, e), m in sweep([(nm, g, e, cfg) for nm, g, e in OTHER], n=200, chunks=4)}
    if not quick: R['levels'] = levels(cfg)
    s = R['std']
    print(f"cfg {cfg}")
    print(f"Standard vs Standard (600): G {s['G']:.0%} E {s['E']:.0%} D {s['D']:.0%} | months {s['turns']:.1f} "
          f"attacks {s['attacks']:.1f} mutiny {s['mutiny']:.0%}")
    print("  captures a year " + ' / '.join(f"{s['caps'][y]:.1f}" for y in YEARS))
    for nat in NATS: print(f"  waste {nat} " + ' / '.join(f"{s['waste'][nat][y]:.1f}" for y in YEARS))
    print(f"  guns bought {s['bought']}  guns lost {s['captured']}  attacks with gun support {s['support']}  defensive fire {s['defence']}")
    e = R['exp']; print(f"Expert vs Expert (600): G {e['G']:.0%} E {e['E']:.0%} D {e['D']:.0%}")
    for k, m in R['other'].items(): print(f"{k}: G {m['G']:.0%} E {m['E']:.0%} D {m['D']:.0%}")
    if not quick:
        for k, v in R['levels'].items(): print(f"level {k}: player wins {v:.0%}")
    if jpath:
        with open(jpath, 'w') as f: json.dump(R, f, indent=1)
