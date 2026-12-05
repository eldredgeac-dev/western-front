// notes.js — FIELD NOTES for the playtest (docs/V2-PLAN.md §3.1).
//   While you play, ☰ → Field note jots down a line ("the budget page is confusing").
//   Each note is tagged with the version, your side, the difficulty, the month and
//   the phase, so it still makes sense later.
//   ☰ → Field notes lists them, and makes:
//     - the "Copy for Claude" text: one Markdown block to paste to Claude Code;
//     - the bug bundle: one .json file with the notes, the save and the version.
//
// The notes are kept on this phone in localStorage (NOTES_KEY), apart from the save,
// so they survive starting a new war. Storage can throw (full, or blocked), so every
// call is wrapped in try/catch, as in js/storage.js.
//
// Everything here is plain functions: the screen (js/ui/notes.js) does the tapping.

import { currentMonth, monthLabel } from './engine/state.js';
import { phaseOf } from './engine/turn.js';
import { armisticeScore } from './engine/systems/will.js';
import { playPace, paceText } from './engine/timer.js';
import { saveFile } from './storage.js';

// The localStorage key the notes are kept under.
export const NOTES_KEY = 'western-front-notes';
// What a bug bundle file says it is.
export const BUNDLE_KIND = 'western-front-bug-bundle';

// ---------------------------------------------------------------- storage
// The notes on this phone (a list, oldest first). Never throws: anything broken
// reads as no notes.
export function readNotes(store) {
  try {
    const list = JSON.parse((store && store.getItem(NOTES_KEY)) || '[]');
    return Array.isArray(list) ? list.filter((n) => n && typeof n.text === 'string' && Number.isInteger(n.id)) : [];
  } catch (err) {
    return [];
  }
}

// Keep the notes. Returns true if it worked.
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
// The side you play, in words: "Entente", "Germany" or "Two players".
export function sideName(state, data) {
  const humans = Object.entries((state && state.controllers) || {}).filter(([, who]) => who === 'human').map(([side]) => side);
  if (humans.length !== 1) return 'Two players';
  const side = data.nations.sides.find((s) => s.id === humans[0]);
  return side ? side.name : humans[0];
}

// The difficulty in words ("Regular"). Two players have no difficulty.
export function levelName(state, data) {
  if (sideName(state, data) === 'Two players') return '—';
  const level = ((data.ai && data.ai.levels) || []).find((l) => l.id === state.level);
  return level ? level.name : String(state.level || '');
}

// The phase in words, as the top bar says it ("Entente turn"), or "The war is over".
export function phaseName(state, data) {
  if (state.over) return 'The war is over';
  const phase = phaseOf(state, data);
  return phase ? (phase.ordersName || phase.name) : '';
}

// The tag a new note gets: where you were in the war when you wrote it.
export function noteTag(state, data, version) {
  if (!state) return { version, side: '', level: '', month: '', phase: '' };
  return {
    version,
    side: sideName(state, data),
    level: levelName(state, data),
    month: currentMonth(state),            // "1916-02" (shown as "February 1916")
    phase: phaseName(state, data),
  };
}

// ---------------------------------------------------------------- add, edit, delete
// Each returns a NEW list; the old one is unchanged.

// Add a note. Blank text adds nothing.
//   at — when it was written (an ISO date string, from the screen)
export function addNote(notes, text, tag, at) {
  const clean = String(text || '').trim();
  if (!clean) return notes;
  const id = notes.reduce((max, n) => Math.max(max, n.id), 0) + 1;
  return [...notes, { id, text: clean, ...tag, at }];
}

// Change a note's text (its tag stays). Blank text deletes it.
export function editNote(notes, id, text) {
  const clean = String(text || '').trim();
  if (!clean) return deleteNote(notes, id);
  return notes.map((n) => (n.id === id ? { ...n, text: clean } : n));
}

// Remove a note.
export function deleteNote(notes, id) {
  return notes.filter((n) => n.id !== id);
}

