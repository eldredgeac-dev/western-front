// notes.js — FIELD NOTES for the playtest (milestone G5c, for Gate D).
//   While you play, the pencil button jots down a line ("the odds sheet is confusing").
//   Each note is tagged with the version, your side, the computer's level, the turn and
//   the step, so it still makes sense later. The list of notes makes two things:
//     - the "Copy for Claude" text: one Markdown block to paste into Claude Code;
//     - the bug bundle: one .json file with the notes, the war and the version. The
//       start screen's "Import a saved war" opens it, so a bug can be played again.
// The notes are kept on this phone in localStorage (NOTES_KEY), apart from the save, so
// they survive starting a new war. The classic game's notes have their own key.
//
// Everything here is plain functions; the screen (v3/js/ui/notes.js) does the tapping.
import * as E from './engine/engine.js';
import * as P from './play.js';
import { saveText, BUNDLE_KIND } from './save.js';

export const NOTES_KEY = 'wf-v3-notes';

// ---------------------------------------------------------------- storage

// The notes on this phone, oldest first. Anything broken reads as no notes.
export function readNotes(store) {
  try {
    const list = JSON.parse((store && store.getItem(NOTES_KEY)) || '[]');
    return Array.isArray(list) ? list.filter((n) => n && typeof n.text === 'string' && Number.isInteger(n.id)) : [];
  } catch (err) {
    return [];
  }
}

// Keep the notes. Returns true if it worked (storage can be full or blocked).
export function writeNotes(store, notes) {
  try {
    if (!store) return false;
    store.setItem(NOTES_KEY, JSON.stringify(notes));
    return true;
  } catch (err) {
    return false;
  }
}

// ---------------------------------------------------------------- tags

// Who the player is: "Central Powers", "Entente" or "Both sides".
export function playerName(s, D) {
  const humans = Object.keys(s.control).filter((side) => s.control[side] === 'human');
  return humans.length === 1 ? P.sideName(D, humans[0]) : 'Both sides';
}

// How well the computer plays ("Regular"), or '' when there is no computer.
export function levelName(s, D) {
  const machine = Object.keys(s.control).find((side) => s.control[side] === 'computer');
  const level = machine && D.ai.levels.find((l) => l.id === s.levels[machine]);
  return level ? level.name : '';
}

// The step in words: "Attack", or "The war is over".
function stepName(s) {
  return s.result ? 'The war is over' : P.STEP_SHORT[s.step] || '';
}

// The tag a new note gets: where you were in the war when you wrote it.
export function noteTag(s, D, version) {
  if (!s) return { version, side: '', level: '', turn: '', step: '' };
  return { version, side: playerName(s, D), level: levelName(s, D), turn: P.turnName(s, D), step: stepName(s) };
}

// "Spring 1915 · Attack", or "Start screen" for a note written outside a war.
export function noteWhen(note) {
  return [note.turn, note.step].filter(Boolean).join(' · ') || 'Start screen';
}

// "Central Powers, Regular level" (or "Both sides", or nothing outside a war).
export function noteWho(note) {
  return note.level ? `${note.side}, ${note.level} level` : note.side || '';
}

// ---------------------------------------------------------------- add, edit, delete
// Each returns a NEW list; the old one is unchanged.

// Add a note. Blank text adds nothing. at: when it was written (an ISO date string).
export function addNote(notes, text, tag, at) {
  const clean = String(text || '').trim();
  if (!clean) return notes;
  const id = notes.reduce((max, n) => Math.max(max, n.id), 0) + 1;
  return [...notes, { id, text: clean, ...tag, at }];
}

// Change a note's text (its tag stays). Blank text changes nothing: Delete deletes.
export function editNote(notes, id, text) {
  const clean = String(text || '').trim();
  return clean ? notes.map((n) => (n.id === id ? { ...n, text: clean } : n)) : notes;
}

export function deleteNote(notes, id) {
  return notes.filter((n) => n.id !== id);
}

