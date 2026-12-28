"""gwsim.py: a Monte Carlo simulator of docs/RULES-V3.md ("The Great War", V3).

It reads the same JSON as the game (data/v3/*.json), plays the computer against the
computer, and reports who wins, how, which events fired and which front decided each
war (docs/V3-DESIGN.md §11). Run it from the repository's root folder:

    python3 tools/gwsim.py                  # 1000 wars at Regular, the full report
    python3 tools/gwsim.py --games 300 --seed 7
    python3 tools/gwsim.py --levels         # the computer's difficulty levels
    python3 tools/gwsim.py --trenches       # the §6 trench table (dice only)
    python3 tools/gwsim.py --one 5          # tell the story of war number 5

How it is organised (top to bottom):
  1. Loading the data
  2. Dice: what each piece hits on (the same function rolls dice and estimates odds)
  3. The game state and its small helpers
  4. Battles
  4b. The generals (§13)
  5. Events
  6. The computer's play: research, buying, attacks, other moves, the fleets
  7. One side's turn, one war
  8. Many wars and the report
Every rule here should match RULES-V3.md; the section numbers are given in comments.
"""
import argparse, json, math, multiprocessing, os, random, sys
from collections import Counter, defaultdict, deque

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, 'data', 'v3')


# ───────────────────────────── 1. Loading the data ─────────────────────────────
class Data:
    """All of data/v3, with lookups built once."""
    def __init__(self, folder=DATA_DIR):
        def load(name):
            with open(os.path.join(folder, name), encoding='utf-8') as f:
                return json.load(f)
        self.map = load('map.json'); self.units = load('units.json')
        self.research = load('research.json'); self.events = load('events.json')
        self.rules = load('rules.json'); self.nations = load('nations.json')
        self.scenario = load('scenario-1914.json'); self.ai = load('ai.json')
        self.generals = load('generals.json')
        self.gen = {x['id']: x for x in self.generals['generals']}
        self.force = {}      # offer → answer, to try each choice both ways (--generals)
        self.terr = {t['id']: t for t in self.map['territories']}
        self.seas = {s['id']: s for s in self.map['seas']}
        self.utype = {u['id']: u for u in self.units['units']}
        self.nat = {n['id']: n for n in self.nations['nations']}
        self.proj = {p['id']: p for p in self.research['projects']}
        self.ev = {e['id']: e for e in self.events['events']}
        self.turns = [c['id'] for c in self.rules['calendar']]
        self.tix = {tid: i for i, tid in enumerate(self.turns)}
        self.majors = [n for n, v in self.nat.items() if v['major']]
        self.cities = self.rules['victory']['cities']
        # Land links across water (the Channel ferry).
        self.ferry = {}
        for l in self.map['links']:
            self.ferry.setdefault(l['a'], []).append((l['b'], l['via']))
            self.ferry.setdefault(l['b'], []).append((l['a'], l['via']))
        self.check()

    def check(self):
        """Neighbours must go both ways (as in data/boxes-west.json)."""
        for t in self.map['territories']:
            for n in t['neighbours']:
                assert t['id'] in self.terr[n]['neighbours'], (t['id'], n)
        for s in self.map['seas']:
            for n in s['neighbours']:
                assert s['id'] in self.seas[n]['neighbours'], (s['id'], n)

    def T(self, tid):  # turn index from a turn id like '1915-spring'
        return self.tix[tid]


COLLAPSE_POINTS = 40   # §12: knocking a major nation out, in deciding-front points
LAND = ('inf', 'cav', 'art', 'air', 'tank')     # casualty order among equals
SEA = ('tpt', 'sub', 'dn')


# ──────────────── 2. Dice: what each piece hits on (RULES-V3 §4, §6) ────────────────
def profile(att, dfn, ctx):
    """What every piece in a battle hits on.

    att, dfn: {unit id: count} (counts may be fractions when estimating odds).
    ctx: dict with dug (the defenders are dug in), gas, storm (stormtroopers),
         barrage (the attacker has the creeping barrage).
    Returns two lists of (unit id, count, chance to hit) for attacker and defender.
    """
    g = att.get
    inf, art, cav, tank, air = g('inf', 0), g('art', 0), g('cav', 0), g('tank', 0), g('air', 0)
    dair = dfn.get('air', 0)
    dug = ctx.get('dug') and tank < 0.01 and not ctx.get('gas') and not ctx.get('no_trenches')   # §6.3 tanks and gas ignore it
    a_air = 1 if air > dair + 1e-9 else 0      # spotting: more aircraft than the enemy
    d_air = 1 if dair > air + 1e-9 else 0
    A = []
    guns = art
    if ctx.get('landing'):      # §5 coming ashore: the guns can't support or cut wire yet
        guns = art_cancel = 0
    else:
        art_cancel = art + min(art, ctx.get('extra_cancel', 0))   # §13 Cadorna
    if ctx.get('deep'): art_cancel = 0                            # §13 Pétain
    if ctx.get('bombard'):      # §5 dreadnoughts offshore fire once, on 3
        A.append(('dn', ctx['bombard'], ctx.get('bombard_on', 3) / 6))
    if inf:
        if ctx.get('storm') or ctx.get('all_inf_on2'):
            A.append(('inf', inf, 2 / 6))
        else:
            two = min(inf, ctx.get('inf_on2', 0))                 # §13 on 2 without a gun
            sup = two + min(inf - two, guns)
            if sup: A.append(('inf', sup, 2 / 6))
            if inf - sup > 1e-9: A.append(('inf', inf - sup, 1 / 6))
    if art:   # §8 the creeping barrage: 'barrage' is how many of the guns have it (per nation)
        barr = min(art, ctx.get('barrage') or 0)
        if barr: A.append(('art', barr, min(4, 3 + a_air) / 6))
        if art - barr > 1e-9: A.append(('art', art - barr, min(4, 2 + a_air) / 6))
    if cav: A.append(('cav', cav, (1 if dug else 2) / 6))
    if tank: A.append(('tank', tank, 3 / 6))
    if air: A.append(('air', air, 1 / 6))
    for u in ('dn', 'sub', 'tpt'):
        if att.get(u): A.append((u, att[u], {'dn': 3, 'sub': 2, 'tpt': 0}[u] / 6))
    D = []
    dinf = dfn.get('inf', 0)
    if dinf:
        steady = min(dinf, ctx.get('steady', 0))                  # §13 Sir John French
        dug_inf = steady + (max(0.0, dinf - steady - art_cancel) if dug else 0.0)    # each attacking gun cancels one
        if dug_inf: D.append(('inf', dug_inf, 3 / 6))
        if dinf - dug_inf > 1e-9: D.append(('inf', dinf - dug_inf, 2 / 6))
    if dfn.get('art'): D.append(('art', dfn['art'], min(4, 2 + d_air) / 6))
    if dfn.get('cav'): D.append(('cav', dfn['cav'], 1 / 6))
    if dfn.get('tank'): D.append(('tank', dfn['tank'], 2 / 6))
    if dair: D.append(('air', dair, 1 / 6))
    for u in ('dn', 'sub', 'tpt'):
        if dfn.get(u): D.append((u, dfn[u], {'dn': 3, 'sub': 1, 'tpt': 0}[u] / 6))
    return A, D


def loss_order(prof, cost):
    """Cheapest first; among equals, the piece that hits least first (§7 'Take losses')."""
    best = {}
    for u, c, p in prof:
        best[u] = min(best.get(u, 1), p)
    return sorted(best, key=lambda u: (cost[u], best[u], LAND.index(u) if u in LAND else 9))


def estimate(att, dfn, ctx, cost, rounds=3, digs=True):
    """Quick odds for the computer: follow the expected losses round by round and use a
    normal curve for 'enough hits to kill every defender'. Returns
    (chance to capture, attacker PP lost, defender PP lost)."""
    a = {k: float(v) for k, v in att.items() if v}
    d = {k: float(v) for k, v in dfn.items() if v}
    d0 = sum(d.values())
    if d0 <= 0: return 1.0, 0.0, 0.0
    mean = var = 0.0; aloss = dloss = 0.0
    first = 2 if ctx.get('second_round') else 1        # §13 Haig: two rounds this turn
    for r in range(rounds + first - 1):
        if sum(a.values()) < 0.3: break
        if r == 1: ctx = dict(ctx, bombard=0)           # warships fire once
        if r == first:                                  # next turn they will be dug in
            ctx = dict(ctx, dug=digs or ctx.get('dug'), gas=False, landing=False, no_trenches=False, all_inf_on2=False)
        A, D = profile(a, d, ctx)
        ha = sum(c * p for _, c, p in A); hd = sum(c * p for _, c, p in D)
        mean += ha; var += sum(c * p * (1 - p) for _, c, p in A)
        aloss += take_frac(a, hd, loss_order(A, cost), cost)
        dloss += take_frac(d, ha, loss_order(D, cost), cost)
    alive = 1.0 if sum(a.values()) >= 0.6 else 0.4
    z = (mean - d0 + 0.5) / math.sqrt(var + 0.25)
    return alive * 0.5 * (1 + math.erf(z / math.sqrt(2))), aloss, dloss


def take_frac(units, hits, order, cost):
    """Remove 'hits' (a fraction) of units, cheapest first. Returns PP removed."""
    pp = 0.0
    for u in order:
        if hits <= 0: break
        k = min(units.get(u, 0), hits)
        units[u] = units.get(u, 0) - k; hits -= k; pp += k * cost[u]
    return pp


