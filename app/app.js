import * as pdfjs from './pdf4/pdf.min.mjs';
import { extractPage } from './extract.js';
import { convert } from './convert.js';
import * as store from './store.js';
import { searchDoc, around, status } from './search.js';
import { createNotebook } from './notebook.js';
import { pressureOf, segment, finish, drawStroke, lift } from './ink.js';
import { addMark, touching, remap } from './marks.js';
import { readShare, partsOf, isDone, partProgress, dayKey, addDone, lastWeek } from './goals.js';

import { pack, unpack, mergeDoc, mergeDays } from './transfer.js';
import { hidden, ownedNotes } from './chips.js';
import { newer } from './update.js';

const native = window.PlainpageNative; // present only inside the Android app
const VERSION = 5; // raise when conversion rules change, so saved articles are rebuilt
const at = p => new URL(p, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = at('./pdf4/pdf.worker.min.mjs');
const openPdf = bytes => pdfjs.getDocument({ data: bytes.slice(), fontExtraProperties: true, verbosity: 0, standardFontDataUrl: at('./pdf4/standard_fonts/'), cMapUrl: at('./pdf4/cmaps/'), cMapPacked: true }).promise;

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const KINDS = { key: 'Key idea', evidence: 'Evidence', question: 'Question', note: 'Note' };
const flow = $('#flow'), sheet = $('#sheet'), marker = $('#marker');

let rec = null, pdf = null, sec = 0, page = 0, pages = 1, step = 1, pick = null, compare = false, one = false, para = 0, drawn = 0;

/* ---------- settings ---------- */
const RANGES = { size: [16, 44, 1], letters: [0, 15, 1], lines: [13, 26, 1], margin: [0, 32, 2] };
const set = Object.assign({ font: 'Atkinson', size: 22, letters: 4, lines: 17, margin: 20, paper: 'white', cites: 'fold', notes: 'fold', ital: 'bold', edges: 'both', buttons: true, pen: 'key', side: { wide: 'left', tall: 'left' }, goals: false, minutes: 5, daily: 2 }, JSON.parse(localStorage.getItem('plainpage-settings') || '{}'));
if (set.size < 16) set.size = [18, 20, 22, 25, 28, 32, 37][set.size] || 22; // settings saved by the first version
if (!set.leftNotebook) { set.side = { wide: 'left', tall: 'left' }; set.leftNotebook = true; } // the notebook moved to the left; Move still changes it
function applySettings() {
  const r = document.documentElement;
  r.dataset.paper = set.paper;
  // Word gaps grow with letter gaps, otherwise words run together.
  for (const [k, v] of Object.entries({ '--font': set.font, '--size': set.size + 'px', '--ls': set.letters / 100 + 'em', '--ws': set.letters * 0.04 + 'em', '--lead': set.lines / 10, '--margin': set.margin + '%', '--align': set.edges === 'both' ? 'justify' : 'left' })) r.style.setProperty(k, v);
  localStorage.setItem('plainpage-settings', JSON.stringify(set));
}

/* ---------- library ---------- */
const say = t => { $('#status').textContent = t; };
let shelf = [], filter = 'all', sort = 'recent';
async function showLibrary() {
  await flush(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  setFull(false, true); closeNotebook(true); $('#reader').hidden = true; $('#library').hidden = false; hidePick(); document.title = 'Plainpage';
  shelf = await store.allDocs(); $('#shelfbox').hidden = !shelf.length; drawShelf(); drawToday(); checkUpdate();
}
const snippet = (d, h) => { const [a, m, z] = around(d.data.blocks[h.block].text, h.s, h.e); return el('span', {}, a, el('mark', { textContent: m }), z); };
const hitButton = (d, h, go) => el('button', { className: 'hit', onclick: go }, el('b', { textContent: h.kind === 'note' ? 'Your note: ' + h.note : sectionName(d, h.block) }), snippet(d, h.kind === 'note' ? { ...h, e: Math.min(h.e, h.s + 120) } : h));
const sectionName = (d, id) => { const s = d.data.sections.find(s => id >= s.from && id <= s.to); return !s || s.title === 'Start' ? 'First page' : s.title; };
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function drawShelf() {
  const q = $('#q').value.trim(), on = q.length > 1, names = { all: 'All', new: 'Not started', reading: 'Reading', done: 'Finished' };
  const pressed = (t, is, fn) => { const b = el('button', { className: 'btn', textContent: t, onclick: () => { fn(); drawShelf(); } }); b.setAttribute('aria-pressed', is); return b; };
  $('#filters').replaceChildren(...Object.entries(names).map(([k, t]) => pressed(t, filter === k, () => { filter = k; })), el('span', { className: 'gap' }), pressed('Recent', sort === 'recent', () => { sort = 'recent'; }), pressed('A to Z', sort === 'title', () => { sort = 'title'; }));
  $('#qclear').hidden = !q;
  let rows = shelf.filter(d => filter === 'all' || status(d) === filter).map(d => ({ d, r: on ? searchDoc(d, q, 3) : null })).filter(x => !on || x.r.title || x.r.total);
  rows.sort((a, b) => (on ? b.r.title - a.r.title : 0) || (sort === 'title' ? a.d.title.localeCompare(b.d.title) : b.d.opened - a.d.opened));
  $('#found').textContent = on ? (rows.length ? `Found in ${count(rows.length, 'article')}` : `Nothing found for “${q}”`) : rows.length ? '' : 'No articles here yet.';
  $('#shelf').replaceChildren(...rows.map(({ d, r }) => {
    const p = Math.round((d.pos.pct || 0) * 100), marks = new Set(d.marks.map(m => m.id)).size, pagesOfNotes = (d.notebook || []).filter(n => n.ink.length).length;
    const meta = [{ new: 'Not started', reading: `${p}% read`, done: 'Finished' }[status(d)], count(d.data.stats.pages, 'PDF page'), marks && count(marks, 'mark'), pagesOfNotes && count(pagesOfNotes, 'notebook page')].filter(Boolean).join(', ');
    const li = el('li', {}, el('div', { className: 'art' }, el('div', { className: 'info' }, el('h3', { textContent: d.title }), el('span', { textContent: meta }), progressRow(d, p)), el('div', { className: 'row' }, el('button', { className: 'btn primary', textContent: 'Open', onclick: () => load(d.id) }), el('button', { className: 'btn', textContent: 'Remove', onclick: () => askRemove(d) }))));
    if (r) { li.append(...r.hits.slice(0, 3).map(h => hitButton(d, h, () => load(d.id, h)))); if (r.total > 3) li.append(el('button', { className: 'hit', onclick: async () => { await load(d.id); searchSheet(q); } }, el('b', { textContent: `See all ${r.total} places` }))); }
    return li;
  }));
}
function progressRow(d, p) {
  const bar = el('div', { className: 'bar' }, el('i')); bar.firstChild.style.width = p + '%';
  for (const [k, v] of Object.entries({ role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': p, 'aria-label': 'Read so far' })) bar.setAttribute(k, v);
  return el('div', { className: 'prog' }, bar, el('span', { textContent: p + '%' }), ...(p ? [el('button', { className: 'btn', textContent: 'Reset', ariaLabel: 'Reset progress of ' + d.title, onclick: () => askReset(d) })] : []));
}
function askReset(d) {
  openSheet('Start this article again?', el('p', { textContent: `“${d.title}” goes back to 0% and opens at the first page. Your marks, notes and notebook are kept.` }),
    el('div', { className: 'row' }, el('button', { className: 'btn primary', textContent: 'Reset progress', onclick: async () => { d.pos = { sec: 0, block: 0, pct: 0 }; d.seen = []; await store.putDoc(d); sheet.close(); showLibrary(); } }), el('button', { className: 'btn', textContent: 'Cancel', onclick: () => sheet.close() })));
}
function askRemove(d) {
  openSheet('Remove this article?', el('p', { textContent: `“${d.title}” and its ${d.marks.length} marks and notes will be deleted from this device. This cannot be undone.` }),
    el('div', { className: 'row' }, el('button', { className: 'btn primary', textContent: 'Remove', onclick: async () => { await store.removeDoc(d.id); sheet.close(); showLibrary(); } }), el('button', { className: 'btn', textContent: 'Keep', onclick: () => sheet.close() })));
}
async function build(bytes, name) {
  const doc = await openPdf(bytes), out = []; stage = 'reading the text';
  for (let i = 1; i <= doc.numPages; i++) {
    if (i === 1 || i % 5 === 0 || i === doc.numPages) say(`Reading page ${i} of ${doc.numPages}…`);
    const p = await doc.getPage(i); out.push(await extractPage(p)); p.cleanup();
  }
  stage = 'rebuilding the text'; const data = convert(out); doc.loadingTask.destroy();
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
async function addFile(f) {
  try { stage = 'reading the file'; say('Opening the PDF…'); await add(new Uint8Array(await f.arrayBuffer()), f.name); } catch (e) { explain(e); }
}
async function add(bytes, name) {
  try {
    stage = 'checking the file';
    if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF')) throw new Error(`${bytes.length} bytes, no PDF header`);
    stage = 'looking in the library';
    const id = store.idOf(bytes), old = await store.getDoc(id);
    if (old) return load(id);
    say('Opening the PDF…'); stage = 'opening the PDF';
    const data = await build(bytes, name);
    if (data.scanned) return say('This PDF is a scan: it holds pictures of pages, not text. This version cannot read scans yet.');
    stage = 'saving'; await store.putFile(id, bytes);
    await store.putDoc({ id, title: data.title, name, data, v: VERSION, marks: [], pos: { sec: 0, block: 0 }, opened: Date.now() });
    stage = 'showing the article'; await load(id);
  } catch (e) {
    explain(e);
  }
}
async function load(id, hit) {
  rec = await store.getDoc(id);
  const bytes = await store.getFile(id);
  if (rec.v !== VERSION) {
    const was = rec.data; say('Updating this article to the newest conversion…'); rec.data = await build(bytes, rec.name); rec.v = VERSION;
    rec.marks = remap(rec.marks, was.blocks, rec.data.blocks);
    const [here] = remap([{ block: rec.pos.block, s: 0, e: 1 }], was.blocks, rec.data.blocks), S = rec.data.sections;
    rec.pos = { ...rec.pos, block: here.block, sec: Math.max(0, S.findIndex(s => here.block >= s.from && here.block <= s.to)) };
    if (rec.seen) { const read = new Set(rec.seen.map(i => was.blocks[i]?.text)); rec.seen = rec.data.blocks.filter(b => read.has(b.text)).map(b => b.id); }
    for (const p of rec.notebook || []) p.from = Math.max(0, S.findIndex(s => s.title === was.sections[p.from]?.title));
  }
  // Articles opened before progress was counted this way: what lies before the saved place was read.
  if (!rec.seen) { rec.seen = rec.data.blocks.filter(b => (rec.pos.pct || 0) >= 0.97 || b.id < rec.pos.block).map(b => b.id); rec.pos.pct = readShare(rec.data, rec.seen); }
  parts = null; owned = ownedNotes(rec.data.blocks); peek = false; rec.opened = Date.now(); await store.putDoc(rec); say('');
  pdf = await openPdf(bytes);
  $('#library').hidden = true; $('#reader').hidden = false; document.title = rec.title;
  await document.fonts.ready;
  applyChrome();
  if (hit) goTo(hit); else showSection(Math.min(rec.pos.sec, rec.data.sections.length - 1), rec.pos.block, false, rec.pos.at);
}
// Open the page that holds a search hit and outline the words.
let found = null;
function goTo(h) { found = h; const i = rec.data.sections.findIndex(s => h.block >= s.from && h.block <= s.to); showSection(i, h.block); openHidden(h.block); }
// Something inside a folded footnote: the page shows its paragraph, so open the footnote itself too.
function openHidden(id) { const b = rec.data.blocks[id]; if (!shown(b)) showNotes([{ id }]); }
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
      let n = el('span'); pieces(n, view.slice(s, e), s); n._s = s; n._e = e; const leaf = n;
      for (const m of b.marks) { const tag = m.t === 'i' ? ital : m.t === 'b' && heavy ? null : TAGS[m.t]; if (m.s <= s && m.e >= e && tag && b.type !== 'heading') n = el(tag, {}, n); }
      for (const m of hl) if (m.s <= s && m.e >= e) { leaf.classList.add('hl', m.kind === 'note' ? 'key' : m.kind); if (m.id) leaf.markId = m.id; }
      node.append(n);
    }
    for (const m of hl) if (m.id && m.e === e && m.last && (m.note || m.ink)) node.append(Object.assign(el('button', { className: 'pin', type: 'button', textContent: 'my note' }), { pin: m.id }));
  }
}
function blockNode(b, W, H) {
  let n;
  if (b.crop) {
    const c = b.crop, ratio = (c.x2 - c.x) / (c.y2 - c.y), w = Math.min(W, H * 0.72 * ratio, b.type === 'math' ? (c.x2 - c.x) * set.size / 10 : 1e9);
    const cv = el('canvas'); cv.style.width = w + 'px'; cv.style.height = w / ratio + 'px'; cv.crop = c; cv.cssW = w;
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
const inSection = () => { const s = rec.data.sections[sec]; return rec.data.blocks.slice(s.from, s.to + 1).filter(shown); };

function showSection(i, block, last, at) {
  while (block > 0 && !shown(rec.data.blocks[block])) { block--; at = undefined; } // a footnote opens from the paragraph before it
  sec = i; const list = inSection();
  if (one) { para = last ? list.length - 1 : Math.max(0, list.findIndex(b => b.id === block)); }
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
  drawn++;
  const box = $('#page'), cs = getComputedStyle(box), availW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const H = Math.floor(box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
  // Beside another pane the space is already narrow, so margins shrink with it.
  const side = (compare || nbOpen) && $('#stage').clientWidth > box.clientWidth * 1.3 ? 0.4 : 1;
  const W = Math.floor(Math.max(180, availW * (1 - 2 * set.margin * side / 100))), gap = 40;
  Object.assign(flow.style, { width: W + 'px', columnWidth: W + 'px', columnGap: gap + 'px', textAlign: W < 14 * set.size ? 'left' : '' }); // few words fit on a narrow line, so even edges would leave holes in it
  const list = one ? [inSection()[para]] : inSection();
  flow.replaceChildren(...list.map(b => blockNode(b, W, H)));
  step = W + gap; pages = Math.max(1, Math.round((flow.scrollWidth + gap) / step));
  page = last ? pages - 1 : 0;
  if (!last && block != null) { const n = flow.querySelector(`[data-b="${block}"]`); const f = found?.block === block && flow.querySelector('.found'), t = f || n; if (t) page = Math.min(pages - 1, Math.max(0, Math.floor((((f ? null : edgeOf(n, at)) ?? t.getBoundingClientRect().left) - flow.getBoundingClientRect().left + flow.scrollLeft + 5) / step))); }
  go(keep); drawPictures(drawn);
}
function go(keep) {
  flow.scrollLeft = page * step;
  const S = rec.data.sections, n = inSection().length, first = firstBlock();
  $('#where').textContent = S[sec].title === 'Start' ? rec.title : S[sec].title;
  $('#count').textContent = `Section ${sec + 1} of ${S.length}, ` + (one ? `part ${para + 1} of ${n}` : `page ${page + 1} of ${pages}`);
  const total = S.reduce((a, s) => a + s.words, 0) || 1, done = S.slice(0, sec).reduce((a, s) => a + s.words, 0) + S[sec].words * (one ? (para + 1) / n : (page + 1) / pages);
  $('#bar i').style.width = Math.min(100, done / total * 100) + '%';
  const end = sec === S.length - 1 && page === pages - 1 && (!one || para === n - 1);
  $('#prev').disabled = sec === 0 && page === 0 && (!one || para === 0);
  $('#next').disabled = sec === S.length - 1 && page === pages - 1 && (!one || para === n - 1);
  if (end) markRead(); // there is no next page to turn to
  const top = keep ? rec.pos : topOf(first);
  rec.pos = { sec, block: top.block, at: top.at, pct: readShare(rec.data, rec.seen) }; showPart(first); save();
  if (compare) drawOriginal();
}
const visible = () => { const r = flow.getBoundingClientRect(); return [...flow.children].filter(n => [...n.getClientRects()].some(q => q.right > r.left + 2 && q.left < r.right - 2 && q.width)); };
// The first character on this page.
function topOf(block) { const f = flow.getBoundingClientRect(), c = caretAt(f.left + 1, f.top + set.size * set.lines / 20); return c && c.block === block ? c : { block, at: undefined }; }
const firstBlock = () => { const v = visible(); return +(v[0]?.dataset.b ?? rec.data.sections[sec].from); };
// Blocks that end on this page count as read once the reader turns forward.
function markRead() {
  const r = flow.getBoundingClientRect(), has = new Set(rec.seen), now = visible().filter(n => [...n.getClientRects()].every(q => q.left < r.right - 2)).map(n => +n.dataset.b).filter(i => !has.has(i));
  if (now.length) rec.seen = [...rec.seen, ...now];
}
function turn(d) {
  const before = rec.seen; if (d > 0) markRead();
  move(d);
  if (set.goals && rec.seen !== before) { const P = allParts(), fresh = P.filter(p => !isDone(p, before) && isDone(p, rec.seen)); if (fresh.length) partDone(P, fresh); }
}
function move(d) {
  hidePick(); found = null;
  const S = rec.data.sections, n = inSection().length;
  if (page + d >= 0 && page + d < pages) { page += d; return go(); }
  if (one && para + d >= 0 && para + d < n) { para += d; return render(null, d < 0); }
  if (S[sec + d]) showSection(sec + d, S[sec + d].from, d < 0);
}

/* ---------- pictures cut from the PDF ---------- */
async function paint(cv, crop, cssW) {
  const p = await pdf.getPage(crop.page), scale = cssW * Math.min(3, devicePixelRatio * 1.25) / (crop.x2 - crop.x), vp = p.getViewport({ scale, offsetX: -crop.x * scale, offsetY: -crop.y * scale });
  cv.width = Math.round((crop.x2 - crop.x) * scale); cv.height = Math.round((crop.y2 - crop.y) * scale);
  await p.render({ canvas: cv, canvasContext: cv.getContext('2d'), viewport: vp }).promise;
}
async function drawPictures(token) { for (const cv of flow.querySelectorAll('canvas')) { if (token !== drawn) return; try { await paint(cv, cv.crop, cv.cssW); } catch (e) { console.error(e); } } }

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
function setCompare(on) { if (on) closeNotebook(true); compare = on; origPage = 0; $('#original').hidden = !on; $('#stage').classList.toggle('compare', on); relayout(); }

/* ---------- reading goals (off until the reader turns them on) ---------- */
let parts = null; const allParts = () => parts ||= partsOf(rec.data, set.minutes);
const getDays = () => JSON.parse(localStorage.getItem('plainpage-days') || '{}'), today = () => getDays()[dayKey(new Date())]?.n || 0;
// The bar in the footer fills for the part being read: a near target is easier to reach than a far one.
function showPart(block) {
  if (!set.goals) return; while (rec.data.blocks[block]?.type === 'note') block--;
  const P = allParts(), i = P.findIndex(p => p.ids.includes(block)); if (i < 0) return;
  const { share, minutes } = partProgress(rec.data, P[i], rec.seen);
  $('#count').textContent = `Part ${i + 1} of ${P.length}, ` + (share >= 1 ? 'done' : `about ${count(minutes, 'minute')} left`); $('#bar i').style.width = share * 100 + '%';
}
function pathOf(P) {
  const n = P.filter(p => isDone(p, rec.seen)).length, box = el('div', { className: 'path' }); box.setAttribute('role', 'img'); box.setAttribute('aria-label', `${n} of ${count(P.length, 'part')} done`);
  if (P.length <= 60) box.append(...P.map(p => el('i', { className: isDone(p, rec.seen) ? 'on' : '' })));
  return el('div', {}, box, el('p', { textContent: `${n} of ${count(P.length, 'part')} done in this article.` }));
}
function weekRow() {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return el('ul', { className: 'week' }, ...lastWeek(getDays(), new Date()).map(d => { const li = el('li', { className: d.today ? 'now' : '' }, el('b', { textContent: d.star ? '★' : d.n || '·' }), el('span', { textContent: d.today ? 'Today' : names[d.date.getDay()] })); li.setAttribute('aria-label', `${names[d.date.getDay()]}: ${count(d.n, 'part')}${d.star ? ', goal reached' : ''}`); return li; }));
}
const todayText = () => { const n = today(); return n >= set.daily ? `Today: ${count(n, 'part')} read. Goal reached ★` : `Today: ${n} of ${count(set.daily, 'part')}.`; };
function partDone(P, fresh) {
  const { days, newStar } = addDone(getDays(), dayKey(new Date()), fresh.length, set.daily); localStorage.setItem('plainpage-days', JSON.stringify(days));
  const all = P.every(p => isDone(p, rec.seen));
  openSheet(all ? 'You finished this article' : newStar ? '★ Today’s goal reached' : 'Part done', el('p', { textContent: `You finished “${fresh.at(-1).title}”.` }), pathOf(P), el('p', { textContent: todayText() }), ...(newStar ? [weekRow()] : []),
    el('div', { className: 'row' }, el('button', { className: 'btn primary', textContent: 'Keep reading', onclick: () => sheet.close() }), el('button', { className: 'btn', textContent: 'Stop here', onclick: () => { sheet.close(); showLibrary(); } })));
}
function goalSheet() {
  const reading = !$('#reader').hidden;
  const change = (k, v) => { set[k] = v; parts = null; applySettings(); if (reading) go(); else drawToday(); goalSheet(); };
  const group = (name, key, opts) => el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'row' }, ...opts.map(([v, t]) => { const b = el('button', { className: 'btn', textContent: t, onclick: () => change(key, v) }); b.setAttribute('aria-pressed', set[key] === v); return b; })));
  const kids = [el('p', { textContent: 'Split an article into small parts and collect a star when you reach your goal for the day. Missing a day never takes anything away.' }), group('Use reading goals', 'goals', [[true, 'On'], [false, 'Off']])];
  if (set.goals) {
    kids.push(group('Length of a part', 'minutes', [[3, 'About 3 minutes'], [5, 'About 5 minutes'], [10, 'About 10 minutes']]), group('Goal for a day', 'daily', [1, 2, 3, 5].map(n => [n, count(n, 'part')])), el('p', { textContent: todayText() }), weekRow());
    if (reading) { const P = allParts(), here = P.findIndex(p => p.ids.includes(rec.pos.block)); kids.push(el('h3', { textContent: 'Parts of this article' }), pathOf(P), listOf(P.map((p, i) => [`${isDone(p, rec.seen) ? '✓ ' : ''}${i + 1}. ${p.title.replace(/^[\dA-Z]{1,2}(\.\d+)*\.?\s+(?=\p{Lu})/u, '')}, about ${count(Math.max(1, Math.round(p.words / 140)), 'minute')}`, () => { sheet.close(); showSection(rec.data.sections.findIndex(s => p.from >= s.from && p.from <= s.to), p.from); }, i === here]))); }
  }
  openSheet('Reading goals', ...kids);
}
function drawToday() { $('#today').textContent = set.goals ? todayText() : ''; }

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
  // Fingers are imprecise: snap both ends to whole words.
  const word = c => c && /[\p{L}\p{N}'’]/u.test(c);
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
const redraw = ids => { for (const id of new Set(ids)) { const n = flow.querySelector(`[data-b="${id}"]`); if (!n) continue; const t = n.querySelector('figcaption') || n; if (t.tagName === 'FIGURE') continue; t.replaceChildren(); fill(t, rec.data.blocks[id]); } flow.scrollLeft = page * step; };
function setPick(ranges, group) {
  const old = pick?.ranges || []; pick = { ranges, group }; redraw([...old, ...ranges].map(r => r.block));
  marker.querySelector('[data-act=remove]').hidden = !group; marker.hidden = false; marker.classList.remove('top');
  const pr = $('#page').getBoundingClientRect(); marker.style.left = pr.left + pr.width / 2 + 'px'; marker.style.maxWidth = pr.width - 16 + 'px'; marker.style.setProperty('--low', innerHeight - pr.bottom + 12 + 'px'); marker.style.setProperty('--high', pr.top + 8 + 'px');
  const box = marker.getBoundingClientRect();
  if ([...flow.querySelectorAll('.pick')].some(n => [...n.getClientRects()].some(q => q.bottom > box.top && q.left >= 0 && q.left < innerWidth))) marker.classList.add('top');
}
function hidePick() { const old = pick?.ranges || []; pick = null; marker.hidden = true; if (rec && old.length) redraw(old.map(r => r.block)); }
function applyMark(kind) {
  if (kind) { set.pen = kind; applySettings(); }  // the pen keeps using the kind chosen last
  const { ranges, group } = pick, prev = group && rec.marks.find(m => m.id === group && m.last);
  rec.marks = rec.marks.filter(m => m.id !== group);
  const id = group || Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  ranges.forEach((r, i) => rec.marks.push({ ...r, id, kind: kind || prev?.kind || 'note', last: i === ranges.length - 1, ...(i === ranges.length - 1 && prev ? { note: prev.note, ink: prev.ink } : {}) }));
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
  if (b.dataset.kind) applyMark(b.dataset.kind);
  else if (b.dataset.act === 'note') noteSheet(applyMark(), true);
  else if (b.dataset.act === 'remove') { const g = pick.group; hidePick(); removeMark(g); } else hidePick();
});

/* ---------- sheets ---------- */
function openSheet(title, ...kids) {
  $('#sheetbody').replaceChildren(el('div', { className: 'sheethead' }, el('h2', { textContent: title, tabIndex: -1 }), el('button', { className: 'btn', textContent: 'Close', onclick: () => sheet.close() })), ...kids);
  if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; $('#sheetbody h2').focus();
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
let onClose = null; sheet.addEventListener('close', () => { const f = onClose; onClose = null; f?.(); });
const quote = id => rec.marks.filter(m => m.id === id).sort((a, b) => a.block - b.block).map(m => rec.data.blocks[m.block].text.slice(m.s, m.e)).join(' ');
const listOf = rows => el('ul', { className: 'list' }, ...rows.map(([t, fn, cur]) => { const b = el('button', { textContent: t, onclick: fn }); if (cur) b.setAttribute('aria-current', 'true'); return el('li', {}, b); }));

function menu() {
  hidePick();
  const n = new Set(rec.marks.map(m => m.id)).size, then = fn => () => { sheet.close(); fn(); };
  const quick = (t, fn, on) => { const b = el('button', { className: 'btn', textContent: t, onclick: fn }); if (on !== undefined) b.setAttribute('aria-pressed', on); return b; };
  const head = t => el('h3', { textContent: t });
  openSheet('Menu',
    el('div', { className: 'quick' }, ...(full ? [quick('Exit full screen', then(toggleFull))] : []), quick('Notebook', then(() => nbOpen ? closeNotebook() : openNotebook()), nbOpen), quick('Text size and spacing', textSheet)),
    head('Find'), listOf([['Contents', contents], ['Search this article', () => searchSheet('')], [`Marks and notes (${n})`, notes]]),
    head('View'), listOf([
      [`Pen highlights as: ${KINDS[set.pen]}`, () => { const k = ['key', 'evidence', 'question']; set.pen = k[(k.indexOf(set.pen) + 1) % 3]; applySettings(); menu(); }],
      ['References and footnotes', chipSheet],
      [set.buttons ? 'Hide page buttons and progress' : 'Show page buttons and progress', then(toggleButtons)],
      [one ? 'Show full pages' : 'Show one paragraph at a time', then(() => { one = !one; showSection(sec, rec.pos.block, false, rec.pos.at); })],
      [compare ? 'Hide the original page' : 'Compare with the original page', then(() => setCompare(!compare))],
      [`Reading goals: ${set.goals ? 'on' : 'off'}`, goalSheet], ['What was changed in this PDF', report], ['Library', then(showLibrary)]]));
}
function searchSheet(q) {
  const box = el('input', { type: 'search', value: q, placeholder: 'Search this article' }), out = el('div'); box.setAttribute('aria-label', 'Search this article');
  const run = () => { const r = searchDoc(rec, box.value, 60); out.replaceChildren(el('p', { textContent: box.value.trim().length < 2 ? 'Type at least two letters.' : r.total ? count(r.total, 'place') + ' found' + (r.total > r.hits.length ? `, first ${r.hits.length} shown` : '') : 'Nothing found.' }), ...r.hits.map(h => hitButton(rec, h, () => { sheet.close(); goTo(h); }))); };
  let t; box.oninput = () => { clearTimeout(t); t = setTimeout(run, 350); }; openSheet('Search this article', box, out); run(); if (!q) box.focus();
}
function contents() { openSheet('Contents', listOf(rec.data.sections.map((s, i) => [s.title === 'Start' ? 'Title page' : s.title, () => { sheet.close(); showSection(i, s.from); }, i === sec]))); }
function showRefs(c) { hidePick(); openSheet(c.ids.length > 1 ? 'References' : 'Reference', ...c.ids.map(i => el('p', { textContent: rec.data.blocks[i].text }))); }
function showNotes(list) { hidePick(); openSheet('Footnote', ...list.map(n => el('p', { textContent: rec.data.blocks[n.id].text }))); }
function chipSheet() {
  const change = (k, v) => { set[k] = v; applySettings(); showSection(sec, rec.pos.block, false, rec.pos.at); chipSheet(); };
  const group = (name, key, opts) => el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'row' }, ...opts.map(([v, t]) => { const b = el('button', { className: 'btn', textContent: t, onclick: () => change(key, v) }); b.setAttribute('aria-pressed', set[key] === v); return b; })));
  openSheet('References and footnotes', group('References', 'cites', [['fold', 'Small button'], ['full', 'As printed'], ['hide', 'Hidden']]), group('Footnotes', 'notes', [['fold', 'Small button'], ['full', 'Box under the text'], ['hide', 'Hidden']]),
    el('p', { className: 'small', textContent: 'Tap a small button to read the reference or footnote. Hiding changes only what you see: the reference list stays at the end of the article, and a reference that is part of a sentence, as in “shown in [12]”, stays too.' }));
}
function report() {
  const s = rec.data.stats, heads = s.removed.filter(r => !r.toc), toc = s.removed.length - heads.length, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const lines = [`${plural(s.pages, 'page')} rebuilt${s.twoColumn ? `, ${s.twoColumn} with two columns` : ''}.`, `Figures, tables and equations kept as original pictures: ${s.pictures}.`, `Page headers, footers and page numbers left out: ${heads.length}.`];
  if (toc) lines.push(`${plural(toc, 'line')} of the printed contents list replaced by the Contents menu.`);
  if (rec.data.blocks.some(b => b.text.includes('▯'))) lines.push('▯ marks a symbol this PDF stores without a readable code. Compare with the original page to see it.');
  const d = el('details', {}, el('summary', { textContent: 'Show the text that was left out' }), ...heads.slice(0, 300).map(r => el('p', { className: 'small', textContent: `Page ${r.page}: ${r.text}` })));
  openSheet('What was changed in this PDF', ...lines.map(t => el('p', { textContent: t })), ...(heads.length ? [d] : []));
}
function textSheet() {
  const group = (name, key, opts) => el('fieldset', {}, el('legend', { textContent: name }), el('div', { className: 'row' }, ...opts.map(([v, t]) => { const b = el('button', { className: 'btn', textContent: t, onclick: () => change(key, v) }); b.setAttribute('aria-pressed', set[key] === v); if (key === 'font') b.style.fontFamily = v; return b; })));
  const change = async (k, v) => { set[k] = v; applySettings(); await document.fonts.load(`20px ${set.font}`); await document.fonts.load(`bold 20px ${set.font}`); relayout(); const y = sheet.scrollTop; textSheet(); sheet.scrollTop = y; };
  // Sliders show their effect in the preview at once; the page is laid out again when the finger lifts.
  const slider = (name, key, show) => {
    const [min, max, st] = RANGES[key], val = el('output', { textContent: show(set[key]) }), inp = el('input', { type: 'range', min, max, step: st, value: set[key] }); inp.setAttribute('aria-label', name);
    const live = v => { set[key] = Math.min(max, Math.max(min, v)); inp.value = set[key]; val.textContent = show(set[key]); inp.setAttribute('aria-valuetext', show(set[key])); applySettings(); };
    const step = d => el('button', { className: 'btn', textContent: d < 0 ? '−' : '+', ariaLabel: (d < 0 ? 'Less: ' : 'More: ') + name, onclick: () => { live(set[key] + d * st); relayout(); } });
    inp.oninput = () => live(+inp.value); inp.onchange = relayout;
    return el('div', { className: 'slide' }, el('div', { className: 'slidename' }, el('b', { textContent: name }), val), el('div', { className: 'track' }, step(-1), inp, step(1)));
  };
  openSheet('Text size and spacing', el('div', { id: 'preview' }, el('p', { textContent: 'A calm page helps the eye find the next line. Move a slider and watch this text change.' })),
    slider('Text size', 'size', v => String(v)), slider('Letter and word spacing', 'letters', v => v ? String(v) : 'None'), slider('Line spacing', 'lines', v => (v / 10).toFixed(1)), slider('Margins', 'margin', v => v + '%'),
    group('Text edges', 'edges', [['both', 'Even on both sides'], ['left', 'Even on the left']]), group('Letters', 'font', [['Atkinson', 'Atkinson'], ['Lexend', 'Lexend'], ['OpenDyslexic', 'OpenDyslexic']]), group('Page colour', 'paper', [['white', 'White'], ['cream', 'Cream'], ['blue', 'Pale blue']]), group('Slanted text (italics)', 'ital', [['bold', 'Show as bold'], ['keep', 'Keep slanted']]));
}
function noteSheet(id, fresh) {
  hidePick();
  const m = rec.marks.find(m => m.id === id && m.last), ink = structuredClone(m.ink || []);
  const ta = el('textarea', { value: m.note || '', placeholder: 'Type your note' }); ta.setAttribute('aria-label', 'Note');
  const pad = el('canvas', { id: 'pad' }); pad.setAttribute('aria-label', 'Handwriting area');
  openSheet('Note', el('blockquote', { textContent: quote(id).slice(0, 260) }), ta, el('p', { textContent: 'Or write by hand:', className: 'small' }), pad,
    el('div', { className: 'row', style: 'margin-top:14px' }, el('button', { className: 'btn primary', textContent: 'Save note', onclick: () => sheet.close() }),
      el('button', { className: 'btn', textContent: 'Clear handwriting', onclick: () => { ink.length = 0; drawInk(pad, ink); } }),
      el('button', { className: 'btn', textContent: fresh ? 'Discard' : 'Delete mark and note', onclick: () => { onClose = null; sheet.close(); removeMark(id); } })));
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
  return [...new Set(rec.marks.map(m => m.id))].map(id => { const all = rec.marks.filter(m => m.id === id).sort((a, b) => a.block - b.block || a.s - b.s), last = all.find(m => m.last); return { id, kind: last.kind, note: last.note, ink: last.ink, block: all[0].block, s: all[0].s, text: quote(id), sec: rec.data.sections.findIndex(s => all[0].block >= s.from && all[0].block <= s.to), page: rec.data.blocks[all[0].block].page }; }).sort((a, b) => a.block - b.block || a.s - b.s);
}
function notes() {
  const all = markList(), books = (rec.notebook || []).map((b, i) => [b, i]).filter(([b]) => b.ink.length);
  const bookList = books.length ? [el('h3', { textContent: 'Notebook' }), listOf(books.map(([b, i]) => [`Page ${i + 1}, started in: ${sectionName(rec, rec.data.sections[b.from]?.from ?? 0)}`, () => { sheet.close(); openNotebook(i); }]))] : [];
  if (!all.length && books.length) return openSheet('Marks and notes', ...bookList);
  if (!all.length) return openSheet('Marks and notes', el('p', { textContent: 'Nothing marked yet. Tap a sentence in the article to mark it or add a note.' }));
  const ul = el('ul', { className: 'list' }, ...all.map(m => {
    const b = el('button', { onclick: () => { sheet.close(); showSection(m.sec, m.block, false, m.s); openHidden(m.block); } }, el('span', { className: `hl ${m.kind === 'note' ? 'key' : m.kind}`, textContent: KINDS[m.kind] }), el('div', { textContent: m.text }));
    if (m.note) b.append(el('div', {}, el('b', { textContent: 'Note: ' }), m.note));
    if (m.ink) { const cv = el('canvas', { className: 'inkimg' }); b.append(cv); requestAnimationFrame(() => { cv.style.height = cv.clientWidth * 220 / 560 + 'px'; drawInk(cv, m.ink); }); }
    return el('li', {}, b);
  }));
  openSheet('Marks and notes', el('button', { className: 'btn', textContent: 'Save as a text file', style: 'margin-bottom:14px', onclick: exportNotes }), ...bookList, ...(books.length ? [el('h3', { textContent: 'Marked passages' })] : []), ul);
}
function exportNotes() {
  let out = `# ${rec.title}\n`, s = -1;
  for (const m of markList()) { if (m.sec !== s) { s = m.sec; out += `\n## ${rec.data.sections[s].title}\n`; } out += `\n**${KINDS[m.kind]}** (page ${m.page})\n> ${m.text.replace(/\n/g, '\n> ')}\n`; if (m.note) out += `\nNote: ${m.note}\n`; if (m.ink) out += '\n(Handwritten note: open the article to see it)\n'; }
  saveFile(new Blob([out], { type: 'text/markdown' }), rec.title.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 60).trim() + ' notes.md');
}
async function saveFile(blob, name) {
  if (!native) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return; }
  // The app has no downloads: hand the file over in pieces, then Android asks where to keep it.
  native.begin(name, blob.type); const size = 393216;
  for (let i = 0; i < blob.size; i += size) native.write(await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob.slice(i, i + size)); }));
  native.finish();
}

