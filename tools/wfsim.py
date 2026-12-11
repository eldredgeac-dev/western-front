"""Monte Carlo simulator of docs/RULES.md (Western Front 1914-18, V1).
V2.1 heavy artillery (docs/V2-PLAN.md §4) is here behind cfg heavy_art, off by default (BALANCE.md).
Abstracted but follows the rules: grid map, attacks paid in munitions (V2c)/RP, 2d6 odds table,
trenches, supply, rail, events, reinforcements, National Will, victory.
Both sides are played by an AI with a skill level (novice/standard/expert).
"""
import random, copy
from collections import deque

LANES, COLS = 12, 6           # cols: 0=E3 1=E2 2=E1 | 3=G1 4=G2 5=G3
COLNAMES = ['1:2', '1:1', '3:2', '2:1', '3:1', '4:1']
RATIOS = [0.5, 1, 1.5, 2, 3, 4]
BANDS = [(2, 4), (5, 6), (7, 7), (8, 9), (10, 11), (12, 12)]
# The combat table, exactly as docs/RULES.md §9.3 [balanced]: TABLE0[column] lists
# (attacker loss, defender loss, retreat) for each 2d6 band in BANDS.
# (The 1:2 and 1:1 columns used to be patched in by tools/t2.py; they now live here.)
TABLE0 = {  # (A, D, R) by column, by band
 0: [(4,0,0),(3,1,0),(3,1,0),(2,1,0),(2,1,0),(2,2,0)],
 1: [(3,1,0),(3,1,0),(2,1,0),(2,2,0),(2,2,0),(1,3,1)],
 2: [(3,1,0),(2,2,0),(2,2,0),(1,2,0),(1,3,1),(1,3,1)],
 3: [(2,1,0),(2,2,0),(1,2,0),(1,3,1),(1,3,1),(0,4,1)],
 4: [(2,2,0),(1,2,0),(1,3,1),(1,3,1),(0,4,1),(0,4,1)],
 5: [(1,2,0),(1,3,1),(1,3,1),(0,4,1),(0,4,1),(0,5,1)],
}
TABLE = TABLE0
P2D6 = {s: sum(1 for a in range(1,7) for b in range(1,7) if a+b == s)/36 for s in range(2,13)}
BANDP = [sum(P2D6[s] for s in range(lo, hi+1)) for lo, hi in BANDS]

VP = {(0,0):8,(0,5):2,(1,0):3,(2,4):3,(4,5):2,(5,0):5,(5,5):2,(6,0):15,(7,5):2,
      (8,1):2,(8,0):2,(9,5):5,(10,2):5,(10,0):2,(10,5):4,(11,0):2,(11,5):3}
FORTRESS = {(10,2),(10,5)}
PARIS, PORTS, HAZE = (6,0), (0,0), (1,0)
WET_LANES = {0,1,2}; CHALK_LANES = {3,4,5,7,8}; OPEN_LANES = {4,5,8}
RIDGE = {(1,3),(2,3),(3,3),(7,3),(8,3),(10,2),(10,3)}
FOREST_LANES = {9}; MOUNTAIN_LANES = {11}; FLOODED = {(0,2)}
def terrain_shift(box, month, attackers_have_tank):
    l, c = box; sh = 0
    if box in FLOODED: sh -= 2
    if box in RIDGE: sh -= 1
    if l in FOREST_LANES or l in MOUNTAIN_LANES: sh -= 1
    if l in WET_LANES and month in (9,10,11): sh -= 1
    if attackers_have_tank and not (l in FOREST_LANES or l in MOUNTAIN_LANES):
        sh += 2 if l in OPEN_LANES else 1
    return sh

def ym(t):  # turn 0 = Dec 1914
    m = 11 + t
    return 1914 + m // 12, m % 12 + 1
def mkey(t):
    y, m = ym(t); return y*100 + m

# The default settings follow docs/RULES.md. (They used to be passed in by
# tools/levels.py; levels.py now only adds the difficulty levels on top.)
DEFAULT = dict(
  will={'GER':108,'FRA':75,'GBR':85,'USA':90},            # §11 starting Will (GER 108 with the economy, §19)
  stack=3, dug_in_level=2, winter_shift=1, mutiny_at=35,   # §5 stacking, §9.4 dug in, §9.2 winter, §10 mutinies
  blockade1=1, blockade1_every=2,                          # §10 1916: GER −1 Will every other month
  blockade2=1,                                             # §10 1917 Turnip Winter: GER −1 every month
  blockade3=2,                                             # §10 1918 Hunger: GER −2 every month
  uboat_gbr=2, paris_loss=25, ports_loss=15,               # §10 U-boats, §11 Paris and the Channel Ports
  loss_div={'GER':3,'FRA':2,'GBR':2,'USA':3},             # §4, §11: 1 Will per 3 (GER, USA) or 2 (FRA, GBR) steps
  commanders=True,                                         # §15 commander cards
  fail_mode='futile', futile_pen=3,                        # §9.4 futile attacks cost 3 Will
  mandate=0, mandate_ger=20,                               # §10 Kaiserschlacht gamble: GER −20 if no attack Apr–Oct 1918 (−15 before v1.7)
  score_end=True, avg_score=True, draw_margin=2,           # §11 Armistice Score (GER − FRA/GBR average), ±2 is a draw
  end_ger_will=25, end_boxes=3,                            # (old ending, unused while score_end is on)
  res_mult={'G':1.0,'E':1.0}, will_bonus={'G':0,'E':0},    # §13 difficulty (set by levels.py)
  # §19 the war economy (Version 1.3). economy=False plays Version 1.2 (no stockpile,
  # no research, no cities); then also set will GER 105 to get the old results.
  economy=True,                                            # §19 on
  split=True,                                              # separate Manpower and Industry (not one shared budget)
  blockade_pp=0,                                           # §19.3 the blockade does NOT cut German Industry
  industry=True,                                           # §19.3 industrial cities
  stock_cap=6,                                             # §19.4 munitions stockpile, max 6 (3 before V2c)
  mun_target=6,                                            # §19.7 the computer tops the stockpile up to 6
  res_cap=3,                                               # §19.7 ...then up to 3 IP a month into research
  pp_extra={'GER':(1,1), 'FRA':(0,1), 'GBR':(0,0), 'USA':(0,0)},  # §19.2 war-economy bonus (1915, 1916+)
  # §19.9 buying units with Industry (Version 1.8, V2a). buy=False plays Version 1.7 exactly.
  buy=True,
  buy_inf=(6, 2, 2),                                       # infantry: IP, MP, steps it arrives with
  buy_tank=(8, 1, 2),                                      # tank: IP, MP, steps (needs the nation's tank tech)
  buy_cap={'GER':(4,1), 'FRA':(2,3), 'GBR':(3,3), 'USA':(0,0)},  # most units bought in the war (infantry, tanks)
  buy_delay=1,                                             # months between paying in full and arriving
  buy_from=191501,                                         # first month an order can be placed
  # V2c (C4, RULES.md Version 1.9 §9.1): attacks cost Industry instead of Offensive
  # Points. Each attack takes attack_ip munitions from the stockpile (on top of its
  # barrage), and attack_limit caps a nation's attacks a month. To play Version 1.8
  # (OP) again: attack_ip=0 stock_cap=3 mun_target=3 heavy_barrage_e=0.
  attack_ip=1, attack_limit=3, ger_ip_1918=0, usa_ip_late=0,
  heavy_barrage_e=191801, heavy_barrage_g=0,               # §9.1 heavier barrages: Entente +1 max from Jan 1918 (0 = never)
  # V2d (RULES.md Version 1.10 §9.2, §19.5): research from 1915. v2d=False plays Version 1.9 exactly.
  v2d=True,
  helmet_mp=1, helmet_every=3,                             # helmets: +1 Manpower in every 3rd month (Mar, Jun, Sep, Dec)
  tw_mode='surprise', tw_min=3, tw_months=3,               # trench mortars / flamethrowers: +1 vs trench 3 for 3 months after arrival
  tech_cost={},                                            # optional cost overrides, e.g. {'mortar': 8}
  trench_cap=2,                                            # most columns from trench-breaking (storm, mortar, flame, barrage above 2); 99 = no cap
  # V2.1 heavy artillery (docs/V2-PLAN.md §4; NOT in RULES.md yet, off by default).
  # heavy_art: '' = off (plays Version 1.11 exactly), or the variant:
  #   'A' guns support barrages (+1 column, once a month each)   'B' A + defensive fire (−1 column, costs 1 munition)
  #   'C' A + Germany starts with 2 guns and loses the 1915 "Heavy howitzers" trait   'D' B + C
  heavy_art='',
  ha_capset='3320',                                        # war limits GER, FRA, GBR, USA (V2-PLAN §4.2: '3320' or '2220')
  ha_prog=2,                                               # France's limit +2 with the Heavy artillery programme (§19.5)
  ha_cost=(6, 1, 2),                                       # IP, MP, steps it arrives with
  ha_from=191501,                                          # first month a gun can be ordered
  ha_from_nat=0,              # 1: historical arrival dates (GER 1915-01, GBR 1916-01, FRA 1916-07), V2.1 lever b
  ha_minbar_e=1,              # the smallest barrage Entente guns need to support (V2.1 lever a: 2)
  ha_ger_start=0,                                          # Gate B option (c): extra German starting guns, trait kept (1 = one gun at Verdun's support row)
  ha_stack=1,                                              # 1: guns don't count towards stacking (at most 1 gun per box); 0: a gun is 1 of the 3 pieces
)
# §19.9: which research lets a nation buy tanks.
TANK_TECH = {'GBR': 'tanks', 'FRA': 'renault', 'GER': 'a7v'}

