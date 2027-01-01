import * as pdfjs from './pdf4/pdf.min.mjs';
import { extractPage } from './extract.js';
import { convert } from './convert.js';
import { layoutPass, MODEL } from './layout.js';
import { pageModel } from './page.js';
import * as store from './store.js';
import { suggest, searchDoc, around } from './search.js';
import { createNotebook } from './notebook.js';
import { pressureOf, segment, finish, drawStroke, lift } from './ink.js';
import { addMark, touching, remap } from './marks.js';
import { readShare, dayKey } from './goals.js';
import { pack, unpack, mergeDoc, mergeDays } from './transfer.js';
import { addPage, timeFor, sumOf, paceOf, back, dropDays, mergeLog } from './log.js';
import { addVisit, splitDays, mergeVisits, dropVisits, summary, titlesIn, insight, historyRows, rangeOf, firstDay, spent, mins, inWords, capital, keyDate, mondayOf } from './activity.js';
import { DESIGNS, NEW, credit, save as saveGoal, pause, turnOff, metThisWeek, forget, erase, mergeGoal, nextDesign, stampsOf } from './weekly.js';
import { openZip } from './zip.js';
import { hidden, ownedNotes, unnumbered, detailsIn, numbersIn } from './chips.js';
import { newer } from './update.js';
import { icon, design } from './icons.js';
import { PICTURE, COLOURS, colourOf, useColour, shownColours } from './welcome.js';
import { unitsOf } from './units.js';
import { citeLabel } from './cites.js';
import { itemsOf, printed, place, rectsOf, nearest, stepsOf, within } from './leaf.js';
import { swipeOf, createFingers } from './swipe.js';
import { isLoop, circled } from './lasso.js';

