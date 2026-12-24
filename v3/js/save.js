// save.js — keeping the V3 war between visits (milestone G3b).
//   Autosave: the game is kept in the browser's localStorage under SAVE_KEY after
//   every order and every step. Continue on the start screen reads it back.
//   Export: the save as a JSON file (the real backup). Import: read one back.
// Every save is stamped with the app name and the state's version number, so an old
// save is refused with a friendly message instead of breaking the game. Storage and
// JSON.parse can throw (full storage, private browsing, a bad file), so every call is
// wrapped in try/catch. 'store' is normally localStorage; the tests pass a fake one.
import { STATE_VERSION, STEPS } from './engine/state.js';
import { fillGenerals } from './engine/generals.js';
import { fillStory } from './engine/chronicle.js';

export const SAVE_KEY = 'wf-v3-save';
const APP = 'the-great-war-v3';

// The save file for a state and the screen's own notes ('ui': research orders, how
// much of the log the player has seen), as text.
export function saveText(s, ui = {}) {
  return JSON.stringify({ app: APP, version: STATE_VERSION, savedAt: new Date().toISOString(), ui, state: s });
}

// Store the game. Returns true if it worked.
export function saveGame(store, s, ui = {}) {
  try {
    if (!store || !s) return false;
    store.setItem(SAVE_KEY, saveText(s, ui));
    return true;
  } catch (err) {
    return false;
  }
}

// Read a save's text. Returns { ok: true, s, ui } or { ok: false, error }.
export function readSave(text, D) {
  let file;
  try {
    file = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: 'That file isn’t a Great War save (it isn’t valid JSON).' };
  }
  if (!file || file.app !== APP || !file.state) return { ok: false, error: 'That file isn’t a Great War save.' };
  if (file.version !== STATE_VERSION || file.state.version !== STATE_VERSION) {
    return { ok: false, error: 'That save is from another version of the game and can’t be played.' };
  }
  const problem = checkState(file.state, D);
  if (problem) return { ok: false, error: `That save is damaged (${problem}).` };
  fillGenerals(file.state, D);            // a war begun before the generals (G5a) gets them now
  fillStory(file.state);                  // and one begun before the newspapers (G5b), a yearbook
  return { ok: true, s: file.state, ui: file.ui || {} };
}

// The stored game, or null when there is none (or it can't be read).
export function loadGame(store, D) {
  let text = null;
  try { text = store ? store.getItem(SAVE_KEY) : null; } catch (err) { return null; }
  if (!text) return null;
  const r = readSave(text, D);
  return r.ok ? r : null;
}

export function hasSave(store, D) {
  return loadGame(store, D) !== null;
}

export function clearSave(store) {
  try { if (store) store.removeItem(SAVE_KEY); } catch (err) { /* nothing to do */ }
}

// A quick check that a state has what the game needs. Returns a problem in words, or
// null when it looks right.
function checkState(s, D) {
  for (const k of ['units', 'owner', 'treasury', 'tech', 'progress', 'control', 'log']) {
    if (!s[k] || typeof s[k] !== 'object') return `no ${k}`;
  }
  if (!['cp', 'entente'].includes(s.side)) return 'no side to play';
  if (![...STEPS, 'over'].includes(s.step)) return 'an unknown step';
  if (!Number.isInteger(s.t) || s.t < 0 || s.t >= D.turns.length) return 'an unknown turn';
  if (!Number.isInteger(s.rng)) return 'no dice';
  for (const t of Object.keys(s.owner)) if (!D.terr[t]) return `an unknown place, ${t}`;
  return null;
}
