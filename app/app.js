import * as pdfjs from './pdf4/pdf.min.mjs';
import { extractPage } from './extract.js';
import { convert } from './convert.js';
import { layoutPass, MODEL } from './layout.js';
import { pageModel } from './page.js';
import * as store from './store.js';
import { searchDoc, around } from './search.js';
import { createNotebook } from './notebook.js';
import { pressureOf, segment, finish, drawStroke, lift } from './ink.js';
import { addMark, touching, remap } from './marks.js';
import { readShare, partsOf, isDone, partShare, dayKey, addDone, lastWeek, streakOf } from './goals.js';

import { pack, unpack, mergeDoc, mergeDays } from './transfer.js';
import { addPage, sumOf, paceOf, back, calendar, dropDays, dropArticle, mergeLog } from './log.js';
import { hidden, ownedNotes, unnumbered } from './chips.js';
import { newer } from './update.js';
import { icon } from './icons.js';
import { PICTURE, COLOURS } from './welcome.js';
import { unitsOf } from './units.js';
import { itemsOf, printed, place, rectsOf, nearest, stepsOf, within } from './leaf.js';
import { isLoop, circled } from './lasso.js';

const native = window.PlainpageNative; // present only inside the Android app
const VERSION = 21; // raise when conversion rules change, so saved articles are rebuilt
const at = p => new URL(p, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = at('./pdf4/pdf.worker.min.mjs');
const openPdf = bytes => pdfjs.getDocument({ data: bytes.slice(), fontExtraProperties: true, verbosity: 0, standardFontDataUrl: at('./pdf4/standard_fonts/'), cMapUrl: at('./pdf4/cmaps/'), cMapPacked: true }).promise;

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
// Buttons with an icon: with words beside it, or alone with the words read out by a screen reader.
const act = (ic, text, onclick, cls = '') => el('button', { className: 'btn ' + cls, onclick }, icon(ic), el('span', { textContent: text }));
const only = (ic, name, onclick, cls = '') => el('button', { className: 'btn icon ' + cls, onclick, ariaLabel: name, title: name }, icon(ic));
const way = (ic, title, text, onclick, cls = '') => el('button', { className: 'btn way ' + cls, onclick }, icon(ic), el('span', {}, el('b', { textContent: title }), el('span', { textContent: text })));
const toggle = (ic, name, on, fn) => { const b = el('button', { className: 'switch', onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); fn(v); } }, icon(ic), el('span', { textContent: name }), el('i', { className: 'knob' })); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', !!on); return b; };
for (const n of document.querySelectorAll('[data-icon]')) { n.prepend(icon(n.dataset.icon)); if (n.ariaLabel && !n.title) n.title = n.ariaLabel; }
const flow = $('#flow'), sheet = $('#sheet'), marker = $('#marker');

let rec = null, pdf = null, sec = 0, page = 0, pages = 1, step = 1, pick = null, compare = false, one = false, para = 0, drawn = 0;

/* ---------- settings ---------- */
const RANGES = { size: [16, 44, 1], letters: [0, 15, 1], lines: [13, 26, 1], margin: [0, 32, 2] };
const set = Object.assign({ font: 'Atkinson', size: 22, letters: 4, lines: 17, margin: 20, paper: 'white', cites: 'fold', notes: 'fold', ital: 'bold', edges: 'both', fit: 'page', chips: 'fold', buttons: true, side: { wide: 'left', tall: 'left' }, goals: false, minutes: 5, daily: 2, name: '', askedName: false }, JSON.parse(localStorage.getItem('plainpage-settings') || '{}'));
if (set.size < 16) set.size = [18, 20, 22, 25, 28, 32, 37][set.size] || 22; // settings saved by the first version
if (!set.leftNotebook) { set.side = { wide: 'left', tall: 'left' }; set.leftNotebook = true; } // the notebook moved to the left; Move still changes it
set.colour ||= 'yellow'; // the colour scheme, one of COLOURS
if (set.cites === 'full' || set.notes === 'full') set.chips = 'full';
// Few words fit on a narrow line, so even edges would leave holes in it.
const edgesFor = width => width < 14 * set.size ? 'left' : '';
function applySettings() {
  const r = document.documentElement;
  r.dataset.paper = set.paper; r.dataset.colour = set.colour;
  // Word gaps grow with letter gaps, otherwise words run together.
  for (const [k, v] of Object.entries({ '--font': set.font, '--size': set.size + 'px', '--ls': set.letters / 100 + 'em', '--ws': set.letters * 0.04 + 'em', '--lead': set.lines / 10, '--margin': set.margin + '%', '--align': set.edges === 'both' ? 'justify' : 'left' })) r.style.setProperty(k, v);
  const sample = $('#preview p'); if (sample) sample.style.textAlign = edgesFor(sample.clientWidth);
  localStorage.setItem('plainpage-settings', JSON.stringify(set));
}