# ─────────────────────── 3. The game state and its helpers ───────────────────────
class Game:
    def __init__(self, data, seed, openings=None, levels=None, log=False):
        D = self.D = data
        self.rng = random.Random(seed)
        self.log_on = log; self.story = []
        self.cost = {u: v['cost'] for u, v in D.utype.items()}
        self.t = 0; self.phase = 0
        self.owner = {k: v['owner'] for k, v in D.terr.items()}
        self.orig = dict(self.owner)
        # phase from which the owner has held it (fortresses: dug in from the start, §6.3)
        self.last_city = None       # the last victory city to change hands (tipping_front)
        self.held = {k: (-2 if v.get('fortress') else 0) for k, v in D.terr.items()}
        self.units = defaultdict(Counter)              # place → {(nation, unit): count}
        for loc, by_n in D.scenario['units'].items():
            for n, us in by_n.items():
                for u, k in us.items(): self.units[loc][(n, u)] += k
        self.dmg = defaultdict(Counter)                # place → {nation: damaged dreadnoughts}
        self.side = {n: v['side'] for n, v in D.nat.items()}
        self.atwar = {n for n, v in D.nat.items() if v['atWar']}
        self.out = set(); self.neutral_forever = set(); self.open_to = {}
        self.war_from = {}                             # nation → first turn it may act
        self.treasury = dict(D.scenario['treasury'])
        self.morale = {n: D.nat[n]['morale'] for n in D.majors if D.nat[n]['morale'] is not None}
        self.ppmod = Counter()                         # lasting income changes (Trentino, revolution)
        self.tech = defaultdict(set); self.progress = defaultdict(Counter)
        self.contested = {}                            # territory → attacking side
        self.straits_closed = False; self.unrestricted = None; self.usa_turn = None
        self.rev_stage = 0; self.rev_turn = None; self.mutiny_turn = None
        self.italy_turn = None; self.gas_year = {}; self.kaiser = False
        self.fired = {}                                # event id → turn it fired
        self.lost = Counter(); self.lost_attacking = Counter(); self.lost_total = Counter()
        self.front_pts = defaultdict(Counter)          # side → front → points (§12 deciding front)
        self.capture_front = {}; self.last_src = {}
        self.result = None
        self.general = {x['nation']: x['id'] for x in D.generals['generals'] if x.get('from') == 'start'}
        self.gen_used = {}; self.new_attacks = defaultdict(set)
        # Openings (one per side, at random unless given) and difficulty levels.
        self.opening = {}
        for side in ('cp', 'entente'):
            ops = D.ai['openings'][side]
            pick = (openings or {}).get(side)
            self.opening[side] = next(o for o in ops if o['id'] == pick) if pick else self.rng.choice(ops)
        lv = {l['id']: l for l in D.ai['levels']}
        self.level = {s: lv[(levels or {}).get(s, 'regular')] for s in ('cp', 'entente')}

    # Small helpers ----------------------------------------------------------------
    def log(self, msg):
        if self.log_on: self.story.append(f"{self.D.turns[self.t]:12} {msg}")

    def now(self): return self.D.turns[self.t]
    def active(self, n):
        """In the war (a nation waiting to join a war it is already part of, like Britain
        after 'Straight at France', mobilises: it buys and moves, but can't attack)."""
        return n in self.atwar and n not in self.out
    def sideof(self, n): return self.side.get(n)
    def other(self, s): return 'entente' if s == 'cp' else 'cp'
    def tside(self, tid):
        """The side that owns a territory, or None while it is neutral or out of the war."""
        n = self.owner[tid]
        return self.sideof(n) if (n in self.atwar and n not in self.out) else None

    def passable(self, tid, side):
        """May this side's land units enter the territory at all? (§2 neutrals)"""
        n = self.owner[tid]
        if n in self.out: return False
        if n in self.atwar: return True
        return self.open_to.get(n) == side             # Greece after Salonika

    def stack(self, loc, side, kinds=None):
        """{unit: count} of one side's pieces in a place (only nations that are at war)."""
        c = Counter()
        for (n, u), k in self.units[loc].items():
            if k > 0 and self.sideof(n) == side and n in self.atwar and n not in self.out:
                if kinds is None or u in kinds: c[u] += k
        return c

    def land(self, loc, side): return self.stack(loc, side, LAND)
    def nland(self, loc, side): return sum(self.land(loc, side).values())

    def dug(self, tid):
        """§6.3 dug in: the owner has held it through the whole previous turn."""
        return self.held[tid] <= self.phase - 2

    def controls(self, sea, side):
        """A side controls a sea zone if it has dreadnoughts there and the enemy has none."""
        return self.stack(sea, side, ('dn',))['dn'] > 0 and self.stack(sea, self.other(side), ('dn',))['dn'] == 0

    def no_enemy_fleet(self, sea, side):
        return self.stack(sea, self.other(side), ('dn',))['dn'] == 0

    def vcs(self, side):
        return sum(1 for c in self.D.cities if self.tside(c) == side)

    def income(self, n):
        """§10 income: territories (not contested), halved while the capital is held,
        plus lasting changes. The blockade and U-boats are taken off separately."""
        D = self.D
        if D.nat[n].get('placesAt') == 'ports': base = D.nat[n]['income']
        else: base = sum(D.terr[t]['pp'] for t in D.terr if self.owner[t] == n and t not in self.contested)
        cap = D.nat[n].get('capital')
        if cap and self.owner[cap] != n and D.nat[n]['major']:
            base = int(base * D.rules['capitalHeld']['incomeFactor'])
        base += self.ppmod[n]
        if n == 'rus' and self.straits_closed: base += D.ev['ottoman-joins']['straitsClosed']['pp']
        return max(0, base)

    def add(self, loc, n, u, k=1): self.units[loc][(n, u)] += k

    def remove_type(self, loc, side, u, k=1):
        """Remove k pieces of type u belonging to a side, from the nation with the most."""
        for _ in range(k):
            cands = [(c, n) for (n, uu), c in self.units[loc].items()
                     if uu == u and c > 0 and self.sideof(n) == side and n in self.atwar and n not in self.out]
            if not cands: return
            c, n = max(cands)
            self.units[loc][(n, u)] -= 1
            self.lost[n] += 1; self.lost_total[n] += 1
            if u == 'dn' and self.dmg[loc][n] > self.units[loc][(n, u)]:
                self.dmg[loc][n] = self.units[loc][(n, u)]

    def frontier(self, tid, side):
        """Enemy territories next to this one (the places it can be attacked from)."""
        out = [m for m in self.nbrs(tid, side) if self.tside(m) == self.other(side)]
        return out

    def nbrs(self, tid, side):
        """Land neighbours, plus the ferry while the side controls the Channel (§2)."""
        out = list(self.D.terr[tid]['neighbours'])
        for (b, via) in self.D.ferry.get(tid, []):
            if self.no_enemy_fleet(via, side) and side == 'entente': out.append(b)
        return out


# ───────────────────────────────── 4. Battles ─────────────────────────────────
def roll(g, prof):
    hits = 0
    for _, c, p in prof:
        for _ in range(int(round(c))):
            if g.rng.random() < p: hits += 1
    return hits


def fight_round(g, loc, att_side, extra=None, sea=False):
    """One round of battle (§7): everyone rolls at once, then losses, cheapest first."""
    ds = g.other(att_side)
    att = g.stack(loc, att_side); dfn = g.stack(loc, ds)
    if not sea:
        att = Counter({u: k for u, k in att.items() if u in LAND})
        dfn = Counter({u: k for u, k in dfn.items() if u in LAND})
    ctx = dict(extra or {})
    if not sea:
        ctx['dug'] = g.dug(loc) and g.tside(loc) == ds
        ctx.update(battle_effects(g, loc, by_nation(g, loc, att_side), by_nation(g, loc, ds), extra))
        ctx['barrage'] = sum(k for (n, u), k in g.units[loc].items()
                             if u == 'art' and k > 0 and g.sideof(n) == att_side and 'barrage' in g.tech[n])
    A, D = profile(att, dfn, ctx)
    ha, hd = roll(g, A), roll(g, D)
    before = Counter()
    for (n, u), k in g.units[loc].items():
        if g.sideof(n) == att_side: before[n] += k
    apply_hits(g, loc, att_side, hd, A, sea)
    apply_hits(g, loc, ds, ha, D, sea)
    for (n, u), k in g.units[loc].items():
        if g.sideof(n) == att_side: before[n] -= k
    for n, k in before.items():
        if k > 0: g.lost_attacking[n] += k
    return ha, hd


def apply_hits(g, loc, side, hits, prof, sea):
    if hits <= 0: return
    if sea:   # undamaged dreadnoughts soak up a hit first (§4: they take 2)
        for (n, u), k in list(g.units[loc].items()):
            if u == 'dn' and g.sideof(n) == side:
                free = k - g.dmg[loc][n]
                take = min(free, hits); g.dmg[loc][n] += take; hits -= take
    order = loss_order(prof, g.cost) if prof else []
    for u in order:
        while hits > 0 and g.stack(loc, side)[u] > 0:
            g.remove_type(loc, side, u); hits -= 1


def resolve_land(g, tid, att_side, extra=None):
    """Fight one round where both sides have land pieces; capture if the defenders are gone."""
    ds = g.other(att_side)
    if g.nland(tid, ds) > 0 and g.nland(tid, att_side) > 0:
        ha, hd = fight_round(g, tid, att_side, extra)
        g.log(f"{att_side} attack {tid}: hits {ha}-{hd}, left {g.nland(tid, att_side)} v {g.nland(tid, ds)}")
    if g.nland(tid, att_side) == 0:
        g.contested.pop(tid, None)
        for (n, u), k in list(g.units[tid].items()):     # stray attacking aircraft go home
            if g.sideof(n) == att_side and k: g.units[tid][(n, u)] = 0
        return False
    if g.stack(tid, ds)['air'] and g.nland(tid, ds) == 0:
        for (n, u), k in list(g.units[tid].items()):
            if g.sideof(n) == ds: g.units[tid][(n, u)] = 0
    if g.nland(tid, ds) == 0:
        capture(g, tid, att_side)
        return True
    g.contested[tid] = att_side
    return False


def capture(g, tid, side, given_up=False):
    """§6.4/§10: a territory changes hands. Liberated land goes back to its first owner."""
    D = g.D
    prev = g.owner[tid]; orig = g.orig[tid]
    if g.sideof(orig) == side and g.active(orig): new = orig
    else:
        by_n = Counter()
        for (n, u), k in g.units[tid].items():
            if g.sideof(n) == side and u in LAND: by_n[n] += k
        new = by_n.most_common(1)[0][0] if by_n else prev
        if not D.nat[new]['major'] and D.nat[new].get('placesAt') != 'ports':
            pass
    g.owner[tid] = new; g.held[tid] = g.phase
    if g.D.terr[tid]['vc']: g.last_city = tid
    g.contested.pop(tid, None)
    t = D.terr[tid]
    if t['front'] == 'home':     # a capital counts for the front the attack came from
        src = g.last_src.get(tid)
        f = D.terr[src]['front'] if src else 'west'
        g.capture_front[tid] = f if f != 'home' else 'west'
    # §11.1: −3 when a nation loses its own capital, −2 when it loses a victory city it
    # held, +1 for the nation that takes a victory city.
    mr = D.rules['morale']
    if given_up and t['vc'] and with_effect(g, prev, 'no-morale-if-given-up'): pass   # §13
    elif prev in g.morale:
        if D.nat[prev].get('capital') == tid: g.morale[prev] += mr['lostCapital']
        elif t['vc']: g.morale[prev] += mr['lostVc']
    if new in g.morale and t['vc']:
        g.morale[new] = min(mr['max'], g.morale[new] + mr['tookVc'])
    g.log(f"{side} TAKES {tid} ({prev} -> {new})")
    if tid == 'constantinople' and side == 'entente': g.straits_closed = False
    if tid == 'constantinople' and side == 'cp' and g.fired.get('ottoman-joins') is not None:
        g.straits_closed = True


def remove_nation(g, n, cede=None):
    """A nation leaves the war (§11 morale 0, §9 revolution): its pieces go, its land
    becomes neutral, enemy-held parts stay enemy, and what it had taken goes back."""
    D = g.D
    g.out.add(n)
    g.log(f"*** {n} LEAVES THE WAR")
    # §12 deciding front: knocking a nation out counts heavily, on the front where the
    # enemy took most of its land (or its own front).
    taken = Counter()
    for tid, t in D.terr.items():
        if g.orig[tid] == n and g.tside(tid) == g.other(g.sideof(n)):
            taken[t['front'] if t['front'] != 'home' else g.capture_front.get(tid, D.nat[n].get('front'))] += t['pp'] + 3 * t['vc'] + 1
    f = taken.most_common(1)[0][0] if taken else D.nat[n].get('front', 'west')
    if g.sideof(n): g.front_pts[g.other(g.sideof(n))][f] += COLLAPSE_POINTS
    for loc in list(g.units):
        for (m, u), k in list(g.units[loc].items()):
            if m == n: g.units[loc][(m, u)] = 0
    for tid in D.terr:
        if cede and tid in cede and g.owner[tid] == n:
            if g.D.terr[tid]['vc']: g.last_city = tid
            g.owner[tid] = cede[tid]; g.held[tid] = g.phase; g.contested.pop(tid, None)
            continue
        if g.owner[tid] == n and g.orig[tid] != n and g.active(g.orig[tid]):
            g.owner[tid] = g.orig[tid]; g.held[tid] = g.phase
        if g.owner[tid] == n and tid in g.contested:
            capture(g, tid, g.contested[tid])
        elif g.owner[tid] == n:   # allied pieces standing on its land must leave
            s = g.sideof(n)
            for (m, u), k in list(g.units[tid].items()):
                if k and g.sideof(m) == s and u in LAND:
                    dest = [x for x in D.terr[tid]['neighbours'] if g.tside(x) == s and x not in g.contested]
                    g.units[tid][(m, u)] = 0
                    if dest: g.add(dest[0], m, u, k)


