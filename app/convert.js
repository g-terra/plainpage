// Rebuild reading order, paragraphs, headings and pictures from positioned text.
// Pure function: pages -> { title, blocks, sections, refs }. No DOM, so it can be tested in Node.

const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const KNOWN = /^(abstract|resumo|introduction|background|related work|methods?|materials and methods|results|discussion|conclusions?|limitations|acknowledge?ments?|references|bibliography|appendix.*|notes|summary|contents)\.?$/i;
const NUMBERED = /^((?:\d{1,2}|[A-Z])(?:\.\d{1,2}){0,3})\.?\s+(?=\p{Lu})/u;
const FIGCAP = /^(fig(?:ure|ura)?\.?\s*\d+|scheme\s+\d+|chart\s+\d+)/i;
const TABCAP = /^(tab(?:le|ela)\.?\s*(?:\d+|[IVX]+))\b/i;
const CAPTION_TEXT = /^(?:fig(?:ure|ura)?|tab(?:le|ela)|scheme|chart)\.?\s*(?:\d+|[IVX]+)\s*(?:[.:|–—-]|\(?cont(?:inued|['’]?d|\.)|$)/i;
const LABEL = /^(?:fig(?:ure|ura)?|tab(?:le|ela)|scheme|chart)\.?\s*(?:\d+|[IVX]+)(?=[\s.:|–—-]|$)/i;
const REFHEAD = /^(references|bibliography|works cited|literature cited|referências)\.?$/i;
const NAMED = /^\p{Lu}[\p{L}'’-]+,.*\b(?:19|20)\d{2}/u; // "Smith, J. (2010)" opens an entry in a list of references
const YEAR = /\b(?:19|20)\d{2}\b/;
const BULLET = /^([•◦▪‣·*–−-]|\(?(?:[a-z]|\d{1,2}|[ivx]{1,5})[.)])\s+/;
const ROMAN = /^[ivxl]+$/i;
// Publisher badges and site names printed around the title.
const BADGE = /^(open( access)?|check for updates|(www\.)[\w.-]+(\/\S*)?)$/i;
const PLACE = /\b(universi\w+|department|departamento|school|faculty|institut\w*|laborator\w+|college|hospital|cent(?:re|er)|academy)\b/i, PLACES = new RegExp(PLACE, 'gi');

function bodySize(pages) {
  // Pages that lie on their side among upright ones hold wide tables, whose small print says nothing about the article.
  const h = new Map(), lying = p => p.width > p.height, some = pages.filter(p => !lying(p));
  for (const p of some.length >= pages.length / 2 ? some : pages) for (const i of p.items) if (!i.mono) {
    const k = Math.round(i.size * 5) / 5; h.set(k, (h.get(k) || 0) + i.str.length);
  }
  return [...h].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
}

// What the layout pass saw (layout.js). It only says where a table, picture or equation stands, never what it says, and it can
// be wrong or missing. So it supports the rules below: it may claim loose pieces of text for a picture, never whole lines of prose.
const partsOf = (p, kinds, least = 0.5) => (p.parts || []).filter(q => kinds.includes(q.kind) && q.score >= least);
const holds = (q, l, slack = 12) => { const x = (l.x + l.x2) / 2, y = l.y - l.size * 0.35; return x > q.x && x < q.x2 && y > q.y && y < q.y2 && l.x > q.x - slack && l.x2 < q.x2 + slack; };
const shared = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y, b.y));
const area = a => (a.x2 - a.x) * (a.y2 - a.y);

// Publishers print notes about the article (how to cite it, dates, licence) in small type in the left margin of the first pages.
// Read along with the text they would cut into every line. Rows of a wide table also start there, but they go on to the right.
function takeMargin(p, no, body) {
  if (no > 2) return [];
  const starts = new Map(); for (const i of p.items) if (Math.abs(i.size - body) < body * 0.06) { const k = Math.round(i.x / 3); starts.set(k, (starts.get(k) || 0) + 1); }
  const left = Math.min(...[...starts].filter(([, n]) => n >= 5).map(([k]) => k * 3)); if (!(left > p.width * 0.2 && left < p.width * 0.5)) return [];
  const small = i => i.size < body * 0.9, inside = i => small(i) && i.x + i.w < left - 4 && i.y > p.height * 0.1 && i.y < p.height * 0.915;
  const side = p.items.filter(i => inside(i) && !p.items.some(o => small(o) && o.x + o.w >= left - 4 && Math.abs(o.y - i.y) < 1.5));
  return new Set(side.map(i => Math.round(i.y))).size >= 5 ? side : [];
}

// Find a vertical white strip near the middle that most rows respect.
// With `strict` only text of the body size counts, so a wide table or picture with small print cannot hide the columns.
function findGutter(page, body, strict) {
  const its = page.items.filter(i => i.w > body && (strict ? Math.abs(i.size - body) < body * 0.06 : i.size > body * 0.7));
  if (its.length < (strict ? 8 : 12)) return null;
  const total = its.reduce((s, i) => s + i.w, 0);
  let best = null;
  for (let x = page.width * 0.36; x <= page.width * 0.64; x += 2) {
    let cross = 0, left = 0, right = 0;
    for (const i of its) {
      if (i.x < x - 3 && i.x + i.w > x + 3) cross += i.w;
      else if (i.x + i.w <= x + 3) left += i.w; else right += i.w;
    }
    const score = cross / total;
    if (left > total * 0.12 && right > total * 0.12 && (!best || score < best.score - 0.001)) best = { x, score, n: 1, sum: x, to: x };
    else if (best && Math.abs(score - best.score) <= 0.001 && x - best.to < 7) { best.n++; best.sum += x; best.to = x; } // one strip, not a second one after hanging numbers
  }
  if (!best || best.score > 0.35) return null;
  const x = best.sum / best.n;
  // Columns have many rows starting at a shared left edge just right of the strip.
  const starts = its.filter(i => i.x > x - 3 && i.x < x + page.width * 0.06).length;
  return starts >= 6 || (strict && starts >= 3 && best.score < 0.1) ? x : null;
}

// Join pieces that share a baseline into lines; small raised pieces become superscripts.
function makeLines(page, gutter, body, pageNo) {
  const rows = [];
  for (const it of [...page.items].sort((a, b) => b.size - a.size || a.y - b.y)) {
    const near = r => r.items.some(o => it.x < o.x + o.w + r.size && it.x + it.w > o.x - r.size);
    const fits = rows.filter(r => (Math.abs(r.y - it.y) < 1.5 ||
      (it.size < r.size * 0.92 && it.y > r.y - r.size * 0.65 && it.y < r.y + r.size * 0.35 &&
        r.items.some(o => it.x < o.x + o.w + r.size * 0.8 && it.x + it.w > o.x - r.size * (/^\p{L}{2}/u.test(it.str) ? 0.2 : 0.8)))));
    const row = fits.find(near) || fits.find(r => Math.abs(r.y - it.y) < 1.5);
    if (row) row.items.push(it); else rows.push({ y: it.y, size: it.size, items: [it] });
  }
  const lines = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    let cur = [];
    const flush = () => { if (cur.length) lines.push(lineOf(cur, row, pageNo)); cur = []; };
    for (const it of row.items) {
      const p = cur[cur.length - 1];
      if (p) {
        const end = p.x + p.w, gap = it.x - end;
        if (gutter && end <= gutter + 4 && it.x >= gutter - 4 && gap > row.size * 0.6) flush();
      }
      cur.push(it);
    }
    flush();
  }
  return lines;
}

// Some PDFs place web addresses one letter at a time, with false spaces between them. Find those runs of letters.
function letterRuns(items) {
  const runs = [], one = i => i.str.trim().length === 1;
  for (let i = 0; i < items.length; i++) {
    if (!one(items[i])) continue;
    let j = i; while (items[j + 1] && one(items[j + 1]) && items[j + 1].x - items[j].x - items[j].w < items[j].size * 0.12) j++;
    const text = items.slice(i, j + 1).map(o => o.str.trim()).join('');
    runs.push({ i, j, text, url: j - i > 5 && /^(https?:\/\/|www\.)/i.test(text) }); i = j;
  }
  return runs;
}

function lineOf(items, row, page) {
  // Measure this fragment on its own: the row may also hold text from the other column.
  const by = new Map(); for (const i of items) by.set(i.size, (by.get(i.size) || 0) + i.str.length);
  row = { y: row.y, size: [...by].sort((a, b) => b[1] - a[1])[0][0] };
  let text = '', cells = 1; const marks = [];
  const main = items.filter(i => i.size > row.size * 0.85);
  const base = median(main.map(i => i.y)) || row.y;
  const runs = letterRuns(items), urls = runs.filter(r => r.url), first = runs[0]?.i === 0 && !runs[0].url ? runs[0] : null;
  let prev = null, lead = null;
  for (const [n, it] of items.entries()) {
    let s = urls.some(r => n >= r.i && n <= r.j) ? it.str.trim() : it.str;
    if (prev) {
      const gap = it.x - (prev.x + prev.w);
      if (gap > row.size * 1.4) cells++;
      const stop = /\p{Ll}[.!?]$/u.test(text) && /^\p{Lu}\p{Ll}/u.test(s) && gap > row.size * 0.06;
      if ((gap > row.size * 0.14 || stop) && !/\s$/.test(text) && !/^\s/.test(s)) text += ' ';
    } else s = s.trimStart();
    const start = text.length; text += s;
    const small = it.size < row.size * 0.92;
    const add = t => { const l = marks[marks.length - 1]; const q = marks.findLast(m => m.t === t);
      if (q && text.slice(q.e, start).trim() === '') q.e = text.length; else marks.push({ s: start, e: text.length, t }); };
    if (small && it.y < base - row.size * 0.15) { add('sup'); if (it.link) add('link'); } else if (small && it.y > base + 1) add('sub');
    if (it.italic) add('i'); if (it.bold) add('b');
    if (first && n === first.j) lead = { raw: text.length, text: first.text, all: n === items.length - 1 };
    prev = it;
  }
  const len = items.reduce((s, i) => s + i.str.length, 0) || 1;
  const share = k => items.reduce((s, i) => s + (i[k] ? i.str.length : 0), 0) / len;
  const x = items[0].x, x2 = Math.max(...items.map(i => i.x + i.w));
  const end = text.trimEnd().length;
  return { page, lead, tail: urls.some(r => r.j === items.length - 1), y: base, high: Math.min(...items.map(i => i.y - i.size)), low: Math.max(...items.map(i => i.y + i.size * 0.3)), x, x2, w: x2 - x, size: row.size, text: text.slice(0, end), cells,
    marks: marks.map(m => ({ ...m, e: Math.min(m.e, end) })).filter(m => m.e > m.s),
    bold: share('bold') > 0.8, italic: share('italic') > 0.8, mono: share('mono') > 0.8,
    math: share('math') > 0.25 || (text.match(/[=∑∫√∂≤≥≈∈×±]|[\u{1D400}-\u{1D7FF}]/gu) || []).length / len > 0.12 };
}

// Which lines open a caption. "Fig. 1. Title" says so itself. "Table 1 Title", without a full stop, looks like a sentence
// about the table, so it needs a bold label or small print. A line in the middle of a paragraph is never a caption.
function markCaptions(p, body) {
  for (const l of p.lines) {
    const m = l.text.match(LABEL); l.cap = false; if (!m) continue;
    const bold = l.marks.some(k => k.t === 'b' && k.s === 0 && k.e >= m[0].length), rest = l.text.slice(m[0].length).trim();
    const plain = CAPTION_TEXT.test(l.text) && (l.size < body * 0.97 || l.bold || /^\S+\s*\S+?\s*[.:|–—]/.test(l.text));
    if (!plain && !bold && !(l.size < body * 0.95 && /^\p{Lu}/u.test(rest))) continue;
    const col = p.cols[l.col], midway = !bold && Math.abs(l.size - body) < body * 0.06 && p.lines.some(o => o !== l && o.col === l.col && l.y - o.y > 1 && l.y - o.y < body * 1.7 &&
      Math.abs(o.size - l.size) < 0.3 && o.w > (col?.w || p.width * 0.8) * 0.7 && !/[.!?:]['”"’)\]]*$/.test(o.text));
    l.cap = !midway;
  }
}

// Running headers/footers: text in the page margins that repeats, or a bare page number.
function dropFurniture(pages, body) {
  const norm = t => t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  const edge = (l, p) => l.y < p.height * 0.1 || l.y > p.height * 0.915;
  const count = new Map();
  for (const p of pages) for (const k of new Set(p.lines.filter(l => edge(l, p)).map(l => norm(l.text)))) count.set(k, (count.get(k) || 0) + 1);
  const removed = [];
  for (const p of pages) p.lines = p.lines.filter(l => {
    // Printed contents pages (dotted leaders) are replaced by the reader's own contents list.
    if (/(\.\s?){6,}\s*[\divxl]*$/i.test(l.text)) { removed.push({ page: p.no, text: l.text, toc: true }); return false; }
    if (p.no === 1 && l.y < p.height * 0.4 && BADGE.test(l.text.trim())) { removed.push({ page: 1, text: l.text }); return false; }
    if (!edge(l, p) || CAPTION_TEXT.test(l.text)) return true; // "Table 2" at the top of a page is a label, not a header
    // A small line standing alone at the very top of a later page is a running title even if seen once.
    const alone = p.no > 1 && l.y < p.height * 0.1 && l.size < body * 0.92 && !p.lines.some(o => o !== l && Math.abs(o.y - l.y) > 2 && Math.abs(o.y - l.y) < body * 2);
    const n = norm(l.text);
    const bare = /^[-–—\s]*(page |chapter #:? ?)?(#|[ivxl]+)( of #| \/ #)?[-–—\s]*$/.test(n);
    // Repeated only counts as furniture when it contains more than body-like prose.
    const gone = bare || alone || count.get(n) >= 2 || /^(chapter|appendix) .*#$/.test(n) || (/\s#$/.test(n) && (count.get(n) || 0) >= 2);
    if (gone) removed.push({ page: p.no, text: l.text }); return !gone;
  });
  return removed;
}

function orderLines(p) {
  const byY = [...p.lines].sort((a, b) => a.y - b.y || a.x - b.x);
  if (!p.gutter) { byY.forEach(l => (l.col = 0)); return byY; }
  const out = []; let L = [], R = [];
  const flush = () => { out.push(...L, ...R); L = []; R = []; };
  for (const l of byY) {
    if (l.x < p.gutter - 4 && l.x2 > p.gutter + 4) { flush(); l.col = 0; l.full = true; out.push(l); }
    else if (l.x2 <= p.gutter + 6) { l.col = 1; L.push(l); }
    else { l.col = 2; R.push(l); }
  }
  flush();
  return out;
}

export function convert(rawPages) {
  const body = bodySize(rawPages), chars = rawPages.reduce((s, p) => s + p.items.reduce((a, i) => a + i.str.length, 0), 0);
  const margins = rawPages.map((p, n) => takeMargin(p, n + 1, body));
  rawPages = rawPages.map((p, n) => margins[n].length ? { ...p, items: p.items.filter(i => !margins[n].includes(i)) } : p);
  // A page can look like one column because a wide table or picture fills it. Look again if other pages have two.
  // In a long article where hardly any page has two, the ones that seem to are wide tables.
  let first = rawPages.map(p => findGutter(p, body)); if (rawPages.length > 7 && first.filter(Boolean).length < rawPages.length * 0.2) first = first.map(() => null);
  const found = first.filter(Boolean), usual = found.length >= Math.max(2, rawPages.length * 0.25) ? median(found) : null;
  const pages = rawPages.map((p, n) => {
    let gutter = first[n];
    if (!gutter && usual) for (const size of new Set([body, bodySize([p])])) { const g = findGutter(p, size, true); if (g && Math.abs(g - usual) < p.width * 0.06) { gutter = g; break; } }
    return { ...p, no: n + 1, gutter, lines: makeLines(p, gutter, body, n + 1) };
  });
  if (chars < rawPages.length * 40) return { scanned: true, title: '', blocks: [], sections: [], refs: [] };
  const furniture = dropFurniture(pages, body);

  const vocab = new Set(), whole = new Set();

  const blocks = [], notes = [], places = [];
  let cur = null, title = '';
  const close = () => { if (cur) { blocks.push(cur); cur = null; } };
  const box = l => ({ page: l.page, x: l.x, y: l.y - l.size, x2: l.x2, y2: l.y + l.size * 0.3 });
  const grow = (b, l) => {
    const n = box(l), last = b.boxes[b.boxes.length - 1];
    if (last && last.page === n.page && n.y >= last.y - 2 && n.x < last.x2 && n.x2 > last.x) { last.x = Math.min(last.x, n.x); last.x2 = Math.max(last.x2, n.x2); last.y2 = Math.max(last.y2, n.y2); }
    else b.boxes.push(n);
  };
  const start = (type, l, extra = {}) => { close(); cur = { type, page: l.page, text: l.text, marks: l.marks.map(m => ({ ...m })), boxes: [box(l)], last: l, first: l, ...extra }; };
  const append = l => {
    let t = cur.text, add = l.text, sep = ' ';
    if (cur.last.tail && l.lead) {   // a letter-by-letter address running on from the line above
      const cutBy = l.lead.raw - l.lead.text.length;
      add = l.lead.text + l.text.slice(l.lead.raw);
      l = { ...l, text: add, lead: null, tail: l.lead.all, marks: l.marks.map(k => ({ ...k, s: Math.max(0, k.s - cutBy), e: Math.max(0, k.e - cutBy) })).filter(k => k.e > k.s) }; sep = '';
    }
    const m = t.match(/([\p{L}]+(?:-[\p{L}]+)*)[-\u00ad‐]$/u), n = add.match(/^[\p{L}]+/u);
    if (cur.type === 'code') sep = '\n';
    else if (sep && m && n) {
      const joined = (m[1] + n[0]).toLowerCase(), hyph = (m[1] + '-' + n[0]).toLowerCase();
      const [h, k] = [m[1].split('-').at(-1), n[0]].map(w => w.toLowerCase());
      const two = !vocab.has(joined) && (/^(small|large|rank|self|well)$/.test(h) && k.length > 2 && !/^ish/.test(k) || (ROMAN.test(h) && ROMAN.test(k)) || (h.length > 3 && k.length > 2 && whole.has(h) && whole.has(k) && !/^(under|over|inter|super|trans|counter|through|with|some|every|there|where|fore|after)$/.test(h)));
      const keep = !/\u00ad$/.test(t) && (two || (/^\p{Lu}/u.test(n[0]) && !(/^\p{Lu}{2,}$/u.test(m[1]) && /^\p{Lu}{2,}$/u.test(n[0]))) || (vocab.has(hyph) && !vocab.has(joined)));
      if (!keep) t = t.slice(0, -1); sep = '';
    } else if (/[–—/]$/.test(t)) sep = '';
    if (t.length < cur.text.length) cur.marks.forEach(k => { k.e = Math.min(k.e, t.length); });
    const off = t.length + sep.length;
    cur.text = t + sep + add;
    for (const k of l.marks) {
      const prev = cur.marks.findLast(q => q.t === k.t);
      if (prev && k.s === 0 && prev.e >= t.length && k.t !== 'sup' && k.t !== 'link') prev.e = k.e + off; else cur.marks.push({ s: k.s + off, e: k.e + off, t: k.t });
    }
    grow(cur, l); cur.last = l;
  };

  const all = [];
  for (const p of pages) {
    p.ordered = orderLines(p);
    const cols = {};
    for (const c of [0, 1, 2]) {
      const ls = p.ordered.filter(l => l.col === c && Math.abs(l.size - body) < body * 0.08 && !l.mono);
      if (ls.length) {
        const lefts = new Map(); for (const l of ls) { const k = Math.round(l.x / 2) * 2; lefts.set(k, (lefts.get(k) || 0) + 1); }
        cols[c] = { left: [...lefts].sort((a, b) => b[1] - a[1])[0][0], right: [...ls].map(l => l.x2).sort((a, b) => a - b)[Math.floor(ls.length * 0.85)] };
        cols[c].w = cols[c].right - cols[c].left;
      }
    }
    p.cols = cols; markCaptions(p, body);
    const gaps = []; for (let i = 1; i < p.ordered.length; i++) { const a = p.ordered[i - 1], b = p.ordered[i]; if (a.col === b.col && Math.abs(a.size - b.size) < 0.6 && b.y - a.y < body * 2) gaps.push(b.y - a.y); }
    p.pitch = gaps.length > 3 ? median(gaps) : body * 1.2;
    all.push(p);
  }

  // Words used in the whole document decide whether a line-end hyphen is real. `whole` leaves out halves of split words.
  for (const p of pages) { let split = false; for (const l of p.ordered) {
    const words = l.text.toLowerCase().match(/[\p{L}]+(?:-[\p{L}]+)*/gu) || [], cut = /\p{L}[-\u00ad‐]$/u.test(l.text);
    words.forEach((w, i) => { vocab.add(w); if (!(i === 0 && split) && !(i === words.length - 1 && cut)) whole.add(w); }); split = cut;
  } }

  margins.forEach((items, n) => {
    if (!items.length) return;
    let q = null; for (const l of makeLines({ ...rawPages[n], items }, null, body, n + 1).sort((a, b) => a.y - b.y || a.x - b.x)) {
      if (q && l.y - q.y < q.size * 1.9 && Math.abs(l.size - q.size) < 0.6) append(l); else { if (cur) notes.push(cur); cur = null; start('note', l, { side: true }); } q = l;
    }
    notes.push(cur); cur = null;
  });

  let inRefs = false, headSizes = new Set();
  // A front-page title is the largest text in the top half of page one.
  // The name of the journal can be larger, but it is short and stands above.
  const p1 = pages[0], high = p1.ordered.filter(l => l.y < p1.height * 0.5 && l.text.length > 3), words = l => l.text.trim().split(/\s+/).length;
  const top = high.filter(l => words(l) > 2 || l.y > p1.height * 0.15 || !high.some(o => o.y > l.y && o.size > body * 1.3 && words(o) > 3));
  const maxSize = Math.max(0, ...top.map(l => l.size));
  const titleLines = maxSize > body * 1.12 ? top.filter(l => l.size > maxSize * 0.96).slice(0, 4) : [];

  const helpers = p => {
    // A column that holds only a table has no lines of prose to measure it by.
    const half = { left: p.width * 0.08, right: p.gutter - 4 }, other = { left: p.gutter + 4, right: p.width * 0.92 };
    const colOf = l => p.cols[l.col] || (p.gutter && l.col ? { ...(l.col === 1 ? half : other), w: p.width * 0.4 } : { left: p.width * 0.1, right: p.width * 0.9, w: p.width * 0.8 });
    const isProse = l => !l.mono && l.cells < 3 && l.size > body * 0.93 && l.size < body * 1.1 && l.w > colOf(l).w * 0.7;
    const isHead = (l, prev) => {
      if (l.mono || l.math || l.text.length > 130 || !/\p{L}{2}/u.test(l.text) || l.cap || CAPTION_TEXT.test(l.text)) return 0;
      const num = l.text.match(NUMBERED), big = l.size > body * 1.12, col = colOf(l);
      const short = l.w < col.w * 0.92, ends = /[.,;:]$/.test(l.text) && !KNOWN.test(l.text);
      if (p.no === 1 && l.marks.filter(m => m.t === 'sup').length > 1) return 0; // the authors' names
      const under = cur?.type === 'heading' && l.bold && Math.abs(cur.last.size - l.size) > 0.5;
      const gapAbove = under || !prev || prev.col !== l.col || l.y - prev.y > p.pitch * 1.25;
      const styled = big || l.bold || (l.italic && short) || (/^[\p{Lu}\d\s.,:&-]+$/u.test(l.text) && l.text.length > 5 && short);
      if (KNOWN.test(l.text) && (styled || gapAbove)) return 1;
      if (inRefs && !big && !l.bold) return 0;
      if (num && short && !ends && (styled || (gapAbove && l.w < col.w * 0.75))) return Math.min(3, num[1].split('.').length);
      if (!styled || ends || !gapAbove) return 0;
      if (big) { headSizes.add(Math.round(l.size)); return l.size > body * 1.35 ? 1 : 2; }
      return short && (l.bold || l.italic) && l.x < col.left + body * 3 && l.text.split(' ').length < 14 ? 3 : 0;
    };

    return { colOf, isProse, isHead };
  };

  // Every line of a caption, and whether it belongs to a picture as wide as both columns. The first line may be short.
  const captionOf = (l, p, isProse) => {
    const cap = [l], g = p.gutter, beside = n => p.lines.some(o => o.col && o.col !== l.col && Math.abs(o.y - n.y) < n.size && isProse(o));
    let wide = !!l.full;
    for (const n of p.lines.filter(n => n.y > l.y + 1).sort((a, b) => a.y - b.y || a.x - b.x)) {
      const q = cap[cap.length - 1], bare = cap.length === 1 && l.text.replace(LABEL, '').trim() === '';
      if (n.y - q.y > Math.max(q.size, bare ? n.size : 0) * 1.85) break;
      const joins = n.col === l.col || (wide && n.col === 1) || (n.full && l.col === 1 && !beside(l));
      if (!joins) { if (wide) break; continue; }
      const like = bare ? n.size >= l.size - 0.7 && n.size < body * 1.05 : Math.abs(n.size - q.size) <= 0.7;
      if (n.cap || n.cells > 2 || !like || (q.w < Math.max(...cap.map(c => c.w)) * 0.75 && /\.$/.test(q.text) && cap.length > 1)) break;
      // A line drawn under a title ends it: what follows is the table.
      if ((p.art || []).some(a => a.y2 - a.y < 2 && a.x2 - a.x > 40 && a.x < q.x2 && a.x2 > q.x && a.y > q.y + q.size * 0.3 && a.y2 < n.y - n.size * 0.5)) break;
      if (n.full) wide = true; cap.push(n);
    }
    // Small print under a wide picture can itself be set in two columns: the caption goes on at the top of the right one.
    if (g && !wide && l.col === 1 && l.size < body * 0.95 && !/[.!?]$/.test(cap.at(-1).text)) {
      const rest = p.lines.filter(n => n.col === 2 && n.y > l.y - 1.5 && Math.abs(n.size - l.size) < 0.4).sort((a, b) => a.y - b.y), upto = rest.findIndex((n, i) => n.cap || (i && n.y - rest[i - 1].y > n.size * 1.85));
      if (rest.length && Math.abs(rest[0].y - l.y) < 1.5 && !rest[0].cap) { cap.push(...rest.slice(0, upto < 0 ? rest.length : upto)); wide = true; }
    }
    if (g && !wide && !cap.some(beside)) {
      const end = cap[cap.length - 1], over = a => a.x < g - p.width * 0.08 && a.x2 > g + p.width * 0.08;
      // Rows that go on at the same height in the other column, which has no caption of its own there.
      const rows = p.lines.filter(n => n.col === l.col && n.y > end.y && n.y < end.y + body * 8 && !isProse(n) && p.lines.some(o => o.col && o.col !== l.col && Math.abs(o.y - n.y) < 1 && !isProse(o))).length;
      // The rows beside it may belong to another table, which starts higher up in the other column.
      const twin = p.lines.some(o => o.cap && o.col && o.col !== l.col && (Math.abs(o.y - l.y) < body * 4 || (o.y < l.y && TABCAP.test(o.text) && !p.lines.some(n => n.col === o.col && n.y > o.y && n.y < l.y && isProse(n)))));
      wide = !p.lines.some(isProse) || (TABCAP.test(l.text)
        ? !twin && (rows > 1 || (p.art || []).some(a => over(a) && a.y > end.y && a.y < end.y + end.size * 2.5) || p.lines.some(n => n.full && n.y > end.y && n.y < end.y + end.size * 4 && !isProse(n)))
        : (p.art || []).some(a => over(a) && (a.y2 < l.y && a.y2 > l.y - l.size * 6 && a.y2 - a.y > body * 3)));
    }
    return { cap, wide };
  };

  // Pictures: find captions first and claim the area they describe. `lost` are figure captions with no picture near them.
  const regionsOf = (p, used) => {
    const { colOf, isProse, isHead } = helpers(p), regions = [], lost = [];
    if (inRefs) return { regions, lost };
    for (const l of p.ordered) {
      if (used.has(l) || !l.cap) continue;
      const { cap, wide } = captionOf(l, p, isProse);
      const same = p.lines.filter(n => wide || n.col === l.col || n.full).sort((a, b) => a.y - b.y).filter(n => !cap.includes(n));
      const col = wide ? { left: Math.min(...p.lines.map(n => n.x)), right: Math.max(...p.lines.map(n => n.x2)) } : colOf(l);
      const lastCap = cap[cap.length - 1], stop = n => isProse(n) || (n.full && !wide) || (n.cells === 1 && n.size > body * 0.95 && isHead(n, null)) || used.has(n) || n.cap;
      let above = same.filter(n => n.y < l.y - 1).reverse().find(stop); const below = same.find(n => n.y > lastCap.y + 1 && stop(n));
      // The short last line of a paragraph belongs to the paragraph, not to the picture under it.
      for (let n = above; n && isProse(n);) { above = n; n = same.find(o => o.y > above.y + 1 && o.y < l.y - 1 && o.y - above.y < above.size * 1.6 && Math.abs(o.size - above.size) < 0.3 && o.cells === 1 && Math.abs(o.x - above.x) < body * 2.5); if (n && !isProse(n)) { above = n; break; } }
      const roomUp = [above ? above.y + above.size * 0.4 : Math.min(p.height * 0.07, l.y - l.size), l.y - l.size * 1.1];
      const roomDown = [lastCap.y + lastCap.size * 0.45, below ? below.y - below.size * 1.1 : null];
      if (roomDown[1] === null) { const rest = same.filter(n => n.y > lastCap.y + 1); roomDown[1] = rest.length ? rest[rest.length - 1].y + 6 : roomDown[0]; }
      const isTab = TABCAP.test(l.text), hUp = roomUp[1] - roomUp[0], hDown = roomDown[1] - roomDown[0];
      const pick = isTab ? (hDown > body * 2 ? roomDown : roomUp) : (hUp > body * 3 ? roomUp : roomDown);
      // A table straight above a figure ends at the white space between them.
      if (isTab && pick === roomDown && below?.cap && FIGCAP.test(below.text)) {
        const ys = [lastCap.y, ...same.filter(n => n.y > pick[0] && n.y < pick[1]).map(n => n.y), pick[1]], k = ys.findIndex((y, i) => i > 1 && y - ys[i - 1] > body * 4);
        if (k > 0) pick[1] = ys[k - 1] + 6;
      }
      if (pick[1] - pick[0] < body * 1.5) { if (!isTab) lost.push({ at: l, cap }); continue; }
      const inside = same.filter(n => n.y > pick[0] && n.y < pick[1] + 1);
      inside.forEach(n => used.add(n)); cap.forEach(n => used.add(n));
      // Pictures may be wider than the text around them. Stay inside the column when there are two.
      const art = (p.art || []).filter(a => { const m = (a.y + a.y2) / 2; return m > pick[0] && m < pick[1] && (!p.gutter || wide || (l.col === 1 ? a.x2 < p.gutter + 6 : a.x > p.gutter - 6)); });
      if (!isTab && !inside.length && !art.length) lost.push({ at: l, cap }); // only white space, as far as we can see
      regions.push({ at: l, inside: inside.map(n => n.text).join('\n'), kind: isTab ? 'table' : 'figure', cap,
        crop: { page: p.no, x: Math.max(0, Math.min(col.left, ...inside.map(n => n.x), ...art.map(a => a.x)) - 5), x2: Math.min(p.width, Math.max(col.right, ...inside.map(n => n.x2), ...art.map(a => a.x2)) + 5), y: Math.max(0, above || pick !== roomUp ? pick[0] : Math.min(pick[0], ...art.map(a => a.y - 2))), y2: pick[1] } });
    }
    support(p, used, regions, { isProse, colOf });
    return { regions, lost };
  };

  // The layout pass fills what the rules left open: loose cells and labels around a known picture, a table that goes on without a
  // caption, and the pieces of an equation.
  const support = (p, used, regions, { isProse, colOf }) => {
    const free = q => p.ordered.filter(l => !used.has(l) && !l.cap && !titleLines.includes(l) && holds(q, l)), take = ls => ls.forEach(l => used.add(l));
    const cover = (q, ls) => ({ x: Math.max(0, Math.min(q.x, ...ls.map(l => l.x)) - 3), x2: Math.min(p.width, Math.max(q.x2, ...ls.map(l => l.x2)) + 3), y: Math.max(0, Math.min(q.y, ...ls.map(l => l.high))), y2: Math.min(p.height, Math.max(q.y2, ...ls.map(l => l.low))) });
    // Without a caption the pass must not be alone in seeing it: a list of references can look like a table. Real ones are drawn.
    const ruled = q => { const a = (p.art || []).filter(a => a.x2 > q.x && a.x < q.x2 && a.y2 > q.y - 6 && a.y < q.y2 + 6 && a.x2 - a.x + a.y2 - a.y > 8); return a.length > 1 && Math.max(...a.map(a => a.x2)) - Math.min(...a.map(a => a.x)) > (q.x2 - q.x) * 0.5; };
    // Wide alone is not prose: labels in a narrow column are, and so is an equation with its number at the end of the line.
    const plainWords = l => l.text.split(/\s+/).filter(t => /^[(“"‘]?\p{Lu}?\p{Ll}{2,}[.,:;)”"’]*$/u.test(t)).length, prose = l => isProse(l) && plainWords(l) > 3;
    for (const q of partsOf(p, ['table', 'picture']).sort((a, b) => b.score - a.score)) {
      const ls = free(q); if (!ls.length || ls.filter(prose).length > ls.length * 0.2) continue;
      const r = regions.filter(r => r.kind !== 'math').sort((a, b) => shared(b.crop, q) - shared(a.crop, q))[0];
      if (r && shared(r.crop, q) > Math.min(area(q), area(r.crop)) * 0.4) {
        const c = cover(q, ls), last = r.cap.at(-1), above = last && ls.every(l => l.y > last.y), below = last && ls.every(l => l.y < r.cap[0].y);
        if (above) c.y = Math.max(c.y, last.y + last.size * 0.45); else if (below) c.y2 = Math.min(c.y2, r.cap[0].y - r.cap[0].size * 1.1);
        r.crop = { page: p.no, x: Math.min(r.crop.x, c.x), x2: Math.max(r.crop.x2, c.x2), y: Math.min(r.crop.y, c.y), y2: Math.max(r.crop.y2, c.y2) };
        r.inside += '\n' + ls.map(l => l.text).join('\n'); take(ls);
      } else if (ls.length >= 6 && ruled(q) && !ls.some(l => REFHEAD.test(l.text)) && ls.filter(l => l.cells > 1 || l.w < colOf(l).w * 0.6).length > ls.length * 0.6) {
        regions.push({ at: ls[0], cap: [], kind: q.kind === 'table' || ls.filter(l => l.cells > 1).length > 2 ? 'table' : 'figure', inside: ls.map(l => l.text).join('\n'), crop: { page: p.no, ...cover(q, ls) } }); take(ls);
      }
    }
    // Equations. A fraction or a root falls apart into short pieces above and below each other. Start from what the pass or the
    // rules see as an equation, and add the pieces that touch it, up to the next line of prose or real words.
    const mid = l => l.y - l.size * 0.35, sentences = p.ordered.filter(prose);
    const piece = l => {
      if (used.has(l) || l.cap || l.bold || l.mono || prose(l) || titleLines.includes(l)) return false;
      if (/^(where|with|and|for|thus|hence)\b/i.test(l.text) || sentences.some(o => o.col === l.col && l.x < o.x2 && l.x2 > o.x && mid(l) > o.y - o.size && mid(l) < o.y + o.size * 0.45)) return false;
      const words = l.size < body * 0.85 ? 0 : l.text.split(/\s+/).filter(t => /^\p{Lu}?\p{Ll}{3,}[.,:;]?$/u.test(t) && !/(ffi){2}/.test(t)).length; // a long root sign reads as "ffiffiffi"
      return !words || (words < 3 && /[=¼~()|∣∑∫√▯+−{}[\]]/.test(l.text));
    };
    const loose = p.ordered.filter(piece), sums = [], sum = (ls, q) => { const r = cover(q || { x: 1e9, x2: 0, y: 1e9, y2: 0 }, ls); return { ls, col: ls[0].col, ...r }; };
    for (const q of partsOf(p, ['formula'], 0.4).sort((a, b) => a.y - b.y)) { const ls = loose.filter(l => !sums.some(s => s.ls.includes(l)) && holds(q, l)); if (ls.length && (q.score >= 0.5 || ls.some(l => l.math))) sums.push(sum(ls, q)); }
    for (const l of loose) if (l.math && (l.x > colOf(l).left + body || !plainWords(l)) && !sums.some(s => s.ls.includes(l))) sums.push(sum([l]));
    for (let again = true; again;) {
      again = false;
      for (const s of sums) for (const l of loose) if (s.ls.length && l.col === s.col && !s.ls.includes(l) && l.high < s.y2 + body * 0.3 && l.low > s.y - body * 0.3) {
        const o = sums.find(o => o.ls.includes(l)), more = o ? o.ls : [l]; Object.assign(s, sum([...s.ls, ...more], s)); if (o) o.ls = []; again = true;
      }
    }
    for (const s of sums) if (s.ls.length) {
      const group = p.ordered.filter(l => s.ls.includes(l)), col = colOf(group[0]), near = p.ordered.filter(l => l.col === s.col && !group.includes(l));
      // The bar and foot of a fraction reach further than its letters. Leave room, but not into the lines around it.
      const top = Math.max(s.y - body * 0.6, ...near.filter(l => l.y < s.y + body * 0.5).map(l => Math.min(s.y, l.low))), foot = Math.min(s.y2 + body * 0.6, ...near.filter(l => l.y - l.size > s.y2 - body * 0.5).map(l => Math.max(s.y2, l.high)));
      regions.push({ at: group[0], cap: [], kind: 'math', text: group.map(l => l.text).join(' '), crop: { page: p.no, x: Math.max(p.gutter && s.col === 2 ? p.gutter : 0, Math.min(col.left - 2, s.x)), x2: Math.min(p.gutter && s.col === 1 ? p.gutter : p.width, Math.max(col.right + 2, s.x2)), y: Math.max(0, top), y2: Math.min(p.height, foot) } }); take(group);
    }
  };

  // A picture that fills a page of its own, with its caption on the next page.
  const fullPage = p => {
    const { isProse } = helpers(p), art = p.art || [];
    if (!art.length || p.lines.some(l => l.cap || isProse(l))) return null;
    const r = { x: Math.min(...art.map(a => a.x)), x2: Math.max(...art.map(a => a.x2)), y: Math.min(...art.map(a => a.y)), y2: Math.max(...art.map(a => a.y2)) };
    if ((r.x2 - r.x) * (r.y2 - r.y) < p.width * p.height * 0.12) return null;
    const label = p.lines.filter(l => !/\b(caption|legend)\b.*\b(next|following|overleaf)\b/i.test(l.text));
    return { inside: p.lines.map(l => l.text).join('\n'), crop: { page: p.no, x: Math.max(0, Math.min(r.x, ...label.map(l => l.x)) - 5), x2: Math.min(p.width, Math.max(r.x2, ...label.map(l => l.x2)) + 5), y: Math.max(0, Math.min(r.y, ...label.map(l => l.y - l.size)) - 2), y2: Math.min(p.height, Math.max(r.y2, ...label.map(l => l.y)) + 5) } };
  };

  // Reference lists without numbers come in two shapes: the first line sticks out, or (less often) the first line is set in.
  // Tell them apart by where the lines stand that open with a name and hold a year.
  // Only an edge that lines share counts: a page number stands alone.
  const setIn = (l, p) => { const xs = p.lines.filter(n => n.col === l.col && Math.abs(n.size - l.size) < 0.5).map(n => n.x), left = Math.min(...xs.filter((x, i) => xs.some((y, j) => i !== j && Math.abs(x - y) < 1)), l.x); return l.x > left + 3 && l.x < left + body * 3; };
  let firstSetIn = null, refSize = 0, refNo = 0, resumed = false;
  const shapeOfRefs = (from, p) => {
    const lines = [...p.ordered.slice(p.ordered.indexOf(from)).map(l => [l, p]), ...all.slice(p.no).flatMap(q => q.ordered.map(l => [l, q]))].filter(([l]) => Math.abs(l.size - from.size) < 0.5 && NAMED.test(l.text));
    const inn = lines.filter(([l, q]) => setIn(l, q)).length; return inn >= 3 && inn > (lines.length - inn) * 2;
  };

  // Lists numbered "1 Smith J." without a full stop, and lists that no heading announces: only a run that counts up shows them.
  const counts = (lines, re) => { let n = 0, years = 0; const at = []; for (const l of lines) { const k = l.text.match(re); if (k && +k[1] === n + 1) { n++; at.push(l); } if (n && YEAR.test(l.text)) years++; } return { n, at, dated: years >= n * 0.6 }; };
  const textLines = all.flatMap(p => p.ordered), headed = textLines.some(l => REFHEAD.test(l.text.replace(NUMBERED, '')));
  let bareFrom = null;
  if (!headed) for (let i = textLines.length - 1; i >= 0; i--) if (/^\[1\]\s/.test(textLines[i].text)) { const run = counts(textLines.slice(i), /^\[(\d{1,3})\]\s/); if (run.n >= 8 && run.dated) bareFrom = textLines[i]; break; }
  let plain = null; // the lines that open an entry in a list numbered without a full stop

  let waiting = null;
  for (const p of all) {
    const used = new Set(), L = p.ordered, { colOf, isProse, isHead } = helpers(p);
    const { regions, lost } = regionsOf(p, used);
    if (waiting && lost.length) { const { at, cap } = lost[0]; cap.forEach(n => used.add(n)); const had = regions.findIndex(r => r.at === at); if (had >= 0) regions.splice(had, 1); regions.push({ at, cap, kind: 'figure', ...waiting }); }
    waiting = null;
    const next = all[p.no], alone = next && fullPage(p);
    if (alone && regionsOf(next, new Set()).lost.length) { waiting = alone; p.lines.forEach(l => used.add(l)); }

    let prev = null;
    for (let i = 0; i < L.length; i++) {
      const l = L[i], col = colOf(l);
      const reg = regions.find(r => r.at === l);
      if (reg) {
        if (reg.kind === 'math') { close(); blocks.push({ type: 'math', page: l.page, text: reg.text, marks: [], boxes: [box(l)], crop: reg.crop }); prev = l; continue; }
        const held = cur; cur = null;               // a picture may sit inside a running paragraph
        if (reg.cap.length) { start('caption', reg.cap[0]); reg.cap.slice(1).forEach(append); }
        const fig = cur || { page: l.page, text: '', marks: [], boxes: [] }; cur = null;
        fig.type = reg.kind; fig.crop = reg.crop; fig.inside = reg.inside; delete fig.last; delete fig.first;
        if (held && /[.!?:]['”"’)\]]*$/.test(held.text)) { blocks.push(held, fig); } else if (held) { cur = held; (cur.after ||= []).push(fig); } else blocks.push(fig);
        prev = null; continue;
      }
      if (used.has(l)) continue;

      if (titleLines.includes(l)) { if (cur?.type === 'title') append(l); else start('title', l); prev = l; continue; }

      // Footnotes: small text low in a column that opens with a marker.
      const small = l.size < body * 0.92;
      const isRaised = n => n.marks.some(m => m.t === 'sup' && m.s === 0 && m.e < 4), raised = isRaised(l);
      const isPlace = n => p.no === 1 && n.y > p.height * 0.5 && n.size < body * 0.98 && isRaised(n) && PLACE.test(n.text);
      if (isPlace(l)) {
        const held = cur; cur = null; start('para', l);
        while (L[i + 1] && L[i + 1].col === l.col && Math.abs(L[i + 1].size - l.size) < 0.3) append(L[++i]);
        places.push(cur); cur = held; continue;
      }
      if (small && !inRefs && (raised || l.y > p.height * 0.6) && (/^(\d{1,2}|[*†‡§¶])\s*\S/.test(l.text)) && !L.slice(i + 1).some(n => n.col === l.col && n.y > l.y && isProse(n) && n.size > body * 0.96)) {
        const held = cur; cur = null; start('note', l); used.add(l);
        for (let j = i + 1; j < L.length && L[j].col === l.col && L[j].size < body * 0.92; j++) {
          if (used.has(L[j])) continue;
          if (isPlace(L[j]) || KNOWN.test(L[j].text)) break; // the reference list can follow the authors' addresses
          if (isRaised(L[j]) || /^(\d{1,2}|[*†‡§¶])\s*\p{L}/u.test(L[j].text)) { notes.push(cur); cur = null; start('note', L[j]); } else append(L[j]);
          used.add(L[j]);
        }
        notes.push(cur); cur = held; continue;
      }

      if (l.mono) {
        const pad = ' '.repeat(Math.max(0, Math.round((l.x - (cur?.type === 'code' ? cur.first.x : l.x)) / (l.size * 0.6))));
        const m = { ...l, text: pad + l.text, marks: [] };
        if (cur?.type === 'code' && l.y - cur.last.y < p.pitch * 2.2 && l.page === cur.last.page) append(m); else start('code', m);
        prev = l; continue;
      }

      if (l === bareFrom) { close(); blocks.push({ type: 'heading', level: 1, text: 'References', page: l.page, marks: [], boxes: [], made: true, refs: true }); inRefs = true; }
      const lv = isHead(l, prev);
      if (lv) {
        if (cur?.type === 'heading' && cur.level === lv && cur.last.page === l.page && l.y - cur.last.y < l.size * 1.6 && !NUMBERED.test(l.text) && Math.abs(cur.last.size - l.size) < 0.5) append(l);
        else { start('heading', l, { level: lv }); inRefs = REFHEAD.test(l.text.replace(NUMBERED, '')); if (inRefs) cur.refs = true; }
        cur.marks = []; prev = l; continue;
      }

      // Displayed equation: indented, not prose, mostly symbols -> keep as a picture.
      if (l.math && l.w < col.w * 0.92 && l.x > col.left + body && !isProse(l) && !inRefs) {
        const b = box(l), lastFig = cur?.after?.at(-1) || (!cur && blocks.at(-1));
        if (lastFig?.type === 'math' && lastFig.page === l.page && b.y - lastFig.crop.y2 < body * 1.3) { lastFig.crop.y2 = Math.max(lastFig.crop.y2, b.y2 + 5); lastFig.text += ' ' + l.text; }
        else { close(); blocks.push({ type: 'math', page: l.page, text: l.text, marks: [], boxes: [b], crop: { page: l.page, x: Math.max(0, col.left - 2), x2: col.right + 2, y: b.y - 5, y2: b.y2 + 5 } }); }
        prev = l; continue;
      }

      // A publisher's note can stand in the middle of the list. The list goes on in the same small print.
      if (!inRefs && refSize && refSize < body * 0.95 && Math.abs(l.size - refSize) < 0.3 && NAMED.test(l.text)) { close(); inRefs = resumed = true; }
      if (inRefs) {
        refSize ||= l.size;
        const hang = cur?.type === 'ref' && l.x > cur.first.x + 3 && l.page === cur.first.page && l.col === cur.first.col;
        if (!plain) { const run = counts(textLines.slice(textLines.indexOf(l)), /^(\d{1,3})\s+\p{L}/u); plain = new Set(run.n >= 5 && run.at[0] === l ? run.at : []); }
        // "76. doi: 10.7126" at the start of a line is the end of "24:68-" above it, not entry 76.
        const no = +l.text.match(/^(\d{1,3})\.\s/)?.[1], jump = no > 1 && refNo && (no <= refNo || no > refNo + 5);
        const opens = (/^(\[\w{1,6}\]|\d{1,3}\.)\s/.test(l.text) && !jump) || plain.has(l); if (opens && no) refNo = no;
        const numbered = cur?.type === 'ref' && (/^(\[\w{1,6}\]|\d{1,3}\.)\s/.test(cur.text) || plain.has(cur.first));
        const moved = cur?.type === 'ref' && (l.page !== cur.last.page || l.col !== cur.last.col);
        firstSetIn ??= shapeOfRefs(l, p);
        if (firstSetIn && !opens && !numbered) { if (cur?.type === 'ref' && !setIn(l, p)) append(l); else start('ref', l, resumed ? { late: true } : {}); }
        else if (cur?.type === 'ref' && !opens && (numbered || hang || (moved && l.x > col.left + 3))) append(l); else start('ref', l, resumed ? { late: true } : {});
        prev = l; continue;
      }

      // "1)" or "(ii)" opening a line in mid-sentence is part of the sentence, not a list.
      const q0 = cur && ['para', 'item'].includes(cur.type) ? cur.last : null, full0 = q0 && q0.x2 > (pages[q0.page - 1].cols[q0.col] || col).right - body * 2;
      const midway = full0 && !/[.!?:;]['”"’)\]]*\d{0,2}$/.test(q0.text) && !/^[•◦▪‣]/.test(l.text) && Math.abs(q0.size - l.size) < body * 0.08;
      const bullet = BULLET.test(l.text) && !/^[a-z]\s/.test(l.text) && !midway;
      let fresh = !cur || !['para', 'item'].includes(cur.type);
      if (!fresh) {
        const q = cur.last, done = /[.!?:]['”"’)\]]*\d{0,2}$/.test(q.text);
        const jumped = q.page !== l.page || q.col !== l.col;
        const qcol = pages[q.page - 1].cols[q.col] || col;
        if (jumped) fresh = bullet || (done && (l.x > col.left + body * 0.7 || q.x2 < qcol.right - body * 2 || /^\p{Lu}/u.test(l.text) && q.x2 < qcol.right - body)) || Math.abs(q.size - l.size) > body * 0.08;
        else {
          const dy = l.y - q.y, indent = l.x - q.x, single = cur.first === q;
          fresh = dy > Math.max(p.pitch, q.size * 1.1) * 1.4 || Math.abs(q.size - l.size) > body * 0.08 || bullet ||
            (cur.type === 'para' && indent > body * 0.7 && !(single && !done)) ||
            (cur.type === 'para' && !single && indent < -body * 0.7) ||
            (cur.type === 'item' && done && q.x2 < col.right - body * 1.5) ||
            (done && q.x2 < col.right - body * 4 && l.x <= col.left + body * 4 && !l.full && q.w < col.w * 0.8);
        }
      }
      if (fresh) start(bullet ? 'item' : 'para', l); else append(l);
      prev = l;
    }
  }
  close();

  // Tidy up: put pictures after the paragraph they interrupted, notes before references.
  let flat = [];
  for (const b of blocks) { const a = b.after; delete b.after; delete b.last; delete b.first; flat.push(b); if (a) flat.push(...a); }
  const late = flat.filter(b => b.late), last = flat.findLast(b => b.type === 'ref' && !b.late);
  if (late.length && last) { flat = flat.filter(b => !b.late); flat.splice(flat.indexOf(last) + 1, 0, ...late); } late.forEach(b => { delete b.late; });
  title = flat.find(b => b.type === 'title')?.text || flat.find(b => b.type === 'heading')?.text || flat[0]?.text.slice(0, 80) || 'Untitled';
  // Affiliations belong with the authors, one per line.
  for (const b of places) {
    delete b.last; delete b.first; const cuts = b.marks.filter(m => m.t === 'sup').map(m => m.s), at = [...new Set([0, ...cuts])];
    const parts = at.map((s, i) => { const e = at[i + 1] ?? b.text.length; return { type: 'item', page: b.page, text: b.text.slice(s, e).trimEnd(), boxes: b.boxes, marks: b.marks.filter(m => m.s >= s && m.s < e).map(m => ({ ...m, s: m.s - s, e: Math.min(m.e, e) - s })) }; });
    const who = flat.findIndex(x => x.type === 'title');
    flat.splice(who < 0 ? flat.length : who + (flat[who + 1]?.type === 'para' && flat[who + 1].marks.some(m => m.t === 'sup') ? 2 : 1), 0, ...parts);
  }
  // The unreadable symbol beside an e-mail address, and beside its author, is an envelope.
  const front = flat.filter(b => b.page === 1); if (front.some(b => /▯\s*e-?mail/i.test(b.text))) front.forEach(b => { if (/▯\s*e-?mail/i.test(b.text) || b.marks.some(m => m.t === 'sup' && b.text.slice(m.s, m.e).includes('▯'))) b.text = b.text.replace(/▯/g, '✉'); });
  placeFigures(flat);
  const loose = placeNotes(flat, notes);
  if (loose.length) {
    const at = flat.findIndex(b => b.refs);
    const pack = [{ type: 'heading', level: 1, text: 'Footnotes', page: loose[0].page, marks: [], boxes: [], made: true }, ...loose];
    flat.splice(at < 0 ? flat.length : at, 0, ...pack);
  }
  // On a page that was read turned, places go back to the page as it is stored. A picture also keeps how to show it (`as`).
  for (const b of flat) {
    const back = r => { const p = pages[r.page - 1]; return p.turn === 90 ? { page: r.page, x: r.y, x2: r.y2, y: p.width - r.x2, y2: p.width - r.x } : p.turn === 270 ? { page: r.page, x: p.height - r.y2, x2: p.height - r.y, y: r.x, y2: r.x2 } : r; };
    b.boxes = b.boxes.map(back);
    if (b.crop && pages[b.crop.page - 1].turn) { const { x, x2, y, y2 } = b.crop; b.crop = { ...back(b.crop), turn: pages[b.crop.page - 1].turn, as: { x, x2, y, y2 } }; }
  }
  flat.forEach((b, i) => { b.id = i; });
  for (const b of flat) if (b.notes) b.notes = b.notes.map(({ note, ...n }) => ({ ...n, id: note.id })).sort((a, z) => a.s - z.s);

  const refs = flat.filter(b => b.type === 'ref').map(b => ({ id: b.id, key: b.text.match(/^\[?(\w{1,6})[\].]/)?.[1] || (plain?.size ? b.text.match(/^(\d{1,3})\s/)?.[1] : null) || null, text: b.text }));
  linkCitations(flat, refs);
  return { title, blocks: flat, sections: makeSections(flat, title), refs, stats: { pages: pages.length, twoColumn: pages.filter(p => p.gutter).length, removed: furniture, pictures: flat.filter(b => b.crop).length } };
}

// Move each figure or table to just after the first paragraph that mentions it.
function placeFigures(flat) {
  for (const f of flat.filter(b => b.type === 'figure' || b.type === 'table')) {
    const no = f.text.match(/^\D+?(\d+)/)?.[1]; if (!no) continue;
    const word = f.type === 'table' ? 'tab(?:le|ela)s?' : 'fig(?:ure|ura)?s?';
    const says = new RegExp(`\\b${word}\\.?\\s*${no}(?![\\d]|\\.\\d)`, 'i');
    const at = flat.findIndex(b => (b.type === 'para' || b.type === 'item') && says.test(b.text)); if (at < 0) continue;
    const mention = flat[at]; flat.splice(flat.indexOf(f), 1);
    let to = flat.indexOf(mention) + 1; while (flat[to]?.crop && flat[to].type !== 'math') to++;
    flat.splice(to, 0, f);
  }
}
// When a PDF links its raised citations, the raised numbers without a link are the footnotes.
const usesLinks = blocks => blocks.reduce((n, b) => n + b.marks.filter(m => m.t === 'link').length, 0) >= 3;
// Put each footnote straight after the paragraph that points to it. Returns the ones with no clear owner.
function placeNotes(flat, notes) {
  const mark = n => n.marks.find(m => m.t === 'sup' && m.s === 0) ? n.text.slice(0, n.marks.find(m => m.t === 'sup' && m.s === 0).e).trim() : n.text.match(/^(\d{1,2}|[*†‡§¶])/)?.[1], loose = [];
  const linked = usesLinks(flat);
  const keysOf = b => b.marks.filter(m => m.t === 'sup').flatMap(m => [...b.text.slice(m.s, m.e).matchAll(/\d+/g)].filter(d => !linked || !b.marks.some(q => q.t === 'link' && q.s <= m.s + d.index && q.e > m.s + d.index)).map(d => d[0]));
  const points = (b, k) => (b.type === 'para' || b.type === 'item') && (/\d/.test(k) ? keysOf(b).includes(k) : b.text.includes(k));
  for (const n of notes) {
    delete n.last; delete n.first; if (n.side) { delete n.side; loose.push(n); continue; } const k = mark(n);
    let own = k && flat.findLast(b => b.boxes.some(x => x.page === n.page) && points(b, k));
    if (!own && k && notes.filter(o => mark(o) === k).length === 1) own = flat.findLast(b => b.page <= n.page && points(b, k));
    if (!own) { loose.push(n); continue; }
    let to = flat.indexOf(own) + 1; while (flat[to]?.type === 'note') to++;
    flat.splice(to, 0, n); (own.noteKeys ||= []).push(k);
    // Where the paragraph points to it, so the reader can open the footnote from there.
    const sup = own.marks.filter(m => m.t === 'sup').flatMap(m => [...own.text.slice(m.s, m.e).matchAll(/\d+|[*†‡§¶]+/g)].map(d => ({ s: m.s + d.index, e: m.s + d.index + d[0].length, t: d[0] })))
      .find(d => d.t === k && !(linked && own.marks.some(q => q.t === 'link' && q.s <= d.s && q.e > d.s))), i = sup ? sup.s : own.text.indexOf(k);
    (own.notes ||= []).push({ s: i, e: i + k.length, key: k, note: n });
  }
  return loose;
}

// Only fold a citation when it can be matched to the reference list; otherwise leave the text alone.
function linkCitations(blocks, refs) {
  if (!refs.length) return;
  const byKey = new Map(refs.filter(r => r.key).map(r => [r.key, r.id]));
  const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const low = refs.map(r => ({ id: r.id, t: fold(r.text) }));
  // Raised numbers: citations when they match the reference list, unless a footnote owns them or they are powers (10², cm²).
  const linked = usesLinks(blocks);
  const spots = b => b.marks.filter(m => m.t === 'sup' && !(b.type === 'note' && m.s === 0)).flatMap(m => {
    if (!linked) return [m];
    const on = b.marks.filter(q => q.t === 'link' && q.s >= m.s && q.e <= m.e); return on.length ? [{ s: on[0].s, e: on.at(-1).e }] : [];
  });
  // Small numbers after the authors' names, and before their addresses, are not citations.
  const isNames = b => b.page === 1 && spots(b).length > 0 && (b.text.split(/\s+/).length < spots(b).length * 8 || (b.text.match(PLACES) || []).length >= spots(b).length * 0.5);
  const raised = b => spots(b).map(m => ({ m, t: b.text.slice(m.s, m.e).trim(), before: b.text.slice(0, m.s).match(/\S*$/)[0] }))
    .filter(({ t, before }) => !isNames(b) && /^\d{1,3}((\s*[,–-]\s*|\s+)\d{1,3})*$/.test(t) && (linked || !b.noteKeys?.includes(t)) && (linked || !/\d$/.test(before)) && !(!linked && /^[23]$/.test(t) && /(^|[^\p{L}])\p{L}{1,2}$/u.test(before)))
    .map(({ m, t }) => ({ s: m.s, e: m.e, ids: t.replace(/\s*([,–-])\s*/g, '$1').split(/[,\s]/).flatMap(p => { const [a, z] = p.split(/[–-]/).map(Number); return Array.from({ length: Math.min(40, Math.max(0, (z || a) - a) + 1) }, (_, i) => byKey.get(String(a + i))); }) }))
    .filter(c => c.ids.every(i => i !== undefined));
  const text = blocks.filter(b => ['para', 'item', 'note'].includes(b.type)), useRaised = text.reduce((n, b) => n + raised(b).length, 0) >= 3;
  // "(12, 13)" is a citation only in an article that numbers its references this way: nearly all of them are named, in order.
  const numbersIn = t => t.split(/[,;]/).flatMap(part => { const [a, z] = part.split(/[–-]/).map(Number); return Array.from({ length: Math.min(40, Math.max(0, (z || a) - a) + 1) }, (_, i) => a + i); });
  const all = (re, skip) => text.flatMap(b => [...b.text.matchAll(re)].filter(m => m[0] !== skip).flatMap(m => numbersIn(m[1])));
  const inOrder = list => { const seen = new Set(); let top = 0, up = 0; for (const n of list) if (byKey.has(String(n)) && !seen.has(n)) { seen.add(n); if (n > top) { top = n; up++; } } return { seen, share: up / (seen.size || 1) }; };
  const BRACKET = /\[(\d{1,3}(?:\s*[,;–-]\s*\d{1,3})*)\]/g, ROUND = /\((\d{1,3}(?:\s*[,;–-]\s*\d{1,3})*)\)/g;
  const round = !useRaised && inOrder(all(BRACKET)).seen.size < 3 ? inOrder(all(ROUND)) : null, useRound = round && round.seen.size >= Math.max(5, byKey.size * 0.6) && round.share > 0.8;
  // "Amyloid [1-40]" is a name. In an article that numbers its references as they come, a wide range cannot be a citation when
  // the numbers inside it still arrive one by one afterwards.
  const isName = (m, b) => {
    const [a, z] = m[1].split(/[–-]/).map(Number); if (!(z - a >= 10) || /[,;]/.test(m[1])) return false;
    const before = new Set(text.slice(0, text.indexOf(b)).flatMap(x => [...x.text.matchAll(BRACKET)]).filter(x => x[0] !== m[0]).flatMap(x => numbersIn(x[1]))), top = Math.max(0, ...before);
    const rest = all(BRACKET, m[0]).filter(n => n > Math.max(top, a) && n <= z), once = [...new Set(rest)];
    return once.length >= 3 && once.every((n, i) => !i || n > once[i - 1]);
  };
  const names = new Set(text.flatMap(b => [...b.text.matchAll(BRACKET)].filter(m => isName(m, b)).map(m => m[0])));
  for (const b of text) {
    const cites = useRaised ? raised(b) : [];
    for (const m of [...b.text.matchAll(BRACKET), ...(useRound ? b.text.matchAll(ROUND) : [])]) {
      if (names.has(m[0])) continue;
      const ids = [];
      for (const part of m[1].split(/[,;]/)) { const [a, z] = part.split(/[–-]/).map(Number); for (let n = a; n <= (z || a) && n - a < 40; n++) if (byKey.has(String(n))) ids.push(byKey.get(String(n))); }
      if (ids.length) cites.push({ s: m.index, e: m.index + m[0].length, ids });
    }
    for (const m of b.text.matchAll(/\(([^()]*?\b(?:19|20)\d{2}[a-z]?[^()]*?)\)/g)) {
      const said = m[1].split(';'), from = Math.max(0, said.findIndex(s => YEAR.test(s))), parts = said.slice(from), ids = []; // "(BIC; Raftery, 1996)" keeps its first words
      for (const s of parts) { const y = s.match(/(?:19|20)\d{2}/)?.[0], who = s.match(/\p{Lu}[\p{L}'’-]+/u)?.[0]; const r = y && who && low.find(r => r.t.slice(0, 160).includes(fold(who)) && r.t.includes(y)); if (r) ids.push(r.id); }
      const lead = said.slice(0, from).join(';').length + (from ? 1 : 0), open = m.index + 1 + lead + (from ? parts[0].match(/^\s*/)[0].length : 0);
      if (ids.length === parts.length) cites.push(from ? { s: open, e: m.index + m[0].length - 1, ids } : { s: m.index, e: m.index + m[0].length, ids });
    }
    if (cites.length) b.cites = cites.sort((a, z) => a.s - z.s);
  }
}

// Sections are what the reader opens one at a time. Very long ones are divided.
function makeSections(blocks, title) {
  const heads = blocks.filter(b => b.type === 'heading');
  const lvl = heads.some(h => h.level === 1) ? 1 : Math.min(9, ...heads.map(h => h.level));
  const out = []; let s = null;
  const open = (name, from) => { s = { title: name, from, to: from, words: 0 }; out.push(s); };
  for (const b of blocks) {
    const cut = b.type === 'heading' && b.level === lvl && !(out.length === 1 && s.title === 'Start' && s.words < 80);
    if (!s) open(cut ? b.text : b.type === 'title' || blocks[0].type === 'title' ? 'Start' : title.slice(0, 60), b.id);
    else if (cut) open(b.text, b.id);
    else if (s.words > 2500 && b.type === 'heading') open(b.text, b.id);
    else if (s.words > 4000 && b.type === 'para') open(s.title.replace(/ \(continued\)$/, '') + ' (continued)', b.id);
    s.to = b.id; if (!b.crop) s.words += b.text.split(/\s+/).length;
  }
  return out;
}