/* ---------- library ---------- */
// The bar with the three main buttons. It is the same in the library and in My reading, and away while setting up and in an article.
function mainNav(on) { $('#nav').hidden = !on; for (const [id, name] of [['#shelfBtn', 'library'], ['#statsBtn', 'stats']]) on === name ? $(id).setAttribute('aria-current', 'page') : $(id).removeAttribute('aria-current'); }
let lead = ''; const say = t => { $('#status').textContent = lead + t; };
let shelf = [], sort = 'recent', shelfPage = 0;
async function showLibrary() {
  leavePage(); $('#stats').hidden = true; mainNav('library');
  await flush(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  setFull(false, true); closeNotebook(true); $('#reader').hidden = true; $('#library').hidden = false; hidePick(); document.title = 'Plainpage';
  await readShelf(); drawToday(); checkUpdate();
}
async function readShelf() { try { shelf = await store.allDocs(); } finally { askName(); } $('#shelfbox').hidden = !shelf.length; $('#intro').hidden = shelf.length > 0; $('#library').classList.toggle('empty', !shelf.length); drawShelf(); }
const snippet = (d, h) => { const [a, m, z] = around(d.data.blocks[h.block].text, h.s, h.e); return el('span', {}, a, el('mark', { textContent: m }), z); };
const hitButton = (d, h, go) => el('button', { className: 'hit', onclick: go }, el('b', { textContent: h.kind === 'note' ? 'Your note: ' + h.note : sectionName(d, h.block) }), snippet(d, h.kind === 'note' ? { ...h, e: Math.min(h.e, h.s + 120) } : h));
const sectionName = (d, id) => { const s = d.data.sections.find(s => id >= s.from && id <= s.to); return !s || s.title === 'Start' ? 'First page' : s.title; };
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function drawShelf() {
  const q = $('#q').value.trim(), on = q.length > 1;
  $('#sortBtn').replaceChildren(icon('sort'), el('span', {}, ...(sort === 'recent' ? ['Recent', el('i', { textContent: ' first' })] : ['A to Z']))); $('#qclear').hidden = !q;
  const rows = shelf.map(d => ({ d, r: on ? searchDoc(d, q, 3) : null })).filter(x => !on || x.r.title || x.r.total);
  rows.sort((a, b) => (on ? b.r.title - a.r.title : 0) || (sort === 'title' ? a.d.title.localeCompare(b.d.title) : b.d.opened - a.d.opened));
  $('#found').textContent = on ? (rows.length ? `Found in ${count(rows.length, 'article')}` : `Nothing found for “${q}”`) : '';
  const items = rows.map(({ d, r }) => {
    const p = Math.round((d.pos.pct || 0) * 100), marks = new Set(d.marks.map(m => m.id)).size, pagesOfNotes = (d.notebook || []).filter(n => n.ink.length).length;
    const meta = [count(d.data.stats.pages, 'PDF page'), marks && count(marks, 'mark'), pagesOfNotes && count(pagesOfNotes, 'notebook page')].filter(Boolean).join(', ');
    const li = el('li', {}, el('div', { className: 'art' }, el('div', { className: 'info' }, el('h3', { textContent: d.title }), el('span', { textContent: meta }), progressRow(d, p)),
      el('div', { className: 'row' }, ...(p ? [only('reset', 'Reset progress of ' + d.title, () => askReset(d))] : []), only('trash', 'Remove ' + d.title, () => askRemove(d)), el('button', { className: 'btn primary', textContent: 'Open', onclick: () => load(d.id) }))));
    if (r) { li.append(...r.hits.slice(0, 3).map(h => hitButton(d, h, () => load(d.id, h)))); if (r.total > 3) li.append(el('button', { className: 'hit', onclick: async () => { await load(d.id); searchSheet(q); } }, el('b', { textContent: `See all ${r.total} places` }))); }
    return li;
  });
  // As many articles as fit on the screen, so the list is turned like a page instead of scrolled.
  const list = $('#shelf'), pager = $('#pager'); list.replaceChildren(...items); pager.hidden = false;
  const room = Math.max(360, innerHeight - list.getBoundingClientRect().top - scrollY - pager.offsetHeight - 40), tall = items.map(n => n.getBoundingClientRect().height), starts = [0]; let used = 0;
  tall.forEach((h, i) => { if (used && used + h > room) { starts.push(i); used = 0; } used += h; });
  shelfPage = Math.min(Math.max(0, shelfPage), starts.length - 1);
  list.replaceChildren(...items.slice(starts[shelfPage], starts[shelfPage + 1])); pager.hidden = starts.length < 2;
  $('#shelfNo').textContent = `Page ${shelfPage + 1} of ${starts.length}`; $('#shelfPrev').disabled = !shelfPage; $('#shelfNext').disabled = shelfPage === starts.length - 1;
}
const turnShelf = d => { if ($('#pager').hidden || $(d < 0 ? '#shelfPrev' : '#shelfNext').disabled) return; shelfPage += d; drawShelf(); scrollTo(0, 0); };
function progressRow(d, p) {
  const bar = el('div', { className: 'bar' }, el('i')); bar.firstChild.style.width = p + '%';
  for (const [k, v] of Object.entries({ role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': p, 'aria-label': 'Read so far' })) bar.setAttribute(k, v);
  return el('div', { className: 'prog' }, bar, el('span', { textContent: p + '%' }));
}
function askReset(d) {
  openSheet('Start this article again?', el('p', { textContent: `“${d.title}” goes back to 0% and opens at the first page. Your marks, notes and notebook are kept.` }),
    el('div', { className: 'row' }, act('reset', 'Reset progress', async () => { d.pos = { sec: 0, block: 0, pct: 0 }; d.seen = []; await store.putDoc(d); sheet.close(); showLibrary(); }, 'primary'), el('button', { className: 'btn', textContent: 'Cancel', onclick: () => sheet.close() })));
}
function askRemove(d) {
  openSheet('Remove this article?', el('p', { textContent: `“${d.title}” and its ${d.marks.length} marks and notes will be deleted from this device. This cannot be undone.` }),
    el('div', { className: 'row' }, act('trash', 'Remove', async () => { await store.removeDoc(d.id); sheet.close(); showLibrary(); }, 'primary'), el('button', { className: 'btn', textContent: 'Keep', onclick: () => sheet.close() })));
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
// Say which step failed and why, so a problem on a tablet can be diagnosed without its console.
let stage = '';
function explain(e) {
  console.error(stage, e);
  if (e?.name === 'PasswordException') return say('This PDF is locked with a password. Save an unlocked copy and open that.');
  const v = navigator.userAgent.match(/(?:Chrome|Firefox|Version)\/[\d.]+/)?.[0] || navigator.userAgent;
  const why = { 'reading the file': 'The browser could not read this file. If it is in cloud storage, download it to the device first.', 'checking the file': 'This file is not a complete PDF. Download it again and retry.', 'saving': 'The article was converted, but this browser could not save it.' }[stage] || 'Something went wrong while converting this PDF.';
  $('#status').replaceChildren(why, el('br'), el('span', { className: 'small', textContent: `Details: ${stage}; ${e?.name || 'Error'}: ${e?.message || e}; ${v}` }));
}
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const addFiles = files => addAll([...files].map(f => ({ name: f.name, read: async () => new Uint8Array(await f.arrayBuffer()) })));
// Put one PDF in the library. Tells whether it is new, was here already, or is a scan without text.
async function take(bytes, name, when) {
  stage = 'checking the file';
  if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF')) throw new Error(`${bytes.length} bytes, no PDF header`);
  stage = 'looking in the library';
  const id = store.idOf(bytes); if (await store.getDoc(id)) return { id, was: 'here' };
  say('Opening the PDF…'); stage = 'opening the PDF';
  const data = await build(bytes, name); if (data.scanned) return { was: 'scan' };
  stage = 'saving'; await store.putFile(id, bytes);
  await store.putDoc({ id, title: data.title, name, data, v: VERSION, marks: [], pos: { sec: 0, block: 0 }, opened: when });
  return { id, was: 'new' };
}
// One file opens at once. Several files, or a folder, only go to the library.
let adding = false, stopAdding = false;
async function addAll(list) {
  if (adding || !list.length) return; adding = true; stopAdding = false; $('#stopBtn').hidden = list.length < 2; const now = Date.now();
  try {
    if (list.length === 1) {
      try {
        stage = 'reading the file'; say('Opening the PDF…'); const r = await take(await list[0].read(), list[0].name, now);
        if (r.was === 'scan') say('This PDF is a scan: it holds pictures of pages, not text. This version cannot read scans yet.'); else { stage = 'showing the article'; await load(r.id); }
      } catch (e) { explain(e); }
      return;
    }
    const n = { new: 0, here: 0 }, bad = []; let i = 0;
    for (const f of list) {
      if (stopAdding) break; lead = `${++i} of ${list.length}, ${f.name}: `;
      try { stage = 'reading the file'; say('Opening the PDF…'); const r = await take(await f.read(), f.name, now - i); if (r.was === 'scan') bad.push(f.name + ' (a scan without text)'); else n[r.was]++; }
      catch (e) { console.error(f.name, stage, e); bad.push(f.name + (e?.name === 'PasswordException' ? ' (locked with a password)' : '')); }
    }
    lead = ''; if (!$('#library').hidden) await readShelf();
    say([`${count(n.new, 'article')} added.`, n.here && `${n.here} already in the library.`, stopAdding && 'Stopped.', bad.length && `Could not be read: ${bad.join(', ')}.`].filter(Boolean).join(' '));
  } finally { doneLooking(); adding = false; lead = ''; $('#stopBtn').hidden = true; }
}
// One way in: files or a whole folder.
function addSheet() {
  const pick = fn => () => { sheet.close(); fn(); }, help = native ? el('details', {}, el('summary', { textContent: 'Adding from Google Drive or Download' }),
    el('p', { textContent: 'Google Drive may not be offered when you choose a folder. Tap Choose PDF files instead, choose Drive in the menu of the file window and open the folder. Hold your finger on one PDF, then tap the others or choose Select all.' }),
    el('p', { textContent: 'Android does not allow the main Download folder itself. Open a folder inside it, or choose the files instead.' })) : el('p', { className: 'small', textContent: 'You can also drag PDF files onto the library.' });
  openSheet('Add articles', el('div', { className: 'ways' }, way('page', 'Choose PDF files', 'One opens at once, several go to your library', pick(() => $('#file').click()), 'primary'),
    way('folder', 'Choose a folder', 'Every PDF in it, also in the folders inside it', pick(() => native ? native.openFolder() : $('#dir').click()))), help);
}
async function load(id, hit) {
  rec = await store.getDoc(id);
  const bytes = await store.getFile(id);
  if (rec.v !== VERSION) {
    const was = rec.data; say('Updating this article to the newest conversion…'); rec.data = await build(bytes, rec.name, was.layout); doneLooking(); rec.v = VERSION;
    rec.marks = remap(rec.marks, was.blocks, rec.data.blocks);
    const [here] = remap([{ block: rec.pos.block, s: 0, e: 1 }], was.blocks, rec.data.blocks), S = rec.data.sections;
    rec.pos = { ...rec.pos, block: here.block, sec: Math.max(0, S.findIndex(s => here.block >= s.from && here.block <= s.to)) };
    if (rec.seen) { const read = new Set(rec.seen.map(i => was.blocks[i]?.text)); rec.seen = rec.data.blocks.filter(b => read.has(b.text)).map(b => b.id); }
    for (const p of rec.notebook || []) p.from = Math.max(0, S.findIndex(s => s.title === was.sections[p.from]?.title));
  }
  // Articles opened before progress was counted this way: what lies before the saved place was read.
  if (!rec.seen) { rec.seen = rec.data.blocks.filter(b => (rec.pos.pct || 0) >= 0.97 || b.id < rec.pos.block).map(b => b.id); rec.pos.pct = readShare(rec.data, rec.seen); }
  places.clear(); leaves.clear(); zoom = 1; orig = rec.view === 'pdf'; if (orig) { one = false; if (compare) setCompare(false, true); }
  parts = null; owned = ownedNotes(rec.data.blocks); peek = false; rec.opened = Date.now(); await store.putDoc(rec); say('');
  pdf = await openPdf(bytes);
  $('#library').hidden = $('#stats').hidden = true; mainNav(); $('#reader').hidden = false; document.title = rec.title;
  await document.fonts.ready;
  applyChrome();
  if (hit) goTo(hit); else showSection(Math.min(rec.pos.sec, rec.data.sections.length - 1), rec.pos.block, false, rec.pos.at);
}
// Open the page that holds a search hit and outline the words.
let found = null;
function goTo(h) { found = h; const i = rec.data.sections.findIndex(s => h.block >= s.from && h.block <= s.to); showSection(i, h.block); openHidden(h.block); }
// Something inside a folded footnote: the page shows its paragraph, so open the footnote itself too.
function openHidden(id) { if (orig) return; const b = rec.data.blocks[id]; if (!shown(b)) showNotes([{ id }]); }
let saveT, unsaved = null; const flush = async () => { clearTimeout(saveT); const r = unsaved; unsaved = null; if (r) await store.putDoc(r); };
const save = (wait = 250) => { clearTimeout(saveT); unsaved = rec; saveT = setTimeout(flush, wait); };
addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

/* ---------- drawing the text ---------- */
const TAGS = { b: 'b', i: 'i', sup: 'sup', sub: 'sub' };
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
function fill(node, b) {
  // A whole paragraph in bold is tiring and stresses nothing, so it is shown in the normal weight.
  const heavy = b.text.length > 200 && b.marks.filter(m => m.t === 'b').reduce((n, m) => n + m.e - m.s, 0) > b.text.length * 0.8;
  const slanted = b.marks.filter(m => m.t === 'i').reduce((n, m) => n + m.e - m.s, 0), ital = set.ital === 'keep' ? 'i' : b.type === 'ref' || slanted > b.text.length * 0.5 ? null : 'b';
  const t = b.text, view = keepTogether(t), fold = [];
  for (const c of set.cites === 'full' ? [] : b.cites || []) { const h = set.cites === 'hide' ? hidden(t, c) : c; if (h) fold.push({ ...h, cite: c, label: c.ids.length > 1 ? `${c.ids.length} refs` : 'ref' }); }
  for (const f of set.notes === 'full' ? [] : b.notes || []) fold.push({ ...(set.notes === 'hide' ? hidden(t, f) || f : f), foot: f, label: 'note ' + f.key });
  const hl = rec.marks.filter(m => m.block === b.id).concat(pick?.ranges.filter(r => r.block === b.id).map(r => ({ ...r, kind: 'pick' })) || [], found?.block === b.id ? [{ s: found.s, e: found.e, kind: 'found' }] : []);
  const cuts = new Set([0, t.length]);
  for (const m of [...b.marks, ...hl, ...fold]) { cuts.add(m.s); cuts.add(m.e); }
  const pts = [...cuts].filter(p => p >= 0 && p <= t.length).sort((a, z) => a - z);
  for (let i = 0; i < pts.length - 1; i++) {
    const s = pts[i], e = pts[i + 1], c = fold.find(c => s >= c.s && e <= c.e);
    if (c) { if (s === c.s && (c.cite ? set.cites : set.notes) === 'fold') node.append(Object.assign(el('button', { className: 'cite', type: 'button', textContent: c.label }), { cite: c.cite, foot: c.foot, _s: c.s, _e: c.e })); }
    else {
      let n = el('span'); const sign = b.marks.find(m => m.t === 'sign' && m.s <= s && m.e >= e); if (sign) n.append(signOf(sign)); else pieces(n, view.slice(s, e), s); n._s = s; n._e = e; const leaf = n;
      for (const m of b.marks) { const tag = m.t === 'i' ? ital : m.t === 'b' && heavy ? null : TAGS[m.t]; if (m.s <= s && m.e >= e && tag && b.type !== 'heading') n = el(tag, {}, n); }
      for (const m of hl) if (m.s <= s && m.e >= e) { leaf.classList.add('hl', m.id ? 'key' : m.kind); if (m.id) leaf.markId = m.id; }
      node.append(n);
    }
    for (const m of hl) if (m.id && m.e === e && m.last && (m.note || m.ink)) node.append(Object.assign(el('button', { className: 'pin', type: 'button', textContent: 'my note' }), { pin: m.id }));
  }
}
function blockNode(b, W, H) {
  let n;
  if (b.crop) {
    const c = b.crop.as || b.crop, ratio = (c.x2 - c.x) / (c.y2 - c.y), w = Math.min(W, H * 0.72 * ratio, b.type === 'math' ? (c.x2 - c.x) * set.size / 10 : 1e9);
    const cv = el('canvas'); cv.style.width = w + 'px'; cv.style.height = w / ratio + 'px'; cv.crop = b.crop; cv.cssW = w;
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', b.inside || b.text);
    n = el('figure', {}, cv);
    if (b.type !== 'math') { const cap = el('figcaption'); fill(cap, b); n.append(cap); }
  } else {
    n = el(b.type === 'title' ? 'h1' : b.type === 'heading' ? 'h' + Math.min(4, b.level + 1) : b.type === 'code' ? 'pre' : 'p', { className: b.type });
    fill(n, b);
  }
  n.dataset.b = b.id; return n;
}
let owned = new Set(); const shown = b => b.type !== 'note' || set.notes === 'full' || !owned.has(b.id);
const inSection = (i = sec) => { const s = rec.data.sections[i]; return rec.data.blocks.slice(s.from, s.to + 1).filter(shown); };

const units = i => unitsOf(inSection(i));
function showSection(i, block, last, at) {
  clock.start();
  if (orig) { sec = i; return onLeaf(() => showLeaf({ block: block ?? rec.data.sections[i].from, at })); }
  while (block > 0 && !shown(rec.data.blocks[block])) { block--; at = undefined; } // a footnote opens from the paragraph before it
  sec = i;
  if (one) { const u = units(); para = last ? u.length - 1 : Math.max(0, u.findIndex(u => u.some(b => b.id === block))); }
  render(block, last, at);
}
// Draw again after a change of size or settings. The saved place stays put, so changing back returns to the same page.
const relayout = () => render(rec.pos.block, false, rec.pos.at, true);
// Left edge of a character in the text, or null when it is not drawn as text.
function edgeOf(n, at) {
  const x = at === undefined ? null : [...n.querySelectorAll('span,button')].filter(x => x._s <= at && x._e > at).at(-1); if (!x) return null;
  if (x.firstChild?.nodeType !== 3 || x.tagName === 'BUTTON') return x.getClientRects()[0]?.left;
  const r = document.createRange(), i = Math.min(at - x._s, x.firstChild.length - 1); r.setStart(x.firstChild, i); r.setEnd(x.firstChild, i + 1); return r.getClientRects()[0]?.left;
}
function render(block, last, at, keep) {
  drawn++; flow.hidden = orig; $('#leaf').hidden = $('#zoom').hidden = !orig;
  if (orig) return onLeaf(() => showLeaf({ block, at, keep }));
  const box = $('#page'), cs = getComputedStyle(box), availW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const H = Math.floor(box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
  // Beside another pane the space is already narrow, so margins shrink with it.
  const side = (compare || nbOpen) && $('#stage').clientWidth > box.clientWidth * 1.3 ? 0.4 : 1;
  const W = Math.floor(Math.max(180, availW * (1 - 2 * set.margin * side / 100))), gap = 40;
  Object.assign(flow.style, { width: W + 'px', columnWidth: W + 'px', columnGap: gap + 'px', textAlign: edgesFor(W) });
  const list = one ? units()[para] : inSection();
  flow.replaceChildren(...list.map(b => blockNode(b, W, H)));
  step = W + gap; pages = Math.max(1, Math.round((flow.scrollWidth + gap) / step));
  page = last ? pages - 1 : 0;
  if (!last && block != null) { const n = flow.querySelector(`[data-b="${block}"]`); const f = found?.block === block && flow.querySelector('.found'), t = f || n; if (t) page = Math.min(pages - 1, Math.max(0, Math.floor((((f ? null : edgeOf(n, at)) ?? t.getBoundingClientRect().left) - flow.getBoundingClientRect().left + flow.scrollLeft + 5) / step))); }
  countPages(W, H); go(keep); drawPictures(drawn);
}
// How many pages every section takes at this size, so the footer can say how many are left. The other sections are laid out
// out of sight, a little at a time, and the result is kept until the size or a setting changes.
let counts = null, countKey = '';
function countPages(W, H) {
  const { font, size, letters, lines, edges, ital, cites, notes, chips } = set, key = JSON.stringify([rec.id, W, H, one, font, size, letters, lines, edges, ital, cites, notes, chips]);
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
// The footer: pages to the end with a bar for the whole article and, with goals on, a bar for the part being read. Both follow
// the page on screen: empty on the first page. What was read before does not fill them, so going back empties them again.
const fillBar = (id, share) => { $(id + ' i').style.width = Math.max(0, Math.min(1, share)) * 100 + '%'; };
function sayPages() {
  const S = rec.data.sections; sayPart(firstBlock());
  if (counts) {
    const sum = a => a.reduce((x, n) => x + n, 0), all = sum(counts.flat()), at = sum(counts.slice(0, sec).flat()) + sum(counts[sec].slice(0, one ? para : 0)) + page;
    $('#count').textContent = toEnd(all - 1 - at); return fillBar('#bar', all > 1 ? at / (all - 1) : 1);
  }
  const words = a => a.reduce((n, s) => n + s.words, 0); $('#count').textContent = ''; // still counting the pages
  fillBar('#bar', (words(S.slice(0, sec)) + S[sec].words * (one ? para / units().length : page / pages)) / (words(S) || 1));
}
const toEnd = n => n > 0 ? `${count(n, 'page')} to the end` : 'Last page';
function go(keep) {
  flow.scrollLeft = page * step;
  const S = rec.data.sections, n = one ? units().length : 0, first = firstBlock();
  $('#where').textContent = S[sec].title === 'Start' ? rec.title : S[sec].title;
  const end = sec === S.length - 1 && page === pages - 1 && (!one || para === n - 1);
  $('#prev').disabled = sec === 0 && page === 0 && (!one || para === 0);
  $('#next').disabled = sec === S.length - 1 && page === pages - 1 && (!one || para === n - 1);
  if (end) markRead(); // there is no next page to turn to
  const top = keep ? rec.pos : topOf(first);
  rec.pos = { sec, block: top.block, at: top.at, pct: readShare(rec.data, rec.seen) }; sayPages(); save();
  if (compare) drawOriginal();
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
const turn = d => orig ? onLeaf(() => turnNow(d)) : turnNow(d);
async function turnNow(d) {
  const before = rec.seen, was = stamp(), ms = clock.read(); if (d > 0) markRead();
  await (orig ? moveLeaf(d) : move(d));
  if (!orig || was.leaf !== leaf) { if (d > 0) logPage(was, orig ? 0 : stamp().at, ms); clock.start(); }
  if (set.goals && rec.seen !== before) { const n = allParts().filter(p => !isDone(p, before) && isDone(p, rec.seen)).length; if (n) countParts(n); }
}
function move(d) {
  hidePick(); found = null;
  const S = rec.data.sections, n = one ? units().length : 0;
  if (page + d >= 0 && page + d < pages) { page += d; return go(); }
  if (one && para + d >= 0 && para + d < n) { para += d; return render(null, d < 0); }
  if (S[sec + d]) showSection(sec + d, S[sec + d].from, d < 0);
}

/* ---------- what was read, and for how long ---------- */
const getLog = () => JSON.parse(localStorage.getItem('plainpage-log') || '{}'), putLog = l => localStorage.setItem('plainpage-log', JSON.stringify(l));
// Time on this page. It stands still while a menu or a note is open, and while the app is out of sight.
const clock = {
  ms: 0, since: null, read() { return this.ms + (this.since === null ? 0 : Date.now() - this.since); }, stop() { this.ms = this.read(); this.since = null; },
  go() { if (this.since === null && !document.hidden && !sheet.open) this.since = Date.now(); }, start() { this.ms = 0; this.since = null; this.go(); },
};
sheet.addEventListener('close', () => clock.go());
const wordsIn = b => b.type === 'note' ? 0 : b.crop ? 30 : b.text.split(/\s+/).length;
// Where this page starts, counted in words from the start of the article. On the original page: how many words the page holds.
function stamp() {
  const B = rec.data.blocks;
  if (orig) return { leaf, words: blocksOn(leaf).reduce((n, b) => { const all = (places.get(b.id) || []).filter(Boolean); return n + wordsIn(b) * (all.length ? all.filter(c => c.page === leaf).length / all.length : 1); }, 0) };
  const top = topOf(firstBlock()), b = B[top.block]; return { at: B.slice(0, top.block).reduce((n, x) => n + wordsIn(x), 0) + (b.text ? wordsIn(b) * Math.min(1, (top.at || 0) / b.text.length) : 0) };
}
const logPage = (was, to, ms) => putLog(addPage(getLog(), dayKey(new Date()), rec.id, was.words ?? to - was.at, ms));
// The last page has no next page to turn to, so it is counted when the reader leaves it.
function leavePage() {
  if (!rec || $('#reader').hidden) return; if ($('#next').disabled) logPage(stamp(), rec.data.blocks.reduce((n, b) => n + wordsIn(b), 0), clock.read()); clock.start();
}
addEventListener('visibilitychange', () => { if (document.hidden) { clock.stop(); if ($('#next').disabled) leavePage(); } else clock.go(); });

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
  $('#where').textContent = S[sec].title === 'Start' ? rec.title : S[sec].title;
  sayPart(first); $('#count').textContent = `Page ${leaf} of ${N}` + (leaf < N ? `, ${toEnd(N - leaf)}` : ''); const most = N - 1 / pages; fillBar('#bar', most > 0 && N * pages > 1 ? (leaf - 1 + page / pages) / most : 1);
  $('#prev').disabled = leaf === 1 && page === 0; $('#next').disabled = leaf === N && page === pages - 1; if ($('#next').disabled) markRead();
  const top = keep ? rec.pos : there ? { block: went } : topOf(first); rec.pos = { sec, block: top.block, at: top.at, pct: readShare(rec.data, rec.seen) }; save();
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
  if (far) { hold.moved = true; tx = null; }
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
async function drawPictures(token, within = flow) { for (const cv of within.querySelectorAll('canvas')) { if (token !== drawn) return; try { await paint(cv, cv.crop, cv.cssW); } catch (e) { console.error(e); } } }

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

/* ---------- reading goals (off until the reader turns them on) ---------- */
let parts = null; const allParts = () => parts ||= partsOf(rec.data, set.minutes);
const getDays = () => JSON.parse(localStorage.getItem('plainpage-days') || '{}'), today = () => getDays()[dayKey(new Date())]?.n || 0;
function sayPart(block) {
  $('#partbox').hidden = !set.goals; if (!set.goals) return; while (rec.data.blocks[block]?.type === 'note') block--;
  const P = allParts(), i = P.findIndex(p => p.ids.includes(block)); $('#partbox').style.visibility = i < 0 ? 'hidden' : ''; if (i < 0) return; // references belong to no part
  const at = topOf(block).at; $('#partno').textContent = `Part ${i + 1} of ${P.length}`; fillBar('#partbar', partShare(rec.data, P[i], block, at));
}
function weekRow() {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return el('ul', { className: 'week' }, ...lastWeek(getDays(), new Date()).map(d => { const li = el('li', { className: d.today ? 'now' : '' }, el('b', { textContent: d.star ? '★' : d.n || '·' }), el('span', { textContent: d.today ? 'Today' : names[d.date.getDay()] })); li.setAttribute('aria-label', `${names[d.date.getDay()]}: ${count(d.n, 'part')}${d.star ? ', goal reached' : ''}`); return li; }));
}
const streak = () => streakOf(getDays(), new Date()), days = n => count(n, 'day');
function streakRow() {
  const { now, best, today } = streak(); if (!best) return el('p', { className: 'streak' }, icon('flame'), el('span', { textContent: 'Reach your goal today to start a streak.' }));
  return el('p', { className: 'streak' }, icon('flame'), el('span', {}, el('b', { textContent: now ? `${days(now)} in a row` : 'Start a new streak today' }), el('br'), (now && !today ? 'Reach today’s goal to add another day. ' : '') + `Your longest: ${days(best)}.`));
}
const todayText = () => { const n = today(); return n >= set.daily ? `Today: ${count(n, 'part')} read. Goal reached ★` : `Today: ${n} of ${count(set.daily, 'part')}.`; };
// Finished parts are counted silently. Nothing about goals opens by itself while an article is open, and its
// menu leaves goals out: the reader finds them in the library, in Settings and in My reading.
const countParts = n => localStorage.setItem('plainpage-days', JSON.stringify(addDone(getDays(), dayKey(new Date()), n, set.daily)));
function goalSheet() {
  const change = (k, v) => { set[k] = v; parts = null; applySettings(); drawToday(); goalSheet(); };
  const group = (name, key, opts) => el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'row' }, ...opts.map(([v, t]) => { const b = el('button', { className: 'btn', textContent: t, onclick: () => change(key, v) }); b.setAttribute('aria-pressed', set[key] === v); return b; })));
  const kids = [el('p', { textContent: 'Split an article into small parts and collect a star when you reach your goal for the day. Days in a row make a streak. Your stars and your longest streak are always kept.' }), el('div', { className: 'switches' }, toggle('star', 'Reading goals', set.goals, v => change('goals', v)))];
  if (set.goals) {
    kids.push(group('Length of a part', 'minutes', [[3, 'Short'], [5, 'Medium'], [10, 'Long']]), group('Goal for a day', 'daily', [1, 2, 3, 5].map(n => [n, count(n, 'part')])), el('p', { textContent: todayText() }), streakRow(), weekRow());
  }
  openSheet('Reading goals', ...kids);
}
function drawToday() { const n = set.goals && streak().now; $('#today').textContent = set.goals ? todayText() + (n ? ` Streak: ${days(n)}.` : '') : ''; }

/* ---------- full screen, page buttons, notebook ---------- */
let full = false, nbOpen = false, peek = false; // peek: the bar was called up with a swipe
const barHidden = () => (full || !set.buttons) && !peek;
function applyChrome() {
  $('#reader').classList.toggle('full', full); $('#reader').classList.toggle('bare', barHidden()); $('#exitFull').hidden = !full;
  $('#dots').hidden = !full || $('#reader').hidden;
}
function setFull(on, quiet) { if (full === on) return; full = on; peek = false; native?.fullscreen(on); applyChrome(); if (!quiet) placeNotebook(); }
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
  openSheet('Turning pages', el('p', { textContent: 'Swipe left for the next page and right to go back.' }), el('p', { textContent: 'Swipe up to see your progress and the page buttons. Swipe down to hide them.' }), ...(full ? [el('p', { textContent: 'The three dots in the corner open the menu.' })] : []));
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
  const t = b.text; let from = 0;
  // Do not end a sentence at an abbreviation or an initial.
  for (const m of t.matchAll(/[.!?]['”"’)\]]*(?:\s*\[[\d,\s–-]+\])?\s+(?=[\p{Lu}\d“"‘([])/gu)) {
    const before = t.slice(Math.max(0, m.index - 6), m.index + 1);
    if (/(?:\b(?:al|e\.g|i\.e|cf|vs|Fig|Figs|Eq|Dr|Prof|No|pp|vol|Tab|Sec)|\b\p{Lu})\.$/u.test(before)) continue;
    const end = m.index + m[0].length; if (off < end) return { s: from, e: m.index + m[0].trimEnd().length }; from = end;
  }
  return { s: from, e: t.length };
}
const redraw = ids => { if (orig) return drawOver(); for (const id of new Set(ids)) { const n = flow.querySelector(`[data-b="${id}"]`); if (!n) continue; const t = n.querySelector('figcaption') || n; if (t.tagName === 'FIGURE') continue; t.replaceChildren(); fill(t, rec.data.blocks[id]); drawPictures(drawn, t); } flow.scrollLeft = page * step; };
function setPick(ranges, group) {
  const old = pick?.ranges || []; pick = { ranges, group }; redraw([...old, ...ranges].map(r => r.block));
  const act = n => marker.querySelector(`[data-act=${n}]`), noted = group && rec.marks.some(m => m.id === group && (m.note || m.ink));
  act('highlight').hidden = !!group; act('remove').hidden = !group; act('note').lastChild.textContent = noted ? 'Open note' : 'Add note'; marker.hidden = false; marker.classList.remove('top');
  const pr = $('#page').getBoundingClientRect(); marker.style.left = pr.left + pr.width / 2 + 'px'; marker.style.maxWidth = pr.width - 16 + 'px'; marker.style.setProperty('--low', innerHeight - pr.bottom + 12 + 'px'); marker.style.setProperty('--high', pr.top + 8 + 'px');
  const box = marker.getBoundingClientRect();
  if ([...$('#page').querySelectorAll('.pick')].some(n => [...n.getClientRects()].some(q => q.bottom > box.top && q.left >= 0 && q.left < innerWidth))) marker.classList.add('top');
}
function hidePick() { const old = pick?.ranges || []; pick = null; marker.hidden = true; if (rec && old.length) redraw(old.map(r => r.block)); }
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
marker.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !pick) return;
  if (b.dataset.act === 'highlight') { const r = pick.ranges; hidePick(); highlight(r); }
  else if (b.dataset.act === 'note') pick.group ? noteSheet(pick.group) : noteSheet(markForNote(), true);
  else if (b.dataset.act === 'remove') { const g = pick.group; hidePick(); removeMark(g); } else hidePick();
});

/* ---------- sheets ---------- */
function openSheet(title, ...kids) {
  $('#sheetbody').replaceChildren(el('div', { className: 'sheethead' }, el('h2', { textContent: title, tabIndex: -1 }), only('close', 'Close', () => sheet.close())), ...kids);
  if (!sheet.open) { clock.stop(); sheet.showModal(); } sheet.scrollTop = 0; $('#sheetbody h2').focus();
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
let onClose = null; sheet.addEventListener('close', () => { const f = onClose; onClose = null; f?.(); });
const quote = id => rec.marks.filter(m => m.id === id).sort((a, b) => a.block - b.block).map(m => rec.data.blocks[m.block].text.slice(m.s, m.e)).join(' ');
const listOf = rows => el('ul', { className: 'list' }, ...rows.map(([t, fn, cur]) => { const b = el('button', { textContent: t, onclick: fn }); if (cur) b.setAttribute('aria-current', 'true'); return el('li', {}, b); }));

function menu() {
  hidePick();
  const n = new Set(rec.marks.map(m => m.id)).size, then = fn => () => { sheet.close(); fn(); };
  const tile = (ic, t, fn, on) => { const b = act(ic, t, fn); if (on !== undefined) b.setAttribute('aria-pressed', on); return b; };
  // A switch changes the page behind the menu, and the menu stays open.
  const again = fn => () => { fn(); const y = sheet.scrollTop; if ($('#sheetbody h2')?.textContent === 'Menu') { menu(); sheet.scrollTop = y; } };
  const choice = (name, opts, now, fn) => el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'parts' }, ...opts.map(([v, ic, t]) => { const b = tile(ic, t, again(() => fn(v)), now === v); return b; })));
  const chip = k => v => { set[k] = v ? set.chips : 'hide'; applySettings(); showSection(sec, rec.pos.block, false, rec.pos.at); };
  openSheet('Menu',
    el('div', { className: 'quick' }, tile('contents', 'Contents', contents), tile('search', 'Search', () => searchSheet('')), tile('marks', `Marks and notes (${n})`, notes),
      tile('notebook', 'Notebook', then(() => nbOpen ? closeNotebook() : openNotebook()), nbOpen), orig ? tile('text', 'Page size', fitSheet) : tile('text', 'Text and spacing', textSheet),
      ...(full ? [tile('unfull', 'Exit full screen', then(toggleFull)), tile('library', 'Library', then(showLibrary))] : [])),
    choice('Show the article as', [['text', 'text', 'Text'], ['pdf', 'page', 'Original PDF'], ['both', 'both', 'Both']], orig ? 'pdf' : compare ? 'both' : 'text', setView),
    el('p', { textContent: 'To highlight, draw the pen along the words, or draw a loop around them.' }),
    el('div', { className: 'switches' },
      ...(orig ? [] : [toggle('paragraph', 'One paragraph at a time', one, v => { one = v; showSection(sec, rec.pos.block, false, rec.pos.at); }), toggle('refs', 'References in the text', set.cites !== 'hide', chip('cites')), toggle('note', 'Footnotes in the text', set.notes !== 'hide', chip('notes'))]),
      ...(full ? [] : [toggle('bar', 'Progress and page buttons', set.buttons, then(toggleButtons))])),
    act('info', 'What was changed in this PDF', report, 'plain'));
}
function fitSheet() {
  openSheet('Page size', el('div', { className: 'quick' }, ...[['page', 'page', 'Whole page'], ['width', 'move', 'Fill the width']].map(([v, ic, t]) => { const b = act(ic, t, () => { set.fit = v; applySettings(); relayout(); fitSheet(); }); b.setAttribute('aria-pressed', set.fit === v); return b; })),
    el('p', { textContent: 'To zoom, spread two fingers on the page, or use the buttons beside the page arrows. Move the page with one finger. The arrows then go down the page first, and on to the next one.' }), el('p', { textContent: 'Fill the width makes the print larger and shows each page in two or more steps. Text size and spacing can only be changed in the Text view, because this is the page as it was printed.' }));
}
function searchSheet(q) {
  const box = el('input', { type: 'search', value: q, placeholder: 'Search this article' }), out = el('div'); box.setAttribute('aria-label', 'Search this article');
  const run = () => { const r = searchDoc(rec, box.value, 60); out.replaceChildren(el('p', { textContent: box.value.trim().length < 2 ? 'Type at least two letters.' : r.total ? count(r.total, 'place') + ' found' + (r.total > r.hits.length ? `, first ${r.hits.length} shown` : '') : 'Nothing found.' }), ...r.hits.map(h => hitButton(rec, h, () => { sheet.close(); goTo(h); }))); };
  let t; box.oninput = () => { clearTimeout(t); t = setTimeout(run, 350); }; openSheet('Search this article', box, out); run(); if (!q) box.focus();
}
function contents() { openSheet('Contents', listOf(rec.data.sections.map((s, i) => [s.title === 'Start' ? 'Title page' : s.title, () => { sheet.close(); showSection(i, s.from); }, i === sec]))); }
function showRefs(c) { hidePick(); openSheet(c.ids.length > 1 ? 'References' : 'Reference', ...c.ids.map(i => el('p', { textContent: rec.data.blocks[i].text }))); }
function showNotes(list) { hidePick(); openSheet('Footnote', ...list.map(n => el('p', { textContent: unnumbered(rec.data.blocks[n.id]) }))); }
function report() {
  const s = rec.data.stats, heads = s.removed.filter(r => !r.toc), toc = s.removed.length - heads.length, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const lines = [`${plural(s.pages, 'page')} rebuilt${s.twoColumn ? `, ${s.twoColumn} with two columns` : ''}.`, `Figures, tables and equations kept as original pictures: ${s.pictures}.`, `Page headers, footers and page numbers left out: ${heads.length}.`];
  if (toc) lines.push(`${plural(toc, 'line')} of the printed contents list replaced by the Contents menu.`);
  if (rec.data.blocks.some(b => b.text.includes('▯'))) lines.push('▯ marks a symbol this PDF stores without a readable code. Compare with the original page to see it.');
  const d = el('details', {}, el('summary', { textContent: 'Show the text that was left out' }), ...heads.slice(0, 300).map(r => el('p', { className: 'small', textContent: `Page ${r.page}: ${r.text}` })));
  openSheet('What was changed in this PDF', ...lines.map(t => el('p', { textContent: t })), ...(heads.length ? [d] : []));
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
function textSheet() {
  const group = (name, key, opts) => el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'row' }, ...opts.map(([v, t]) => { const b = el('button', { className: 'btn', textContent: t, onclick: () => change(key, v) }); b.setAttribute('aria-pressed', set[key] === v); if (key === 'font') b.style.fontFamily = v; return b; })));
  const change = async (k, v) => { set[k] = v; if (k === 'chips') for (const c of ['cites', 'notes']) if (set[c] !== 'hide') set[c] = v; applySettings(); await document.fonts.load(`20px ${set.font}`); await document.fonts.load(`bold 20px ${set.font}`); relayout(); const y = sheet.scrollTop; textSheet(); sheet.scrollTop = y; };
  openSheet('Text size and spacing', el('div', { id: 'preview' }, el('p', { textContent: 'A calm page helps the eye find the next line. Move a slider and watch this text change.' })),
    ...spacing(relayout),
    group('Text edges', 'edges', EDGES), group('Letters', 'font', [['Atkinson', 'Atkinson'], ['Lexend', 'Lexend'], ['OpenDyslexic', 'OpenDyslexic']]), group('Page colour', 'paper', [['white', 'White'], ['cream', 'Cream'], ['blue', 'Pale blue']]), group('Slanted text (italics)', 'ital', [['bold', 'Show as bold'], ['keep', 'Keep slanted']]), group('References and footnotes', 'chips', [['fold', 'Small buttons'], ['full', 'Printed in full']]));
  applySettings();
}
function noteSheet(id, fresh) {
  hidePick();
  const m = rec.marks.find(m => m.id === id && m.last), ink = structuredClone(m.ink || []);
  const ta = el('textarea', { value: m.note || '', placeholder: 'Type your note' }); ta.setAttribute('aria-label', 'Note');
  const pad = el('canvas', { id: 'pad' }); pad.setAttribute('aria-label', 'Handwriting area');
  openSheet('Note', el('blockquote', { textContent: quote(id).slice(0, 260) }), ta, el('p', { textContent: 'Or write by hand:', className: 'small' }), pad,
    el('div', { className: 'row', style: 'margin-top:14px' }, el('button', { className: 'btn primary', textContent: 'Save note', onclick: () => sheet.close() }),
      act('eraser', 'Clear handwriting', () => { ink.length = 0; drawInk(pad, ink); }),
      act('trash', fresh ? 'Discard' : 'Delete mark and note', () => { onClose = null; sheet.close(); removeMark(id); })));
  // Every way of closing keeps what was written.
  onClose = () => { m.note = ta.value.trim(); m.ink = ink.length ? ink : undefined; save(); redraw(rec.marks.filter(x => x.id === id).map(x => x.block)); };
  drawInk(pad, ink); let cur = null, box = null; const base = () => 2.8 / box.width;
  const pt = e => [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.width, pressureOf(e)];
  pad.onpointerdown = e => { if (cur) return; pad.setPointerCapture(e.pointerId); box = pad.getBoundingClientRect(); cur = [pt(e)]; ink.push(cur); };
  pad.onpointermove = e => { if (!cur) return; const g = pad.getContext('2d'), more = e.getCoalescedEvents?.() || []; for (const q of more.length ? more : [e]) { cur.push(pt(q)); segment(g, cur, cur.length - 1, base()); } };
  pad.onpointerup = pad.onpointercancel = e => { if (cur && e.type === 'pointerup' && lift(cur, pt(e), 0.002)) segment(pad.getContext('2d'), cur, cur.length - 1, base()); if (cur) finish(pad.getContext('2d'), cur, base()); cur = null; };
}
function drawInk(cv, ink) {
  const w = cv.clientWidth || 560, h = cv.clientHeight || 220, d = devicePixelRatio; cv.width = w * d; cv.height = h * d;
  const g = cv.getContext('2d'); g.setTransform(cv.width, 0, 0, cv.width, 0, 0); g.lineCap = g.lineJoin = 'round';
  for (const s of ink) drawStroke(g, s, 2.8 / w);
}
function markList() {
  return [...new Set(rec.marks.map(m => m.id))].map(id => { const all = rec.marks.filter(m => m.id === id).sort((a, b) => a.block - b.block || a.s - b.s), last = all.find(m => m.last); return { id, note: last.note, ink: last.ink, block: all[0].block, s: all[0].s, text: quote(id), sec: rec.data.sections.findIndex(s => all[0].block >= s.from && all[0].block <= s.to), page: rec.data.blocks[all[0].block].page }; }).sort((a, b) => a.block - b.block || a.s - b.s);
}
function notes() {
  const all = markList(), books = (rec.notebook || []).map((b, i) => [b, i]).filter(([b]) => b.ink.length);
  const bookList = books.length ? [el('h3', { textContent: 'Notebook' }), listOf(books.map(([b, i]) => [`Page ${i + 1}, started in: ${sectionName(rec, rec.data.sections[b.from]?.from ?? 0)}`, () => { sheet.close(); openNotebook(i); }]))] : [];
  if (!all.length && books.length) return openSheet('Marks and notes', ...bookList);
  if (!all.length) return openSheet('Marks and notes', el('p', { textContent: 'Nothing marked yet. Tap a sentence in the article to mark it or add a note.' }));
  const ul = el('ul', { className: 'list' }, ...all.map(m => {
    const b = el('button', { onclick: () => { sheet.close(); showSection(m.sec, m.block, false, m.s); openHidden(m.block); } }, el('b', { textContent: `Page ${m.page}` }), el('div', { textContent: m.text }));
    if (m.note) b.append(el('div', {}, el('b', { textContent: 'Note: ' }), m.note));
    if (m.ink) { const cv = el('canvas', { className: 'inkimg' }); b.append(cv); requestAnimationFrame(() => { cv.style.height = cv.clientWidth * 220 / 560 + 'px'; drawInk(cv, m.ink); }); }
    return el('li', {}, b);
  }));
  openSheet('Marks and notes', act('save', 'Save as a text file', exportNotes), ...bookList, ...(books.length ? [el('h3', { textContent: 'Marked passages' })] : []), ul);
}
function exportNotes() {
  let out = `# ${rec.title}\n`, s = -1;
  for (const m of markList()) { if (m.sec !== s) { s = m.sec; out += `\n## ${rec.data.sections[s].title}\n`; } out += `\nPage ${m.page}\n\n> ${m.text.replace(/\n/g, '\n> ')}\n`; if (m.note) out += `\nNote: ${m.note}\n`; if (m.ink) out += '\n(Handwritten note: open the article to see it)\n'; }
  saveFile(new Blob([out], { type: 'text/markdown' }), rec.title.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 60).trim() + ' notes.md');
}
async function saveFile(blob, name) {
  if (!native) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return; }
  // The app has no downloads: hand the file over in pieces, then Android asks where to keep it.
  native.begin(name, blob.type); const size = 393216;
  for (let i = 0; i < blob.size; i += size) native.write(await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob.slice(i, i + size)); }));
  native.finish();
}