const native = window.PlainpageNative; // present only inside the Android app
const VERSION = 23, OTHERS = 2; // raise when conversion rules change, so saved articles are rebuilt: for PDFs, and for all other files
const newest = kind => kind ? OTHERS : VERSION;
const at = p => new URL(p, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = at('./pdf4/pdf.worker.min.mjs');
const openPdf = bytes => pdfjs.getDocument({ data: bytes.slice(), fontExtraProperties: true, verbosity: 0, standardFontDataUrl: at('./pdf4/standard_fonts/'), cMapUrl: at('./pdf4/cmaps/'), cMapPacked: true }).promise;

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
// Buttons with an icon: with words beside it, or alone with the words read out by a screen reader.
const act = (ic, text, onclick, cls = '') => el('button', { className: 'btn ' + cls, onclick }, icon(ic), el('span', { textContent: text }));
const only = (ic, name, onclick, cls = '') => el('button', { className: 'btn icon ' + cls, onclick, ariaLabel: name, title: name }, icon(ic));
const way = (ic, title, text, onclick, cls = '') => el('button', { className: 'btn way ' + cls, onclick }, icon(ic), el('span', {}, el('b', { textContent: title }), el('span', { textContent: text })));
const plainBtn = (text, onclick) => el('button', { className: 'btn plain full', textContent: text, onclick });
// Rows that lead somewhere: icon, name, what is chosen now. Empty places in the list are left out.
const rowsOf = (list, cls = '') => el('ul', { className: 'go ' + cls }, ...list.filter(Boolean).map(([ic, name, onclick, kind = '', now]) => el('li', {}, el('button', { className: kind, onclick }, icon(ic), el('span', {}, el('b', { textContent: name }), ...(now ? [el('span', { textContent: now })] : [])), icon('right')))));
// One choice out of a list. The chosen one has a tick.
const picks = (list, now, onclick, before) => { const box = el('div', { className: 'picks' }, ...list.map(([v, name]) => { const b = el('button', { onclick: () => onclick(v) }, ...(before ? [before(v)] : []), el('span', { textContent: name }), icon('check')); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', v === now); return b; })); box.setAttribute('role', 'radiogroup'); return box; };
const dots = (list, cls = '') => el('p', { className: 'dotted ' + cls }, ...list.map(t => el('span', { textContent: t })));
const load0 = (key, none) => JSON.parse(localStorage.getItem(key) || 'null') ?? none;
const toggle = (ic, name, on, fn) => { const b = el('button', { className: 'switch', onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); fn(v); } }, icon(ic), el('span', { textContent: name }), el('i', { className: 'knob' })); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', !!on); return b; };
for (const n of document.querySelectorAll('[data-icon]')) { n.prepend(icon(n.dataset.icon)); if (n.ariaLabel && !n.title) n.title = n.ariaLabel; }
const flow = $('#flow'), sheet = $('#sheet'), marker = $('#marker');

let rec = null, pdf = null, sec = 0, page = 0, pages = 1, step = 1, pick = null, compare = false, one = false, para = 0, drawn = 0;

/* ---------- settings ---------- */
const RANGES = { size: [16, 44, 1], letters: [0, 15, 1], lines: [13, 26, 1], margin: [0, 32, 2] };
// How an article looks at first. A phone has no room for wide margins: at 20% only 16 letters stand on a line.
const LOOK = { font: 'Atkinson', size: innerWidth < 700 ? 20 : 22, letters: 4, lines: 17, margin: innerWidth < 700 ? 0 : 20, paper: 'white', cites: 'fold', notes: 'fold', ital: 'bold', edges: 'left', stopMark: false, stops: false };
const set = Object.assign({ ...LOOK, fit: 'page', buttons: true, side: { wide: 'left', tall: 'left' }, sort: 'recent', name: '', askedName: false, followDark: false }, JSON.parse(localStorage.getItem('plainpage-settings') || '{}'));
if (set.size < 16) set.size = [18, 20, 22, 25, 28, 32, 37][set.size] || 22; // settings saved by the first version
if (!set.leftNotebook) { set.side = { wide: 'left', tall: 'left' }; set.leftNotebook = true; } // the notebook moved to the left; Move still changes it
if (!set.wideText) { if (innerWidth < 700 && set.margin === 20) { set.margin = LOOK.margin; set.edges = 'left'; } set.wideText = true; } // phones began with margins made for a tablet
set.colour ||= 'yellow'; // the colour scheme, one of COLOURS
// Few words fit on a narrow line, so even edges would leave holes in it.
const edgesFor = width => width < 14 * set.size ? 'left' : '';
// The Android app has a light window, so its page cannot see the setting of the device; Android tells it instead.
const night = matchMedia('(prefers-color-scheme: dark)'), isNight = () => native?.dark ? native.dark() : night.matches;
night.addEventListener('change', () => applySettings()); window.plainpageDark = () => applySettings();
function applySettings() {
  const r = document.documentElement;
  const now = shownColours(set, isNight()); r.dataset.paper = now.paper; r.dataset.colour = now.colour; native?.darkBars?.(now.colour === 'dark');
  $('#notebook').dataset.colour = now.colour === 'dark' ? 'yellow' : now.colour; // drawings are black on white, so their page stays light
  // Word gaps grow with letter gaps, otherwise words run together.
  for (const [k, v] of Object.entries({ '--font': set.font, '--size': set.size + 'px', '--ls': set.letters / 100 + 'em', '--ws': set.letters * 0.04 + 'em', '--lead': set.lines / 10, '--margin': set.margin + '%', '--align': set.edges === 'both' ? 'justify' : 'left' })) r.style.setProperty(k, v);
  const sample = $('#preview p'); if (sample) sample.style.textAlign = edgesFor(sample.clientWidth);
  localStorage.setItem('plainpage-settings', JSON.stringify(set));
}

/* ---------- library ---------- */
// The three places of the app. The bar with their buttons is away while setting up and in an article.
// At a first start it stays away until askName() knows if the welcome comes, so it never shows for a moment before it.
function mainNav(on) {
  $('#nav').hidden = !on || !set.askedName; for (const [name, id, btn] of [['library', '#library', '#shelfBtn'], ['stats', '#stats', '#statsBtn'], ['settings', '#settings', '#setBtn']]) { $(id).hidden = on !== name; on === name ? $(btn).setAttribute('aria-current', 'page') : $(btn).removeAttribute('aria-current'); }
}
// Leave the article, if one is open, and show one of the three places.
async function goPlace(name) {
  leavePage(); mainNav(name); $('#reader').hidden = true; if (name !== 'library') hideUndo();
  await flush(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  setFull(false); closeNotebook(true); hidePick(); document.title = { library: 'Plainpage', stats: 'Activity', settings: 'Settings' }[name]; await readDocs();
}
const again = () => !$('#stats').hidden ? drawStats() : !$('#settings').hidden ? drawSettings() : readShelf(); // draw the place on screen again
let lead = ''; const say = t => { $('#status').textContent = lead + t; };
let trashed = 0; async function readDocs() { const all = await store.everyDoc(); shelf = all.filter(d => !d.removed); trashed = all.length - shelf.length; } // trashed: how many can still be restored
let shelf = [], anchor = null, before = null; // the first article on this page of the list, now and before a search
async function showLibrary() { if (!$('#reader').hidden) anchor = set.sort === 'title' ? rec?.id : null; await goPlace('library'); await clearOld(); await readShelf(); checkUpdate(); }
async function readShelf() { try { await readDocs(); } finally { askName(); } drawShelf(); }
const sectionName = (d, id) => { const s = d.data.sections.find(s => id >= s.from && id <= s.to); return !s || s.title === 'Start' ? 'First page' : s.title; };
const snippet = (d, h) => { const [a, m, z] = around(h.text ?? d.data.blocks[h.block].text, h.s, h.e); return el('span', {}, a, el('mark', { textContent: m }), z); };
const hitButton = (d, h, go) => el('button', { className: 'hit', onclick: go }, el('b', { textContent: h.kind === 'note' ? 'Your note: ' + h.note : h.text ? 'In ' + partName(d.data.blocks[h.block]) : sectionName(d, h.block) }), snippet(d, h.kind === 'note' ? { ...h, e: Math.min(h.e, h.s + 120) } : h));
const count = (n, w) => `${n.toLocaleString('en')} ${w}${n === 1 ? '' : 's'}`;
// What kind of file an article came from. PDFs were here first, so they carry no word about it.
const KINDS = { epub: 'EPUB', docx: 'DOCX', txt: 'TXT', md: 'Markdown' }, kindName = d => d.kind === 'md' && !wide() ? 'MD' : KINDS[d.kind] || 'PDF', KNOWN = 'PDF, EPUB, Word, text and Markdown files';
// How long it is. Only a PDF has pages of its own; for the others a number of pages would be made up.
const lengthOf = d => { const s = d.data.stats; return !d.kind ? count(s.pages, 'page') : s.chapters > 1 ? count(s.chapters, 'chapter') : count(s.words, 'word'); };
const pctOf = d => Math.round((d.pos.pct || 0) * 100), begun = d => pctOf(d) > 0 || d.pos.block > 0, isRead = d => pctOf(d) >= 100;
const verb = d => isRead(d) ? 'Reread' : begun(d) ? 'Resume' : 'Read', wide = () => innerWidth >= 700;
// What an article holds from the reader's own hand.
const madeIn = d => { const m = new Set(d.marks.map(m => m.id)).size, n = (d.notebook || []).filter(p => p.ink.length).length; return { marks: m, pages: n, text: [m && count(m, 'mark'), n && count(n, 'notebook page')].filter(Boolean) }; };
const ORDER = { recent: 'Recent first', title: 'Title A to Z' };
// Lists are turned like pages, never scrolled. A page holds as many whole rows as fit on this screen.
function pager(turn, far) {
  const no = el('span'), label = far ? el('button', { onclick: far, title: 'Go to a page' }) : no, step = (d, ic, t) => { const b = el('button', { onclick: () => turn(d), ariaLabel: t + ' page' }, ...(d < 0 ? [icon(ic), el('span', { textContent: 'Prev' })] : [el('span', { textContent: 'Next' }), icon(ic)])); return b; };
  const prev = step(-1, 'left', 'Previous'), next = step(1, 'right', 'Next'), box = el('div', { className: 'pager' }, prev, no, next); no.setAttribute('role', 'status'); if (far) { label.dataset.pages = ''; no.append(label); }
  box.say = (page, pages) => { prev.disabled = !page; next.disabled = page >= pages - 1; label.textContent = `${page + 1} of ${pages}`; box.style.visibility = pages > 1 ? '' : 'hidden'; }; return box;
}
function startsOf(list, items) {
  list.replaceChildren(...items); const room = list.clientHeight + 1, starts = [0]; let used = 0;
  items.map(n => n.getBoundingClientRect().height).forEach((h, i) => { if (used && used + h > room) { starts.push(i); used = 0; } used += h; }); return starts;
}
const shelfPager = pager(d => turnShelf(d), () => pagesSheet()); $('#library').append(shelfPager); const adder = $('.adder'); let groups = [], onPage = 0;
function drawShelf() {
  const q = $('#q').value.trim(), on = q.length > 1, none = !shelf.length;
  $('#library').classList.toggle('none', none); $('#find').hidden = none; $('#qclear').hidden = !q; $('#q').placeholder = wide() ? 'Search titles, text and notes' : 'Search';
  $('#sortBtn').replaceChildren(icon('sort'), el('span', { textContent: set.sort === 'title' ? 'A to Z' : wide() ? ORDER.recent : 'Recent' })); $('#sortBtn').ariaLabel = `Sort: ${ORDER[set.sort]}`;
  const rows = shelf.map(d => ({ d, r: on ? searchDoc(d, q, 1) : null })).filter(x => !on || x.r.title || x.r.total);
  rows.sort((a, b) => (on ? b.r.title - a.r.title : 0) || (set.sort === 'title' ? a.d.title.localeCompare(b.d.title) : b.d.opened - a.d.opened) || (a.d.id < b.d.id ? -1 : 1));
  $('#found').textContent = on && rows.length ? `${count(rows.length, 'item')} found` : '';
  $('#empty').hidden = !(none || (on && !rows.length)); $('#empty').replaceChildren(...none ? emptyLibrary() : on && !rows.length ? noMatches(q) : []);
  (none ? $('#empty .here') : $('#library .head2')).append(adder);
  const last = on || set.sort !== 'recent' ? null : rows.find(({ d }) => begun(d) && !isRead(d))?.d;
  if (last) rows.unshift(rows.splice(rows.findIndex(x => x.d === last), 1)[0]); // new files stand under what is being read
  $('#removedRow').hidden = !trashed || on; $('#removedRow span').textContent = `Recently removed (${trashed})`;
  const items = rows.map(({ d, r }) => shelfRow(d, d === last, r)), list = $('#shelf'), starts = startsOf(list, items);
  const at = rows.findIndex(x => x.d.id === anchor); onPage = at < 0 ? 0 : starts.findLastIndex(s => s <= at); groups = starts.map(s => rows[s]?.d.id);
  list.replaceChildren(...items.slice(starts[onPage], starts[onPage + 1])); shelfPager.hidden = none; shelfPager.say(onPage, starts.length);
}
function shelfRow(d, last, r) {
  const p = pctOf(d), state = isRead(d) ? 'Finished' : begun(d) ? [`${p}%`, el('i', { className: 'roomy', textContent: ' read' })] : null;
  const place = r && !r.title && (r.hits[0].kind === 'note' ? 'Match in notes' : 'Match in text');
  const dot = () => el('i', { className: 'sep', textContent: '•' }), meta = el('span', { className: 'meta' }, kindName(d), ...(place ? [dot(), place] : state ? [dot(), ...[state].flat()] : [el('i', { className: 'wide' }, dot(), 'Not started')]), el('i', { className: 'wide' }, dot(), lengthOf(d)));
  const mark = weekly().design, open = el('button', { className: 'open', onclick: () => load(d.id, r && !r.title ? r.hits[0] : null) }, ...(last ? [el('span', { className: 'last' }, mark ? design(mark) : icon('bookmark'), 'Last read')] : []), el('b', { className: 'title', textContent: d.title }), el('span', { className: 'verb' }, verb(d), icon('go')), meta);
  open.setAttribute('aria-label', [`${verb(d)} ${d.title}`, kindName(d), isRead(d) ? 'finished' : begun(d) ? `${p}% read` : 'not started', place, last && 'last read'].filter(Boolean).join(', '));
  return el('li', { className: last ? 'now' : '' }, open, el('button', { className: 'more', ariaLabel: 'More about ' + d.title, onclick: () => itemSheet(d, r?.total) }, icon('more'), 'More'));
}
const turnShelf = d => { const id = groups[onPage + d]; if (id === undefined) return; anchor = id; drawShelf(); };
// Far away in a long list: every page by the first title on it.
function pagesSheet() { openSheet('Go to a page', listOf(groups.map((id, i) => [`Page ${i + 1}: ${shelf.find(d => d.id === id)?.title}`, () => { sheet.close(); anchor = id; drawShelf(); }, i === onPage]))); }
const newList = () => { anchor = null; drawShelf(); };
const logo = () => $('#nav .brand svg').cloneNode(true);
const emptyLibrary = () => [logo(), el('h2', { textContent: 'What would you like to read?' }), el('p', { textContent: 'Choose PDF, EPUB, Word, text or Markdown files. Your library stays on this device.' }), el('div', { className: 'here' }), act('reset', 'Restore a backup', () => $('#libfile').click(), 'plain')];
const noMatches = q => [el('h2', { textContent: 'No matches' }), ...tryWord(suggest(shelf, q), w => { $('#q').value = w; drawShelf(); }), el('p', { textContent: 'Check the spelling or try a shorter search.' }), act('close', 'Clear search', clearSearch)];
const tryWord = (w, go) => w ? [act('search', `Try “${w}”`, () => go(w), 'primary')] : [];
function clearSearch() { $('#q').value = ''; anchor = before; before = null; drawShelf(); $('#q').focus(); }
function sortSheet() {
  openSheet('Sort library', picks(Object.entries(ORDER).map(([v, t]) => [v, t]), set.sort, v => { set.sort = v; applySettings(); sheet.close(); newList(); }));
}
/* one article: details, starting again, removing, and bringing back */
function itemSheet(d, hits) {
  const made = madeIn(d), inside = fn => async () => { sheet.close(); await load(d.id, null, true); fn(); }, q = $('#q').value.trim();
  openSheet('Item details', el('h3', { textContent: d.title }), dots([kindName(d), lengthOf(d), isRead(d) ? 'Finished' : begun(d) ? pctOf(d) + '% read' : 'Not started']), ...(made.text.length ? [dots(made.text, 'quiet')] : []),
    act('book', verb(d), () => { sheet.close(); load(d.id); }, 'primary full'),
    rowsOf([made.marks && ['pencil', 'Marks and notes', inside(() => notes())], made.pages && ['book', 'Notebook', inside(() => openNotebook())], hits && ['search', `Find all matches (${hits})`, inside(() => searchSheet(q))],
      begun(d) && ['reset', 'Reset position', () => resetSheet(d)], ['trash', 'Remove item', () => removeSheet(d), 'danger']]));
  return d;
}
function resetSheet(d) {
  askSheet('Reset position?', d.title, ['This item will open at the beginning. Your notes, marks, notebook and activity stay saved.'], ['Cancel', 'primary'], act('reset', 'Reset position', async () => { const { pos, back, seen, done, pass } = d; d.pos = { sec: 0, block: 0, pct: 0 }; delete d.back; d.seen = []; d.done = false; d.pass = (d.pass || 0) + 1; await store.putDoc(d); sheet.close(); await again(); offerUndo('Position reset.', async () => { const now = await store.getDoc(d.id); await store.putDoc({ ...now, pos, back, seen, done, pass }); await readDocs(); showItem(d.id); }); $('#undoBtn').focus(); }), () => itemSheet(d));
}
function removeSheet(d) {
  const made = madeIn(d).text;
  askSheet('Remove item?', d.title, [`Move the local copy${made.length ? ', ' + made.join(' and ') : ''} to Recently removed. You can restore it for ${KEEP} days: Recently removed is at the end of your Library and in Settings. The original file is unchanged.`], ['Keep item'], act('trash', 'Remove item', async () => { d.removed = Date.now(); await store.putDoc(d); sheet.close(); offerUndo('Item removed.', async () => { await bringBack(d.id); showItem(d.id); }); await readShelf(); $('#undoBtn').focus(); }, 'danger'), () => itemSheet(d));
}
const KEEP = 7, DAY = 864e5; let undoing = null; const hideUndo = () => { undoing = null; $('#undo').hidden = true; }, offerUndo = (text, fn) => { undoing = fn; $('#undo b').textContent = text; $('#undo').hidden = false; };
const showItem = id => { anchor = id; drawShelf(); $('#shelf .open')?.focus(); };
async function bringBack(id) { const d = await store.getDoc(id); if (!d) return; delete d.removed; await store.putDoc(d); await readDocs(); }
async function clearOld() { for (const d of await store.removedDocs()) if (Date.now() - d.removed >= KEEP * DAY) await store.removeDoc(d.id); }
async function removedSheet(home) {
  const all = await store.removedDocs(), left = d => Math.max(1, Math.ceil((d.removed + KEEP * DAY - Date.now()) / DAY));
  openSheet('Recently removed', ...(all.length ? all.flatMap(d => [el('h3', { textContent: d.title }), el('p', { textContent: `${count(left(d), 'day')} left to restore this item and its notes.` }), act('reset', 'Restore item', async () => { await bringBack(d.id); hideUndo(); again(); removedSheet(home); }, 'primary full')]) : [el('p', { textContent: 'Nothing was removed in the last 7 days.' })])); if (home) upTo(home);
}
// `seen` holds the marks of an earlier layout pass. They stay true when only the rules change, so they are used again.
let looking = null; const doneLooking = () => { looking?.close(); looking = null; };
async function build(bytes, name, seen) {
  const doc = await openPdf(bytes), out = [], old = seen?.model === MODEL && seen.pages.length === doc.numPages ? seen : null; stage = 'reading the text';
  for (let i = 1; i <= doc.numPages; i++) {
    if (i === 1 || i % 5 === 0 || i === doc.numPages) say(`Reading page ${i} of ${doc.numPages}…`);
    const p = await doc.getPage(i), page = await extractPage(p), seen = old ? old.pages[i - 1] : page.items.length ? await (looking ||= layoutPass()).see(p, page.turn) : { parts: [], marks: [] };
    out.push(seen ? { ...page, ...seen } : page); p.cleanup();
  }
  if (looking?.failed) console.warn('layout pass:', looking.failed);
  stage = 'rebuilding the text'; const data = convert(out, await pageModel()); doc.loadingTask.destroy();
  if (out.every(p => p.parts)) data.layout = { model: MODEL, pages: out.map(({ parts, marks }) => ({ parts, marks })) };
  if (data.title === 'Untitled') data.title = name.replace(/\.pdf$/i, '');
  return data;
}
// The other kinds of files are read by a module of their own, which is loaded when the first one comes.
async function buildAs(kind, bytes, name, encoding) {
  if (!kind) return build(bytes, name); stage = 'reading the text'; say('Reading the text…');
  if (kind === 'epub') return (await import('./book.js')).readBook(bytes, name); if (kind === 'docx') return (await import('./word.js')).readWord(bytes, name);
  const { decodeText, readText } = await import('./plaintext.js'), text = decodeText(bytes, encoding);
  return kind === 'md' ? (await import('./markdown.js')).readMarkdown(text, name) : readText(text, name);
}
// What a file is. Its first bytes say it for a PDF, a book and a Word file, whatever its name; only plain text has to be told by the name.
function kindOf(bytes, name) {
  const is = (...s) => s.every((c, i) => bytes[i] === c), no = (n, text) => { throw Object.assign(new Error(text), { name: n }); };
  const at = new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).indexOf('%PDF'); if (at === 0 || at > 0 && !/\.(txt|md|markdown)$/i.test(name)) return undefined; // a text may speak about PDFs
  if (is(0x50, 0x4b, 3, 4)) { const zip = openZip(bytes); if (zip.has('META-INF/container.xml')) return 'epub'; if (zip.has('word/document.xml') || zip.names.some(n => /^word\/document\d*\.xml$/.test(n))) return 'docx'; no('KindError', 'another archive'); }
  if (is(0xd0, 0xcf, 0x11, 0xe0)) no(/\.docx$/i.test(name) ? 'PasswordException' : 'OldWordError', 'an older Office file');
  if (/\.(md|markdown)$/i.test(name)) return 'md'; if (/\.txt$/i.test(name)) return 'txt';
  const ext = name.match(/\.(pdf|epub|docx)$/i)?.[1]; if (ext) no('BrokenError', `${bytes.length} bytes, not ${ext}`); no('KindError', 'unknown');
}
// Say which step failed and why, so a problem on a tablet can be diagnosed without its console.
let stage = '';
function reason(e) {
  console.error(stage, e);
  if (e?.name === 'PasswordException') return { short: 'needs a password', text: 'This file needs a password. Choose an unlocked copy. Your library has not changed.' };
  if (e?.name === 'ProtectedError') return { short: 'protected by the shop it came from', text: 'This book is protected, so only the app of the shop can open it. Choose an edition without protection.' };
  if (e?.name === 'OldWordError') return { short: 'an older Word file', text: 'This is an older Office file. Open it in Word or Google Docs, save it as .docx, and add that copy.' };
  if (e?.name === 'KindError') return { short: 'not a kind Plainpage can open', text: `Plainpage can open ${KNOWN}.` };
  if (e?.name === 'BinaryError') return { short: 'not a text file', text: 'This file does not hold text, although its name says so.' };
  if (e?.name === 'EncodingError') return { short: 'unknown letters. Add it alone to choose them', text: 'The letters of this file could not be read.' };
  if (e?.name === 'EmptyError') return { short: 'no text inside', text: 'There is no text in this file.' };
  if (e?.name === 'ArchiveError' || e?.name === 'BrokenError') return { short: 'not a complete file', text: 'This file is not complete. Download it again, or choose another file.' };
  if (e?.name === 'ScanError') return { short: 'a scan without text', text: 'This PDF is a scan: it holds pictures of pages, not text. Plainpage cannot read scans yet.' };
  const v = navigator.userAgent.match(/(?:Chrome|Firefox|Version)\/[\d.]+/)?.[0] || navigator.userAgent;
  const text = { 'reading the file': 'The file could not be read. If it is in cloud storage, download it to this device first.', 'saving': 'The article was converted, but it could not be saved. Is there enough free space?' }[stage] || 'Something went wrong while reading this file.';
  return { short: 'could not be read', text, more: `${stage}; ${e?.name || 'Error'}: ${e?.message || e}; ${v}` };
}
function explain(e, name) {
  const { text, more } = reason(e); say('');
  openSheet('Couldn’t add this file', ...(name ? [el('h3', { textContent: name })] : []), el('p', { textContent: text }), ...(more ? [el('p', { className: 'small quiet', textContent: `Details: ${more}` })] : []),
    act('page', 'Choose another file', chooseFiles, 'primary full'), plainBtn('Cancel', () => sheet.close()));
}
const chooseFiles = () => { if (sheet.open) sheet.close(); $('#file').click(); };
const isBook = f => /\.(pdf|epub|docx|txt|md|markdown)$/i.test(f.name) || /^application\/(pdf|epub\+zip|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/.test(f.type);
const asList = files => [...files].map(f => ({ name: f.name, read: async () => new Uint8Array(await f.arrayBuffer()) }));
function addFiles(files) {
  const good = [...files].filter(isBook); if (good.length || !files.length) return addAll(asList(good), files.length - good.length);
  openSheet('Unsupported file', el('p', { textContent: `Plainpage can open ${KNOWN}.` }), act('page', 'Choose other files', chooseFiles, 'primary full'), plainBtn('Cancel', () => sheet.close()));
}
// Put one file in the library. Tells whether it is new, or was here already.
async function take(bytes, name, when, encoding) {
  stage = 'checking the file';
  const kind = kindOf(bytes, name); stage = 'looking in the library';
  const id = store.idOf(bytes), old = await store.getDoc(id); if (old?.removed) { await bringBack(id); hideUndo(); return { id, was: 'new' }; } if (old) return { id, was: 'here' };
  say('Opening the file…'); stage = 'opening the file';
  const data = await buildAs(kind, bytes, name, encoding); if (data.scanned) throw Object.assign(new Error('no text'), { name: 'ScanError' });
  stage = 'saving'; await store.putFile(id, bytes);
  await store.putDoc({ id, title: data.title, name, ...(kind ? { kind } : {}), ...(encoding ? { encoding } : {}), data, v: newest(kind), marks: [], pos: { sec: 0, block: 0 }, opened: when });
  return { id, was: 'new' };
}
// One file opens at once. Several files, or a folder, only go to the library, with a report at the end.
let adding = false, stopAdding = false;
async function addAll(list, other = 0) {
  if (adding || !list.length) return; adding = true; stopAdding = false; $('#stopBtn').hidden = list.length < 2; const now = Date.now();
  try {
    if (list.length === 1) {
      try {
        stage = 'reading the file'; say('Opening the file…'); const bytes = await list[0].read(), r = await take(bytes, list[0].name, now, list[0].encoding); stage = 'showing the article'; await load(r.id); if (r.was === 'here') { told = 'Already in your library'; sayPages(); }
      } catch (e) { e?.name === 'EncodingError' ? lettersSheet(list[0]) : explain(e, list[0].name); }
      return;
    }
    const n = { new: 0, here: 0 }, bad = [], done = el('h3'), busy = () => sheet.open && done.isConnected; let i = 0;
    const tell = () => { done.textContent = `${i} of ${list.length} files checked`; lead = done.textContent + '. '; }; tell();
    openSheet('Adding files', done, el('p', { textContent: 'Reading the text on this device. You can stop and keep finished items.' }), el('button', { className: 'btn full', textContent: 'Stop adding', onclick: () => { stopAdding = true; } }));
    for (const f of list) {
      if (stopAdding) break;
      try { stage = 'reading the file'; say(''); n[(await take(await f.read(), f.name, now - i)).was]++; } catch (e) { bad.push([f.name, reason(e).short]); }
      i++; tell();
    }
    lead = ''; say(''); if (!$('#library').hidden) await readShelf(); const free = busy() || !sheet.open;
    const lines = [n.here && `${count(n.here, 'duplicate')} skipped. Your saved place and notes are unchanged.`, other && `${count(other, 'other file')} skipped. Plainpage can open ${KNOWN}.`, stopAdding && 'Stopped before the last file.'].filter(Boolean);
    if (!free || $('#library').hidden) return say([`${count(n.new, 'item')} added.`, ...lines].join(' '));
    openSheet('Import complete', el('h3', { textContent: `${count(n.new, 'item')} added` }), ...lines.map(t => el('p', { textContent: t })), ...bad.map(([name, why]) => el('p', { className: 'quiet', textContent: `${name}: ${why}.` })),
      el('button', { className: 'btn primary full', textContent: 'View library', onclick: () => sheet.close() }), plainBtn('Choose other files', chooseFiles));
  } finally { doneLooking(); adding = false; lead = ''; $('#stopBtn').hidden = true; if ($('#reader').hidden && list.length === 1) say(''); }
}
// A text file that does not say which letters it uses: the reader sees the first words in each way of reading them, and picks the right one.
async function lettersSheet(f) {
  say(''); const { ENCODINGS, decodeText } = await import('./plaintext.js'), bytes = await f.read(), from = Math.max(0, bytes.findIndex(b => b > 127) - 30);
  const rows = ENCODINGS.map(([v, where]) => { const t = decodeText(bytes.subarray(from, from + 90), v).replace(/\s+/g, ' ').trim(); return el('li', {}, el('button', { onclick: () => { sheet.close(); addAll([{ ...f, encoding: v }]); } }, el('b', { textContent: where }), el('div', { textContent: t }))); });
  openSheet('Which one reads well?', el('p', { textContent: 'This text file does not say which letters it uses. Tap the line without strange signs.' }), el('ul', { className: 'list' }, ...rows), plainBtn('Cancel', () => sheet.close()));
}
// Only where a folder can be chosen: phones and tablets cannot do that from a web page, the Android app can.
const canFolder = !!native?.openFolder || (!native && 'webkitdirectory' in HTMLInputElement.prototype && !/Android|iPhone|iPad|Mobile/.test(navigator.userAgent));
const chooseFolder = () => { if (sheet.open) sheet.close(); native ? native.openFolder() : $('#dir').click(); };
function moreSheet() {
  openSheet('More options', rowsOf([['folder', 'Add a folder', chooseFolder, '', 'Include files in subfolders']]), el('p', { className: 'quiet', textContent: 'For individual files, use Add files. You can select several at once.' }),
    ...(native ? [el('details', {}, el('summary', { textContent: 'Adding from Google Drive or Download' }), el('p', { textContent: 'Google Drive may not be offered when you choose a folder. Tap Add files instead, choose Drive in the menu of the file window and open the folder. Hold your finger on one file, then tap the others or choose Select all.' }),
      el('p', { textContent: 'Android does not allow the main Download folder itself. Open a folder inside it, or choose the files instead.' }))] : []));
}
function folderSheet(name, list, other = 0) {
  const what = name ? [el('h3', { textContent: name })] : [];
  if (!list.length) return openSheet('Nothing to read here', ...what, el('p', { textContent: `Plainpage can open ${KNOWN}. There are none in this folder.` }), act('folder', 'Choose another folder', chooseFolder, 'primary full'), plainBtn('Cancel', () => sheet.close()));
  openSheet('Add this folder?', ...what, el('p', { textContent: `${count(list.length, 'file')} to read, including subfolders. ${other ? `${count(other, 'other file')} will be left out. ` : ''}Duplicates will be skipped.` }),
    act('add', `Add ${count(list.length, 'file')}`, () => { sheet.close(); addAll(list, other); }, 'primary full'), plainBtn('Cancel', () => sheet.close()));
}
async function load(id, hit, stay) {
  rec = await store.getDoc(id); hideUndo();
  if (rec.back) { const { text, ...p } = rec.back; if (text) delete rec.view; rec.pos = { ...p, pct: rec.pos.pct }; delete rec.back; } // closed while looking something up
  const bytes = await store.getFile(id);
  if (rec.v !== newest(rec.kind)) {
    const was = rec.data; say('Updating this article to the newest conversion…'); rec.data = rec.kind ? await buildAs(rec.kind, bytes, rec.name, rec.encoding) : await build(bytes, rec.name, was.layout); doneLooking(); rec.v = newest(rec.kind);
    rec.marks = remap(rec.marks, was.blocks, rec.data.blocks);
    const [here] = remap([{ block: rec.pos.block, s: 0, e: was.blocks[rec.pos.block]?.text.length || 1 }], was.blocks, rec.data.blocks), S = rec.data.sections;
    rec.pos = { ...rec.pos, block: here.block, sec: Math.max(0, S.findIndex(s => here.block >= s.from && here.block <= s.to)) };
    if (rec.seen) { const read = new Set(rec.seen.map(i => was.blocks[i]?.text)); rec.seen = rec.data.blocks.filter(b => read.has(b.text)).map(b => b.id); }
    for (const p of rec.notebook || []) p.from = Math.max(0, S.findIndex(s => s.title === was.sections[p.from]?.title));
  }
  // Articles opened before progress was counted this way: what lies before the saved place was read.
  if (!rec.seen) { rec.seen = rec.data.blocks.filter(b => (rec.pos.pct || 0) >= 0.97 || b.id < rec.pos.block).map(b => b.id); rec.pos.pct = readShare(rec.data, rec.seen); }
  rec.done ??= isRead(rec); // finished before there was a Finish button
  // A finished article opens at the beginning for a new pass, which starts with the first page that is turned.
  afresh = !hit && !stay && isRead(rec); if (afresh) rec.pos = { ...rec.pos, sec: 0, block: rec.data.sections[0].from, at: undefined }; lastPct = pctOf(rec); wasRead = isRead(rec); wayBack = null; told = set.cites === 'hide' && rec.data.blocks.some(b => b.cites?.length) ? 'References are hidden' : ''; sought = ''; unsafe = false; spot = set.stopMark && !hit && !stay && !afresh && begun(rec) ? rec.pos.block : null;
  places.clear(); leaves.clear(); zoom = 1; orig = rec.view === 'pdf'; if (orig) { one = false; if (compare) setCompare(false, true); }
  owned = ownedNotes(rec.data.blocks); peek = false; rec.opened = Date.now(); await store.putDoc(rec); say('');
  // Only a PDF has an original page to show. Pictures of the other files come out of the file when they are needed.
  if (rec.kind && compare) setCompare(false, true); dropPictures(); pdf = rec.kind ? null : await openPdf(bytes); labels = pdf ? await pdf.getPageLabels().catch(() => null) : null; parts = ['epub', 'docx'].includes(rec.kind) ? openZip(bytes) : null;
  mainNav(); $('#reader').hidden = false; document.title = rec.title;
  await loadFonts(); // before the first page is laid out: letters that arrive later would change the number of pages
  applyChrome(); flow.hidden = orig; $('#leaf').hidden = $('#zoom').hidden = !orig; // an article left in the original view opens in it
  if (hit) { if (begun(rec) && !isRead(rec)) { wayBack = { ...rec.pos, text: !orig }; turned = 0; } goTo(hit); }
  else showSection(Math.min(rec.pos.sec, rec.data.sections.length - 1), rec.pos.block, false, rec.pos.at, true);
}
const loadFonts = () => Promise.all([set.font, 'Atkinson'].flatMap(f => ['', 'bold '].map(w => document.fonts.load(`${w}20px ${f}`, 'aąő')))).catch(e => console.warn(e));
// Open the page that holds a search hit and outline the words.
let found = null;
function goTo(h) { found = h.text ? null : h; const i = rec.data.sections.findIndex(s => h.block >= s.from && h.block <= s.to); showSection(i, h.block); openHidden(h.block); }
// Something inside a folded footnote: the page shows its paragraph, so open the footnote itself too.
function openHidden(id) { if (orig) return; const b = rec.data.blocks[id]; if (!shown(b)) b.who ? showAbout() : showNotes([{ id }]); }
let saveT, unsaved = null; const flush = async () => { clearTimeout(saveT); const r = unsaved; unsaved = null; if (r) try { await store.putDoc(r); unsafe = false; } catch (e) { console.error(e); unsaved ??= r; notSaved(); } };
// The article stays open when its place cannot be saved. It is said once, with the place in words.
let unsafe = false;
function notSaved() {
  if (unsafe || sheet.open || $('#reader').hidden) return; unsafe = true;
  openSheet('Your place is not saved', el('p', { textContent: 'The device could not save. Its storage may be full. This article stays open.' }), el('p', { textContent: `You are here: ${whereNow()}` }), act('reset', 'Try again', async () => { sheet.close(); unsafe = false; await flush(); }, 'primary full'), plainBtn('Continue reading', () => sheet.close()));
}
// While the reader is looking something up, the place they came from is stored too: the article opens there the next time.
const save = (wait = 250) => { clearTimeout(saveT); rec.back = wayBack || undefined; unsaved = rec; saveT = setTimeout(flush, wait); };
addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

/* ---------- drawing the text ---------- */
const TAGS = { b: 'b', i: 'i', sup: 'sup', sub: 'sub', s: 's', code: 'code' };
// Same length in, same length out: only ordinary spaces become unbreakable ones.
const keepTogether = t => t.replace(/\b(\p{L}{1,3})\s([<>=≤≥±])\s(?=[-−.\d])/gu, '$1\u00a0$2\u00a0').replace(/\b(Figs?\.|Figure|Table|Eqs?\.|Section|No\.|pp?\.|vol\.)\s(?=\d)/gi, '$1\u00a0').replace(/\bet\sal\b/g, 'et\u00a0al');
// Hyphenated words and number ranges stay on one line. Each piece knows its place in the text.
function pieces(leaf, text, from) {
  const parts = text.split(/([^\s/]*[\p{L}\p{N}][-–−][\p{L}\p{N}][^\s/]*)/u); if (parts.length < 2) { leaf.textContent = text; return; }
  let at = from; for (const p of parts) { if (p) leaf.append(Object.assign(el('span', { textContent: p, className: p.length < 26 && /\S[-–−]\S/.test(p) && !/\s/.test(p) ? 'whole' : '' }), { _s: at, _e: at + p.length })); at += p.length; }
}
// A sign that the PDF draws as a shape, without a letter: a small picture in the line, as large as the words around it.
function signOf({ crop: { page, x, x2, y, y2 }, size, low }) {
  const k = 1 / size, cv = el('canvas', { className: 'sign' }), w = x2 - x + 1, h = y2 - y + 1; cv.crop = { page, x: x - 0.5, x2: x2 + 0.5, y: y - 0.5, y2: y2 + 0.5 }; cv.cssW = w * k * set.size;
  cv.style.width = w * k + 'em'; cv.style.height = h * k + 'em'; cv.style.verticalAlign = -(low + 0.5) * k + 'em'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'a sign of a formula'); return cv;
}
// `from` and `to` draw only a part of the text, for one cell of a table.
function fill(node, b, from = 0, to = b.text.length) {
  // A whole paragraph in bold is tiring and stresses nothing, so it is shown in the normal weight.
  const heavy = b.text.length > 200 && b.marks.filter(m => m.t === 'b').reduce((n, m) => n + m.e - m.s, 0) > b.text.length * 0.8;
  const slanted = b.marks.filter(m => m.t === 'i').reduce((n, m) => n + m.e - m.s, 0), ital = set.ital === 'keep' ? 'i' : b.type === 'ref' || slanted > b.text.length * 0.5 ? null : 'b';
  const t = b.text, view = keepTogether(t), fold = [];
  for (const c of set.cites === 'full' ? [] : b.cites || []) { const h = set.cites === 'hide' ? hidden(t, c) : c; if (h) fold.push({ ...h, cite: c, label: citeLabel(t.slice(c.s, c.e), c.ids.length) }); }
  for (const f of set.notes === 'full' ? [] : b.notes || []) fold.push({ ...(set.notes === 'hide' ? hidden(t, f) || f : f), foot: f, label: 'note ' + f.key });
  // Without the addresses, the raised numbers after the names point to nothing. The menu shows both together.
  if (b.about) for (const m of numbersIn(b)) fold.push({ ...(hidden(t, m) || m), quiet: true });
  const hl = rec.marks.filter(m => m.block === b.id).concat(pick?.ranges.filter(r => r.block === b.id).map(r => ({ ...r, kind: 'pick' })) || [], found?.block === b.id ? [{ s: found.s, e: found.e, kind: 'found' }] : []);
  const cuts = new Set([from, to]);
  for (const m of [...b.marks, ...hl, ...fold]) { cuts.add(m.s); cuts.add(m.e); }
  const pts = [...cuts].filter(p => p >= from && p <= to).sort((a, z) => a - z);
  for (let i = 0; i < pts.length - 1; i++) {
    const s = pts[i], e = pts[i + 1], c = fold.find(c => s >= c.s && e <= c.e);
    if (c) { if (!c.quiet && s === c.s && (c.cite ? set.cites : set.notes) === 'fold') node.append(Object.assign(el('button', { className: 'cite', type: 'button', textContent: c.label }), { cite: c.cite, foot: c.foot, _s: c.s, _e: c.e })); }
    else {
      let n = el('span'); const sign = b.marks.find(m => m.t === 'sign' && m.s <= s && m.e >= e); if (sign) n.append(signOf(sign)); else pieces(n, view.slice(s, e), s); n._s = s; n._e = e; const leaf = n;
      for (const m of b.marks) { const tag = m.t === 'i' ? ital : m.t === 'b' && heavy ? null : TAGS[m.t]; if (m.s <= s && m.e >= e && tag && b.type !== 'heading') n = el(tag, {}, n); }
      for (const m of hl) if (m.s <= s && m.e >= e) { leaf.classList.add('hl', m.id ? 'key' : m.kind); if (m.id) leaf.markId = m.id; }
      const link = b.marks.find(m => m.t === 'a' && m.s <= s && m.e >= e); if (link) { leaf.classList.add('link'); leaf.link = link.to; }
      node.append(n);
    }
    for (const m of hl) if (m.id && m.e === e && m.last && (m.note || m.ink)) node.append(Object.assign(el('button', { className: 'pin', type: 'button', textContent: 'my note' }), { pin: m.id }));
  }
}
// A tapped picture opens large. With a keyboard: Tab to it, then Enter.
function enlarges(n, b) { n.tabIndex = 0; n.classList.add('opens'); n.title = 'Tap to enlarge'; n.setAttribute('role', 'button'); n.onclick = e => { if (pick || !getSelection().isCollapsed) return; e.stopPropagation(); largeSheet(b, n.clientWidth); }; n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); largeSheet(b, n.clientWidth); } }; }
const partName = b => b.text.match(/^\s*(?:(?:supplementary|extended data)\s+)?(?:table|fig(?:ure|\.)?|scheme|box|chart)\s*[\w.-]*\d/i)?.[0].trim() || (b.type === 'table' ? 'Table' : b.type === 'math' ? 'Equation' : 'Picture');
function largeSheet(b, was = 0) {
  hidePick(); const c = b.crop && (b.crop.as || b.crop), ratio = c ? (c.x2 - c.x) / (c.y2 - c.y) : b.w / b.h, box = el('div', { className: 'large', tabIndex: 0 }), pic = c ? el('canvas') : el('img', { alt: b.alt || b.text || 'Picture' }); let by = 1, turnNo = 0;
  pic.setAttribute('aria-label', b.inside || b.text || 'Picture'); if (c) pic.setAttribute('role', 'img'); else pic.src = blobs.get(b.img) || ''; box.append(pic);
  const less = act('zoomout', 'Smaller', () => size(by / 1.5)), more = act('zoomin', 'Larger', () => size(by * 1.5));
  const size = async to => {
    const was = [(box.scrollLeft + box.clientWidth / 2) / (box.scrollWidth || 1), (box.scrollTop + box.clientHeight / 2) / (box.scrollHeight || 1)], token = ++turnNo; by = Math.min(5.1, Math.max(1, to)); less.disabled = by <= 1; more.disabled = by >= 5;
    const w = Math.max(80, Math.min(box.clientWidth, box.clientHeight * ratio)) * by; pic.style.width = w + 'px'; pic.style.height = w / ratio + 'px'; if (token > 1) { box.scrollLeft = was[0] * box.scrollWidth - box.clientWidth / 2; box.scrollTop = was[1] * box.scrollHeight - box.clientHeight / 2; } // it opens at its first column and row
    if (c) { const sharp = el('canvas'); await paint(sharp, b.crop, w).catch(console.error); if (token === turnNo && pic.isConnected) { pic.width = sharp.width; pic.height = sharp.height; pic.getContext('2d').drawImage(sharp, 0, 0); } }
  };
  openSheet(partName(b), box, el('div', { className: 'row' }, less, more, ...(c ? [act('page', 'Original page', atOriginal(b))] : [])), ...(b.text ? [el('p', { className: 'small', textContent: b.text })] : [])); sheet.className = 'big'; size(Math.min(box.clientWidth, box.clientHeight * ratio) < was * 1.2 ? 1.5 : 1); // on a phone the picture already filled the page
}
// Show something on its printed page, with the way back to the text.
const atOriginal = b => jump(() => { if (!orig) { one = false; orig = true; rec.view = 'pdf'; if (compare) setCompare(false, true); flow.hidden = true; $('#leaf').hidden = $('#zoom').hidden = false; } showSection(Math.max(0, rec.data.sections.findIndex(s => b.id >= s.from && b.id <= s.to)), b.id); });
function blockNode(b, W, H) {
  let n;
  if (b.crop) {
    const c = b.crop.as || b.crop, ratio = (c.x2 - c.x) / (c.y2 - c.y), w = Math.min(W, H * 0.72 * ratio, b.type === 'math' ? (c.x2 - c.x) * set.size / 10 : 1e9);
    const cv = el('canvas'); cv.style.width = w + 'px'; cv.style.height = w / ratio + 'px'; cv.crop = b.crop; cv.cssW = w;
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', b.inside || b.text); if (b.type !== 'math') enlarges(cv, b);
    n = el('figure', {}, cv);
    if (b.type !== 'math') { const cap = el('figcaption'); fill(cap, b); n.append(cap); }
  } else if (b.type === 'figure') {
    // A picture from a book or a Word file, or the words that say what could not be shown.
    let pic; if (b.gone) pic = el('p', { className: 'gone', textContent: b.gone }); else { const w = Math.min(W, b.w, H * 0.72 * b.w / b.h); pic = el('img', { alt: b.alt || b.text || 'Picture', width: Math.round(w), height: Math.round(w * b.h / b.w) }); pic.from = b; enlarges(pic, b); }
    const cap = el('figcaption'); fill(cap, b); n = el('figure', {}, pic, ...(b.text ? [cap] : []));
  } else if (b.type === 'table') n = tableNode(b, W);
  else {
    n = el(b.type === 'title' ? 'h1' : b.type === 'heading' ? 'h' + Math.min(4, b.level + 1) : b.type === 'code' ? 'pre' : 'p', { className: b.type });
    fill(n, b);
  }
  if (b.depth) n.style.marginLeft = Math.min(4, b.depth) * 1.4 + 'em'; if (b.lines) n.classList.add('lines'); if (b.gap) n.classList.add('gap');
  n.dataset.b = b.id; return n;
}
// A table that is too wide for the page is read row by row, with the name of the column in front of each cell.
function tableNode(b, W) {
  const cell = (c, tag) => { const n = el(tag); fill(n, b, c.s, c.e); if (c.span) n.colSpan = c.span; if (c.down) n.rowSpan = c.down; return n; }, wideAt = Math.max(...b.rows.map(r => r.reduce((n, c) => n + (c.span || 1), 0)));
  const plain = b.rows.every(r => r.every(c => !c.span && !c.down)), head = b.rows[0].every(c => c.head) && b.rows[0], narrow = wideAt > 2 && W / wideAt < set.size * 5;
  if (!narrow || !plain || b.rows.length < 2) return el('table', { className: W / wideAt < set.size * 6 ? 'dense' : '' }, ...b.rows.map(r => el('tr', {}, ...r.map(c => cell(c, c.head ? 'th' : 'td')))));
  const name = i => head ? b.text.slice(head[i].s, head[i].e).trim() : '';
  return el('div', { className: 'bycell' }, ...(head ? [el('p', { className: 'names' }, ...head.map((c, i) => { const s = cell(c, 'span'); return el('span', {}, ...(i ? [' · '] : []), s); }))] : []), ...b.rows.slice(head ? 1 : 0).map(r => el('div', {}, ...r.filter(c => c.e > c.s).map(c => { const i = r.indexOf(c), n = cell(c, 'p'); if (name(i)) n.dataset.name = name(i) + ': '; return n; }))));
}
let owned = new Set(); const shown = b => !b.who && (b.type !== 'note' || set.notes === 'full' || !owned.has(b.id));
const inSection = (i = sec) => { const s = rec.data.sections[i]; return rec.data.blocks.slice(s.from, s.to + 1).filter(shown); };

const units = i => unitsOf(inSection(i));
function showSection(i, block, last, at, keep) {
  clock.start();
  if (orig) { sec = i; drawnIn = room(); return onLeaf(() => showLeaf({ block: block ?? rec.data.sections[i].from, at, keep })); }
  while (block > 0 && !shown(rec.data.blocks[block])) { block--; at = undefined; } // a footnote opens from the paragraph before it
  sec = i;
  if (one) { const u = units(); para = last ? u.length - 1 : Math.max(0, u.findIndex(u => u.some(b => b.id === block))); }
  render(block, last, at, keep);
}
// Draw again after a change of size or settings. The saved place stays put, so changing back returns to the same page.
const relayout = () => rec && !$('#reader').hidden && render(rec.pos.block, false, rec.pos.at, true);
// Left edge of a character in the text, or null when it is not drawn as text.
function edgeOf(n, at) {
  const x = at === undefined ? null : [...n.querySelectorAll('span,button')].filter(x => x._s <= at && x._e > at).at(-1); if (!x) return null;
  if (x.firstChild?.nodeType !== 3 || x.tagName === 'BUTTON') return x.getClientRects()[0]?.left;
  const r = document.createRange(), i = Math.min(at - x._s, x.firstChild.length - 1); r.setStart(x.firstChild, i); r.setEnd(x.firstChild, i + 1); return r.getClientRects()[0]?.left;
}
// No line is longer than 75 characters or so, however small the letters and the margins are.
const ruler = el('canvas').getContext('2d'), SAMPLE = 'The observers compared each record with an earlier survey of the same place.';
function longest() { ruler.font = `${set.size}px ${set.font}`; return Math.ceil((ruler.measureText(SAMPLE).width / SAMPLE.length + set.size * set.letters * (0.01 + 0.04 * 0.17)) * 73); }
// The size the page was last drawn at. A window that changes around it needs no new drawing.
let drawnIn = ''; const room = () => [$('#page').clientWidth, $('#page').clientHeight, devicePixelRatio, shape()].join();
function render(block, last, at, keep) {
  drawn++; drawnIn = room(); flow.hidden = orig; $('#leaf').hidden = $('#zoom').hidden = !orig;
  if (orig) return onLeaf(() => showLeaf({ block, at, keep }));
  const box = $('#page'), cs = getComputedStyle(box), availW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const H = Math.floor(box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
  // Beside another pane the space is already narrow, so margins shrink with it.
  const side = (compare || nbOpen) && $('#stage').clientWidth > box.clientWidth * 1.3 ? 0.4 : 1;
  const W = Math.floor(Math.min(longest(), Math.max(180, availW * (1 - 2 * set.margin * side / 100)))), gap = 40;
  Object.assign(flow.style, { width: W + 'px', columnWidth: W + 'px', columnGap: gap + 'px', textAlign: edgesFor(W) });
  const list = one ? units()[para] : inSection();
  flow.replaceChildren(...list.map(b => blockNode(b, W, H)));
  step = W + gap; pages = Math.max(1, Math.round((flow.scrollWidth + gap) / step));
  page = last ? pages - 1 : 0;
  if (!last && block != null) { const n = flow.querySelector(`[data-b="${block}"]`); const f = found?.block === block && flow.querySelector('.found'), t = f || n; if (t) page = Math.min(pages - 1, Math.max(0, Math.floor((((f ? null : edgeOf(n, at)) ?? t.getBoundingClientRect().left) - flow.getBoundingClientRect().left + flow.scrollLeft + 5) / step))); }
  countPages(W, H); go(keep); drawPictures(drawn);
}
// How many pages every section takes at this size, so the footer can say how many there are. The other sections are laid out
// out of sight, a little at a time, and the result is kept until the size or a setting changes.
let counts = null, countKey = '';
function countPages(W, H) {
  const { font, size, letters, lines, edges, ital, cites, notes } = set, key = JSON.stringify([rec.id, W, H, one, font, size, letters, lines, edges, ital, cites, notes]);
  if (key === countKey && (!counts || counts[sec]?.[one ? para : 0] === pages)) return;
  countKey = key; counts = null; const token = countPages.now = {}, r = rec, box = flow.cloneNode(false), out = [], gap = 40;
  Object.assign(box.style, { position: 'fixed', left: 0, top: 0, height: flow.clientHeight + 'px', visibility: 'hidden' });
  const jobs = r.data.sections.flatMap((_, i) => { out[i] = []; return (one ? units(i) : [inSection(i)]).map((list, j) => [i, j, list]); });
  const some = () => {
    if (token !== countPages.now) return; if (rec !== r || orig || $('#reader').hidden) { countKey = ''; return; }
    const t = performance.now(); $('#page').append(box);
    while (jobs.length && performance.now() - t < 40) { const [i, j, list] = jobs.shift(); box.replaceChildren(...list.map(b => blockNode(b, W, H))); out[i][j] = Math.max(1, Math.round((box.scrollWidth + gap) / (W + gap))); }
    box.remove(); if (jobs.length) return setTimeout(some, 10);
    counts = out; sayPages();
  };
  setTimeout(some, 60);
}
// The footer says which page this is and how many there are; it is empty for the moment it takes to count them. After a jump it offers the way back, and with one paragraph at a time the way to the full page.
const share = () => rec.done ? 1 : Math.min(0.99, readShare(rec.data, rec.seen)); // only Finish makes it 100
let atEnd = false, wayBack = null, turned = 0;
const allWords = () => rec.data.blocks.reduce((n, b) => n + wordsIn(b), 0), through = () => atEnd ? 100 : Math.min(99, Math.round(stamp().at / (allWords() || 1) * 100));
let told = ''; // said in place of the page until the reader goes on
function sayPages() {
  if (told) $('#count').textContent = told; else if (orig) $('#count').textContent = `Page ${leaf} of ${pdf.numPages}`;
  else if (one && page) { const n = rec.data.sections.map((_, i) => units(i).length); $('#count').textContent = `Paragraph ${n.slice(0, sec).reduce((x, y) => x + y, 0) + para + 1}, continued`; }
  else if (one) { const n = rec.data.sections.map((_, i) => units(i).length), sum = a => a.reduce((x, y) => x + y, 0); $('#count').textContent = `Paragraph ${sum(n.slice(0, sec)) + para + 1} of ${sum(n)}`; }
  else $('#count').textContent = set.stops && page === pages - 1 && !atEnd ? 'End of section. Place saved.' : pageOf();
  $('#what').textContent = rec.title;
  const b = $('#aside'); b.hidden = !wayBack && !one; b.textContent = wayBack ? 'Back to my place' : 'Show full page';
}
function pageOf() {
  if (!counts) return ''; const sum = a => a.reduce((x, n) => x + n, 0);
  return `${sum(counts.slice(0, sec).flat()) + sum(counts[sec].slice(0, one ? para : 0)) + page + 1} of ${sum(counts.flat())}`;
}
// The place in words: the printed page of a PDF, the chapter of a book. It stands in the menu, not beside the text.
function whereNow() {
  const S = rec.data.sections[sec], name = S.title === 'Start' ? rec.title : S.title, b = firstBlock();
  return rec.kind === 'txt' ? `Paragraph ${b + 1} of ${rec.data.blocks.length}` : rec.kind ? name : `Page ${orig ? leaf : rec.data.blocks[b].page} of ${rec.data.stats.pages}`;
}
// At the end, Next becomes Finish.
function ends(first, last) {
  atEnd = last; $('#prev').disabled = first; const b = $('#next'), t = last ? 'Finish' : 'Next'; b.querySelector('span').textContent = t; b.ariaLabel = b.title = last ? 'Finish' : 'Next page'; b.classList.toggle('primary', last); b.classList.toggle('plain', !last);
}
// Go somewhere else in the article, and remember the place for a while.
const jump = fn => () => { sheet.close(); wayBack ??= { ...rec.pos, text: !orig }; turned = 0; fn(); };
// A thin line beside the paragraph where reading stopped, until the page is turned. It stands outside the text, so nothing moves.
let spot = null;
function drawSpot() {
  $('#spot')?.remove(); if (spot === null || orig || one) return; const f = flow.getBoundingClientRect();
  const r = [...flow.querySelector(`[data-b="${spot}"]`)?.getClientRects() || []].find(r => r.right > f.left + 2 && r.left < f.right - 2 && r.height); if (!r) return;
  const n = el('i', { id: 'spot' }); Object.assign(n.style, { left: f.left - 11 + 'px', top: r.top + 'px', height: r.height + 'px' }); $('#page').append(n);
}
function aside() { hidePick(); if (wayBack) { const { text, ...p } = wayBack; rec.pos = p; wayBack = null; if (text && orig) { orig = false; rec.view = undefined; } found = null; spot = p.block; showSection(p.sec, p.block, false, p.at, true); } else setOne(false); }
const setOne = v => { if (one && !v) spot = rec.pos.block; one = v; showSection(sec, rec.pos.block, false, rec.pos.at, true); }; // the place stays put, so switching back shows the same words
function go(keep) {
  flow.scrollLeft = page * step;
  const S = rec.data.sections, n = one ? units().length : 0, first = firstBlock();
  const end = sec === S.length - 1 && page === pages - 1 && (!one || para === n - 1);
  ends(sec === 0 && page === 0 && (!one || para === 0), end);
  if (end) markRead(); // there is no next page to turn to; the article is finished only when the reader says so
  const top = keep ? rec.pos : topOf(first);
  rec.pos = { sec, block: top.block, at: top.at, pct: share() }; sayPages(); save();
  drawSpot(); if (compare) drawOriginal();
}
const visible = () => { if (orig) return blocksOn(leaf).filter(b => { const [y, y2] = spanOn(b, leaf); return y2 > view.y + 2 && y < view.y2 - 2; }); const r = flow.getBoundingClientRect(); return [...flow.children].filter(n => [...n.getClientRects()].some(q => q.right > r.left + 2 && q.left < r.right - 2 && q.width)); };
// The first character on this page.
function topOf(block) {
  if (orig) { const i = places.get(block)?.findIndex(c => c && c.page === leaf && c.y > view.y - 2) ?? -1; return { block, at: i > 0 ? i : undefined }; }
  const f = flow.getBoundingClientRect(), c = caretAt(f.left + 1, f.top + set.size * set.lines / 20); return c && c.block === block ? c : { block, at: undefined }; }
const firstBlock = () => {
  if (orig) { const v = visible().filter(b => b.type !== 'note').map(b => b.id); return v.length ? Math.min(...v) : rec.data.blocks.findLast(b => b.page <= leaf && b.type !== 'note')?.id ?? 0; }
  const v = visible(); return +(v[0]?.dataset.b ?? rec.data.sections[sec].from); };
// Blocks that end on this page count as read once the reader turns forward.
function markRead() {
  const r = flow.getBoundingClientRect(), has = new Set(rec.seen);
  const now = (orig ? visible().filter(b => lastPage(b) === leaf && spanOn(b, leaf)[1] < view.y2 + 3).map(b => b.id) : visible().filter(n => [...n.getClientRects()].every(q => q.left < r.right - 2)).map(n => +n.dataset.b)).filter(i => !has.has(i));
  if (now.length) rec.seen = [...rec.seen, ...now];
}
const turn = d => d > 0 && atEnd ? finishText() : orig ? onLeaf(() => turnNow(d)) : turnNow(d);
async function turnNow(d) {
  told = ''; spot = null;
  const was = stamp(), ms = clock.read(); if (d > 0) { startPass(); markRead(); } if (wayBack && ++turned > 3) wayBack = null; // the reader has gone on from here
  await (orig ? moveLeaf(d) : move(d));
  if (!orig || was.leaf !== leaf) { if (d > 0) logPage(was, orig ? 0 : stamp().at, ms); clock.start(); }
}
// A finished article that is read again starts a new pass with the first page that is turned.
function startPass() { if (!afresh) return; afresh = false; rec.done = false; rec.seen = []; rec.pass = (rec.pass || 0) + 1; lastPct = 0; wasRead = false; }
function finishText() {
  hidePick(); wayBack = null; const was = stamp(), ms = clock.read(); startPass(); markRead(); rec.done = true; rec.pos.pct = share(); logPage(was, allWords(), ms); clock.start(); sayPages(); save(0);
  openSheet('Finished', el('h3', { textContent: rec.title }), el('p', { textContent: 'You have reached the end. Your marks and notes stay saved.' }), act('library', 'Back to Library', () => { sheet.close(); showLibrary(); }, 'primary full'),
    act('reset', 'Reread', () => { sheet.close(); afresh = true; showSection(0, rec.data.sections[0].from); }, 'full'), plainBtn('Stay on this page', () => sheet.close()));
}
function move(d) {
  hidePick(); found = null;
  const S = rec.data.sections, n = one ? units().length : 0;
  if (page + d >= 0 && page + d < pages) { page += d; return go(); }
  if (one && para + d >= 0 && para + d < n) { para += d; return render(null, d < 0); }
  if (S[sec + d]) showSection(sec + d, S[sec + d].from, d < 0);
}

/* ---------- what was read, and for how long ---------- */
const getLog = () => load0('plainpage-log', {}), putLog = l => localStorage.setItem('plainpage-log', JSON.stringify(l)), getDays = () => load0('plainpage-days', {});
const getVisits = () => load0('plainpage-visits', []), putVisits = v => localStorage.setItem('plainpage-visits', JSON.stringify(v.slice(-5000))), getCleared = () => load0('plainpage-cleared', []);
let lastPct = 0, wasRead = false, afresh = false; // percent read at the last page that counted; read to the end before; opened again from the start
// Time on this page. It stands still while a menu or a note is open, and while the app is out of sight.
const clock = {
  ms: 0, since: null, read() { return this.ms + (this.since === null ? 0 : Date.now() - this.since); }, stop() { this.ms = this.read(); this.since = null; },
  go() { if (this.since === null && !document.hidden && !sheet.open) this.since = Date.now(); }, start() { this.ms = 0; this.since = null; this.go(); },
};
sheet.addEventListener('close', () => clock.go());
const wordsIn = b => b.type === 'note' ? 0 : b.crop || b.img ? 30 : b.text.split(/\s+/).length;
// Where this page starts, counted in words from the start of the article. On the original page: how many words the page holds.
function stamp() {
  const B = rec.data.blocks;
  if (orig) return { leaf, words: blocksOn(leaf).reduce((n, b) => { const all = (places.get(b.id) || []).filter(Boolean); return n + wordsIn(b) * (all.length ? all.filter(c => c.page === leaf).length / all.length : 1); }, 0) };
  const top = topOf(firstBlock()), b = B[top.block]; return { at: B.slice(0, top.block).reduce((n, x) => n + wordsIn(x), 0) + (b.text ? wordsIn(b) * Math.min(1, (top.at || 0) / b.text.length) : 0) };
}
// The page goes into the log, the visit and the weekly goal. Nothing about it shows in the article.
function logPage(was, to, ms) {
  const words = was.words ?? to - was.at, time = timeFor(words, ms); if (time === null) return;
  const pct = pctOf(rec); if (!time) { putLog(addPage(getLog(), dayKey(new Date()), rec.id, words, ms)); lastPct = pct; return; }
  const pieces = splitDays(Date.now(), time); let log = getLog(), goal = weekly();
  pieces.forEach((p, i) => { log = addPage(log, p.day, rec.id, words * p.ms / time, p.ms, i === pieces.length - 1 ? 1 : 0); goal = credit(goal, p.day, p.ms, newId); });
  putLog(log); putGoal(goal); putVisits(addVisit(getVisits(), { t: rec.id, from: lastPct, to: pct, pass: rec.pass || 0, fin: pct >= 100 && !wasRead }, pieces, newId)); lastPct = pct; wasRead = pct >= 100;
}
// The last page has no next page to turn to, so it is counted when the reader leaves it.
function leavePage() {
  if (!rec || $('#reader').hidden) return; if (atEnd) logPage(stamp(), allWords(), clock.read()); clock.start();
}
addEventListener('visibilitychange', () => { if (document.hidden) { clock.stop(); if (atEnd) leavePage(); } else clock.go(); });

/* ---------- the original page, with the same marks ---------- */
const MOST = 5; let zoom = 1; // 1 shows the page at its normal size
let orig = false, leaf = 1, view = null, leafQ = Promise.resolve(); const leaves = new Map(), places = new Map();
// Pages are drawn one after the other, however fast they are turned.
const onLeaf = fn => { const r = rec; return leafQ = leafQ.then(() => orig && rec === r ? fn() : null).catch(console.error); };
const boxesOn = (b, no) => (b.made ? [] : b.crop ? [b.crop, ...b.boxes] : b.boxes).filter(x => x.page === no);
const blocksOn = no => rec.data.blocks.filter(b => boxesOn(b, no).length);
const spanOn = (b, no) => { const q = boxesOn(b, no); return [Math.min(...q.map(x => x.y)), Math.max(...q.map(x => x.y2))]; };
const lastPage = b => Math.max(...b.boxes.map(x => x.page));
// The words of a page, and the area it uses: white edges are left out so that the print is larger.
async function leafOf(no) {
  if (leaves.has(no)) return leaves.get(no);
  const p = await pdf.getPage(no), vp = p.getViewport({ scale: 1 }), items = itemsOf(await p.getTextContent(), vp), k = 300 / vp.width, cv = el('canvas'); cv.width = 300; cv.height = Math.ceil(vp.height * k);
  const g = cv.getContext('2d', { willReadFrequently: true }); await p.render({ canvas: cv, canvasContext: g, viewport: p.getViewport({ scale: k }) }).promise;
  const px = g.getImageData(0, 0, cv.width, cv.height).data; let a = cv.width, b = 0, c = cv.height, d = 0;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const i = (y * cv.width + x) * 4; if (px[i] + px[i + 1] + px[i + 2] < 735) { if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; } }
  const box = b > a && d > c ? { x: Math.max(0, a / k - 8), x2: Math.min(vp.width, (b + 1) / k + 8), y: Math.max(0, c / k - 8), y2: Math.min(vp.height, (d + 1) / k + 8) } : { x: 0, y: 0, x2: vp.width, y2: vp.height };
  const out = { items, box, width: vp.width }; leaves.set(no, out); return out;
}
async function placesOf(b) {
  if (places.has(b.id)) return places.get(b.id); const all = [];
  if (!b.made) for (const no of new Set(b.boxes.map(x => x.page))) all.push(...printed((await leafOf(no)).items, b.boxes.filter(x => x.page === no), no));
  const out = place(b.text, all); places.set(b.id, out); return out;
}
async function showLeaf({ no, block, at, keep, end, step: to, pan }) {
  const r = rec, stale = () => rec !== r || !orig; let y = null, x = null;
  if (block != null) {
    const b = rec.data.blocks[block], c = (await placesOf(b)).slice(found?.block === block ? found.s : at || 0).find(Boolean), q = c || (b.crop ?? b.boxes[0]);
    no = q?.page ?? b.page; y = q?.y; x = q?.x;
  }
  const { box, width, items } = await leafOf(no); for (const b of blocksOn(no)) await placesOf(b); if (stale()) return;
  const P = $('#page'), cs = getComputedStyle(P), W = P.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), H = P.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const w = box.x2 - box.x, h = box.y2 - box.y, most = 1.4 * W / width, k = Math.min(most, W / w, set.fit === 'page' ? H / h : 9) * zoom, steps = stepsOf(h * k, H, 20 * k);
  const cur = to ?? (pan ? Math.max(0, steps.findLastIndex(t => (within(pan.y, box.y, box.y2, H / k) - box.y) * k >= t - 1)) : y === null ? (end ? steps.length - 1 : 0) : Math.max(0, steps.findLastIndex(t => (y - box.y) * k >= t - 1))), cutAt = box.y + steps[cur] / k, top = pan ? within(pan.y, box.y, box.y2, H / k) : steps[cur] ? Math.min(cutAt, ...items.filter(i => i.y - i.size < cutAt && i.y + i.size * 0.3 > cutAt).map(i => i.y - i.size)) : cutAt; // never start in the middle of a line
  const low = Math.min(box.y2, top + H / k), foot = zoom > 1 || cur === steps.length - 1 ? low : Math.max(low - 14, Math.min(low, ...items.filter(i => i.y - i.size * 0.8 < low && i.y + i.size * 0.25 > low).map(i => i.y - i.size * 0.9)));
  // Zoomed in, only part of the width fits. Turning pages keeps the same part; a jump to a word shows that word.
  const wide = Math.min(w, W / k); let left = pan ? pan.x : view && zoom > 1 ? view.x : box.x; if (!pan && x !== null && (x < left || x > left + wide - 40 / k)) left = x - 12;
  left = within(left, box.x, box.x2, wide);
  const v = { x: left, x2: left + wide, box, y: top, y2: foot, k, page: no }, cv = el('canvas', { ariaLabel: `Original page ${no}` }); cv.setAttribute('role', 'img');
  Object.assign(cv.style, { width: wide * k + 'px', height: (v.y2 - v.y) * k + 'px' }); await paint(cv, v, wide * k); if (stale()) return;
  view = v; leaf = no; page = cur; pages = steps.length; $('#leaf').replaceChildren(cv, el('div', { id: 'over' })); Object.assign($('#leaf').style, { width: wide * k + 'px', transform: '' }); $('#zoomOut').disabled = zoom <= 1; $('#zoomIn').disabled = zoom >= MOST; drawOver(); atLeaf(keep, block);
}
async function moveLeaf(d) {
  hidePick(); found = null;
  if (page + d >= 0 && page + d < pages) return showLeaf({ no: leaf, step: page + d });
  if (leaf + d >= 1 && leaf + d <= pdf.numPages) return showLeaf({ no: leaf + d, end: d < 0 });
}
// Zoom so that the point of the page under (cx, cy) stays where it is.
function zoomTo(z, cx, cy) {
  z = z < 1.08 ? 1 : Math.min(MOST, z);
  return onLeaf(() => {
    if (!view) return; const P = $('#page').getBoundingClientRect(), cs = getComputedStyle($('#page')), k = view.k * z / zoom; cx ??= P.left + P.width / 2; cy ??= P.top + P.height / 2;
    const l = P.left + parseFloat(cs.paddingLeft), t = P.top + parseFloat(cs.paddingTop), room = P.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), was = (view.x2 - view.x) * view.k;
    const px = view.x + (cx - l - (room - was) / 2) / view.k, py = view.y + (cy - t) / view.k; hidePick(); zoom = z;
    return showLeaf({ no: leaf, pan: { x: px - (cx - l) / k, y: py - (cy - t) / k } });
  });
}
const slide = (dx, dy) => onLeaf(() => { hidePick(); return showLeaf({ no: leaf, pan: { x: view.x + dx / view.k, y: view.y + dy / view.k } }); });
function atLeaf(keep, went) {
  const S = rec.data.sections, there = went != null && rec.data.blocks[went].type !== 'note', first = there ? went : firstBlock(), N = pdf.numPages; sec = Math.max(0, S.findIndex(s => first >= s.from && first <= s.to));
  ends(leaf === 1 && page === 0, leaf === N && page === pages - 1); if (atEnd) markRead();
  const top = keep ? rec.pos : there ? { block: went } : topOf(first); rec.pos = { sec, block: top.block, at: top.at, pct: share() }; sayPages(); save();
}
// Highlights, the picked sentence, a search hit and note buttons, drawn over the printed words.
function drawOver() {
  const over = $('#over'); if (!over) return; const { x, y, y2, k } = view, out = [];
  const put = (r, cls, id) => { if (r.y2 < y || r.y > y2) return; const n = el('i', { className: 'hl ' + cls }); if (id) n.dataset.mark = id; Object.assign(n.style, { left: (r.x - x) * k - 1 + 'px', top: (r.y - y) * k + 'px', width: (r.x2 - r.x) * k + 2 + 'px', height: (r.y2 - r.y) * k + 'px' }); out.push(n); };
  const all = [...rec.marks.map(m => ({ ...m, cls: 'key' })), ...(pick?.ranges || []).map(r => ({ ...r, cls: 'pick' })), ...(found ? [{ ...found, cls: 'found' }] : [])];
  for (const m of all) {
    const p = places.get(m.block); if (!p) continue; const rects = rectsOf(p, m.s, m.e, leaf); rects.forEach(r => put(r, m.cls, m.id));
    const z = m.id && m.last && (m.note || m.ink) && p.slice(m.s, m.e).findLast(Boolean);
    if (z && z.page === leaf && z.y >= y - 2 && z.y < y2) { const b = el('button', { className: 'pin', type: 'button', textContent: 'my note' }); b.pin = m.id; Object.assign(b.style, { left: Math.min((z.x2 - x) * k + 2, (view.x2 - x) * k - 60) + 'px', top: (z.y - y) * k - 6 + 'px' }); out.push(b); }
  }
  over.replaceChildren(...out);
}
// The text under a point on the original page. `near` also accepts the white space around a line.
function wordAt(cx, cy, near) {
  const q = $('#over')?.getBoundingClientRect(); if (!q || !view) return null;
  return nearest(blocksOn(leaf).map(b => [b.id, places.get(b.id) || []]), leaf, view.x + (cx - q.left) / view.k, view.y + (cy - q.top) / view.k, near ? 60 : 6, near ? 9 : 4);
}
$('#leaf').addEventListener('click', e => {
  const p = e.target.closest('.pin'); if (p) return noteSheet(p.pin);
  if (Date.now() - held < 500) return; if (pick) return hidePick();
  const o = wordAt(e.clientX, e.clientY); if (!o) return; const b = rec.data.blocks[o.block], inside = c => o.on >= c.s && o.on < c.e;
  const cite = b.cites?.find(inside), foot = b.notes?.find(inside), mine = rec.marks.find(m => m.block === o.block && inside(m));
  if (cite) return showRefs(cite); if (foot) return showNotes([foot]); if (mine) return pickMark(mine.id);
  setPick([{ block: o.block, ...sentenceAt(b, o.on) }]);
});
// Select exact words: drag with the mouse, or hold a finger still for a moment and then drag.
let hold = null, held = 0;
$('#leaf').addEventListener('pointerdown', e => { if (e.pointerType === 'pen' || e.button || e.target.closest('.pin')) return; hold = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), on: e.pointerType === 'mouse' }; });
$('#leaf').addEventListener('pointermove', e => {
  if (!hold || e.pointerId !== hold.id) return; const far = Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 12;
  if (!hold.on) { if (Date.now() - hold.t > 450) hold.on = true; else { if (far) hold = null; return; } }
  if (far) { hold.moved = true; fingers.clear(); }
});
$('#leaf').addEventListener('pointerup', e => { const h = hold; hold = null; if (!h?.moved) return; held = Date.now(); hidePick(); const r = strokeRanges([[h.x, h.y], [e.clientX, e.clientY]]); if (r.length) setPick(r); });
$('#leaf').addEventListener('pointercancel', () => { hold = null; });
function setView(v) {
  hidePick(); const at = rec.pos; if (v === 'pdf') { one = false; } orig = v === 'pdf'; rec.view = orig ? 'pdf' : undefined;
  if (compare !== (v === 'both')) { compare = v === 'both'; if (compare) closeNotebook(true); origPage = 0; $('#original').hidden = !compare; $('#stage').classList.toggle('compare', compare); }
  flow.hidden = orig; $('#leaf').hidden = $('#zoom').hidden = !orig; showSection(at.sec, at.block, false, at.at);
}

