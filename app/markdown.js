// Markdown files: headings, lists, quotes, code, tables, links and footnotes. What this does not know stays readable as it was written.
import { Line, before, finish, gone, joined, liftTitle, plainName, tableOf } from './shape.js';
import { decode } from './markup.js';

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`]*)$/, HEAD = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/, RULE = /^ {0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/, ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(?:(\s+)(.*)|\s*)$/;
const CELLS = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/, NOTE = /^ {0,3}\[\^([^\]\s]+)\]:\s*(.*)$/, REF = /^ {0,3}\[([^\]^][^\]]*)\]:\s*<?([^\s>]+)>?(?:\s+["'(].*["')])?\s*$/;
const ESC = /[!-/:-@[-`{-~]/;

export function readMarkdown(src, name) {
  let lines = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n'), title = ''; const notes = new Map(), refs = new Map();
  // The lines between "---" at the very top are for programs. The title in them counts.
  if (/^---\s*$/.test(lines[0])) { const end = lines.findIndex((l, i) => i && /^(---|\.\.\.)\s*$/.test(l)); if (end > 0 && lines.slice(1, end).every(l => !l.trim() || /^\s|^[-#]|^[\w .-]+:/.test(l))) { title = lines.slice(1, end).map(l => l.match(/^title:\s*(["']?)(.+)\1\s*$/)?.[2]).find(Boolean) || ''; lines = lines.slice(end + 1); } }
  // Footnotes and the addresses of links stand anywhere, so they are collected first. Code is left alone.
  const rest = []; let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], f = l.match(FENCE); if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2]) fence = null; rest.push(l); continue; } if (f) { fence = f[1]; rest.push(l); continue; }
    const n = l.match(NOTE), r = !n && l.match(REF);
    if (n) { const text = [n[2]]; while (i + 1 < lines.length && (/^(?: {2,}|\t)\S/.test(lines[i + 1]) || !lines[i + 1].trim() && /^(?: {4}|\t)\S/.test(lines[i + 2] || '') || lines[i + 1].trim() && !NOTE.test(lines[i + 1]) && lines[i].trim() && !HEAD.test(lines[i + 1]))) text.push(lines[++i].replace(/^(?: {1,4}|\t)/, '')); notes.set(n[1], { text }); }
    else if (r) refs.set(r[1].toLowerCase(), r[2]); else rest.push(l);
  }
  const ctx = { refs, notes, count: 0 };
  for (const [k, n] of notes) notes.set(k, Object.assign(n, joined(blocksIn(n.text, { refs, notes: new Map() }), 'note', ' ')));
  const out = blocksIn(rest, ctx);
  // A note that nothing calls keeps its place at the end.
  for (const [k, n] of notes) if (!n.used && n.text) out.push(before({ ...n, type: 'note' }, k + ' '));
  liftTitle(out); const top = out.find(b => b.type === 'title') || out.find(b => b.type === 'heading' && b.level === 1);
  return finish(out, { title: title || top?.text || plainName(name) });
}