/* ---------- moving the library between devices ---------- */
function moveSheet() {
  const note = el('p'); note.setAttribute('role', 'status');
  const input = el('input', { type: 'file', id: 'libfile', className: 'vh', onchange: async e => { const f = e.target.files[0]; if (!f) return; e.target.value = ''; note.textContent = 'Bringing in the library…'; try { note.textContent = await bringIn(f); } catch (x) { console.error(x); note.textContent = x instanceof SyntaxError ? 'This library file is damaged.' : x.message; } } });
  openSheet('Move or back up your library', el('p', { textContent: 'Save everything to one file: articles, highlights, notes and progress. Then bring that file in on another device, or in the Plainpage app.' }),
    el('div', { className: 'row' }, ...(shelf.length ? [el('button', { className: 'btn primary', textContent: 'Save library to a file', onclick: async () => { note.textContent = 'Preparing the file…'; try { await saveLibrary(); note.textContent = native ? 'Choose where to keep the file.' : 'Saved in your downloads.'; } catch (x) { console.error(x); note.textContent = 'The library could not be saved: ' + x.message; } } })] : []), el('label', { className: 'btn', htmlFor: 'libfile', textContent: 'Bring in a library file' }), input), note);
}
async function saveLibrary() {
  const items = []; for (const doc of await store.allDocs()) { const bytes = await store.getFile(doc.id); if (bytes) items.push({ doc, bytes }); }
  const { leftNotebook, ...look } = set; await saveFile(pack(items, { settings: look, days: getDays() }), `Plainpage library ${dayKey(new Date())}.plainpage`);
}
async function bringIn(file) {
  const lib = await unpack(file), empty = !(await store.allDocs()).length; let added = 0, merged = 0;
  for (const { doc, bytes } of lib.docs) {
    const b = await bytes(); if (store.idOf(b) !== doc.id) throw new Error('This library file is damaged.');
    const old = await store.getDoc(doc.id); await store.putFile(doc.id, b); await store.putDoc(old ? mergeDoc(old, doc) : doc); old ? merged++ : added++;
  }
  localStorage.setItem('plainpage-days', JSON.stringify(mergeDays(getDays(), lib.days)));
  if (empty && lib.settings) { for (const k of Object.keys(set)) if (typeof lib.settings[k] === typeof set[k]) set[k] = lib.settings[k]; applySettings(); }
  await showLibrary(); return `${count(added, 'article')} added${merged ? `, ${merged} combined with what was here` : ''}.`;
}