/* ---------- pictures cut from the PDF ---------- */
// A table printed sideways is shown turned: `as` is its place on the page once the page is turned.
async function paint(cv, { page, turn, as, ...c }, cssW) {
  const p = await pdf.getPage(page), crop = as || c, scale = cssW * Math.min(3, devicePixelRatio * 1.25) / (crop.x2 - crop.x), vp = p.getViewport({ scale, rotation: (p.rotate + (turn || 0)) % 360, offsetX: -crop.x * scale, offsetY: -crop.y * scale });
  cv.width = Math.round((crop.x2 - crop.x) * scale); cv.height = Math.round((crop.y2 - crop.y) * scale);
  await p.render({ canvas: cv, canvasContext: cv.getContext('2d'), viewport: vp }).promise;
}
// Pictures of books and Word files. They are shown as pictures only, so nothing in them can run or load anything.
let parts = null; const blobs = new Map(); const dropPictures = () => { for (const u of blobs.values()) URL.revokeObjectURL(u); blobs.clear(); };
async function drawImages(token, within) {
  for (const im of within.querySelectorAll('img')) { const f = im.from, zip = parts; if (token !== drawn || !f || !zip) return; try { if (!blobs.has(f.img)) { const b = await zip.read(f.img); if (parts !== zip) return; blobs.set(f.img, URL.createObjectURL(new Blob([b], { type: f.kind }))); } im.src = blobs.get(f.img); } catch (e) { console.error(e); } }
}
async function drawPictures(token, within = flow) { drawImages(token, within); for (const cv of within.querySelectorAll('canvas')) { if (token !== drawn) return; try { await paint(cv, cv.crop, cv.cssW); } catch (e) { console.error(e); } } }