# ─────────────────────────────── 4b. The generals (§13) ───────────────────────────────
def working(g, n):
    """The nation's general, if his effect works now (as generals.js)."""
    c = g.D.gen.get(g.general.get(n))
    if not c or not g.active(n) or ('until' in c and g.t > g.D.T(c['until'])): return None
    return c


def with_effect(g, n, kind):
    c = working(g, n)
    return c if c and c['effect']['kind'] == kind else None


def appoint(g, cid):
    c = g.D.gen[cid]; n = c['nation']
    g.general[n] = cid; g.log(f"{n}: {cid} takes command")
    if c['effect']['kind'] == 'morale-now' and n in g.morale:
        g.morale[n] = min(g.D.rules['morale']['max'], g.morale[n] + c['effect']['morale'])


def stamp(g, limit):
    return ('t', g.t) if limit == 'turn' else g.D.turns[g.t][:4] if limit == 'year' else 'once'


def used_up(g, c): return g.gen_used.get(c['id']) == stamp(g, c['effect']['limit'])


def by_nation(g, loc, side):
    out = {}
    for (n, u), k in g.units[loc].items():
        if k > 0 and u in LAND and g.sideof(n) == side and g.active(n): out.setdefault(n, Counter())[u] += k
    return out


def applies_at(c, tid): return tid in c['effect'].get('at', [tid])


def battle_effects(g, tid, att, dfn, battle=None):
    """What the generals change in a land battle (generals.js battleEffects)."""
    out = {}
    for n in att:
        c = working(g, n)
        if not c or not applies_at(c, tid): continue
        e = c['effect']
        if e['kind'] == 'infantry' and att[n]['inf'] and \
                ('with' not in e or sum(att.get(e['with']['nation'], {}).values()) >= e['with']['pieces']):
            out['inf_on2'] = out.get('inf_on2', 0) + att[n]['inf']
        if e['kind'] == 'gun-cancels': out['extra_cancel'] = att[n]['art'] * e['extra']
    for cid in ((battle or {}).get('orders') or {}).values():
        e = g.D.gen[cid]['effect']
        if e.get('infantry'): out['all_inf_on2'] = True
        if e.get('trenches'): out['no_trenches'] = True
        if e.get('secondRound'): out['second_round'] = True
    for n in dfn:
        if with_effect(g, n, 'steady'): out['steady'] = out.get('steady', 0) + dfn[n]['inf']
    o = g.owner[tid]
    if g.orig[tid] == o and with_effect(g, o, 'deep-trenches'): out['deep'] = True
    if (battle or {}).get('landing') and with_effect(g, o, 'bombard'): out['bombard_on'] = g.D.gen[g.general[o]]['effect']['on']
    return out


def second_round(g, tid, extra):
    """Haig: is a second round fought now? Pays its morale."""
    for n, cid in (extra.get('orders') or {}).items():
        sr = g.D.gen[cid]['effect'].get('secondRound')
        if sr and any(k > 0 for (m, u), k in g.units[tid].items() if m == n):
            g.morale[n] += sr['morale']; return True
    return False


def attack_failed(g, tid, side, who, extra):
    """The attack didn't take the territory this turn: what its generals pay."""
    cards = [g.D.gen[c] for c in (extra.get('orders') or {}).values()]
    for n in who:
        c = working(g, n)
        if c and c['effect']['kind'] != 'order' and 'fail' in c['effect'] and applies_at(c, tid): cards.append(c)
    for c in cards:
        f = c['effect'].get('fail', {}); n = c['nation']
        if 'morale' in f: g.morale[n] += f['morale']
        if 'mutiny' in f: start_mutiny(g)
        if 'infantry' in f and g.units[tid][(n, 'inf')] > 0:
            g.units[tid][(n, 'inf')] -= 1; g.lost[n] += 1; g.lost_total[n] += 1; g.lost_attacking[n] += 1
    if tid in g.contested and sum(k for u, k in g.land(tid, side).items() if u != 'air') == 0:
        g.contested.pop(tid, None)
        for (n, u), k in list(g.units[tid].items()):
            if g.sideof(n) == side and k: g.units[tid][(n, u)] = 0


def start_mutiny(g):
    if g.mutiny_turn == g.t + 1: return
    g.mutiny_turn = g.t + 1; g.fired.setdefault('mutinies', g.t); g.mutinies = getattr(g, 'mutinies', 0) + 1


def may_attack(g, n, tid):
    """Pétain: only so many new attacks a turn."""
    c = with_effect(g, n, 'deep-trenches')
    if not c or tid in g.contested: return True
    return tid in g.new_attacks[n] or len(g.new_attacks[n]) < c['effect']['newAttacks']


def bleed(g):
    """Falkenhayn: checked with the turn's losses, before they are cleared."""
    for n in g.D.nat:
        c = with_effect(g, n, 'bleed')
        if not c or used_up(g, c): continue
        e = c['effect']
        if g.lost[e['target']] >= e['pieces'] and g.active(e['target']):
            g.gen_used[c['id']] = stamp(g, e['limit']); g.morale[e['target']] += e['morale']
            g.fired.setdefault('bleed', g.t)


def general_events(g):
    """First generals take over by themselves; then the telegrams (the computer's answers)."""
    D = g.D
    for c in D.generals['generals']:
        if c.get('from', 'start') != 'start' and g.t >= D.T(c['from']) and g.active(c['nation']) \
                and c['nation'] not in g.general: appoint(g, c['id'])
    for o in D.generals['offers']:
        n = o['nation']
        if g.t != D.T(o['from']) or not g.active(n): continue
        if all(x == g.general.get(n) for x in o['options']): continue
        ins = D.ai['plan']['generals']['instead'].get(o['id'])
        ans = ins['choose'] if ins and g.morale[n] <= ins['moraleAtMost'] else o['historical']
        ans = D.force.get(o['id'], ans)
        if ans != 'keep': appoint(g, ans)


# ───────────────────────────────── 5. Events (§9) ─────────────────────────────────
def join(g, n, side):
    g.side[n] = side; g.atwar.add(n)
    g.treasury[n] = g.treasury.get(n, 0) + g.income(n)   # §9: one turn's income at once
    g.held.update({t: (g.phase - 2 if g.D.terr[t].get('fortress') else g.phase)
                   for t in g.D.terr if g.owner[t] == n})
    g.log(f"{n} JOINS {side}")


def in_window(g, e):
    lo = g.D.T(e['from']); hi = g.D.T(e['to']) if 'to' in e else 99
    return lo <= g.t <= hi


def start_of_turn_events(g):
    """Events are checked at the start of each turn, before the Central Powers move."""
    D = g.D; E = D.ev; now = g.t
    # The Schlieffen choice (August 1914).
    if now == D.T('1914-aug'):
        ch = g.opening['cp']['choices']['schlieffen']
        opt = next(o for o in E['schlieffen']['options'] if o['id'] == ch)
        g.fired['schlieffen'] = now; g.schlieffen = ch
        for n in opt.get('joins', []): join(g, n, 'entente')
        for n, when in opt.get('atWarFrom', {}).items(): g.war_from[n] = D.T(when)
        for n in opt.get('neutralForever', []): g.neutral_forever.add(n)
    if in_window(g, E['ottoman-joins']) and 'ott' not in g.atwar:
        join(g, 'ott', 'cp'); g.fired['ottoman-joins'] = now
        g.straits_closed = g.owner['constantinople'] == 'ott'
    # Italy: the turn is drawn at the start (Spring or Summer 1915); Austria may offer the Trentino.
    e = E['italy-joins']
    if g.italy_turn is None:
        g.italy_turn = g.rng.randint(D.T(e['from']), D.T(e['to']))
        g.trentino_done = False
    if now == g.italy_turn and 'ita' not in g.atwar:
        if not g.trentino_done and ai_concede_trentino(g):
            g.trentino_done = True
            opt = e['options'][0]; g.ppmod['aut'] += opt['ppPerTurn']
            g.fired['trentino'] = now
            if g.rng.random() < opt['delayChance']:
                g.italy_turn = now + opt['delayTurns']; g.log("Italy stays out a year")
        if now == g.italy_turn:
            join(g, 'ita', 'entente'); g.fired['italy-joins'] = now
    e = E['salonika']
    if now >= D.T(e['from']) and g.active(e['needsAtWar']) and 'gre' not in g.atwar and 'salonika' not in g.fired:
        g.open_to['gre'] = 'entente'; g.fired['salonika'] = now
    e = E['bulgaria-joins']
    if now >= D.T(e['from']) and 'bul' not in g.atwar:
        if all(g.tside(t) == 'cp' for t in e['needsHeldBy']['territories']):
            join(g, 'bul', 'cp'); g.fired['bulgaria-joins'] = now
    e = E['romania-joins']
    if in_window(g, e) and 'rom' not in g.atwar:
        side = 'cp' if g.vcs('cp') >= e['cpIfVcAtLeast'] else 'entente'
        join(g, 'rom', side); g.fired['romania-joins'] = now; g.fired['romania-' + side] = now
    e = E['greece-joins']
    if in_window(g, e) and 'gre' not in g.atwar:
        join(g, 'gre', 'entente'); g.open_to.pop('gre', None); g.fired['greece-joins'] = now
    # Unrestricted U-boats (Germany's choice), and the US.
    e = E['unrestricted']
    if g.unrestricted is None and now >= D.T(e['from']) and g.active('ger') and ai_unrestricted(g):
        g.unrestricted = now; g.fired['unrestricted'] = now
        g.usa_turn = now + e['options'][0]['usaJoinsAfter']
    if 'usa' not in g.atwar and ((g.usa_turn is not None and now >= g.usa_turn) or now >= D.T(E['usa-joins']['from'])):
        join(g, 'usa', 'entente'); g.fired['usa-joins'] = now
    revolution(g)
    e = E['kaisers-battle']
    if in_window(g, e) and 'rus' in g.out and g.active('ger'):
        g.treasury['ger'] += e['pp']; g.kaiser = True; g.fired['kaisers-battle'] = now
    general_events(g)
    # §11 war-weariness from Autumn 1917.
    mr = D.rules['morale']
    if now >= D.T(mr['wearinessFrom']):
        for n in list(g.morale):
            if g.active(n) and n != 'usa': g.morale[n] += mr['wearinessPerTurn']
    check_morale(g)


