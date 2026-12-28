// Word files (.docx): a zip archive with the text in XML. Headings, lists, tables, pictures, links, footnotes and endnotes are kept. Changes that
// somebody made with "Track changes" are read as accepted. Macros and links to outside files are never touched.
import { openZip, pathFrom } from './zip.js';
import { all, kid, kidsOf, formula, parse, textOf } from './markup.js';
import { Line, before, finish, gone, joined, liftTitle, pictureOf, plainName, tableOf } from './shape.js';

const val = (n, name, none) => { const k = kid(n, name); return k ? k.attrs['w:val'] ?? none : undefined; }, isOn = (n, name) => { const v = val(n, name, 'true'); return v === undefined ? undefined : !/^(0|false|off|none)$/.test(v); };
const WINGDINGS = { f0b7: '•', f0a7: '▪', f0fc: '✓', f0fb: '✗', f0e0: '→', f0a8: '☐', f0fe: '☑', f06f: '☐' };

export async function readWord(bytes, name) {
  const zip = openZip(bytes), xml = async p => { const t = p && await zip.text(p); return t ? parse(t) : null; };
  const main = [...all(await xml('_rels/.rels') || parse(''), 'Relationship')].find(r => /\/officeDocument$/.test(r.attrs.Type))?.attrs.Target, doc = pathFrom('', main || 'word/document.xml');
  const tree = await xml(doc); if (!tree) throw Object.assign(new Error('no document inside'), { name: 'ArchiveError' });
  const rels = new Map(), relsOf = async p => { const m = new Map(), t = await xml(p.replace(/([^/]+)$/, '_rels/$1.rels')); for (const r of t ? all(t, 'Relationship') : []) m.set(r.attrs.Id, { to: r.attrs.Target, type: r.attrs.Type.split('/').at(-1), out: r.attrs.TargetMode === 'External' }); return m; };
  rels.set(doc, await relsOf(doc)); const part = type => { const r = [...rels.get(doc).values()].find(r => r.type === type); return r && pathFrom(doc, r.to); };
  const styles = stylesOf(await xml(part('styles') || pathFrom(doc, 'styles.xml'))), lists = listsOf(await xml(part('numbering') || pathFrom(doc, 'numbering.xml')));
  const ctx = { zip, styles, lists, rels: rels.get(doc), base: doc, calls: new Map(), count: 0, ends: 0, toc: 0, formulas: 0 };
  // Footnotes and endnotes stand in files of their own.
  for (const [kind, tag] of [['footnotes', 'w:footnote'], ['endnotes', 'w:endnote']]) {
    const p = part(kind), t = p && await xml(p); if (!t) continue; const inner = { ...ctx, base: p, rels: await relsOf(p), calls: new Map() };
    for (const n of all(t, tag)) if (!n.attrs['w:type'] || n.attrs['w:type'] === 'normal') { const list = (await blocksIn(n, inner)).filter(b => b.text); if (list.length) ctx.calls.set(kind[0] + n.attrs['w:id'], joined(list, 'note', ' ')); }
  }
  const body = kid(kid(tree, 'w:document') || tree, 'w:body') || tree, out = await blocksIn(body, ctx); captions(out);
  const core = await xml('docProps/core.xml'), said = core && textOf([...all(core, 'dc:title')][0] || { kids: [] }).trim(), named = out.find(b => b.type === 'title');
  if (!named) liftTitle(out); const top = out.find(b => b.type === 'title') || out.find(b => b.type === 'heading');
  // Programs often put a file name or "Microsoft Word - …" where the title belongs. Those are no titles.
  const good = said && !/^(microsoft word|untitled|document\d*|word document|title|título)\b|\.(docx?|rtf|odt|pdf)$/i.test(said) ? said : '';
  return finish(out, { title: (good || top?.text || plainName(name)).replace(/\s+/g, ' ').slice(0, 300), stats: { toc: ctx.toc, formulas: ctx.formulas } });
}