let origPage = 0, origBusy = Promise.resolve();
function drawOriginal() {
  const ids = visible().map(n => +n.dataset.b), blocks = ids.map(i => rec.data.blocks[i]).filter(b => !b.made), first = blocks[0]; if (!first) return;
  origBusy = origBusy.then(async () => {
    const no = first.page, cv = $('#origcv'), size = (await pdf.getPage(no)).getViewport({ scale: 1 });
    $('#orignum').textContent = `Original page ${no} of ${pdf.numPages}`;
    if (origPage !== no + '@' + cv.clientWidth) { await paint(cv, { page: no, x: 0, y: 0, x2: size.width, y2: size.height }, cv.clientWidth || 500); origPage = no + '@' + cv.clientWidth; }
    const pc = (v, t) => v / t * 100 + '%';
    $('#origmarks').replaceChildren(...blocks.flatMap(b => b.crop ? [b.crop, ...b.boxes] : b.boxes).filter(x => x.page === no).map(x => { const i = el('i'); Object.assign(i.style, { left: pc(x.x - 3, size.width), top: pc(x.y - 1, size.height), width: pc(x.x2 - x.x + 6, size.width), height: pc(x.y2 - x.y + 3, size.height) }); return i; }));
    $('#origmarks i')?.scrollIntoView({ block: 'nearest' });
  }).catch(console.error);
}
function setCompare(on, quiet) { if (on) closeNotebook(true); compare = on; origPage = 0; $('#original').hidden = !on; $('#stage').classList.toggle('compare', on); if (!quiet) relayout(); }