def revolution(g):
    D = g.D; e = D.ev['revolution']; now = g.t
    if now < D.T(e['from']) or 'rus' in g.out: return
    tr = e['trigger']
    held = sum(1 for t in tr['of'] if g.owner[t] == 'rus' and t not in g.contested)
    inc = g.income('rus') - g.ppmod['rus']
    hit = held <= tr['holdsAtMost'] or inc < tr['incomeBelow']
    if g.rev_stage == 0 and hit:
        g.rev_stage = 1; g.rev_turn = now; g.ppmod['rus'] += e['february']['ppPerTurn']
        g.fired['revolution-february'] = now; g.log("February revolution")
    elif g.rev_stage == 1 and now >= g.rev_turn + e['october']['afterTurns'] and hit:
        g.rev_stage = 2; g.fired['revolution-october'] = now
        remove_nation(g, 'rus', cede=e['october']['cede'])


def check_morale(g):
    for n, m in list(g.morale.items()):
        if m <= 0 and g.active(n):
            g.fired['collapse-' + n] = g.t
            remove_nation(g, n)


# ──────────────────────── 6. The computer's play (§12) ────────────────────────
def weight(g, side, front):
    """How much a front matters to the computer now: the opening's weights, then even;
    once Russia (or the Ottomans) are out, that front stops mattering (§12 'pivot')."""
    op = g.opening[side]
    if side == 'cp' and 'rus' in g.out:
        return {'east': 0.5, 'west': 2.5}.get(front, 1.0)
    if side == 'entente' and 'ott' in g.out and front == 'middle-east': return 0.5
    if g.t <= g.D.T(op['until']): return op['weights'].get(front, 1.0)
    return 1.0


def value(g, tid, side, src=None):
    t = g.D.terr[tid]
    v = t['pp'] + 3 * t['vc'] + 4 * (t['capital'] and g.D.nat[g.orig[tid]]['major'])
    f = t['front'] if t['front'] != 'home' else (g.D.terr[src]['front'] if src else 'west')
    if g.sideof(g.orig[tid]) == side: v *= 2          # liberating your own side's land
    return v * weight(g, side, f) + 0.5


def ai_concede_trentino(g):
    """Austria offers the Trentino when the Russian front is going badly."""
    rus_in_aut = sum(1 for t in ('galicia', 'hungary', 'bohemia') if g.tside(t) == 'entente' or t in g.contested)
    return rus_in_aut > 0 or g.rng.random() < 0.35


def ai_unrestricted(g):
    """Germany sinks on sight when it is losing the race, or has U-boats to use."""
    subs = sum(g.stack(s, 'cp', ('sub',))['sub'] for s in g.D.seas)
    behind = g.vcs('cp') <= 5
    p = 0.4 + 0.1 * min(subs, 3) + (0.2 if behind else 0)
    return g.rng.random() < p


def threat(g, tid, side):
    """Enemy land pieces that could attack this territory next turn: the biggest
    neighbouring stack, or half of them all if that's more."""
    en = g.other(side); ks = []
    for m in g.nbrs(tid, en):
        if g.tside(m) == en or (m in g.contested): ks.append(g.nland(m, en))
    for sea in g.D.terr[tid]['seas']:          # landings: 2 pieces per enemy transport
        tp = g.stack(sea, en, ('tpt',))['tpt']
        if tp: ks.append(2 * tp)
    if not ks: return 0
    return max(max(ks), 0.5 * sum(ks))


def turns_left(g):
    """Turns left to fight, counting this one."""
    return len(g.D.turns) - g.t


def last_move(g, side):
    """The war's very last half-turn: nobody moves after it, so nothing is held back."""
    return turns_left(g) == 1 and side == g.D.rules['sideOrder'][-1]


def must_retake(g, side):
    """§11.3: the Central Powers hold enough cities to win at the end of this turn, and this
    is the Entente's only half-turn to take one back."""
    V = g.D.rules['victory']
    return side == g.D.rules['sideOrder'][-1] and 'cp' in V['atOnce'] and g.vcs('cp') >= V['cpWinAtLeast']


def garrison(g, tid, side):
    """How many pieces the computer keeps at home in a territory."""
    if last_move(g, side): return 0
    if must_retake(g, side) and not g.D.terr[tid]['vc']: return 0     # only its own cities stay manned
    K = g.D.ai['plan']['garrison']                 # share of the threat kept at home
    th = threat(g, tid, side)
    t = g.D.terr[tid]
    if t['capital'] and g.D.nat[g.orig[tid]]['major']:
        th = max(th, 2)                            # never leave a capital empty
    if th == 0:
        return 0
    k = K['capital'] if t['capital'] else K['vc'] if t['vc'] else K['other']
    f = t['front'] if t['front'] != 'home' else 'west'
    if weight(g, side, f) >= 2 and not t['capital']: k *= 0.8   # the opening's main front takes risks
    k *= g.level[side]['caution']                  # a timid level keeps more men at home
    return max(1, int(math.ceil(th * k)))


def can_attack(g, n):
    if not g.active(n) or g.war_from.get(n, 0) > g.t: return False
    if n == 'fra' and g.mutiny_turn == g.t: return False
    return True


def in_order(g, tid):
    """The pieces in a place as ((nation, unit), count), always in the same order: by nation,
    then infantry, cavalry, guns, aircraft, tanks. The engine lists them the same way, so
    the two computers pick the same pieces (tools/gw-par.mjs)."""
    nats = list(g.D.nat)
    return sorted(((p, k) for p, k in g.units[tid].items() if k > 0 and p[1] in LAND),
                  key=lambda x: (nats.index(x[0][0]), LAND.index(x[0][1])))


def surplus(g, tid, side, keep=None):
    """Pieces that can leave a territory: everything above the garrison, guns first."""
    need = garrison(g, tid, side) if keep is None else keep
    pieces = []
    for (n, u), k in in_order(g, tid):
        if g.sideof(n) == side and can_attack(g, n):
            pieces += [(n, u)] * k
    # keep the infantry at home; artillery, tanks and cavalry go first
    pieces.sort(key=lambda p: {'inf': 3, 'cav': 2, 'art': 0, 'tank': 1, 'air': 1}[p[1]])
    total = g.nland(tid, side)
    free = max(0, total - need)
    return pieces[:free]


def ai_research(g, side):
    D = g.D
    for n in D.majors:
        if g.sideof(n) != side or not g.active(n): continue
        for pid, start in D.ai['research'].get(n, []):
            p = D.proj[pid]
            if pid in g.tech[n] or g.t < D.T(start): continue
            if 'who' in p and n not in p['who']: continue
            c = p['costPerTurn'] + p.get('extraCost', {}).get(n, 0)
            if g.treasury[n] >= c + 6:
                g.treasury[n] -= c; g.progress[n][pid] += 1
                if g.progress[n][pid] >= p['turns']:
                    g.tech[n].add(pid); g.fired[f'tech-{n}-{pid}'] = g.t
                break


def place_spots(g, n):
    """§6.2 place: home territories with income, not contested (ports for the US)."""
    D = g.D; side = g.sideof(n)
    if D.nat[n].get('placesAt') == 'ports':
        return [t for t in D.nat[n]['arrivesAt'] if g.owner[t] in D.nat[n]['portsOf']
                and t not in g.contested and g.active(g.owner[t])]
    return [t for t in D.terr if g.owner[t] == n and g.orig[t] == n and D.terr[t]['pp'] > 0 and t not in g.contested]


def buy_mix(g, n, side, tr):
    """The nation's usual mix, leaning to the defensive one (mostly infantry) the more
    its own land is short of the garrisons it needs."""
    B = g.D.ai['buy']
    usual = B.get(n) or (B['minor'] if not g.D.nat[n]['major'] else B['default'])
    gap = sum(max(0, garrison(g, t, side) - g.nland(t, side)) for t in place_spots(g, n))
    lean = min(1, gap / (tr / g.cost['inf'])) if tr > 0 else 0
    units = list(usual) + [u for u in B['pressed'] if u not in usual]
    return {u: (1 - lean) * usual.get(u, 0) + lean * B['pressed'].get(u, 0) for u in units}


