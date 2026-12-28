// What the readers of books, Word, text and Markdown files share: they all end in the same blocks as a PDF, so the pages, the marks,
// the notes, the search and the progress work without knowing where an article came from.
import { makeSections } from './convert.js';

// Builds the text of one paragraph. `on` holds the styles that are open: b, i, sup, sub, code, s, or a link { t: 'a', to }.
export class Line {
  constructor(keep = false) { this.text = ''; this.marks = []; this.calls = []; this.keep = keep; }
  add(t, on = []) {
    if (!this.keep) { t = t.replace(/[ \t\r\n\f]+/g, ' '); if (/(^|\s)$/.test(this.text)) t = t.replace(/^ /, ''); }
    if (!t) return; const s = this.text.length; this.text += t;
    for (const o of on) { const m = typeof o === 'string' ? { t: o } : o, last = this.marks.findLast(x => x.t === m.t && x.to === m.to); if (last?.e === s) last.e = this.text.length; else this.marks.push({ ...m, s, e: this.text.length }); }
  }
  br() { this.text = this.text.replace(/ $/, '') + '\n'; }
  // A footnote is called here. `note` is found later, when the whole file was read.
  call(key, note) { const s = this.text.length; this.text += key; this.marks.push({ t: 'sup', s, e: this.text.length }); this.calls.push({ s, e: this.text.length, key, note }); }
  block(type, more = {}) {
    const text = this.keep ? this.text.replace(/\s+$/, '') : this.text.trim(), off = this.keep ? 0 : this.text.length - this.text.trimStart().length;
    const cut = l => l.map(m => ({ ...m, s: Math.max(0, m.s - off), e: Math.min(m.e - off, text.length) })).filter(m => m.e > m.s);
    return { type, text, marks: cut(this.marks), ...(this.calls.length ? { calls: cut(this.calls) } : {}), ...(text.includes('\n') && type !== 'code' ? { lines: true } : {}), ...more };
  }
}
// Puts a sign such as a bullet or "Figure:" in front of a block without losing the places of its marks.
export function before(b, sign) { const n = sign.length, on = l => l?.map(m => ({ ...m, s: m.s + n, e: m.e + n })); return { ...b, text: sign + b.text, marks: on(b.marks), ...(b.calls ? { calls: on(b.calls) } : {}) }; }
// Several blocks in one, for a footnote of more than one paragraph and for what stands in the cell of a table.
export function joined(list, type, glue = '\n') {
  const out = { type, text: '', marks: [], calls: [] };
  for (const b of list) { if (out.text) out.text += glue; const x = before(b, ' '.repeat(out.text.length)); out.text += b.text; out.marks.push(...x.marks); out.calls.push(...(x.calls || [])); }
  if (out.text.includes('\n')) out.lines = true; if (!out.calls.length) delete out.calls; return out;
}
// A table is one block. Its text holds the rows on lines and the cells between tabs, so search and marks find it; `rows` says where each cell stands.
export function tableOf(rows, more = {}) {
  const out = { type: 'table', text: '', marks: [], calls: [], rows: [], ...more };
  rows.forEach((row, r) => {
    if (r) out.text += '\n';
    out.rows.push(row.map(({ b, head, span, down }, c) => { if (c) out.text += '\t'; const s = out.text.length, x = before({ ...b, text: b.text.replace(/\t/g, ' ') }, ' '.repeat(s)); out.text += x.text.slice(s); out.marks.push(...x.marks); out.calls.push(...(x.calls || [])); return { s, e: out.text.length, ...(head ? { head: true } : {}), ...(span > 1 ? { span } : {}), ...(down > 1 ? { down } : {}) }; }));
  });
  if (!out.calls.length) delete out.calls; return out;
}