/* ---------- full screen, page buttons, notebook ---------- */
let full = false, nbOpen = false, peek = false; // peek: the bar was called up with a swipe
const barHidden = () => (full || !set.buttons) && !peek;
function applyChrome() {
  $('#reader').classList.toggle('full', full); $('#reader').classList.toggle('bare', barHidden());
  $('#dots').hidden = $('#exitFull').hidden = !full || $('#reader').hidden;
}
function setFull(on) { if (full === on) return; full = on; peek = false; native?.fullscreen(on); applyChrome(); if (!on) setTimeout(settle, 800); } // no new layout: the page must stay the same page
// Full screen also hides the bars of the device, a moment later, and the window grows. The room that is won stays empty: a taller
// page would hold other words and have another number. `usual` is how high the window is with the bars, for each width.
const usual = new Map(); let won = 0;
const keepRoom = px => { won = px; $('#reader').style.setProperty('--won', px + 'px'); };
function fitFull() { if ((full || won) && usual.has(innerWidth)) keepRoom(Math.max(0, innerHeight - usual.get(innerWidth))); } // at once, before anything is drawn
function settle() {
  if (!full) { usual.set(innerWidth, innerHeight); if (won) keepRoom(0); }
  const typing = sheet.open && /TEXTAREA|INPUT/.test(document.activeElement?.tagName); // the keyboard takes room only for a while
  if (rec && !$('#reader').hidden && !typing && room() !== drawnIn) placeNotebook();
}
function showBar(on) { if (on === peek || (on && !barHidden())) return; peek = on; hidePick(); applyChrome(); } // no new layout: the text must not move
let fullSince = 0;
function toggleFull() {
  const on = !full;
  // Ask the browser to hide its own bars, but never wait for it: some browsers refuse or do not answer.
  if (!native) try { const r = on ? document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }) : document.fullscreenElement && document.exitFullscreen(); r?.catch?.(e => console.warn(e)); } catch (e) { console.warn(e); }
  setFull(on); if (on) turnHint();
}
// Leaving by a system gesture or Esc brings the bars back; an instant refusal by the browser does not.
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) fullSince = Date.now(); else if (full && Date.now() - fullSince > 1000 && !$('#reader').hidden) setFull(false); });
function turnHint() {
  if (localStorage.getItem('plainpage-hint2')) return; localStorage.setItem('plainpage-hint2', '1');
  openSheet('Turning pages', el('p', { textContent: 'Swipe left for the next page and right to go back.' }), el('p', { textContent: 'Swipe up to see the page count and the page buttons. Swipe down to hide them.' }), ...(full ? [el('p', { textContent: 'At the top right are the button to exit full screen, and the button with three lines that opens the menu.' })] : []));
}
function toggleButtons() { set.buttons = !set.buttons; peek = false; applySettings(); applyChrome(); placeNotebook(); if (!set.buttons) turnHint(); }
const shape = () => innerWidth >= innerHeight ? 'wide' : 'tall';
const nb = createNotebook($('#notebook'), {
  changed: b => { rec.notebook = b; save(1500); }, close: () => closeNotebook(), section: () => sec,
  move: () => { const o = ['right', 'bottom', 'left', 'top']; set.side = { ...set.side, [shape()]: o[(o.indexOf(set.side[shape()]) + 1) % 4] }; applySettings(); placeNotebook(); },
});
function placeNotebook() { $('#stage').dataset.side = nbOpen ? set.side[shape()] : ''; relayout(); if (nbOpen) nb.draw(); }
function openNotebook(k) { hidePick(); if (compare) { compare = false; $('#original').hidden = true; $('#stage').classList.remove('compare'); } nbOpen = true; $('#notebook').hidden = false; placeNotebook(); nb.open(rec.notebook ||= [], k); }
function closeNotebook(quiet) { if (!nbOpen) return; nbOpen = false; $('#notebook').hidden = true; $('#stage').dataset.side = ''; if (!quiet) relayout(); }

/* ---------- picking and marking text ---------- */
function offsetOf(node, off) {
  let n = node.nodeType === 3 ? node.parentElement : node.childNodes[off] || node;
  while (n && n !== flow && n._s === undefined) n = n.parentElement;
  if (!n || n === flow) return null;
  return { block: +n.closest('[data-b]').dataset.b, at: n.cite ? n._s : n._s + (node.nodeType === 3 ? off : 0) };
}
function rangesFrom(sel) {
  const r = sel.getRangeAt(0), a = offsetOf(r.startContainer, r.startOffset); let z = offsetOf(r.endContainer, r.endOffset);
  return a ? rangesBetween(a, z) : [];
}
function rangesBetween(a, z) {
  const B = rec.data.blocks;
  if (!z || (z.block === a.block && z.at <= a.at)) z = { block: a.block, at: B[a.block].text.length };
  const out = [];
  for (let i = a.block; i <= z.block; i++) { const s = i === a.block ? a.at : 0, e = i === z.block ? z.at : B[i].text.length; if (e > s && B[i].type !== 'math' && (i === a.block || shown(B[i]))) out.push({ block: i, s, e }); }
  return wholeWords(out);
}
// Fingers are imprecise: snap both ends to whole words.
function wholeWords(out) {
  const B = rec.data.blocks, word = c => c && /[\p{L}\p{N}'’]/u.test(c);
  for (const q of out) {
    const t = B[q.block].text;
    while (q.s < q.e && /\s/.test(t[q.s])) q.s++; while (q.e > q.s && /\s/.test(t[q.e - 1])) q.e--;
    while (word(t[q.s]) && word(t[q.s - 1])) q.s--; while (word(t[q.e - 1]) && word(t[q.e])) q.e++;
  }
  return out.filter(q => q.e > q.s);
}
function sentenceAt(b, off) {
  if (b.rows) { const c = b.rows.flat().find(c => off >= c.s && off <= c.e); if (c) return { s: c.s, e: c.e }; }
  const t = b.text; let from = 0;
  // Do not end a sentence at an abbreviation or an initial.
  for (const m of t.matchAll(/[.!?]['”"’)\]]*(?:\s*\[[\d,\s–-]+\])?\s+(?=[\p{Lu}\d“"‘([])/gu)) {
    const before = t.slice(Math.max(0, m.index - 6), m.index + 1);
    if (/(?:\b(?:al|e\.g|i\.e|cf|vs|Fig|Figs|Eq|Dr|Prof|No|pp|vol|Tab|Sec)|\b\p{Lu})\.$/u.test(before)) continue;
    const end = m.index + m[0].length; if (off < end) return { s: from, e: m.index + m[0].trimEnd().length }; from = end;
  }
  return { s: from, e: t.length };
}
const redraw = ids => { if (orig) return drawOver(); for (const id of new Set(ids)) { const n = flow.querySelector(`[data-b="${id}"]`); if (!n) continue; if (rec.data.blocks[id].rows) { n.replaceWith(blockNode(rec.data.blocks[id], parseFloat(flow.style.width), 0)); continue; } const t = n.querySelector('figcaption') || n; if (t.tagName === 'FIGURE') continue; t.replaceChildren(); fill(t, rec.data.blocks[id]); drawPictures(drawn, t); } flow.scrollLeft = page * step; };
function setPick(ranges, group) {
  const old = pick?.ranges || []; pick = { ranges, group }; redraw([...old, ...ranges].map(r => r.block));
  const act = n => marker.querySelector(`[data-act=${n}]`), noted = group && rec.marks.some(m => m.id === group && (m.note || m.ink));
  act('highlight').hidden = !!group; act('remove').hidden = !group; act('note').lastChild.textContent = noted ? 'Open note' : 'Add note'; marker.hidden = false; marker.classList.remove('top');
  const pr = $('#page').getBoundingClientRect(); marker.style.left = pr.left + pr.width / 2 + 'px'; marker.style.maxWidth = pr.width - 16 + 'px'; marker.style.setProperty('--low', innerHeight - pr.bottom + 12 + 'px'); marker.style.setProperty('--high', pr.top + 8 + 'px');
  const box = marker.getBoundingClientRect();
  if ([...$('#page').querySelectorAll('.pick')].some(n => [...n.getClientRects()].some(q => q.bottom > box.top && q.left >= 0 && q.left < innerWidth))) marker.classList.add('top');
}
function hidePick() { const old = pick?.ranges || []; pick = null; byKeys = false; marker.hidden = true; if (rec && old.length) redraw(old.map(r => r.block)); }
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function highlight(ranges, wait) {
  const before = rec.marks; rec.marks = addMark(before, ranges, newId());
  save(wait); redraw([...ranges, ...before.filter(m => !rec.marks.includes(m))].map(r => r.block));
}
// A note gets a highlight of its own, also when its words were highlighted before.
function markForNote() {
  const { ranges } = pick, id = newId(); rec.marks = [...rec.marks, ...ranges.map((r, i) => ({ ...r, id, kind: 'key', last: i === ranges.length - 1 }))];
  save(); hidePick(); redraw(ranges.map(r => r.block)); return id;
}
function pickMark(id) { setPick(rec.marks.filter(m => m.id === id).map(({ block, s, e }) => ({ block, s, e })), id); }
function removeMark(id) { const ids = rec.marks.filter(m => m.id === id).map(m => m.block); rec.marks = rec.marks.filter(m => m.id !== id); save(); redraw(ids); }

let down = null;
flow.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; });
flow.addEventListener('click', e => {
  const c = e.target.closest('.cite'), p = e.target.closest('.pin');
  if (c) return c.foot ? showNotes([c.foot]) : showRefs(c.cite);
  if (p) return noteSheet(p.pin);
  const l = e.target.closest('.link'); if (l && !pick && !l.closest('.hl') && getSelection().isCollapsed && !(down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12)) return linkSheet(l.link);
  if (!getSelection().isCollapsed) return;
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) return;
  if (pick) return hidePick();
  const s = e.target.closest('span'); if (!s || s._s === undefined) return;
  const mine = s.closest('.hl')?.markId; if (mine) return pickMark(mine);
  const pos = document.caretPositionFromPoint?.(e.clientX, e.clientY), r = pos ? { n: pos.offsetNode, o: pos.offset } : (q => q && { n: q.startContainer, o: q.startOffset })(document.caretRangeFromPoint?.(e.clientX, e.clientY));
  const o = r && offsetOf(r.n, r.o); if (!o) return;
  setPick([{ block: o.block, ...sentenceAt(rec.data.blocks[o.block], o.at) }]);
});
// A dragged or long-press selection becomes a pick once it settles.
let selT; document.addEventListener('selectionchange', () => { clearTimeout(selT); selT = setTimeout(takeSelection, 700); });
document.addEventListener('pointerup', () => { clearTimeout(selT); selT = setTimeout(takeSelection, 250); });
function takeSelection() {
  const s = getSelection(); if (!rec || sheet.open || s.isCollapsed || !flow.contains(s.anchorNode)) return;
  const r = rangesFrom(s); if (!r.length) return; s.removeAllRanges(); setPick(r);
}
flow.addEventListener('scroll', () => { if (Math.abs(flow.scrollLeft - page * step) > 1) flow.scrollLeft = page * step; });
// The words of the article, with the references as printed.
const pickedText = () => pick.ranges.map(r => rec.data.blocks[r.block].text.slice(r.s, r.e)).join('\n');
async function copyPick() {
  const words = pickedText(); hidePick(); let done = true;
  try { await navigator.clipboard.writeText(words); } catch { // no permission, or a page without a safe connection
    const box = el('textarea', { value: words }); box.style.position = 'fixed'; box.style.opacity = 0; document.body.append(box); box.select(); done = document.execCommand('copy'); box.remove(); }
  told = done ? 'Copied' : 'Could not copy'; sayPages();
}
document.addEventListener('copy', e => { if (!pick || sheet.open || !getSelection().isCollapsed) return; e.preventDefault(); e.clipboardData.setData('text/plain', pickedText()); told = 'Copied'; sayPages(); });
// Marking with the keyboard: M picks the first sentence of the page, the arrows go on by one, Enter highlights it.
let byKeys = false;
function pickKey(d) {
  const seen = visible().map(n => orig ? n.id : +n.dataset.b).filter(i => { const b = rec.data.blocks[i]; return b.text && b.type !== 'math'; }); if (!seen.length) return;
  const cut = (i, at) => ({ block: i, ...sentenceAt(rec.data.blocks[i], at) }), now = byKeys && pick?.ranges[0]; let next;
  if (!now || !d) { const t = topOf(seen[0]); next = cut(seen[0], t.at || 0); }
  else if (d > 0) { const rest = rec.data.blocks[now.block].text.slice(now.e), more = rest.search(/\S/); next = more >= 0 ? cut(now.block, now.e + more) : seen[seen.indexOf(now.block) + 1] !== undefined ? cut(seen[seen.indexOf(now.block) + 1], 0) : null; }
  else { const before = rec.data.blocks[now.block].text.slice(0, now.s).trimEnd().length, up = seen[seen.indexOf(now.block) - 1]; next = before ? cut(now.block, before - 1) : up !== undefined ? cut(up, rec.data.blocks[up].text.length) : null; }
  if (next) { setPick([next]); byKeys = true; }
}
marker.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !pick) return;
  if (b.dataset.act === 'highlight') { const r = pick.ranges; hidePick(); highlight(r); }
  else if (b.dataset.act === 'copy') copyPick();
  else if (b.dataset.act === 'note') pick.group ? noteSheet(pick.group) : noteSheet(markForNote(), true);
  else if (b.dataset.act === 'remove') { const g = pick.group; hidePick(); removeMark(g); } else hidePick();
});

/* ---------- sheets ---------- */
// One window at a time: a step inside it replaces what it shows, and Close, Escape or Back returns to the step before.
let up = null; const upTo = fn => { up = fn; }, dismiss = () => up ? up() : sheet.close();
function openSheet(title, ...kids) {
  up = null; sheet.className = ''; $('#sheetbody').replaceChildren(el('div', { className: 'sheethead' }, el('h2', { textContent: title, tabIndex: -1 }), only('close', 'Close', () => dismiss())), ...kids);
  if (!sheet.open) { clock.stop(); sheet.showModal(); } sheet.scrollTop = 0; $('#sheetbody h2').focus();
}
// A question before something is changed. The safe answer comes first and has the focus.
function askSheet(title, what, lines, [stay, cls = ''], go, home) {
  const no = el('button', { className: 'btn full ' + cls, textContent: stay, onclick: () => home ? home() : sheet.close() }); go.classList.add('full');
  openSheet(title, el('h3', { textContent: what }), ...lines.map(t => el('p', { textContent: t })), no, go); upTo(home); no.focus();
}
sheet.addEventListener('cancel', e => { if (up) { e.preventDefault(); up(); } });
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
let onClose = null; sheet.addEventListener('close', () => { up = null; const f = onClose; onClose = null; f?.(); });
const quote = id => rec.marks.filter(m => m.id === id).sort((a, b) => a.block - b.block).map(m => rec.data.blocks[m.block].text.slice(m.s, m.e)).join(' ');
const listOf = rows => el('ul', { className: 'list' }, ...rows.map(([t, fn, cur]) => { const b = el('button', { textContent: t, onclick: fn }); if (cur) b.setAttribute('aria-current', 'true'); return el('li', {}, b); }));

