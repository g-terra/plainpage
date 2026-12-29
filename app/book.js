// EPUB books: web pages in a zip archive, with a list that says in which order to read them. Scripts, style sheets and anything on the
// internet stay untouched. Chapters come from the contents of the book itself.
import { openZip, pathFrom } from './zip.js';
import { all, kid, kidsOf, formula, parse, textOf } from './markup.js';
import { Line, before, finish, gone, joined, pictureOf, plainName, tableOf } from './shape.js';

const FONTS = /^http:\/\/(www\.idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC)$/;
const deep = (n, end) => [...all(n)].filter(x => x.name.replace(/^\w+:/, '') === end), clean = t => t.replace(/\s+/g, ' ').trim();
const SKIP = new Set('head script style template iframe object audio video form button input select textarea noscript rp rt'.split(' '));
const INLINE = new Set('a abbr acronym b bdi bdo big cite code data del dfn em font i ins kbd label mark q ruby rb s samp small span strike strong sub sup time tt u var wbr br img svg math'.split(' '));
const STYLE = { b: 'b', strong: 'b', i: 'i', em: 'i', cite: 'i', dfn: 'i', var: 'i', sup: 'sup', sub: 'sub', code: 'code', kbd: 'code', samp: 'code', tt: 'code', s: 's', del: 's', strike: 's' };
const typeOf = n => `${n.attrs['epub:type'] || ''} ${n.attrs.role || ''}`;
const NOTES = /\b(?:foot|end|rear)notes?\b|\bdoc-(?:foot|end)notes?\b|\brearnote\b/;