/* ---------- controls ---------- */
$('#file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) addFile(f); };
$('#sample').onclick = async () => add(new Uint8Array(await (await fetch('sample.pdf')).arrayBuffer()), 'sample.pdf');
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && !$('#library').hidden) addFile(f); });
$('#goalsBtn').onclick = goalSheet; $('#moveBtn').onclick = moveSheet; $('#menuBtn').onclick = $('#dots').onclick = menu; $('#libBtn').onclick = showLibrary;
let qt; $('#q').oninput = () => { clearTimeout(qt); qt = setTimeout(drawShelf, 300); }; $('#qclear').onclick = () => { $('#q').value = ''; drawShelf(); $('#q').focus(); };
$('#fullBtn').onclick = $('#exitFull').onclick = toggleFull;
$('#next').onclick = () => turn(1); $('#prev').onclick = () => turn(-1);
addEventListener('keydown', e => {
  if ($('#reader').hidden || sheet.open || e.target.closest('textarea,input')) return;
  if (e.key === 'Escape') return hidePick();
  const d = { ArrowRight: 1, PageDown: 1, ArrowDown: 1, ArrowLeft: -1, PageUp: -1, ArrowUp: -1 }[e.key] || (e.key === ' ' && !e.target.closest('button') ? (e.shiftKey ? -1 : 1) : 0);
  if (d) { e.preventDefault(); turn(d); }
});
let tx = null; const pg = $('#page');
// Swipes also count on the strip of the page bar, shown or not.
for (const area of [pg, $('#reader footer')]) {
area.addEventListener('touchstart', e => { tx = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY, Date.now()] : null; }, { passive: true });
area.addEventListener('touchend', e => { if (!tx) return; const dx = e.changedTouches[0].clientX - tx[0], dy = e.changedTouches[0].clientY - tx[1]; const swipe = Date.now() - lastPen > 700 && Date.now() - tx[2] < 600 && getSelection().isCollapsed; tx = null; if (!swipe) return;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) turn(dx < 0 ? 1 : -1); else if (Math.abs(dy) > 60 && Math.abs(dy) > 2 * Math.abs(dx)) showBar(dy < 0); });
}
pg.addEventListener('click', e => { if (e.target === pg) hidePick(); });

