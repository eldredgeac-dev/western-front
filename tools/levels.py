import sys; import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sweep import *
# wfsim.DEFAULT already follows docs/RULES.md (table, Will, blockade, ending…), so the
# difficulty levels below only add their own bonuses on top.
BASE=dict()
# Extra key=value pairs change tools/wfsim.py's DEFAULT settings (numbers only),
# e.g. python3 tools/levels.py attack_ip=0 stock_cap=3 mun_target=3 heavy_barrage_e=0 (Version 1.8)
#   python3 tools/levels.py --only Recruit   runs one level only
#   python3 tools/levels.py heavy_art=C ha_capset=2220   V2.1 heavy artillery (text values)
ONLY=None
ARGS=[a for a in sys.argv[1:] if not a.startswith('--')]
if '--only' in sys.argv: ONLY=sys.argv[sys.argv.index('--only')+1]; ARGS=[a for a in ARGS if a!=ONLY]
BASE.update({k: (v if k in ('heavy_art', 'ha_capset') else float(v) if '.' in v else int(v)) for k, v in (a.split('=') for a in ARGS)})
LEVELS={ # player will bonus, ai will bonus, ai resource mult, ai skill, auto-reinforce (data/ai.json)
 'Recruit':      (15, 0, 0.8,'standard', True),
 'Regular':      (0, 0, 1.0, 'standard', False),
 'Veteran':      (0, 5, 1.15,'standard', False),
 'Field Marshal':(0, 10, 1.3, 'expert', False),
}
def cfg_for(level, player_side, auto=None):
    pw, aw, am, ask, ar = LEVELS[level]
    ai = 'E' if player_side=='G' else 'G'
    c=dict(BASE); c['will_bonus']={player_side:pw, ai:aw}; c['res_mult']={player_side:1.0, ai:am}
    c['auto_reinforce']={player_side: ar if auto is None else auto}
    return c, ask
if __name__=='__main__':
    cases=[]
    for lv in LEVELS:
        if ONLY and lv!=ONLY: continue
        for ps in ['G','E']:
            # sitter: a passive beginner who never moves; on Recruit also shown with auto-reinforce off
            for proxy, auto in [('standard',None),('beginner',None),('sitter',None)] + ([('sitter',False)] if LEVELS[lv][4] else []):
                c,ask=cfg_for(lv,ps,auto)
                g,e=(proxy,ask) if ps=='G' else (ask,proxy)
                tag = proxy[:3] + ('' if proxy!='sitter' else (' auto' if c['auto_reinforce'][ps] else ' off'))
                cases.append((f"{lv[:8]} P={ps} {tag}",g,e,c))
    out=sweep(cases,n=80,chunks=4)
    for (name,g,e),m in out:
        ps=name.split('P=')[1][0]
        win=m[ps]; lose=m['E' if ps=='G' else 'G']
        print(f"{name:26s} player win {win:.0%}  draw {m['D']:.0%}  loss {lose:.0%}")