// Gives every block its number, puts each footnote behind the paragraph that calls it first, and cuts the text into sections.
// `starts` is a map from a block to the name of the chapter that begins there. Without it the headings say where sections begin.
export function finish(list, { title, starts, stats = {}, named } = {}) {
  const flat = [], placed = new Map(), names = new Map();
  const put = b => { b.id = flat.length; flat.push(b); if (starts?.has(b)) names.set(b.id, starts.get(b)); };
  for (const b of list) {
    if (!b.text && !b.img && !b.gone) continue; put(b); const queue = [...(b.calls || [])];
    for (const c of queue) if (c.note && !placed.has(c.note)) { placed.set(c.note, true); const n = Object.assign(c.note, { type: 'note', text: `${c.key} ${c.note.text}`, marks: [{ t: 'sup', s: 0, e: c.key.length }, ...before(c.note, ' '.repeat(c.key.length + 1)).marks] }); delete n.calls; put(n); }
  }
  for (const b of flat) { b.boxes = []; if (b.calls) { b.notes = b.calls.filter(c => c.note).map(({ s, e, key, note }) => ({ s, e, key, id: note.id })); delete b.calls; if (!b.notes.length) delete b.notes; } }
  if (!flat.length) throw Object.assign(new Error('no text'), { name: 'EmptyError' });
  const sections = starts?.size ? sectionsAt(flat, names, title) : makeSections(flat, title); if (named) named(sections, flat);
  return { title, blocks: flat, sections, refs: [], stats: { pages: 0, removed: [], ...stats, words: sections.reduce((n, s) => n + s.words, 0), pictures: flat.filter(b => b.img).length } };
}
function sectionsAt(blocks, names, title) {
  const out = []; let s = null; const open = (name, from) => { s = { title: name, from, to: from, words: 0 }; out.push(s); };
  for (const b of blocks) {
    if (names.has(b.id)) open(names.get(b.id), b.id); else if (!s) open(title.slice(0, 60), b.id);
    else if (s.words > 4000 && b.type !== 'note') open(b.type === 'heading' ? b.text : s.title.replace(/ \(continued\)$/, '') + ' (continued)', b.id);
    s.to = b.id; s.words += b.img ? 0 : b.text.split(/\s+/).length;
  }
  return out;
}
// A first heading that is the only one of its level is the title of the whole text, not the name of its first part.
export function liftTitle(list) {
  const first = list.find(b => b.text), tops = list.filter(b => b.type === 'heading' && b.level === 1);
  if (first?.type === 'heading' && first.level === 1 && tops.length === 1) { first.type = 'title'; delete first.level; }
}
export const plainName = name => name.replace(/\.(pdf|epub|docx|txt|md|markdown)$/i, '').replace(/_+/g, ' ').trim() || 'Untitled';

// How large a picture is, read from its first bytes. The page needs this before the picture itself is there.
export function sizeOf(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), is = (at, s) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0)); if (b.length < 24) return null;
  if (is(1, 'PNG')) return { kind: 'image/png', w: v.getUint32(16), h: v.getUint32(20) };
  if (is(0, 'GIF8')) return { kind: 'image/gif', w: v.getUint16(6, true), h: v.getUint16(8, true) };
  if (is(0, 'BM')) return { kind: 'image/bmp', w: v.getInt32(18, true), h: Math.abs(v.getInt32(22, true)) };
  if (is(0, 'RIFF') && is(8, 'WEBP') && b.length > 30) return is(12, 'VP8X') ? { kind: 'image/webp', w: 1 + (v.getUint32(24, true) & 0xffffff), h: 1 + (v.getUint32(26, true) >>> 8) } : is(12, 'VP8L') ? { kind: 'image/webp', w: 1 + (v.getUint32(21, true) & 0x3fff), h: 1 + (v.getUint32(21, true) >>> 14 & 0x3fff) } : { kind: 'image/webp', w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
  if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i + 9 < b.length;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m === 0xff || m >= 0xd0 && m < 0xda && m !== 0xd8 && m < 0xd8) { i += m === 0xff ? 1 : 2; continue; } if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { kind: 'image/jpeg', w: v.getUint16(i + 7), h: v.getUint16(i + 5) }; i += 2 + v.getUint16(i + 2); }
  const t = new TextDecoder().decode(b.subarray(0, 4000)), svg = t.match(/<(?:\w+:)?svg\b[^>]*>/i)?.[0];
  if (svg) { const box = svg.match(/viewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i), n = k => { const m = svg.match(new RegExp(`\\s${k}\\s*=\\s*["']\\s*([\\d.]+)(?:px|pt)?\\s*["']`, 'i')); return m && +m[1]; }, w = n('width') || box && +box[1] || 600, h = n('height') || (box ? w * box[2] / box[1] : 400); return { kind: 'image/svg+xml', w, h }; }
  return null;
}
// A picture block. When the format cannot be shown, the reader is told so in its place: nothing is left out in silence.
export async function pictureOf(zip, path, alt = '', caption) {
  let bytes = null; try { bytes = await zip?.read(path); } catch { /* told below */ }
  const size = bytes && sizeOf(bytes), cap = caption || { text: '', marks: [] };
  if (size?.w > 0 && size?.h > 0) return { type: 'figure', text: cap.text, marks: cap.marks, ...(cap.calls ? { calls: cap.calls } : {}), img: path, kind: size.kind, w: size.w, h: size.h, ...(alt ? { alt } : {}) };
  return gone('A picture', alt, cap);
}
export const gone = (what, alt, cap = { text: '', marks: [] }) => ({ type: 'figure', text: cap.text, marks: cap.marks, ...(cap.calls ? { calls: cap.calls } : {}), gone: `${what} that Plainpage cannot show${alt ? ': ' + alt : '.'}` });