// ---------------------------------------------------------------- the war in short

// How many pieces a side has on the map.
function pieces(s, side) {
  let total = 0;
  for (const loc of Object.keys(s.units)) {
    for (const k of Object.values(E.stack(s, loc, side))) total += k;
  }
  return total;
}

// The war as it stands, as Markdown lines.
function warLines(s, D) {
  const major = D.natIds.filter((n) => s.morale[n] !== undefined && s.atWar[n] && !s.out[n]);
  const out = D.natIds.filter((n) => s.out[n]).map((n) => D.nat[n].name);
  const name = (n) => D.nat[n].name;
  const sides = D.rules.sideOrder;
  const lostBy = (side) => D.natIds.filter((n) => s.sides[n] === side).reduce((a, n) => a + (s.lostTotal[n] || 0), 0);
  const lines = [
    `- **Game:** ${noteWho(noteTag(s, D))} (seed ${s.seed})`,
    `- **Now:** ${P.turnName(s, D)} (turn ${s.t + 1} of ${D.turns.length}), ${s.result ? 'the war is over' : `${P.sideName(D, s.side)} · ${stepName(s)}`}`,
  ];
  if (s.result) {
    const r = P.resultWords(s, D);
    lines.push(`- **Result:** ${r.title}. ${r.why}`);
  }
  lines.push(`- **${E.scoreLine(s, D).replace(':', ':**')}`);
  lines.push(`- **Morale (of 10):** ${major.map((n) => `${name(n)} ${s.morale[n]}`).join(' · ')}`);
  if (out.length) lines.push(`- **Out of the war:** ${out.join(', ')}`);
  lines.push(`- **Money:** ${major.map((n) => `${name(n)} ${s.treasury[n]} PP, income ${E.incomeLine(s, D, n).total}`).join(' · ')}`);
  lines.push(`- **Pieces:** ${sides.map((side) => `${P.sideName(D, side)} ${pieces(s, side)} (lost so far ${lostBy(side)})`).join(' · ')}`);
  return lines;
}

// ---------------------------------------------------------------- Copy for Claude

// One Markdown block: the version, the settings, the war now, and every note with where
// it was written. extra: { version, settings } (settings: { sound, wind })
export function claudeText(notes, s, D, { version, settings = {} } = {}) {
  const lines = ['## The Great War (V3) field notes', '', `- **Version:** ${version}`,
    `- **Settings:** sound ${settings.sound === false ? 'off' : 'on'} · background sound ${settings.wind ? 'on' : 'off'}`];
  lines.push(...(s ? warLines(s, D) : ['- **Now:** no war in progress']));
  lines.push('', `### Notes (${notes.length})`, '');
  if (!notes.length) lines.push('No notes yet.');
  notes.forEach((n, i) => {
    const who = [noteWho(n), n.version && `version ${n.version}`].filter(Boolean).join(', ');
    lines.push(`${i + 1}. **${noteWhen(n)}**${who ? ` (${who})` : ''}: ${n.text.replace(/\s*\n\s*/g, ' / ')}`);
  });
  return lines.join('\n');
}

// ---------------------------------------------------------------- the bug bundle

// One object for a .json file: the notes, the war and the version, plus the
// Copy-for-Claude text and the phone's screen. ui: the screen's own notes for the save.
//   extra — { version, settings, device: { userAgent, width, height }, now, ui }
export function bugBundle(notes, s, D, { version, settings = {}, device = null, now = '', ui = {} } = {}) {
  return {
    kind: BUNDLE_KIND, version, createdAt: now, settings, device,
    summary: claudeText(notes, s, D, { version, settings }),
    notes,
    save: s ? JSON.parse(saveText(s, ui)) : null,
  };
}

// The bug bundle's file name: great-war-bug-spring-1915.json
export function bundleName(s, D) {
  return `great-war-bug-${s ? P.turnName(s, D).toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'no-war'}.json`;
}
