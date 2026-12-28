// notes.js (screen) — the FIELD NOTES pages (milestone G5c, STYLE.md §6).
//   showSlip(): the pencil button. A slip of ruled paper, written in the staff officer's
//     pencil hand, with a typed tag (the turn, the step, your side) along the top.
//   showList(): every note, with Change and Delete, and the two buttons for Claude: Copy
//     for Claude, and the bug bundle.
// The notes themselves (storage, the text, the bundle) are in v3/js/notes.js.
import { noteWhen, noteWho } from '../notes.js';

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(text, className, onClick) {
  const b = el('button', className, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

// The typed tag on a slip: "Spring 1915 · Attack · Central Powers, Regular level · version g5c".
function tagLines(note) {
  const tag = el('p', 'pencil-tag');
  tag.append(el('b', '', noteWhen(note)), [noteWho(note), note.version && `version ${note.version}`].filter(Boolean).map((x) => ' · ' + x).join(''));
  return tag;
}

// The slip: write a new note, or change one.
//   options — { heading, tag, text, count (notes already filed, for the link; null hides
//               it), onSave(text), onCancel, onAll(text) }
export function showSlip(host, { heading, tag, text = '', saveLabel, count = null, onSave, onCancel, onAll }) {
  const slip = el('form', 'pencil-slip');
  slip.append(el('h2', 'pencil-kicker', heading), tagLines(tag));
  const box = el('textarea', 'pencil-text');
  box.rows = 5;
  box.maxLength = 2000;
  box.value = text;
  box.placeholder = 'What was confusing, slow, broken, or good?';
  box.setAttribute('aria-label', 'Your note');
  slip.appendChild(box);
  const row = el('div', 'pencil-buttons');
  const save = el('button', 'primary', saveLabel);
  save.type = 'submit';
  // Nothing to file until something is written.
  const ready = () => { save.disabled = !box.value.trim(); };
  box.addEventListener('input', ready);
  ready();
  row.append(save, button('Cancel', 'secondary', onCancel));
  if (count !== null) row.append(button(count ? `All notes (${count})` : 'All notes', 'secondary', () => onAll(box.value)));
  slip.appendChild(row);
  slip.addEventListener('submit', (e) => { e.preventDefault(); if (box.value.trim()) onSave(box.value); });
  const desk = el('div', 'notes-desk');
  desk.appendChild(slip);
  open(host, desk);
  box.focus({ preventScroll: true });
}

// The list of notes, newest first.
//   options — { back (what the way out is called), onNew, onEdit(note), onDelete(note),
//               onCopy() → Promise<{ ok, text }>, onBundle() → Promise<words>, onClose }
export function showList(host, notes, { back, onNew, onEdit, onDelete, onCopy, onBundle, onClose }) {
  const page = el('div', 'notes-page');
  page.append(el('h2', '', 'Field notes'));
  const status = el('p', 'notes-status');
  status.setAttribute('role', 'status');
  // If the phone won't copy, the text is shown to copy by hand.
  const byHand = el('textarea', 'notes-byhand');
  byHand.readOnly = true;
  byHand.rows = 8;
  byHand.hidden = true;
  byHand.setAttribute('aria-label', 'The Copy for Claude text');
  const copy = button('Copy for Claude', 'primary', async () => {
    const r = await onCopy();
    status.textContent = r.ok ? 'Copied. Now paste it into Claude Code.' : 'The phone wouldn’t copy it. Press on the text below, then Select All and Copy.';
    byHand.hidden = r.ok;
    if (!r.ok) { byHand.value = r.text; byHand.focus({ preventScroll: true }); byHand.select(); }
  });
  const bundle = button('Bug bundle', 'secondary', async () => { status.textContent = await onBundle(); });
  // Each button with one line on what it does.
  const actions = el('div', 'notes-actions');
  actions.append(
    copy, el('p', '', 'Your notes and how the war stands, as text to paste into Claude Code.'),
    bundle, el('p', '', 'For a bug: a file with your notes and the war itself, to attach there.'),
    button('New note', 'secondary', onNew), el('p', '', 'Or tap the pencil at the top of the map.'));
  page.append(actions, status, byHand);
  if (!notes.length) page.appendChild(el('p', 'notes-none', 'No notes yet. Write one whenever something is confusing, slow, broken or good.'));
  for (const note of [...notes].reverse()) page.appendChild(card(note, onEdit, onDelete));
  const bar = el('div', 'paper-bar');
  bar.appendChild(button(back, 'primary', onClose));
  open(host, page, bar);
}

function open(host, ...parts) {
  host.replaceChildren(...parts);
  host.hidden = false;
  host.scrollTop = 0;
}

// One filed note. Delete asks once more instead of a pop-up.
function card(note, onEdit, onDelete) {
  const slip = el('article', 'pencil-slip filed');
  slip.append(tagLines(note), el('p', 'pencil-text read', note.text));
  const row = el('div', 'pencil-buttons');
  const del = button('Delete', 'secondary', () => {
    if (del.dataset.sure) { onDelete(note); return; }
    del.dataset.sure = '1';
    del.textContent = 'Tap again to delete';
  });
  row.append(button('Change', 'secondary', () => onEdit(note)), del);
  slip.appendChild(row);
  return slip;
}
