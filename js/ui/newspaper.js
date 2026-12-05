// newspaper.js — the monthly newspaper, the Newspaper Archive and the END-OF-WAR
// REPORT CARD on the screen (RULES.md §16–18, docs/STYLE.md §7). The papers and the
// report come from js/engine/newspaper.js and js/engine/report.js.
//   showPaper()   — a front page over the desk; tap anywhere to put it down
//   showArchive() — the last 12 papers, newest first
//   showReport()  — the report card when the war ends, with "Play again"
// The paper drops onto the desk with a slight tilt (about 2°) and settles: no spinning.

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
const num = (n) => n.toLocaleString('en-GB');

// A black redaction bar over a figure the censor withheld; tap it to read the figure.
// It never puts the paper down (the tap stops there).
function redacted(text) {
  const b = el('button', 'redaction');
  b.type = 'button';
  b.setAttribute('aria-label', 'Withheld by the censor: tap to read the figure');
  b.appendChild(el('span', 'redaction-text', text));
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    b.classList.add('revealed');
    b.setAttribute('aria-label', text);
  });
  return b;
}

// The Butcher's Bill box (RULES.md §16): the month's casualties by nation in Courier,
// your own side's figures under the censor's bar, and any milestone.
function billBox(paper, paperData) {
  const box = el('section', 'paper-bill');
  box.appendChild(el('h3', 'paper-col-head', "THE BUTCHER'S BILL"));
  const b = paper.bill;
  if (!b.total) {
    box.appendChild(el('p', 'paper-bill-line', 'This month: no casualties reported.'));
  } else {
    if (b.ours) box.appendChild(el('p', 'paper-bill-light', `${paperData.lightLosses}.`));
    const line = el('p', 'paper-bill-line');
    line.append('This month: ');
    line.append(b.ours ? redacted(num(b.total)) : num(b.total), ' casualties');
    box.appendChild(line);
    const list = el('ul', 'paper-bill-list');
    for (const n of b.nations) {
      const li = el('li');
      li.append(`${n.name} `, n.ours ? redacted(num(n.casualties)) : num(n.casualties));
      list.appendChild(li);
    }
    box.appendChild(list);
    if (b.ours) {
      const small = el('p', 'paper-small');
      small.append(`${paperData.withheld}: `, redacted(num(b.ours)), '.');
      box.appendChild(small);
    }
  }
  // the war-to-date figure is withheld too when your own losses are (tap to read it)
  const sofar = el('p', 'paper-small');
  sofar.append('The war so far: ', paper.totalWithheld ? redacted(num(paper.total)) : num(paper.total), '.');
  box.appendChild(sofar);
  if (paper.milestone) box.appendChild(el('p', 'paper-milestone', paper.milestone));
  return box;
}

// Real Voices (RULES.md §18): italic, with a thin rule above, who said it and when.
function quoteBlock(q) {
  const f = el('figure', 'paper-quote');
  const text = el('blockquote', 'paper-quote-text');
  for (const [i, line] of q.text.split(' / ').entries()) {
    if (i) text.appendChild(el('br'));
    text.appendChild(document.createTextNode(line));
  }
  f.appendChild(text);
  f.appendChild(el('figcaption', 'paper-quote-who', `${q.who}, ${q.when}`));
  if (q.note) f.appendChild(el('p', 'paper-quote-note', q.note));
  return f;
}

// One front page as an element (used on screen and in the archive).
//   paper — from js/engine/newspaper.js;  look — { papers: data/headlines.json "papers",
//   quotes: data/quotes.json quotes }
export function frontPage(paper, look) {
  const p = look.papers[paper.side];
  const page = el('article', 'paper');
  page.setAttribute('aria-label', `${p.masthead}, ${paper.date}: ${paper.head}`);
  // masthead, double rule, date and price
  const mast = el('header', 'paper-mast');
  mast.appendChild(el('p', 'paper-place', p.place));
  mast.appendChild(el('h2', 'paper-name', p.masthead));
  const dl = el('p', 'paper-dateline');
  dl.appendChild(el('span', '', paper.date));
  dl.appendChild(el('span', '', p.price));
  mast.appendChild(dl);
  page.appendChild(mast);
  // the headline
  page.appendChild(el('h3', 'paper-head', paper.head));
  if (paper.deck) page.appendChild(el('p', 'paper-deck', paper.deck));
  if (paper.censored) page.appendChild(el('p', 'paper-stamp', p.censor));
  for (const id of paper.quotes || []) {
    const q = look.quotes.find((x) => x.id === id);
    if (q) page.appendChild(quoteBlock(q));
  }
  // two columns: the Butcher's Bill, and cables from abroad
  const cols = el('div', 'paper-cols');
  cols.appendChild(billBox(paper, p));
  if ((paper.cables || []).length) {
    const cab = el('section', 'paper-cables');
    cab.appendChild(el('h3', 'paper-col-head', p.cables));
    for (const c of paper.cables) {
      const item = el('p', 'paper-cable');
      item.appendChild(el('span', 'paper-cable-date', `${c.date.toUpperCase()}. `));
      item.appendChild(document.createTextNode(c.headline));
      cab.appendChild(item);
    }
    cols.appendChild(cab);
  }
  page.appendChild(cols);
  return page;
}

