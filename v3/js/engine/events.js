// events.js — the events of RULES-V3 §9, checked at the start of each turn before the
// Central Powers move. Each event in data/v3/events.json has a 'kind'; the handler
// for that kind runs it. A handler that needs a choice (the Schlieffen plan, Italy,
// unrestricted U-boats) returns NEED_CHOICE until it is given one; turn.js waits for the
// player (or asks the computer).
import { sideOf, active, tside, vcs, inWindow, note, rand } from './state.js';
import { T } from './data.js';
import { baseIncome } from './income.js';
import { removeNation, checkMorale } from './victory.js';
import { appoint, generalOf } from './generals.js';

export const NEED_CHOICE = 'need-choice';

// A nation joins the war (§9): it gets one turn's income at once, and its land is
// newly held (fortresses stay dug in).
export function join(s, D, n, side) {
  s.sides[n] = side;
  s.atWar[n] = true;
  s.treasury[n] = (s.treasury[n] || 0) + baseIncome(s, D, n);
  for (const t of D.terrIds) {
    if (s.owner[t] === n) s.held[t] = D.terr[t].fortress ? s.phaseNo - 2 : s.phaseNo;
  }
  note(s, D, `${D.nat[n].name} joins the war.`);
}

// Is a choice event waiting at this point? Each returns the chooser nation or null.
// handlers: (s, D, e, answer) → undefined, or NEED_CHOICE when it has to ask.
const HANDLERS = {
  // The Schlieffen choice (Germany, August 1914).
  schlieffen(s, D, e, answer) {
    if (!inWindow(s, D, e) || e.id in s.fired) return;
    if (answer === undefined) return NEED_CHOICE;
    const opt = e.options.find((o) => o.id === answer);
    s.fired[e.id] = s.t;
    s.schlieffen = opt.id;
    for (const n of opt.joins || []) join(s, D, n, 'entente');
    for (const [n, when] of Object.entries(opt.atWarFrom || {})) s.warFrom[n] = T(D, when);
    for (const n of opt.neutralForever || []) s.neutralForever[n] = true;
  },

  // A nation joins at a set time (the Ottomans, Greece, the United States). The US
  // also joins at the turn unrestricted U-boat war set (s.joinAt).
  join(s, D, e) {
    const n = e.nation;
    if (s.atWar[n]) return;
    const due = inWindow(s, D, e) || (s.joinAt[n] !== undefined && s.t >= s.joinAt[n]);
    if (!due) return;
    join(s, D, n, e.side);
    delete s.openTo[n];
    s.fired[e.id] = s.t;
  },

  // Italy chooses (Austria may offer the Trentino), at the turn drawn at the start.
  italy(s, D, e, answer) {
    const n = e.nation;
    if (s.t !== s.italyTurn || s.atWar[n]) return;
    if (!s.trentinoDone) {
      if (answer === undefined) return NEED_CHOICE;
      if (answer === e.options[0].id) {          // offer the Trentino
        const opt = e.options[0];
        s.trentinoDone = true;
        s.ppmod[e.chooser] = (s.ppmod[e.chooser] || 0) + opt.ppPerTurn;
        s.fired.trentino = s.t;
        if (rand(s) < opt.delayChance) {
          s.italyTurn = s.t + opt.delayTurns;
          note(s, D, `${D.nat[n].name} stays out of the war for a year.`);
        }
      }
    }
    if (s.t === s.italyTurn) {
      join(s, D, n, e.side);
      s.fired[e.id] = s.t;
    }
  },

  // Salonika: a neutral is opened to one side's pieces once another nation is at war.
  'open-neutral'(s, D, e) {
    if (s.t < T(D, e.from) || !active(s, e.needsAtWar) || s.atWar[e.nation] || e.id in s.fired) return;
    s.openTo[e.nation] = e.openTo;
    s.fired[e.id] = s.t;
  },

  // Bulgaria joins if its side holds the named territories; otherwise it asks again.
  'join-if'(s, D, e) {
    if (s.t < T(D, e.from) || s.atWar[e.nation]) return;
    if (e.needsHeldBy.territories.every((t) => tside(s, t) === e.needsHeldBy.side)) {
      join(s, D, e.nation, e.side);
      s.fired[e.id] = s.t;
    }
  },

  // Gallipoli only opens landings at its target (moves.js reads it).
  gallipoli() {},

  // Romania joins the side that looks stronger.
  'join-stronger'(s, D, e) {
    if (!inWindow(s, D, e) || s.atWar[e.nation]) return;
    const side = vcs(s, D, 'cp') >= e.cpIfVcAtLeast ? 'cp' : 'entente';
    join(s, D, e.nation, side);
    s.fired[e.id] = s.t;
    s.fired[e.id.replace('-joins', '') + '-' + side] = s.t;
  },

  // Unrestricted U-boat war (Germany's choice, every turn until chosen).
  unrestricted(s, D, e, answer) {
    if (s.unrestricted !== null || s.t < T(D, e.from) || !active(s, e.chooser)) return;
    if (answer === undefined) return NEED_CHOICE;
    const yes = e.options[0];
    if (answer !== yes.id) return;
    s.unrestricted = s.t;
    s.fired[e.id] = s.t;
    // the nation this choice brings in (nations.json: "joins": "unrestricted")
    for (const n of D.natIds) if (D.nat[n].joins === e.id) s.joinAt[n] = s.t + yes.usaJoinsAfter;
  },

  // The Russian revolution (February, then October two turns later).
  revolution(s, D, e) {
    const n = e.nation;
    if (s.t < T(D, e.from) || s.out[n]) return;
    const tr = e.trigger;
    const held = tr.of.filter((t) => s.owner[t] === n && !(t in s.contested)).length;
    const hit = held <= tr.holdsAtMost || baseIncome(s, D, n, true) < tr.incomeBelow;
    if (s.revStage === 0 && hit) {
      s.revStage = 1;
      s.revTurn = s.t;
      s.ppmod[n] = (s.ppmod[n] || 0) + e.february.ppPerTurn;
      s.fired['revolution-february'] = s.t;
      note(s, D, e.february.text);
    } else if (s.revStage === 1 && s.t >= s.revTurn + e.october.afterTurns && hit) {
      s.revStage = 2;
      s.fired['revolution-october'] = s.t;
      note(s, D, e.october.text);
      removeNation(s, D, n, e.october.cede);
    }
  },

  // French mutinies are checked after the battles (turn.js), not here.
  mutiny() {},

  // The Kaiser's battle: if Russia is out, Germany gets PP and free stormtroopers.
  'kaisers-battle'(s, D, e) {
    if (!inWindow(s, D, e) || !s.out[e.needsOut] || !active(s, e.nation) || e.id in s.fired) return;
    s.treasury[e.nation] += e.pp;
    s.kaiser = true;
    s.fired[e.id] = s.t;
  },

  // §13 a nation's first general takes over by himself, once it is in the war.
  'first-general'(s, D, e) {
    if (s.t < T(D, e.from) || !active(s, e.nation) || generalOf(s, D, e.nation)) return;
    appoint(s, D, e.general);
  },

  // §13 a telegram offers a new general: appoint him, or keep the man you have. An
  // offer of only the man already in command isn't sent.
  'general-offer'(s, D, e, answer) {
    if (!inWindow(s, D, e) || !active(s, e.nation) || e.id in s.fired) return;
    if (e.options.every((o) => o.id === 'keep' || o.id === (s.general || {})[e.nation])) return;
    if (answer === undefined) return NEED_CHOICE;
    s.fired[e.id] = s.t;
    if (answer !== 'keep') appoint(s, D, answer);
  },
};