function menu() {
  hidePick(); const n = new Set(rec.marks.map(m => m.id)).size, then = fn => () => { sheet.close(); fn(); }, S = rec.data.sections[sec];
  openSheet('Menu', el('h3', { className: 'full', textContent: rec.title }), dots([orig ? $('#count').textContent : `${through()}% through the text`], 'quiet'), rowsOf([
    ...(full ? [['library', 'Library', then(showLibrary)]] : []),
    wayBack && ['undo', 'Back to my place', then(aside)], wayBack && one && ['page', 'Show full page', then(() => setOne(false))],
    !orig && ['text', 'Reading layout', textSheet],
    ['contents', 'Contents', contents, '', S.title === 'Start' ? '' : S.title], ['search', 'Find in item', () => searchSheet(sought)], ['marks', 'Marks and notes', notes, '', n ? count(n, 'mark') : ''],
    ['notebook', nbOpen ? 'Close notebook' : 'Notebook', then(() => nbOpen ? closeNotebook() : openNotebook())],
    rec.kind ? ['info', 'About this file', about, '', rec.kind === 'txt' ? whereNow() : ''] : ['page', 'Original PDF', pdfSheet, '', whereNow() + (orig ? ', shown now' : compare ? ', shown beside the text' : '')], rec.kind === 'md' && ['page', 'Source text', sourceSheet],
    rec.data.blocks.some(b => b.about) && ['info', 'About the authors', () => { showAbout(); upTo(menu); }]]),
    ...(full ? [] : [toggle('bar', 'Page buttons', set.buttons, then(toggleButtons))]));
}
// The printed page: alone, beside the text, or not at all.
function pdfSheet() {
  const pair = (name, opts, now, fn) => el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'parts' }, ...opts.map(([v, ic, t]) => { const b = act(ic, t, () => fn(v)); b.setAttribute('aria-pressed', now === v); return b; })));
  openSheet('Original PDF', pair('Show the article as', [['text', 'text', 'Text'], ['pdf', 'page', 'Original PDF'], ['both', 'both', 'Both']], orig ? 'pdf' : compare ? 'both' : 'text', v => { sheet.close(); setView(v); }),
    ...(orig ? [pair('Page size', [['page', 'page', 'Whole page'], ['width', 'move', 'Fill the width']], set.fit, v => { set.fit = v; applySettings(); relayout(); pdfSheet(); }),
      el('p', { textContent: 'To zoom, spread two fingers on the page, or use the two zoom buttons. Text size and spacing can only be changed in the Text view.' })] : []),
    rowsOf([['info', 'What was changed in this PDF', report]]));
}
let sought = ''; // the last words looked for in this article
function searchSheet(q) {
  const box = el('input', { type: 'search', value: q, placeholder: 'Find words in this item' }), out = el('div'); box.setAttribute('aria-label', 'Find in item');
  const run = () => { sought = box.value; const r = searchDoc(rec, box.value, 60); out.replaceChildren(el('p', { textContent: box.value.trim().length < 2 ? 'Type at least two letters.' : r.total ? count(r.total, 'place') + ' found' + (r.total > r.hits.length ? `, first ${r.hits.length} shown` : '') : 'Nothing found.' }), ...(r.total ? [] : tryWord(suggest([rec], box.value), w => { box.value = w; run(); })), ...r.hits.map(h => hitButton(rec, h, jump(() => goTo(h))))); };
  let t; box.oninput = () => { clearTimeout(t); t = setTimeout(run, 350); }; openSheet('Find in item', box, out); run(); if (!q) box.focus();
}
function contents() { openSheet('Contents', listOf(rec.data.sections.map((s, i) => [s.title === 'Start' ? 'Title page' : s.title, jump(() => showSection(i, s.from)), i === sec]))); }
function showRefs(c) { hidePick(); openSheet(c.ids.length > 1 ? 'References' : 'Reference', ...c.ids.map(i => el('p', { textContent: rec.data.blocks[i].text }))); }
function showNotes(list) { hidePick(); openSheet('Footnote', ...list.map(n => el('p', { textContent: unnumbered(rec.data.blocks[n.id]) }))); }
function showAbout() {
  hidePick(); const line = (key, text) => el('p', {}, ...(key ? [el('b', { textContent: key + ' ' })] : []), text), namesOf = b => { const p = el('p'); let at = 0; for (const m of numbersIn(b)) { p.append(b.text.slice(at, m.s), el('sup', { textContent: b.text.slice(m.s, m.e) })); at = m.e; } p.append(b.text.slice(at)); return p; };
  openSheet('About the authors', ...rec.data.blocks.filter(b => b.about).flatMap(b => [namesOf(b), ...b.about.flatMap(i => detailsIn(rec.data.blocks, i)).map(a => line(a.key, a.text))]));
}
function linkSheet(to) { hidePick(); openSheet('Open this link?', el('p', { className: 'address', textContent: to }), el('p', { textContent: 'It opens outside Plainpage and uses the internet.' }), el('a', { className: 'btn primary full', href: to, target: '_blank', rel: 'noopener noreferrer', textContent: 'Open link', onclick: () => sheet.close() }), plainBtn('Stay here', () => sheet.close())); }
async function sourceSheet() { const { decodeText } = await import('./plaintext.js'); openSheet('Source text', el('pre', { className: 'source', textContent: decodeText(await store.getFile(rec.id), rec.encoding) })); upTo(menu); }
// The other kinds of files already hold their text in order, so there is less to tell.
function about() {
  const s = rec.data.stats, B = rec.data.blocks, lost = B.filter(b => b.gone), tables = B.filter(b => b.rows).length;
  openSheet('About this file', dots([rec.name, lengthOf(rec)]), ...[tables && `${count(tables, 'table')} rebuilt as text. A wide table is shown row by row.`, s.pictures && `${count(s.pictures, 'picture')} kept.`, s.formulas && `${count(s.formulas, 'formula')} written in one line of text.`,
    s.toc && 'The printed contents list is replaced by the Contents menu.', s.aside && `${count(s.aside, 'part')} that the book sets apart from its text ${s.aside === 1 ? 'is' : 'are'} not shown.`, 'The colours, letters and page layout of the file are left out. The words are the same.'].filter(Boolean).map(t => el('p', { textContent: t })),
    ...(lost.length ? [el('h3', { textContent: 'Could not be shown' }), ...lost.slice(0, 100).map(b => el('p', { className: 'small', textContent: b.gone }))] : []));
}
function report() {
  if (rec.kind) return about();
  const s = rec.data.stats, heads = s.removed.filter(r => !r.toc), toc = s.removed.length - heads.length, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const lines = [`${plural(s.pages, 'page')} rebuilt${s.twoColumn ? `, ${s.twoColumn} with two columns` : ''}.`, `Figures, tables and equations kept as original pictures: ${s.pictures}.`, `Page headers, footers and page numbers left out: ${heads.length}.`];
  if (toc) lines.push(`${plural(toc, 'line')} of the printed contents list replaced by the Contents menu.`);
  if (rec.data.blocks.some(b => b.text.includes('▯'))) lines.push('▯ marks a symbol this PDF stores without a readable code. Compare with the original page to see it.');
  const d = el('details', {}, el('summary', { textContent: 'Show the text that was left out' }), ...heads.slice(0, 300).map(r => el('p', { className: 'small', textContent: `Page ${r.page}: ${r.text}` })));
  const kept = rec.data.blocks.filter(b => b.crop && b.type !== 'math' || b.type === 'table'), list = listOf(kept.map(b => [`${partName(b)}, page ${pageName(b.crop?.page || b.page)}`, atOriginal(b)])); for (const n of list.querySelectorAll('button')) n.dataset.part = '';
  openSheet('What was changed in this PDF', ...lines.map(t => el('p', { textContent: t })), ...(kept.length ? [el('h3', { textContent: 'Tables and figures' }), el('p', { textContent: 'Rebuilding can cut a table or a figure in the wrong place. Tap one to compare it with the printed page.' }), list] : []), ...(heads.length ? [d] : []));
}
// Sliders show their effect in the preview at once. `done` runs when the finger lifts: in an article, the page is laid out again.
function slider(name, key, show, done = () => {}) {
  const [min, max, st] = RANGES[key], val = el('output', { textContent: show(set[key]) }), inp = el('input', { type: 'range', min, max, step: st, value: set[key] }); inp.setAttribute('aria-label', name);
  const live = v => { set[key] = Math.min(max, Math.max(min, v)); inp.value = set[key]; val.textContent = show(set[key]); inp.setAttribute('aria-valuetext', show(set[key])); applySettings(); };
  const step = d => el('button', { className: 'btn', type: 'button', textContent: d < 0 ? '−' : '+', ariaLabel: (d < 0 ? 'Less: ' : 'More: ') + name, onclick: () => { live(set[key] + d * st); done(); } });
  inp.oninput = () => live(+inp.value); inp.onchange = done;
  return el('div', { className: 'slide' }, el('div', { className: 'slidename' }, el('b', { textContent: name }), val), el('div', { className: 'track' }, step(-1), inp, step(1)));
}
// The spacing settings, the same while setting up and in an article.
const spacing = done => [slider('Text size', 'size', String, done), slider('Letter and word spacing', 'letters', v => v ? String(v) : 'None', done), slider('Line spacing', 'lines', v => (v / 10).toFixed(1), done), slider('Margins', 'margin', v => v + '%', done)];
const EDGES = [['both', 'Even on both sides'], ['left', 'Even on the left']];
// The article is laid out again when the sheet closes, not at every step: a page of e-ink would flash each time.
let stale = false; sheet.addEventListener('close', () => { if (stale) { stale = false; loadFonts().then(relayout); } });
const later = () => { stale = true; };
// In an article the preview shows the passage being read.
const SHOWN = 'A calm page helps the eye find the next line. Change a setting and watch this text. Nothing else on the page moves, so you can compare one step with the next and stop where reading feels easy.';
function passage() {
  if (!rec || $('#reader').hidden) return SHOWN; const p = rec.pos, from = rec.data.blocks[p.block], at = from?.text.length - (p.at || 0) > 200 ? p.at || 0 : 0;
  const b = [from, ...rec.data.blocks.slice(p.block + 1, p.block + 12)].find(b => b && !['ref', 'note', 'math', 'code', 'figure', 'table', 'heading', 'title'].includes(b.type) && !b.crop && b.text.length > 200); return b ? b.text.slice(b === from ? at : 0).slice(0, 420).trimStart() : SHOWN;
}
const preview = () => el('div', { id: 'preview' }, el('p', { textContent: passage() }));
function textSheet() {
  const inText = rec && !$('#reader').hidden && !orig, way = (t, v) => radio(t, one === v, () => { setOne(v); const y = sheet.scrollTop; textSheet(); sheet.scrollTop = y; }), two = el('div', { className: 'two' }, way('Off', false), way('On', true)); two.setAttribute('role', 'radiogroup'); two.setAttribute('aria-label', 'One paragraph at a time');
  openSheet('Reading layout', preview(), ...spacing(later), ...(inText ? [el('div', {}, el('b', { className: 'name', textContent: 'One paragraph at a time' }), two)] : []),
    rowsOf([['settings', 'More text options', moreText, '', 'Letters, colour, edges, footnotes']]), el('button', { className: 'btn primary full', textContent: 'Done', onclick: () => sheet.close() }));
  applySettings(); // the preview now has a width
}
const FONTS = [['Atkinson', 'Atkinson'], ['Lexend', 'Lexend'], ['Rubik', 'Rubik'], ['OpenDyslexic', 'OpenDyslexic']], FOLDS = [['fold', 'Small buttons'], ['full', 'Printed in full'], ['hide', 'Hidden']];
const saysOf = (list, key) => list.find(([v]) => v === set[key])?.[1];
function moreText() {
  openSheet('More text options', rowsOf([['text', 'Typeface', () => choose('Typeface', [['Letters', 'font', FONTS]]), '', saysOf(FONTS, 'font')], ['colours', 'Colour', () => colourSheet(moreText), '', colourName()],
    ['paragraph', 'Formatting', () => choose('Formatting', [['Text edges', 'edges', EDGES], ['Slanted text (italics)', 'ital', [['bold', 'Show as bold'], ['keep', 'Keep slanted']]], ['References in the text', 'cites', FOLDS], ['Footnotes in the text', 'notes', FOLDS]]), '', 'Edges, italics, references, footnotes'],
    ['bookmark', 'Finding your place', () => choose('Finding your place', [['A line beside the paragraph where you stopped', 'stopMark', [[false, 'Off'], [true, 'On']]], ['Say when a section ends', 'stops', [[false, 'Off'], [true, 'On']]]]), '', set.stopMark || set.stops ? 'On' : 'Off']]),
    act('reset', 'Restore defaults', () => askSheet('Restore defaults?', 'Text and spacing', ['Size, spacing, margins, letters and formatting go back to how they were at first. Your place, marks and notes stay.'], ['Cancel', 'primary'], act('reset', 'Restore defaults', () => { Object.assign(set, LOOK, { paper: set.paper }); applySettings(); later(); textSheet(); }), moreText), 'full'), plainBtn('Back to reading layout', textSheet));
  upTo(textSheet);
}
function choose(title, groups) {
  const change = async (k, v) => { set[k] = v; applySettings(); later(); const y = sheet.scrollTop; choose(title, groups); sheet.scrollTop = y; await loadFonts(); };
  openSheet(title, preview(), ...groups.map(([name, key, opts]) => el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'row' }, ...opts.map(([v, t]) => { const b = el('button', { className: 'btn', textContent: t, onclick: () => change(key, v) }); b.setAttribute('aria-pressed', set[key] === v); if (key === 'font') b.style.fontFamily = v; return b; })))),
    el('button', { className: 'btn primary full', textContent: 'Done', onclick: moreText }));
  upTo(moreText); applySettings();
}
let lastPointer = '', tabbed = false; // Space presses a button only for someone who walks through the buttons with Tab; for everyone else it turns the page
addEventListener('pointerdown', e => { lastPointer = e.pointerType; tabbed = false; }, true); addEventListener('keydown', e => { if (e.key === 'Tab') tabbed = true; }, true);
function noteSheet(id, fresh) {
  hidePick();
  const m = rec.marks.find(m => m.id === id && m.last), ink = structuredClone(m.ink || []);
  const ta = el('textarea', { value: m.note || '', placeholder: 'Type your note' }); ta.setAttribute('aria-label', 'Note');
  const pad = el('canvas', { id: 'pad' }); pad.setAttribute('aria-label', 'Handwriting area');
  openSheet('Note', el('blockquote', { textContent: quote(id).slice(0, 260) }), ta, el('p', { textContent: 'Or write by hand:', className: 'small' }), pad,
    el('div', { className: 'row', style: 'margin-top:14px' }, el('button', { className: 'btn primary', textContent: 'Save note', onclick: () => sheet.close() }),
      act('eraser', 'Clear handwriting', () => { ink.length = 0; drawInk(pad, ink); keepNote(); }),
      act('trash', fresh ? 'Discard' : 'Delete mark and note', () => { onClose = null; sheet.close(); removeMark(id); })));
  // What was written is saved during every pause, and by every way of closing.
  const keepNote = () => { m.note = ta.value.trim(); m.ink = ink.length ? ink : undefined; save(500); }; ta.oninput = keepNote;
  if (fresh && lastPointer !== 'pen') ta.focus(); // a pen writes by hand: the keyboard would cover the space for it
  onClose = () => { keepNote(); save(); redraw(rec.marks.filter(x => x.id === id).map(x => x.block)); };
  drawInk(pad, ink); let cur = null, box = null; const base = () => 2.8 / box.width;
  const pt = e => [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.width, pressureOf(e)];
  pad.onpointerdown = e => { if (cur) return; pad.setPointerCapture(e.pointerId); box = pad.getBoundingClientRect(); cur = [pt(e)]; ink.push(cur); };
  pad.onpointermove = e => { if (!cur) return; const g = pad.getContext('2d'), more = e.getCoalescedEvents?.() || []; for (const q of more.length ? more : [e]) { cur.push(pt(q)); segment(g, cur, cur.length - 1, base()); } };
  pad.onpointerup = pad.onpointercancel = e => { if (cur && e.type === 'pointerup' && lift(cur, pt(e), 0.002)) segment(pad.getContext('2d'), cur, cur.length - 1, base()); if (cur) { finish(pad.getContext('2d'), cur, base()); keepNote(); } cur = null; };
}
function drawInk(cv, ink) {
  const w = cv.clientWidth || 560, h = cv.clientHeight || 220, d = devicePixelRatio; cv.width = w * d; cv.height = h * d;
  const g = cv.getContext('2d'); g.setTransform(cv.width, 0, 0, cv.width, 0, 0); g.lineCap = g.lineJoin = 'round';
  for (const s of ink) drawStroke(g, s, 2.8 / w);
}
// The pages a mark is printed on. A paragraph can run over two pages, so the letters themselves are looked up.
const marked = new Map(); let labels = null; // the page numbers a PDF gives itself, when they differ from counting
async function findPages() {
  marked.clear(); if (rec.kind) return;
  for (const m of rec.marks) { const b = rec.data.blocks[m.block]; let all = [b.page];
    if (!b.made && new Set(b.boxes.map(x => x.page)).size > 1) try { const on = (await placesOf(b)).slice(m.s, m.e).filter(Boolean).map(c => c.page); if (on.length) all = on; } catch (e) { console.error(e); }
    marked.set(m.id, [...(marked.get(m.id) || []), ...all]); }
}
const pageName = n => labels?.[n - 1] && labels[n - 1] !== String(n) ? `${labels[n - 1]} (${n} in the file)` : n;
const OLD = { evidence: 'Evidence', question: 'Question', key: '', note: '' }; // the first versions had several kinds of marks
// Where a mark stands, in words that fit the file.
const placeOf = m => { if (!rec.kind) { const a = Math.min(...m.pages), z = Math.max(...m.pages); return a === z ? `Page ${pageName(a)}` : `Pages ${pageName(a)} to ${pageName(z)}`; } const S = rec.data.sections[m.sec], n = S.title === 'Start' ? 'Title page' : S.title; return rec.kind === 'txt' ? `Paragraph ${m.block + 1}` : n.length > 60 ? n.slice(0, 58) + '…' : n; };
function markList() {
  return [...new Set(rec.marks.map(m => m.id))].map(id => { const all = rec.marks.filter(m => m.id === id).sort((a, b) => a.block - b.block || a.s - b.s), last = all.find(m => m.last); return { id, note: last.note, ink: last.ink, block: all[0].block, s: all[0].s, text: quote(id), sec: rec.data.sections.findIndex(s => all[0].block >= s.from && all[0].block <= s.to), pages: marked.get(id) || [rec.data.blocks[all[0].block].page], sort: OLD[last.kind] || '' }; }).sort((a, b) => a.block - b.block || a.s - b.s);
}
async function notes() {
  const r = rec; await findPages(); if (rec !== r) return;
  const all = markList(), books = (rec.notebook || []).map((b, i) => [b, i]).filter(([b]) => b.ink.length);
  const bookList = books.length ? [el('h3', { textContent: 'Notebook' }), listOf(books.map(([b, i]) => [`Page ${i + 1}, started in: ${sectionName(rec, rec.data.sections[b.from]?.from ?? 0)}`, () => { sheet.close(); openNotebook(i); }]))] : [];
  if (!all.length && books.length) return openSheet('Marks and notes', ...bookList);
  if (!all.length) return openSheet('Marks and notes', el('p', { textContent: 'Nothing marked yet. Draw the pen along the words, or draw a loop around them. You can also tap a sentence, or press M on a keyboard.' }));
  const ul = el('ul', { className: 'list' }, ...all.map(m => {
    const b = el('button', { onclick: jump(() => { showSection(m.sec, m.block, false, m.s); openHidden(m.block); }) }, el('b', { textContent: placeOf(m) + (m.sort ? `, ${m.sort}` : '') }), el('div', { textContent: m.text }));
    if (m.note) b.append(el('div', {}, el('b', { textContent: 'Note: ' }), m.note));
    if (m.ink) { const cv = el('canvas', { className: 'inkimg' }); b.append(cv); requestAnimationFrame(() => { cv.style.height = cv.clientWidth * 220 / 560 + 'px'; drawInk(cv, m.ink); }); }
    return el('li', {}, b);
  }));
  openSheet('Marks and notes', act('save', 'Save as a text file', exportNotes), ...bookList, ...(books.length ? [el('h3', { textContent: 'Marked passages' })] : []), ul);
}
async function exportNotes() {
  await findPages();
  let out = `# ${rec.title}\n`, s = -1;
  for (const m of markList()) { if (m.sec !== s) { s = m.sec; out += `\n## ${rec.data.sections[s].title}\n`; } out += `\n${placeOf(m)}${m.sort ? `, ${m.sort}` : ''}\n\n> ${m.text.replace(/\n/g, '\n> ')}\n`; if (m.note) out += `\nNote: ${m.note}\n`; if (m.ink) out += '\n(Handwritten note: open the article to see it)\n'; }
  saveFile(new Blob([out], { type: 'text/markdown' }), rec.title.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 60).trim() + ' notes.md');
}
async function saveFile(blob, name) {
  if (!native) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return; }
  // The app has no downloads: hand the file over in pieces, then Android asks where to keep it.
  native.begin(name, blob.type); const size = 393216;
  for (let i = 0; i < blob.size; i += size) native.write(await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob.slice(i, i + size)); }));
  native.finish();
}