def ai_buy(g, side):
    """A mix per nation (ai.json), placed next to the front under most pressure."""
    D = g.D; buys = {}
    for n, nv in D.nat.items():
        if g.sideof(n) != side or not g.active(n): continue
        tr = g.treasury[n]; order = Counter()
        # Ships first, where the plan needs them.
        if n == 'gbr':
            gdn = sum(g.stack(s, 'cp', ('dn',))['dn'] for s in D.seas if s in ('north-sea', 'baltic'))
            ndn = g.stack('north-sea', 'entente', ('dn',))['dn']
            if gdn >= ndn and tr >= 14: order['dn@north-sea'] += 1; tr -= 14
            if g.opening['entente']['id'] == 'periphery' and g.t >= D.T('1915-spring') \
                    and g.stack('med', 'entente', ('tpt',))['tpt'] < 3 and tr >= 5:
                order['tpt@med'] += 1; tr -= 5
        if n == 'ger':
            share = 0.35 if g.unrestricted is not None else (0.2 if g.t >= D.T('1916-spring') else 0.0)
            k = int(tr * share // 6)
            if k: order['sub@north-sea'] += k; tr -= 6 * k
        mix = buy_mix(g, n, side, tr)
        allowed = {u: s for u, s in mix.items() if u in D.utype and unlocked(g, n, u)}
        spent = Counter()
        while tr >= 3:
            best = None
            for u, s in allowed.items():
                c = g.cost[u]
                if c > tr or s <= 0: continue
                deficit = s * (sum(spent.values()) + c) - spent[u]
                if best is None or deficit > best[0]: best = (deficit, u)
            if not best: break
            u = best[1]; spent[u] += g.cost[u]; tr -= g.cost[u]; order[u] += 1
        g.treasury[n] = tr
        buys[n] = order
    return buys


def unlocked(g, n, u):
    ut = g.D.utype[u]
    if 'nations' in ut and n not in ut['nations']: return False
    return ut['available'] == 'start' or ut['available'] in g.tech[n]


def place(g, side, buys):
    D = g.D
    for n, order in buys.items():
        spots = place_spots(g, n)
        land_units = [(u, k) for u, k in order.items() if '@' not in u]
        for u, k in order.items():
            if '@' in u:
                uu, sea = u.split('@')
                if any(sea in D.terr[t]['seas'] and D.terr[t]['port'] for t in spots):
                    g.add(sea, n, uu, k)
                else: g.treasury[n] += g.cost[uu] * k
        if not spots:
            for u, k in land_units: g.treasury[n] += g.cost[u] * k
            continue
        # Fill the most worrying gap first (capitals count double), then the front that
        # matters most now.
        have = {t: g.nland(t, side) for t in spots}
        def score(t):
            f = D.terr[t]['front']
            gap = garrison(g, t, side) - have[t]
            imp = 2 if D.terr[t]['capital'] or D.terr[t]['vc'] else 1
            fr = 1 if g.frontier(t, side) else 0
            return max(0, gap) * imp * 5 + 1.5 * fr * weight(g, side, f if f != 'home' else 'west') \
                - dist_to_front(g, t, side) + g.rng.random() * 0.5
        for u, k in land_units:
            for _ in range(k):
                best = max(spots, key=score)
                g.add(best, n, u); have[best] += 1


def dist_to_front(g, tid, side):
    """Steps through own land to the nearest territory next to the enemy."""
    seen = {tid}; q = deque([(tid, 0)])
    while q:
        x, d = q.popleft()
        if g.frontier(x, side): return d
        for m in g.nbrs(x, side):
            if m not in seen and g.tside(m) == side:
                seen.add(m); q.append((m, d + 1))
    return 9


def sources_for(g, target, side, avail):
    """Pieces that can reach a target this turn: from next door (1 move), cavalry and
    tanks from 2 away through own land, aircraft from 3 away."""
    out = []
    near = [m for m in g.nbrs(target, side) if g.tside(m) == side and m not in g.contested]
    for s in near:
        out += [(s, p) for p in avail.get(s, [])]
    two = set()
    for s in near:
        for m in g.nbrs(s, side):
            if m != target and m not in near and g.tside(m) == side and m not in g.contested: two.add(m)
    for s in sorted(two):
        out += [(s, p) for p in avail.get(s, []) if p[1] in ('cav', 'tank', 'air')]
    return out


def board_odds(g, tid, side, dfn, take, orders=None, turns=3):
    """The odds the battle board would show (§7): dug in, the guns with the creeping
    barrage, and no further ahead than the armistice. 'take' is a list of (source,
    (nation, unit)) on top of the pieces already there. Returns (p, aloss, dloss, size)."""
    force = g.land(tid, side)
    barrage = sum(k for (n, u), k in g.units[tid].items()
                  if u == 'art' and k > 0 and g.sideof(n) == side and 'barrage' in g.tech[n])
    for _, (n, u) in take:
        force[u] += 1
        if u == 'art' and 'barrage' in g.tech[n]: barrage += 1
    ctx = {'dug': g.dug(tid) and g.tside(tid) == g.other(side), 'barrage': barrage}
    att = by_nation(g, tid, side)
    for _, (n, u) in take: att.setdefault(n, Counter())[u] += 1
    ctx.update(battle_effects(g, tid, att, by_nation(g, tid, g.other(side)), {'orders': orders}))
    return estimate(force, dfn, ctx, g.cost, min(turns, turns_left(g))) + (sum(force.values()),)


def chance_now(g, tid, side):
    """The chance of taking a battle this turn as it stands."""
    return board_odds(g, tid, side, g.land(tid, g.other(side)), (), {}, 1)[0]


def order_worth(g, tid, side, n, take=(), starting=False):
    """What n's general's unused order is worth in this battle this turn (ai.js orderWorth)."""
    c = with_effect(g, n, 'order')
    if not c or used_up(g, c): return 0
    want = g.D.ai['plan']['generals']['orders'][c['id']]
    if g.morale[n] < want['morale']: return 0
    dfn = g.land(tid, g.other(side))
    p0, al0, _, _ = board_odds(g, tid, side, dfn, take, {}, 1)
    p, al, _, _ = board_odds(g, tid, side, dfn, take, {n: c['id']}, 1)
    need = want.get('startChance', want['chance']) if starting else want['chance']
    if p < need or (p - p0 < want['gain'] and al0 - al < want['saves']): return 0
    return p - p0 + (al0 - al) / 20


def order_worth_it(g, tid, side, take):
    return any(order_worth(g, tid, side, n, take, True) > 0 for n in {p[0] for _, p in take})


def cant_afford(g, n, tid):
    """Low on morale, and its general pays morale for a failed attack here (§13)."""
    c = working(g, n)
    e = c['effect'] if c else {}
    return bool(e.get('kind') != 'order' and 'morale' in e.get('fail', {}) and tid in e['at']
                and g.morale[n] <= g.D.ai['plan']['generals']['failMorale'])


def ai_orders(g, side, battles):
    """§13 each general's order goes to the battle where it raises the chance most."""
    for n in g.D.majors:
        if g.sideof(n) != side: continue
        c = with_effect(g, n, 'order')
        if not c or used_up(g, c): continue
        best = None
        for t in battles:
            mine = by_nation(g, t, side).get(n)
            if not mine or (c['effect'].get('infantry') and not mine['inf']) or not g.nland(t, g.other(side)): continue
            v = order_worth(g, t, side, n)
            if v > 0 and (best is None or v > best[0]): best = (v, t)
        if best:
            battles[best[1]].setdefault('orders', {})[n] = c['id']
            g.gen_used[c['id']] = stamp(g, c['effect']['limit'])
            g.fired.setdefault('order-' + c['id'], g.t)


def ai_give_up(g, side):
    """§13 give up a city that is about to fall, when its general makes that free."""
    for t in list(g.contested):
        if g.tside(t) != side or not g.D.terr[t]['vc'] or not with_effect(g, g.owner[t], 'no-morale-if-given-up'): continue
        back = [m for m in g.D.terr[t]['neighbours'] if g.tside(m) == side and m not in g.contested]
        if not back or not g.nland(t, side) or chance_now(g, t, g.other(side)) < g.D.ai['plan']['generals']['giveUpAt']: continue
        if any(g.locked[(t, n, u)] for (n, u) in g.units[t]): continue
        back.sort(key=lambda m: g.nland(m, side) - garrison(g, m, side))
        for (n, u), k in list(g.units[t].items()):
            if g.sideof(n) == side and k and u in LAND:
                g.units[t][(n, u)] = 0; g.add(back[0], n, u, k); g.locked[(back[0], n, u)] += k
        g.log(f"{side} gives up {t}")


def ai_attacks(g, side):
    """§12: score possible attacks by the odds the battle board shows and the value of
    the target; keep enough at home; then fight every battle for one round."""
    D = g.D; en = g.other(side); lvl = g.level[side]; A = D.ai['plan']['attack']
    cost = g.cost
    battles = {}       # target → extra (gas / stormtroopers)
    # 1. Battles already going on where this side attacks: keep going or withdraw (§6.4).
    for tid, s in list(g.contested.items()):
        if s != side: continue
        p, al, dl, _ = board_odds(g, tid, side, g.land(tid, en), [])
        tired = any(cant_afford(g, n, tid) for n in by_nation(g, tid, side)) \
            and chance_now(g, tid, side) < D.ai['plan']['generals']['failChance']
        if ((p < 0.12 and dl < al * 0.9) or tired) and not last_move(g, side) and not (must_retake(g, side) and D.terr[tid]['vc']):
            back = [m for m in D.terr[tid]['neighbours'] if g.tside(m) == side and m not in g.contested]
            if back:       # to the neighbour that needs the men most
                back.sort(key=lambda m: g.nland(m, side) - garrison(g, m, side))
                for (n, u), k in list(g.units[tid].items()):
                    if g.sideof(n) == side and k: g.units[tid][(n, u)] = 0; g.add(back[0], n, u, k)
                g.contested.pop(tid, None); g.log(f"{side} withdraws from {tid}")
                continue
        battles[tid] = {}
    # 2. New attacks, best targets first.
    avail = {t: surplus(g, t, side) for t in D.terr if g.tside(t) == side and t not in g.contested}
    targets = []
    for tid in D.terr:
        if g.tside(tid) != en or not g.passable(tid, side): continue
        if tid in g.contested: continue
        if D.nat[g.owner[tid]].get('placesAt'): continue
        src = next((m for m in g.nbrs(tid, side) if g.tside(m) == side), None)
        if src is None: continue
        targets.append((value(g, tid, side, src) * (1 + 0.3 * g.rng.random()), tid))
    for tid in list(battles):   # reinforce running battles too
        targets.append((value(g, tid, side) * 1.2, tid))
    urgent = must_retake(g, side)
    if urgent:       # §11.3: a city back this turn or the war is lost: the likeliest city first
        def likely(tid):
            cand = [sp for sp in sources_for(g, tid, side, avail) if may_attack(g, sp[1][0], tid)]
            return board_odds(g, tid, side, g.land(tid, en), cand, turns=1)[0]
        targets = [(v + (1000 * (1 + likely(tid)) if D.terr[tid]['vc'] else 0), tid) for v, tid in targets]
    targets.sort(reverse=True)
    used = Counter()
    for _, tid in targets:
        cand = [(s, p) for s, p in sources_for(g, tid, side, avail)]
        cand = [(s, p) for s, p in cand if used[(s, p)] < avail[s].count(p)]
        dfn = g.land(tid, en)
        if not dfn and not g.stack(tid, en)['air']:
            if not cand: continue
            s, p = min(cand, key=lambda sp: cost[sp[1][1]])   # walk in with one piece
            commit(g, tid, side, [(s, p)], used); battles.setdefault(tid, {}); continue
        cand = [(s, p) for s, p in cand if may_attack(g, p[0], tid) and (not cant_afford(g, p[0], tid) or last_move(g, side) or urgent)]
        # add guns first, then tanks, infantry and cavalry, until the odds are good
        order = {'art': 0, 'tank': 1, 'inf': 2, 'air': 3, 'cav': 4}
        cand.sort(key=lambda sp: order[sp[1][1]])
        take = []
        p = 0.0; al = dl = 0.0; size = 0
        for s, pc in cand:
            take.append((s, pc))
            if len(take) % 2 == 0 or len(take) == len(cand):
                p, al, dl, size = board_odds(g, tid, side, dfn, take, turns=1 if urgent and D.terr[tid]['vc'] else 3)
                if p >= A['enough']: break
        if not take and tid not in battles: continue
        tf = D.terr[tid]['front']; w = weight(g, side, tf if tf != 'home' else 'west')
        grind = dl > al * 1.1 and w >= 1.5 and size >= sum(dfn.values())
        need_p = lvl['minChance'] + (0.25 if w < 1 else 0)
        last_chance = (last_move(g, side) or (urgent and D.terr[tid]['vc'])) and p >= A['lastMoveAtLeast']
        if p >= need_p or last_chance or grind or (tid in battles and p >= 0.08) or order_worth_it(g, tid, side, take):
            commit(g, tid, side, take, used); battles.setdefault(tid, {})
    # 3. Amphibious landings (§4 transports; Gallipoli from Spring 1915).
    if side == 'entente': landings(g, battles)
    # 4. Special attacks: stormtroopers and gas go to the biggest dug-in attack.
    assign_specials(g, side, battles)
    # 5. Fight every battle for one round: the sea first (§6.2), then the land.
    for sea in g.sea_battles: fight_sea(g, sea, side)
    for tid, extra in battles.items():
        if g.nland(tid, side) == 0: continue
        if g.nland(tid, en) == 0 and not g.stack(tid, en)['air']:
            capture(g, tid, side, given_up=True); continue
        who = list(by_nation(g, tid, side))
        took = resolve_land(g, tid, side, extra)
        if not took and tid in g.contested and second_round(g, tid, extra):
            took = resolve_land(g, tid, side, dict(extra, bombard=0))
        if not took: attack_failed(g, tid, side, who, extra)
    return battles


def commit(g, tid, side, take, used):
    for s, (n, u) in take:
        used[(s, (n, u))] += 1
        g.last_src[tid] = s
        if g.units[s][(n, u)] > 0:
            if g.nland(tid, g.other(side)) and tid not in g.contested: g.new_attacks[n].add(tid)
            g.units[s][(n, u)] -= 1; g.add(tid, n, u)
            g.locked[(tid, n, u)] += 1


def assign_specials(g, side, battles):
    D = g.D; en = g.other(side)
    if not battles: return
    ai_orders(g, side, battles)
    def size(tid, n):
        return sum(k for (m, u), k in g.units[tid].items() if m == n and u == 'inf')
    if side == 'cp' and ('stormtroopers' in g.tech['ger'] or g.kaiser):
        cands = [t for t in battles if size(t, 'ger') > 0 and (not g.kaiser or D.terr[t]['front'] in ('west', 'home'))]
        if not cands and g.kaiser: cands = [t for t in battles if size(t, 'ger') > 0]
        if cands:
            best = max(cands, key=lambda t: size(t, 'ger')); battles[best]['storm'] = True
            g.kaiser = False
    yr = D.turns[g.t][:4]
    for n in D.majors:
        if g.sideof(n) != side or 'gas' not in g.tech[n] or g.gas_year.get(n) == yr: continue
        cands = [t for t in battles if g.dug(t) and g.tside(t) == en and size(t, n) > 0]
        if cands:
            best = max(cands, key=lambda t: g.nland(t, en)); battles[best]['gas'] = True
            g.gas_year[n] = yr


def landings(g, battles):
    """The Entente lands from transports: Gallipoli (Constantinople, from Spring 1915) and
    the Ottoman coast. Each transport carries 2 land pieces from a port on its sea."""
    D = g.D
    if g.opening['entente']['id'] != 'periphery' and g.t < D.T('1916-spring'): return
    for sea in D.seas:
        tp = g.stack(sea, 'entente', ('tpt',))['tpt']
        if not tp or not g.no_enemy_fleet(sea, 'entente'): continue
        cap = 2 * tp
        ports = [t for t in D.terr if D.terr[t]['port'] and sea in D.terr[t]['seas']
                 and g.tside(t) == 'entente' and t not in g.contested]
        tgts = [t for t in D.terr if sea in D.terr[t]['seas'] and g.tside(t) == 'cp' and t not in g.contested
                and not (t == 'constantinople' and g.t < D.T(D.ev['gallipoli']['from']))]
        if not ports or not tgts: continue
        best = None
        for tid in tgts:
            pieces = []
            for pt in ports: pieces += [(pt, p) for p in surplus(g, pt, 'entente') if may_attack(g, p[0], tid)]
            pieces = pieces[:cap]
            if not pieces: continue
            force = Counter(p[1] for _, p in pieces)
            bomb = g.stack(sea, 'entente', ('dn',))['dn']
            lim = with_effect(g, g.owner[tid], 'bombard'); on = lim['effect']['on'] if lim else 3   # §13
            p, al, dl = estimate(force, g.land(tid, 'cp'), {'dug': g.dug(tid), 'landing': True, 'bombard': bomb, 'bombard_on': on}, g.cost, rounds=1)
            p3, _, _ = estimate(force, g.land(tid, 'cp'), {'dug': g.dug(tid)}, g.cost)
            p = max(p, 0.7 * p3)
            sc = p * value(g, tid, 'entente')
            L = g.D.ai['plan']['landings']; need = L['need'] if g.opening['entente']['id'] == 'periphery' else L['needOthers']
            if p >= need and (best is None or sc > best[0]): best = (sc, tid, pieces)
        if best:
            _, tid, pieces = best
            commit(g, tid, 'entente', pieces, Counter())
            battles.setdefault(tid, {}).update(landing=True, bombard=g.stack(sea, 'entente', ('dn',))['dn'])
            g.fired.setdefault('landing-' + tid, g.t)


def ai_moves(g, side):
    """§6.2 other moves: rail up to 4 pieces a nation, then step pieces toward the front."""
    D = g.D
    ai_give_up(g, side)
    own = [t for t in D.terr if g.tside(t) == side and t not in g.contested]
    need = {}
    for t in own:
        f = D.terr[t]['front']; w = weight(g, side, f if f != 'home' else 'west')
        need[t] = garrison(g, t, side) + (int(2 * w) if g.frontier(t, side) else 0)
    for t, s in g.contested.items():   # hold the battles we defend
        if g.tside(t) == side and g.nland(t, side): need[t] = g.nland(t, g.other(side)) + 1
    def movable(t):
        return [(n, u) for (n, u), k in in_order(g, t) if g.sideof(n) == side
                and g.active(n) for _ in range(k - g.locked[(t, n, u)])]
    have = {t: g.nland(t, side) for t in need}
    # Rail (§6.2): within own connected land, any distance, 4 pieces per nation.
    rail_left = Counter({n: (with_effect(g, n, 'rail') or {'effect': {'units': D.rules['rail']['unitsPerNation']}})['effect']['units'] for n in D.nat})
    def into_battle(t):   # §13 Joffre: French pieces by rail into a battle France defends
        return bool(with_effect(g, g.owner[t], 'rail-into-battle'))
    deficits = sorted([t for t in need if have[t] < need[t] and (t not in g.contested or into_battle(t))],
                      key=lambda t: need[t] - have[t], reverse=True)
    for dst in deficits:
        only = g.owner[dst] if dst in g.contested else None
        reach = [t for t in connected(g, dst, side) if t not in g.contested]
        donors = sorted([t for t in sorted(reach) if t in need and have[t] > need[t]], key=lambda t: have[t] - need[t], reverse=True)
        for src in donors:
            for (n, u) in movable(src):
                if have[dst] >= need[dst] or have[src] <= need[src]: break
                if rail_left[n] <= 0 or (only and n != only): continue
                g.units[src][(n, u)] -= 1; g.add(dst, n, u); g.locked[(dst, n, u)] += 1
                rail_left[n] -= 1; have[src] -= 1; have[dst] += 1
    # Steps: pieces with nothing to do walk one territory toward the nearest need.
    for src in list(need):
        extra = have[src] - need[src]
        if extra <= 0: continue
        best = None
        for m in g.nbrs(src, side):
            if m in need and g.tside(m) == side and have[m] < need[m]:
                gap = need[m] - have[m]
                if best is None or gap > best[0]: best = (gap, m)
        if best is None:
            d0 = dist_to_front(g, src, side)
            for m in g.nbrs(src, side):
                if m in need and m not in g.contested and dist_to_front(g, m, side) < d0:
                    best = (0, m); break
        if best is None: continue
        m = best[1]
        for (n, u) in movable(src)[:extra]:
            if u == 'inf' and have[src] - 1 < need[src]: continue
            g.units[src][(n, u)] -= 1; g.add(m, n, u); g.locked[(m, n, u)] += 1
            have[src] -= 1; have[m] += 1


def connected(g, start, side):
    """Own land joined to 'start' without passing a contested territory (rail)."""
    seen = {start}; q = deque([start])
    while q:
        x = q.popleft()
        for m in g.D.terr[x]['neighbours']:
            if m not in seen and g.tside(m) == side and m not in g.contested:
                seen.add(m); q.append(m)
    return seen


def ai_fleet(g, side):
    """The fleets, kept simple (§5): the Grand Fleet holds the North Sea; spare
    dreadnoughts hunt U-boats; the High Seas Fleet comes out when it might win;
    U-boats go raiding; the Austrian fleet is attacked when the Allies can."""
    D = g.D
    if side == 'cp':
        gd = g.stack('baltic', 'cp', ('dn',))['dn']; bd = g.stack('north-sea', 'entente', ('dn',))['dn']
        nd = g.stack('north-sea', 'cp', ('dn',))['dn']
        if nd and bd and ('north-sea' in g.contested_sea):
            if nd < bd * 0.7: move_ships(g, 'north-sea', 'baltic', 'cp', 'dn')
            else: sea_battle(g, 'north-sea', 'cp')
        elif gd and g.t >= D.T('1915-spring'):
            sortie = gd >= bd * 0.9 or (gd >= bd * 0.6 and g.rng.random() < 0.15)
            if sortie:
                move_ships(g, 'baltic', 'north-sea', 'cp', 'dn'); sea_battle(g, 'north-sea', 'cp')
                g.fired.setdefault('jutland', g.t)
        move_ships(g, 'north-sea', 'channel', 'cp', 'sub')
    else:
        ns = g.stack('north-sea', 'cp', ('dn',))['dn']
        if ns and g.stack('north-sea', 'entente', ('dn',))['dn']: sea_battle(g, 'north-sea', 'entente')
        subs = g.stack('channel', 'cp', ('sub',))['sub']
        gtot = sum(g.stack(s, 'cp', ('dn',))['dn'] for s in ('baltic', 'north-sea'))
        bns = g.stack('north-sea', 'entente', ('dn',))['dn']
        if subs >= 2 and bns > gtot + 1 and g.stack('channel', 'entente', ('dn',))['dn'] < 2:
            move_ships(g, 'north-sea', 'channel', 'entente', 'dn', 1)
        if subs and g.stack('channel', 'entente', ('dn',))['dn']: sea_battle(g, 'channel', 'entente')
        if g.stack('med', 'cp', ('dn',))['dn'] and g.stack('med', 'entente', ('dn',))['dn'] >= 2:
            sea_battle(g, 'med', 'entente')


def move_ships(g, a, b, side, u, k=None):
    for (n, uu), c in list(g.units[a].items()):
        if uu == u and c and g.sideof(n) == side:
            m = c if k is None else min(c, k)
            g.units[a][(n, uu)] -= m; g.add(b, n, uu, m)
            if u == 'dn':
                dm = min(g.dmg[a][n], m); g.dmg[a][n] -= dm; g.dmg[b][n] += dm
            if k is not None: return


def sea_battle(g, sea, side):
    """Declare a sea battle in the attack moves; it is fought in the battles step (§6.2),
    after every attack move (so a landing can't use a sea cleared this turn, §5)."""
    if not g.stack(sea, g.other(side)) or not g.stack(sea, side): return
    if side == 'entente' and not can_attack(g, 'gbr'): return   # Britain not yet at war
    if sea not in g.sea_battles: g.sea_battles.append(sea)


def fight_sea(g, sea, side):
    if not g.stack(sea, g.other(side)) or not g.stack(sea, side): return
    ha, hd = fight_round(g, sea, side, sea=True)
    g.log(f"{side} sea battle in {sea}: hits {ha}-{hd}")
    if g.stack(sea, 'cp', ('dn',))['dn'] and g.stack(sea, 'entente', ('dn',))['dn']: g.contested_sea.add(sea)
    else: g.contested_sea.discard(sea)


def repair(g, side):
    """Damaged dreadnoughts next to one of their side's ports are repaired."""
    for sea in g.D.seas:
        if any(sea in g.D.terr[t]['seas'] and g.D.terr[t]['port'] and g.tside(t) == side for t in g.D.terr):
            for n in list(g.dmg[sea]):
                if g.sideof(n) == side: g.dmg[sea][n] = 0


# ───────────────────────────── 7. One turn, one war ─────────────────────────────
def collect_income(g, side):
    """§10 income, with the blockade and U-boat raids, and the difficulty bonus."""
    D = g.D; now = g.t
    for n in D.nat:
        if g.sideof(n) != side or not g.active(n): continue
        inc = g.income(n)
        if n in D.rules['blockade']['nations'] and g.controls(D.rules['blockade']['sea'], 'entente'):
            b = 0
            for step in D.rules['blockade']['pp']:
                if now >= D.T(step['from']): b = step['value']
            b = min(b, inc); inc -= b; g.front_pts['entente']['sea'] += b
        if n == D.rules['raids']['nation']:
            subs = sum(g.stack(s, 'cp', ('sub',))['sub'] for s in D.rules['raids']['seas'])
            r = subs * D.rules['raids']['ppPerSub'] * (2 if g.unrestricted is not None else 1)
            if 'convoys' in g.tech[n]: r //= 2
            r = min(r, inc); inc -= r; g.front_pts['cp']['sea'] += r
        if D.nat[n]['major'] and n != 'usa':
            inc += g.level[side]['bonusPP']
        g.treasury[n] += max(0, inc)


def side_turn(g, side):
    g.phase = 2 * g.t + (0 if side == 'cp' else 1)
    g.locked = Counter(); g.sea_battles = []; g.new_attacks = defaultdict(set)
    if side == 'cp': start_of_turn_events(g)
    if g.result: return
    ai_research(g, side)
    buys = ai_buy(g, side)
    ai_fleet(g, side)
    fra_before = g.lost_attacking['fra']
    ai_attacks(g, side)
    if side == 'entente' and g.t >= g.D.T(g.D.ev['mutinies']['from']):
        if g.lost_attacking['fra'] - fra_before >= g.D.ev['mutinies']['unitsLostAttacking']:
            start_mutiny(g)
    ai_moves(g, side)
    # §6.4 a city given up falls to the attackers still there
    for tid, att in list(g.contested.items()):
        if att != side and g.nland(tid, side) == 0 and g.nland(tid, att) > 0: capture(g, tid, att, given_up=True)
    place(g, side, buys)
    repair(g, side)
    collect_income(g, side)
    for n in list(g.D.nat):    # a minor nation with no land left is gone
        if g.active(n) and not g.D.nat[n]['major'] and not any(g.owner[t] == n for t in g.D.terr):
            g.out.add(n)
    sudden_death(g, side)


def sudden_death(g, side):
    V = g.D.rules['victory']
    if side == 'entente' and not g.result:
        c = V['cpSuddenDeath']
        if all(g.tside(t) == 'cp' for t in c['holdAll']) and any(g.tside(t) == 'cp' for t in c['plusOneOf']):
            g.result = ('cp', 'capitals')
        elif all(n in g.out for n in c['orNationsOut']):
            g.result = ('cp', 'collapse')
    if side == 'cp' and not g.result:
        c = V['ententeSuddenDeath']
        if all(g.tside(t) == 'entente' for t in c['hold']):
            g.result = ('entente', 'berlin')
    if not g.result:
        c = V['ententeSuddenDeath']
        if all(n in g.out for n in c['orNationsOut']): g.result = ('entente', 'collapse')
        c = V['cpSuddenDeath']
        if all(n in g.out for n in c['orNationsOut']): g.result = ('cp', 'collapse')


def end_of_turn(g):
    """§11: heavy losses cost morale; the deciding-front count (§12) is updated."""
    D = g.D; mr = D.rules['morale']
    for n, k in g.lost.items():
        if n in g.morale and k >= mr['heavyLosses']['units'] and g.active(n):
            g.morale[n] += mr['heavyLosses']['change']
    bleed(g)
    g.lost = Counter()
    check_morale(g)
    for tid, t in D.terr.items():
        s_now = g.tside(tid); s0 = g.sideof(g.orig[tid])
        if g.owner[tid] in g.out and s0:      # knocked out of the war: a gain for the enemy
            s_now = g.other(g.sideof(g.owner[tid]))
        if s_now and s0 and s_now != s0:
            f = t['front'] if t['front'] != 'home' else g.capture_front.get(tid, 'west')
            g.front_pts[s_now][f] += t['pp'] + 3 * t['vc'] + 1


def city_target(g):
    """§11.3: once both sides have moved, holding the city target wins at once. The last
    turn is left to the armistice."""
    V = g.D.rules['victory']
    if g.result or g.t >= len(g.D.turns) - 1 or 'cp' not in V['atOnce']: return
    if g.vcs('cp') >= V['cpWinAtLeast']: g.result = ('cp', 'cities')


def play(data, seed, openings=None, levels=None, log=False):
    g = Game(data, seed, openings, levels, log)
    g.contested_sea = set()
    for g.t in range(len(data.turns)):
        for side in data.rules['sideOrder']:
            side_turn(g, side)
            if g.result: break
        if g.result: break
        end_of_turn(g)
        sudden_death(g, 'entente')   # §11.2: nations that left on heavy losses count at once
        city_target(g)
        if g.result: break
    if not g.result:
        V = data.rules['victory']; k = g.vcs('cp')
        g.result = ('cp', 'armistice') if k >= V['cpWinAtLeast'] else \
                   ('entente', 'armistice') if k <= V['ententeWinAtMost'] else ('draw', 'armistice')
    g.end_turn = g.t
    g.final_vcs = g.vcs('cp')
    g.decider = deciding_front(g)
    return g


def deciding_front(g):
    """§12: the front where the winner gained most over the loser (captured land, a point
    per PP and 3 per victory city, every turn it was held; blockade and U-boat PP at sea).
    For a draw, the front with the biggest swing either way."""
    w = g.result[0]
    fronts = [f['id'] for f in g.D.map['fronts']]
    if w == 'draw':
        diff = {f: abs(g.front_pts['cp'][f] - g.front_pts['entente'][f]) for f in fronts}
    else:
        l = g.other(w)
        diff = {f: g.front_pts[w][f] - g.front_pts[l][f] for f in fronts}
    return max(fronts, key=lambda f: diff[f])


def tipping_front(g):
    """In a war settled by counting cities (§11.3): the front of the last victory city to
    change hands, the one that made the count what it was. None for other endings."""
    if g.result[1] not in ('cities', 'armistice') or not g.last_city: return None
    f = g.D.terr[g.last_city]['front']
    return f if f != 'home' else g.capture_front.get(g.last_city, 'west')


# ─────────────────────────── 8. Many wars and the report ───────────────────────────
def run(data, games, seed, levels=None, openings=None):
    return [play(data, seed * 100003 + i, openings, levels) for i in range(games)]


def pct(a, b): return f"{100 * a / b:.0f}%" if b else "–"


def report(data, gs):
    N = len(gs); out = []
    W = Counter(g.result[0] for g in gs)
    out.append(f"## {N} wars at Regular (seeded)\n")
    out.append("| Result | Share | Healthy range |\n|---|---|---|")
    out.append(f"| Central Powers win | {pct(W['cp'], N)} | 35–55% |")
    out.append(f"| Entente win | {pct(W['entente'], N)} | 35–55% |")
    out.append(f"| Draw (negotiated peace) | {pct(W['draw'], N)} | 10–25% |")
    how = Counter((g.result[0], g.result[1]) for g in gs)
    out.append("\n| How it ended | Wars |\n|---|---|")
    V = data.rules['victory']; hi, lo = V['cpWinAtLeast'], V['ententeWinAtMost']
    mid = f"{lo + 1}" if hi - lo == 2 else f"{lo + 1}–{hi - 1}"
    names = {('cp', 'capitals'): 'CP: Paris and another capital', ('cp', 'collapse'): 'CP: France and Russia out',
             ('cp', 'cities'): f'CP: {hi}+ cities after a full turn', ('cp', 'armistice'): f'CP: {hi}+ cities at the armistice', ('entente', 'berlin'): 'Entente: Berlin taken',
             ('entente', 'collapse'): 'Entente: Austria-Hungary and the Ottomans out',
             ('entente', 'armistice'): f'Entente: {lo} or fewer cities at the armistice', ('draw', 'armistice'): f'Draw: {mid} cities'}
    for k, v in names.items(): out.append(f"| {v} | {pct(how[k], N)} |")
    avg_t = sum(g.end_turn + 1 for g in gs) / N
    out.append(f"\nAverage length: {avg_t:.1f} of {len(data.turns)} turns. "
               f"Wars that went the distance: {pct(sum(1 for g in gs if g.result[1] == 'armistice'), N)}.")
    vc = Counter(g.final_vcs for g in gs if g.result[1] == 'armistice')
    out.append("\nVictory cities held by the Central Powers at the armistice: " +
               ", ".join(f"{k}: {pct(vc[k], N)}" for k in sorted(vc)))
    # Variety: openings.
    out.append("\n| Opening | Used in | Wins for its side | Draws | Healthy |\n|---|---|---|---|---|")
    for side in ('cp', 'entente'):
        for op in data.ai['openings'][side]:
            sub = [g for g in gs if g.opening[side]['id'] == op['id']]
            w = sum(1 for g in sub if g.result[0] == side); d = sum(1 for g in sub if g.result[0] == 'draw')
            ok = 'yes' if sub and w / len(sub) <= 0.60 else 'NO'
            out.append(f"| {op['name']} ({side}) | {len(sub)} | {pct(w, len(sub))} | {pct(d, len(sub))} | ≤60%: {ok} |")
    # Variety: deciding fronts.
    dec = Counter(g.decider for g in gs)
    out.append("\n| Deciding front | Share of wars |\n|---|---|")
    for f in data.map['fronts']: out.append(f"| {f['name']} | {pct(dec[f['id']], N)} |")
    tips = Counter(tipping_front(g) for g in gs)
    counted = N - tips[None]
    out.append(f"\nWars settled by counting cities: {pct(counted, N)}. The last city to change hands in them was on:")
    out.append("\n| Front of the tipping city | Share of all wars |\n|---|---|")
    for f in data.map['fronts']:
        if f['id'] != 'sea': out.append(f"| {f['name']} | {pct(tips[f['id']], N)} |")
    k10 = sum(1 for f in data.map['fronts'] if dec[f['id']] >= 0.10 * N)
    out.append(f"\nFronts deciding at least 10% of wars: **{k10}** (healthy: 3 or more).")
    # Events.
    ev = [('Belgium invaded (Schlieffen through Belgium)', lambda g: getattr(g, 'schlieffen', '') == 'belgium'),
          ('Ottoman Empire joins', lambda g: 'ottoman-joins' in g.fired),
          ('Austria offers the Trentino', lambda g: 'trentino' in g.fired),
          ('Italy joins (by Summer 1915)', lambda g: g.fired.get('italy-joins', 99) <= data.T('1915-summer')),
          ('Italy joins (at all)', lambda g: 'italy-joins' in g.fired),
          ('Bulgaria joins', lambda g: 'bulgaria-joins' in g.fired),
          ('Salonika opens', lambda g: 'salonika' in g.fired),
          ('Gallipoli landing', lambda g: 'landing-constantinople' in g.fired),
          ('Constantinople taken by the Entente', lambda g: g.owner['constantinople'] != 'ott' or 'collapse-ott' in g.fired),
          ('Romania joins the Entente', lambda g: 'romania-entente' in g.fired),
          ('Romania joins the Central Powers', lambda g: 'romania-cp' in g.fired),
          ('Unrestricted U-boats', lambda g: 'unrestricted' in g.fired),
          ('US enters before 1918 (healthy 40–80%)', lambda g: g.fired.get('usa-joins', 99) < data.T('1918-spring')),
          ('US enters at all', lambda g: 'usa-joins' in g.fired),
          ('Russian revolution, February (healthy 40–80%)', lambda g: 'revolution-february' in g.fired),
          ('Russia leaves the war (October revolution or morale 0)', lambda g: 'revolution-october' in g.fired or 'collapse-rus' in g.fired),
          ("The Kaiser's battle", lambda g: 'kaisers-battle' in g.fired),
          ('French mutinies', lambda g: 'mutinies' in g.fired),
          ('High Seas Fleet sorties (a Jutland)', lambda g: 'jutland' in g.fired),
          ('Austria-Hungary collapses', lambda g: 'collapse-aut' in g.fired),
          ('Ottoman Empire collapses', lambda g: 'collapse-ott' in g.fired),
          ('France collapses', lambda g: 'collapse-fra' in g.fired),
          ('Italy collapses', lambda g: 'collapse-ita' in g.fired),
          ('Britain develops tanks', lambda g: 'tech-gbr-tanks' in g.fired),
          ('Germany gets stormtroopers', lambda g: 'tech-ger-stormtroopers' in g.fired)]
    out.append("\n| Event | How often it fired |\n|---|---|")
    for name, f in ev: out.append(f"| {name} | {pct(sum(1 for g in gs if f(g)), N)} |")
    # Ownership of the cities at the end.
    out.append("\n| Victory city | Held by the Central Powers at the end |\n|---|---|")
    for c in data.cities:
        out.append(f"| {data.terr[c].get('vcName') or data.terr[c]['name']} | {pct(sum(1 for g in gs if g.tside(c) == 'cp'), N)} |")
    return "\n".join(out)


def checks(data, gs):
    """The §11 healthy ranges, as pass/fail lines."""
    N = len(gs); W = Counter(g.result[0] for g in gs)
    res = []
    def chk(name, v, lo, hi): res.append((name, v, lo <= v <= hi, f"{lo:.0%}–{hi:.0%}"))
    chk('CP wins', W['cp'] / N, .35, .55); chk('Entente wins', W['entente'] / N, .35, .55)
    chk('Draws', W['draw'] / N, .10, .25)
    for side in ('cp', 'entente'):
        for op in data.ai['openings'][side]:
            sub = [g for g in gs if g.opening[side]['id'] == op['id']]
            chk(f"opening {op['id']} wins", sum(1 for g in sub if g.result[0] == side) / max(1, len(sub)), 0, .60)
    dec = Counter(g.decider for g in gs)
    k10 = sum(1 for f in data.map['fronts'] if dec[f['id']] >= 0.10 * N)
    res.append(('fronts deciding ≥10%', k10, k10 >= 3, '≥3'))
    chk('Russian revolution', sum(1 for g in gs if 'revolution-february' in g.fired) / N, .40, .80)
    chk('US before 1918', sum(1 for g in gs if g.fired.get('usa-joins', 99) < data.T('1918-spring')) / N, .40, .80)
    return res


def trench_table(seeds=20000):
    """§6.3: attacks on 4 dug-in infantry, by the dice alone (one round a turn)."""
    cost = {u: v['cost'] for u, v in Data().utype.items()}
    rng = random.Random(1)
    rows = [('6 infantry + 2 artillery (26 PP)', {'inf': 6, 'art': 2}, {}),
            ('8 infantry, no artillery (24 PP)', {'inf': 8}, {}),
            ('4 infantry + 2 artillery + 2 tanks (36 PP)', {'inf': 4, 'art': 2, 'tank': 2}, {}),
            ('6 infantry + 2 artillery, with gas', {'inf': 6, 'art': 2}, {'gas': True}),
            ('6 infantry + 2 cavalry (24 PP)', {'inf': 6, 'cav': 2}, {})]
    out = ["| Attack against 4 dug-in infantry | Taken in 1 turn | Taken within 3 turns | Attacker lost (3 turns) | Defender lost (3 turns) |",
           "|---|---|---|---|---|"]
    for name, att0, extra in rows:
        c1 = c3 = 0; al = dl = 0
        for _ in range(seeds):
            a = Counter(att0); d = Counter({'inf': 4})
            for r in range(3):
                A, D = profile(a, d, dict(extra, dug=True))
                ha = sum(1 for _, c, p in A for _ in range(int(c)) if rng.random() < p)
                hd = sum(1 for _, c, p in D for _ in range(int(c)) if rng.random() < p)
                for u in loss_order(A, cost):
                    while hd and a[u]: a[u] -= 1; hd -= 1; al += 1
                k = min(ha, d['inf']); d['inf'] -= k; dl += k
                if d['inf'] == 0 and sum(a.values()):
                    if r == 0: c1 += 1
                    c3 += 1; break
                if not sum(a.values()): break
        out.append(f"| {name} | {pct(c1, seeds)} | {pct(c3, seeds)} | {al / seeds:.1f} | {dl / seeds:.1f} |")
    return "\n".join(out)


# The numbers the engine's par check (tools/gw-par.mjs) compares, as shares of wars.
# The same list is in tools/gw-par.mjs; keep the two in step.
PAR_METRICS = [
    ('Central Powers win', lambda g, D: g.result[0] == 'cp'),
    ('Entente win', lambda g, D: g.result[0] == 'entente'),
    ('Draw', lambda g, D: g.result[0] == 'draw'),
    ('CP: Paris and another capital', lambda g, D: g.result == ('cp', 'capitals')),
    ('CP: France and Russia out', lambda g, D: g.result == ('cp', 'collapse')),
    ('CP: cities after a full turn', lambda g, D: g.result == ('cp', 'cities')),
    ('CP: cities at the armistice', lambda g, D: g.result == ('cp', 'armistice')),
    ('Entente: Berlin taken', lambda g, D: g.result == ('entente', 'berlin')),
    ('Entente: Austria-Hungary and the Ottomans out', lambda g, D: g.result == ('entente', 'collapse')),
    ('Entente: cities at the armistice', lambda g, D: g.result == ('entente', 'armistice')),
    ('Wars that went the distance', lambda g, D: g.result[1] == 'armistice'),
    ('Belgium invaded', lambda g, D: getattr(g, 'schlieffen', '') == 'belgium'),
    ('Austria offers the Trentino', lambda g, D: 'trentino' in g.fired),
    ('Italy joins', lambda g, D: 'italy-joins' in g.fired),
    ('Bulgaria joins', lambda g, D: 'bulgaria-joins' in g.fired),
    ('Salonika opens', lambda g, D: 'salonika' in g.fired),
    ('Gallipoli landing', lambda g, D: 'landing-constantinople' in g.fired),
    ('Romania joins the Entente', lambda g, D: 'romania-entente' in g.fired),
    ('Romania joins the Central Powers', lambda g, D: 'romania-cp' in g.fired),
    ('Unrestricted U-boats', lambda g, D: 'unrestricted' in g.fired),
    ('US enters before 1918', lambda g, D: g.fired.get('usa-joins', 99) < D.T('1918-spring')),
    ('Russian revolution (February)', lambda g, D: 'revolution-february' in g.fired),
    ('Russia leaves the war', lambda g, D: 'revolution-october' in g.fired or 'collapse-rus' in g.fired),
    ("The Kaiser's battle", lambda g, D: 'kaisers-battle' in g.fired),
    ('French mutinies', lambda g, D: 'mutinies' in g.fired),
    ('Italy collapses', lambda g, D: 'collapse-ita' in g.fired),
    ('High Seas Fleet sorties', lambda g, D: 'jutland' in g.fired),
    ('Austria-Hungary collapses', lambda g, D: 'collapse-aut' in g.fired),
    ('Ottoman Empire collapses', lambda g, D: 'collapse-ott' in g.fired),
    ('France collapses', lambda g, D: 'collapse-fra' in g.fired),
    ('Britain develops tanks', lambda g, D: 'tech-gbr-tanks' in g.fired),
    ('Germany gets stormtroopers', lambda g, D: 'tech-ger-stormtroopers' in g.fired),
]


_PAR_DATA = None


def _par_one(game_seed):
    """One war's par numbers (run in a worker process)."""
    global _PAR_DATA
    if _PAR_DATA is None: _PAR_DATA = Data()
    g = play(_PAR_DATA, game_seed)
    return g.end_turn + 1, [1 if f(g, _PAR_DATA) else 0 for _, f in PAR_METRICS]


def _winner(job):
    """Who won one war at the given levels (run in a worker process)."""
    global _PAR_DATA
    if _PAR_DATA is None: _PAR_DATA = Data()
    return play(_PAR_DATA, job[0], levels=job[1]).result[0]


def par_json(games, seed, jobs=1):
    """The par metrics as JSON (for tools/gw-par.mjs), on 'jobs' processor cores.
    The wars are the same ones run() plays."""
    seeds = [seed * 100003 + i for i in range(games)]
    if jobs > 1:
        with multiprocessing.Pool(jobs) as pool: res = pool.map(_par_one, seeds, chunksize=20)
    else:
        res = [_par_one(x) for x in seeds]
    N = len(res)
    out = {'games': N, 'turns': sum(r[0] for r in res) / N,
           'metrics': {name: sum(r[1][i] for r in res) / N for i, (name, _) in enumerate(PAR_METRICS)}}
    return json.dumps(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--games', type=int, default=1000)
    ap.add_argument('--seed', type=int, default=1)
    ap.add_argument('--levels', action='store_true', help='difficulty levels table')
    ap.add_argument('--trenches', action='store_true', help='the §6.3 dice table')
    ap.add_argument('--one', type=int, help='print the story of one war')
    ap.add_argument('--json', action='store_true', help='the par metrics as JSON (tools/gw-par.mjs)')
    ap.add_argument('--jobs', type=int, default=1, help='processor cores for --json and --levels')
    a = ap.parse_args()
    data = Data()
    if a.json:
        print(par_json(a.games, a.seed, a.jobs)); return
    if a.trenches:
        print(trench_table()); return
    if a.one is not None:
        g = play(data, a.seed * 100003 + a.one, log=True)
        print(f"Openings: CP {g.opening['cp']['id']}, Entente {g.opening['entente']['id']}")
        print("\n".join(g.story)); print(g.result, 'CP cities', g.final_vcs, 'front', g.decider)
        print('morale', g.morale, 'treasury', g.treasury); return
    if a.levels:
        print("| Computer plays | Level | Computer wins | Draws | Computer loses |\n|---|---|---|---|---|")
        for side in ('cp', 'entente'):
            for lv in data.ai['levels']:
                jobs = [(a.seed * 100003 + i, {side: lv['id']}) for i in range(a.games)]
                with multiprocessing.Pool(a.jobs) as pool: gs = pool.map(_winner, jobs, chunksize=10)
                W = Counter(gs); o = 'entente' if side == 'cp' else 'cp'
                print(f"| {'Central Powers' if side == 'cp' else 'Entente'} | {lv['name']} | {pct(W[side], len(gs))} | {pct(W['draw'], len(gs))} | {pct(W[o], len(gs))} |")
        return
    gs = run(data, a.games, a.seed)
    print(report(data, gs))
    print("\n## Healthy ranges (docs/V3-DESIGN.md §11)\n")
    print("| Check | Result | Range | Pass |\n|---|---|---|---|")
    for name, v, ok, rng_ in checks(data, gs):
        vs = f"{v:.0%}" if isinstance(v, float) else str(v)
        print(f"| {name} | {vs} | {rng_} | {'yes' if ok else '**NO**'} |")


if __name__ == '__main__':
    main()