// The nation that must answer an event's choice.
export function chooserOf(e) { return e.chooser; }

// Run the events from s.eventCursor on. 'decide(s, e)' answers a choice for a
// computer side; for a human side the events stop and s.pendingChoice is set.
// Returns true when all the events have run.
export function runEvents(s, D, decide) {
  while (s.eventCursor < D.events.length) {
    const e = D.events[s.eventCursor];
    const h = HANDLERS[e.kind];
    if (!h) throw new Error('no handler for event kind ' + e.kind);
    if (h(s, D, e) === NEED_CHOICE) {
      const side = sideOf(s, e.chooser);
      if (s.control[side] === 'computer') h(s, D, e, decide(s, D, e));
      else {
        s.pendingChoice = { event: e.id, chooser: e.chooser, options: e.options.map((o) => o.id) };
        s.step = 'events';
        return false;
      }
    }
    s.eventCursor++;
  }
  weariness(s, D);
  return true;
}

// Give the answer to the waiting choice, and carry on with the events.
export function answerChoice(s, D, optionId, decide) {
  const pc = s.pendingChoice;
  if (!pc) throw new Error('No choice is waiting.');
  if (!pc.options.includes(optionId)) throw new Error('That is not one of the choices.');
  const e = D.ev[pc.event];
  s.pendingChoice = null;
  HANDLERS[e.kind](s, D, e, optionId);
  s.eventCursor++;
  return runEvents(s, D, decide);
}

// §11.1 −1 morale every turn from Autumn 1917, then the morale check.
function weariness(s, D) {
  const mr = D.rules.morale;
  if (s.t >= T(D, mr.wearinessFrom)) {
    for (const n of Object.keys(s.morale)) if (active(s, n)) s.morale[n] += mr.wearinessPerTurn;
  }
  checkMorale(s, D);
}