function blocksIn(lines, ctx, depth = 0) {
  const out = []; let para = [];
  const close = () => { if (!para.length) return; const line = new Line(); inline(para, line, ctx, [], out.late = []); if (line.text.trim()) out.push(line.block('para')); out.push(...out.late); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/^\t/, '    '); let m;
    if (!l.trim()) { close(); continue; }
    if ((m = l.match(FENCE))) { close(); const code = []; const f = m[1]; while (++i < lines.length) { const e = lines[i].match(FENCE); if (e && e[1][0] === f[0] && e[1].length >= f.length && !e[2]) break; code.push(lines[i]); } if (code.join('').trim()) out.push({ type: 'code', text: code.join('\n').replace(/\s+$/, ''), marks: [] }); continue; }
    if (!para.length && /^ {4}/.test(l)) { const code = []; while (i < lines.length && (/^(?: {4}|\t)/.test(lines[i]) || !lines[i].trim())) code.push(lines[i++].replace(/^(?: {4}|\t)/, '')); i--; out.push({ type: 'code', text: code.join('\n').replace(/\s+$/, ''), marks: [] }); continue; }
    if ((m = l.match(HEAD))) { close(); if (m[2]) out.push(headOf(m[2], m[1].length, ctx)); continue; }
    if (para.length && /^ {0,3}(=+|-+)\s*$/.test(l)) { const text = para.join(' '); para = []; out.push(headOf(text, l.trim()[0] === '=' ? 1 : 2, ctx)); continue; }
    if (RULE.test(l)) { close(); continue; }
    if (/^ {0,3}>/.test(l)) { close(); const q = []; while (i < lines.length && lines[i].trim() && (/^ {0,3}>/.test(lines[i]) || !HEAD.test(lines[i]) && !FENCE.test(lines[i]) && !ITEM.test(lines[i]))) q.push(lines[i++].replace(/^ {0,3}> ?/, '')); i--; out.push(...blocksIn(q, ctx, depth).map(b => b.type === 'para' ? { ...b, type: 'quote' } : b)); continue; }
    if (l.includes('|') && CELLS.test(lines[i + 1] || '') && lines[i + 1].includes('-') && cellsOf(l).length === cellsOf(lines[i + 1]).length) {
      close(); const rows = [cellsOf(l)], n = rows[0].length; i++; while (i + 1 < lines.length && lines[i + 1].includes('|') && lines[i + 1].trim()) rows.push(cellsOf(lines[++i]).slice(0, n));
      out.push(tableOf(rows.map((r, k) => Array.from({ length: n }, (_, c) => { const x = new Line(); inline([r[c] || ''], x, ctx, [], []); return { b: x.block('para'), head: !k }; })))); continue;
    }
    // Inside a paragraph only "1." may start a list, so a year at the start of a line does not.
    if ((m = l.match(ITEM)) && (!para.length || m[4] && (!/\d/.test(m[2]) || parseInt(m[2]) === 1))) {
      close(); const at = m[1].length + m[2].length + Math.min(m[3]?.length > 4 ? 1 : m[3]?.length || 1, 4), body = [m[4] || '']; let blank = false;
      while (i + 1 < lines.length) { const x = lines[i + 1].replace(/^\t+/, t => '    '.repeat(t.length)), pad = x.match(/^ */)[0].length; if (!x.trim()) { blank = true; body.push(''); i++; continue; } if (pad < at && (blank || ITEM.test(x) || HEAD.test(x) || FENCE.test(x) || /^ {0,3}>/.test(x))) break; body.push(x.slice(Math.min(pad, at))); blank = false; i++; }
      const inner = blocksIn(body, ctx, depth + 1), task = inner[0]?.text.match(/^\[([ xX])\]\s/), first = inner[0]?.type === 'para' ? inner.shift() : { text: '', marks: [] }, sign = task ? '' : /\d/.test(m[2]) ? m[2] + ' ' : '• ';
      if (task) { const cut = 2; first.text = (task[1] === ' ' ? '☐ ' : '☑ ') + first.text.slice(4); first.marks = first.marks.map(k => ({ ...k, s: k.s - cut, e: k.e - cut })); if (first.calls) first.calls = first.calls.map(k => ({ ...k, s: k.s - cut, e: k.e - cut })); }
      if (first.text) out.push({ ...before(first, sign), type: 'item', ...(depth ? { depth } : {}) });
      out.push(...inner.map(b => ['para', 'quote', 'code'].includes(b.type) ? { ...b, depth: depth + 1 } : b)); continue;
    }
    para.push(l.trimStart());
  }
  close(); delete out.late; return out;
}
function headOf(t, level, ctx) { const x = new Line(); inline([t], x, ctx, [], []); return x.block('heading', { level }); }
const cellsOf = l => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));