function stylesOf(t) {
  const m = new Map(); for (const s of t ? all(t, 'w:style') : []) m.set(s.attrs['w:styleId'], { name: (val(s, 'w:name') || '').toLowerCase(), on: val(s, 'w:basedOn'), p: kid(s, 'w:pPr'), r: kid(s, 'w:rPr'), type: s.attrs['w:type'] });
  // What a style says itself comes before what the style under it says.
  return (id, look) => { for (let i = 0, s = m.get(id); s && i < 12; i++, s = m.get(s.on)) { const v = look(s); if (v !== undefined && v !== null) return v; } };
}
function listsOf(t) {
  const kinds = new Map(), nums = new Map(); for (const a of t ? all(t, 'w:abstractNum') : []) kinds.set(a.attrs['w:abstractNumId'], a);
  const levels = a => new Map(kidsOf(a, 'w:lvl').map(l => [+l.attrs['w:ilvl'], { fmt: val(l, 'w:numFmt') || 'decimal', text: val(l, 'w:lvlText') ?? '', from: +(val(l, 'w:start') ?? 1), style: val(l, 'w:pStyle') }]));
  for (const n of t ? all(t, 'w:num') : []) { const id = val(n, 'w:abstractNumId'), l = levels(kinds.get(id)); let own = false; for (const o of kidsOf(n, 'w:lvlOverride')) { const s = val(o, 'w:startOverride'), k = +o.attrs['w:ilvl']; if (s !== undefined && l.has(k)) { l.set(k, { ...l.get(k), from: +s }); own = true; } for (const [i, x] of levels(o)) l.set(i, x); } nums.set(n.attrs['w:numId'], { l, at: own ? 'n' + n.attrs['w:numId'] : id }); }
  const counts = new Map();
  return { sign(id, lvl) {
    const n = nums.get(id), l = n?.l.get(lvl); if (!l || l.fmt === 'none') return ''; const c = counts.get(n.at) || counts.set(n.at, []).get(n.at);
    c[lvl] = c[lvl] === undefined ? l.from : c[lvl] + 1; c.length = lvl + 1; if (l.fmt === 'bullet') return '•';
    return l.text.replace(/%(\d)/g, (_, k) => { const x = n.l.get(k - 1); return x ? numeral(c[k - 1] ?? x.from, k - 1 === lvl ? l.fmt : x.fmt) : ''; }).trim();
  } };
}
export function numeral(n, fmt) {
  if (/Letter$/.test(fmt)) { const s = String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26)); return fmt[0] === 'u' ? s.toUpperCase() : s; }
  if (/Roman$/.test(fmt)) { let s = ''; for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { s += r; n -= v; } return fmt[0] === 'u' ? s.toUpperCase() : s; }
  return fmt === 'decimalZero' && n < 10 ? '0' + n : String(n);
}