// Show a paper over the desk in `host`. Tap anywhere (but a redaction bar) to put it
// down: onClose(). `still` skips the drop (Reduce Motion).
export function showPaper(host, paper, look, { onClose, still, last }) {
  const desk = el('div', 'paper-desk');
  const page = frontPage(paper, look);
  if (!still) page.classList.add('paper-arrive');
  desk.appendChild(page);
  desk.appendChild(el('p', 'paper-dismiss', last ? 'Tap the paper to see how your war compares with history' : 'Tap the paper to put it down'));
  desk.addEventListener('click', onClose);
  desk.tabIndex = 0;
  desk.setAttribute('role', 'dialog');
  desk.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); onClose(); } });
  host.replaceChildren(desk);
  host.hidden = false;
  host.scrollTop = 0;
  desk.focus({ preventScroll: true });
}

// The Newspaper Archive: the last 12 papers, newest first.
export function showArchive(host, papers, look, { onClose }) {
  const page = el('div', 'ledger-page paper-archive');
  const top = el('div', 'ledger-top');
  const close = el('button', 'btn btn-small', '‹ The map');
  close.type = 'button';
  close.addEventListener('click', onClose);
  top.appendChild(close);
  top.appendChild(el('p', 'ledger-kicker', 'NEWSPAPER ARCHIVE'));
  page.appendChild(top);
  if (!papers.length) page.appendChild(el('p', 'ledger-line', 'No papers yet. The first comes out at the end of your first month.'));
  for (const p of [...papers].reverse()) page.appendChild(frontPage(p, look));
  host.replaceChildren(page);
  host.hidden = false;
  host.scrollTop = 0;
}

// ---------------------------------------------------------------- the report card
const sideName = (sides, id) => (sides.find((s) => s.id === id) || {}).name || id;
const ownerText = (sides, id) => (id === 'contested' ? 'being fought for' : sideName(sides, id));

// A small ruled table: rows of cells; the first row is the heading.
function table(rows, className) {
  const t = el('table', `report-table ${className || ''}`);
  rows.forEach((cells, i) => {
    const tr = el('tr');
    for (const c of cells) tr.appendChild(el(i ? 'td' : 'th', '', c));
    t.appendChild(tr);
  });
  return t;
}

// The END-OF-WAR REPORT CARD, full screen. `r` from js/engine/report.js reportCard().
//   sides — data/nations.json sides;  onPlayAgain(), onClose() (look at the map)
export function showReport(host, r, sides, { onPlayAgain, onClose }) {
  const page = el('div', 'ledger-page report');
  page.appendChild(el('p', 'ledger-kicker', `END OF THE WAR · ${r.ended.toUpperCase()}`));
  const stamp = el('p', `report-stamp report-${r.outcome}`, r.stamp);
  stamp.setAttribute('role', 'heading');
  stamp.setAttribute('aria-level', '2');
  page.appendChild(stamp);
  page.appendChild(el('p', 'report-reason', r.reason));
  if (r.early) page.appendChild(el('p', 'ledger-line ledger-sub', `The real war went on until ${r.historyDate}.`));

  const bill = el('section', 'ledger-section');
  bill.appendChild(el('h3', 'ledger-heading', "The Butcher's Bill"));
  bill.appendChild(el('p', 'ledger-line', r.bill.sentence));
  bill.appendChild(table([['', 'Your war', 'History'],
    ...r.bill.rows.map((x) => [x.name, num(x.yours), num(x.real)]),
    ['Total', num(r.bill.yours), num(r.bill.real)]], 'report-bill'));
  page.appendChild(bill);

  const will = el('section', 'ledger-section');
  will.appendChild(el('h3', 'ledger-heading', `Will, against ${r.historyDate}`));
  for (const w of r.will) {
    const p = el('p', 'ledger-line');
    p.appendChild(el('strong', '', `${w.name}: Will ${w.end} `));
    p.appendChild(document.createTextNode(`(started at ${w.start}).`));
    if (w.history) { p.appendChild(el('br')); p.appendChild(el('span', 'ledger-sub', `In history: ${w.history}`)); }
    will.appendChild(p);
  }
  page.appendChild(will);

  const cities = el('section', 'ledger-section');
  cities.appendChild(el('h3', 'ledger-heading', `Cities, against ${r.historyDate}`));
  cities.appendChild(el('p', 'ledger-line', `${r.cities.same} of ${r.cities.total} named cities are held as they were that day.`));
  cities.appendChild(table([['City', 'Yours', 'History'],
    ...r.cities.rows.map((c) => [`${c.name} (${c.vp})`, ownerText(sides, c.yours), ownerText(sides, c.history)])], 'report-cities'));
  page.appendChild(cities);

  // the turn timer (js/engine/timer.js): how long the months took to play
  if (r.pace) {
    const pace = el('section', 'ledger-section');
    pace.appendChild(el('h3', 'ledger-heading', 'The pace of play'));
    pace.appendChild(el('p', 'ledger-line', r.pace.average === null
      ? 'No months were timed in this war.'
      : `Average minutes per month: ${r.pace.average} (${r.pace.months} month${r.pace.months === 1 ? '' : 's'} timed, ${r.pace.minutes} minutes in all; time with the phone put down for over 5 minutes isn’t counted).`));
    page.appendChild(pace);
  }

  const again = el('button', 'btn btn-primary card-button', 'Play again');
  again.type = 'button';
  again.addEventListener('click', onPlayAgain);
  const map = el('button', 'btn card-button report-map', 'Look at the map');
  map.type = 'button';
  map.addEventListener('click', onClose);
  page.append(again, map);
  host.replaceChildren(page);
  host.hidden = false;
  host.scrollTop = 0;
  again.focus({ preventScroll: true });
}
