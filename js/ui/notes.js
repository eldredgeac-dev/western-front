// notes.js (screen) — FIELD NOTES for the playtest (docs/V2-PLAN.md §3.1).
//   showNoteComposer(): ☰ → Field note. A pencil note on the desk (STYLE.md §6): a slip
//     of ruled paper, written in the staff officer's pencil hand (Reenie Beanie), with
//     the typed tag (version, side, difficulty, month, phase) along the top.
//   showNotesList(): ☰ → Field notes. Every note, with Edit and Delete, and the two
//     buttons for Claude: Copy for Claude, and the bug bundle (.json).
// The notes themselves (storage, the Copy-for-Claude text, the bundle) are in js/notes.js.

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

// The typed tag on a note: "Version 12.0 · Entente, Regular · February 1916 · German attack".
export function tagLine(note, when) {
  const who = [note.side, note.level].filter((x) => x && x !== '—').join(', ');
  return [note.version ? `Version ${note.version}` : '', who, when].filter(Boolean).join(' · ');
}

// The note slip: write a new note, or change one.
//   host    — the page section to draw into
//   options — { heading, tag (the typed tag line), text (to edit), onSave(text), onCancel }
export function showNoteComposer(host, { heading, tag, text = '', onSave, onCancel }) {
  const page = el('div', 'notes-desk');
  const slip = el('form', 'pencil-slip');
  slip.appendChild(el('p', 'pencil-kicker', heading));
  slip.appendChild(el('p', 'pencil-tag', tag));
  const label = el('label', 'visually-hidden', 'Your note');
  label.htmlFor = 'note-text';
  const box = el('textarea', 'pencil-text');
  box.id = 'note-text';
  box.rows = 5;
  box.maxLength = 2000;
  box.value = text;
  box.placeholder = 'What was confusing, slow, broken, or good?';
  slip.append(label, box);
  const row = el('div', 'pencil-buttons');
  const save = el('button', 'btn btn-primary', text ? 'Keep the change' : 'File the note');
  save.type = 'submit';
  row.append(save, button('Cancel', 'btn', onCancel));
  slip.appendChild(row);
  // filing it (the button, or Return on a keyboard with a modifier)
  slip.addEventListener('submit', (e) => { e.preventDefault(); onSave(box.value); });
  page.appendChild(slip);
  host.replaceChildren(page);
  host.hidden = false;
  host.scrollTop = 0;
  box.focus({ preventScroll: true });
}

// ☰ → Field notes: the list, with Copy for Claude and the bug bundle.
//   notes   — from js/notes.js readNotes(), oldest first (shown newest first)
//   options — { when(note) → "February 1916 · German attack", onNew, onEdit(note),
//               onDelete(note), onCopy() → Promise<{ ok, text }>, onBundle(), onClose }
export function showNotesList(host, notes, { when, onNew, onEdit, onDelete, onCopy, onBundle, onClose }) {
  const page = el('div', 'ledger-page notes-page');
  const top = el('div', 'ledger-top');
  top.append(button('‹ The map', 'btn btn-small', onClose), el('p', 'ledger-kicker', 'FIELD NOTES'));
  page.appendChild(top);
  page.appendChild(el('h2', 'ledger-title', `Field notes (${notes.length})`));
  page.appendChild(el('p', 'ledger-line',
    'Notes for the playtest, kept on this phone. Copy for Claude gives one block of text to paste to Claude Code; the bug bundle is a file with your notes and this war’s save.'));

  const actions = el('div', 'notes-actions');
  const status = el('p', 'ledger-line notes-status');
  status.setAttribute('role', 'status');
  const fallback = el('textarea', 'notes-fallback');
  fallback.readOnly = true;
  fallback.rows = 8;
  fallback.hidden = true;
  fallback.setAttribute('aria-label', 'The Copy for Claude text');
  const copy = button('Copy for Claude', 'btn btn-primary', async () => {
    const r = await onCopy();
    if (r.ok) {
      status.textContent = 'Copied. Paste it into Claude Code.';
      fallback.hidden = true;
    } else {
      // the phone wouldn't let us copy: show the text, selected, to copy by hand
      status.textContent = 'The phone wouldn’t copy it. Press on the text below, Select All, then Copy.';
      fallback.value = r.text;
      fallback.hidden = false;
      fallback.focus({ preventScroll: true });
      fallback.select();
    }
  });
  actions.append(copy, button('Bug bundle (.json)', 'btn notes-ink', onBundle), button('New note', 'btn notes-ink', onNew));
  page.append(actions, status, fallback);

  const list = el('section', 'ledger-section');
  list.appendChild(el('h3', 'ledger-heading', 'Your notes, newest first'));
  if (!notes.length) list.appendChild(el('p', 'ledger-line', 'No notes yet. Use ☰ → Field note while you play.'));
  for (const note of [...notes].reverse()) list.appendChild(noteCard(note, when(note), onEdit, onDelete));
  page.appendChild(list);

  host.replaceChildren(page);
  host.hidden = false;
}

// One note in the list: the tag, the note in pencil, and Edit and Delete.
// Delete asks once more ("Tap again to delete") instead of a pop-up.
function noteCard(note, when, onEdit, onDelete) {
  const card = el('article', 'pencil-slip pencil-filed');
  card.appendChild(el('p', 'pencil-tag', tagLine(note, when)));
  card.appendChild(el('p', 'pencil-text pencil-read', note.text));
  const row = el('div', 'pencil-buttons');
  const del = button('Delete', 'btn btn-small notes-ink', () => {
    if (del.dataset.sure) { onDelete(note); return; }
    del.dataset.sure = '1';
    del.textContent = 'Tap again to delete';
  });
  row.append(button('Edit', 'btn btn-small notes-ink', () => onEdit(note)), del);
  card.appendChild(row);
  return card;
}