// "February 1916 · German attack" for a note.
export function noteWhen(note) {
  const month = /^\d{4}-\d{2}$/.test(note.month || '') ? monthLabel(note.month) : '';
  return [month, note.phase].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------- the game summary
// A short summary of the war on the phone now, for Claude:
//   → { month, turn, turns, phase, over, result, will: [{ name, will }], score,
//       units: [{ side, pieces, steps }], pace }
export function gameSummary(state, data) {
  if (!state) return null;
  const nations = data.nations.nations;
  const sideOf = (nationId) => (nations.find((n) => n.id === nationId) || {}).side;
  const units = data.nations.sides.map((side) => {
    const own = (state.units || []).filter((u) => sideOf(u.nation) === side.id);
    return { side: side.name, pieces: own.length, steps: own.reduce((sum, u) => sum + u.steps, 0) };
  });
  return {
    month: monthLabel(currentMonth(state)),
    turn: state.turn,
    turns: state.turns || 48,
    phase: phaseName(state, data),
    over: Boolean(state.over),
    result: state.over ? ((state.result || {}).reason || 'The war is over.') : null,
    will: nations.filter((n) => state.will && state.will[n.id] !== undefined).map((n) => ({ name: n.name, will: state.will[n.id] })),
    score: data.victory ? Math.round(armisticeScore(state, data) * 10) / 10 : null,
    units,
    pace: playPace(state),
  };
}

// The Armistice Score in words: "+4.5 (Germany ahead)".
function scoreWords(score) {
  if (score === null) return 'not known';
  if (score === 0) return '0 (level)';
  return `${score > 0 ? '+' : ''}${score} (${score > 0 ? 'Germany' : 'the Entente'} ahead)`;
}

// The settings on this phone in words: "fast mode off · sound on · auto budget on".
function settingsWords(state, settings = {}) {
  const humans = Object.entries((state && state.controllers) || {}).filter(([, who]) => who === 'human').map(([side]) => side);
  const auto = state ? humans.every((side) => (state.autoAllocate || {})[side]) : null;
  const parts = [
    `fast mode ${settings.fast ? 'on' : 'off'}`,
    `sound ${settings.sound === false ? 'off' : 'on'}`,
    `background sound ${settings.wind ? 'on' : 'off'}`,
  ];
  if (auto !== null) parts.push(`auto budget ${auto ? 'on' : 'off'}`);
  return parts.join(' · ');
}

// ---------------------------------------------------------------- Copy for Claude
// One Markdown block: the version, the settings, every note with its month, and a
// short summary of the war now (month, Will per nation, Armistice Score, units per side,
// minutes per month).
//   extra — { version, settings } (settings: the ☰ switches kept on the phone)
export function claudeText(notes, state, data, { version, settings } = {}) {
  const lines = ['## Western Front field notes', ''];
  lines.push(`- **Version:** ${version}`);
  if (state) lines.push(`- **Game:** ${sideName(state, data)}, ${levelName(state, data)}`);
  lines.push(`- **Settings:** ${settingsWords(state, settings)}`);
  const g = gameSummary(state, data);
  if (g) {
    lines.push(`- **Now:** ${g.month} (month ${g.turn} of ${g.turns}), ${g.phase}`);
    if (g.result) lines.push(`- **Result:** ${g.result}`);
    lines.push(`- **Will:** ${g.will.map((w) => `${w.name} ${w.will}`).join(' · ')}`);
    lines.push(`- **Armistice Score:** ${scoreWords(g.score)}`);
    lines.push(`- **Units:** ${g.units.map((u) => `${u.side} ${u.pieces} pieces (${u.steps} steps)`).join(' · ')}`);
    lines.push(`- **Pace:** ${paceText(state)}`);
  } else {
    lines.push('- **Now:** no war in progress');
  }
  lines.push('', `### Notes (${notes.length})`);
  if (!notes.length) lines.push('', 'No notes yet.');
  notes.forEach((n, i) => {
    const who = [n.side, n.level, n.version ? `v${n.version}` : ''].filter((x) => x && x !== '—').join(', ');
    lines.push(`${i + 1}. **${noteWhen(n) || 'No game'}**${who ? ` (${who})` : ''}: ${n.text.replace(/\s*\n\s*/g, ' / ')}`);
  });
  return lines.join('\n');
}

// ---------------------------------------------------------------- the bug bundle
// One object to save as a .json file: the notes, the current save and the version,
// plus the Copy-for-Claude text and the phone's screen, so a bug can be replayed.
//   extra — { version, settings, device, now } (device: { userAgent, width, height };
//           now: an ISO date string)
export function bugBundle(notes, state, data, { version, settings = {}, device = null, now = '' } = {}) {
  return {
    kind: BUNDLE_KIND,
    version,
    createdAt: now,
    settings,
    device,
    summary: claudeText(notes, state, data, { version, settings }),
    notes,
    save: state ? saveFile(state) : null,
  };
}

// The bug bundle's file name: western-front-bug-1916-02.json
export function bundleName(state) {
  return `western-front-bug-${state ? currentMonth(state) : 'no-game'}.json`;
}