async function blocksIn(node, ctx) {
  const out = [];
  for (const n of node.kids) {
    if (typeof n === 'string') continue;
    if (n.name === 'w:p') out.push(...await paragraph(n, ctx));
    else if (n.name === 'w:tbl') { const t = await table(n, ctx); if (t) out.push(t, ...t.late.splice(0)); if (t) delete t.late; }
    else if (n.name === 'w:sdt') { const list = val(kid(kid(n, 'w:sdtPr'), 'w:docPartObj'), 'w:docPartGallery') === 'Table of Contents'; if (list) ctx.toc += [...all(n, 'w:p')].length; else out.push(...await blocksIn(kid(n, 'w:sdtContent') || { kids: [] }, ctx)); }
    else if (['w:ins', 'w:moveTo', 'w:customXml', 'w:smartTag'].includes(n.name)) out.push(...await blocksIn(n, ctx));
    else if (n.name === 'mc:AlternateContent') out.push(...await blocksIn(kid(n, 'mc:Choice') || kid(n, 'mc:Fallback') || { kids: [] }, ctx));
  }
  return out;
}
async function paragraph(p, ctx) {
  const pr = kid(p, 'w:pPr'), style = val(pr, 'w:pStyle'), look = f => f({ p: pr }) ?? ctx.styles(style, f), named = ctx.styles(style, s => s.name) || '';
  if (/^toc \d|^table of figures/.test(named) || /^TOC\d/.test(style || '')) { if (textOf(p).trim()) ctx.toc++; return []; }
  const outline = look(s => { const v = val(s.p, 'w:outlineLvl'); return v === undefined ? /^heading (\d)$/.test(s.name || '') ? +s.name.at(-1) - 1 : undefined : +v; }), title = named === 'title';
  const line = new Line(), late = []; await runs(p, line, [], ctx, late);
  const num = f => look(s => { const v = val(kid(s.p, 'w:numPr'), f); return v; }), id = num('w:numId'), lvl = +(num('w:ilvl') ?? 0), sign = id && id !== '0' && line.text.trim() ? ctx.lists.sign(id, lvl) : '';
  let b = title ? line.block('title') : outline >= 0 && outline < 9 && line.text.trim().length < 400 ? line.block('heading', { level: outline + 1 }) : sign ? line.block('item', lvl ? { depth: lvl } : {}) : /quote/.test(named) ? line.block('quote') : /^(html preformatted|source code|code\b.*)/.test(named) ? line.block('code') : line.block('para', named === 'caption' ? { caption: true } : {});
  if (b.type === 'title' && ctx.titled) b = { ...b, type: 'para' }; else if (b.type === 'title' && b.text) ctx.titled = true;
  if (sign) b = before(b, sign + ' ');
  return b.text ? [b, ...late] : late;
}
// The words of a paragraph. `late` takes pictures and text boxes, which stand after it.
async function runs(node, line, on, ctx, late) {
  for (const n of node.kids) {
    if (typeof n === 'string') continue;
    switch (n.name) {
      case 'w:r': await run(n, line, on, ctx, late); break;
      case 'w:hyperlink': { const r = ctx.rels.get(n.attrs['r:id']); await runs(n, line, r?.out && /^(https?|mailto):/i.test(r.to) ? [...on, { t: 'a', to: r.to }] : on, ctx, late); break; }
      case 'm:oMath': case 'm:oMathPara': { const t = formula(n); if (t) { ctx.formulas++; line.add(t, on); } break; }
      case 'w:sdt': await runs(kid(n, 'w:sdtContent') || { kids: [] }, line, on, ctx, late); break;
      case 'w:ins': case 'w:moveTo': case 'w:smartTag': case 'w:fldSimple': case 'w:customXml': case 'w:dir': case 'w:bdo': await runs(n, line, on, ctx, late); break;
      case 'mc:AlternateContent': await runs(kid(n, 'mc:Choice') || kid(n, 'mc:Fallback') || { kids: [] }, line, on, ctx, late); break;
    }
  }
}
async function run(r, line, on, ctx, late) {
  const pr = kid(r, 'w:rPr'), style = val(pr, 'w:rStyle'), has = tag => { const v = isOn(pr, tag); return v ?? (style ? ctx.styles(style, s => isOn(s.r, tag)) : undefined); };
  if (has('w:vanish')) return; const up = val(pr, 'w:vertAlign') ?? (style && ctx.styles(style, s => val(s.r, 'w:vertAlign')));
  const now = [...on, ...(has('w:b') ? ['b'] : []), ...(has('w:i') ? ['i'] : []), ...(has('w:strike') ? ['s'] : []), ...(up === 'superscript' ? ['sup'] : up === 'subscript' ? ['sub'] : [])];
  for (const n of r.kids) {
    if (typeof n === 'string') continue;
    switch (n.name) {
      case 'w:t': line.add(textOf(n), now); break; case 'w:tab': case 'w:ptab': line.add(' '); break; case 'w:cr': line.br(); break;
      case 'w:br': if (!n.attrs['w:type'] || n.attrs['w:type'] === 'textWrapping') line.br(); else line.add(' '); break;
      case 'w:noBreakHyphen': line.add('\u2011', now); break;
      case 'w:sym': { const c = (n.attrs['w:char'] || '').toLowerCase(); line.add(WINGDINGS[c] || (/^f0/.test(c) ? '▯' : String.fromCodePoint(parseInt(c, 16) || 0x25af)), now); break; }
      case 'w:footnoteReference': case 'w:endnoteReference': { const end = n.name[2] === 'e', note = ctx.calls.get((end ? 'e' : 'f') + n.attrs['w:id']); if (note) { note.key ||= end ? numeral(++ctx.ends, ctx.count ? 'lowerRoman' : 'decimal') : String(++ctx.count); line.call(note.key, note); } break; }
      case 'w:drawing': case 'w:pict': case 'w:object': case 'mc:AlternateContent': await drawing(n.name === 'mc:AlternateContent' ? kid(n, 'mc:Choice') || kid(n, 'mc:Fallback') || n : n, ctx, late); break;
    }
  }
}
async function drawing(n, ctx, late) {
  const about = [...all(n, 'wp:docPr')][0]?.attrs, alt = (about?.descr || '').trim(); let any = false;
  for (const box of all(n, 'w:txbxContent')) { late.push(...await blocksIn(box, ctx)); any = true; }
  for (const x of all(n)) {
    const id = x.name === 'a:blip' ? x.attrs['r:embed'] || x.attrs['r:link'] : x.name === 'v:imagedata' ? x.attrs['r:id'] : null; if (!id) continue;
    const r = ctx.rels.get(id); any = true; late.push(r && !r.out ? await pictureOf(ctx.zip, pathFrom(ctx.base, r.to), alt) : gone('A picture outside this file', alt));
  }
  if (!any) { const what = [...all(n)].some(x => /^c\d*:chart$/.test(x.name)) ? 'A chart' : [...all(n)].some(x => x.name === 'dgm:relIds') ? 'A diagram' : null; if (what) late.push(gone(what, alt)); }
}
async function table(t, ctx) {
  const rows = [], late = [], open = new Map(), look = kid(kid(t, 'w:tblPr'), 'w:tblLook')?.attrs, top = !look || (look['w:firstRow'] !== undefined ? look['w:firstRow'] === '1' : !!(parseInt(look['w:val'] || '0', 16) & 0x20));
  const trs = function* (n) { for (const k of n.kids) if (k.name === 'w:tr') yield k; else if (['w:sdt', 'w:sdtContent', 'w:ins', 'w:customXml'].includes(k.name)) yield* trs(k); }, tcs = function* (n) { for (const k of n.kids) if (k.name === 'w:tc') yield k; else if (['w:sdt', 'w:sdtContent', 'w:customXml'].includes(k.name)) yield* tcs(k); };
  for (const tr of trs(t)) {
    const row = [], head = isOn(kid(tr, 'w:trPr'), 'w:tblHeader') || false; let col = 0;
    for (const tc of tcs(tr)) {
      const pr = kid(tc, 'w:tcPr'), span = +(val(pr, 'w:gridSpan') || 1), merge = kid(pr, 'w:vMerge'), at = col; col += span;
      if (merge && merge.attrs['w:val'] !== 'restart') { const up = open.get(at); if (up) { up.down = (up.down || 1) + 1; continue; } }
      const list = await blocksIn(tc, ctx); late.push(...list.filter(b => b.type === 'figure')); const cell = { b: joined(list.filter(b => b.text && b.type !== 'figure'), 'para'), span, head: head || top && !rows.length };
      if (merge) open.set(at, cell); else open.delete(at); row.push(cell);
    }
    if (row.length) rows.push(row);
  }
  if (!rows.some(r => r.some(c => c.b.text))) return late.length ? { type: 'para', text: '', marks: [], late } : null;
  // A frame around one piece of text is no table.
  if (rows.length === 1 && rows[0].length === 1) return { ...rows[0][0].b, late };
  return Object.assign(tableOf(rows), { late });
}
// "Figure 1: …" beside a picture becomes its caption, so both stay on one page.
function captions(list) {
  for (let i = 0; i < list.length; i++) {
    if (!list[i].caption) continue; delete list[i].caption; const f = [list[i - 1], list[i + 1]].find(b => b?.type === 'figure' && !b.text); if (!f) continue;
    f.text = list[i].text; f.marks = list[i].marks; if (list[i].calls) f.calls = list[i].calls; list.splice(i, 1); i--;
  }
}