// Words inside a line. `late` takes the pictures, which stand after the paragraph.
function inline(lines, out, ctx, on, late) {
  lines.forEach((l, i) => { if (!i) return; const hard = /(?: {2,}|\\)$/.test(lines[i - 1]); lines[i - 1] = lines[i - 1].replace(/(?: +|\\)$/, '') + (hard ? '\u0001' : ''); });
  words(lines.join('\n').replace(/\u0001\n/g, '\u0001'), out, ctx, on, late);
}
function words(t, out, ctx, on, late) {
  let buf = ''; const flush = () => { if (buf) { decode(buf).split('\u0001').forEach((p, i) => { if (i) out.br(); out.add(p, on); }); buf = ''; } };
  for (let i = 0; i < t.length; i++) {
    const c = t[i], rest = t.slice(i); let m;
    if (c === '\\' && ESC.test(t[i + 1] || '')) { flush(); out.add(t[++i], on); continue; }
    if (c === '`' && (m = rest.match(/^(`+)([\s\S]*?[^`])\1(?!`)/))) { flush(); out.add(m[2].replace(/^ (.*\S.*) $/, '$1').replace(/\u0001/g, ' '), [...on, 'code']); i += m[0].length - 1; continue; }
    if (c === '[' && (m = rest.match(/^\[\^([^\]\s]+)\]/)) && ctx.notes.has(m[1])) { flush(); const n = ctx.notes.get(m[1]); n.used = true; n.key ||= String(++ctx.count); out.call(n.key, n); i += m[0].length - 1; continue; }
    if (c === '!' && (m = rest.match(/^!\[((?:[^\]\\]|\\.)*)\](?:\(\s*<?([^)\s>]*)>?(?:\s+["'][^)]*)?\)|\[([^\]]*)\])/))) { flush(); late.push(gone('A picture outside this file', m[1] || m[2])); i += m[0].length - 1; continue; }
    if (c === '[' && (m = rest.match(/^\[((?:[^[\]\\]|\\.|\[[^\]]*\])*)\](?:\(\s*<?((?:[^()\s>]|\([^()\s]*\))*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)|\[([^\]]*)\])?/)) && m[1]) {
      const to = m[2] ?? (ctx.refs.get((m[3] || m[1]).toLowerCase())); if (to !== undefined) { flush(); words(m[1], out, ctx, /^(https?|mailto):/i.test(to) ? [...on, { t: 'a', to }] : on, late); i += m[0].length - 1; continue; }
    }
    if (c === '<' && (m = rest.match(/^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i))) { flush(); out.add(m[1], [...on, { t: 'a', to: m[1] }]); i += m[0].length - 1; continue; }
    if (c === '<' && (m = rest.match(/^<br\s*\/?>/i))) { flush(); out.br(); i += m[0].length - 1; continue; }
    if (c === '<' && (m = rest.match(/^<(sup|sub|b|i|strong|em|code)>([^<]*)<\/\1>/i))) { flush(); out.add(decode(m[2]), [...on, { strong: 'b', em: 'i' }[m[1].toLowerCase()] || m[1].toLowerCase()]); i += m[0].length - 1; continue; }
    if (c === '<' && (m = rest.match(/^<!--[\s\S]*?-->/))) { flush(); i += m[0].length - 1; continue; }
    if (/^https?:\/\//.test(rest) && !/\w/.test(t[i - 1] || '')) { flush(); let u = rest.match(/^[^\s<\u0001]+/)[0].replace(/[.,;:!?'"*_~]+$/, ''); if (u.endsWith(')') && !u.includes('(')) u = u.slice(0, -1); out.add(u, [...on, { t: 'a', to: u }]); i += u.length - 1; continue; }
    if ('*_~'.includes(c)) {
      const n = rest.match(/^(\*+|_+|~+)/)[0].length, k = c === '~' ? 2 : Math.min(n, 3), sign = c.repeat(k), end = n >= k && !/\s/.test(t[i + n] || ' ') && !(c === '_' && /[\p{L}\p{N}]/u.test(t[i - 1] || '')) ? closing(t, i + k, sign) : -1;
      if (end > 0) { flush(); words(t.slice(i + k, end), out, ctx, [...on, ...(c === '~' ? ['s'] : k === 3 ? ['b', 'i'] : k === 2 ? ['b'] : ['i'])], late); i = end + k - 1; continue; }
      buf += c.repeat(n); i += n - 1; continue;
    }
    buf += c;
  }
  flush();
}
// Where the emphasis ends: the same signs, right after a word, not inside code.
function closing(t, from, sign) {
  for (let j = from; j < t.length; j++) {
    if (t[j] === '\\') { j++; continue; } if (t[j] === '`') { const m = t.slice(j).match(/^(`+)[\s\S]*?[^`]\1(?!`)/); if (m) { j += m[0].length - 1; continue; } }
    if (t[j] !== sign[0]) continue; let n = 0; while (t[j + n] === sign[0]) n++;
    if (/\s/.test(t[j - 1])) { j += n - 1; continue; }
    if (n === sign.length || n > sign.length && n === 3) { if (sign[0] !== '_' || !/[\p{L}\p{N}]/u.test(t[j + n] || '')) return j + n - sign.length; }
    // Another pair opens and closes inside: step over it.
    if (n !== sign.length) { const e = closing(t, j + n, sign[0].repeat(n)); if (e > 0) { j = e + n - 1; continue; } } j += n - 1;
  }
  return -1;
}