/* ---------- pen on the text: drag to highlight, tap as with a finger ---------- */
let stroke = null, lastPen = 0;
const caretAt = (x, y) => { const f = flow.getBoundingClientRect(); x = Math.min(f.right - 2, Math.max(f.left + 1, x)); y = Math.min(f.bottom - 2, Math.max(f.top + 1, y)); const p = document.caretPositionFromPoint?.(x, y), q = p ? null : document.caretRangeFromPoint?.(x, y); const n = p?.offsetNode || q?.startContainer; return n && flow.contains(n) ? offsetOf(n, p ? p.offset : q.startOffset) : null; };
function strokeRanges(pts) {
  const ys = pts.map(p => p[1]), line = set.size * set.lines / 10, xs = pts.map(p => p[0]); let a, z;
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
  const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, -r.left * d, -r.top * d); g.lineCap = g.lineJoin = 'round'; g.lineWidth = set.size * 0.9;
  const rub = (e.buttons & 32) > 0; g.strokeStyle = rub ? '#999' : getComputedStyle(document.documentElement).getPropertyValue('--' + set.pen);
  stroke = { id: e.pointerId, pts: [[e.clientX, e.clientY]], cv, g, rub, target: e.target }; try { pg.setPointerCapture(e.pointerId); } catch {}
});
pg.addEventListener('pointermove', e => {
  if (!stroke || e.pointerId !== stroke.id) return; const { g, pts, cv } = stroke, [x, y] = pts.at(-1);
  if (!cv.isConnected) { if (Math.hypot(e.clientX - pts[0][0], e.clientY - pts[0][1]) < 10) return; document.body.append(cv); }
  g.beginPath(); g.moveTo(x, y); g.lineTo(e.clientX, e.clientY); g.stroke(); pts.push([e.clientX, e.clientY]);
});
const endStroke = e => {
  if (!stroke || e.pointerId !== stroke.id) return; const { pts, cv, rub, target } = stroke; if (e.type === 'pointerup') pts.push([e.clientX, e.clientY]);
  const dragged = cv.isConnected || Math.hypot(pts.at(-1)[0] - pts[0][0], pts.at(-1)[1] - pts[0][1]) >= 10; stroke = null; lastPen = Date.now(); cv.remove();
  if (e.type === 'pointercancel') return;
  if (!dragged) { if (penTouch) target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: pts[0][0], clientY: pts[0][1] })); return; }
  penDragged = Date.now(); const ranges = strokeRanges(pts); if (!ranges.length) return;
  if (rub) return touching(rec.marks, ranges).forEach(removeMark);
  const before = rec.marks; rec.marks = addMark(rec.marks, ranges, set.pen, Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
  save(1500); redraw([...ranges, ...before.filter(m => !rec.marks.includes(m))].map(r => r.block));
};
pg.addEventListener('pointerup', endStroke); pg.addEventListener('pointercancel', endStroke);
// The browser would otherwise start its own text selection or scrolling under the pen.
let penTouch = false;
pg.addEventListener('touchstart', e => { penTouch = !!stroke; if (stroke) { e.preventDefault(); tx = null; } }, { passive: false });
pg.addEventListener('mousedown', e => { if (stroke) e.preventDefault(); });
// Taps from a resting hand, or the click that follows a pen drag, are not commands.
let penDragged = 0;
pg.addEventListener('click', e => { if ((e.pointerType === 'touch' && Date.now() - lastPen < 700) || Date.now() - penDragged < 80) e.stopPropagation(); }, true);