/* ---------- setting up ---------- */
// Setting up a new installation: welcome and name, the colours, the text, the first article. Until it is done, the library shows nothing else.
// Who already has articles is past that, and never sees it later.
let setupStep = 0;
// Each choice shows its own colours, and the whole app changes at once. Black and white also makes the page of an article white.
const FIRST = ['yellow', 'green', 'pink', 'blue', 'plain'];
function colourPick() {
  const all = COLOURS.filter(c => FIRST.includes(c[0])).map(([v, name]) => { const b = el('button', { className: 'tone', type: 'button', onclick: () => { Object.assign(set, useColour(v)); applySettings(); show(); } }, el('i'), el('span', { textContent: name })); b.dataset.colour = v; return b; });
  const show = () => { for (const b of all) b.setAttribute('aria-pressed', set.colour === b.dataset.colour); }, box = el('div', { className: 'tones' }, ...all); show(); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Colours'); return box;
}
function askName() {
  if (shelf.length && !set.askedName) { set.askedName = true; applySettings(); }
  const ask = !set.askedName; $('#library').classList.toggle('first', ask); $('#nav').hidden = ask || $('#library').hidden && $('#stats').hidden && $('#settings').hidden; $('#hello').hidden = !ask;
  if (!ask) { setupStep = 0; $('#hello').replaceChildren(); } else if (!setupStep) welcome(1);
}
function welcome(n) {
  const moved = setupStep && setupStep !== n; setupStep = n; const you = set.name ? ', ' + set.name : '', done = () => { set.askedName = true; applySettings(); askName(); };
  const dots = el('div', { className: 'dots' }, ...[1, 2, 3, 4].map(i => el('i', { className: i <= n ? 'on' : '' }))); dots.setAttribute('role', 'img'); dots.setAttribute('aria-label', `Step ${n} of 4`);
  const head = (title, text) => el('div', { className: 'head' }, el('h1', { textContent: title, tabIndex: -1 }), el('p', { textContent: text })), back = () => el('button', { className: 'btn', type: 'button', textContent: 'Back', onclick: () => welcome(n - 1) });
  const next = (props = {}) => el('button', { className: 'btn primary', textContent: 'Continue', ...props }), kids = [el('div', { className: 'brand' }, el('b', { textContent: 'Plainpage' }), dots)];
  if (n === 1) {
    const box = el('input', { id: 'helloName', type: 'text', value: set.name, maxLength: 40, autocomplete: 'off' }), pic = el('template', { innerHTML: PICTURE }).content.firstChild;
    kids.push(el('form', { onsubmit: e => { e.preventDefault(); set.name = box.value.trim(); applySettings(); welcome(2); } }, pic, head('Welcome to Plainpage', 'Crowded articles become calm pages. The author’s words stay the same.'),
      el('div', {}, el('label', { htmlFor: 'helloName', textContent: 'What is your name?' }), box, el('p', { className: 'small', textContent: 'You can leave this empty. It stays on this device.' })), el('div', { className: 'foot' }, next())));
  } else if (n === 2) {
    kids.push(head('Nice to meet you' + you, 'Pick the colours of the app. You can change them later in Settings.'), colourPick(),
      el('p', { textContent: 'Your articles stay calm in every colour: black text on a plain page. Settings also has cream, pale blue and dark pages.' }), el('div', { className: 'foot' }, back(), next({ onclick: () => welcome(3) })));
  } else if (n === 3) {
    const pickOne = (title, key, opts) => {
      const all = opts.map(([name, v]) => { const b = el('button', { className: 'btn', textContent: name, onclick: () => { set[key] = v; applySettings(); show(); } }); if (key === 'font') b.style.fontFamily = v; return [b, v]; });
      const show = () => { for (const [b, v] of all) b.setAttribute('aria-pressed', set[key] === v); }, box = el('div', { className: 'pair' }, ...all.map(x => x[0])); show(); box.setAttribute('role', 'group'); box.setAttribute('aria-label', title);
      return el('div', {}, el('b', { textContent: title }), box);
    };
    kids.push(head('Now the text', 'Pick what is easiest for you to read. You can change it later.'), el('div', { id: 'preview' }, el('p', { textContent: 'A calm page helps the eye find the next line. Move a slider and watch this text change.' })),
      el('div', { className: 'set' }, ...spacing(), pickOne('Letters', 'font', ['Atkinson', 'Lexend'].map(f => [f, f])), pickOne('Text edges', 'edges', EDGES.map(([v, name]) => [name, v]))), el('div', { className: 'foot' }, back(), next({ onclick: () => welcome(4) })));
  } else {
    kids.push(head('You are ready' + you, 'What would you like to read first?'), el('div', { className: 'ways' }, way('add', 'Add my own file', 'PDF, EPUB, Word, text or Markdown', () => $('#file').click(), 'primary'),
      way('page', 'Try a short sample', 'Two pages, to see how it works', () => addAll([{ name: 'sample.pdf', read: () => bytesOf(at('./sample.pdf')) }])), way('library', 'I will do it later', 'Go to my library', done)),
      el('div', { className: 'foot' }, back(), el('p', { className: 'small', textContent: 'Your files stay on this device.' })));
  }
  $('#hello').dataset.step = n; $('#hello').replaceChildren(...kids); if (n === 3) applySettings(); if (moved) { say(''); $('#library').scrollIntoView(); $('#hello h1').focus(); }
}
/* ---------- activity ---------- */
const day = (k, full) => { const d = keyDate(k); return d.toLocaleDateString('en-GB', { ...(full ? { weekday: 'long' } : {}), day: 'numeric', month: full ? 'long' : 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
const spanOf = r => r.from === r.to ? day(r.to) : `${day(r.from)} – ${day(r.to)}`, dayName = k => keyDate(k).toLocaleDateString('en-GB', { weekday: 'short' });
let range = 'week', statsView = 'over', statsPage = 0;
async function showStats() { statsView = 'over'; range = 'week'; statsPage = 0; await goPlace('stats'); drawStats(); $('#stats').scrollTop = 0; }
const openView = (v, page = 0) => { if (sheet.open) sheet.close(); statsView = v; statsPage = page; drawStats(); $('#stats').scrollTop = 0; };
const names = () => Object.fromEntries(shelf.map(d => [d.id, d.title])), inLibrary = () => titlesIn(getLog(), getVisits(), rangeOf(range, new Date())).filter(t => shelf.some(d => d.id === t.t));
function drawStats() {
  const box = $('#stats'); box.className = 'v-' + statsView; if (statsView === 'titles') return drawTitles(box); if (statsView === 'history') return drawHistory(box);
  const log = getLog(), visits = getVisits(), now = new Date(), fresh = !firstDay(log);
  if (fresh) return box.replaceChildren(el('div', { className: 'head2' }, el('h1', { textContent: 'Activity' })), el('section', { className: 'hush' }, design('alpine'), el('h2', { textContent: 'Your first week' }), el('p', { textContent: 'Read a little to see your time and how far you get in each title.' }), act('book', 'Go to Library', showLibrary, 'primary'), ...(weekly().on ? [] : [act('goal', 'Set a goal', () => goalSheet(), 'plain')])), ...(weekly().on ? [goalBox(now)] : []));
  const s = summary(log, visits, range, now, getCleared()), fact = insight(log, visits, s, names()), titles = inLibrary(), week = range === 'week';
  const pick = el('div', { className: 'pair range' }, ...[['week', 'This week'], ['month', '4 weeks']].map(([v, t]) => radio(t, range === v, () => { range = v; drawStats(); $('#stats .range [aria-checked=true]').focus(); }))); pick.setAttribute('role', 'radiogroup'); pick.setAttribute('aria-label', 'Time shown');
  const v = s.versus, note = !week ? `Weekly minutes • ${spanOf(s)}` : !v || !v.ms || !s.total ? spanOf(s) : v.more > 0 ? `${v.more} min more than ${v.label}` : v.more ? `${v.label.replace('last', 'Last')} • ${spent(v.ms)}` : `The same as ${v.label}`;
  const top = Math.max(1, ...s.bars.map(b => b.ms || 0)), minutes = b => b.ms && b.ms < 60000 ? '<1' : mins(b.ms);
  const chart = el('ol', { className: 'chart' }, ...s.bars.map(b => {
    const bar = el('i'); bar.style.setProperty('--share', (b.ms || 0) / top); const seen = [el('b', { className: b.ms ? '' : 'nil', textContent: b.ms === null ? '–' : minutes(b) + (b.now && !week ? ' so far' : '') }), bar, el('span', { textContent: week ? dayName(b.day) : day(b.day) })]; for (const n of seen) n.ariaHidden = 'true';
    return el('li', { className: b.now ? week ? 'now' : 'now part' : '' }, ...seen, el('span', { className: 'vh', textContent: `${week ? day(b.day, true) : 'Week of ' + day(b.day, true)}: ${b.future ? 'still to come' : b.ms === null ? 'cleared' : spent(b.ms)}${b.now && !week ? ', until today' : ''}` }));
  }));
  chart.setAttribute('aria-label', week ? 'Minutes read each day' : 'Minutes read each week');
  const left = el('section', { className: 'graph' }, pick, ...(s.total ? [el('p', { className: 'sum' }, el('b', { textContent: spent(s.total) }), el('span', { textContent: count(s.active, 'reading day') })), el('p', { className: 'versus', textContent: note }), chart] : [el('h2', { textContent: week ? 'No reading recorded this week' : 'No reading recorded in these weeks' }), act('book', 'Go to Library', showLibrary)]));
  const tile = fact && el('button', { className: 'fact', onclick: () => factSheet(fact, s) }, el('span', {}, el('i', { className: 'wide', textContent: fact.head }), el('b', { textContent: fact.text })), icon('right'));
  const totals = act('chart', 'Reading totals', totalsSheet); totals.classList.add('tall');
  box.replaceChildren(el('div', { className: 'head2' }, el('h1', { textContent: 'Activity' }), el('button', { className: 'btn', ariaLabel: 'View history', onclick: () => openView('history') }, icon('clock'), el('span', {}, el('i', { className: 'roomy', textContent: 'View h' }), el('i', { className: 'tight', textContent: 'H' }), 'istory'))),
    el('div', { className: 'cols' }, left, ...(tile ? [tile] : []), goalBox(now)),
    ...(titles.length ? [el('section', { className: 'by' }, el('div', { className: 'byhead' }, el('h2', { textContent: 'Progress by title' }), plainBtn('See all', () => openView('titles'))), act('book', 'Progress by title', () => openView('titles'), 'plain only'), el('ul', { className: 'titles' }, ...titles.slice(0, 2).map(t => titleRow(t, s))))] : []), totals);
}
const radio = (t, on, onclick) => { const b = el('button', { className: 'btn', type: 'button', textContent: t, onclick }); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); return b; };
// The bar ends at the place now. The cut in it is the place at the start of the range.
function titleRow(t, s) {
  const d = shelf.find(d => d.id === t.t), [from, to] = t.place || [0, pctOf(d)], bar = el('span', { className: 'way2' }, el('i'), ...(t.place && from && from !== to ? [el('u', { className: from > to ? 'back' : '' })] : [])); bar.style.setProperty('--to', to + '%'); bar.style.setProperty('--from', from + '%');
  return el('li', {}, el('button', { onclick: () => titleSheet(t, s) }, el('b', { textContent: d.title }), icon('right'), el('span', { className: 'facts' }, el('span', { textContent: spent(t.ms) }), el('b', { textContent: t.place && from !== to ? `${from}% to ${to}%` : `${to}% read` })), bar));
}
function titleSheet(t, s) {
  const d = shelf.find(d => d.id === t.t), [from, to] = t.place || [];
  openSheet('Title progress', el('h3', { textContent: d.title }), dots([spanOf(s), spent(t.ms)]), el('p', { className: 'quiet', textContent: t.place && from !== to ? `What you have read went from ${from}% to ${to}%.` : `You have read ${pctOf(d)}% of it.` }),
    act('book', verb(d), () => { sheet.close(); load(d.id); }, 'primary full'), plainBtn('Back', () => sheet.close()));
}
function factSheet(f, s) {
  if (f.t) return titleSheet(inLibrary().find(t => t.t === f.t), s);
  const back = plainBtn('Back to activity', () => sheet.close()), one = n => n === 1;
  if (f.kind === 'short') return openSheet(f.head, el('h3', { textContent: `${mins(f.ms)} minutes in short sessions` }), el('ul', { className: 'inline' }, ...f.short.map(v => el('li', {}, dayName(v.day) + ' ', spent(v.ms)))),
    el('p', { className: 'quiet', textContent: `These ${inWords(f.short.length)} sessions lasted 10 minutes or less.${f.long ? ` ${capital(inWords(f.long))} longer session${one(f.long) ? '' : 's'} added another ${mins(f.longMs)} minutes.` : ''} Times are estimates.` }), act('clock', 'View history', () => openView('history'), 'full'), back);
  const list = (t, ids) => ids.length ? [el('h3', { textContent: t }), el('ul', { className: 'plainlist' }, ...ids.map(id => el('li', { textContent: names()[id] })))] : [];
  openSheet(f.head, el('p', { className: 'quiet', textContent: spanOf(s) }), ...list('Finished', f.done), ...list('Read on more than one day', f.again), act('book', 'Progress by title', () => openView('titles'), 'full'), back);
}
const backBar = (...more) => el('div', { className: 'head2 backbar' }, act('left', 'Activity', () => openView('over'), 'plain'), ...more);
function drawTitles(box) { const s = rangeOf(range, new Date()); box.replaceChildren(backBar(), el('h1', { textContent: 'Progress by title' }), el('p', { className: 'quiet', textContent: spanOf(s) }), el('ul', { className: 'titles' }, ...inLibrary().map(t => titleRow(t, s)))); }
function drawHistory(box) {
  const all = names(), rows = historyRows(getLog(), getVisits()), turn = d => { statsPage += d; drawStats(); $(`#stats .pager button:${d < 0 ? 'first' : 'last'}-child`).focus(); }, foot = pager(turn), list = el('ul', { className: 'rows' });
  const items = rows.map(r => { const t = all[r.t] || 'Removed item', at = r.to === null ? '' : r.to + '%', b = el('button', { onclick: () => daySheet(r, all[r.t]) }, el('b', { className: 'title', textContent: t }), el('span', { className: 'd', textContent: day(r.day) }), el('span', { className: 'm', textContent: spent(r.ms) }), el('span', { className: 'p', textContent: at }), icon('right')); b.setAttribute('aria-label', [t, day(r.day, true), spent(r.ms), at && at + ' read'].filter(Boolean).join(', ')); return el('li', {}, b); });
  const cols = el('div', { className: 'cols4' }, ...['Date', 'Title', 'Time', 'Read'].map(t => el('span', { textContent: t }))); cols.ariaHidden = 'true';
  box.replaceChildren(backBar(act('chart', 'Totals', totalsSheet)), el('h2', { textContent: 'Reading history' }), ...(rows.length ? [cols] : [el('p', { textContent: 'Nothing was read yet.' })]), list, foot);
  const starts = startsOf(list, items); statsPage = Math.min(Math.max(0, statsPage), starts.length - 1); list.replaceChildren(...items.slice(starts[statsPage], starts[statsPage + 1])); foot.say(statsPage, starts.length);
}
function daySheet(r, title) {
  openSheet(day(r.day), el('h3', { textContent: title || 'Removed item' }), dots([`${spent(r.ms)} of reading`, ...(r.to === null ? [] : [`${r.to}% read at the time`])]), ...(r.visits.length > 1 ? [el('p', { className: 'quiet', textContent: `In ${inWords(r.visits.length)} sessions: ${r.visits.map(v => spent(v.ms)).join(', ')}.` })] : []),
    ...(title ? [act('book', 'Open at current place', () => { sheet.close(); load(r.t, null, true); }, 'primary full')] : []), plainBtn('Back', () => sheet.close()));
}
function totalsSheet() { const s = sumOf(getLog()); openSheet('Reading totals', el('h3', { textContent: 'All time' }), el('p', { textContent: `${count(s.days, 'day')} with reading` }), el('p', { textContent: count(s.p, 'reading page') }), el('p', { textContent: `${spent(s.ms)} of reading` }), rowsOf([['clock', 'Show reading speed', speedSheet]])); }
function speedSheet() {
  const p = paceOf(sumOf(getLog())), now = new Date(), w = paceOf(sumOf(getLog(), d => d >= back(now, 6))), say = p => `${p.sec.toFixed(2)} seconds a word (${p.wpm} words a minute)`;
  openSheet('Reading speed', ...(p ? [el('h3', { textContent: say(p) }), ...(w ? [el('p', { textContent: `In the last 7 days: ${say(w)}.` })] : [])] : [el('p', { textContent: 'Read a few pages and your speed shows here.' })]), el('p', { className: 'quiet', textContent: 'An estimate. Pages turned very fast are left out, and so is the time of long pauses.' })); upTo(totalsSheet);
}

/* ---------- the weekly goal and its designs: only in Activity and Settings, never in an article ---------- */
const weekly = () => ({ ...NEW, ...load0('plainpage-goal', {}) }), putGoal = g => { localStorage.setItem('plainpage-goal', JSON.stringify(g)); return g; };
const wonThisWeek = (g, now) => DESIGNS.find(d => { const s = g.stamps[d[2] - 1]; return s?.day && s.day >= dayKey(mondayOf(now)); })?.[1];
function goalBox(now) {
  const g = weekly(), h = t => el('h2', { textContent: t }), p = t => el('p', { textContent: t }), marks = act('bookmark', 'Marker designs', () => bookmarkSheet(), 'plain');
  if (!g.on) return el('section', { className: 'goal off' }, h('Weekly goal'), el('p', { className: 'wide', textContent: 'Choose your own pace.' }), act('goal', 'Set a goal', () => goalSheet()));
  if (g.paused) return el('section', { className: 'goal' }, h('Goal paused'), p('Your stamps are safe.'), el('div', { className: 'two' }, act('goal', 'Resume', () => goalSheet(), 'plain'), marks));
  const n = Math.min(g.days, metThisWeek(g, getLog(), now)), won = wonThisWeek(g, now), ticks = el('span', { className: 'ticks' }, ...Array.from({ length: g.days }, (_, i) => el('i', { className: i < n ? 'on' : '' }, ...(i < n ? [icon('check')] : [])))); ticks.ariaHidden = 'true';
  return el('section', { className: 'goal' }, el('div', { className: 'goalhead' }, h(n >= g.days ? 'Weekly goal met' : `${n} of ${g.days} days`), ticks), p([`${g.min} min a day`, won && `${won} design earned`].filter(Boolean).join(' • ')), el('div', { className: 'two' }, act('goal', 'Edit goal', () => goalSheet(), 'plain'), marks));
}
function goalSheet(draft, home) {
  const g = weekly(), { min, days } = draft ||= g, running = g.on && !g.paused, done = next => { putGoal(next); sheet.close(); again(); }, start = () => done(saveGoal(g, draft, new Date(), newId));
  const row = (name, key, opts, unit) => { const box = el('div', { className: 'four' }, ...opts.map(n => { const b = radio(String(n), draft[key] === n, () => { goalSheet({ ...draft, [key]: n }, home); $(`#sheetbody [data-row=${key}] [aria-checked=true]`).focus(); }); b.setAttribute('aria-label', count(n, unit)); return b; })); box.dataset.row = key; box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', name); return [el('h3', { textContent: name }), box]; };
  const next = nextDesign(g);
  openSheet('Weekly goal', ...row('Minutes per day', 'min', [3, 5, 10, 15], 'minute'), ...row('Days per week', 'days', [2, 3, 4, 5], 'day'), el('p', { className: 'quiet', textContent: `Read for ${min} minutes on any ${days} days. Short sessions add up.` }),
    el('p', { textContent: `From now on, each day you reach your minutes earns a stamp.${next ? ` ${stampsOf(g) ? `${count(next.left, 'more stamp')} unlock${next.left === 1 ? 's' : ''} the ${next.name} design` : `Your first ${next.left} stamps unlock a new design for the marker beside your last read article`}, even across weeks.` : ''}` }),
    act('goal', running ? 'Save goal' : g.on ? 'Resume goal' : 'Start goal', start, 'primary full'), ...(running ? [el('button', { className: 'btn full', textContent: 'Pause goal', onclick: () => done(pause(g)) })] : []), ...(g.on ? [el('button', { className: 'btn full', textContent: 'Turn off goal', onclick: () => done(turnOff(g)) })] : []),
    ...(home && stampsOf(g) ? [rowsOf([['bookmark', 'Marker designs', () => bookmarkSheet(home)], ['trash', 'Erase rewards', () => askSheet('Erase rewards?', count(stampsOf(g), 'stamp'), ['Your stamps and designs are erased. Your reading history stays. This cannot be undone.'], ['Cancel'], act('trash', 'Erase rewards', () => done(erase(g, new Date())), 'danger'), () => goalSheet(null, home)), 'danger']])] : []));
}
function bookmarkSheet(home) {
  const g = weekly(), n = stampsOf(g), use = v => { putGoal({ ...g, design: v }); bookmarkSheet(home); $(`#sheetbody [data-design=${v || g.design}] button`)?.focus(); };
  openSheet('Marker designs', el('h3', { textContent: `${count(n, 'stamp')} collected` }), el('p', { className: 'quiet', textContent: 'Earn one stamp each day you reach your minutes. Stamps carry over to the next week. The design you use marks the last article you read, in your Library.' }),
    el('ul', { className: 'marks' }, ...DESIGNS.map(([id, name, at]) => { const has = n >= at, on = g.design === id, li = el('li', {}, design(id), el('span', {}, el('b', { textContent: name }), el('span', { textContent: on ? 'In use' : has ? 'Earned' : `Unlock at ${at} stamps` })), has ? el('button', { className: 'btn', textContent: on ? 'Clear' : 'Use', ariaLabel: `${on ? 'Clear' : 'Use'} ${name}`, onclick: () => use(on ? '' : id) }) : icon('lock')); li.dataset.design = id; return li; })),
    el('button', { className: 'btn primary full', textContent: 'Done', onclick: () => sheet.close() })); if (home) upTo(() => goalSheet(null, home));
}

/* ---------- settings ---------- */
async function showSettings() { await goPlace('settings'); drawSettings(); $('#settings').scrollTop = 0; checkUpdate(); }
function drawSettings() {
  const g = weekly(), tag = getUpdate().tag, focus = document.activeElement?.closest?.('#settings .menu li') ? [...$('#settings .menu').children].indexOf(document.activeElement.closest('li')) : -1;
  $('#settings').replaceChildren(el('div', { className: 'head2' }, el('h1', { textContent: 'Settings' })), rowsOf([
    ['colours', 'Colour', () => colourSheet(), '', colourName()], ['type', 'Reading layout', textSheet, '', `${set.size} px • ${(set.lines / 10).toFixed(1)} line spacing`],
    ['goal', 'Weekly goal', () => goalSheet(null, true), '', !g.on ? 'Off' : g.paused ? 'Paused' : `${g.min} min on ${g.days} days`], ['user', 'Display name', nameSheet, '', set.name || 'Not set'], ['folder', 'Back up or restore', backupSheet, '', 'Files on this device'],
    ...(trashed ? [['trash', 'Recently removed', () => removedSheet(), '', count(trashed, 'item')]] : []), ['clock', 'Manage history', historySheet, '', 'Clear activity by date'], ['info', 'About Plainpage', aboutSheet, '', !APP ? 'In your browser' : newer(tag, APP) ? `Version ${tag.slice(1)} is available` : `Version ${APP}`]], 'menu'), el('p', { className: 'quiet foot', textContent: 'No account needed. Your files stay on this device.' }));
  if (focus >= 0) $('#settings .menu').children[focus].firstChild.focus();
}
const colourName = () => COLOURS.find(c => c[0] === colourOf(set))?.[1] || 'Yellow';
// From Settings, or from an article, where `home` is the list it goes back to.
function colourSheet(home) {
  const draw = to => { applySettings(); if (!home) again(); colourSheet(home); $(to).focus(); }, auto = el('button', { className: 'switch', type: 'button', onclick: () => { set.followDark = !set.followDark; draw('#sheetbody .switch'); } }, icon('colours'), el('span', { textContent: 'Dark when this device is dark' }), el('i', { className: 'knob' })); auto.setAttribute('role', 'switch'); auto.setAttribute('aria-checked', !!set.followDark);
  openSheet('Colour', picks(COLOURS, colourOf(set), v => { Object.assign(set, useColour(v)); draw('#sheetbody [aria-checked=true]'); }, v => { const i = el('i', { className: 'swatch' }), c = useColour(v); i.dataset.colour = c.colour; i.dataset.page = v; return i; }), auto,
    el('button', { className: 'btn primary full', textContent: 'Done', onclick: () => sheet.close() })); if (home) upTo(home);
}
function nameSheet() {
  const box = el('input', { type: 'text', value: set.name, maxLength: 40, autocomplete: 'off', ariaLabel: 'Display name' }), cancel = plainBtn('Cancel', () => sheet.close()); cancel.type = 'button';
  openSheet('Display name', el('form', { onsubmit: e => { e.preventDefault(); set.name = box.value.trim(); applySettings(); sheet.close(); again(); } }, el('p', { textContent: 'Optional. Only shown on this device.' }), box, el('button', { className: 'btn primary full', textContent: 'Save' }), cancel)); box.focus();
}
function historySheet() {
  const now = new Date(), to = dayKey(now), row = (t, from) => ['clock', t, () => clearSheet(t, from, to)];
  openSheet('Reading history', el('p', { textContent: 'Clear activity for a date range. Your items, notes and reading positions stay saved.' }), rowsOf([row('Today', to), row('Last 7 days', back(now, 6)), row('Last 30 days', back(now, 29)), row('All dates', '')]));
}
function clearSheet(name, from, to) {
  askSheet('Clear history?', name === 'Today' || !from ? name : `${name}: ${spanOf({ from, to })}`, ['Clear these dates from your history and weekly count? Your stamps, files, notes and reading positions stay saved. This cannot be undone.'], ['Cancel'], act('trash', 'Clear history', () => {
    putLog(dropDays(getLog(), from, to)); putVisits(dropVisits(getVisits(), from, to)); localStorage.setItem('plainpage-days', JSON.stringify(dropDays(getDays(), from, to))); putGoal(forget(weekly(), from, to, new Date()));
    localStorage.setItem('plainpage-cleared', JSON.stringify(from ? [...getCleared().filter(c => c[1] >= back(new Date(), 60)), [from, to]] : [])); sheet.close(); again();
  }, 'danger'), historySheet);
}
function aboutSheet() { openSheet('About Plainpage', el('p', { textContent: 'Crowded articles become calm pages. The author’s words stay the same.' }), el('div', { id: 'updates' }), el('p', { className: 'quiet', textContent: 'Your files stay on this device. Nothing is uploaded.' })); drawUpdate(); }

/* ---------- moving the library between devices ---------- */
async function backupSheet() {
  const note = el('p', { className: 'quiet' }), old = await store.removedDocs(); note.setAttribute('role', 'status');
  openSheet('Back up or restore', el('p', { textContent: 'Save items, marks, notes, notebooks, settings and activity in one file. Keep the file somewhere private.' }),
    ...(shelf.length ? [act('save', 'Save a backup', async () => { note.textContent = 'Preparing the file…'; try { await saveLibrary(); note.textContent = native ? 'Choose where to keep the file.' : 'Look for the file in your downloads.'; } catch (x) { console.error(x); note.textContent = 'The backup could not be made: ' + x.message; } }, 'primary full')] : []),
    act('reset', 'Restore a backup', () => $('#libfile').click(), 'full'), ...(old.length ? [rowsOf([['trash', 'Recently removed', () => removedSheet(backupSheet), '', count(old.length, 'item')]])] : []), note);
}
async function saveLibrary() {
  const items = []; for (const doc of await store.allDocs()) { const bytes = await store.getFile(doc.id); if (bytes) items.push({ doc, bytes }); }
  const { leftNotebook, ...look } = set; await saveFile(pack(items, { settings: look, days: getDays(), log: getLog(), visits: getVisits(), goal: weekly() }), `Plainpage library ${dayKey(new Date())}.plainpage`);
}
// Everything is read and checked before anything changes.
async function restoreSheet(file) {
  const cancel = () => plainBtn('Cancel', () => sheet.close()), fail = x => { console.error(x); openSheet('Couldn’t restore', el('p', { textContent: x instanceof SyntaxError ? 'This backup file is damaged.' : x.message }), el('p', { className: 'quiet', textContent: 'Your library has not changed.' }), act('reset', 'Choose another file', () => $('#libfile').click(), 'primary full'), cancel()); };
  openSheet('Restore a backup', el('p', { textContent: 'Checking the file…' }));
  try {
    const lib = await unpack(file); let here = 0; for (const { doc, bytes } of lib.docs) { if (store.idOf(await bytes()) !== doc.id) throw new Error('This backup file is damaged.'); if (await store.getDoc(doc.id)) here++; }
    openSheet('Restore this backup?', el('h3', { textContent: [count(lib.docs.length - here, 'new item'), here && count(here, 'match').replace('matchs', 'matches')].filter(Boolean).join(' • ') }), el('p', { textContent: 'New items are added. Items you already have keep your notes and get the notes from the backup too.' }),
      act('reset', 'Restore and combine', async () => { try { const done = await bringIn(lib); await showLibrary(); openSheet('Backup restored', el('h3', { textContent: done }), el('button', { className: 'btn primary full', textContent: 'View library', onclick: () => sheet.close() })); } catch (x) { fail(x); } }, 'primary full'), cancel());
  } catch (x) { fail(x); }
}
async function bringIn(lib) {
  const empty = !(await store.allDocs()).length; let added = 0, merged = 0;
  for (const { doc, bytes } of lib.docs) {
    const old = await store.getDoc(doc.id), now = old ? mergeDoc(old, doc) : doc; delete now.removed; await store.putFile(doc.id, await bytes()); await store.putDoc(now); old ? merged++ : added++;
  }
  localStorage.setItem('plainpage-days', JSON.stringify(mergeDays(getDays(), lib.days))); putLog(mergeLog(getLog(), lib.log)); putVisits(mergeVisits(getVisits(), lib.visits)); putGoal(localStorage.getItem('plainpage-goal') ? mergeGoal(weekly(), lib.goal) : { ...NEW, ...lib.goal });
  if (empty && lib.settings) { for (const k of Object.keys(set)) if (typeof lib.settings[k] === typeof set[k]) set[k] = lib.settings[k]; applySettings(); }
  return `${count(added, 'item')} added${merged ? `, ${merged} combined` : ''}`;
}

/* ---------- controls ---------- */
$('#file').onchange = e => { const list = [...e.target.files]; e.target.value = ''; addFiles(list); };
$('#dir').onchange = e => { const all = [...e.target.files], list = all.filter(isBook); e.target.value = ''; if (all.length) folderSheet(all[0].webkitRelativePath.split('/')[0], asList(list), all.length - list.length); };
$('#libfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreSheet(f); };
$('#addBtn').onclick = chooseFiles; $('#moreAdd').hidden = !canFolder; $('#moreAdd').onclick = moreSheet; $('#stopBtn').onclick = () => { stopAdding = true; };
$('#sortBtn').onclick = sortSheet; $('#removedRow').onclick = () => removedSheet(); $('#undoBtn').onclick = async () => { const fn = undoing; hideUndo(); await fn?.(); };
let lx = null; $('#library').addEventListener('touchstart', e => { lx = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
$('#library').addEventListener('touchend', e => { if (!lx) return; const dx = e.changedTouches[0].clientX - lx[0], dy = e.changedTouches[0].clientY - lx[1]; lx = null; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) turnShelf(dx < 0 ? 1 : -1); });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); if (!$('#library').hidden) addFiles([...e.dataTransfer.files]); });
$('#setBtn').onclick = showSettings; $('#statsBtn').onclick = showStats; $('#shelfBtn').onclick = showLibrary; $('#menuBtn').onclick = $('#dots').onclick = menu; $('#libBtn').onclick = showLibrary;
let qt; $('#q').oninput = () => { clearTimeout(qt); qt = setTimeout(() => { if ($('#q').value.trim().length > 1) { before ??= anchor ?? groups[0]; anchor = null; } else { anchor = before; before = null; } drawShelf(); }, 250); }; $('#qclear').onclick = clearSearch;
$('#exitFull').onclick = $('#goFull').onclick = toggleFull; $('#aside').onclick = aside;
$('#next').onclick = () => turn(1); $('#prev').onclick = () => turn(-1);
addEventListener('keydown', e => {
  if ($('#reader').hidden || sheet.open || e.target.closest('textarea,input')) return;
  if (e.key === 'Escape') return hidePick();
  if (e.key === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) return pickKey(0);
  if (byKeys && pick && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); return pickKey(e.key === 'ArrowDown' ? 1 : -1); }
  if (byKeys && pick && e.key === 'Enter' && !e.target.closest('#marker')) { e.preventDefault(); const q = pick.ranges; hidePick(); return highlight(q); }
  const d = { ArrowRight: 1, PageDown: 1, ArrowDown: 1, ArrowLeft: -1, PageUp: -1, ArrowUp: -1 }[e.key] || (e.key === ' ' && !(tabbed && e.target.closest('button')) ? (e.shiftKey ? -1 : 1) : 0);
  if (d) { e.preventDefault(); turn(d); }
});
const fingers = createFingers(), pg = $('#page');
// The original page: two fingers zoom, one finger moves the page when it is zoomed in. The page is drawn sharp when the fingers lift.
let pinch = null, drag = null; const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), box0 = $('#leaf');
pg.addEventListener('touchstart', e => {
  drag = null; if (!orig || !view || stroke || Date.now() - lastPen < 700) return; const t = e.touches;
  if (t.length === 2) { hold = null; const cx = (t[0].clientX + t[1].clientX) / 2, cy = (t[0].clientY + t[1].clientY) / 2, q = box0.getBoundingClientRect(); pinch = { from: gap(t) || 1, cx, cy, by: 1 }; box0.style.transformOrigin = `${cx - q.left}px ${cy - q.top}px`; }
  else if (t.length === 1 && zoom > 1) drag = { x: t[0].clientX, y: t[0].clientY, t: Date.now() };
}, { capture: true, passive: true });
pg.addEventListener('touchmove', e => {
  if (pinch && e.touches.length === 2) { pinch.by = Math.min(MOST / zoom, Math.max(1 / zoom, gap(e.touches) / pinch.from)); box0.style.transform = `scale(${pinch.by})`; }
  else if (drag) { if (hold?.on || stroke) { drag = null; box0.style.transform = ''; return; } drag.dx = drag.x - e.touches[0].clientX; drag.dy = drag.y - e.touches[0].clientY; box0.style.transform = `translate(${-drag.dx}px,${-drag.dy}px)`; }
}, { capture: true, passive: true });
const liftFingers = e => {
  if (pinch) { const p = pinch; pinch = null; fingers.clear(); held = Date.now(); if (e.type === 'touchend' && Math.abs(p.by - 1) > 0.04) zoomTo(zoom * p.by, p.cx, p.cy); else box0.style.transform = ''; return; }
  if (!orig || zoom <= 1) return; fingers.clear(); const d = drag; drag = null; if (!d) return; const still = () => { box0.style.transform = ''; };
  const { dx = 0, dy = 0 } = d; if (e.type !== 'touchend' || Math.hypot(dx, dy) < 12) return still(); held = Date.now();
  // Already at the edge: a quick swipe turns the page, or shows the bar, as it does without zoom.
  const { x, x2, y, y2, box } = view, ms = Date.now() - d.t, way = ms < 600 ? swipeOf(-dx, -dy, ms) : null;
  if ((way === 'next' || way === 'prev') && (dx > 0 ? x2 > box.x2 - 2 : x < box.x + 2)) return still(), turn(dx > 0 ? 1 : -1);
  if ((way === 'up' || way === 'down') && (dy > 0 ? y2 > box.y2 - 2 : y < box.y + 2)) return still(), showBar(dy > 0);
  slide(dx, dy);
};
pg.addEventListener('touchend', liftFingers, { capture: true }); pg.addEventListener('touchcancel', liftFingers, { capture: true });
$('#zoomIn').onclick = () => zoomTo(zoom * 1.4); $('#zoomOut').onclick = () => zoomTo(zoom / 1.4);
// On a computer: the wheel or trackpad moves a zoomed page, and zooms with Ctrl or a pinch.
let spin = null; pg.addEventListener('wheel', e => {
  if (!orig || !view) return; e.preventDefault(); spin ||= { by: 1, x: 0, y: 0 }; if (e.ctrlKey || e.metaKey) spin.by *= Math.exp(-e.deltaY / 200); else { spin.x += e.deltaX; spin.y += e.deltaY; }
  clearTimeout(spin.t); spin.t = setTimeout(() => { const s = spin; spin = null; if (s.by !== 1) zoomTo(zoom * s.by, e.clientX, e.clientY); else if (zoom > 1) slide(s.x, s.y); }, 90);
}, { passive: false });
// Swipes also count on the strip of the page bar, shown or not. A swipe that began as a long press picks words instead.
for (const area of [pg, $('#reader footer')]) {
  const each = (e, fn) => { for (const t of e.changedTouches) fn(t.identifier, t.clientX, t.clientY, Date.now()); };
  area.addEventListener('touchstart', e => { fingers.keep([...e.touches].map(t => t.identifier)); each(e, fingers.down); }, { passive: true });
  area.addEventListener('touchmove', e => each(e, fingers.move), { passive: true });
  area.addEventListener('touchcancel', () => fingers.clear());
  area.addEventListener('touchend', e => each(e, (...f) => {
    const way = fingers.up(...f); if (!way || Date.now() - lastPen < 700 || Date.now() - held < 500 || !getSelection().isCollapsed) return;
    if (way === 'next' || way === 'prev') turn(way === 'next' ? 1 : -1); else showBar(way === 'up');
  }));
}
pg.addEventListener('click', e => { if (e.target === pg) hidePick(); });

