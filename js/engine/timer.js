// timer.js — the turn timer (docs/V2-PLAN.md §3.1): how many real minutes you spend
// on each month of the war, so the playtest can tell whether the game is paced well.
//
// How it counts: the screen tells us each time you tap. The time between two taps is
// added to the month you're playing, unless the gap is longer than IDLE_MS (5 minutes):
// then you'd put the phone down, and that gap is ignored.
//
// It's housekeeping, not a game rule: nothing here changes how the war is played.
// Like the rest of js/engine/ it never touches the page and never reads the clock
// itself: the screen passes the times in (milliseconds, as from Date.now()).

import { currentMonth } from './state.js';

// A gap longer than this between two taps means the phone was put down.
export const IDLE_MS = 5 * 60 * 1000;

// Add the time since the last tap to this month. Returns a NEW state (or the same one
// if nothing is added).
//   lastAt — when the previous tap was (null if this is the first one)
//   now    — when this tap is
export function addPlayTime(state, lastAt, now) {
  if (!state || state.over || lastAt === null || lastAt === undefined) return state;
  const gap = now - lastAt;
  if (!(gap > 0) || gap > IDLE_MS) return state;
  const month = currentMonth(state);
  const playTime = { ...(state.playTime || {}) };
  playTime[month] = (playTime[month] || 0) + gap;
  // a shallow copy is enough: only playTime changed, and it's a new object
  return { ...state, playTime };
}

// The pace of the war so far:
//   → { months: how many months have time recorded, minutes: the total,
//       average: minutes per month (one decimal), or null if nothing is recorded yet }
export function playPace(state) {
  const times = Object.values((state && state.playTime) || {}).filter((ms) => ms > 0);
  const minutes = times.reduce((sum, ms) => sum + ms, 0) / 60000;
  return {
    months: times.length,
    minutes: Math.round(minutes * 10) / 10,
    average: times.length ? Math.round((minutes / times.length) * 10) / 10 : null,
  };
}

// The pace as a short sentence: "2.3 minutes per month on average (14 months timed)".
export function paceText(state) {
  const p = playPace(state);
  if (p.average === null) return 'No months timed yet.';
  return `${p.average} minutes per month on average (${p.months} month${p.months === 1 ? '' : 's'} timed)`;
}