/* ---------- my reading: name, calendar, speed, deleting progress ---------- */
// Setting up a new installation: welcome and name, the colours, the text, the first article. Until it is done, the library shows nothing else.
// Who already has articles is past that, and never sees it later.
let setupStep = 0;
// Each choice shows its own colours, and the whole app changes at once. Black and white also makes the page of an article white.
function colourPick() {
  const all = COLOURS.map(([v, name]) => { const b = el('button', { className: 'tone', type: 'button', onclick: () => { set.colour = v; if (v === 'plain') set.paper = 'white'; applySettings(); show(); } }, el('i'), el('span', { textContent: name })); b.dataset.colour = v; return b; });
  const show = () => { for (const b of all) b.setAttribute('aria-pressed', set.colour === b.dataset.colour); }, box = el('div', { className: 'tones' }, ...all); show(); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Colours'); return box;
}
function askName() {
  if (shelf.length && !set.askedName) { set.askedName = true; applySettings(); }
  const ask = !set.askedName; $('#library').classList.toggle('first', ask); $('#nav').hidden = ask; $('#hello').hidden = !ask;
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
      el('p', { textContent: 'Your articles stay calm in every colour: black text on a plain page.' }), el('div', { className: 'foot' }, back(), next({ onclick: () => welcome(3) })));
  } else if (n === 3) {
    const pickOne = (title, key, opts) => {
      const all = opts.map(([name, v]) => { const b = el('button', { className: 'btn', textContent: name, onclick: () => { set[key] = v; applySettings(); show(); } }); if (key === 'font') b.style.fontFamily = v; return [b, v]; });
      const show = () => { for (const [b, v] of all) b.setAttribute('aria-pressed', set[key] === v); }, box = el('div', { className: 'pair' }, ...all.map(x => x[0])); show(); box.setAttribute('role', 'group'); box.setAttribute('aria-label', title);
      return el('div', {}, el('b', { textContent: title }), box);
    };
    kids.push(head('Now the text', 'Pick what is easiest for you to read. You can change it later.'), el('div', { id: 'preview' }, el('p', { textContent: 'A calm page helps the eye find the next line. Move a slider and watch this text change.' })),
      el('div', { className: 'set' }, ...spacing(), pickOne('Letters', 'font', ['Atkinson', 'Lexend'].map(f => [f, f])), pickOne('Text edges', 'edges', EDGES.map(([v, name]) => [name, v]))), el('div', { className: 'foot' }, back(), next({ onclick: () => welcome(4) })));
  } else {
    kids.push(head('You are ready' + you, 'What would you like to read first?'), el('div', { className: 'ways' }, way('add', 'Add my own PDF', 'Choose an article from this device', () => $('#file').click(), 'primary'),
      way('page', 'Try a short sample', 'Two pages, to see how it works', () => addAll([{ name: 'sample.pdf', read: () => bytesOf(at('./sample.pdf')) }])), way('library', 'I will do it later', 'Go to my library', done)),
      el('div', { className: 'foot' }, back(), el('p', { className: 'small', textContent: 'Your files stay on this device.' })));
  }
  $('#hello').dataset.step = n; $('#hello').replaceChildren(...kids); if (n === 3) applySettings(); if (moved) { say(''); $('#library').scrollIntoView(); $('#hello h1').focus(); }
}
const saveName = v => { set.name = v.trim().slice(0, 40); set.askedName = true; applySettings(); if (!$('#stats').hidden) drawStats(); else drawShelf(); };
function nameSheet() {
  const box = el('input', { type: 'text', value: set.name, maxLength: 40, autocomplete: 'off', ariaLabel: 'Your name' });
  const form = el('form', { onsubmit: e => { e.preventDefault(); saveName(box.value); sheet.close(); } }, el('p', { textContent: 'Your name is only shown on this device. It is not sent anywhere.' }), el('p', {}, box), el('div', { className: 'row' }, el('button', { className: 'btn primary', textContent: 'Save' })));
  openSheet('Your name', form); box.focus();
}
const spent = ms => { const m = Math.round(ms / 60000); return m < 1 ? (ms ? 'under 1 min' : '0 min') : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const speed = s => { const p = paceOf(s); return p ? `${p.sec.toFixed(2)} seconds a word (${p.wpm} words a minute)` : ''; };
const longDay = d => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
let calSkip = 0, calDay = null, allArts = false;
async function showStats() {
  leavePage(); await flush(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); setFull(false, true); closeNotebook(true); hidePick();
  $('#reader').hidden = $('#library').hidden = true; $('#stats').hidden = false; mainNav('stats'); document.title = 'My reading'; calSkip = 0; calDay = null; allArts = false; shelf = await store.allDocs(); drawStats(); scrollTo(0, 0);
}
function drawStats() {
  const log = getLog(), days = getDays(), now = new Date(), all = sumOf(log), box = $('#stats'), y = scrollY, pace = paceOf(all), week = sumOf(log, d => d >= back(now, 6));
  const weeks = innerWidth < 768 ? 13 : 26, cal = calendar(log, days, now, weeks, calSkip), flat = cal.flat(), sel = flat.find(d => d.key === calDay) || flat.find(d => d.today) || flat.filter(d => d.level).at(-1) || flat.at(-1);
  const grid = el('div', { className: 'cal' }, el('span'), ...['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map(t => el('span', { className: 'wd', textContent: t })));
  let month = -1;
  cal.forEach((w, i) => {
    const m = w[0].date.getMonth(), label = m !== month && (i < weeks - 1) && (i > 0 || cal[1][0].date.getMonth() === m); month = m;
    grid.append(el('span', { textContent: label ? w[0].date.toLocaleDateString('en-GB', { month: 'short' }) : '' }), ...w.map(d => {
      if (d.future) return el('span'); const b = el('button', { className: d.today ? 'now' : '', onclick: () => { calDay = d.key; drawStats(); $('#stats .cal [aria-pressed=true]')?.focus(); } }, el('i', { className: 'lv lv' + d.level }));
      b.setAttribute('aria-pressed', d.key === sel.key); b.setAttribute('aria-label', `${longDay(d.date)}: ${d.p ? count(d.p, 'page') : d.level ? count(days[d.key].n, 'part') : 'nothing read'}`); return b;
    }));
  });
  const first = [...Object.keys(log), ...Object.keys(days)].sort()[0] || '9999', nav = (ic, t, d, off) => { const b = only(ic, t, () => { calSkip += d; calDay = null; drawStats(); }); b.disabled = off; return b; };
  const s = sumOf(log, d => d === sel.key), parts = days[sel.key]?.n;
  const facts = s.p ? [count(s.p, 'page'), `${s.w.toLocaleString('en-GB')} words`, s.ms && spent(s.ms)].filter(Boolean).join(', ') + '.' : parts ? '' : 'Nothing read on this day.';
  const day = el('div', { className: 'day' }, el('h3', { textContent: (sel.today ? 'Today, ' : '') + longDay(sel.date) }), el('p', { textContent: [facts, parts && `${count(parts, 'part')} finished.`, speed(s) && speed(s) + '.'].filter(Boolean).join(' ') }),
    ...(s.p || parts ? [act('trash', 'Delete this day', () => askDelete('Delete this day?', `What you read on ${longDay(sel.date)} is removed from your calendar and your speed. Articles keep their percentage.`, () => deleteDays(sel.key, sel.key)))] : []));
  const arts = shelf.map(d => ({ d, s: sumOf(log, (_, id) => id === d.id), p: Math.round((d.pos.pct || 0) * 100) })).filter(a => a.s.p || a.p).sort((a, b) => b.d.opened - a.d.opened);
  const tile = (n, t) => el('li', {}, el('b', { textContent: n }), t);
  box.replaceChildren(
    el('div', { className: 'head2' }, el('h1', { textContent: set.name ? `${set.name}’s reading` : 'My reading' }), only('user', set.name ? 'Change your name' : 'Add your name', nameSheet)),
    el('ul', { className: 'sums' }, tile(all.days, all.days === 1 ? 'day read' : 'days read'), tile(all.p.toLocaleString('en-GB'), all.p === 1 ? 'page read' : 'pages read'), tile(spent(all.ms).replace(/(h .*)min/, '$1m'), 'reading time'), tile(pace ? pace.sec.toFixed(2) + ' s' : '–', 'for each word')),
    el('h2', { textContent: 'Days you read' }), el('div', { className: 'calnav' }, nav('prev', 'Earlier weeks', weeks, flat[0].key <= first), el('span', { textContent: `${flat[0].date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} to ${calSkip ? flat.at(-1).date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : 'today'}` }), nav('next', 'Later weeks', -weeks, !calSkip)),
    grid, el('p', { className: 'small' }, 'Less', el('span', { className: 'key4' }, ...[0, 1, 2, 3, 4].map(n => el('span', {}, el('i', { className: 'lv lv' + n })))), 'More. Tap a day to see it.'), day,
    ...(set.goals ? [streakRow()] : []),
    el('h2', { textContent: 'Your reading speed' }), el('p', { textContent: pace ? `Over everything you read: ${speed(all)}.` + (speed(week) ? ` In the last 7 days: ${speed(week)}.` : '') : 'Read a few pages and your speed shows here.' }),
    el('p', { className: 'small', textContent: 'Only pages you read and then turned count. Pages turned very fast are left out, and so is the time of long pauses.' }),
    ...(arts.length ? [el('h2', { textContent: 'Articles' }), el('ul', { className: 'arts' }, ...arts.slice(0, allArts ? undefined : 5).map(({ d, s, p }) => el('li', {}, el('div', { className: 'art' }, el('div', { className: 'info' }, el('h3', { textContent: d.title }), el('span', { textContent: [`${p}% read`, s.p && count(s.p, 'page'), s.ms && spent(s.ms), paceOf(s) && `${paceOf(s).sec.toFixed(2)} s a word`].filter(Boolean).join(', ') })),
      only('trash', 'Delete the progress of ' + d.title, () => askArticle(d)))))), ...(arts.length > 5 && !allArts ? [el('button', { className: 'btn', textContent: `Show all ${arts.length} articles`, onclick: () => { allArts = true; drawStats(); } })] : [])] : []),
    el('h2', { textContent: 'Delete progress' }), el('p', { textContent: 'Your articles, marks, notes and notebooks are always kept.' }),
    el('div', { className: 'row' }, act('trash', 'Delete a part', deletePart), act('trash', 'Delete all progress', () => askDelete('Delete all progress?', 'Your calendar, speed, reading time and streaks are deleted, and every article goes back to 0%.', deleteAll))));
  scrollTo(0, y);
}
function askDelete(title, text, fn) {
  openSheet(title, el('p', { textContent: text + ' This cannot be undone.' }), el('div', { className: 'row' }, act('trash', 'Delete', async () => { await fn(); shelf = await store.allDocs(); sheet.close(); drawStats(); }, 'primary'), el('button', { className: 'btn', textContent: 'Keep', onclick: () => sheet.close() })));
}
const putDays = d => localStorage.setItem('plainpage-days', JSON.stringify(d));
const deleteDays = (from, to) => { putLog(dropDays(getLog(), from, to)); putDays(dropDays(getDays(), from, to)); };
const toStart = async d => { d.pos = { sec: 0, block: 0, pct: 0 }; d.seen = []; await store.putDoc(d); };
const deleteAll = async () => { putLog({}); putDays({}); for (const d of await store.allDocs()) await toStart(d); };
const askArticle = d => askDelete('Delete the progress of this article?', `“${d.title}” goes back to 0%, and its pages and time are removed from your calendar and your speed. Its marks, notes and notebook are kept.`, async () => { putLog(dropArticle(getLog(), d.id)); await toStart(d); });
function deletePart() {
  const now = new Date(), some = (t, n) => act('trash', t, () => askDelete(`Delete ${t.toLowerCase()}?`, `What you read ${n ? 'in these days' : 'today'} is removed from your calendar, speed and streaks. Articles keep their percentage.`, () => deleteDays(back(now, n))));
  openSheet('Delete a part', el('div', { className: 'quick' }, some('Today', 0), some('The last 7 days', 6), some('The last 30 days', 29)), el('p', { textContent: 'For one other day, tap it in the calendar. For one article, use the bin beside it in the list.' }));
}

/* ---------- settings ---------- */
function settingsSheet() {
  openSheet('Settings', el('div', { className: 'quick' }, act('star', 'Reading goals', goalSheet), act('user', set.name ? 'Change your name' : 'Add your name', nameSheet), act('backup', 'Move or back up your library', moveSheet)), el('fieldset', {}, el('legend', { textContent: 'Colours' }), colourPick()), el('div', { id: 'updates' }), el('p', { className: 'small', textContent: 'Your files stay on this device. Nothing is uploaded.' })); drawUpdate();
}

/* ---------- moving the library between devices ---------- */
function moveSheet() {
  const note = el('p'); note.setAttribute('role', 'status');
  const input = el('input', { type: 'file', id: 'libfile', className: 'vh', onchange: async e => { const f = e.target.files[0]; if (!f) return; e.target.value = ''; note.textContent = 'Bringing in the library…'; try { note.textContent = await bringIn(f); } catch (x) { console.error(x); note.textContent = x instanceof SyntaxError ? 'This library file is damaged.' : x.message; } } });
  openSheet('Move or back up your library', el('p', { textContent: 'Save everything to one file: articles, highlights, notes and progress. Then bring that file in on another device, or in the Plainpage app.' }),
    el('div', { className: 'row' }, ...(shelf.length ? [act('save', 'Save library to a file', async () => { note.textContent = 'Preparing the file…'; try { await saveLibrary(); note.textContent = native ? 'Choose where to keep the file.' : 'Saved in your downloads.'; } catch (x) { console.error(x); note.textContent = 'The library could not be saved: ' + x.message; } }, 'primary')] : []), el('label', { className: 'btn', htmlFor: 'libfile' }, icon('bring'), 'Bring in a library file'), input), note);
}
async function saveLibrary() {
  const items = []; for (const doc of await store.allDocs()) { const bytes = await store.getFile(doc.id); if (bytes) items.push({ doc, bytes }); }
  const { leftNotebook, ...look } = set; await saveFile(pack(items, { settings: look, days: getDays(), log: getLog() }), `Plainpage library ${dayKey(new Date())}.plainpage`);
}
async function bringIn(file) {
  const lib = await unpack(file), empty = !(await store.allDocs()).length; let added = 0, merged = 0;
  for (const { doc, bytes } of lib.docs) {
    const b = await bytes(); if (store.idOf(b) !== doc.id) throw new Error('This library file is damaged.');
    const old = await store.getDoc(doc.id); await store.putFile(doc.id, b); await store.putDoc(old ? mergeDoc(old, doc) : doc); old ? merged++ : added++;
  }
  localStorage.setItem('plainpage-days', JSON.stringify(mergeDays(getDays(), lib.days))); putLog(mergeLog(getLog(), lib.log));
  if (empty && lib.settings) { for (const k of Object.keys(set)) if (typeof lib.settings[k] === typeof set[k]) set[k] = lib.settings[k]; applySettings(); }
  await showLibrary(); return `${count(added, 'article')} added${merged ? `, ${merged} combined with what was here` : ''}.`;
}

/* ---------- controls ---------- */
$('#file').onchange = e => { const list = [...e.target.files]; e.target.value = ''; addFiles(list); };
$('#dir').onchange = e => { const list = [...e.target.files].filter(isPdf); e.target.value = ''; if (list.length) addFiles(list); else say('There are no PDF files in this folder.'); };
// Phones and tablets cannot pick a folder from a web page; the Android app can. With nothing to choose, Add goes straight to the files.
const phoneWeb = !native?.openFolder && /Android|iPhone|iPad|Mobile/.test(navigator.userAgent); $('#addBtn').onclick = () => phoneWeb ? $('#file').click() : addSheet(); $('#stopBtn').onclick = () => { stopAdding = true; };
$('#sortBtn').onclick = () => { sort = sort === 'recent' ? 'title' : 'recent'; shelfPage = 0; drawShelf(); }; $('#shelfPrev').onclick = () => turnShelf(-1); $('#shelfNext').onclick = () => turnShelf(1);
let lx = null; $('#library').addEventListener('touchstart', e => { lx = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
$('#library').addEventListener('touchend', e => { if (!lx) return; const dx = e.changedTouches[0].clientX - lx[0], dy = e.changedTouches[0].clientY - lx[1]; lx = null; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) turnShelf(dx < 0 ? 1 : -1); });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); if (!$('#library').hidden) addFiles([...e.dataTransfer.files].filter(isPdf)); });
$('#setBtn').onclick = settingsSheet; $('#statsBtn').onclick = showStats; $('#shelfBtn').onclick = showLibrary; $('#menuBtn').onclick = $('#dots').onclick = menu; $('#libBtn').onclick = showLibrary;
let qt; $('#q').oninput = () => { clearTimeout(qt); qt = setTimeout(() => { shelfPage = 0; drawShelf(); }, 300); }; $('#qclear').onclick = () => { $('#q').value = ''; shelfPage = 0; drawShelf(); $('#q').focus(); };
$('#fullBtn').onclick = $('#exitFull').onclick = toggleFull;
$('#next').onclick = () => turn(1); $('#prev').onclick = () => turn(-1);
addEventListener('keydown', e => {
  if ($('#reader').hidden || sheet.open || e.target.closest('textarea,input')) return;
  if (e.key === 'Escape') return hidePick();
  const d = { ArrowRight: 1, PageDown: 1, ArrowDown: 1, ArrowLeft: -1, PageUp: -1, ArrowUp: -1 }[e.key] || (e.key === ' ' && !e.target.closest('button') ? (e.shiftKey ? -1 : 1) : 0);
  if (d) { e.preventDefault(); turn(d); }
});
let tx = null; const pg = $('#page');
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
  if (pinch) { const p = pinch; pinch = null; tx = null; held = Date.now(); if (e.type === 'touchend' && Math.abs(p.by - 1) > 0.04) zoomTo(zoom * p.by, p.cx, p.cy); else box0.style.transform = ''; return; }
  if (!orig || zoom <= 1) return; tx = null; const d = drag; drag = null; if (!d) return; const still = () => { box0.style.transform = ''; };
  const { dx = 0, dy = 0 } = d; if (e.type !== 'touchend' || Math.hypot(dx, dy) < 12) return still(); held = Date.now();
  // Already at the edge: a quick swipe turns the page, or shows the bar, as it does without zoom.
  const { x, x2, y, y2, box } = view, quick = Date.now() - d.t < 600, flat = Math.abs(dx) > 2 * Math.abs(dy), tall = Math.abs(dy) > 2 * Math.abs(dx);
  if (quick && flat && Math.abs(dx) > 60 && (dx > 0 ? x2 > box.x2 - 2 : x < box.x + 2)) return still(), turn(dx > 0 ? 1 : -1);
  if (quick && tall && Math.abs(dy) > 60 && (dy > 0 ? y2 > box.y2 - 2 : y < box.y + 2)) return still(), showBar(dy > 0);
  slide(dx, dy);
};
pg.addEventListener('touchend', liftFingers, { capture: true }); pg.addEventListener('touchcancel', liftFingers, { capture: true });
$('#zoomIn').onclick = () => zoomTo(zoom * 1.4); $('#zoomOut').onclick = () => zoomTo(zoom / 1.4);
// On a computer: the wheel or trackpad moves a zoomed page, and zooms with Ctrl or a pinch.
let spin = null; pg.addEventListener('wheel', e => {
  if (!orig || !view) return; e.preventDefault(); spin ||= { by: 1, x: 0, y: 0 }; if (e.ctrlKey || e.metaKey) spin.by *= Math.exp(-e.deltaY / 200); else { spin.x += e.deltaX; spin.y += e.deltaY; }
  clearTimeout(spin.t); spin.t = setTimeout(() => { const s = spin; spin = null; if (s.by !== 1) zoomTo(zoom * s.by, e.clientX, e.clientY); else if (zoom > 1) slide(s.x, s.y); }, 90);
}, { passive: false });
// Swipes also count on the strip of the page bar, shown or not.
for (const area of [pg, $('#reader footer')]) {
area.addEventListener('touchstart', e => { tx = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY, Date.now()] : null; }, { passive: true });
area.addEventListener('touchend', e => { if (!tx) return; const dx = e.changedTouches[0].clientX - tx[0], dy = e.changedTouches[0].clientY - tx[1]; const swipe = Date.now() - lastPen > 700 && Date.now() - tx[2] < 600 && getSelection().isCollapsed; tx = null; if (!swipe) return;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) turn(dx < 0 ? 1 : -1); else if (Math.abs(dy) > 60 && Math.abs(dy) > 2 * Math.abs(dx)) showBar(dy < 0); });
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
pg.addEventListener('touchstart', e => { penTouch = !!stroke; if (stroke) { e.preventDefault(); tx = null; } }, { passive: false });
pg.addEventListener('mousedown', e => { if (stroke) e.preventDefault(); });
// Taps from a resting hand, or the click that follows a pen drag, are not commands.
let penDragged = 0;
pg.addEventListener('click', e => { if ((e.pointerType === 'touch' && Date.now() - lastPen < 700) || Date.now() - penDragged < 80) e.stopPropagation(); }, true);