/* ---------- pen on the text: drag or draw a loop to highlight, tap as with a finger ---------- */
let stroke = null, lastPen = 0;
const caretAt = (x, y) => { if (orig) return wordAt(x, y, true); const f = flow.getBoundingClientRect(); x = Math.min(f.right - 2, Math.max(f.left + 1, x)); y = Math.min(f.bottom - 2, Math.max(f.top + 1, y)); const p = document.caretPositionFromPoint?.(x, y), q = p ? null : document.caretRangeFromPoint?.(x, y); const n = p?.offsetNode || q?.startContainer; return n && flow.contains(n) ? offsetOf(n, p ? p.offset : q.startOffset) : null; };
const lineHigh = () => orig ? 13 * view.k : set.size * set.lines / 10;
// Every word on the screen, with its place in the text and on the screen, in reading order.
function wordsShown() {
  const out = [];
  if (orig) {
    const q = $('#over').getBoundingClientRect(), { x, y, k } = view;
    for (const b of blocksOn(leaf)) if (b.type !== 'math') for (const m of b.text.matchAll(/\S+/g)) { // a word split over two lines has two places
      const s = m.index, e = s + m[0].length; for (const r of rectsOf(places.get(b.id) || [], s, e, leaf)) out.push({ block: b.id, s, e, x: q.left + (r.x - x) * k, x2: q.left + (r.x2 - x) * k, y: q.top + (r.y - y) * k, y2: q.top + (r.y2 - y) * k });
    }
    return out;
  }
  const r = document.createRange();
  for (const n of visible()) {
    const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let t; t = walk.nextNode();) {
      const at = t.parentElement._s; if (at === undefined || t.parentElement.tagName === 'BUTTON') continue;
      for (const m of t.data.matchAll(/\S+/g)) { r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); for (const q of r.getClientRects()) out.push({ block: +n.dataset.b, s: at + m.index, e: at + m.index + m[0].length, x: q.left, x2: q.right, y: q.top, y2: q.bottom }); }
    }
  }
  return out;
}
function strokeRanges(pts) {
  const ys = pts.map(p => p[1]), line = lineHigh(), xs = pts.map(p => p[0]); let a, z;
  // A loop takes what is inside it. A very flat one that holds no word is read as a stroke along the line.
  if (isLoop(pts, line)) { const r = wholeWords(circled(wordsShown(), pts)); if (r.length || Math.max(...ys) - Math.min(...ys) >= line * 0.9) return r; }
  // A stroke along one line is read at its middle height, so a slanted hand does not catch the next line.
  if (Math.max(...ys) - Math.min(...ys) < line * 0.9) { const y = [...ys].sort((p, q) => p - q)[ys.length >> 1]; a = caretAt(Math.min(...xs), y); z = caretAt(Math.max(...xs), y); }
  else { a = caretAt(...pts[0]); z = caretAt(...pts.at(-1)); }
  if (!a || !z) return [];
  if (a.block > z.block || (a.block === z.block && a.at > z.at)) [a, z] = [z, a];
  return a.block === z.block && a.at === z.at ? [] : rangesBetween(a, z);
}
pg.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'pen') return; lastPen = Date.now(); hidePick();
  const r = pg.getBoundingClientRect(), d = devicePixelRatio, cv = el('canvas', { id: 'trail' }); cv.width = r.width * d; cv.height = r.height * d;
  Object.assign(cv.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, -r.left * d, -r.top * d); g.lineCap = g.lineJoin = 'round'; g.lineWidth = orig ? 11 * view.k : set.size * 0.9;
  const rub = (e.buttons & 32) > 0; g.strokeStyle = rub ? '#999' : getComputedStyle(document.documentElement).getPropertyValue('--key');
  stroke = { id: e.pointerId, pts: [[e.clientX, e.clientY]], cv, g, rub, loop: false, target: e.target }; try { pg.setPointerCapture(e.pointerId); } catch {}
});
pg.addEventListener('pointermove', e => {
  if (!stroke || e.pointerId !== stroke.id) return; const { g, pts, cv } = stroke, [x, y] = pts.at(-1);
  if (!cv.isConnected) { if (Math.hypot(e.clientX - pts[0][0], e.clientY - pts[0][1]) < 10) return; document.body.append(cv); }
  g.beginPath(); g.moveTo(x, y); g.lineTo(e.clientX, e.clientY); g.stroke(); pts.push([e.clientX, e.clientY]);
  // Once the stroke closes into a loop it is drawn as a thin line, so the reader sees that the words inside will be taken.
  const loop = isLoop(pts, lineHigh()); if (loop === stroke.loop) return; stroke.loop = loop;
  if (loop) { g.save(); g.lineWidth = 3; g.strokeStyle = '#000'; } else g.restore();
  g.clearRect(0, 0, innerWidth, innerHeight); g.beginPath(); pts.forEach(p => g.lineTo(...p)); g.stroke();
});
const endStroke = e => {
  if (!stroke || e.pointerId !== stroke.id) return; const { pts, cv, rub, target } = stroke; if (e.type === 'pointerup') pts.push([e.clientX, e.clientY]);
  const dragged = cv.isConnected || Math.hypot(pts.at(-1)[0] - pts[0][0], pts.at(-1)[1] - pts[0][1]) >= 10; stroke = null; lastPen = Date.now(); cv.remove();
  if (e.type === 'pointercancel') return;
  if (!dragged) { if (penTouch) target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: pts[0][0], clientY: pts[0][1] })); return; }
  penDragged = Date.now(); const ranges = strokeRanges(pts); if (!ranges.length) return;
  if (rub) return touching(rec.marks, ranges).forEach(removeMark);
  highlight(ranges, 1500);
};
pg.addEventListener('pointerup', endStroke); pg.addEventListener('pointercancel', endStroke);
// The browser would otherwise start its own text selection or scrolling under the pen.
let penTouch = false;
pg.addEventListener('touchstart', e => { penTouch = !!stroke; if (stroke) { e.preventDefault(); fingers.clear(); } }, { passive: false });
pg.addEventListener('mousedown', e => { if (stroke) e.preventDefault(); });
// Taps from a resting hand, or the click that follows a pen drag, are not commands.
let penDragged = 0;
pg.addEventListener('click', e => { if ((e.pointerType === 'touch' && Date.now() - lastPen < 700) || Date.now() - penDragged < 80) e.stopPropagation(); }, true);

let rz; addEventListener('resize', () => { fitFull(); clearTimeout(rz); rz = setTimeout(() => { settle(); if (!$('#library').hidden && shelf.length && document.activeElement !== $('#q')) drawShelf(); else if (!$('#stats').hidden) drawStats(); }, 200); });

/* ---------- newer versions of the Android app ---------- */
// Android asks GitHub for the number of the newest version, at most once a day. Nothing about the reader is sent.
const APP = native?.version?.(), getUpdate = () => JSON.parse(localStorage.getItem('plainpage-update') || '{}');
let asked = false, answer = '';
function drawUpdate() {
  if (!$('#settings').hidden) drawSettings();
  const { tag } = getUpdate(), on = newer(tag, APP), box = $('#updates'); if (!box || !APP) return;
  const say = el('p', { id: 'appver', textContent: answer || (on ? `Version ${tag.slice(1)} of Plainpage is available. You have ${APP}.` : `Version ${APP}`) }); say.setAttribute('role', 'status');
  box.replaceChildren(say, on ? act('save', 'Get the update', updateSheet, 'primary full') : el('button', { className: 'btn full', textContent: 'Check for updates', onclick: () => checkUpdate(true) }));
}
function checkUpdate(byHand) {
  answer = ''; drawUpdate(); if (!APP || (!byHand && getUpdate().day === dayKey(new Date()))) return;
  asked = !!byHand; if (byHand) { answer = 'Checking…'; drawUpdate(); } native.checkUpdate();
}
window.plainpageUpdate = tag => {
  const mine = asked; asked = false; if (tag) localStorage.setItem('plainpage-update', JSON.stringify({ day: dayKey(new Date()), tag }));
  answer = !mine ? '' : !tag ? 'Could not check. Is Wi-Fi on?' : newer(tag, APP) ? '' : `Version ${APP} is the newest.`; drawUpdate();
};
const updateSheet = () => { openSheet('Update Plainpage', el('p', { textContent: 'Your browser will download the new version. When it is done, open the file and tap Install or Update.' }), el('p', { textContent: 'Your articles, notes and settings stay. Do not uninstall Plainpage first: that would delete them.' }),
  el('button', { className: 'btn primary full', textContent: 'Download', onclick: () => { sheet.close(); native.getUpdate(getUpdate().tag); } }), plainBtn('Not now', () => sheet.close())); upTo(aboutSheet); };

applySettings(); settle(); showLibrary();

/* ---------- inside the Android app ---------- */
window.plainpageOpen = async (url, name) => { if (sheet.open) sheet.close(); await showLibrary(); try { await addAll([{ name, read: () => bytesOf(url) }]); } catch (e) { explain(e); } };
const bytesOf = async url => { const r = await fetch(url); if (!r.ok) throw new Error('The file could not be read.'); return new Uint8Array(await r.arrayBuffer()); };
// The files of a folder picked in Android: [address, name] pairs, and how many others there were.
window.plainpageFolder = (list, other = 0) => folderSheet('', list.map(([url, name]) => ({ name, read: () => bytesOf(url) })), other);
// The tablet's Back gesture closes the nearest thing first. False means there is nothing left to close.
window.plainpageBack = () => {
  if (sheet.open) dismiss(); else if (pick) hidePick(); else if (full) toggleFull(); else if (!$('#stats').hidden && statsView !== 'over') openView('over'); else if (!$('#reader').hidden || $('#library').hidden) showLibrary(); else if (setupStep > 1) welcome(setupStep - 1); else return false;
  return true;
};
native?.ready();