let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (rec && !$('#reader').hidden && !(sheet.open && /TEXTAREA|INPUT/.test(document.activeElement?.tagName))) placeNotebook(); }, 200); });

/* ---------- newer versions of the Android app ---------- */
// Android asks GitHub for the number of the newest version, at most once a day. Nothing about the reader is sent.
const APP = native?.version?.(), getUpdate = () => JSON.parse(localStorage.getItem('plainpage-update') || '{}');
let asked = false;
function drawUpdate() {
  const { tag } = getUpdate(), on = newer(tag, APP); $('#update').hidden = !on; $('#version').hidden = !APP; if (!APP) return;
  $('#appver').textContent = `Version ${APP}`; if (on) $('#updateText').textContent = `Version ${tag.slice(1)} of Plainpage is available.`;
}
function checkUpdate(byHand) {
  drawUpdate(); if (!APP || (!byHand && getUpdate().day === dayKey(new Date()))) return;
  asked = !!byHand; if (byHand) $('#appver').textContent = 'Checking…'; native.checkUpdate();
}
window.plainpageUpdate = tag => {
  const mine = asked; asked = false; if (tag) localStorage.setItem('plainpage-update', JSON.stringify({ day: dayKey(new Date()), tag }));
  drawUpdate(); if (mine) $('#appver').textContent = !tag ? 'Could not check. Is Wi-Fi on?' : newer(tag, APP) ? `Version ${APP}` : `Version ${APP} is the newest.`;
};
$('#checkBtn').onclick = () => checkUpdate(true);
$('#updateBtn').onclick = () => openSheet('Update Plainpage', el('p', { textContent: 'Your browser will download the new version. When it is done, open the file and tap Install or Update.' }), el('p', { textContent: 'Your articles, notes and settings stay. Do not uninstall Plainpage first: that would delete them.' }),
  el('div', { className: 'row' }, el('button', { className: 'btn primary', textContent: 'Download', onclick: () => { sheet.close(); native.getUpdate(getUpdate().tag); } }), el('button', { className: 'btn', textContent: 'Not now', onclick: () => sheet.close() })));

applySettings(); showLibrary();

/* ---------- inside the Android app ---------- */
window.plainpageOpen = async (url, name) => { if (sheet.open) sheet.close(); await showLibrary(); try { stage = 'reading the file'; say('Opening the PDF…'); const r = await fetch(url); if (!r.ok) throw new Error('The file could not be read.'); await add(new Uint8Array(await r.arrayBuffer()), name); } catch (e) { explain(e); } };
// The tablet's Back gesture closes the nearest thing first. False means there is nothing left to close.
window.plainpageBack = () => {
  if (sheet.open) sheet.close(); else if (pick) hidePick(); else if (full) toggleFull(); else if (!$('#reader').hidden) showLibrary(); else return false;
  return true;
};
native?.ready();