let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (rec && !$('#reader').hidden && !(sheet.open && /TEXTAREA|INPUT/.test(document.activeElement?.tagName))) placeNotebook(); else if (!$('#library').hidden && shelf.length && document.activeElement !== $('#q')) drawShelf(); }, 200); });

/* ---------- newer versions of the Android app ---------- */
// Android asks GitHub for the number of the newest version, at most once a day. Nothing about the reader is sent.
const APP = native?.version?.(), getUpdate = () => JSON.parse(localStorage.getItem('plainpage-update') || '{}');
let asked = false, answer = '';
function drawUpdate() {
  const { tag } = getUpdate(), on = newer(tag, APP), box = $('#updates'); $('#setBtn').classList.toggle('dot', on); $('#setBtn').ariaLabel = on ? 'Settings, an update is available' : null; if (!box || !APP) return;
  const say = el('p', { id: 'appver', textContent: answer || (on ? `Version ${tag.slice(1)} of Plainpage is available. You have ${APP}.` : `Version ${APP}`) }); say.setAttribute('role', 'status');
  box.replaceChildren(el('h3', { textContent: 'Version' }), say, on ? act('save', 'Get the update', updateSheet, 'primary') : act('update', 'Check for updates', () => checkUpdate(true)));
}
function checkUpdate(byHand) {
  answer = ''; drawUpdate(); if (!APP || (!byHand && getUpdate().day === dayKey(new Date()))) return;
  asked = !!byHand; if (byHand) { answer = 'Checking…'; drawUpdate(); } native.checkUpdate();
}
window.plainpageUpdate = tag => {
  const mine = asked; asked = false; if (tag) localStorage.setItem('plainpage-update', JSON.stringify({ day: dayKey(new Date()), tag }));
  answer = !mine ? '' : !tag ? 'Could not check. Is Wi-Fi on?' : newer(tag, APP) ? '' : `Version ${APP} is the newest.`; drawUpdate();
};
const updateSheet = () => openSheet('Update Plainpage', el('p', { textContent: 'Your browser will download the new version. When it is done, open the file and tap Install or Update.' }), el('p', { textContent: 'Your articles, notes and settings stay. Do not uninstall Plainpage first: that would delete them.' }),
  el('div', { className: 'row' }, el('button', { className: 'btn primary', textContent: 'Download', onclick: () => { sheet.close(); native.getUpdate(getUpdate().tag); } }), el('button', { className: 'btn', textContent: 'Not now', onclick: () => sheet.close() })));

applySettings(); showLibrary();

/* ---------- inside the Android app ---------- */
window.plainpageOpen = async (url, name) => { if (sheet.open) sheet.close(); await showLibrary(); try { await addAll([{ name, read: () => bytesOf(url) }]); } catch (e) { explain(e); } };
const bytesOf = async url => { const r = await fetch(url); if (!r.ok) throw new Error('The file could not be read.'); return new Uint8Array(await r.arrayBuffer()); };
// The PDFs of a folder picked in Android: [address, name] pairs.
window.plainpageFolder = list => { if (list.length) addAll(list.map(([url, name]) => ({ name, read: () => bytesOf(url) }))); else say('There are no PDF files in this folder.'); };
// The tablet's Back gesture closes the nearest thing first. False means there is nothing left to close.
window.plainpageBack = () => {
  if (sheet.open) sheet.close(); else if (pick) hidePick(); else if (full) toggleFull(); else if (!$('#reader').hidden || !$('#stats').hidden) showLibrary(); else if (setupStep > 1) welcome(setupStep - 1); else return false;
  return true;
};
native?.ready();