def resources(nat, t, cfg, side):
    y, m = ym(t); k = y*100+m
    if nat == 'GER':
        op = 4 if y >= 1918 else 2; mu = 3
        rp = 1 if k >= 191808 else (2 if y >= 1917 else 3)
    elif nat == 'FRA':
        op = 2; mu = (5 if y >= 1918 else 4 if y >= 1917 else 3 if y >= 1916 else 2) if cfg.get('traits', True) else (3 if y >= 1916 else 2)
        rp = 1 if y >= 1918 else (2 if y >= 1916 else 3)
    elif nat == 'GBR':
        op = 3 if y >= 1918 else (2 if y >= 1916 else 1)
        mu = 4 if y >= 1917 else (3 if y >= 1916 else 1)
        rp = 3 if y >= 1916 else 2
    elif nat == 'USA':
        op = 2 if k >= 191808 else 1; mu = 1; rp = 2
    else:
        return 0, 0, 0
    f = cfg['res_mult'][side]
    return op, int(round(mu*f)), int(round(rp*f))

def reinf_schedule(us_declare):
    R = {}
    def add(k, nat, typ='inf', n=1):
        R.setdefault(k, []).extend([(nat, typ)]*n)
    for k in [191503,191506,191509,191601,191604,191607,191610]: add(k,'GER')
    add(191703,'GER',n=2); add(191706,'GER',n=2)
    add(191801,'GER',n=3); add(191802,'GER',n=3); add(191803,'GER',n=2)
    for k in [191502,191504,191506,191509]: add(k,'FRA')
    for k,n in [(191503,2),(191505,2),(191507,2),(191509,1),(191601,2),(191603,1)]: add(k,'GBR',n=n)
    add(191609,'GBR','tank'); add(191711,'GBR','tank'); add(191808,'GBR','tank',2)
    add(191704,'FRA','tank'); add(191806,'FRA','tank'); add(191808,'FRA','tank')
    if us_declare:
        base = [(7,1),(11,1),(12,1),(13,2),(14,2),(15,3),(16,3),(17,2),(18,1)]
        y, m = us_declare // 100, us_declare % 100
        for off, n in base:
            mm = m - 1 + off; k = (y + mm//12)*100 + mm % 12 + 1
            if k <= 191811: add(k, 'USA', 'usinf', n)
    return R

SKILL = {
 # min_col: lowest column it will attack at; noise: random score jitter; mun: spends munitions well
 'novice':   dict(thresh=-0.6, attr_w=0.0, loss_w=0.1, min_col=1, noise=0.8, smart_mun=False, rail_eff=0.5, hindenburg=False, focus=0.0, uboat=0.5, stop_loss=False),
 'standard': dict(attr_w=0.5, loss_w=0.5, min_col=3, noise=0.1, smart_mun=True,  rail_eff=1.0, hindenburg=True,  focus=0.3, uboat=1.0, stop_loss=True),
 'turtle':   dict(attr_w=0.5, loss_w=0.5, min_col=9, noise=0.1, smart_mun=True, rail_eff=1.0, hindenburg=True, focus=0.3, uboat=1.0, stop_loss=True),
 'beginner': dict(thresh=-0.2, attr_w=0.0, loss_w=0.3, min_col=2, noise=0.5, smart_mun=False, rail_eff=0.5, hindenburg=False, focus=0.0, uboat=0.5, stop_loss=False),
 # sitter: a passive beginner (DECISIONS.md 172) — attacks like the beginner but never moves its own pieces;
 # with cfg auto_reinforce[side] its idle rear pieces still move up (RULES.md §13 auto-reinforce, Recruit)
 'sitter':   dict(thresh=-0.2, attr_w=0.0, loss_w=0.3, min_col=2, noise=0.5, smart_mun=False, rail_eff=0.5, hindenburg=False, focus=0.0, uboat=0.5, stop_loss=False, moves=False),
 'patient':  dict(attr_w=0.5, loss_w=0.5, min_col=4, noise=0.1, smart_mun=True, rail_eff=1.0, hindenburg=True, focus=0.3, uboat=1.0, stop_loss=True),
 'expert':   dict(attr_w=1.0, loss_w=0.6, min_col=3, noise=0.05,smart_mun=True,  rail_eff=1.0, hindenburg=True,  focus=1.0, uboat=1.0, stop_loss=True, expert=True),
}

def best_col_low(g, att, tb, mn, s):
    c = g.column(att, tb, mn, s); return c is not None and c <= 1

# The war economy (docs/RULES.md §19). Must match data/economy.json.
# TECHS: research (§19.5). Historical month (None = never happened), earliest month, cost in IP.
TECHS = {  # name: (nation, historical key or None, earliest key, cost)
 'creeping': ('ENT', 191606, 191601, 8),
 'tanks':    ('GBR', 191609, 191603, 10),
 'renault':  ('FRA', 191806, 191801, 8),
 'heavyart': ('FRA', None,   191601, 10),
 'depth':    ('GER', 191701, 191607, 8),
 'storm':    ('GER', 191801, 191707, 10),
 'a7v':      ('GER', None,   191801, 12),
 # V2d: research from 1915 (RULES.md §19.5; dates in docs/HISTORY.md). Only with cfg v2d.
 'helmet_fra': ('FRA', 191509, 191504, 4),   # Adrian helmet
 'helmet_gbr': ('GBR', 191604, 191509, 4),   # Brodie helmet
 'helmet_ger': ('GER', 191602, 191511, 4),   # Stahlhelm
 'mortar':     ('ENT', 191604, 191509, 6),   # Stokes trench mortar
 'flame':      ('GER', 191507, 191502, 6),   # Flammenwerfer
}
V2D_TECHS = {'helmet_fra', 'helmet_gbr', 'helmet_ger', 'mortar', 'flame'}
HELMET = {'FRA': 'helmet_fra', 'GBR': 'helmet_gbr', 'GER': 'helmet_ger'}
# INDUSTRY: industrial cities (§19.3), box (lane-1, column) -> (nation it belongs to, IP lost if captured).
# Lille (2,4) also gives France +1 IP when the Entente retakes it.
INDUSTRY = {(6,0): ('FRA', 3), (0,0): ('GBR', 2), (5,0): ('FRA', 1),
            (2,4): ('GER', 1), (10,5): ('GER', 2), (9,5): ('GER', 1)}

def cmdr(g, nat):
    if not g.cfg.get('commanders'): return None
    r = _cmdr(g, nat)
    return None if r in g.cfg.get('cmd_off', ()) else r

def _cmdr(g, nat):
    k = mkey(g.t)
    if nat == 'FRA': return 'joffre' if k <= 191611 else ('nivelle' if k <= 191704 else 'petain')
    if nat == 'GBR': return 'french' if k <= 191511 else 'haig'
    if nat == 'GER': return 'falkenhayn' if k <= 191608 else 'hl'
    if nat == 'USA': return 'pershing'
    if nat == 'ENT': return 'foch' if k >= 191804 else None

class Game:
    def __init__(self, skillG, skillE, cfg=None, seed=0):
        self.cfg = copy.deepcopy(DEFAULT)
        if cfg:
            for k, v in cfg.items(): self.cfg[k] = v
        self.rng = random.Random(seed)
        self.sk = {'G': SKILL[skillG], 'E': SKILL[skillE]}
        self.owner = {(l,c): ('E' if c < 3 else 'G') for l in range(LANES) for c in range(COLS)}
        self.trench = {(l,c): (1 if c in (2,3) else 0) for l in range(LANES) for c in range(COLS)}
        self.units = []
        self.will = {n: self.cfg['will'][n] for n in ['GER','FRA','GBR']}
        self.will['GER'] += self.cfg['will_bonus']['G']
        self.will['FRA'] += self.cfg['will_bonus']['E']; self.will['GBR'] += self.cfg['will_bonus']['E']
        self.pool = {'GER':0,'FRA':0,'GBR':0,'USA':0,'BEL':0}
        self.us_declare = None; self.mutiny_left = 0; self.mutiny_served = 0; self.mutinied = False
        self.uboat_left = 0; self.result = None; self.t = 0
        self.stats = dict(caps={'G':0,'E':0}, attacks={'G':0,'E':0}, will_hist=[])
        for l in range(12): self.add('GER','inf',(l,3))
        for l in [1,5,6,7,10]: self.add('GER','inf',(l,4))
        self.add('BEL','inf',(0,2)); a1 = self.add('GBR','inf',(1,2)); a2 = self.add('GBR','inf',(2,2))
        if self.cfg.get('commanders') and 'french' not in self.cfg.get('cmd_off', ()): a1['elite'] = a2['elite'] = True
        for l in range(3,12): self.add('FRA','inf',(l,2))
        for l in [0,1,3,5,6,7,8,10,11]: self.add('FRA','inf',(l,1))
        self.reinf = None
        self.season_att = {}
        self.nivelle_used = False
        self.stock = {n: 0 for n in ['GER','FRA','GBR','USA']}
        self.econ_rp = {n: 0 for n in ['GER','FRA','GBR','USA']}
        self.rprog = {}; self.tech = set(); self.ppspent = {n: {'mun':0,'rp':0,'res':0} for n in ['GER','FRA','GBR','USA']}
        self.month_att = {}
        self.bprog = {n: 0 for n in ['GER','FRA','GBR','USA']}       # §19.9 IP put towards the next unit
        self.bought = {n: {'inf':0,'tank':0} for n in ['GER','FRA','GBR','USA']}
        self.arrivals = []                                           # (month key, nation, type, steps)
        self.tw_used = set(); self.tech_month = {}; self.tw_count = {}                    # V2d: (side, turn) a 'once' weapon was used; when techs were researched
        # V2.1 heavy artillery
        for n in self.bought: self.bought[n]['gun'] = 0
        self.topscore = {}                                           # (nation, turn) -> best attack score that month (§4.3 buying)
        self.stats['guns'] = dict(captured={'G':0,'E':0}, support={'G':0,'E':0}, defence={'G':0,'E':0})
        if self.ha_start():
            # Variant C: two German guns in the support row of the Somme and Verdun lanes
            for b in ((5,4), (10,4)): self.add('GER', 'gun', b)
        elif self.ha() and self.cfg.get('ha_ger_start'):
            # Gate B option (c): Germany starts with guns in the Verdun (then Somme) lane's
            # support row, and keeps the 1915 Heavy howitzers trait
            for b in ((10,4), (5,4))[:self.cfg['ha_ger_start']]: self.add('GER', 'gun', b)

    # ---------- V2.1 heavy artillery: switches and helpers ----------
    def ha(self): return self.cfg.get('heavy_art', '') in ('A','B','C','D')
    def ha_def(self): return self.cfg.get('heavy_art', '') in ('B','D')       # defensive fire
    def ha_start(self): return self.cfg.get('heavy_art', '') in ('C','D')     # German starting guns, no 1915 trait
    def ha_cap(self, nat):
        cs = str(self.cfg.get('ha_capset', '3320'))
        cap = int(cs[['GER','FRA','GBR','USA'].index(nat)])
        if nat == 'FRA' and 'heavyart' in self.tech: cap += self.cfg.get('ha_prog', 2)
        return cap
    def nstack(self, box):
        """Pieces counting towards the stacking limit (§5): all of them, or (ha_stack=1)
        all but Heavy artillery."""
        if self.ha() and self.cfg.get('ha_stack'): return len(self.fighters(box))
        return len(self.at(box))
    def gun_room(self, box, u=None):
        """Is there room for a gun here? ha_stack=1: no other gun in the box; else under the limit."""
        if self.cfg.get('ha_stack'): return not [g for g in self.guns_at(box) if g is not u]
        return len([x for x in self.at(box) if x is not u]) < self.cfg['stack']
    def fighters(self, box):
        """The pieces in a box that fight: everything but Heavy artillery (no combat strength)."""
        return [u for u in self.at(box) if u['typ'] != 'gun']
    def fsteps(self, box): return sum(u['steps'] for u in self.fighters(box))
    def guns_at(self, box): return [u for u in self.at(box) if u['typ'] == 'gun']
    def minbar(self, side):
        """The smallest barrage a side's guns need before they support an attack."""
        return self.cfg.get('ha_minbar_e', 1) if side == 'E' else 1
    def gun_for(self, side, box):
        """A friendly gun next to the target box that hasn't supported an attack this month."""
        if not self.ha(): return None
        for n in self.adj(box):
            if self.owner[n] != side: continue
            for u in self.guns_at(n):
                if not u.get('used_off'): return u
        return None
    def def_gun(self, dside, box):
        """Variant B: a defending gun next to the attacked box, not yet used for defence this
        month, whose nation has a munition in its stockpile."""
        if not self.ha_def(): return None
        for n in self.adj(box):
            if self.owner[n] != dside: continue
            for u in self.guns_at(n):
                if not u.get('used_def') and self.stock.get(u['nat'], 0) >= 1: return u
        return None

    def side(self, nat): return 'G' if nat == 'GER' else 'E'
    def res(self, nat, s):
        op, mu, rp = resources(nat, self.t, self.cfg, s)
        c = cmdr(self, nat); y, m = ym(self.t); k = mkey(self.t)
        ipm = self.cfg.get('attack_ip', 0) > 0      # V2c: no OP; the attack limit takes its place
        if ipm:
            op = self.cfg['attack_limit']
            if nat == 'GER' and y >= 1918: mu += self.cfg.get('ger_ip_1918', 0)
            if nat == 'USA' and k >= 191808: mu += self.cfg.get('usa_ip_late', 0)
        # With attack_ip on, op is the month's attack limit, so Joffre's and Haig's +1
        # become +1 attack a month and Pétain's limit of 1 becomes 1 attack a month.
        if c == 'joffre' and 3 <= m <= 10: op += 1
        if c == 'nivelle': mu += 1
        if c == 'petain': op = min(op, 1)
        if c == 'haig' and y >= 1916: op += 1
        if c == 'haig' and 191801 <= k <= 191804: rp = max(0, rp - 1)
        if c == 'hl': rp += 1
        # V2d helmets: +helmet_mp Manpower in every helmet_every-th month (Feb, Apr, … with 2)
        if self.cfg.get('v2d') and nat in HELMET and self.has(HELMET[nat]) and m % self.cfg['helmet_every'] == 0:
            rp += self.cfg['helmet_mp']
        return op, mu, rp
    def tcost(self, t): return self.cfg.get('tech_cost', {}).get(t, TECHS[t][3])
    def has(self, t):
        if t in V2D_TECHS and not self.cfg.get('v2d'): return False
        if t in self.cfg.get('v2d_off', ()): return False             # test: this tech never exists
        nat, hist, early, cost = TECHS[t]
        hist = self.cfg.get('hist_override', {}).get(t, hist)    # test: a different historical date
        if t in self.tech: return True
        return (not self.cfg.get('economy')) and hist is not None and mkey(self.t) >= hist or (self.cfg.get('economy') and hist is not None and mkey(self.t) >= hist)
    def pp(self, nat, s):
        op, mu, rp = self.res(nat, s)
        y = ym(self.t)[0]
        ex = self.cfg.get('pp_extra', {}).get(nat)
        if ex is None: ex = (self.cfg.get('pp_extra1', 1), self.cfg.get('pp_extra2', 2))
        p = mu + rp + (ex[0] if y <= 1915 else ex[1])
        if nat == 'GER': p -= {1917: 1, 1918: 2}.get(y, 0) * self.cfg.get('blockade_pp', 1)
        for b, (n, v) in (INDUSTRY.items() if self.cfg.get('industry', True) else []):
            owner_side = self.owner[b]
            if n == 'GER' and owner_side == 'E':
                if nat == 'GER': p -= v
                if nat == 'FRA' and b == (2,4): p += v
            if n in ('FRA','GBR') and owner_side == 'G' and nat == n: p -= v
        if 'heavyart' in self.tech and nat == 'FRA': p += 1
        return max(0, p)
    # §19.4 and §19.7: each nation's monthly budget. With split=True, Manpower (= the
    # replacements schedule) goes to RP and Industry buys munitions (stockpile, max
    # stock_cap) and research; a careful AI tops munitions up to mun_target first.
    def economy(self, s):
        k = mkey(self.t); sk = self.sk[s]
        nats = ['GER'] if s == 'G' else ['FRA','GBR'] + (['USA'] if self.us_declare and k >= self.us_declare else [])
        sm = self.supply_maps()
        if s == 'G': self.buy_arrive()
        for nat in nats:
            p = self.pp(nat, s); hist_rp = self.res(nat, s)[2]
            if self.cfg.get('no_stock'): self.stock[nat] = 0
            need = sum(u['mx'] - u['steps'] for u in self.units if u['nat'] == nat and self.in_supply(u, sm))
            need += 2 * self.pool[nat]
            opts = [t for t, (n, hist, early, cost) in TECHS.items()
                    if (n == nat or (n == 'ENT' and nat in ('FRA','GBR'))) and t not in self.tech
                    and k >= early and not (hist and k >= hist)
                    and (self.cfg.get('v2d') or t not in V2D_TECHS)
                    and not (t in V2D_TECHS and self.cfg.get('v2d_free_only'))   # test: only on their dates
                    and t not in self.cfg.get('ai_skip', ())]                      # techs the computer never researches
            left = min((self.tcost(t) - self.rprog.get(t, 0) for t in opts), default=0)
            if self.cfg.get('no_research'): left = 0
            cap = self.cfg.get('stock_cap', 6)
            if self.cfg.get('split'):
                rp = hist_rp                      # manpower: replacements only
                p = max(0, p - hist_rp)           # industry = the rest (never below 0)
                assert p >= 0, 'Industry can never go below 0 (RULES.md §19.2)'
                self.econ_rp[nat] = rp
                if not sk['smart_mun']:
                    res = min(self.rng.randint(0, p), left); mun = p - res
                    over = max(0, mun - (cap - self.stock[nat]))   # what the stockpile can't hold
                    mun -= self.buy_spend(nat, over)
                else:
                    tgt = self.cfg.get('mun_target', 4)
                    mun = min(max(0, tgt - self.stock[nat]), p); p -= mun
                    if self.gun_wanted(nat): p -= self.buy_spend(nat, p)   # V2.1 §4.3: guns before research
                    res = min(p, left, self.cfg.get('res_cap', 3)) if sk.get('research', True) else 0; p -= res
                    p -= self.buy_spend(nat, p)               # §19.9 the rest towards a new unit
                    mun += p
                rp = self.econ_rp[nat]
            elif not sk['smart_mun']:   # beginner/novice: random split
                rp = self.rng.randint(0, p); p -= rp
                res = min(self.rng.randint(0, p), left); p -= res
                mun = p
            else:
                rp = min(need, hist_rp, p); p -= rp
                tgt = self.cfg.get('mun_target', 4)
                mun = min(max(0, tgt - self.stock[nat]), p); p -= mun
                res = min(p, left, self.cfg.get('res_cap', 3)) if sk.get('research', True) else 0; p -= res
                extra = min(p, max(0, need - rp)); rp += extra; p -= extra
                mun += p
            self.econ_rp[nat] = rp
            M = self.stats.setdefault('mp', {}).setdefault(nat, {}); M[ym(self.t)[0]] = M.get(ym(self.t)[0], 0) + rp
            # IP the stockpile can't hold is thrown away (BALANCE.md "IP thrown away per year").
            w = self.stats.setdefault('waste', {}).setdefault(nat, {})
            w[ym(self.t)[0]] = w.get(ym(self.t)[0], 0) + max(0, mun - (cap - self.stock[nat]))
            mun = min(mun, cap - self.stock[nat])
            self.stock[nat] += mun
            self.ppspent[nat]['mun'] += mun; self.ppspent[nat]['rp'] += rp; self.ppspent[nat]['res'] += res
            # research: pick cheapest available unfinished tech for this nation
            if res and opts:
                if True:
                    t = min(opts, key=lambda t: self.tcost(t))
                    self.rprog[t] = self.rprog.get(t, 0) + res
                    if self.rprog[t] >= self.tcost(t):
                        self.tech.add(t)
                        self.stats.setdefault('tech_at', {})[t] = mkey(self.t)
                        self.tech_month[t] = mkey(self.t)
                        if t == 'tanks': self.add('GBR', 'tank', self.rear_box('E'))
                        if t == 'renault': self.add('FRA', 'tank', self.rear_box('E'))
                        if t == 'a7v': self.add('GER', 'tank', self.rear_box('G'))
                        if t == 'storm':
                            n_ = 0
                            for u in self.units:
                                if u['nat'] == 'GER' and u['typ'] == 'inf' and n_ < 4: u['typ'] = 'storm'; n_ += 1
    # ---------- §19.9 buying units ----------
    def buy_target(self, nat):
        """What this nation's next order is: 'tank' if it has its tank tech and tanks
        left under the cap, else 'inf' if infantry is left under the cap, else None."""
        ci, ct = self.cfg['buy_cap'].get(nat, (0, 0))
        if self.gun_wanted(nat): return 'gun'           # V2.1 §4.3: guns before other units
        tt = TANK_TECH.get(nat)
        if tt and self.bought[nat]['tank'] < ct and (tt in self.tech or (TECHS[tt][1] and self.has(tt))):
            return 'tank'
        if self.bought[nat]['inf'] < ci: return 'inf'
        return None
    def buy_cost(self, typ):
        if typ == 'gun': return self.cfg['ha_cost']
        return self.cfg['buy_tank'] if typ == 'tank' else self.cfg['buy_inf']
    def gun_wanted(self, nat):
        """V2.1 §4.3: buy a gun once the nation has planned attacks (its best attack score
        was above 0 in one of the last 2 months), under its war limit."""
        if not self.ha() or mkey(self.t) < self.cfg['ha_from']: return False
        if self.cfg.get('ha_from_nat') and mkey(self.t) < {'GER': 191501, 'GBR': 191601, 'FRA': 191607}.get(nat, 0): return False
        if self.bought[nat]['gun'] >= self.ha_cap(nat): return False
        return any(self.topscore.get((nat, self.t - d), -1) > 0 for d in (1, 2))
    def buy_spend(self, nat, ip):
        """Put spare Industry towards the next unit. Returns the IP actually used.
        When the order is paid in full and there's enough Manpower this month, the unit
        is ordered and arrives buy_delay months later."""
        if not self.cfg.get('buy') or mkey(self.t) < self.cfg['buy_from']: return 0
        typ = self.buy_target(nat)
        if typ is None: return 0
        ipc, mpc, steps = self.buy_cost(typ)
        use = min(ip, max(0, ipc - self.bprog[nat])); self.bprog[nat] += use
        if self.bprog[nat] >= ipc and self.econ_rp[nat] >= mpc:
            self.econ_rp[nat] -= mpc; self.bprog[nat] = 0; self.bought[nat][typ] += 1
            t2 = self.t + self.cfg['buy_delay']
            self.arrivals.append((mkey(t2), nat, typ, steps))
            self.stats.setdefault('bought', {}).setdefault(nat, 0); self.stats['bought'][nat] += 1
            if typ == 'gun': G_ = self.stats.setdefault('guns_bought', {}); G_[nat] = G_.get(nat, 0) + 1
        return use
    def buy_arrive(self):
        """Units whose month has come appear in a rear city (a named E3/G3 territory)
        their side holds with room. GBR uses lanes 1-6. No room: they wait a month."""
        k = mkey(self.t); keep = []
        for a in self.arrivals:
            ak, nat, typ, steps = a
            if ak > k: keep.append(a); continue
            s_ = self.side(nat); col = self.rear_col(s_)
            boxes = [(l, col) for l in range(LANES) if (l, col) in VP and self.owner[(l, col)] == s_
                     and (self.gun_room((l, col)) if typ == 'gun' else self.nstack((l, col)) < self.cfg['stack'])]
            if nat == 'GBR': boxes = [b for b in boxes if b[0] <= 5]
            if boxes: self.add(nat, typ if typ in ('inf', 'tank', 'gun') else 'tank', self.rng.choice(boxes), steps=steps)
            else: keep.append(a)
        self.arrivals = keep

    def rear_box(self, s):
        col = self.rear_col(s)
        b = [(l, col) for l in range(LANES) if self.owner[(l, col)] == s and self.nstack((l, col)) < self.cfg['stack']]
        return self.rng.choice(b) if b else (0, col)
    def add(self, nat, typ, box, steps=None):
        mx = 5 if typ == 'usinf' else (2 if typ in ('tank', 'gun') else 4)
        u = dict(nat=nat, typ=typ, steps=steps or mx, mx=mx, box=box, attacked=False, moved_rail=False)
        self.units.append(u); return u
    def at(self, box): return [u for u in self.units if u['box'] == box]
    def adj(self, b):
        l, c = b
        for dl, dc in ((1,0),(-1,0),(0,1),(0,-1)):
            if 0 <= l+dl < LANES and 0 <= c+dc < COLS: yield (l+dl, c+dc)
    def rear_col(self, s): return 0 if s == 'E' else 5

    # ---------- supply ----------
    def supplied_boxes(self, s, sources):
        seen = set(b for b in sources if self.owner[b] == s); dq = deque(seen)
        while dq:
            b = dq.popleft()
            for n in self.adj(b):
                if n not in seen and self.owner[n] == s: seen.add(n); dq.append(n)
        return seen
    def supply_maps(self):
        g = self.supplied_boxes('G', [(l,5) for l in range(LANES)])
        e = self.supplied_boxes('E', [(l,0) for l in range(LANES)])
        b = self.supplied_boxes('E', [PORTS, HAZE])
        return {'G': g, 'E': e, 'GBR': b}
    def in_supply(self, u, sm):
        if u['nat'] == 'GBR': return u['box'] in sm['GBR']
        return u['box'] in sm[self.side(u['nat'])]

    # ---------- combat ----------
    def max_trench(self, box=None):
        k = mkey(self.t); m = 1 if k < 191506 else (2 if k < 191606 else 3)
        if box is not None and self.cfg.get('terrain', True):
            if box[0] in CHALK_LANES and k >= 191506: m = 3
            if box[0] in WET_LANES: m = min(m, 2)
        return m
    def max_mun(self, side=None):
        if self.cfg.get('economy') and side == 'E' and 'creeping' in self.tech: m = 3
        else: m = 3 if mkey(self.t) >= 191606 else 2
        # V2c: heavier barrages, +1 from a month (YYYYMM; 0 = never) for each side.
        hb = self.cfg.get('heavy_barrage_e' if side == 'E' else 'heavy_barrage_g', 0)
        if hb and mkey(self.t) >= hb: m += 1
        return m
    def column(self, att, box, mun, side, gas=0, guns=True):
        dsteps = self.fsteps(box)
        asteps = sum(u['steps'] for u in att)
        if dsteps == 0: col = 5
        else:
            r = asteps / dsteps
            if r < 0.5: return None
            col = max(i for i, x in enumerate(RATIOS) if r >= x - 1e-9)
        sh = -self.trench[box]
        if box in FORTRESS: sh -= 1
        if ym(self.t)[1] in (12,1,2): sh -= self.cfg['winter_shift']
        k = mkey(self.t); y, mo = ym(self.t)
        if self.cfg.get('terrain', True):
            sh += terrain_shift(box, mo, any(u['typ'] == 'tank' for u in att))
        else:
            if box[0] == 11: sh -= 1
            if any(u['typ'] == 'tank' for u in att): sh += 1
        sh += mun
        if self.cfg.get('traits', True):
            defn = [u['nat'] for u in self.fighters(box)]
            if side == 'G' and k <= 191512 and not self.ha_start(): sh += 1   # German heavy howitzers (gone in V2.1 variant C)
            if side == 'G' and defn and defn[0] == 'FRA' and self.trench[box] <= 1 and k <= 191612: sh -= 1  # French 75s
            if side == 'E' and k >= 191808: sh += 1                       # German army exhausted
            green = sum(u['steps'] for u in att if u.get('green_until', 0) > k)
            if green * 2 > sum(u['steps'] for u in att): sh -= 1          # inexperienced troops
            if any(u.get('elite') for u in att): sh += 1                  # Dominion corps
        # Trench-breaking: stormtroopers, and (V2d) mortars / flamethrowers against trench 2+
        # and barrage munitions above 2 (the creeping and heavy barrages). At most trench_cap.
        tb = 1 if any(u['typ'] == 'storm' for u in att) and self.trench[box] > 0 else 0
        if self.tw_col(side, box): tb += 1
        sh += tb
        if self.cfg.get('v2d'):
            over = tb + max(0, mun - 2) - self.cfg['trench_cap']
            if over > 0: sh -= over
        sh += gas
        # V2.1 heavy artillery: outside the trench-breaking cap, still clamped below
        if guns and mun >= self.minbar(side) and self.gun_for(side, box): sh += 1
        if guns and dsteps and self.def_gun('G' if side == 'E' else 'E', box): sh -= 1
        return max(0, min(5, col + sh))
    def exp_outcome(self, col, box):
        dug = self.trench[box] >= self.cfg['dug_in_level']
        dsteps = self.fsteps(box)
        ea = ed = pt = 0
        did = self.at(box) and self.at(box)[0]['nat'] == 'GER' and (self.has('depth') if self.cfg.get('economy') else mkey(self.t) >= 191701) and self.trench[box] >= 2 and self.cfg.get('traits', True)
        if did: ea += 1
        for p, (a, d, r) in zip(BANDP, TABLE[col]):
            if dug and r: d += 1; r = 0
            ea += p*a; ed += p*min(d, dsteps)
            if r or d >= dsteps: pt += p
        if dsteps == 0: pt = 1
        return ea, ed, pt
    def tw_has(self, side):
        return (side == 'E' and self.has('mortar')) or (side == 'G' and self.has('flame'))
    def tw_since(self, side):
        t = 'mortar' if side == 'E' else 'flame'
        return self.tech_month.get(t) or self.cfg.get('hist_override', {}).get(t, TECHS[t][1])
    def tw_col(self, side, box):
        """V2d: does this attack get the trench weapons' +1 column? Modes (cfg tw_mode):
        col      — every attack against trench tw_min+
        once     — only the side's first such attack each month (few specialist units)
        surprise — every such attack, but only for tw_months months after the weapon arrives
        bmax     — never a free column; instead +1 barrage maximum against trench tw_min+"""
        mode = self.cfg.get('tw_mode', 'col')
        if not self.cfg.get('v2d') or mode in ('loss', 'bmax') or self.trench[box] < self.cfg.get('tw_min', 2) or not self.tw_has(side): return False
        if mode == 'once': return (side, self.t) not in self.tw_used
        if mode == 'uses': return self.tw_count.get(side, 0) < self.cfg.get('tw_uses', 3)   # surprise spent by use
        if mode == 'surprise':
            since = self.tw_since(side); k = mkey(self.t)
            months = (k // 100 - since // 100) * 12 + (k % 100 - since % 100)
            return months < self.cfg.get('tw_months', 6)
        return True
    def tw_saves(self, side, box):
        """V2d test, tw_mode='loss': trench weapons save the attacker 1 step against trench 2+."""
        if not self.cfg.get('v2d') or self.cfg.get('tw_mode', 'col') != 'loss' or self.trench[box] < self.cfg.get('tw_min', 2): return 0
        return 1 if (side == 'E' and self.has('mortar')) or (side == 'G' and self.has('flame')) else 0
    def roll(self):
        s = self.rng.randint(1,6) + self.rng.randint(1,6)
        for i, (lo, hi) in enumerate(BANDS):
            if lo <= s <= hi: return i
    def take_losses(self, units, n, lost):
        for _ in range(n):
            alive = [u for u in units if u['steps'] > 0]
            if not alive: break
            u = max(alive, key=lambda x: x['steps']); u['steps'] -= 1; lost[u['nat']] += 1
        for u in units:
            if u['steps'] <= 0 and u in self.units:
                self.units.remove(u)
                if u['typ'] not in ('tank', 'gun'): self.pool[u['nat']] += 1

    def resolve(self, att, box, mun, side, lost, gas=0):
        col = self.column(att, box, mun, side, gas)
        dside = 'G' if side == 'E' else 'E'
        if self.ha():
            # V2.1: mark the gun that supported (and, variant B, the one that fired in defence)
            gs = self.gun_for(side, box) if mun >= 1 else None
            if gs: gs['used_off'] = True; self.stats['guns']['support'][side] += 1
            gd = self.def_gun(dside, box) if self.fsteps(box) else None
            if gd:
                gd['used_def'] = True; self.stock[gd['nat']] -= 1; self.stats['guns']['defence'][dside] += 1
        guns_here = self.guns_at(box)
        if self.cfg.get('tw_mode') == 'once' and self.tw_col(side, box): self.tw_used.add((side, self.t))
        if self.cfg.get('tw_mode') == 'uses' and self.tw_col(side, box): self.tw_count[side] = self.tw_count.get(side, 0) + 1
        self.last_col = col
        defs = self.fighters(box)
        dug = self.trench[box] >= self.cfg['dug_in_level']
        if not defs:
            a, d, r = 0, 0, 1
        else:
            a, d, r = TABLE[col][self.roll()]
            a = max(0, a - self.tw_saves(side, box))
            if dug and r: d += 1; r = 0
            if self.cfg.get('traits', True) and side == 'E' and (self.has('depth') if self.cfg.get('economy') else mkey(self.t) >= 191701) and self.trench[box] >= 2 and defs[0]['nat'] == 'GER':
                a += 1
        before_fra = lost['FRA']
        self.take_losses(att, a, lost); self.take_losses(defs, d, lost)
        if box == (10,2) and side == 'G': self.verdun_fra += lost['FRA'] - before_fra
        defs = self.fighters(box)
        for u in att: u['attacked'] = True
        took = False
        if r or not defs:
            enemy = 'G' if side == 'E' else 'E'
            went = None                                  # where the first defender retreated to
            for u in defs:
                opts = [n for n in self.adj(box) if self.owner[n] == enemy and self.nstack(n) < self.cfg['stack']]
                if opts:
                    deeper = [n for n in opts if (n[1] > box[1] if enemy == 'G' else n[1] < box[1])]
                    u['box'] = (deeper or opts)[0]; went = went or u['box']
                else:
                    self.units.remove(u); lost[u['nat']] += u['steps']
                    if u['typ'] != 'tank': self.pool[u['nat']] += 1
            alive = sorted([u for u in att if u['steps'] > 0], key=lambda x: -x['steps'])
            if alive and guns_here:
                # V2.1: guns retreat with the defenders, or are captured if none got away
                for g_ in guns_here:
                    dest = None
                    if went:
                        opts = [n for n in self.adj(box) if self.owner[n] == enemy and self.gun_room(n, g_)]
                        dest = went if went in opts else (opts[0] if opts else None)
                    if dest: g_['box'] = dest
                    else:
                        self.units.remove(g_); self.stats['guns']['captured'][enemy] += 1
                        cap_nat = max(set(u['nat'] for u in alive), key=lambda n_: sum(u['steps'] for u in alive if u['nat'] == n_))
                        if cap_nat in self.will: self.will[cap_nat] += 1
                        else: self.will['FRA'] += 1      # (USA has no Will pool in the simulator's scoring)
            if alive:
                for u in alive[:2]: u['box'] = box
                prev = self.owner[box]; self.owner[box] = side; self.trench[box] = 0; took = True
                self.stats['caps'][side] += 1
                cy = self.stats.setdefault('caps_year', {}); cy[ym(self.t)[0]] = cy.get(ym(self.t)[0], 0) + 1
                self.on_capture(box, prev, side)
        return took

    def on_capture(self, box, prev, side):
        if box in VP:
            v = VP[box]
            if side == 'G':
                loser = 'GBR' if box[0] <= 2 else 'FRA'
                self.will[loser] -= v; self.will['GER'] += v // 2
            else:
                self.will['GER'] -= v
                self.will['FRA'] += v // 4; self.will['GBR'] += v // 4
        if box == PARIS and side == 'G':
            self.will['FRA'] -= self.cfg['paris_loss']; self.will['GER'] += 10
        if box == PORTS and side == 'G':
            self.will['GBR'] -= self.cfg['ports_loss']

    # ---------- AI ----------
    def front_boxes(self, s):
        return [b for b, o in self.owner.items() if o == s and any(self.owner[n] != s for n in self.adj(b))]
    def threat(self, b, s):
        en = sum(self.fsteps(n) for n in self.adj(b) if self.owner[n] != s)
        own = self.fsteps(b)
        val = VP.get(b, 0) * 0.3
        return en - own - 2*self.trench[b] + val + (6 if own == 0 else 0)
    def path_step(self, u, target, s):
        prev = {u['box']: None}; dq = deque([u['box']])
        while dq:
            b = dq.popleft()
            if b == target: break
            for n in self.adj(b):
                if n not in prev and self.owner[n] == s: prev[n] = b; dq.append(n)
        if target not in prev: return None
        b = target
        while prev[b] != u['box']:
            b = prev[b]
            if b is None: return None
        return b
    def idle_rear(self, s):
        # RULES.md §13 idle reserves: rear pieces (not touching the enemy) that haven't moved for 2+ months
        front = set(self.front_boxes(s))
        return set(id(u) for u in self.units if self.side(u['nat']) == s and u['nat'] != 'BEL'
                   and u['box'] not in front and u.get('idle', 0) >= self.cfg.get('idle_turns', 2))
    def ai_move(self, s, only=None):
        # only: ids of the pieces that may move (auto-reinforce); None = all
        sk = self.sk[s]
        nats = ['GER'] if s == 'G' else ['FRA','GBR','USA','BEL']
        rails = {'GER':3,'FRA':2,'GBR':1,'USA':0,'BEL':0}
        if s == 'G' and getattr(self, 'extra_rail', 0): rails['GER'] += self.extra_rail; self.extra_rail = 0
        if cmdr(self, 'GER') == 'falkenhayn': rails['GER'] = min(rails['GER'], 2)
        if cmdr(self, 'ENT') == 'foch': rails['FRA'] += 1; rails['GBR'] += 1
        rails = {k: int(v*sk['rail_eff']+0.5) for k, v in rails.items()}
        front = set(self.front_boxes(s))
        # mobile units: units not in front, or surplus units in quiet front boxes
        # RULES.md §8: a road move goes up to 2 territories through your own lines, so
        # the AI moves in 2 passes of 1 step. A unit that went by rail moves no further;
        # a unit that already took a road step may take a second one but not go by rail.
        road = set()                                   # ids of units that took a road step
        for _ in range(self.cfg.get('move_passes', 2)):
            fl = sorted(front, key=lambda b: -self.threat(b, s))
            for u in [u for u in self.units if self.side(u['nat']) == s]:
                if u['nat'] == 'BEL' or u['moved_rail'] or u['typ'] == 'gun': continue
                if only is not None and id(u) not in only: continue
                here = u['box']
                if here in front:
                    stack = self.fighters(here)
                    if len(stack) <= 1 or self.threat(here, s) > -4: continue
                tgt = None
                for b in fl:
                    if b != here and self.nstack(b) < self.cfg['stack'] and self.threat(b, s) > -6:
                        tgt = b; break
                if not tgt: continue
                if tgt in self.adj(here): u['box'] = tgt; road.add(id(u)); continue
                if id(u) not in road and rails[u['nat']] > 0 and tgt in self.supplied_boxes(s, [here]):
                    rails[u['nat']] -= 1; u['box'] = tgt; u['moved_rail'] = True; continue
                nb = self.path_step(u, tgt, s)
                if nb and self.nstack(nb) < self.cfg['stack']: u['box'] = nb; road.add(id(u))
        self.rails_left = rails                        # V2.1: guns use the rail moves left over
    # ---------- V2.1 heavy artillery: the computer's gun moves (V2-PLAN §4.3) ----------
    def gun_targets(self, s, n=3):
        """The side's top n attack targets this month, scored like ai_attack (no noise, no
        gun bonus), with the best barrage the paying nation can afford."""
        sk = self.sk[s]; sm = self.supply_maps(); out = []
        nats = ['GER'] if s == 'G' else ['FRA','GBR','USA']
        targets = set(t for b in self.front_boxes(s) for t in self.adj(b) if self.owner[t] != s)
        for tb in targets:
            best = None
            for nat in nats:
                att = [u for b in self.adj(tb) if self.owner[b] == s for u in self.fighters(b)
                       if u['nat'] == nat and self.in_supply(u, sm)]
                if not att: continue
                mn = max(self.minbar(s), min(self.stock.get(nat, 0) - self.cfg.get('attack_ip', 0), self.max_mun(s)))
                col = self.column(att, tb, mn, s, 0, guns=False)
                if col is None: continue
                col = min(5, col + 1)                      # as it would be with the guns
                ea, ed, pt = self.exp_outcome(col, tb)
                val = (VP.get(tb) or 1) + 0.5*max((tb[1] - 2) if s == 'E' else (3 - tb[1]), 0)
                sc = pt*val - ea*sk['loss_w']
                if best is None or sc > best: best = sc
            if best is not None: out.append((best, tb))
        out.sort(key=lambda x: -x[0])
        return [tb for _, tb in out[:n]]
    def ai_guns(self, s):
        """Move each gun towards a friendly territory next to one of the top 3 targets
        (variant B: or next to one of the 3 most threatened friendly territories). One road
        step, or a rail move left over from ai_move. Never end alone next to the enemy."""
        guns = [u for u in self.units if u['typ'] == 'gun' and self.side(u['nat']) == s]
        if not guns: return
        tg = self.gun_targets(s)
        want = {}                                          # friendly box -> how useful a gun is there
        for tb in tg:
            for b in self.adj(tb):
                if self.owner[b] == s: want[b] = want.get(b, 0) + 1
        if self.ha_def():
            front = sorted(self.front_boxes(s), key=lambda b: -self.threat(b, s))[:3]
            for fb in front:
                for b in list(self.adj(fb)) :
                    if self.owner[b] == s and any(self.owner[n] != s for n in self.adj(b)): want[b] = want.get(b, 0) + 1
        if not want: return
        rails = self.rails_left or {}
        taken = set()
        def ok_end(b, u):
            front_ = any(self.owner[n] != s for n in self.adj(b))
            mates = [x for x in self.fighters(b)]
            room = self.gun_room(b, u)
            return room and (mates or not front_)
        for u in guns:
            here = u['box']
            # already useful where it stands, and no other gun took this spot: stay
            if want.get(here) and here not in taken and self.fighters(here): taken.add(here); continue
            cands = [b for b in want if b not in taken and self.fighters(b) and ok_end(b, u)]
            if not cands: continue
            dist = self.dist_from(here, s)
            cands = [b for b in cands if b in dist]
            if not cands: continue
            dest = max(cands, key=lambda b: (want[b], -dist[b]))
            taken.add(dest)
            if dest in self.adj(here): u['box'] = dest; continue
            if rails.get(u['nat'], 0) > 0 and dest in self.supplied_boxes(s, [here]):
                rails[u['nat']] -= 1; u['box'] = dest; u['moved_rail'] = True; continue
            nb = self.path_step(u, dest, s)
            if nb and ok_end(nb, u): u['box'] = nb
    def dist_from(self, start, s):
        d = {start: 0}; dq = deque([start])
        while dq:
            b = dq.popleft()
            for n in self.adj(b):
                if n not in d and self.owner[n] == s: d[n] = d[b] + 1; dq.append(n)
        return d
    def guns_fall_back(self, s):
        """V2-PLAN §4.1: a gun that ends a move phase alone next to the enemy falls back 1
        territory towards the rear (to a friendly box with room, one with pieces if possible)."""
        for u in [u for u in self.units if u['typ'] == 'gun' and self.side(u['nat']) == s]:
            b = u['box']
            if self.fighters(b) or not any(self.owner[n] != s for n in self.adj(b)): continue
            back = [n for n in self.adj(b) if self.owner[n] == s and self.gun_room(n, u)
                    and (n[1] < b[1] if s == 'E' else n[1] > b[1])]
            if not back:
                back = [n for n in self.adj(b) if self.owner[n] == s and self.gun_room(n, u)]
            if back: u['box'] = max(back, key=lambda n: len(self.fighters(n)))
    def probe(self, res, sm):
        # The counting tool (DECISIONS.md 82, tools/count.py): at the start of the Entente
        # attack phase, how many French units stand in the front line, how many German
        # territories French units could attack, and at how many of those the odds reach
        # 2:1 or better (the computer's minimum) with the best barrage France can afford.
        y = ym(self.t)[0]
        front = set(self.front_boxes('E'))
        P = self.stats.setdefault('probe', {}).setdefault(y, dict(months=0, front=0, frontSteps=0, targets=0, ok=0, attacks=0, op=0,
                                                                  asteps=0, dsteps=0, ratio=0, trench=0, final=0))
        P['months'] += 1
        fra = [u for u in self.units if u['nat'] == 'FRA' and u['box'] in front]
        P['front'] += len(fra); P['frontSteps'] += sum(u['steps'] for u in fra)
        P['op'] += res['FRA'][0]
        if self.mutiny_left > 0: return
        mu = min(res['FRA'][1], self.max_mun('E'))
        for tb in set(n for b in front for n in self.adj(b) if self.owner[n] != 'E'):
            att = [u for n in self.adj(tb) if self.owner[n] == 'E' for u in self.fighters(n)
                   if u['nat'] == 'FRA' and not u['attacked'] and not u['moved_rail'] and self.in_supply(u, sm)]
            if not att: continue
            P['targets'] += 1
            col = self.column(att, tb, mu, 'E', 0)
            if col is not None and col >= 3: P['ok'] += 1
            a_ = sum(u['steps'] for u in att); d_ = sum(u['steps'] for u in self.at(tb))
            P['asteps'] += a_; P['dsteps'] += d_; P['trench'] += self.trench[tb]
            P['ratio'] += max([i for i, x in enumerate(RATIOS) if d_ == 0 or a_ / d_ >= x - 1e-9] or [-1])
            P['final'] += -1 if col is None else col
    def ai_attack(self, s, lost):
        sk = self.sk[s]
        nats = ['GER'] if s == 'G' else ['FRA','GBR','USA']
        sm = self.supply_maps()
        res = {n: list(self.res(n, s)) for n in nats}
        if self.cfg.get('economy'):
            for n in nats: res[n][1] = self.stock.get(n, 0)
        if self.cfg.get('probe') and s == 'E': self.probe(res, sm)
        failed = {n: 0 for n in nats}
        spent_loss = {n: 0.0 for n in nats}
        y, m = ym(self.t); k = mkey(self.t)
        gas_used = False
        while True:
            best = None
            for nat in nats:
                if nat == 'FRA' and self.mutiny_left > 0: continue
                op, mu, rp = res[nat]
                if op < 1: continue
                cost = self.cfg.get('attack_ip', 0)        # V2c: the attack's own IP, from the stockpile
                if cost and mu < cost: continue
                mu -= cost
                if sk['stop_loss'] and spent_loss[nat] > rp + 2: continue
                targets = set(n for b in self.front_boxes(s) for n in self.adj(b) if self.owner[n] != s)
                for tb in targets:
                    att = [u for n in self.adj(tb) if self.owner[n] == s for u in self.fighters(n)
                           if u['nat'] == nat and not u['attacked'] and not u['moved_rail'] and self.in_supply(u, sm)]
                    if not att: continue
                    gun_here = self.gun_for(s, tb) is not None     # V2.1 §4.3: always fire ≥1 munition with a gun
                    # keep at least one unit in each source box unless capture is likely
                    gas = 2 if (nat == 'GER' and k == 191504 and tb[0] == 1 and not gas_used) else 0
                    if nat == 'FRA' and cmdr(self, 'FRA') == 'nivelle' and not self.nivelle_used and k >= 191704: gas = 2
                    mmax = self.max_mun(s) + (1 if self.cfg.get('v2d') and self.cfg.get('tw_mode') == 'bmax' and self.tw_has(s) and self.trench[tb] >= self.cfg.get('tw_min', 2) else 0)
                    mun_opts = range(0, min(mu, mmax) + 1)
                    if not sk['smart_mun']:
                        mun_opts = [self.rng.randint(0, min(mu, mmax))]
                    for mn in mun_opts:
                        if gun_here and mn < self.minbar(s) and sk['smart_mun'] and mu >= self.minbar(s): continue
                        col = self.column(att, tb, mn, s, gas)
                        if col is None: continue
                        mc = sk['min_col']
                        # V2c option: with shells to spare (stockpile full), a careful computer
                        # also takes attacks one column worse.
                        if self.cfg.get('spare_col') and mc <= 5 and self.stock.get(nat, 0) >= self.cfg['stock_cap'] - self.cfg.get('spare_col') + 1: mc -= 1
                        if self.ha() and not gun_here and mn >= self.minbar(s) and sk['min_col'] <= 5 and col < min(mc,5) <= col + 1:
                            # V2.1 §4.3 buying: an attack a gun would make worth doing counts as planned
                            ea_, ed_, pt_ = self.exp_outcome(col + 1, tb)
                            sc_ = pt_*((VP.get(tb) or 1)) - ea_*sk['loss_w']
                            if sc_ > self.topscore.get((nat, self.t), -99): self.topscore[(nat, self.t)] = sc_
                        if col < min(mc,5) or sk['min_col'] > 5: continue
                        ea, ed, pt = self.exp_outcome(col, tb)
                        if self.tw_saves(s, tb): ea = max(0.0, ea - 1)
                        val = VP.get(tb, 1) if VP.get(tb) else 1
                        # depth value: boxes deeper toward enemy rear
                        depth = (tb[1] - 2) if s == 'E' else (3 - tb[1])
                        val += 0.5*max(depth, 0)
                        if sk.get('expert'):
                            # value boxes on the road to VP targets
                            for n2 in self.adj(tb):
                                if self.owner[n2] != s and n2 in VP: val += VP[n2]*0.25
                        urge = 0
                        if s == 'G' and 191602 <= k <= 191606 and tb == (10,2): urge = 2
                        if s == 'G' and 191803 <= k <= 191806 and tb[0] <= 5: urge = 2
                        if s == 'E' and nat == 'GBR' and 191607 <= k <= 191609 and tb[0] == 5: urge = 2
                        # will-aware attrition: value enemy will lost vs own will lost
                        ldo = self.cfg['loss_div'][nat]
                        enat = 'GER' if s == 'E' else ('GBR' if tb[0] <= 2 else 'FRA')
                        lde = self.cfg['loss_div'][enat]
                        attr = ed/lde - ea/ldo
                        score = pt*(val+urge) + sk['attr_w']*attr*3 - ea*sk['loss_w'] - 0.15*mn
                        score *= 1 + self.rng.uniform(-sk['noise'], sk['noise'])
                        kk = (nat, self.t)
                        if score > self.topscore.get(kk, -99): self.topscore[kk] = score
                        if best is None or score > best[0]:
                            best = (score, nat, tb, att, mn, gas, ea)
            if not best or best[0] <= sk.get('thresh', 0): break
            score, nat, tb, att, mn, gas, ea = best
            if gas and nat == 'GER': gas_used = True
            niv = gas and nat == 'FRA' and cmdr(self, 'FRA') == 'nivelle'
            if niv: self.nivelle_used = True
            cost = self.cfg.get('attack_ip', 0)
            res[nat][0] -= 1; res[nat][1] -= mn + cost
            if self.cfg.get('economy'): self.stock[nat] -= mn + cost
            spent_loss[nat] += ea
            self.stats['attacks'][s] += 1
            took = self.resolve(att, tb, mn, s, lost, gas)
            self.attacked_boxes.add(tb)
            if niv and not took and not self.mutinied:
                self.mutinied = True; self.mutiny_left = 3; self.mutiny_served = 0
            if not took:
                fm = self.cfg.get('fail_mode', 'mun')
                if fm == 'all' or self.cfg.get('fail_all') and fm != 'futile': failed[nat] += 1
                elif fm == 'futile' and self.last_col <= 1: failed[nat] += self.cfg.get('futile_pen', 2)
                elif fm == 'mun' and mn > 0: failed[nat] += 1
            self.season_att[nat] = self.season_att.get(nat, 0) + 1
            self.month_att[nat] = self.month_att.get(nat, 0) + 1
            sm = self.supply_maps()
        for nat, f in failed.items(): self.will[nat] = self.will.get(nat, 0) - f
        return res

    # ---------- phases ----------
    def events(self):
        k = mkey(self.t); s = self.sk['G']
        if self.reinf is None or k in (191702, 191801):
            pass
        if k == 191702:
            if self.rng.random() < s['uboat']:
                self.us_declare = 191704; self.uboat_left = 6
            else:
                self.us_declare = 191801
            self.reinf = None
        if self.reinf is None: self.reinf = reinf_schedule(self.us_declare)
        if k == 191703 and s['hindenburg']:
            for l in range(4, 8):
                if self.owner[(l,3)] == 'G':
                    for u in self.at((l,3)):
                        if self.nstack((l,4)) < self.cfg['stack']: u['box'] = (l,4)
                        else: u['box'] = (l,5)
                    if not self.at((l,3)) and self.owner[(l,2)] == 'E':
                        self.owner[(l,3)] = 'E'; self.trench[(l,3)] = 0
                if self.owner[(l,4)] == 'G': self.trench[(l,4)] = 3
            self.extra_rail = 2
        if k == 191712: self.will['GER'] += 10
        if k == 191704 and self.cfg.get('traits', True):
            gb = [u for u in self.units if u['nat'] == 'GBR' and u['typ'] == 'inf' and not u.get('green_until')]
            gb += [u for u in self.units if u['nat'] == 'GBR' and u['typ'] == 'inf' and u.get('green_until')]
            for u in gb[:2]: u['elite'] = True; u['green_until'] = 0
        if k == 191801 and not (self.cfg.get('economy') and 'storm' in self.tech):
            n = 0
            for u in self.units:
                if u['nat'] == 'GER' and u['typ'] == 'inf' and n < 4: u['typ'] = 'storm'; n += 1
        if self.us_declare and k == self.us_declare: self.will['USA'] = self.cfg['will']['USA']
        for nat, typ in self.reinf.get(k, []):
            if self.cfg.get('economy') and typ == 'tank' and ((k == 191609 and 'tanks' in self.tech) or (k == 191806 and 'renault' in self.tech)): continue
            s_ = self.side(nat); col = self.rear_col(s_)
            boxes = [(l, col) for l in range(LANES) if self.owner[(l, col)] == s_ and self.nstack((l, col)) < self.cfg['stack']]
            if nat == 'GBR': boxes = [b for b in boxes if b[0] <= 5] or boxes
            if nat == 'USA': boxes = [b for b in boxes if b[0] >= 8] or boxes
            if boxes:
                u = self.add(nat, typ, self.rng.choice(boxes))
                if self.cfg.get('traits', True):
                    if nat == 'GBR' and typ == 'inf' and k <= 191603: u['green_until'] = 191701
                    if nat == 'USA': mm = k % 100 + (2 if (self.cfg.get('commanders') and 'pershing' not in self.cfg.get('cmd_off', ())) else 3); u['green_until'] = (k//100 + (mm-1)//12)*100 + (mm-1) % 12 + 1
    def step(self):
        k = mkey(self.t)
        for u in self.units: u['attacked'] = False; u['moved_rail'] = False; u['used_off'] = False; u['used_def'] = False
        self.attacked_boxes = set(); self.month_att = {}; self.verdun_fra = 0
        lost = {n: 0 for n in ['GER','FRA','GBR','USA','BEL']}
        self.events()
        if self.cfg.get('economy'):
            self.economy('G'); self.economy('E')
        for s in ('G', 'E'):
            start = {id(u): u['box'] for u in self.units}
            self.rails_left = None
            if self.sk[s].get('moves', True):
                self.ai_move(s)
                if self.ha(): self.ai_guns(s)
            elif self.cfg.get('auto_reinforce', {}).get(s): self.ai_move(s, only=self.idle_rear(s))
            if self.ha(): self.guns_fall_back(s)
            for u in self.units:   # months in a row without moving (idle reserves)
                if self.side(u['nat']) == s: u['idle'] = 0 if u['box'] != start.get(id(u), u['box']) else u.get('idle', 0) + 1
            res = self.ai_attack(s, lost)
            if s == 'G': resG = res
            else: resE = res
        # supply attrition
        sm = self.supply_maps()
        for u in list(self.units):
            if not self.in_supply(u, sm):
                u['steps'] -= 1
                if u['typ'] != 'gun': lost[u['nat']] += 1        # gun steps aren't men (no Will)
                if u['steps'] <= 0:
                    self.units.remove(u)
                    if u['typ'] not in ('tank', 'gun'): self.pool[u['nat']] += 1
        # dig in
        for b in self.owner:
            mt = self.max_trench(b)
            if self.fighters(b) and b not in self.attacked_boxes and self.trench[b] < mt:
                self.trench[b] += 1
        # replacements
        for nat, s in [('GER','G'),('FRA','E'),('GBR','E'),('USA','E')]:
            if nat == 'USA' and not (self.us_declare and k >= self.us_declare): continue
            rp = self.econ_rp[nat] if self.cfg.get('economy') else self.res(nat, s)[2]
            mine = [u for u in self.units if u['nat'] == nat and self.in_supply(u, sm) and u['steps'] < u['mx']]
            mine.sort(key=lambda u: (-(self.threat(u['box'], s)), u['steps']))
            if not self.sk[s]['smart_mun']: self.rng.shuffle(mine)
            while rp > 0:
                if rp >= 2 and self.pool[nat] > 0 and (not mine or self.pool[nat] > 0 and len(mine) == 0 or rp >= 3):
                    col = self.rear_col(s)
                    boxes = [(l, col) for l in range(LANES) if self.owner[(l, col)] == s and self.nstack((l, col)) < self.cfg['stack']]
                    if boxes:
                        self.add(nat, 'inf', self.rng.choice(boxes), steps=1); self.pool[nat] -= 1; rp -= 2; continue
                mine = [u for u in mine if u['steps'] < u['mx']]
                if not mine: break
                mine[0]['steps'] += 1; rp -= 1
                mine.sort(key=lambda u: (-(self.threat(u['box'], s)), u['steps']))
        # will
        for nat_ in lost: self.stats.setdefault('steps', {}).setdefault(nat_, 0); self.stats['steps'][nat_] += lost[nat_]
        if self.cfg.get('probe'): self.stats['probe'][ym(self.t)[0]]['attacks'] += self.month_att.get('FRA', 0)
        for nat in ['GER','FRA','GBR','USA']:
            ld = self.cfg['loss_div'][nat]
            if nat == 'FRA' and cmdr(self, 'FRA') == 'petain': ld = 3
            if nat in self.will: self.will[nat] -= lost[nat] // ld
        if cmdr(self, 'GER') == 'falkenhayn': self.will['FRA'] -= self.verdun_fra // 4
        if cmdr(self, 'FRA') == 'joffre' and 3 <= k % 100 <= 10 and self.month_att.get('FRA', 0) == 0: self.will['FRA'] -= 2
        if cmdr(self, 'GER') == 'hl' and 191803 <= k <= 191807 and self.month_att.get('GER', 0) == 0: self.will['GER'] -= self.cfg.get('hl_must', 3)
        self.will['FRA'] -= lost['BEL'] // self.cfg['loss_div']['FRA']
        if k >= 191801: self.will['GER'] -= self.cfg.get('blockade3', self.cfg['blockade2'])
        elif k >= 191701: self.will['GER'] -= self.cfg['blockade2']
        elif k >= 191601 and (self.t % self.cfg.get('blockade1_every',1) == 0): self.will['GER'] -= self.cfg['blockade1']
        if self.uboat_left > 0: self.will['GBR'] -= self.cfg['uboat_gbr']; self.uboat_left -= 1
        # Mutinies: each Will phase after they start is a turn served; they end when the
        # turns served reach the length under the commander then (Pétain 2, else 3),
        # as js/engine/systems/will.js does.
        if self.mutiny_left > 0:
            self.mutiny_served += 1
            ln = 2 if cmdr(self, 'FRA') == 'petain' else 3
            self.mutiny_left = max(0, ln - self.mutiny_served)
            if self.mutiny_left == 0: self.will['FRA'] += 15 if cmdr(self, 'FRA') == 'petain' else 10
        elif not self.mutinied and self.will['FRA'] < self.cfg['mutiny_at']:
            self.mutinied = True; self.mutiny_left = 3; self.mutiny_served = 0
        # Season mandates. The Kaiserschlacht gamble (RULES.md §10) used to sit inside
        # "if mandate:", and mandate is 0, so it never happened (fixed 26 Nov 2026).
        if k % 100 == 4: self.season_att = {}
        if k % 100 == 10:
            if self.cfg.get('mandate'):
                for nat in (['FRA','GBR'] + (['USA'] if self.us_declare and k >= 191806 else [])):
                    if self.season_att.get(nat, 0) == 0 and not (nat == 'FRA' and self.mutinied and 191705 <= k <= 191712):
                        self.will[nat] -= self.cfg['mandate']
            if self.cfg.get('mandate_ger') and k >= 191801 and self.season_att.get('GER', 0) == 0:
                self.will['GER'] -= self.cfg['mandate_ger']
        self.stats['will_hist'].append(dict(self.will))
        # victory
        if self.will['FRA'] <= 0 or self.will['GBR'] <= 0 or self.owner[PARIS] == 'G':
            self.result = 'G'; return
        if self.will['GER'] <= 0: self.result = 'E'; return
        if k == 191811:
            gboxes = sum(1 for b in VP if b[1] >= 3 and self.owner[b] == 'E')
            ebox = any(self.owner[b] == 'G' for b in VP if b[1] == 0)
            if self.cfg.get('score_end'):
                gvp = sum(v for b, v in VP.items() if b[1] < 3 and self.owner[b] == 'G')
                evp = sum(v for b, v in VP.items() if b[1] >= 3 and self.owner[b] == 'E')
                ew_ = (self.will['FRA'] + self.will['GBR'])/2 if self.cfg.get('avg_score') else min(self.will['FRA'], self.will['GBR'])
                sc = self.will['GER'] - ew_ + gvp - evp
                self.final_score = sc
                m = self.cfg.get('draw_margin', 5)
                self.result = 'G' if sc > m else ('E' if sc < -m else 'D')
            else:
                ew = self.cfg.get('end_ent_will', -999)
                e_ok = self.will['GER'] <= self.cfg['end_ger_will'] or gboxes >= self.cfg['end_boxes']
                g_ok = ebox or min(self.will['FRA'], self.will['GBR']) <= ew
                if e_ok and not g_ok: self.result = 'E'
                elif g_ok and not e_ok: self.result = 'G'
                else: self.result = 'D'
            return
        self.t += 1
    def play(self):
        while self.result is None: self.step()
        return self.result

def run(n, skG, skE, cfg=None, seed0=0):
    out = {'G':0,'E':0,'D':0}; turns = []; caps = []; capsG=[]; capsE=[]; sudden = 0; mut = 0; wills = []
    for i in range(n):
        g = Game(skG, skE, cfg, seed=seed0+i); r = g.play(); out[r] += 1
        turns.append(g.t); capsG.append(g.stats['caps']['G']); capsE.append(g.stats['caps']['E']); caps.append(g.stats['caps']['G'] + g.stats['caps']['E'])
        if mkey(g.t) < 191811: sudden += 1
        mut += g.mutinied
        wills.append(g.stats['will_hist'][-1])
    import statistics as st
    return dict(G=out['G']/n, E=out['E']/n, D=out['D']/n, turns=st.mean(turns),
                sudden=sudden/n, capsG=st.mean(g_ for g_ in capsG), capsE=st.mean(capsE), caps=st.mean(caps), mutiny=mut/n,
                endwill={k: round(st.mean(w.get(k,0) for w in wills)) for k in ['GER','FRA','GBR']})