// Programs that make a book out of a PDF end a paragraph wherever a page ended, and sometimes in the middle of one. The new page begins
// with an empty place mark such as <a id="p44">. A sentence that stops without an end and goes on in the next paragraph is one paragraph.
const PAGE = /^(?:p|pg|page)?[-_]?\d+$/i, ENDED = /[.!?…:;][”’"')\]]*$/, GOES_ON = /^[“‘"'(]*(?!\p{Ll}\d)\p{Ll}|^—[\p{Ll}”’"]/u;
const HANGS = /\s(?:a|an|the|and|or|but|nor|of|to|in|on|at|by|for|from|with|as|than|that|my|your|his|her|its|our|their)$/;
const cutAt = (a, b, cut) => { // does the text of `a` go on in `b`? `cut`: this book was seen to be cut
  if (a?.type !== 'para' || b.type !== 'para' || a.aside || b.aside || a.foot || b.foot || a.depth !== b.depth || !/\p{L}/u.test(a.text) || ENDED.test(a.text)) return false;
  if (/\d$/.test(a.text) && !/(^|\s)\p{Ll}{2}/u.test(a.text)) return false; // a number in a list of numbers
  return GOES_ON.test(b.text) || /,$/.test(a.text) && /^[“‘"]/.test(b.text) || !!(b.page || cut) && HANGS.test(a.text) || !!cut && a.text.length > 100 && /(?:[\p{L},]|\D\d{1,4})$/u.test(a.text);
};
function closeCuts(list, ids, first) {
  // Inside a page only where the book shows that it was cut: lines of verse may begin with small letters, too.
  const cut = list.filter((b, i) => b.page && cutAt(list[i - 1], b)).length > 2, out = [], into = new Map(); let words = null;
  // Told by the pieces of the book, before any is joined. A piece that carries on a paragraph and has no end itself goes on once more.
  const sure = list.map((b, i) => (b.page || cut) && cutAt(list[i - 1], b, cut)), goesOn = new Set(list.filter((b, i) => sure[i] || cut && sure[i - 1] && b.type === 'para' && /[\p{L},]$/u.test(list[i - 1].text)));
  const known = w => (words ||= new Set(list.flatMap(b => b.text.toLowerCase().match(/\p{L}+/gu) || []))).has(w.toLowerCase());
  for (const b of list) {
    const a = out.at(-1); if (!goesOn.has(b)) { out.push(b); continue; }
    // A hyphen at the cut goes away when the book writes the word without it somewhere else.
    const [, l] = a.text.match(/(\p{L}+)-$/u) || [], r = b.text.match(/^\p{L}+/u)?.[0], glue = /[-—]$/.test(a.text) || /^—/.test(b.text) ? '' : ' ';
    if (l && r && known(l + r)) { a.text = a.text.slice(0, -1); a.marks = a.marks.map(m => ({ ...m, e: Math.min(m.e, a.text.length) })).filter(m => m.e > m.s); }
    const both = joined([a, b], 'para', glue); if (!(a.lines || b.lines)) delete both.lines; Object.assign(a, both); into.set(b, a);
  }
  if (into.size) for (const map of [ids, first]) for (const [k, b] of map) if (into.has(b)) map.set(k, into.get(b));
  for (const b of list) delete b.page; return out;
}

export async function readBook(bytes, name) {
  const zip = openZip(bytes), bad = why => Object.assign(new Error(why), { name: 'ArchiveError' });
  const locks = await zip.text('META-INF/encryption.xml'); // letters of the book's own typefaces may be scrambled: they are not used here
  if (locks && deep(parse(locks), 'EncryptedData').some(d => !FONTS.test(deep(d, 'EncryptionMethod')[0]?.attrs.Algorithm || ''))) throw Object.assign(new Error('protected'), { name: 'ProtectedError' });
  const box = await zip.text('META-INF/container.xml'), at = box ? deep(parse(box), 'rootfile')[0]?.attrs['full-path'] : zip.names.find(n => /\.opf$/i.test(n)), src = at && await zip.text(at);
  if (!src) throw bad('no list of contents inside'); const opf = parse(src);
  const items = new Map(deep(opf, 'item').map(i => [i.attrs.id, { path: pathFrom(at, i.attrs.href || ''), type: i.attrs['media-type'] || '', is: i.attrs.properties || '' }])), spine = deep(opf, 'spine')[0];
  const order = deep(opf, 'itemref').map(r => ({ ...items.get(r.attrs.idref), aside: r.attrs.linear === 'no' })).filter(i => i.path), said = clean(textOf(deep(opf, 'title')[0] || { kids: [] }));
  const ctx = { zip, ids: new Map(), calls: [], formulas: 0 }, out = [], first = new Map(); let read = 0;
  const pages = order.length ? order : [...items.values()].filter(i => /html/.test(i.type));
  for (const page of pages) {
    if (/\bnav\b/.test(page.is)) continue; // the contents, which the menu shows
    if (/^image\//.test(page.type)) { const b = await pictureOf(zip, page.path); first.set(page.path, b); out.push(b); continue; }
    const t = await zip.text(page.path); if (t === null) { out.push(gone('A chapter')); continue; } read++;
    const tree = parse(t, true), body = [...all(tree, 'body')][0] || tree, list = await blocksIn(body, { ...ctx, path: page.path, waiting: [] }); if (page.aside) for (const b of list) b.aside = true;
    first.set(page.path, list[0] || null); out.push(...list);
  }
  // Where the calls of footnotes lead. A small number that points at a text beginning with the same number is one, too.
  const used = new Set();
  for (const { b, call, to, sure } of ctx.calls) {
    const note = ctx.ids.get(to); if (!note || note === b || !note.text || note.type === 'heading' || note.type === 'title') { call.off = true; continue; }
    const key = call.key.replace(/[[\]().]/g, ''), opens = note.text.replace(/^[[(\s]+/, '').startsWith(key); if (!sure && !(opens || note.aside || note.foot)) { call.off = true; continue; }
    call.note = note; used.add(note);
  }
  for (const b of out) if (b.calls) { b.calls = b.calls.filter(c => !c.off); if (!b.calls.length) delete b.calls; }
  for (const n of used) { const key = ctx.calls.find(c => c.call.note === n).call.key.replace(/[[\]().]/g, ''), cut = n.text.match(new RegExp(`^[\\[(\\s]*${key.replace(/[*+?^${}|\\/]/g, '\\$&')}(?!\\d)[\\]).:\\s]*`))?.[0].length || 0; n.text = n.text.slice(cut).replace(/\s*[↩↑⏎]\uFE0E?\s*$/, ''); n.marks = n.marks.map(m => ({ ...m, s: Math.max(0, m.s - cut), e: Math.min(m.e - cut, n.text.length) })).filter(m => m.e > m.s); delete n.calls; }
  const list = closeCuts(out.filter(b => !used.has(b) && !(b.aside && !b.img)), ctx.ids, first), left = out.filter(b => b.aside && !used.has(b)).length;
  // A heading "Notes" with nothing left under it goes away as well.
  for (let i = list.length - 1; i >= 0; i--) if (used.size && list[i].type === 'heading' && /^(foot|end)?notes?$/i.test(list[i].text) && (!list[i + 1] || list[i + 1].type === 'heading' && list[i + 1].level <= list[i].level)) list.splice(i, 1);
  const starts = chaptersOf(await contentsOf(zip, items, spine), list, ctx, first);
  const title = said || list.find(b => b.type === 'heading')?.text || plainName(name);
  for (const b of list) { delete b.aside; delete b.foot; } for (const n of used) { delete n.aside; delete n.foot; }
  const data = finish(list, { title, starts, stats: { formulas: ctx.formulas, aside: left } }); data.stats.chapters = data.sections.filter(s => !/ \(continued\)$/.test(s.title)).length; return data;
}

// The contents: a page of its own in new books, a file for programs in old ones.
async function contentsOf(zip, items, spine) {
  const nav = [...items.values()].find(i => /\bnav\b/.test(i.is)), old = items.get(spine?.attrs.toc) || [...items.values()].find(i => /dtbncx/.test(i.type));
  if (nav) {
    const t = await zip.text(nav.path), tree = t && parse(t, true), box = tree && ([...all(tree, 'nav')].find(n => /\btoc\b/.test(typeOf(n))) || [...all(tree, 'nav')][0]);
    const walk = ol => kidsOf(ol, 'li').map(li => { const a = kid(li, 'a') || [...all(li, 'a')].find(a => a.attrs.href) || kid(li, 'span'); return { name: clean(textOf(a || { kids: [] })), to: a?.attrs.href && target(nav.path, a.attrs.href), kids: walk(kid(li, 'ol')) }; }), list = box ? walk([...all(box, 'ol')][0]) : []; if (list.length) return list;
  }
  if (old) { const t = await zip.text(old.path), map = t && deep(parse(t), 'navMap')[0], walk = n => (n?.kids || []).filter(k => /(^|:)navPoint$/.test(k.name || '')).map(p => ({ name: clean(textOf(p.kids.find(k => /(^|:)navLabel$/.test(k.name || '')) || { kids: [] })), to: target(old.path, p.kids.find(k => /(^|:)content$/.test(k.name || ''))?.attrs.src || ''), kids: walk(p) })); return walk(map); }
  return [];
}
const target = (base, href) => { const i = href.indexOf('#'); return { path: pathFrom(base, i < 0 ? href : href.slice(0, i)), id: i < 0 ? '' : href.slice(i + 1) }; };
function chaptersOf(toc, list, ctx, first) {
  const at = new Map(list.map((b, i) => [b, i])), starts = new Map(), place = to => { if (!to) return -1; const b = to.id && ctx.ids.get(to.path + '#' + to.id), i = at.get(b) ?? at.get(first.get(to.path)); return i ?? -1; };
  const add = entries => entries.forEach(e => { const i = place(e.to), next = e.kids.length ? e.kids : []; if (i >= 0 && e.name && !starts.has(list[i])) starts.set(list[i], e.name); if (next.length && (i < 0 || big(e, entries))) add(next); });
  // The parts inside a chapter are listed only where the chapter is long, because every entry begins on a new page.
  const big = (e, all) => { const i = place(e.to), later = all.slice(all.indexOf(e) + 1).map(x => place(x.to)).find(x => x > i) ?? list.length; return list.slice(i, later).reduce((n, b) => n + b.text.length, 0) > 25000; };
  add(toc); if (starts.size > 1) return starts;
  for (const [, b] of first) { const i = at.get(b); if (i === undefined) continue; const h = list.slice(i, i + 4).find(x => x.type === 'heading'); if (h) starts.set(b, h.text); } return starts.size ? starts : null;
}

async function blocksIn(node, ctx) {
  const out = []; let line = null, late = [], page = false; // page: a page of the PDF behind this book begins here
  const mark = b => { for (const id of ctx.waiting.splice(0)) if (!ctx.ids.has(id)) ctx.ids.set(id, b); return b; };
  const close = (type = 'para', more) => { if (line) { const b = line.block(type, more); if (b.text) { for (const p of line.late || []) { const c = b.calls?.find(c => c.key === p.call.key && c.to === p.call.to); if (c) ctx.calls.push({ b, call: c, to: p.to, sure: p.sure }); } if (page) b.page = true; page = false; mark(b); out.push(b); } } out.push(...late); late = []; line = null; };
  const start = () => line ||= new Line();
  const keep = n => { if (n.name === 'a' && !n.attrs.href && PAGE.test(n.attrs.id || n.attrs.name || '') && !line?.text.trim()) page = true; if (n.attrs.id) ctx.waiting.push(ctx.path + '#' + n.attrs.id); if (n.name === 'a' && n.attrs.name) ctx.waiting.push(ctx.path + '#' + n.attrs.name); };
  async function inline(n, on) {
    if (typeof n === 'string') { if (line || n.trim()) start().add(n, on); return; } if (SKIP.has(n.name) || /\bpagebreak\b/.test(typeOf(n))) { if (n.name !== 'rt') keep(n); if (['audio', 'video', 'object', 'iframe'].includes(n.name)) late.push(gone(n.name === 'audio' ? 'A sound' : n.name === 'video' ? 'A film' : 'A part')); return; }
    keep(n);
    if (n.name === 'br') return start().br(); if (n.name === 'img') { late.push(await picture(n)); return; } if (n.name === 'svg') { late.push(await svg(n)); return; }
    if (n.name === 'math') { const t = clean(n.attrs.alttext || formula(n)); if (t) { ctx.formulas++; start().add(t, on); } return; }
    if (n.name === 'a' && n.attrs.href) {
      const href = n.attrs.href, text = clean(textOf(n)); if (/^(https?|mailto):/i.test(href)) return kids(n, [...on, { t: 'a', to: href }]);
      const sure = /\bnoteref\b|\bdoc-noteref\b/.test(typeOf(n)), small = on.includes('sup') || deep(n, 'sup').length > 0;
      if (href.includes('#') && text && (sure && text.length < 8 || /^[[(]?(?:\d{1,4}|[*†‡§]{1,3}|[a-z]|[ivx]{1,5})[\])]?$/.test(text) && (small || /note|fn/i.test(`${n.attrs.class || ''} ${n.attrs.id || ''} ${href.split('#')[1]}`)))) {
        const to = target(ctx.path, href), l = start(); l.call(text, null); const call = l.calls.at(-1); call.to = to.path + '#' + to.id; (l.late ||= []).push({ call, to: call.to, sure }); return;
      }
    }
    // Bold and italics are sometimes only said in a style on a plain element.
    const css = n.attrs.style || '', more = STYLE[n.name] ? [STYLE[n.name]] : [...(/font-weight:\s*(bold|[6-9]00)/.test(css) ? ['b'] : []), ...(/font-style:\s*italic/.test(css) ? ['i'] : [])];
    await kids(n, [...on, ...more]);
  }
  const kids = async (n, on) => { for (const k of n.kids) typeof k === 'string' || INLINE.has(k.name) || SKIP.has(k.name) ? await inline(k, on) : (close(), await block(k)); };
  const picture = n => { const src = n.attrs.src || n.attrs['xlink:href'] || n.attrs.href || ''; return /^(https?:|data:|\/\/)/i.test(src) ? gone('A picture outside this file', n.attrs.alt) : pictureOf(ctx.zip, pathFrom(ctx.path, src), clean(n.attrs.alt || '')); };
  const svg = async n => { const i = [...all(n, 'image')][0]; if (i) return picture(i); const t = clean(textOf([...all(n, 'title')][0] || { kids: [] })); return gone('A drawing', t); };
  const inside = async (n, more = {}) => { const list = await blocksIn(n, { ...ctx, ...more }); return list; };
  async function block(n) {
    if (SKIP.has(n.name)) return; keep(n); const h = n.name.match(/^h([1-6])$/), kind = typeOf(n);
    if (/\bpagebreak\b/.test(kind) || 'hidden' in n.attrs && !NOTES.test(kind)) return;
    if (h) { await kids(n, []); if (line) line.text = line.text.replace(/\n/g, ' '); return close('heading', { level: +h[1] }); }
    // One footnote: everything in it is one block.
    if (/\b(?:foot|end|rear)note\b|\bdoc-(?:foot|end)note\b/.test(kind)) { const ids = ctx.waiting.splice(0), list = (await inside(n)).filter(b => b.text); if (!list.length) return; const b = joined(list, 'para', ' '); b.foot = true; for (const c of ctx.calls) if (list.includes(c.b)) { c.b = b; const x = b.calls?.find(k => k.to === c.to); if (x) c.call = x; } for (const [id, x] of ctx.ids) if (list.includes(x)) ctx.ids.set(id, b); for (const id of ids) ctx.ids.set(id, b); out.push(b); return; }
    switch (n.name) {
      case 'hr': return; case 'pre': { const text = textOf(n).replace(/^\n/, '').replace(/\s+$/, ''); if (text) out.push(mark({ type: 'code', text, marks: [] })); return; }
      case 'blockquote': out.push(...(await inside(n)).map(b => b.type === 'para' ? Object.assign(b, { type: 'quote' }) : b)); return;
      case 'ul': case 'ol': return items(n, 0); case 'dt': await kids(n, ['b']); return close(); case 'dd': out.push(...(await inside(n)).map(b => Object.assign(b, { depth: (b.depth || 0) + 1 }))); return;
      case 'figure': { const cap = kid(n, 'figcaption') || [...all(n, 'figcaption')][0], list = await inside({ ...n, kids: without(n, cap) }), text = cap ? joined((await inside(cap)).filter(b => b.text), 'para', ' ') : null, pic = list.findLast(b => b.type === 'figure' && !b.text); if (text?.text) { if (pic) { pic.text = text.text; pic.marks = text.marks; } else list.push(text); } out.push(...list); return; }
      case 'table': { const t = await table(n); if (t) out.push(mark(t[0]), ...t.slice(1)); return; }
      default: await kids(n, []); close();
    }
  }
  const without = (n, x) => n.kids.filter(k => k !== x).map(k => typeof k === 'string' || !x || ![...all(k)].includes(x) ? k : { ...k, kids: without(k, x) });
  async function items(n, depth) {
    let no = +(n.attrs.start || 1); for (const li of n.kids) {
      if (li.name === 'ul' || li.name === 'ol') { await items(li, depth + 1); continue; } if (li.name !== 'li') continue; keep(li); if (li.attrs.value) no = +li.attrs.value;
      const sign = n.name === 'ol' && !/list-style(?:-type)?:\s*none/.test(n.attrs.style || '') ? no++ + '. ' : '• ', nested = [], own = li.kids.filter(k => { const deep = k.name === 'ul' || k.name === 'ol'; if (deep) nested.push(k); return !deep; });
      const ids = ctx.waiting.splice(0), list = await inside({ ...li, kids: own }), head = list[0]?.type === 'para' && list[0]; const put = (b, i) => { for (const id of i ? [] : ids) ctx.ids.set(id, b); out.push(b); };
      list.forEach((b, i) => { if (b === head) { const s = before(b, sign); Object.assign(b, { text: s.text, marks: s.marks, type: 'item', ...(depth ? { depth } : {}) }); if (b.calls) b.calls.forEach((c, j) => Object.assign(c, s.calls[j])); } else if (b.type === 'para' || b.type === 'code' || b.type === 'quote') b.depth = depth + 1; put(b, i); });
      if (!list.length) ctx.waiting.push(...ids); for (const k of nested) { keep(k); await items(k, depth + 1); }
    }
  }
  async function table(n) {
    const rows = [], after = []; const trs = function* (x) { for (const k of x.kids) if (k.name === 'tr') yield k; else if (['thead', 'tbody', 'tfoot'].includes(k.name)) yield* trs(k); };
    for (const tr of trs(n)) { keep(tr); const row = []; for (const c of tr.kids) if (c.name === 'td' || c.name === 'th') { const list = await inside(c); after.push(...list.filter(b => b.type === 'figure')); row.push({ b: joined(list.filter(b => b.text && b.type !== 'figure'), 'para'), head: c.name === 'th', span: +c.attrs.colspan || 1, down: +c.attrs.rowspan || 1 }); } if (row.length) rows.push(row); }
    const cap = kid(n, 'caption'), said = cap ? (await inside(cap)).filter(b => b.text) : []; if (!rows.some(r => r.some(c => c.b.text))) return after.length ? [...said, ...after] : said.length ? said : null;
    // Old books place pictures and text with tables of one column. Those are read as paragraphs.
    if (rows.every(r => r.length === 1)) return [...said, ...rows.map(r => r[0].b).filter(b => b.text), ...after];
    return [...said, tableOf(rows), ...after];
  }
  await kids(node, []); close(); return out;
}
