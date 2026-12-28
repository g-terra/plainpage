// Rebuild reading order, paragraphs, headings and pictures from positioned text.
// Pure function: pages -> { title, blocks, sections, refs }. No DOM, so it can be tested in Node.

import { blocksOf } from './regions.js';
import { areNames, readNames, isBadge, readFront, readFoot, readSide, JOURNAL } from './front.js';
import { isRefHead, KEYED, markRefs, numberColumns } from './refs.js';
import { judge } from './page.js';
import { hyphenStays } from './words.js';
import { look, namesBack } from './look.js';

const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const RUN_IN = /\p{L}{3}[.:?!][\])”"]?\s+[“"(\[]?[\p{L}\d]/u; // "Statistics. We used": the heading stands in the line of the text
const KNOWN = /^(abstract|resumo|introduction|background|related work|methods?|materials and methods|results|discussion|conclusions?|limitations|acknowledge?ments?|references|bibliography|appendix.*|notes|summary|contents|figure legends?|figure captions?|ethics (?:statement|approval)|conflicts? of interests?(?: statement)?|(?:declaration of )?competing interests?|data availability(?: statement)?|funding(?: information| statement)?|author contributions?)\.?$/i;
const NUMBERED = /^((?:\d{1,2}|[A-Z])(?:\.\d{1,2}){0,3})(?:\.?\s+(?:\|\s*)?|\|\s*)(?=\p{Lu})/u;
const FIGCAP = /^[◂◀▸▶►◄]?\s*(?:extended data |suppl(?:ementa(?:ry|l)|\.)? )?(fig(?:ure|ura)?\.?\s*(?:[A-Z]{1,2}[.-]?)?\d+|figs?(?:ures)?\.?\s*\d+\s?[–-]\s?\d+(?=\s?[.:])|scheme\s+\d+|chart\s+\d+)/i;
const TABCAP = /^[◂◀▸▶►◄]?\s*(?:extended data |suppl(?:ementa(?:ry|l)|\.)? )?((?:tab(?:le|ela)|able(?=\s\d+[.:]\s[A-Z]))\.?[\s-]*(?:(?:[A-Z]{1,2}[.-]?)?\d+|[IVX]+))\b/i;
// What a journal prints where a table is cut by the end of a page.
const LOST = /=.*▯.*\(\d{1,3}[a-z]?\)\s*$|^\p{L}\w{0,3}\s?=.*\d ▯ \d/u; // an equation whose signs the PDF does not name: only its picture can be read
const ONWARD = /^\W*(tab(?:le|\.) ?[\dA-Z.]+)?\s*continue[sd] on (?:the )?next page\W*$/i, FROM = /^\W*(?:tab(?:le|\.) ?[\dA-Z.]+)?\s*continued from (?:the )?(?:previous|preceding) page\W*$/i;
const CAPTION_TEXT = /^[◂◀▸▶►◄]?\s*(?:extended data |suppl(?:ementa(?:ry|l)|\.)? )?(?:fig(?:ure|ura)?|(?:tab(?:le|ela)|able(?=\s\d+[.:]\s[A-Z]))|scheme|chart)\.?\s*(?:(?:[A-Z]{1,2}[.-]?)?\d+|[IVX]+)\s*(?:[.:|–—-]|\(?cont(?:inued|['’]?d|\.)|$)/i;
// The picture that sums up the article. Its name stands over or under it like a caption.
const SKETCH = /^\W*(?:graphical|visual) (?:abstract|summary)\W*$/i;
const LABEL = /^[◂◀▸▶►◄]?\s*(?:extended data |suppl(?:ementa(?:ry|l)|\.)? )?(?:figs?(?:ures)?(?=\.?\s*\d+\s?[–-]\s?\d+\s?[.:])|fig(?:ure|ura)?|(?:tab(?:le|ela)|able(?=\s\d+[.:]\s[A-Z]))|scheme|chart)\.?[\s-]*(?:(?:[A-Z]{1,2}[.-]?)?\d+|[IVX]+)(?=[\s.:|–—-]|$)/i;
// "t = −0.98, P = .33": the numbers of a test, in a sentence.
const STATS = /(?:^|[\s,;:(])[tFrzUβ] ?[=<>] ?[−–-]?\d*\.?\d+,? .{0,40}\b[Pp] ?[=<>≤≥] ?0?\.\d|^[Pp] ?[=<>≤≥] ?0?\.\d+\W*$/;
const SAID = /^(?:e\.g\.,? |see |cf\. )?\p{Lu}[\p{L}'’-]+(?: et al\.?| (?:and|&) \p{Lu}[\p{L}'’-]+)?,? (?:19|20)\d{2}[a-z]?$/u; // "Koob & Volkow, 2010"
const YEAR = /\b(?:19|20)\d{2}[a-z]?\b/;
const BULLET = /^([•◦∙▪‣·*–−-]|\(?(?:[a-z]|\d{1,2}|[ivx]{1,5})[.)])\s+/;
// Words that open a box or a line of their own.
const BOX = /^(?:highlights|key ?points|glossary|key ?messages?|graphical abstract|in brief|(?:key ?words|abbreviations|submitted|competing interests|conflicts? of interest|funding|edited by|reviewed by)(?=\s*[:.—]|$))/i;
const ROMAN = /^[ivxl]+$/i;
// Publisher badges and site names printed around the title.
const BADGE = /^((?:a1{6,}\s*)+|(?:doi:?\s*)?10\.\d{4,5}\/\S+|open( access)?|check for updates|read online|access|(?:access\W{0,4})?metrics & more|article recommendations|(?:\*?s[ıi] ?)?supporting information|cite this: .{5,60}|(www\.)[\w.-]+(\/\S*)?)$/i;
const PLACE = /(?<![A-Za-z])(universi\w+|department|departamento|school|faculty|institut\w*|laborator\w+|college|hospital|cent(?:re|er)|academy)\b/i, PLACES = new RegExp(PLACE, 'gi');

// Headings printed with wide letters: "R E F E R E N C E S".
const unspaced = t => (t.match(/(^|\s)\S(?=\s|$)/g) || []).length > t.split(/\s+/).length * 0.6 ? t.replace(/\s/g, '') : t;

function bodySize(pages) {
  // Pages that lie on their side among upright ones hold wide tables, whose small print says nothing about the article.
  // The list of references is often in small print and long, so it does not count either.
  const h = new Map(), lying = p => p.width > p.height, refs = pages.findLastIndex(p => p.items.some(i => isRefHead(i.str))), some = pages.filter(p => !lying(p));
  if (refs > 0 && refs >= pages.length * 0.3) { const it = pages[refs].items.findLast(i => isRefHead(i.str)); pages = [...pages.slice(0, refs), { ...pages[refs], items: pages[refs].items.filter(i => i.y < it.y && i.x < it.x + it.w + pages[refs].width * 0.3) }]; if (some.length) some.splice(0, some.length, ...pages.filter(p => !lying(p))); }
  // Neither do long tables, where the layout pass saw them.
  const read = some.length >= pages.length / 2 ? some : pages, count = aside => { const h = new Map(); read.forEach((p, n) => {
    const out = aside ? partsOf(p, ['table', 'picture'], 0.4) : [];
    for (const i of p.items) if (!i.mono && !out.some(q => i.x + i.w / 2 > q.x && i.x + i.w / 2 < q.x2 && i.y > q.y && i.y < q.y2 + 3)) { const k = Math.round(i.size * 5) / 5, c = h.get(k) || { k, n: 0, on: new Map() }; c.n += i.str.length; c.on.set(n, (c.on.get(n) || 0) + i.str.length); h.set(k, c); }
  }); return [...h.values()].sort((a, b) => b.n - a.n); };
  const all = count(), free = count(true), sizes = free.length && free[0].n > (all[0]?.n || 0) * 0.15 ? free : all, on = c => [...c.on.values()].filter(n => n > 500).length;
  // A larger size on more pages is the text, also when a few pages of small print hold more letters.
  const wide = sizes[0] && sizes.find(c => c.k > sizes[0].k + 0.5 && c.n > sizes[0].n * 0.55 && on(c) > on(sizes[0])); return (wide || sizes[0])?.k || 10;
}

// What the layout pass saw (layout.js). It only says where a table, picture or equation stands, never what it says, and it can
// be wrong or missing. So it supports the rules below: it may claim loose pieces of text for a picture, never whole lines of prose.
const saysMath = l => l.like === 'math' && l.odds?.[10] > 0.7, saysCaption = l => l.like === 'caption' && l.odds?.[4] > 0.5; // the page model is sure
const partsOf = (p, kinds, least = 0.5) => (p.parts || []).filter(q => kinds.includes(q.kind) && q.score >= least);
const holds = (q, l, slack = 12) => { const x = (l.x + l.x2) / 2, y = l.y - l.size * 0.35; return x > q.x && x < q.x2 && y > q.y && y < q.y2 && l.x > q.x - slack && l.x2 < q.x2 + slack; };
const shared = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y, b.y));
const area = a => (a.x2 - a.x) * (a.y2 - a.y);

// Manuscripts number their lines in the margin. The numbers go up by one, or by five, down each page.
function lineNumbers(pages) {
  const go = (a, b) => [1, 5].includes(b.str - a.str) || +b.str === 0 && +a.str === 9; // some count from 0 to 9, over and over
  const edges = pages.map(p => {
    const its = p.items.filter(i => /^\s*\d{1,4}\s*$/.test(i.str)), rows = p.items.filter(i => i.str.trim());
    return its.filter(i => !rows.some(o => o !== i && Math.abs(o.y - i.y) < 3 && o.x < i.x)).sort((a, b) => a.y - b.y);
  });
  const found = edges.map(edge => {
    const best = new Map(); for (const i of edge) { const k = Math.round((i.x + i.w) / 4); for (const q of [k, k + 1]) (best.get(q) || best.set(q, []).get(q)).push(i); }
    const run = [...best.values()].sort((a, b) => b.length - a.length)[0] || [], step = run.slice(1).filter((i, k) => go(run[k], i)).length;
    return run.length > 7 && step > run.length * 0.85 ? run : [];
  });
  const on = found.map((r, n) => n).filter(n => found[n].length), total = on.reduce((n, k) => n + found[k].length, 0); if (!on.length) return null;
  if (on.length < Math.max(2, pages.length * 0.65) || total <= pages.length * 12) {
    // On fewer pages: the numbers start near the front, go on from page to page, and stand beside nearly every line. A numbered list does not.
    const every = n => { const r = found[n], ys = [...new Set(pages[n].items.filter(i => i.str.trim() && i.x > r[0].x + r[0].w && i.y > r[0].y - 2 && i.y < r.at(-1).y + 2 && i.size > r[0].size * 0.8 && i.str.trim().length > 3).map(i => Math.round(i.y / 4)))], five = r[1].str - r[0].str === 5; return r.length * (five ? 5 : 1) > ys.filter((y, k, a) => !a.includes(y - 1)).length * 0.75; };
    const digit = on.every(n => found[n].every(i => +i.str < 10)), next = on.slice(1).filter((n, k) => go(found[on[k]].at(-1), found[n][0]) || +found[n][0].str === 1).length;
    if (on.length < 3 || on[0] > 1 || on.length < (on.at(-1) - on[0] + 1) * 0.8 || !digit && +found[on[0]][0].str > 5 || !digit && next < (on.length - 1) * 0.7 || on.filter(every).length < on.length * 0.8) return null;
  }
  // The same column on the other pages, where a picture or the end of the text leaves only a few numbers.
  const at = median(on.map(n => median(found[n].map(i => i.x + i.w))));
  return found.map((r, n) => { if (r.length) return r; const few = edges[n].filter(i => Math.abs(i.x + i.w - at) < 8 && pages[n].items.some(o => o.str.trim() && Math.abs(o.y - i.y) < 3 && o.x > i.x + i.w)), step = few.slice(1).filter((i, k) => go(few[k], i)).length; return few.length > 1 && step > few.length * 0.6 ? few : []; });
}

// The first letter of an article can be as tall as two or three lines, and a square before a heading taller than the heading.
// Both would pull the lines beside them together. The letter goes back in front of its word, the sign down to its line.
// A chart can hold a hundred thousand dots and strokes. The small ones that lie together count as one drawing.
function thinArt(p) {
  if (!p.art || p.art.length < 3000) return p;
  const cells = new Map(), side = 14;
  for (const a of p.art) {
    const w = a.x2 - a.x, h = a.y2 - a.y, small = !a.image && w < side && h < side, key = small ? `${Math.floor(a.x / side)},${Math.floor(a.y / side)}` : [a.image, a.x, a.x2, a.y, a.y2].map(v => typeof v === 'number' ? Math.round(v / 2) : v).join();
    const c = cells.get(key); if (c) { c.x = Math.min(c.x, a.x); c.x2 = Math.max(c.x2, a.x2); c.y = Math.min(c.y, a.y); c.y2 = Math.max(c.y2, a.y2); } else cells.set(key, { ...a });
  }
  return { ...p, art: [...cells.values()] };
}
// "Abstract" can stand in the white to the left of the abstract itself. It is read before it.
function takeSideHead(p) {
  const head = p.items.find(i => /^\s*abstract:?\s*$/i.test(i.str) && i.x + i.w < p.width * 0.4); if (!head) return p;
  const beside = p.items.filter(o => o.str.trim().length > 20 && o.x > head.x + head.w + 2 && o.y > head.y - head.size * 0.8 && o.y < head.y + head.size * 4 && o.x - head.x - head.w < head.size * 4);
  const under = p.items.some(o => o.str.trim() && o.y > head.y + 2 && o.y < head.y + head.size * 3 && o.x < head.x + head.w), n = beside.sort((a, b) => a.y - b.y)[0];
  if (under || beside.length < 3 || p.items.some(o => o !== head && o.str.trim() && o.y < n.y - 2 && o.y > n.y - n.size * 1.6)) return p;
  return { ...p, items: p.items.map(i => i === head ? { ...i, y: n.y - n.size * 1.5 } : i) };
}
// "Methods / and results" in two lines, left of the part of the abstract that it names, is one label.
function takeLabels(p) {
  const its = p.items.filter(i => i.str.trim()), at = new Map(); for (const i of its) if (i.bold && i.str.trim().length < 24 && i.x + i.w < p.width * 0.35) { const k = Math.round(i.x); at.set(k, [...(at.get(k) || []), i]); }
  for (const q of at.values()) {
    const named = q.filter(i => /^(?:aims?|background|objectives?|introduction|methods?|results?|conclusions?|purpose|importance)\b/i.test(i.str.trim())); if (named.length < 3) continue;
    const gone = new Set(), more = new Map();
    for (const i of q) if (/^(?:and|&)\s/i.test(i.str.trim())) { const up = named.find(o => i.y > o.y && i.y - o.y < o.size * 1.7 && Math.abs(o.size - i.size) < 0.3); if (up && its.some(o => Math.abs(o.y - up.y) < up.size && o.x > up.x + up.w + 4)) { gone.add(i); more.set(up, i); } }
    if (gone.size) return { ...p, items: p.items.filter(i => !gone.has(i)).map(i => more.has(i) ? { ...i, str: i.str.trimEnd() + ' ' + more.get(i).str.trim() } : i) };
  }
  return p;
}
function takeCaps(p, body) {
  const big = p.items.filter(i => i.size > body * 1.9 && i.str.trim().length === 1); if (!big.length || big.length > 6) return p;
  let items = p.items;
  for (const c of big) {
    const x2 = c.x + Math.max(c.w, 1), beside = items.filter(o => o !== c && o.str.trim() && o.size < body * 1.6 && o.x > (c.x + x2) / 2 && o.x < x2 + body * 1.5 && o.y > c.y - c.size * (/[\p{Lu}\d]/u.test(c.str) ? 0.8 : 1) && o.y <= c.y + 2).sort((a, b) => a.y - b.y || a.x - b.x), n = beside[0]; if (!n) continue;
    // "287 people took part": the first figure of a number can be the large one.
    const digit = /\d/.test(c.str); if (digit && !/^\s*[\d,.]+\s*$/.test(n.str)) continue;
    if (digit || /\p{Lu}/u.test(c.str)) {
      const rows = beside.filter(o => Math.abs(o.x - n.x) < body); if (rows.length < 2 || c.size < n.size * 1.9 || n.size < body * 0.9 || !digit && !/^\s*[\p{L}'’]/u.test(n.str)) continue;
      const word = digit || /^\s*(?:\p{Ll}|\p{Lu}{2}|\p{Lu}\s*$)/u.test(n.str) && !(/^[AI]$/.test(c.str.trim()) && n.x - x2 > body * 0.35);
      items = items.filter(o => o !== c).map(o => o === n ? { ...o, str: c.str.trim() + (word ? '' : ' ') + o.str.trimStart(), x: c.x, w: o.x + o.w - c.x } : rows.includes(o) ? { ...o, x: c.x, w: o.x + o.w - c.x } : o);
    } else if (!/[\p{L}\d]/u.test(c.str)) { const at = beside.find(o => Math.abs(o.y - c.y) < 6); if (at) items = items.map(o => o === c ? { ...o, size: at.size, y: at.y, w: Math.min(o.w, at.size) } : o); }
  }
  return { ...p, items };
}

// Publishers print notes about the article (how to cite it, dates, licence) in small type in the left margin of the first pages.
// Read along with the text they would cut into every line. Rows of a wide table also start there, but they go on to the right.
function takeMargin(p, no, body, least = 5) {
  if (no > 2) return [];
  const starts = new Map(); for (const i of p.items) if (Math.abs(i.size - body) < body * 0.06) { const k = Math.round(i.x / 3); starts.set(k, (starts.get(k) || 0) + 1); }
  const left = Math.min(...[...starts].filter(([, n]) => n >= 5).map(([k]) => k * 3)); if (!(left > p.width * 0.2 && left < p.width * 0.5)) return [];
  const small = i => i.size < body * 0.9, inside = i => small(i) && i.x + i.w < left - 4 && i.y > p.height * 0.1 && i.y < p.height * 0.915;
  const side = p.items.filter(i => inside(i) && !p.items.some(o => small(o) && o.x + o.w >= left - 4 && Math.abs(o.y - i.y) < 1.5) &&
    !(/^\s*\d{1,2}\s*$/.test(i.str) && p.items.some(o => o !== i && o.x + o.w >= left - 4 && o.x > i.x && o.x - i.x - i.w < 6 && o.y >= i.y && o.y - i.y < o.size * 0.6))); // the raised number of an address stays with it
  if (new Set(side.map(i => Math.round(i.y))).size < least) return [];
  // The notes may run on to the foot of the page.
  for (const i of p.items.filter(i => small(i) && i.x + i.w < left - 4 && i.y >= p.height * 0.915).sort((a, b) => a.y - b.y)) { const q = side.at(-1); if (side.some(o => i.y - o.y < i.size * 1.9 && i.y >= o.y - 1 && Math.abs(o.size - i.size) < 0.3 && Math.abs(o.x - i.x) < 60)) side.push(i); else if (q && i.y - q.y > 40) break; }
  return side;
}

// Pieces of text that belong together: close above each other, at the same place, in about the same size.
function chunksOf(items) {
  const rows = [], bits = []; for (const i of items.filter(i => i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) { const r = rows.findLast((r, k) => k > rows.length - 5 && Math.abs(r.y - i.y) < 1.5); if (r) r.items.push(i); else rows.push({ y: i.y, items: [i] }); }
  for (const r of rows) { let b = null; for (const i of r.items.sort((a, b) => a.x - b.x)) { if (b && i.x - b.x2 < Math.max(b.size, i.size) * 0.9) { b.x2 = Math.max(b.x2, i.x + i.w); b.items.push(i); if (i.size > b.size) b.size = i.size; } else bits.push(b = { x: i.x, x2: i.x + i.w, y: i.y, size: i.size, items: [i] }); } }
  const chunks = [];
  for (const b of bits) {
    const near = chunks.filter(c => { const o = c.bits.findLast(o => Math.min(o.x2, b.x2) - Math.max(o.x, b.x) > Math.min(o.x2 - o.x, b.x2 - b.x) * 0.3); return o && b.y - o.y < Math.max(o.size, b.size) * 1.9 && Math.abs(o.size - b.size) < o.size * 0.12; });
    const c = near[0] || (chunks.push({ bits: [] }), chunks.at(-1)); c.bits.push(b);
  }
  for (const c of chunks) Object.assign(c, { x: Math.min(...c.bits.map(b => b.x)), x2: Math.max(...c.bits.map(b => b.x2)), y: c.bits[0].y - c.bits[0].size, y2: Math.max(...c.bits.map(b => b.y)), size: median(c.bits.map(b => b.size)), text: c.bits.map(b => b.items.map(i => i.str).join('')).join(' '), w: 0 }), c.w = c.x2 - c.x;
  return chunks;
}

// What publishers print around an article: addresses for letters, dates, licences, how to cite it.
const ABOUT = /(?<![A-Za-z])(full list of author|extended author information|correspond(?:ence|ing author)|e-?mail:?|(?:received|accepted|revised|published)(?: for publication| online)?(?=[\s:,]*(?:$|\d|on \d|in revised|date|\p{Lu}\p{L}+ \d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*\b))|published by|copyright|©|how to cite|to cite(?: this)?|citation|cite this|edited by|reviewed by|academic editors?|handling editor|licen[sc]e|creative ?commons|open[ -]access|\bdoi:? ?10\.\d|contributed equally|orcid|issn|reprints?|access this article|article history|quick response|author for correspondence|funding information|conflicts? of interest|competing interests?|all rights reserved|supplementa\w+ (?:data|material)|rsc\.li\/|joint (?:first|last|senior) auth|journal information|(?:journals|www)\.[\w-]+\.|publisher['’]?s['’]? note|disclosure statements|abbreviations?:?|submitted|communicated by|present address|disclosures?|doi:?|https?:\/\/)/i;

// The first page can have a narrow column beside the text with such things in it. Read across, it would cut into every line.
// Boxes the authors wrote themselves. They are part of the article.
const OWN = /^(?:significance(?: statement)?|(?:plain|lay)[- ]language summary|lay summary|author summary|key ?points|key messages?|highlights|what is already known|what is known|what this (?:study|paper) adds|research in context|teaser|in brief|impact statement|new & noteworthy)\b/i;
function takeAside(p, body) {
  const all = chunksOf(p.items), prose = all.filter(c => c.w > p.width * 0.3 && c.bits.length > 3 && c.bits.filter(b => b.x2 - b.x > c.w * 0.75).length > c.bits.length * 0.6);
  const labels = all.filter(c => /^(?:fig(?:ure)?s?\.?|table)\s*\d/i.test(c.text) && !ABOUT.test(c.text));
  const legal = c => c.size < body * 0.95 && c.w < p.width * 0.33 && c.bits.length > 2 && c.text.length > 40 && ABOUT.test(c.text);
  // The abstract itself can stand in the narrow column.
  const abstract = c => c.text.length > 500 && (/^(?:abstract|summary|background|objectives?|aims?|purpose|introduction|context(?: and objectives?)?)\b/i.test(c.text) || all.some(h => /^\W*(?:abstract|summary)\W*$/i.test(h.text) && h.y < c.y && c.y - h.y2 < c.size * 3 && h.x < c.x2 && h.x2 > c.x));
  const heads = all.filter(c => OWN.test(c.text) && c.w < p.width * 0.5), theirs = c => heads.some(h => h === c || c.y > h.y && c.x < h.x2 && c.x2 > h.x && !ABOUT.test(c.text) && (c.y - h.y2 < c.size * 3 || c.size > h.size * 0.8 && all.some(o => o !== c && o.y > h.y && o.y < c.y && c.y - o.y2 < c.size * 3 && Math.abs(o.x - c.x) < 14 && Math.abs(o.size - c.size) < 0.3 && !ABOUT.test(o.text))));
  const found = all.filter(c => {
    if (theirs(c) || abstract(c)) return false;
    // A copyright notice at the outer edge, beside the title, the names and the abstract.
    if (legal(c) && c.x > p.width * 0.75 && all.filter(m => m.w > p.width * 0.3 && m.x2 < c.x - 5).reduce((s, m) => s + Math.max(0, Math.min(m.y2, c.y2) - Math.max(m.y, c.y)), 0) > (c.y2 - c.y) * 0.4) return true;
    if (labels.some(q => q === c || c.y > q.y && c.y - q.y2 < c.size * 2.5 && c.x < q.x2 && c.x2 > q.x && c.size < body * 0.95)) return false; // a caption and what stands under it
    if (c.size > body * 1.25 || ((c.bits.length < 2 || c.text.length < 25) && !ABOUT.test(c.text))) return false;
    const beside = prose.filter(m => m !== c && (m.x > c.x2 + 5 || m.x2 < c.x - 5) && c.w < m.w * 0.7), tall = c.y2 - c.y;
    if (beside.reduce((s, m) => s + Math.max(0, Math.min(m.y2, c.y2) - Math.max(m.y, c.y)), 0) < tall * 0.6) return false;
    const inner = all.some(o => o !== c && o.bits.length > 1 && Math.min(o.y2, c.y2) - Math.max(o.y, c.y) > 0 && (beside[0].x > c.x ? o.x2 < c.x : o.x > c.x2) && !ABOUT.test(o.text));
    // Cells of a table: other short pieces in the same print stand on the same lines, on this side of the text.
    const near = all.filter(o => o !== c && !beside.includes(o) && Math.abs(o.size - c.size) < 0.3 && (beside[0].x > c.x) === (beside[0].x > o.x)), rows = c.bits.filter(b => near.some(o => o.bits.some(q => Math.abs(q.y - b.y) < 1.5)));
    if (rows.length > 1 && rows.length > c.bits.length * 0.5) return false;
    return !inner && (c.size < body * 0.93 || ABOUT.test(c.text) || c.x < p.width * 0.12 && c.x2 < p.width * 0.36 || c.x > p.width * 0.66);
  });
  // What stands under such a note in the same type is one too.
  found.push(...all.filter(c => !found.includes(c) && legal(c) && found.some(f => f.bits.length > 1 && Math.abs(f.x - c.x) < 2 && Math.abs(f.size - c.size) < 0.3 && c.y > f.y)));
  return found.flatMap(c => c.bits.flatMap(b => b.items)).flatMap((i, _, took) => [i, ...p.items.filter(o => !took.includes(o) && o.size < i.size * 0.85 && /^\s*[\d*†‡§¶#,]{1,5}\s*$/.test(o.str) && o.y < i.y && o.y > i.y - i.size && (Math.abs(o.x + o.w - i.x) < i.size * 0.6 || Math.abs(i.x + i.w - o.x) < i.size * 0.3))]).filter((i, n, all) => all.indexOf(i) === n);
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
// A small fraction inside a sentence: what stands over its bar becomes raised, what stands under it lowered, with the bar between
// them, and large brackets come down to the line. Without this its letters would end up beside the sentence.
function flattenFractions(p, body) {
  const bars = (p.art || []).filter(a => !a.image && a.y2 - a.y < 1.5 && a.x2 - a.x > 3 && a.x2 - a.x < body * 14); if (!bars.length || bars.length > 200) return p;
  const moved = new Map(), added = [], at = i => moved.get(i) || i, small = i => i.size < body * 0.85 && i.str.trim(), mid = i => i.x + i.w / 2;
  for (const b of bars) {
    const near = p.items.filter(i => i.str.trim() && i.y > b.y - body * 3 && i.y < b.y + body * 3);
    const base = near.filter(i => Math.abs(i.size - body) < body * 0.12 && i.y > b.y + body * 0.05 && i.y < b.y + body * 0.6), row = base.filter(i => i.x > b.x - body * 32 && i.x < b.x2 + body * 32);
    const y = row.length ? row.map(i => i.y).sort((a, c) => a - c)[row.length >> 1] : 0;
    const said = row.flatMap(i => i.str.trim().split(' ')), next = row.some(i => /^\p{Ll}{2,}/u.test(i.str.trim()) && i.x > b.x2 - 1 && i.x - b.x2 < body * 0.8); // the last line of a paragraph can have two words only: "dV/dt by introducing m:"
    if (said.filter(t => /^[(“]?\p{L}{3,}[.,;:]?$/u.test(t)).length < 3 && !(next && said.filter(t => /^\p{Ll}{2,}[.,;:]?$/u.test(t)).length > 1) || !row.some(i => i.x + i.w < b.x + 1 && b.x - i.x - i.w < body * 2.5 || i.x > b.x2 - 1 && i.x - b.x2 < body * 2.5)) continue;
    const inside = near.filter(i => small(i) && mid(i) > b.x - 1 && mid(i) < b.x2 + 1), over = inside.filter(i => i.y <= b.y + 0.5 && i.y > b.y - body * 0.9), under = inside.filter(i => i.y > b.y + 1.5 && i.y - i.size < b.y + body * 0.6);
    if (!over.length || !under.length || inside.some(i => /\p{L}{5}/u.test(i.str)) || over.length + under.length > 24 || row.some(i => i.x < b.x2 - 1 && i.x + i.w > b.x + 1)) continue;
    const place = (list, x, x2, up) => { const l = Math.min(...list.map(i => i.x)), r = Math.max(...list.map(i => i.x + i.w)), k = (x2 - x) / Math.max(r - l, 1); for (const i of list) moved.set(i, { ...i, x: x + (i.x - l) * k, w: i.w * k, y: y + up, tied: true }); };
    const w = b.x2 - b.x; place(over, b.x, b.x + w * 0.44, -body * 0.32); place(under, b.x + w * 0.56, b.x2, body * 0.16);
    added.push({ ...row[0], str: '⁄', x: b.x + w * 0.46, w: w * 0.08, y, link: false });
    for (const i of near) if (!small(i) && !row.includes(i) && /^[()[\]{}ˆˇ˜¯˙^~]$/.test(i.str.trim()) && Math.abs(i.y - y) < body * 1.4 && Math.min(Math.abs(i.x - b.x2), Math.abs(i.x + i.w - b.x)) < body * 6 && !base.some(o => at(o) !== i && o.x < i.x + i.w - 0.5 && o.x + o.w > i.x + 0.5 && /[()[\]{}]/.test(i.str))) moved.set(i, { ...i, y: /[()[\]{}]/.test(i.str) ? y : i.y });
  }
  return moved.size ? { ...p, items: [...p.items.map(at), ...added] } : p;
}
// The sum sign of a formula in a sentence hangs from a height of its own, over the line. It comes down to its line, and its limits with it.
function lowerSums(p, body) {
  const moved = new Map();
  for (const s of p.items) {
    if (!/^\s*[∑∏⋃⋂∐]\s*$/.test(s.str) || s.size < body * 0.85) continue;
    const base = p.items.filter(i => i !== s && Math.abs(i.size - body) < body * 0.12 && i.y - s.y > body * 0.4 && i.y - s.y < body * 1.2 && i.x > s.x - body * 32 && i.x < s.x + body * 32 && i.str.trim()), left = base.filter(i => i.x + i.w < s.x + 1), right = base.filter(i => i.x > s.x + s.w - 1);
    const b = right.find(i => i.x - s.x - s.w < body * 2.5); if (!b || !left.length) continue;
    const row = base.filter(i => Math.abs(i.y - b.y) < 0.8), said = row.flatMap(i => i.str.trim().split(' ')).filter(t => /^[(“]?\p{L}{3,}[.,;:]?$/u.test(t)).length;
    if (said < 3 || row.some(i => i.x < s.x + s.w - 1 && i.x + i.w > s.x + 1) || p.items.some(i => i !== s && Math.abs(i.y - s.y) < 1 && Math.abs(i.size - s.size) < 0.5 && Math.abs(i.x - s.x) < body * 4 && /[\p{L}\d]/u.test(i.str))) continue;
    moved.set(s, { ...s, y: b.y });
  }
  return moved.size ? { ...p, items: p.items.map(i => moved.get(i) || i) } : p;
}

// Look at the rows themselves: somewhere on the page many rows in a run leave the same strip white, with lines of prose on both
// sides of it. That holds for a page of small print too, and for one that is half filled by a wide title or table.
function proseGutter(page) {
  const rows = []; for (const i of [...page.items].filter(i => i.str.trim()).sort((a, b) => a.y - b.y)) { const r = rows.at(-1); if (r && Math.abs(r.y - i.y) < 2) r.items.push(i); else rows.push({ y: i.y, items: [i] }); }
  const all = [];
  for (let x = page.width * 0.38; x <= page.width * 0.62; x += 2) {
    let run = [], n = 0, from = null; const sides = [];
    const done = () => {
      const L = run.filter(r => r.l), R = run.filter(r => r.r); if (L.length < 7 || R.length < 7) return;
      const left = Math.min(...L.map(r => r.l.x)), right = Math.max(...R.map(r => r.r.x2)), a = R.map(r => r.r.x).sort((p, q) => p - q)[R.length >> 3], wide = (q, w) => q.filter(o => o.full > w * 0.8).length / q.length;
      const l = wide(L.map(r => r.l), x - left), t = wide(R.map(r => r.r), right - Math.max(a, Math.min(a + 22, median(R.map(r => r.r.x))))), shared = R.filter(r => Math.abs(r.r.x - a) < 1.5 || Math.abs(r.r.x - a) < 22 && r.r.x > a).length / R.length;
      if (l > 0.5 && t > 0.5 && shared > 0.7) { n += Math.min(L.length, R.length); sides.push([Math.max(...L.map(r => r.l.x2)), Math.min(...R.map(r => r.r.x))]); }
    };
    for (const r of rows) {
      const cross = r.items.some(i => i.x < x - 2 && i.x + i.w > x + 2);
      const L = r.items.filter(i => i.x + i.w <= x + 2), R = r.items.filter(i => i.x >= x - 2), side = q => q.length ? { x: Math.min(...q.map(i => i.x)), x2: Math.max(...q.map(i => i.x + i.w)), full: q.reduce((s, i) => s + i.w, 0) } : null;
      if (cross) { if (run.length) done(); run = []; } else run.push({ l: side(L), r: side(R) });
    }
    done();
    if (n >= 10) all.push({ x, n, l: Math.max(...sides.map(s => s[0])), r: Math.min(...sides.map(s => s[1])) });
  }
  // Numbers that hang in front of the right column leave a white strip behind them too. The first strip is the real one.
  const most = Math.max(...all.map(a => a.n)), top = all.find(a => a.n === most), best = all.find(a => a.n > most * 0.5 && top.x - a.x < 40);
  return best && best.r > best.l + 3 ? (best.l + best.r) / 2 : null;
}

// Join pieces that share a baseline into lines; small raised pieces become superscripts.
// Some journals print captions in a wide side margin, and the text beside it. Where does the text begin on most pages?
function textEdge(pages, body) {
  const edges = pages.map(p => { const m = new Map(); for (const i of p.items) if (Math.abs(i.size - body) < body * 0.06 && i.str.trim()) { const k = Math.round(i.x); m.set(k, (m.get(k) || 0) + 1); } const top = [...m].sort((a, b) => b[1] - a[1])[0]; return top?.[1] > 9 && top[0] > p.width * 0.2 && top[0] < p.width * 0.42 ? top[0] : null; });
  const known = edges.filter(Boolean).sort((a, b) => a - b), x = known[known.length >> 1]; return known.length > 2 && known.filter(e => Math.abs(e - x) < 2).length > pages.length * 0.6 ? x : null;
}
// What stands left of that edge on a row of the text is no part of the row.
function besideText(p, edge) {
  if (!edge) return [];
  const at = p.items.filter(i => i.str.trim() && Math.abs(i.x - edge) < 2.5); return p.items.filter(i => i.str.trim() && i.x + i.w < edge - i.size * 0.6 && at.some(o => Math.abs(o.y - i.y) < 1.5));
}
const SENT = /^(?:https?:\/\/(?:dx\.)?doi\.org\/\S+|(?:received|revised|accepted|published(?: online)?):? \d{1,2} \p{L}+ \d{4})$/iu;
function makeLines(page, gutter, body, pageNo, split) {
  const rows = [], reach = it => split && !/\p{L}{2}/u.test(it.str) && it.str.trim().length < 9 ? 1.9 : 0.8;
  const HAT = /^\s*[▯ˆˇ˜¯˙^~]\s*$/, MAIL = /^\s*[✉🖂]\s*$/u, late = i => HAT.test(i.str) || MAIL.test(i.str) ? 1 : 0; // an accent has to find its letter
  for (const it of [...page.items].sort((a, b) => b.size - a.size || late(a) - late(b) || a.y - b.y)) {
    const near = r => r.items.some(o => it.x < o.x + o.w + r.size && it.x + it.w > o.x - r.size);
    const hat = HAT.test(it.str); // an accent set as a sign of its own, over a letter
    const fits = rows.filter(r => (Math.abs(r.y - it.y) < 1.5 || MAIL.test(it.str) && r.y - it.y > 0 && r.y - it.y < r.size * 0.5 && r.items.some(o => it.x > o.x + o.w - 1 && it.x < o.x + o.w + r.size * 1.6) || (hat && Math.abs(r.y - it.y) < r.size * 0.45 && r.items.some(o => /\p{L}/u.test(o.str) && it.x < o.x + o.w + 1 && it.x + it.w > o.x - 1)) ||
      (it.size < r.size * 0.92 && it.y > r.y - r.size * 0.68 && it.y < r.y + r.size * (r.items.some(o => o.size < r.size * 0.92 && o.y < r.y - 1 && Math.abs(o.x - it.x) < 1) ? 0.5 : 0.42) && // a letter under a raised one hangs a little lower
        
        r.items.some(o => it.x < o.x + o.w + r.size * reach(it) && it.x + it.w > o.x - r.size * (/^\p{L}{2}/u.test(it.str) && !it.tied ? 0.2 : reach(it) * (split ? 1.6 : 1))))));
    const row = fits.find(near) || (split && it.str.trim().length < 9 && fits.find(r => Math.abs(r.y - it.y) >= 1.5)) || fits.find(r => Math.abs(r.y - it.y) < 1.5) || (split && fits[0]);
    if (row) row.items.push(it); else rows.push({ y: it.y, size: it.size, items: [it] });
  }
  // A caption in the margin, and on the same height, far to the right of it, small letters of the drawing.
  for (const q of [...rows]) {
    const its = q.items.filter(i => i.str.trim()).sort((a, b) => a.x - b.x), k = its.findIndex((i, n) => n && i.x - its[n - 1].x - its[n - 1].w > q.size * 2.5);
    if (k > 0 && its.slice(0, k).some(i => Math.abs(i.size - q.size) < 0.2) && its.slice(k).every(i => i.size < q.size * 0.85) && /\p{L}{3}/u.test(its.slice(0, k).map(i => i.str).join(' '))) { const tail = its.slice(k); q.items = q.items.filter(i => !tail.includes(i)); rows.push({ y: tail[0].y + 0.01, size: Math.max(...tail.map(i => i.size)), items: tail }); }
  }
  // "becomes:" and, far to the right of it, the tall brackets of the equation below.
  for (const q of [...rows]) {
    const its = [...q.items].sort((a, b) => a.x - b.x), k = its.findLastIndex(i => !/^[\s()[\]{}|]*$/.test(i.str)) + 1, tail = its.slice(k);
    if (k && tail.length && tail.map(i => i.str).join('').replace(/\s/g, '').length > 2 && /\p{L}{3}/u.test(its[k - 1].str) && tail[0].x - its[k - 1].x - its[k - 1].w > q.size) { q.items = its.slice(0, k); rows.push({ y: tail[0].y + 0.01, size: tail[0].size, items: tail }); }
  }
  // Tall brackets hang from a height of their own, over the line of text they stand in: "the set {(xi, yi)}".
  for (const q of rows) for (const b of q.items.filter(i => /^\s*[()[\]{}|]\s*$/.test(i.str))) {
    const r = rows.find(r => r !== q && r.y - b.y > b.size * 0.35 && r.y - b.y < b.size * 1.1 && (r.items.map(i => i.str).join(' ').match(/\p{L}{3,}/gu) || []).length > 2 && !r.items.some(i => i.x < b.x + b.w - 1 && i.x + i.w > b.x + 1) && r.items.some(i => !/[([{]/.test(b.str) && Math.abs(i.x + i.w - b.x) < b.size * 0.4 || !/[)\]}]/.test(b.str) && Math.abs(b.x + b.w - i.x) < b.size * 0.4)); // an opening one needs a word after it, a closing one a word before it
    if (r) { r.items.push(b); q.items = q.items.filter(i => i !== b); }
  }
  // "8.2 * A663": the sign hangs a little under or over its line.
  for (const q of rows) if (q.items.length && q.items.every(i => /^\s*[*∗·×]\s*$/.test(i.str))) for (const b of [...q.items]) {
    const r = rows.find(r => r !== q && Math.abs(r.y - b.y) < b.size * 0.4 && Math.abs(r.size - b.size) < 0.3 && r.items.some(i => /\d\s*$/.test(i.str) && Math.abs(i.x + i.w - b.x) < b.size * 0.4) && r.items.some(i => Math.abs(b.x + b.w - i.x) < b.size * 0.4) && !r.items.some(i => i.x < b.x + b.w - 1 && i.x + i.w > b.x + 1));
    if (r) { r.items.push(b); q.items = q.items.filter(i => i !== b); }
  }
  // The raised letter after such a bracket, alone on its height: "{(xi, yi)}n".
  for (const q of rows) if (q.items.length === 1 && q.items[0].str.trim().length < 3) {
    const b = q.items[0], r = rows.find(r => r !== q && b.size < r.size * 0.8 && r.y - b.y > r.size * 0.4 && r.y - b.y < r.size * 0.75 && r.items.some(i => /[)\]}|]\s*$/.test(i.str) && Math.abs(i.x + i.w - b.x) < 1.5) && !r.items.some(i => i.size > b.size + 0.5 && i.x < b.x + b.w - 1 && i.x + i.w > b.x + 1));
    if (r) { r.items.push(b); q.items = []; }
  }
  // A piece of the row set a little higher: "…, Nobutoshi Nawa2" and "*, Yui Yamaoka". It fills a gap of the row, or goes on at its end.
  for (const r of rows) for (const q of rows) if (r !== q && r.items.length && q.items.length && q.y !== r.y && Math.abs(q.y - r.y) < r.size * 0.2 && Math.abs(q.size - r.size) < 0.3 && q.items.length <= r.items.length &&
    q.items.some(o => r.items.some(i => Math.abs(i.x + i.w - o.x) < r.size * 0.4 || Math.abs(o.x + o.w - i.x) < r.size * 0.4)) && !q.items.some(o => r.items.some(i => i.x < o.x + o.w - 1 && i.x + i.w > o.x + 1))) { r.items.push(...q.items); q.items = []; }
  for (let i = rows.length - 1; i >= 0; i--) if (!rows[i].items.length) rows.splice(i, 1);
  // A caption beside a table or picture is no part of its rows.
  const zones = partsOf(page, ['picture', 'table']), zone = i => zones.findIndex(q => i.x + i.w / 2 > q.x && i.x + i.w / 2 < q.x2 && i.y > q.y && i.y - i.size < q.y2);
  const lines = [], strips = page.strips;
  // Where the lines of the right column begin.
  const starts = new Map(); if (gutter) for (const i of page.items) if (i.x > gutter - 4 && i.x < gutter + 24 && i.str.trim().length > 2) { const k = Math.round(i.x); starts.set(k, (starts.get(k) || 0) + 1); }
  const edge = [...starts].sort((a, b) => b[1] - a[1])[0], begins = x => edge && edge[1] > 7 && Math.abs(x - edge[0]) < 1.6;
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    // Where every word is a piece of its own, the white between columns is wider than the white between words.
    const whites = row.items.slice(1).map((i, k) => i.x - row.items[k].x - row.items[k].w).filter(g => g > row.size * 0.12), word = whites.length > 2 ? median(whites) : 0;
    let cur = []; const at = strips && row.y >= strips.y && row.y <= strips.y2 ? strips.xs : gutter ? [gutter] : [];
    const flush = () => { if (cur.length) lines.push(lineOf(cur, row, pageNo)); cur = []; };
    for (const it of row.items) {
      const p = cur[cur.length - 1];
      if (p) {
        const end = p.x + p.w, gap = it.x - end;
        if (p.block !== it.block && p.block != null && it.block != null) flush();
        else if (split && gap > row.size * 1.2 && SENT.test(cur.map(i => i.str.trim()).join(' '))) flush(); // the dates in a narrow column, close to the names of the authors
        else if (split && gap > row.size * (Math.min(p.size, it.size) < Math.max(p.size, it.size) * 0.6 && /\p{L}{2}/u.test(it.str) && /\p{L}{2}/u.test(p.str) ? 0.2 : Math.abs(p.size - it.size) > Math.max(p.size, it.size) * 0.1 && /\p{L}{2}/u.test(it.str) && /\p{L}{2}/u.test(p.str) ? 0.9 : 2.5)) flush();
        else if (zones.length && gap > row.size * 0.9 && zone(p) !== zone(it)) flush();
        else if (!split && gap > row.size * 2 && Math.abs(p.size - it.size) > Math.max(p.size, it.size) * 0.15 && Math.abs(p.y - it.y) > 0.3 && /\p{L}{3}/u.test(it.str) && /\p{L}{3}|\d{4}/u.test(p.str) && cur.map(i => i.str).join('').replace(/\P{L}/gu, '').length > 11) flush(); // small print in the white beside the text, almost on the same height
        else if (at.some(g => end <= g + 4 && it.x >= g - 4) && gap > row.size * (strips ? 0.3 : 0.6) && (gap > row.size || gap > word * 1.3 || begins(it.x))) flush();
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
  const by = new Map(), lettered = items.filter(i => /\p{L}{2}/u.test(i.str)); for (const i of lettered.length ? lettered : items) by.set(i.size, (by.get(i.size) || 0) + i.str.length);
  row = { y: row.y, size: [...by].sort((a, b) => b[1] - a[1])[0][0] };
  let text = '', cells = 1; const marks = [];
  const main = items.filter(i => i.size > row.size * 0.85);
  const base = median(main.map(i => i.y)) || row.y;
  const runs = letterRuns(items), urls = runs.filter(r => r.url), first = runs[0]?.i === 0 && !runs[0].url ? runs[0] : null;
  // A line set so tight that its words stand hardly apart. Pieces of one word have no space at all between them.
  const whole = i => /^\p{L}{4,}[,;.]?$/u.test(i.str.trim()), close = items.slice(1).map((i, k) => whole(items[k]) && whole(i) ? (i.x - items[k].x - items[k].w) / row.size : 0).filter(g => g > 0.07 && g < 0.15), tight = close.length > 1 && Math.max(...close) - Math.min(...close) < 0.03;
  let prev = null, lead = null;
  for (const [n, it] of items.entries()) {
    let s = urls.some(r => n >= r.i && n <= r.j) ? it.str.trim() : it.str;
    if (prev) {
      const gap = it.x - (prev.x + prev.w);
      if (gap > row.size * 1.4) cells++;
      const stop = /\p{Ll}[.!?]$/u.test(text) && /^\p{Lu}\p{Ll}/u.test(s) && gap > row.size * 0.06 || it.spaced && gap > 0.2 && /\p{Ll}$/u.test(text) && /^\p{Lu}\p{Ll}/u.test(s) || it.spaced && gap > row.size * 0.06 && /\p{Ll}{3}$/u.test(text) && /^\p{Lu}\d/u.test(s);
      // "Table 1", "Fig. 4", "P value" with a space of its own that is very narrow.
      const thin = it.spaced && gap > row.size * 0.06 && Math.abs(prev.size - it.size) < 0.1 && !it.math && !prev.math && (/(?:\p{Ll}{2}|\p{L}\p{Ll}\.)$/u.test(text) && /^\d/.test(s) || /(?:^|[^\p{L}\d])\p{Lu}$/u.test(text) && prev.italic && !it.italic && /^\p{Ll}{3}/u.test(s));
      if ((gap > row.size * 0.14 || stop || thin || tight && gap > row.size * 0.07 && whole(prev) && whole(it)) && !/\s$/.test(text) && !/^\s/.test(s)) text += ' ';
    } else s = s.trimStart();
    const start = text.length; text += s;
    const small = it.size < row.size * 0.92;
    const add = t => { const l = marks[marks.length - 1]; const q = marks.findLast(m => m.t === t);
      if (q && text.slice(q.e, start).trim() === '') q.e = text.length; else marks.push({ s: start, e: text.length, t }); };
    if (small && it.y < base - row.size * 0.15) { add('sup'); if (it.link) add('link'); } else if (small && it.y > base + 1) add('sub');
    if (it.italic) add('i'); if (it.bold) add('b');
    if (it.sign) marks.push({ s: text.length - s.trimStart().length, e: text.length, t: 'sign', size: row.size, low: it.sign.y2 - it.y, crop: { page, ...it.sign } });
    if (first && n === first.j) lead = { raw: text.length, text: first.text, all: n === items.length - 1 };
    prev = it;
  }
  // "T A B L E 1", printed with wide letters
  const wide = text.match(/^(?:T\s*A\s*B\s*L\s*E|F\s*I\s*G(?:\s*U\s*R\s*E)?|S\s*C\s*H\s*E\s*M\s*E)(?=\s*\d)/i);
  if (wide && /\s/.test(wide[0])) { const label = wide[0].replace(/\s/g, ''), cut = wide[0].length - label.length; text = label + text.slice(wide[0].length); for (const m of marks) { m.s = Math.max(0, m.s - cut); m.e = Math.max(m.s, m.e - cut); } if (lead) lead = null; }
  const len = items.reduce((s, i) => s + i.str.length, 0) || 1;
  const share = k => items.reduce((s, i) => s + (i[k] ? i.str.length : 0), 0) / len;
  const x = items[0].x, x2 = Math.max(...items.map(i => i.x + i.w));
  const end = text.trimEnd().length;
  return { items, page, lead, tail: urls.some(r => r.j === items.length - 1), y: base, high: Math.min(...items.map(i => i.y - i.size)), low: Math.max(...items.map(i => i.y + i.size * 0.3)), x, x2, w: x2 - x, size: row.size, text: text.slice(0, end), cells,
    marks: marks.map(m => ({ ...m, e: Math.min(m.e, end) })).filter(m => m.e > m.s),
    bold: share('bold') > 0.8, italic: share('italic') > 0.8, mono: share('mono') > 0.8,
    math: !STATS.test(text) && (numbered(items) || share('math') > 0.25 || (text.match(/[=∑∫√∂≤≥≈∈×±]|[\u{1D400}-\u{1D7FF}]/gu) || []).length / len > 0.12) };
}

// An equation on a line of its own ends with its number, far to the right: "R = H + S      (3)".
function numbered(items) {
  let k = items.length, no = ''; while (k > 1 && no.length < 7 && !/^\(/.test(no.trim())) no = items[--k].str + no;
  if (!/^\s*\((?:\d{1,3}|[A-Z]\.?\d{1,2}|\d{1,2}\.\d{1,2})[a-z]?\)\s*$/.test(no)) return false;
  const before = items.slice(0, k).filter(i => i.str.trim()), end = Math.max(...before.map(i => i.x + i.w)), text = before.map(i => i.str).join(' ');
  return items[k].x - end > items[k].size * 2 && /[=≈≤≥<>∝→∈≡]/.test(text) && (text.match(/(?:^|\s)\p{Ll}{4,}(?=\s|$)/gu) || []).length < 4;
}

// Which lines open a caption. "Fig. 1. Title" says so itself. "Table 1 Title", without a full stop, looks like a sentence
// about the table, so it needs a bold label or small print. A line in the middle of a paragraph is never a caption.
const SHORTS = /^(?:abbreviations?\s*:|[\p{L}\d/-]{1,12}\s?[,:=] [^;.]{3,70}; [\p{L}\d/-]{1,12}\s?[,:=] )/iu;
const SAYS = /^(?:shows?|presents?|lists?|summari[sz]es?|displays?|illustrates?|provides?|gives?|describes?|depicts?|reports?|demonstrates?|compares?|contains?|includes?|indicates?|is|are|and|was|were|reveals?|details?|outlines?)\b/;
const DANGLES = /(?:^|\s)(?:in|see|and|of|from|with|by|to|the|as|or|on|at)$/;
function markCaptions(p, body, prev) {
  const before = (p, l) => { const q = l.col === 2 ? p.lines.filter(o => o.col === 1) : (prev?.lines || []).filter(o => o.col === (prev.gutter ? 2 : 0)); return q.filter(o => Math.abs(o.size - l.size) < 0.3).sort((a, b) => a.y - b.y).at(-1); };
  for (const l of p.lines) {
    const m = l.text.match(LABEL); l.cap = false;
    if (m && (ONWARD.test(l.text) || FROM.test(l.text) && p.lines.some(o => o !== l && !FROM.test(o.text) && CAPTION_TEXT.test(o.text) && o.text.match(LABEL)?.[0] === m[0]))) continue;
    if (SKETCH.test(l.text) && partsOf(p, ['picture'], 0.4).some(q => q.y2 - q.y > body * 5 && l.x < q.x2 && l.x2 > q.x - p.width * 0.2 && (Math.abs(q.y - l.y) < body * 6 || Math.abs(l.y - l.size - q.y2) < body * 3))) { l.cap = true; continue; }
    if (!m) continue;
    if (l.odds) { // the page model decides. It calls a repeated label over the rest of a table or picture part of that, but the label has to open it.
      const rest = l.text.slice(m[0].length).trim(); l.cap = l.odds[4] > 0.5 || l.sure < 0.8 && /^[.:|–—]?\s*$/.test(rest) || /^[\s.:|(–—]*(?:cont(?:inued|d|\.)|(?:see |for )?(?:the )?(?:caption|legend)\b)/i.test(rest);
      // A long caption close to a table that has no other.
      if (!l.cap && l.odds[0] < 0.6 && /^tab/i.test(m[0].trim()) && /^[.:|]/.test(l.text.slice(m[0].length)) && !p.lines.some(o => o !== l && LABEL.test(o.text) && o.odds?.[4] > 0.5)) { const rows = p.lines.filter(o => o.like === 'table' && o.sure < 0.1); l.cap = rows.length > 5 && rows.some(o => Math.abs(o.y - l.y) < l.size * 4); }
      continue;
    }
    // Without the model, rules.
    const bold = l.marks.some(k => k.t === 'b' && k.s === 0 && k.e >= m[0].length), rest = l.text.slice(m[0].length).trim();
    // "Figure 4.7(c) shows" and "Fig. 4.3.7 and Fig. 4.3.8 represent" are sentences: the full stop belongs to the number.
    const part = rest.match(/^((?:\.\d+)*)[a-z]?(?:\s?\([a-z](?:\s?[-–,&]\s?[a-z])*\))*(?=\s|$)/)?.[0] || '', said = rest.slice(part.length).trim();
    if (part && !bold && l.size > body * 0.95 && (SAYS.test(said) || /^\.\d/.test(part) && /^(?:\p{Ll}{2,}|[,;)])/u.test(said))) continue;
    const plain = CAPTION_TEXT.test(l.text) && (l.size < body * 0.97 || l.bold || /^\S+\s*\S+?\s*[.:|–—]/.test(l.text));
    // Right over, under or beside something that the layout pass saw, such a line is a label too.
    const by = /^(?:\p{Lu}|\(|[.:|–—]|- |$)/u.test(rest) && partsOf(p, ['table', 'picture'], 0.4).some(q => { const x = Math.min(l.x2, q.x2) - Math.max(l.x, q.x); return x > 15 ? (Math.abs(l.y - l.size - q.y2) < body * 2.2 || (q.y - l.y > -body * 0.5 && q.y - l.y < body * 7.6)) : x < 5 && Math.max(q.x - l.x2, l.x - q.x2) < 40 && l.y > q.y - body && l.y < q.y2 + body; });
    // "FIGURE 1 Flow chart", in capitals, is never the start of a sentence.
    const loud = /^\W*(?:FIGURE|TABLE|SCHEME|FIG\.?) \d/.test(l.text) && /^\W*(?:\p{Lu}|$)/u.test(rest), under = l.size < body * 0.95 && !/^\W*\p{Ll}{2}/u.test(rest) && partsOf(p, ['table', 'picture'], 0.4).some(q => Math.min(l.x2, q.x2) - Math.max(l.x, q.x) > 15 && (Math.abs(l.y - l.size - q.y2) < body * 3.6 || q.y - l.y > -body * 0.5 && q.y - l.y < body * 3));
    // "Table S1" and "Extended Data Fig. 2" are mostly mentions of another file. They need a picture or table next to them.
    if ((/\p{L}[.-]?\d+$/u.test(m[0]) || /^\W*(?:ext|sup)/i.test(m[0])) && (!by && !under && !(bold && l.size < body * 0.95) || p.lines.some(o => Math.abs(o.x - l.x) < 3 && l.y - o.y > 1 && l.y - o.y < l.size * 1.6 && Math.abs(o.size - l.size) < 0.3))) continue;
    if (/^[\d.]*[),;]/.test(rest)) continue; // "see Figure 1.3) was developed" at the start of a line
    // The first line of a block in small print, also when the title starts with a small letter: "Fig. 2 circARHGAP10 was found".
    const tops = l.size < body * 0.96 && !SAYS.test(rest) && !p.lines.some(o => o.col === l.col && l.y - o.y > 1 && l.y - o.y < body * 1.9) && p.lines.some(o => o.x < l.x + 3 && o.x > l.x - 3 && o.y - l.y > 1 && o.y - l.y < body * 1.5 && Math.abs(o.size - l.size) < 0.3);
    if (!tops && !plain && !bold && !by && !loud && !under && !(l.size < body * 0.95 && /^\p{Lu}/u.test(rest))) continue;
    if (SAYS.test(rest) && l.size > body * 0.95) continue; // "Table 1 shows" with a bold label
    const col = p.cols[l.col], midway = Math.abs(l.size - body) < body * 0.06 && p.lines.some(o => o !== l && o.col === l.col && l.y - o.y > 1 && l.y - o.y < body * (p.airy ? 2.6 : 1.8) && (!bold || DANGLES.test(o.text)) &&
      Math.abs(o.size - l.size) < 0.3 && o.w > (col?.w || p.width * 0.8) * 0.7 && !/[.!?:]['”"’)\]]*$/.test(o.text));
    // Or it is the first line of a column, and the column or page before it ends with "as shown in".
    const lead = !TABCAP.test(l.text) && l.y < p.height * 0.13 && Math.abs(l.size - body) < body * 0.06 && !partsOf(p, ['table', 'picture'], 0.4).some(q => q.x < l.x2 && q.x2 > l.x && q.y < p.height * 0.4) && !p.lines.some(o => o.col === l.col && o.y < l.y - 1 && o.y > p.height * 0.06), last = lead && before(p, l);
    l.cap = !midway && !(last && DANGLES.test(last.text) && Math.abs(last.size - l.size) < 0.3);
  }
}

// The steps of an algorithm, "1: Input", "2: for each", "3: end for", are lines of code in any type.
function markSteps(p) {
  for (const col of new Set(p.lines.map(l => l.col))) {
    const ls = p.lines.filter(l => l.col === col).sort((a, b) => a.y - b.y); let run = [], next = 0;
    const done = () => { if (run.filter(k => /^\d{1,2}:\s/.test(ls[k].text)).length > 3) for (let k = run[0]; k <= run.at(-1); k++) ls[k].mono = true; run = []; };
    ls.forEach((l, k) => {
      const no = +(l.text.match(/^(\d{1,2}):\s/)?.[1] ?? -1);
      if (no >= 0 && run.length && no === next && l.y - ls[run.at(-1)].y < l.size * 9) { run.push(k); next++; } else if (no >= 0) { done(); run = [k]; next = no + 1; }
    });
    done();
  }
}

// Contents, lists of figures and lists of tables in a book: entries of one or many lines that end at the same edge with a page number, most after a row of dots.
const LEADER = /(\.\s?){6,}\s*[\divxl]*$/i, LISTING = /^(?:[\divxl]+\s+)?(?:(?:table of )?contents|lists? of [\p{L} ]{4,40}|(?:figures|tables))(?:\s+[\divxl]+)?$/iu, ENTRY = /^(?:(?:figure|fig\.|table|chapter|appendix)\s+)?(?:\d{1,2}|[A-Z])(?:[.-]\d{1,3})*[.:]?\s+\S/i;
function printedLists(pages) {
  const out = new Set(); let before = false;
  for (const p of pages) {
    const lines = [...p.lines].sort((a, b) => a.y - b.y || a.x - b.x), dots = lines.filter(l => LEADER.test(l.text) && /[\divxl]$/i.test(l.text)), edge = l => l.x + l.w, was = before; before = false;
    const right = dots.map(edge).sort((a, b) => a - b)[dots.length >> 1], even = dots.filter(l => Math.abs(edge(l) - right) < 5); if (even.length < (was ? 1 : 3) || even.length < dots.length * 0.7) continue;
    // Lines that end with a page number at that edge also end an entry: long titles leave no room for dots.
    const left = Math.min(...even.map(l => l.x)), mine = lines.filter(l => l.x > left - l.size * 4 && edge(l) < right + 5), ends = i => Math.abs(edge(mine[i]) - right) < 5 && (LEADER.test(mine[i].text) || /\s(?:\d{1,4}|[ivxl]+)$/.test(mine[i].text));
    let last = -1;
    for (let i = 0; i < mine.length; i++) if (ends(i)) {
      let a = i; while (a > last + 1 && i - a < 24 && !(last < 0 && !was && ENTRY.test(mine[a].text))) a--;
      if (last < 0 && !was && !ENTRY.test(mine[a].text)) a = i;
      if (i - a < 24) for (let k = a; k <= i; k++) out.add(mine[k]);
      last = i;
    }
    // The last entry can end on the next page.
    const tail = mine.slice(last + 1), next = pages[pages.indexOf(p) + 1]; before = true;
    if (tail.length && tail.length < 24 && ENTRY.test(tail[0].text) && next?.lines.filter(l => LEADER.test(l.text) && /[\divxl]$/i.test(l.text)).length > 2) tail.forEach(l => out.add(l));
    for (const l of lines) if (LISTING.test(l.text.trim())) out.add(l);
  }
  return out;
}

// Running headers/footers: text in the page margins that repeats, or a bare page number.
function dropFurniture(pages, body, takes = 0) {
  if (takes) { // the page model decides. Only printed lists of contents are still found by rule.
    const listed = printedLists(pages), removed = [];
    for (const p of pages) p.lines = p.lines.filter(l => { const toc = listed.has(l) || LEADER.test(l.text), gone = toc || l.like === 'furniture' && l.odds[8] > takes; if (gone) removed.push({ page: p.no, text: l.text, ...(toc ? { toc: true } : {}) }); return !gone; });
    return removed;
  }
  const norm = t => t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  // Pages with wide margins print the running title lower: the first or last line, the same words at the same height on three
  // pages. A number at either end goes up with the pages.
  const parts = (t, no) => { const m = t.trim().match(/^(?:page )?(\d{1,4}|[ivxl]+)(?=\s|$)|(?:^|\s)(\d{1,4}|[ivxl]+)$/i), n = m && (m[1] || m[2]); return { words: (n ? t.trim().replace(m[0], '') : t).replace(/\s+/g, ' ').trim().toLowerCase(), step: !n ? null : /\d/.test(n) ? n - no : 'roman' }; };
  const ends = pages.flatMap(p => {
    const by = [...p.lines].sort((x, y) => x.y - y.y), y = by[0]?.y, y2 = by.at(-1)?.y, next = y < p.height * 0.1 ? by.find(l => l.y - y >= 2)?.y : y; // under a line that is taken out anyway
    return by.filter(l => l.y < p.height * 0.18 && (l.y - y < 2 || l.y - next < 2) || y2 - l.y < 2 && l.y > p.height * 0.82).map(l => ({ l, ...parts(l.text, p.no) }));
  });
  const steady = new Set(ends.filter(a => a.l.size < body * 1.15 && ends.filter(b => Math.abs(b.l.y - a.l.y) < 2 && Math.abs(b.l.size - a.l.size) < 0.3 && (b.l.text === a.l.text || b.words === a.words && b.step === a.step)).length > 2).map(a => a.l));
  const edge = (l, p) => l.y < p.height * 0.1 || l.y > p.height * 0.915 || steady.has(l);
  const count = new Map();
  for (const p of pages) for (const k of new Set(p.lines.filter(l => edge(l, p)).map(l => norm(l.text)))) count.set(k, (count.get(k) || 0) + 1);
  const removed = [];
  // Where the text begins on the later pages. What stands well above that, on a line of its own, is a running title.
  const tops = pages.slice(1).map(p => Math.min(...p.lines.filter(l => Math.abs(l.size - body) < body * 0.06 && l.text.length > 35 && (l.text.match(/ \p{Ll}/gu) || []).length > 3 && p.lines.some(o => o.y > l.y + 1 && o.y - l.y < body * 1.7 && Math.abs(o.x - l.x) < body * 2)).map(l => l.y))).filter(isFinite).sort((a, b) => a - b), high = tops.length > 2 ? tops[1] : tops[0] ?? 0;
  const listed = printedLists(pages);
  // "BIBLIOGRAPHY" over every page of a long list is a running title. The first heading stays.
  const tops0 = pages.flatMap(p => { const l = [...p.lines].sort((x, y) => x.y - y.y)[0]; return l && isRefHead(l.text) ? [[p, l]] : []; }), again = new Set(tops0.length > 2 ? tops0.filter(([p, l]) => [1, 2].some(k => pages.find(o => o.no === p.no - k)?.lines.some(q => isRefHead(q.text)))).map(t => t[1]) : []);
  for (const p of pages) p.lines = p.lines.filter((l, _, ls) => {
    if ((l.odds?.[7] > 0.9 || l.odds?.[0] > 0.95) && l.text.length > 45 && !(count.get(norm(l.text)) > 1) && !again.has(l) && !listed.has(l) && !LEADER.test(l.text)) return true; // the page model is sure: an entry with its web address, or text, at the edge of the page
    // The second line of a caption at the top of a page can be the same on two pages.
    if (count.get(norm(l.text)) < 4 && l.text.length > 30 && ls.some(o => LABEL.test(o.text) && o.y < l.y && l.y - o.y < o.size * 3.5 && Math.abs(o.x - l.x) < 2 && Math.abs(o.size - l.size) < 0.3)) return true;
    if (CAPTION_TEXT.test(l.text) && /\p{L}{3}.*\s\p{Ll}{2}/u.test(l.text.replace(LABEL, '')) && !(count.get(norm(l.text)) > 1)) return true; // "Figure 1. The map (made with a.net)." at the foot of a page
    if (/^note: this preprint reports new research that has not been certified by peer review/i.test(l.text)) { removed.push({ page: p.no, text: l.text }); return false; }
    if (p.no === 1 && l.y > p.height * 0.85 && /^published by \p{Lu}/iu.test(l.text) && l.text.length < 160) { removed.push({ page: 1, text: l.text }); return false; }
    if (/^\s*\(?(?:see|continued) (?:figure|fig\.|table)[\w\s.]* on (?:the )?(?:next|following|previous) page\.?\)?\s*$/i.test(l.text)) { removed.push({ page: p.no, text: l.text }); return false; }
    if (/^\s*\(?cont(?:inue|in)?[’']?d(?: on (?:the )?next page)?\)?[\s.…)]*$/i.test(l.text) && l.w < p.width * 0.4 && (l.y > p.height * 0.8 || l.y < p.height * 0.15)) { removed.push({ page: p.no, text: l.text }); return false; }
    if (again.has(l)) { removed.push({ page: p.no, text: l.text }); return false; }
    // Printed contents pages (dotted leaders) are replaced by the reader's own contents list.
    if (listed.has(l) || LEADER.test(l.text)) { removed.push({ page: p.no, text: l.text, toc: true }); return false; }
    if (p.no === 1 && (l.y < p.height * 0.4 || /^(?:a1{6}|(?:doi:? ?)?10\.\d|OPEN ACCESS$)/i.test(l.text)) && (BADGE.test(l.text.trim()) || isBadge(l.text) || /^articleinfo$/i.test(l.text.replace(/\s/g, '')))) { removed.push({ page: 1, text: l.text }); return false; }
    if (l.y > p.height * 0.88 && /(?:©|ª|copyright|\(c\)) ?(?:19|20)\d\d.*(?:published by|the author|elsevier|springer|wiley)|^this is an open access article under the cc by/i.test(l.text) && l.text.length < 220 && !p.lines.some(o => o.y > l.y + 2 && o.w > p.width * 0.3 && Math.abs(o.size - body) < body * 0.06 && !/open access|©|creativecommons/i.test(o.text))) { removed.push({ page: p.no, text: l.text }); return false; }
    if (/^\d{1,2}\s*\|/.test(l.text) && KNOWN.test(l.text.replace(/^\d+\s*\|\s*/, '')) && !(count.get(norm(l.text)) > 1)) return true; // "1 | Introduction" at the top of a page
    if (/[=≈≤≥]/.test(l.text) && !(count.get(norm(l.text)) > 1) && partsOf(p, ['formula'], 0.35).some(q => holds(q, l))) return true; // an equation at the top of a column
    if (/^\p{Ll}/u.test(l.text) && !(count.get(norm(l.text)) > 1) && partsOf(p, ['caption'], 0.5).some(q => holds(q, l)) && ls.some(o => o.y < l.y - 1 && l.y - o.y < l.size * 1.6 && Math.abs(o.x - l.x) < 2 && Math.abs(o.size - l.size) < 0.2 && !/[.!?]$/.test(o.text))) return true; // the last line of a caption: "… created with BioRender.com"
    // Addresses of the journal and the like under or over the text, in other type than the text.
    if ((l.y > p.height * 0.89 || l.y < p.height * 0.08) && (Math.abs(l.size - body) > body * 0.06 || /\|\s*\d+$|^\d+\s*\|/.test(l.text)) && l.text.length < 130 && /(https?:|www\.|doi|\b[\w-]+\.(?:org|com|net)\b|©|\bvol(?:ume|\.)?:?\s*\d|\bissue\b|\bISSN\b|\|\s*\d+$|^\d+\s*\|)/i.test(l.text) && !p.lines.some(o => o.y > l.y + 2 && Math.abs(o.size - body) < body * 0.06 && l.y > p.height / 2)) { removed.push({ page: p.no, text: l.text }); return false; }
    if (!edge(l, p) || CAPTION_TEXT.test(l.text) || (LABEL.test(l.text) && /^\p{Lu}/u.test(l.text.replace(LABEL, '').trim()) && !(count.get(norm(l.text)) > 2))) return true; // "Table 2" at the top of a page is a label, not a header
    // A small line standing alone at the very top of a later page is a running title even if seen once.
    const alone = p.no > 1 && l.y < p.height * 0.1 && l.size < body * 0.92 && !p.lines.some(o => o !== l && Math.abs(o.y - l.y) > 2 && Math.abs(o.y - l.y) < body * 2) ||
      p.no > 1 && l.y < p.height * 0.1 && l.y < high - body * 1.6 && l.text.length < 100 && !ls.some(o => Math.abs(o.y - l.y) > 2 && o.y - l.y < body * 1.6 && o.y > l.y - body * 1.6);
    if (KNOWN.test(l.text) && l.size > body * 1.1 && count.get(norm(l.text)) < 2) return true; // "References" at the top of a page
    const n = norm(l.text);
    const bare = /^[-–—\s]*(page |chapter #:? ?)?(#|[ivxl]+)( of #| \/ #)?[-–—\s]*$/.test(n);
    // Repeated only counts as furniture when it contains more than body-like prose.
    const name = n.replace(/^# | #$/g, ''); // the running title, with the page number on its line
    // Printed twice over each other, or both names of the journal on one line.
    const twice = l.size < body * 0.92 && n.length < 200 && [...count].some(([k, c]) => c > 1 && k.length > 25 && n.length > k.length && n.includes(k));
    const gone = bare || alone || twice || count.get(n) >= 2 || name !== n && name.length > 8 && count.get(name) >= 2 || /^(chapter|appendix) .*#$/.test(n) || (/\s#$/.test(n) && (count.get(n) || 0) >= 2);
    if (gone) removed.push({ page: p.no, text: l.text }); return !gone;
  });
  return removed;
}

// The left edges of three columns of text, when a page has them.
function threeColumns(p, body, known) {
  const starts = new Map(), its = p.items.filter(i => Math.abs(i.size - body) < body * 0.08 && i.str.trim()); for (const i of its) { const k = Math.round(i.x); starts.set(k, (starts.get(k) || 0) + 1); }
  const edges = []; for (const [k, n] of [...starts].sort((a, b) => b[1] - a[1])) if (n > 7 && !edges.some(e => Math.abs(e - k) < p.width * 0.2)) edges.push(k);
  if (known) { // the columns of the other pages, on a page with a table or little text
    const all = p.items.filter(i => i.str.trim() && i.size < body * 1.1), near = known.map(k => all.filter(i => Math.abs(i.x - k) < 2.5).length), over = all.filter(i => known.slice(1).some(k => i.x < k - 14 && i.x + i.w > k + 14)).length;
    return near.filter(n => n > 3).length > 1 && over < all.length * 0.06 ? known : null;
  }
  if (edges.length < 3) return null; const [a, b, c] = edges.slice(0, 3).sort((x, y) => x - y), w = b - a; if (Math.abs(c - b - w) > 6 || w > p.width * 0.36 || a > p.width * 0.25) return null;
  // Lines keep to their column, and fill it.
  const inside = its.filter(i => i.x > a - 2), cross = inside.filter(i => [b, c].some(e => i.x < e - 3 && i.x + i.w > e)).length, rows = x => new Set(inside.filter(i => i.x >= x - 1 && i.x < x + w - 8 && i.x + i.w > x + w * 0.75 && i.x + i.w < x + w).map(i => Math.round(i.y))).size;
  return cross < inside.length * 0.04 && [a, b, c].filter(x => rows(x) > 4).length > 1 ? [a, b, c] : null;
}
const body3 = p => p.width * 0.03;

function orderLines(p) {
  if (p.blocks > 1) { // the first page, block by block
    const out = [];
    for (let n = 0; n < p.blocks; n++) {
      const q = p.lines.filter(l => (l.items[0].block ?? 0) === n); if (!q.length) continue;
      const x = Math.min(...q.map(l => l.x)), x2 = Math.max(...q.map(l => l.x2)), g = p.gutter;
      if (p.thirds) { const wide = x2 - x > p.width * 0.42; out.push(...q.sort((a, b) => a.y - b.y || a.x - b.x).map(l => { l.col = wide ? 0 : p.thirds.filter(t => x > t - body3(p)).length || 1; l.full = wide || undefined; return l; })); continue; }
      if (g && x < g - 20 && x2 > g + 20) out.push(...orderLines({ ...p, blocks: 0, lines: q }));
      else out.push(...q.sort((a, b) => a.y - b.y || a.x - b.x).map(l => { l.col = x2 - x > p.width * 0.6 ? 0 : (x + x2) / 2 < (g || p.width / 2) ? 1 : 2; return l; }));
    }
    return out;
  }
  const byY = [...p.lines].sort((a, b) => a.y - b.y || a.x - b.x), s = p.strips;
  if (s) { // a list in columns of its own
    const inside = byY.filter(l => l.y >= s.y && l.y <= s.y2), rest = q => q.length ? orderLines({ ...p, lines: q, strips: null }) : [];
    for (const l of inside) l.col = 3 + s.xs.filter(x => l.x > x - 1).length;
    const above = rest(byY.filter(l => l.y < s.y)), head = above.findLast(l => isRefHead(l.text) && s.y - l.y < l.size * 5); if (head) above.push(...above.splice(above.indexOf(head), 1));
    return [...above, ...inside.sort((a, b) => a.col - b.col || a.y - b.y), ...rest(byY.filter(l => l.y > s.y2))];
  }
  if (!p.gutter) { byY.forEach(l => (l.col = 0)); return byY; }
  const out = []; let L = [], R = [];
  const flush = () => {
    // The list of references can fill the foot of both columns, with the text over it. Then the text of the right column comes first.
    const h = L.findIndex(l => isRefHead(l.text)), over = h > 0 ? R.filter(l => l.y < L[h].y - 2) : [], listed = q => q.filter(l => /^\s*[[(]?\d{1,3}[\]).]\s*\p{L}/u.test(l.text) || /\b(?:19|20)\d\d\s*[;:.)]/.test(l.text)).length;
    const no = l => +l.text.match(/^\s*[[(]?(\d{1,3})(?=[\]).\s]|\p{L})/u)?.[1] || 0, end = h > 0 ? Math.max(0, ...L.slice(h + 1).map(no).filter(n => n <= L.length)) : 0, goes = q => q.some(l => no(l) === end + 1);
    const apart = h > 0 && over.length > 5 && (over.filter(l => l.size > median(L.slice(h + 1).map(l => l.size)) + 0.3).length > Math.max(3, over.length * 0.25) || end > 0 && goes(R.slice(over.length)));
    if (apart && !(end && goes(over)) && L.length - h > 1 && !listed(over.slice(0, 8)) && listed(over) < over.length * 0.06) out.push(...L.slice(0, h), ...over, ...L.slice(h), ...R.slice(over.length));
    else out.push(...L, ...R);
    L = []; R = [];
  };
  // An equation of the left column can reach over the white into the right one. All of its pieces stay with the left column.
  const right = Math.max(0, ...byY.filter(l => l.x > p.gutter).map(l => l.x2)), across = partsOf(p, ['formula'], 0.4).filter(q => q.x < p.gutter - 30 && q.x2 > p.gutter + 10 && q.x2 < right - p.width * 0.08 &&
    !byY.some(l => /(?:^|\s)[(ð]\s?\d{1,3}[a-z]?\s?[)Þ]\s*$/.test(l.text) && l.text.length < 24 && l.x2 > q.x2 && l.y > q.y && l.y - l.size * 0.7 < q.y2)); // with its number at the far right it takes the whole width
  for (const l of byY) if (across.some(q => holds(q, l))) l.across = true;
  // The right column goes on under the line in the middle of a sentence, and the left one does not: nothing ends here.
  const flows = (up, down) => { const [a, b, c] = [up.findLast(l => l.x > p.gutter && !l.across), down.find(l => l.x > p.gutter && !l.across), down.find(l => l.x2 <= p.gutter + 6 && !l.across)]; return a && b && c && /[\p{L},]$/u.test(a.text) && /^\p{Ll}/u.test(b.text) && Math.abs(a.size - b.size) < 0.3 && a.w > p.width * 0.3 && !/^\p{Ll}/u.test(c.text); };
  // A drawn line, or white space through both columns with other type below it, ends one pair of columns and begins the next.
  const cuts = []; let low = 0;
  for (let i = 1; i < byY.length; i++) {
    const a = byY[i - 1], b = byY[i]; low = Math.max(low, a.y + a.size * 0.3); if (b.y - b.size < low + 2) continue;
    const up = byY.slice(0, i), down = byY.slice(i), of = (q, left) => q.filter(l => (l.x2 <= p.gutter + 6) === left), text = q => { const t = q.filter(l => !l.bold); return t.length > 2 ? t : q; }, near = q => text(q).slice(-5).map(l => l.size), next = q => text(q).slice(0, 5).map(l => l.size); // headings do not count
    if (![of(up, true), of(up, false), of(down, true), of(down, false)].every(q => q.length > 2)) continue;
    const ruled = (p.art || []).some(r => r.y2 - r.y < 3 && r.x < p.gutter - p.width * 0.2 && r.x2 > p.gutter + p.width * 0.2 && r.y > low - 3 && r.y2 < b.y - b.size * 0.5);
    const goes = left => { const q = of(up, left), size = median(near(q)), wide = Math.max(...q.map(l => l.w)) * 0.85; return of(down, left).slice(0, 4).some(l => Math.abs(l.size - size) < 0.2 && l.w > wide && l.y - b.y < p.height * 0.08 && /\p{Ll}{2} \p{Ll}/u.test(l.text)); }; // the text goes on under a heading, before a table
    const other = left => Math.abs(median(near(of(up, left))) - median(next(of(down, left)))) > 0.45 && !goes(left);
    if (ruled || (b.y - b.size - low > b.size * 0.5 && other(true) && other(false))) { if (!across.length || !flows(up, down)) cuts.push(b); }
  }
  for (const l of byY) {
    if (cuts.includes(l)) flush();
    if (l.across) { l.col = 1; L.push(l); }
    else if (l.x < p.gutter - 4 && l.x2 > p.gutter + 4) { flush(); l.col = 0; l.full = true; out.push(l); }
    else if (l.x2 <= p.gutter + 6) { l.col = 1; L.push(l); }
    else { l.col = 2; R.push(l); }
  }
  flush();
  return out;
}

// Some articles start with a cover: the title, a picture and the highlights, or the sheet of a library. The page after it has the
// title again, over the names and the text.
const only = t => t.toLowerCase().replace(/[^\p{L}]/gu, '');
function hasCover(pages) {
  if (pages.length < 3) return false;
  const [p, q] = pages, size = bodySize(pages.slice(1)), rows = p => p.items.filter(i => i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x), first = only(rows(p).map(i => i.str).join(''));
  const high = rows(q).filter(i => i.y < q.height * 0.5 && i.size > size * 1.3 && /\p{L}{2}/u.test(i.str)); if (!high.length || rows(p).reduce((s, i) => s + i.str.length, 0) > 3000) return false;
  const top = Math.max(...high.map(i => i.size)), title = only(high.filter(i => i.size > top - 0.6).map(i => i.str).join(''));
  return title.length > 24 && title.length < 400 && first.includes(title.slice(0, 40));
}
function withCover([cover, ...rest], model) {
  const doc = convert(rest, model), front = convert([cover], model), up = r => ({ ...r, page: r.page + 1 }), name = only(doc.title || '');
  for (const b of doc.blocks) { b.page++; b.boxes = (b.boxes || []).map(up); if (b.crop) b.crop = up(b.crop); }
  const again = b => (['title', 'heading'].includes(b.type) && name.includes(only(b.text).slice(0, 40)) && only(b.text).length > 12) || (b.type === 'para' && only(b.text) === name), all = front.blocks.filter(b => !again(b)), small = b => (b.type === 'note' && !b.who) || (b.made && b.text === 'Footnotes'), own = all.filter(b => !small(b)), at = doc.blocks[0]?.type === 'title' ? 1 : 0;
  // Some list signs are stored as the letter d.
  const dots = own.filter(b => /^d (?=\S+ )/.test(b.text)); if (dots.length > 1) dots.forEach(b => { b.text = '•' + b.text.slice(1); });
  // Notes and references name blocks by number, so the numbers move along.
  const notes = all.filter(small), foot = doc.blocks.findIndex(b => b.made && b.text === 'Footnotes'), refs = doc.blocks.findIndex(b => b.refs), end = foot >= 0 ? foot + 1 : refs >= 0 ? refs : doc.blocks.length;
  const blocks = [...doc.blocks.slice(0, at), ...own, ...doc.blocks.slice(at, end), ...(foot >= 0 ? notes.filter(b => b.type === 'note') : notes), ...doc.blocks.slice(end)];
  for (const bs of [doc.blocks, all]) {
    const to = new Map(bs.map(b => [b.id, blocks.indexOf(b)])), id = i => to.get(i) ?? i;
    for (const b of bs) { if (b.notes) b.notes = b.notes.map(n => ({ ...n, id: id(n.id) })); if (b.about) b.about = b.about.map(id); if (b.cites) b.cites = b.cites.map(c => ({ ...c, ids: c.ids.map(id) })); }
    if (bs !== all) doc.refs = doc.refs.map(r => ({ ...r, id: id(r.id) }));
  }
  blocks.forEach((b, i) => { b.id = i; });
  const gone = front.blocks.filter(again).map(b => ({ page: 1, text: b.text }));
  return { ...doc, blocks, sections: makeSections(blocks, doc.title), stats: { ...doc.stats, pages: doc.stats.pages + 1, removed: [...front.stats.removed, ...gone, ...doc.stats.removed.map(up)], pictures: blocks.filter(b => b.crop).length } };
}

// Some links are stored letter by letter, each with a space before it that takes no room: " h", " t", " t", " p".
// Bold type can be made by printing the same letters two or three times, a hair apart: "AAA" is a bold "A".
function printedOnce(p) {
  const out = []; let twice = false;
  for (const i of p.items) {
    const here = o => Math.abs(o.x - i.x) < i.size * 0.07 && Math.abs(o.y - i.y) < i.size * 0.07, last = out.slice(-3).filter(here), o = /[\p{L}\p{N}]/u.test(i.str) && last.find(o => o.str.trim() === i.str.trim() && Math.abs(o.size - i.size) < 0.2);
    // Some files give every letter of a line the same place: other letters there mean that this one is not a second print.
    if (o && last.every(o => !o.str.trim() || o.str.trim() === i.str.trim())) { twice = true; out[out.indexOf(o)] = { ...o, bold: true }; } else out.push(i);
  }
  return twice ? { ...p, items: out } : p;
}

function closeLetters(p) {
  const its = p.items, letter = i => /^\s?\S$/.test(i.str), next = (a, b) => b && letter(b) && Math.abs(a.y - b.y) < 0.5 && Math.abs(b.x - a.x - a.w) < a.size * 0.12; let out = null;
  for (let k = 0; k < its.length; k++) if (letter(its[k])) {
    let z = k; while (next(its[z], its[z + 1])) z++;
    if (z - k > 5 && its.slice(k, z + 1).filter(i => /^\s\S/.test(i.str) && i.w < i.size * 0.95).length > (z - k) * 0.7) { out ||= [...its]; for (let n = k; n <= z; n++) out[n] = { ...its[n], str: its[n].str.trim() }; }
    k = z;
  }
  return out ? { ...p, items: out } : p;
}

// `model` is the page model (page.js), or the older line model (lines.js). Without it, or without the marks of the layout pass, the rules decide alone.
// Where every letter is placed by itself, " p" can come with a space that is not printed: it is no wider than "p" alone, and it touches the letter before.
function falseSpaces(pages) {
  const one = /^\s?\S$/, bare = new Map(), key = i => `${i.str.trim()}${i.bold ? 'b' : ''}${i.italic ? 'i' : ''}`; for (const p of pages) for (const i of p.items) if (/^\S$/.test(i.str)) { const k = key(i), w = i.w / i.size; bare.set(k, Math.max(bare.get(k) || 0, w)); }
  return pages.map(p => {
    const its = p.items, gone = new Set();
    for (let a = 0; a < its.length; a++) {
      let z = a; if (!one.test(its[a].str)) continue; while (its[z + 1] && one.test(its[z + 1].str) && Math.abs(its[z + 1].y - its[a].y) < 0.5 && Math.abs(its[z + 1].x - its[z].x - its[z].w) < its[z].size * 0.13) z++;
      const run = its.slice(a, z + 1), late = run.slice(1).filter(i => /^\s/.test(i.str)), known = late.filter(i => bare.has(key(i))), fake = known.filter(i => i.w / i.size < bare.get(key(i)) + 0.03);
      if (run.length > 2 && fake.length && fake.length > known.length * 0.8) late.filter(i => !known.includes(i) || fake.includes(i)).forEach(i => gone.add(i)); a = z;
    }
    return gone.size ? { ...p, items: its.map(i => gone.has(i) ? { ...i, str: i.str.trimStart() } : i) } : p;
  });
}

// Build the article, look back at the printed pages, and build it once more where something is missing.
export function convert(rawPages, model = null) {
  const { seen, ...first } = build(rawPages, model); if (!seen) return first;
  const before = look(seen); if (!before.areas.length) return first;
  const { seen: again, ...second } = build(rawPages, model, before.areas), after = look(again);
  return after.missing < before.missing && after.text > before.text * 0.97 - 200 && after.gone < before.gone + 80 ? { ...second, stats: { ...second.stats, looked: before.missing - after.missing } } : first;
}
function build(rawPages, model, areas = []) {
  rawPages = falseSpaces(rawPages).map(p => closeLetters(printedOnce(p)));
  if (hasCover(rawPages)) return withCover(rawPages, model);
  const body = bodySize(rawPages), chars = rawPages.reduce((s, p) => s + p.items.reduce((a, i) => a + i.str.length, 0), 0);
  rawPages = rawPages.map((p, n) => takeCaps(lowerSums(flattenFractions(thinArt(n ? p : takeLabels(takeSideHead(p))), body), body), body));
  const inBlocks = (p, again) => { const { of, count } = blocksOf(p, again);
    // The number of a reference can hang closer to the column before it than to its own text.
    for (const i of p.items) if (/^\s*[[(]?\d{1,3}[\]).]*\s*$/.test(i.str)) { const o = p.items.find(o => o !== i && of.has(o) && of.get(o) > of.get(i) && Math.abs(o.y - i.y) < 1.5 && o.x >= i.x + i.w && o.x - i.x - i.w < 14 && o.str.trim().length > 8 && !p.items.some(q => q !== i && of.get(q) === of.get(i) && q.x + q.w <= i.x + 1 && i.x - q.x - q.w < 3 && Math.abs(q.y - i.y) < 4)); if (o) of.set(i, of.get(o)); }
    return { ...p, blocks: count, items: p.items.map(i => ({ ...i, block: of.get(i) })) }; };
  const counted = lineNumbers(rawPages); if (counted) rawPages = rawPages.map((p, n) => ({ ...p, items: p.items.filter(i => !counted[n].includes(i)) }));
  if (rawPages[0]) rawPages[0] = inBlocks(rawPages[0]);
  // "ARTICLE INFO" and "ABSTRACT" side by side are the heads of two boxes.
  const info = rawPages[0]?.items.find(i => /^A\s*R\s*T\s*I\s*C\s*L\s*E\s*(?:I\s*N\s*F\s*O.*)?$/.test(i.str.trim())), heads = info ? rawPages[0].items.filter(i => Math.abs(i.y - info.y) < 2 && i.x < rawPages[0].width * 0.3) : [];
  if (info) rawPages = [{ ...rawPages[0], items: rawPages[0].items.filter(i => !heads.includes(i)) }, ...rawPages.slice(1)];
  // Notes in the margin of page one can end on page two.
  const narrow = new Set((rawPages[0]?.items || []).filter(i => i.size < body * 0.9 && i.x + i.w < rawPages[0].width * 0.33 && i.y > rawPages[0].height * 0.4).map(i => Math.round(i.y))).size;
  // A manuscript in PubMed Central begins with the name of the archive, larger than the title, and with where it was published.
  const archive = [];
  if (rawPages[0]?.items.some(i => /^\s*(?:HHS|NIH|VA|CIHR|Europe PMC Funders)\b/.test(i.str) && i.y < rawPages[0].height * 0.1)) {
    const its = rawPages[0].items.filter(i => i.str.trim()).sort((a, b) => a.y - b.y), end = its.find(i => /^\s*Published in final edited form/i.test(i.str)) || its.findLast(i => i.y < rawPages[0].height * 0.15 && /available in PMC/i.test(i.str));
    if (end) { let y = end.y; for (const i of its) if (i.y > y && i.y - y < 14) y = i.y; archive.push(...rawPages[0].items.filter(i => i.y <= y)); rawPages = [{ ...rawPages[0], items: rawPages[0].items.filter(i => i.y > y) }, ...rawPages.slice(1)]; }
  }
  // PLOS prints rows of "a1111111111" beside the title.
  const codes = (rawPages[0]?.items || []).filter(i => /^\s*a1{8,}\s*$/.test(i.str));
  if (codes.length) rawPages = [{ ...rawPages[0], items: rawPages[0].items.filter(i => !codes.includes(i)) }, ...rawPages.slice(1)];
  const sheets = rawPages.map(p => p.items);
  const margins = []; rawPages.forEach((p, n) => margins.push(takeMargin(p, n + 1, body, n === 1 && (margins[0].length || narrow > 8) ? 2 : 5)));
  if (heads.length) margins[0] = [...margins[0], ...heads];
  // "OPEN" and "Data descriptor", in large type left of the title and on its lines.
  if (rawPages[0]) {
    const p = rawPages[0], high = p.items.filter(i => i.y < p.height * 0.45 && i.size > body * 1.2 && /\p{L}/u.test(i.str)), top = high.reduce((m, i) => Math.max(m, i.size), 0), big = high.filter(i => i.size > top * 0.95);
    if (top > body * 1.8 && big.reduce((n, i) => n + i.str.length, 0) > 25) {
      const x = Math.min(...big.map(i => i.x)), y = Math.min(...big.map(i => i.y)) - top, y2 = Math.max(...big.map(i => i.y)) + top;
      if (x > p.width * 0.15) margins[0] = [...margins[0], ...high.filter(i => !margins[0].includes(i) && i.size < top * 0.85 && i.x + i.w < x - 4 && i.y > y && i.y < y2)];
    }
  }
  if (rawPages[0]) margins[0] = [...margins[0], ...takeAside({ ...rawPages[0], items: rawPages[0].items.filter(i => !margins[0].includes(i)) }, body)];
  // "Edited by", "Reviewed by" and the lines under them, in a narrow column of their own (Frontiers).
  if (rawPages[0]) {
    const free = rawPages[0].items.filter(i => i.str.trim()), head = free.filter(i => /^\s*(?:edited|reviewed) by:?\s*$/i.test(i.str) && i.x < rawPages[0].width * 0.2).sort((a, b) => a.y - b.y)[0];
    if (head) {
      const wall = Math.min(...free.filter(i => i.x > head.x + 60 && i.size > body * 1.3 && i.str.trim().length > 8).map(i => i.x)), its = free.filter(i => i.x > head.x - 3 && i.x < wall - 12 && i.x + i.w < wall + 2 && i.y > head.y - head.size * 3 && i.size < body).sort((a, b) => a.y - b.y);
      let y = head.y; const more = []; for (const i of its) { if (i.y - y > head.size * 4.5) break; if (!margins[0].includes(i)) more.push(i); y = Math.max(y, i.y); } if (isFinite(wall)) margins[0] = [...margins[0], ...more];
    }
  }
  const beside = rawPages[0] ? readNames(rawPages[0], makeLines({ ...rawPages[0], items: margins[0] }, null, body, 1, true), ABOUT, PLACE) : { homes: [] };
  rawPages = rawPages.map((p, n) => margins[n].length ? { ...p, items: p.items.filter(i => !margins[n].includes(i)) } : p);
  // A page can look like one column because a wide table or picture fills it. Look again if other pages have two.
  // In a long article where hardly any page has two, the ones that seem to are wide tables.
  let first = rawPages.map(p => findGutter(p, body)); if (rawPages.length > 7 && first.filter(Boolean).length < rawPages.length * 0.2) first = first.map(() => null);
  // Where the text itself shows two columns, the other pages have them at the same place, or have none.
  const sure = rawPages.map(proseGutter), known = sure.filter(Boolean);
  const cross = (p, x) => { const its = p.items.filter(i => i.size > body * 0.7), of = f => its.filter(f).reduce((s, i) => s + i.w, 0); return [of(i => i.x < x - 3 && i.x + i.w > x + 3), of(i => i.x + i.w <= x + 3), of(i => i.x >= x - 3)].map(w => w / (of(() => true) || 1)); };
  // A page with a wide summary or table may have a few rows in two columns under it.
  // The margins of left and right pages can differ. Where many lines on this page begin, a column may begin.
  // Some PDFs hold every word alone, so no piece crosses a wrong place. How many lines go on over it with no more white than between words?
  const runsOver = (p, x) => { const rows = new Map(); for (const i of p.items) if (i.str.trim()) { const k = Math.round(i.y); rows.set(k, [...(rows.get(k) || []), i]); } return [...rows.values()].filter(r => { const a = Math.max(...r.filter(i => i.x < x).map(i => i.x + i.w)), b = Math.min(...r.filter(i => i.x >= x).map(i => i.x)); return b - a < r[0].size * 0.7; }).length; };
  const own = (p, least = 3) => { const m = new Map(); for (const i of p.items) if (i.x > p.width * 0.38 && i.x < p.width * 0.63 && i.str.trim().length > 3 && Math.abs(i.size - body) < body * 0.06) { const k = Math.round(i.x); m.set(k, (m.get(k) || 0) + 1); } const [x, n] = [...m].sort((a, b) => b[1] - a[1])[0] || []; return n > least ? [x - 5] : []; };
  // Text in one column with only a picture and its caption in the other.
  const flanked = (p, g) => {
    const R = p.items.filter(i => i.x >= g - 3 && Math.abs(i.size - body) < body * 0.06 && i.str.trim()), y1 = Math.min(...R.map(i => i.y)), y2 = Math.max(...R.map(i => i.y));
    return new Set(R.map(i => Math.round(i.y))).size > 5 && !p.items.some(i => i.str.trim() && i.x < g - 3 && i.x + i.w > g + 3 && i.y > y1 - 2 && i.y < y2 + 2) && (p.art || []).some(a => a.x2 < g + 8 && a.x2 - a.x > p.width * 0.25 && a.y2 - a.y > body * 5 && a.y < y2 && a.y2 > y1);
  };
  const partly = (p, g) => {
    const rows = new Map(); for (const i of p.items) { const k = Math.round(i.y); (rows.get(k) || rows.set(k, []).get(k)).push(i); }
    return [...rows.values()].filter(r => { if (r.some(i => i.x < g - 3 && i.x + i.w > g + 3)) return false; const L = r.filter(i => i.x < g), R = r.filter(i => i.x >= g - 3); return L.length && R.length && Math.min(...R.map(i => i.x)) - Math.max(...L.map(i => i.x + i.w)) > 7 && L.reduce((s, i) => s + i.w, 0) > p.width * 0.27 && R.reduce((s, i) => s + i.w, 0) > p.width * 0.27; }).length >= 4;
  };
  // The first page often has two columns only below the abstract, a few lines high.
  const ending = (p, g) => {
    const its = p.items.filter(i => i.str.trim() && i.y < p.height * 0.93 && Math.abs(i.size - body) < body * 0.06), over = Math.max(0, ...its.filter(i => i.x < g - 3 && i.x + i.w > g + 3).map(i => i.y)), low = its.filter(i => i.y > over + 2);
    const side = f => { const m = new Map(); for (const i of low.filter(f)) m.set(Math.round(i.y), (m.get(Math.round(i.y)) || 0) + i.w); return [...m].filter(([, w]) => w > p.width * 0.27).map(([y]) => y); };
    const L = side(i => i.x < g), R = side(i => i.x >= g - 3); return L.length >= 1 && R.length >= 3 && Math.min(...low.filter(i => i.x >= g - 3).map(i => i.x)) - Math.max(...low.filter(i => i.x < g).map(i => i.x + i.w)) > 6 && L.some(y => y >= Math.min(...R) - 3);
  };
  if (known.length >= 3) first = first.map((g, n) => {
    if (sure[n] || (g && known.some(k => Math.abs(k - g) < 5))) return g;
    const fit = [...new Set(known.map(Math.round))].map(k => [k, ...cross(rawPages[n], k)]).filter(([, c, l, r]) => c < 0.35 && l > 0.12 && r > 0.12).sort((a, b) => a[1] - b[1])[0]; return g && fit ? fit[0] : n ? null : g;
  });
  const found = first.filter(Boolean), usual = found.length >= Math.max(2, rawPages.length * 0.25) ? median(found) : null;
  // Title, authors and addresses are read by themselves.
  const p0 = rawPages[0], top0 = p0 && readFront(p0, makeLines(p0, null, body, 1, true), body, ABOUT);
  if (top0) {
    const listed = top0.who.some(s => areNames(s) && !PLACE.test(s.map(l => l.text).join(' '))), more = [...(beside.who && !listed ? [beside.who] : []), ...(top0.who.some(s => PLACE.test(s.map(l => l.text).join(' '))) ? [] : beside.homes)];
    const theirs = new Set(more.flat().flatMap(l => l.items)); margins[0] = margins[0].filter(i => !theirs.has(i)); top0.who.push(...more);
  }
  // Raised numbers after a name can stand apart from it, behind a little picture. Put them back in their line.
  if (top0) for (const s of [...top0.who, ...(top0.side.length ? [top0.side] : [])]) for (const m of [...s]) {
    if (/\p{L}{2}/u.test(m.text) || m.text.length > 9) continue;
    for (const h of top0.who) { const k = h.findIndex(l => l !== m && /\p{L}{2}/u.test(l.text) && l.size > m.size && m.y > l.y - l.size && m.y < l.y + 2 && m.x > l.x && m.x < l.x2 + l.size * 2.5); if (k < 0) continue; h[k] = lineOf([...h[k].items, ...m.items].sort((a, b) => a.x - b.x), h[k], 1); s.splice(s.indexOf(m), 1); break; }
  }
  if (top0) top0.who = top0.who.map(s => s.filter(l => !/^access\W{1,4}metrics & more/i.test(l.text))).filter(s => s.length); // buttons of the publisher's page
  if (top0) { const mine = new Set([...top0.title, ...top0.who.flat(), ...top0.side].flatMap(l => l.items)); rawPages = [{ ...p0, items: p0.items.filter(i => !mine.has(i)) }, ...rawPages.slice(1)]; margins[0] = [...margins[0], ...top0.side.flatMap(l => l.items)];
    const side = new Set(readSide(p0, makeLines(rawPages[0], null, body, 1, true), ABOUT, margins[0]).flatMap(l => l.items)); margins[0].push(...side); rawPages[0] = { ...rawPages[0], items: rawPages[0].items.filter(i => !side.has(i)) };
    // Addresses beside the first lines of the text, on a page that has two columns only there.
    const split = [...new Set(known)].find(g => { const low = rawPages[0].items.filter(i => i.str.trim() && i.y > p0.height * 0.7 && i.y < p0.height * 0.89), L = low.filter(i => i.x + i.w < g + 2), R = low.filter(i => i.x > g - 2); return L.length + R.length === low.length && new Set(L.map(i => Math.round(i.y))).size > 4 && new Set(R.map(i => Math.round(i.y))).size > 4; });
    const foot = readFoot(p0, makeLines(rawPages[0], sure[0] || first[0] || split, body, 1, true), Math.max(body, Math.min(bodySize([p0]), body * 1.15)), ABOUT, PLACE), all = new Set(foot.flatMap(f => f.lines.flatMap(l => l.items)));
    rawPages[0] = { ...rawPages[0], items: rawPages[0].items.filter(i => !all.has(i)) }; const homes = foot.filter(f => f.place).map(f => f.lines), nos = homes.map(h => +(h[0].text.match(/^\s*(\d{1,2})(?!\d)/)?.[1] || NaN));
    if (nos.every(n => n) && new Set(nos).size === nos.length) homes.splice(0, homes.length, ...homes.map((h, i) => [nos[i], h]).sort((a, b) => a[0] - b[0]).map(q => q[1])); // in two columns, by their numbers
    top0.who.push(...homes); top0.foot = foot.filter(f => !f.place).map(f => f.lines); }
  if (p0) {
    // Where most of a narrow block went to the notes and addresses, what is left of it in small print goes with them.
    const all = new Map(), left = new Map(), add = (m, i) => m.set(i.block, [...(m.get(i.block) || []), i]); for (const i of p0.items) if (i.str.trim()) add(all, i); for (const i of rawPages[0].items) if (i.str.trim()) add(left, i);
    for (const i of margins[0]) if (i.str.trim() && !all.get(i.block)?.includes(i)) add(all, i);
    const n = q => q.reduce((s, i) => s + i.str.length, 0), wide = q => Math.max(...q.map(i => i.x + i.w)) - Math.min(...q.map(i => i.x)), gone = new Set();
    for (const [k, q] of left) { const a = all.get(k); if (k != null && (wide(a) < p0.width * 0.55 && n(q) < n(a) * 0.45 && n(q) < 260 && q.every(i => i.size < body * 0.95) || wide(a) < p0.width * 0.5 && /^\W*open peer review/i.test(a.map(i => i.str).join('').trim()))) q.forEach(i => gone.add(i)); }
    // The address for letters can stand in the text of a column, at its foot, as large as the text.
    const rows = q => { const m = new Map(); for (const i of q) { const k = Math.round(i.y); m.set(k, [...(m.get(k) || []), i]); } return [...m].sort((a, b) => a[0] - b[0]).map(([y, q]) => ({ y, q, text: q.sort((a, b) => a.x - b.x).map(i => i.str).join('').trim(), w: Math.max(...q.map(i => i.x + i.w)) - Math.min(...q.map(i => i.x)) })); };
    for (const [k, q] of left) {
      if (k == null || wide(q) > p0.width * 0.55 || gone.has(q[0])) continue;
      const all = rows(q), at = all.findIndex(r => /^\W*(?:corresponding authors?|correspondence|address for correspondence)(?: to| address)?\s*:/i.test(r.text)), tail = at < 0 ? [] : all.slice(at);
      if (tail.length && tail.length < 10 && tail[0].y > p0.height * 0.5 && tail.map(r => r.w).sort((a, b) => a - b)[tail.length >> 1] < wide(q) * 0.85) tail.forEach(r => r.q.forEach(i => gone.add(i)));
    }
    if (gone.size) { margins[0].push(...gone); rawPages[0].items = rawPages[0].items.filter(i => !gone.has(i)); }
  }
  if (p0) rawPages[0] = inBlocks({ ...rawPages[0], usual: sure[0] || first[0] || (known.length > 1 ? median(known) : null) }, true);
  // Pages in three columns are read by the white around their blocks, like the first page.
  const thirds = rawPages.map((p, n) => p.turn ? null : threeColumns(p, body)), three = thirds.filter(Boolean).length > 1;
  if (three) thirds.forEach((t, n) => { if (!t && n && !rawPages[n].turn) thirds[n] = threeColumns(rawPages[n], body, thirds.find(Boolean)); });
  const side = textEdge(rawPages, body), pages = rawPages.map((p, n) => {
    if (three && thirds[n]) { p = { ...(n ? inBlocks(p) : p), no: n + 1, thirds: thirds[n], gutter: null, strips: null }; return { ...p, lines: makeLines(p, null, body, n + 1) }; }
    let gutter = sure[n] || first[n];
    // A list that hangs in the right column can pass for the column itself.
    if (gutter && usual && Math.abs(gutter - usual) > 9 && Math.abs(gutter - usual) < p.width * 0.08) { const c = cross(p, usual); const between = usual > gutter ? p.items.filter(i => /^\s*[[(]?\d{1,3}[\]).]?\s*$/.test(i.str) && i.x > gutter - 3 && i.x + i.w < usual + 4).length : 0; if (between < 4 && c[0] < 0.05 && (c[0] <= cross(p, gutter)[0] || runsOver(p, usual) < runsOver(p, gutter) * 0.4) && c[1] > 0.25 && c[2] > 0.25) gutter = usual;
      // A wide table in small print lies across both. The lines of the text tell: none crosses the usual place, many cross this one.
      const text = p.items.filter(i => Math.abs(i.size - body) < body * 0.06 && i.str.trim()), over = x => text.filter(i => i.x < x - 3 && i.x + i.w > x + 3).reduce((s, i) => s + i.w, 0), sum = text.reduce((s, i) => s + i.w, 0);
      if (over(usual) < sum * 0.01 && over(gutter) > sum * 0.05) gutter = usual; }
    if (!gutter && known.length > 1) gutter = [...new Set(known), ...own(p)].find(g => partly(p, g)) || null;
    if (!gutter && usual) gutter = own(p).find(g => Math.abs(g - usual) < 8 && flanked(p, g)) || null;
    if (!gutter && known.length) gutter = [...new Set(known), ...own(p, 2)].find(g => ending(p, g)) || null;
    if (!gutter && usual) for (const size of new Set([body, bodySize([p])])) { const g = findGutter(p, size, true); if (g && Math.abs(g - usual) < p.width * 0.06) { gutter = g; break; } }
    // One column of text, and beside it only pictures with their captions.
    if (!gutter && known.length > 1) gutter = [...new Set(known)].find(g => { const [over, l, r] = cross(p, g), few = l < r ? a => a.x2 < g + 3 : a => a.x > g - 3; return over < 0.06 && Math.max(l, r) > 0.6 && Math.min(l, r) > 0.01 && (p.art || []).some(a => few(a) && a.x2 - a.x > p.width * 0.15 && a.y2 - a.y > body * 5); }) || null;
    let strips = n >= rawPages.length * 0.3 ? numberColumns(p) : null; if (strips?.xs.length === 1 && gutter && strips.y2 - strips.y > p.height * 0.5 && Math.abs(gutter - strips.xs[0]) < 14) { gutter = strips.xs[0]; strips = null; }
    if (strips?.xs.length === 1 && !gutter && cross(p, strips.xs[0])[0] < 0.2) { gutter = strips.xs[0]; strips = null; }
    p = { ...p, no: n + 1, gutter, strips }; const beside = gutter ? [] : besideText(p, side); return { ...p, lines: beside.length ? [...makeLines({ ...p, items: p.items.filter(i => !beside.includes(i)) }, null, body, n + 1), ...makeLines({ ...p, items: beside }, null, body, n + 1)] : makeLines(p, gutter, body, n + 1) };
  });
  if (chars < rawPages.length * 40) return { scanned: true, title: '', blocks: [], sections: [], refs: [] };
  // What the page model says of every printed line. `out` is no running text, wherever the rules would show it. `keep` is running text, also where they would fold it away.
  const marginLines = margins.map((items, n) => items.length ? makeLines({ ...rawPages[n], items }, null, body, n + 1).sort((a, b) => a.y - b.y || a.x - b.x).map(l => Object.assign(l, { margin: true })) : []);
  pages.forEach(p => orderLines(p)); // every line gets its column, also those that are taken out below
  const judged = !!model && pages.every(p => p.marks); if (judged) {
    const printed = [...pages.flatMap(p => p.lines), ...marginLines.flat(), ...(top0 ? [...top0.title, ...top0.who.flat(), ...top0.foot.flat()] : [])];
    judge(model, printed, pages, body);
    // A sentence of the text that is not over goes on in the next line of its column, whatever that line looks like: "respond-", "ents."
    if (!model.trees) for (const p of pages) for (const c of new Set(p.lines.map(l => l.col))) { const col = p.lines.filter(l => l.col === c && /\S/.test(l.text)).sort((a, b) => a.y - b.y); let step = 0, saved = null;
      col.forEach((l, i) => { const q = col[i - 1], gap = q ? l.y - q.y : 0; if (!q || gap < 1) return; const last = step; step = gap;
        if (l.odds[0] > 0.5 || !['caption', 'furniture', 'note', 'other'].includes(l.like) || !(q.odds[0] > 0.5 && q.sure > 0.7) || Math.abs(q.size - l.size) > 0.15 || q.bold !== l.bold || q.italic !== l.italic || Math.abs(l.size - body) > body * 0.08) return;
        if (l.x > q.x + 2 || l.x < q.x - q.size * 2.5 || !(gap < l.size * 1.4 || last && Math.abs(gap - last) < 1) || /[.!?:;]['”"’)\]]*[\d,–-]*$/.test(q.text) && saved !== q || !(/^\p{Ll}/u.test(l.text) || /^(?:fig|tab)\p{L}*\.?\s?\d+\w?[)\],;]/iu.test(l.text) || saved === q && !LABEL.test(l.text))) return;
        const n = l.odds.indexOf(Math.max(...l.odds)), o = l.odds[0]; l.odds[0] = l.odds[n]; l.odds[n] = o; l.sure = Math.max(0.9, l.sure); l.like = 'body'; saved = l; });
    }
    for (const l of printed) { l.out = 1 - l.sure > model.takeOut && l.like !== 'math'; l.keep = l.sure > model.bringBack; }
    // A block of small print is judged as a whole: where some lines are surely a note or part of a caption, the less sure lines with them are too.
    for (const p of pages) { const seen = new Set(); for (const l of [...p.lines].sort((a, b) => a.y - b.y)) {
      if (seen.has(l) || l.size > body * 0.92 || l.cap || l.ref) continue; const run = [l], on = o => { const q = run.at(-1); return o.col === l.col && o.like !== 'heading' && !o.cap && !o.ref && Math.abs(o.size - l.size) < 0.2 && o.bold === l.bold && Math.abs(o.x - q.x) < l.size * 1.5 && o.y > q.y + 1 && o.y - q.y < l.size * 1.8; };
      for (let o; (o = p.lines.find(on)) && run.length < 40;) run.push(o); run.forEach(o => seen.add(o));
      const first = ['note', 'caption'].includes(l.like) && l.sure < 0.2, sure = first ? l : run.find(o => o.like === 'note' && o.sure < 0.2), mean = run.reduce((n, o) => n + o.sure, 0) / run.length;
      if (run.length > 1 && sure && run.some(o => !o.out) && mean < (first ? 0.6 : 0.4)) for (const o of run) { o.out = true; o.keep = false; o.like = sure.like; }
    } }
    // Terms explained in a wide side margin, beside the text and smaller than it, are notes. The text beside them goes on without them.
    if (side) pages.forEach((p, n) => {
      if (p.gutter) return; const text = p.lines.filter(l => Math.abs(l.x - side) < 3 && l.odds[0] > 0.5), left = p.lines.filter(l => l.x2 < side - l.size * 0.6 && l.y > p.height * 0.08 && l.y < p.height * 0.93).sort((a, b) => a.y - b.y), runs = [];
      for (const l of left) { const q = runs.at(-1)?.at(-1); if (q && l.y - q.y < q.size * 1.6 && Math.abs(l.x - q.x) < 3 && Math.abs(l.size - q.size) < 0.3) runs.at(-1).push(l); else runs.push([l]); }
      for (const r of runs) if (r.length > 1 && r[0].size < body * 0.97 && r.every(l => !l.cap && ['body', 'front', 'note', 'other'].includes(l.like)) && text.some(t => t.y > r[0].y - body * 2 && t.y < r[0].y + body * 2) && r.filter(l => text.some(t => Math.abs(t.y - l.y) < body * 1.6)).length > r.length * 0.7) { r.forEach(l => { l.margin = true; }); marginLines[n].push(...r); }
      if (marginLines[n].some(l => p.lines.includes(l))) { p.lines = p.lines.filter(l => !l.margin); orderLines(p); }
    });
    // Captions that stand in the side margin go back to the page, beside their pictures.
    pages.forEach((p, n) => {
      if (!partsOf(p, ['table', 'picture'], 0.4).length) return; let run = null;
      for (const l of marginLines[n]) { if (!saysCaption(l)) run = null; else if (LABEL.test(l.text)) run = l; else if (run && (l.y - run.y > l.size * 2.6 || Math.abs(l.x - run.x) > l.size)) run = null; if (run) { run = l; l.margin = false; p.lines.push(l); } }
      marginLines[n] = marginLines[n].filter(l => l.margin); orderLines(p);
    });
  }
  // "The Lancet Regional Health - Americas 2025;46: 101109" on page one is the address of the article, wherever it stands.
  const issue = [], ISSUE = /^(?:\p{Lu}[\p{L}&.,:' –-]{3,70}[\s,.]*)?(?:\((?:19|20)\d\d\)[\s,]*\d{1,4}(?:\s?\(\d{1,3}\))?|(?:19|20)\d\d\s?;\s?\d{1,4}(?:\s?\(\d{1,3}\))?)\s?:\s?[\w]{1,10}(?:\s?[–-]\s?\w{1,10})?\.?$/u;
  for (const l of pages[0].lines.filter(l => ISSUE.test(l.text.trim()) && Math.abs(l.size - body) > body * 0.03)) for (let q = l; q; q = pages[0].lines.find(o => o.y < q.y - 1 && q.y - o.y < q.size * 1.7 && Math.abs(o.x - q.x) < 2 && Math.abs(o.size - q.size) < 0.3 && o.text.length < 40)) issue.unshift(q);
  pages[0].lines = pages[0].lines.filter(l => !issue.includes(l));
  // The journal's own line over the title is no name, when the page model is sure of it.
  const over = judged && top0 ? top0.who.flat().filter(l => l.like === 'furniture' && l.odds[8] > 0.95 && !PLACE.test(l.text)) : []; if (over.length) top0.who = top0.who.map(s => s.filter(l => !over.includes(l))).filter(s => s.length);
  const furniture = [...over.map(l => ({ page: 1, text: l.text })), ...issue.map(l => ({ page: 1, text: l.text })), ...dropFurniture(pages, body, judged && model.takes?.furniture)]; for (const i of codes) furniture.push({ page: 1, text: i.str.trim() }); if (archive.length) furniture.push({ page: 1, text: archive.map(i => i.str.trim()).filter(Boolean).join(' ') }); counted?.forEach((q, n) => q.length && furniture.push({ page: n + 1, text: q.map(i => i.str.trim()).join(' ') }));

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
  const start = (type, l, extra = {}) => { close(); cur = { type, page: l.page, text: l.text, marks: l.marks.map(m => ({ ...m })), boxes: [box(l)], last: l, first: l, ls: [l], ...extra }; };
  const append = l => {
    cur.ls.push(l);
    let t = cur.text, add = l.text, sep = ' ';
    if (cur.last.tail && l.lead) {   // a letter-by-letter address running on from the line above
      const cutBy = l.lead.raw - l.lead.text.length;
      add = l.lead.text + l.text.slice(l.lead.raw);
      l = { ...l, text: add, lead: null, tail: l.lead.all, marks: l.marks.map(k => ({ ...k, s: Math.max(0, k.s - cutBy), e: Math.max(0, k.e - cutBy) })).filter(k => k.e > k.s) }; sep = '';
    }
    const m = t.match(/([\p{L}]+(?:-[\p{L}]+)*)[-\u00ad‐]$/u), n = add.match(/^[\p{L}]+/u);
    if (cur.type === 'code') sep = '\n';
    else if (sep && m && /^(?:and|or|und)\s/.test(add) && !vocab.has((m[1] + n[0]).toLowerCase())) ; // "low- and middle-income"
    else if (sep && m && n) {
      const joined = (m[1] + n[0]).toLowerCase(), hyph = (m[1] + '-' + n[0]).toLowerCase();
      const [h, k] = [m[1].split('-').at(-1), n[0]].map(w => w.toLowerCase());
      const two = !vocab.has(joined) && (/^(small|large|rank|self|well)$/.test(h) && k.length > 2 && !/^ish/.test(k) || (ROMAN.test(h) && ROMAN.test(k)) || (h.length > 3 && k.length > 2 && whole.has(h) && whole.has(k) && !/^(under|over|inter|super|trans|counter|through|with|some|every|there|where|fore|after)$/.test(h)));
      const likely = two || /^\p{Lu}/u.test(n[0]) && !(/^\p{Lu}{2,}$/u.test(m[1]) && /^\p{Lu}{2,}$/u.test(n[0]));
      const keep = !/\u00ad$/.test(t) && hyphenStays(m[1], n[0], { joined: vocab.has(joined), hyphened: vocab.has(hyph), likely });
      if (!keep) t = t.slice(0, -1); sep = '';
    } else if (/[–—/]$/.test(t)) sep = '';
    if (t.length < cur.text.length) cur.marks.forEach(k => { k.e = Math.min(k.e, t.length); });
    const off = t.length + sep.length;
    cur.text = t + sep + add;
    for (const k of l.marks) {
      const prev = cur.marks.findLast(q => q.t === k.t);
      if (prev && k.s === 0 && prev.e >= t.length && k.t !== 'sup' && k.t !== 'link' && k.t !== 'sign') prev.e = k.e + off; else cur.marks.push({ ...k, s: k.s + off, e: k.e + off });
    }
    grow(cur, l); cur.last = l;
  };

  const all = [];
  for (const p of pages) {
    p.ordered = orderLines(p);
    // A box with the main points can stand at the top of a column, in the middle of a sentence. It waits for the next heading.
    const main = p.ordered.findIndex(l => /^(?:highlights|key points|key messages?|what is already known.*|what is known.*|research in context|strengths and limitations of (?:this|the) study)$/i.test(l.text.trim()));
    if (main > 0) {
      const h = p.ordered[main], box = (p.art || []).filter(a => !a.image && a.x < h.x && a.x2 > h.x2 && a.y < h.y - h.size * 0.5 && a.y2 > h.y + h.size * 2 && a.x2 - a.x < p.width * 0.9 && a.y2 - a.y < p.height * 0.6).sort((a, b) => a.y2 - a.y - b.y2 + b.y)[0];
      const inBox = box ? p.ordered.filter(l => l.x > box.x - 2 && l.x2 < box.x2 + 2 && l.y > box.y && l.y < box.y2 + 1) : [];
      if (inBox.length > 1 && !/[.!?:]$/.test(p.ordered[main - 1].text)) { const rest = p.ordered.filter(l => !inBox.includes(l)), to = rest.findIndex((l, i) => i >= main && l.cells < 2 && l.w < p.width * 0.35 && (l.bold || l.size > body * 1.1) && /^[\d.\s]*\p{Lu}/u.test(l.text)); const last = to < 0 && p.no === 1 ? rest.findLastIndex((l, i) => i < main && /^[\d.\s|]*(?:introduction|background)$/i.test(l.text)) : -1; p.ordered = last > 0 ? [...rest.slice(0, last), ...inBox, ...rest.slice(last)] : to < 0 ? [...rest, ...inBox] : [...rest.slice(0, to), ...inBox, ...rest.slice(to)]; }
    }
    const cols = {};
    for (const c of new Set(p.ordered.map(l => l.col))) {
      const ls = p.ordered.filter(l => l.col === c && Math.abs(l.size - body) < body * 0.08 && !l.mono);
      if (ls.length) {
        const lefts = new Map(); for (const l of ls) { const k = Math.round(l.x / 2) * 2; lefts.set(k, (lefts.get(k) || 0) + 1); }
        cols[c] = { left: [...lefts].sort((a, b) => b[1] - a[1])[0][0], right: [...ls].map(l => l.x2).sort((a, b) => a - b)[Math.floor(ls.length * 0.85)] };
        cols[c].w = cols[c].right - cols[c].left;
        if (cols[c].w < p.width * 0.16) delete cols[c]; // short pieces of a table, not a column of text
      }
    }
    p.cols = cols; const gaps = [], wide = []; for (let i = 1; i < p.ordered.length; i++) { const a = p.ordered[i - 1], b = p.ordered[i]; if (a.col === b.col && Math.abs(a.size - b.size) < 0.6 && b.y > a.y && b.y - a.y < body * 2.8) (b.y - a.y < body * 2 ? gaps : wide).push(b.y - a.y); }
    // A manuscript is often set with double line spacing.
    p.airy = wide.length > 5 && wide.length > gaps.length * 2; p.pitch = p.airy ? median(wide) : gaps.length > 3 ? median(gaps) : body * 1.2;
    markSteps(p); markCaptions(p, body, pages[p.no - 2]);
    // A faint mark over half the page, with two captions and with running text in it, is no picture and no table.
    if (judged) p.parts = p.parts?.filter(q => !(['picture', 'table'].includes(q.kind) && q.score < 0.6 && p.lines.filter(l => l.cap && holds(q, l)).length > 1 && p.lines.filter(l => l.keep && l.cells < 2 && holds(q, l)).length > 5));
    // Two small tables under each other, seen as one: the caption of the second one parts them.
    if (judged) for (const q of partsOf(p, ['table'], 0.4)) {
      const c = p.lines.find(l => l.cap && TABCAP.test(l.text) && saysCaption(l) && holds(q, l) && l.y - l.size - q.y > body * 2 && q.y2 - l.y > body * 2 && p.lines.some(o => o !== l && o.cap && TABCAP.test(o.text) && o.x < q.x2 && o.x2 > q.x && Math.abs(o.y - q.y) < body * 6 && o.y < l.y));
      if (c) { p.parts = [...p.parts.filter(o => o !== q), { ...q, y2: c.y - c.size * 1.2 }, { ...q, y: c.y + c.size * 0.5 }]; delete p.seen; }
    }
    all.push(p);
  }

  // Words used in the whole document decide whether a line-end hyphen is real. `whole` leaves out halves of split words.
  for (const p of pages) { let split = false; for (const l of p.ordered) {
    const words = l.text.toLowerCase().match(/[\p{L}]+(?:-[\p{L}]+)*/gu) || [], cut = /\p{L}[-\u00ad‐]$/u.test(l.text);
    words.forEach((w, i) => { vocab.add(w); if (!(i === 0 && split) && !(i === words.length - 1 && cut)) whole.add(w); }); split = cut;
  } }

  marginLines.forEach(lines => {
    if (!lines.length) return; let q = null;
    for (const l of lines) {
      if (q && l.y - q.y < q.size * 1.9 && Math.abs(l.size - q.size) < 0.6) append(l); else { if (cur) notes.push(cur); cur = null; start('note', l, { side: true }); } q = l;
    }
    notes.push(cur); cur = null;
  });

  markRefs(all, body);
  if (judged) { // an entry of the list that is no reference. A long list with numbers or labels, and with years in most entries is surer than the model.
    const entries = all.flatMap(p => p.ordered.flatMap((l, i) => { if (l.ref !== 'open') return []; let z = i + 1; while (p.ordered[z]?.ref === 'more') z++; return [p.ordered.slice(i, z)]; }));
    const labelled = e => e[0].refNo || KEYED.test(e[0].text), numbered = entries.filter(labelled), firm = numbered.length > 9 && numbered.filter(e => e.some(l => /\b(?:19|20)\d\d\b/.test(l.text))).length > numbered.length * 0.7;
    for (const entry of entries) if (entry.every(l => l.keep) && !(firm && labelled(entry))) entry.forEach(l => { l.ref = null; l.refStart = false; });
  }
  let headSizes = new Set();
  // A front-page title is the largest text in the top half of page one.
  // The name of the journal can be larger, but it is short and stands above.
  const p1 = pages[0], high = p1.ordered.filter(l => l.y < p1.height * 0.5 && l.text.length > 3), words = l => l.text.trim().split(/\s+/).length;
  const top = high.filter(l => words(l) > 2 || l.y > p1.height * 0.15 || !high.some(o => o.y > l.y && o.size > body * 1.3 && words(o) > 3));
  const maxSize = Math.max(0, ...top.map(l => l.size));
  const titleLines = top0 ? [] : maxSize > body * 1.12 ? top.filter(l => l.size > maxSize * 0.96).slice(0, 4) : [];

  const reads = new Map(); if (judged) for (const p of all) for (const l of p.lines) if (l.keep && l.link > 0.9 && l.after?.keep && !(reads.get(l.after)?.link > l.link)) reads.set(l.after, l); // the line that the page model reads before this one
  const helpers = p => {
    // A column that holds only a table has no lines of prose to measure it by.
    const half = { left: p.width * 0.08, right: p.gutter - 4 }, other = { left: p.gutter + 4, right: p.width * 0.92 };
    const colOf = l => p.cols[l.col] || (p.gutter && l.col ? { ...(l.col === 1 ? half : other), w: p.width * 0.4 } : { left: p.width * 0.1, right: p.width * 0.9, w: p.width * 0.8 });
    // Some journals set whole sections, such as the methods, in smaller type than the rest.
    const runs = p.runs ??= (() => {
      const tabs = partsOf(p, ['table'], 0.4), at = new Map(), heads = p.lines.filter(c => c.cap && TABCAP.test(c.text) && c.text.length > 14 && !tabs.some(q => q.y - c.y < body * 5 && c.y - q.y2 < body * 3 && c.x < q.x2 && c.x2 > q.x)); // the cells of a table that the pass did not see can read like text
      const rows = new Set(); for (const c of heads) { let q = c; for (const l of p.lines.filter(l => l.y > c.y && (l.col === c.col || c.full || l.full)).sort((a, b) => a.y - b.y)) { if (l.y - q.y > Math.max(l.size, q.size) * 1.9) break; rows.add(l); q = l; } }
      for (const l of p.lines) if (!rows.has(l) && !l.cap && !l.ref && !l.mono && l.cells < 2 && l.size > body * 0.8 && l.size <= body * 0.93 && l.w > colOf(l).w * 0.9 && sentence(l) && !tabs.some(q => holds(q, l))) { const k = Math.round(l.size * 5) / 5; at.set(k, (at.get(k) || 0) + 1); }
      return [...at].filter(([, n]) => n > 24).map(([k]) => k);
    })();
    const isProse = l => !l.mono && l.cells < 3 && (l.size > body * 0.93 && l.size < body * 1.1 || !l.cap && runs.some(k => Math.abs(l.size - k) < 0.15)) && l.w > colOf(l).w * 0.7;
    const isHead = (l, prev) => {
      // A heading that ends in the middle of a word goes on in the next line.
      const over = cur?.type === 'heading' && cur.last; if (over && /\p{Ll}[-\u00ad‐]$/u.test(over.text) && /^\p{Ll}/u.test(l.text) && over.page === l.page && over.col === l.col && over.bold === l.bold && Math.abs(over.size - l.size) < 0.3 && l.y > over.y && l.y - over.y < l.size * 1.8) return cur.level;
      // The page model decides. How deep a heading lies is read from its number, its words and its type.
      if (l.odds && l.odds[1] > 0.5 && !l.mono && !l.cap && l.text.length < 200 && /\p{L}{2}/u.test(unspaced(l.text)) && (!RUN_IN.test(l.text) || l.link > 0.98 && l.after?.odds?.[1] > 0.9 && l.after !== l && l.after.page === l.page && /^\p{Ll}/u.test(l.after.text)) && !/[,;]$/.test(l.text) && !/^\p{Ll}.*[.,]$/u.test(l.text) && !(reads.get(l)?.odds?.[0] > 0.5 && !/[.!?:]['”")\]]*[\d,–-]*$/.test(reads.get(l).text)) /* the end of a sentence */) {
        const last = cur?.type === 'heading' && cur.last, num = l.text.match(NUMBERED);
        if (last && last.page === l.page && last.col === l.col && !num && Math.abs(last.size - l.size) < 0.5 && last.bold === l.bold && l.y > last.y + 1 && l.y - last.y < l.size * (p.airy ? 2.6 : 1.6) && (/^[\p{Ll}(]/u.test(l.text) || last.w > colOf(last).w * 0.6)) return cur.level;
        if (l.size > body * 1.12) headSizes.add(Math.round(l.size));
        return num ? Math.min(3, num[1].split('.').length) : KNOWN.test(unspaced(l.text)) || l.size > body * 1.35 ? 1 : l.size > body * 1.12 ? 2 : 3;
      }
      if (l.odds?.[0] > 0.9) return 0;
      // With double line spacing no extra white stands over a heading: it is enough that the paragraph above has ended.
      const near = p.airy ? 2.6 : 1.6, closed = p.airy && prev && prev.y < l.y && (cur?.type === 'heading' || /[.!?:)\]]\W*\d*$/.test(prev.text) || prev.w < colOf(prev).w * 0.85);
      if (cur?.type === 'para' && prev && /^key ?words?\b/i.test(cur.text) && cur.text.length < 500 && l.y > prev.y && l.y - prev.y < l.size * 1.5 && Math.abs(l.size - prev.size) < 0.3 && l.bold === prev.bold && /^[\d\p{Ll}]/u.test(l.text)) return 0; // the end of the keywords
      if (l.mono || l.math || /^[•◦∙▪‣●]\s*\p{L}/u.test(l.text) || !/\p{L}{2}/u.test(unspaced(l.text)) || l.cap || CAPTION_TEXT.test(l.text)) return 0;
      // A heading in two or three lines: they share one style that the text below does not have, and the last of them ends early.
      const alike = n => n && n.col === l.col && n.bold === l.bold && Math.abs(n.size - l.size) < 0.4 && n.italic === l.italic, tall = l.size > body * 1.12;
      if ((l.bold || tall) && p.no + (top0 ? 1 : 0) > 1) {
        const last = cur?.type === 'heading' && cur.last;
        if (last && last.page === l.page && alike(last) && l.y > last.y + 1 && l.y - last.y < l.size * near && !NUMBERED.test(l.text) && cur.text.length + l.text.length < 220 && (/^[\p{Ll}(]/u.test(l.text) || last.w > colOf(l).w * 0.6)) return cur.level;
        const run = [l]; for (const n of p.lines.filter(n => n.col === l.col && n.y > l.y + 1).sort((a, b) => a.y - b.y)) { if (!alike(n) || n.y - run.at(-1).y > l.size * near) break; run.push(n); }
        let over = 0, chars = run.reduce((n, o) => n + o.text.length, 0), high = l; for (const n of p.lines.filter(n => n.col === l.col && n.y < l.y - 1).sort((a, b) => b.y - a.y)) { if (!alike(n) || high.y - n.y > l.size * near) break; over++; chars += n.text.length; high = n; }
        if (run.length + over > 3 && chars > 260) return 0; // a paragraph in bold or large type
        const end = run.at(-1), gap = !prev || prev.col !== l.col || l.y - prev.y > p.pitch * 1.25 || closed, below = p.lines.filter(n => n.col === l.col && n.y > end.y + 1).sort((a, b) => a.y - b.y)[0];
        const clear = end.w < colOf(l).w * 0.85 || !below || below.y - end.y > p.pitch * 1.3 || p.airy && l.bold && !below.bold;
        if (gap && clear && (run.length === 2 || run.length === 3 || run.length === 1 && l.bold && l.w >= colOf(l).w * 0.85) && /^[\p{Lu}\d]/u.test(l.text) && !/[.,;:]$/.test(end.text) && below && !(below.bold && Math.abs(below.size - l.size) < 0.4) && l.x < colOf(l).left + body * 3) {
          const n = l.text.match(NUMBERED); if (tall) headSizes.add(Math.round(l.size)); return n ? Math.min(3, n[1].split('.').length) : tall ? (l.size > body * 1.35 ? 1 : 2) : 3;
        }
      }
      // The first line of a paragraph can be large or bold too. It fills the line, and the sentence goes on below it.
      const after = p.lines.find(n => n !== l && n.col === l.col && n.y > l.y + 1 && n.y - l.y < l.size * (near + 0.1) && n.x < l.x2 && n.x2 > l.x);
      if (after && Math.abs(after.size - l.size) < 0.4 && l.w > colOf(l).w * 0.85 && l.text.length > 45 && !/[.!?]$/.test(l.text) && /^[\p{Ll}\d(]/u.test(after.text) && (after.bold !== l.bold || after.w > colOf(l).w * 0.85 || /[-\u00ad‐]$/.test(l.text) || !l.bold)) return 0;
      if (l.mono || l.math || l.text.length > 130 || !/\p{L}{2}/u.test(unspaced(l.text)) || l.cap || CAPTION_TEXT.test(l.text)) return 0;
      const num = l.text.match(NUMBERED), big = l.size > body * 1.12, col = colOf(l);
      const short = l.w < col.w * 0.92, ends = /[.,;:]$/.test(l.text) && !KNOWN.test(l.text);
      if (p.no === 1 && l.marks.filter(m => m.t === 'sup').length > 1) return 0; // the authors' names
      const under = cur?.type === 'heading' && l.bold && Math.abs(cur.last.size - l.size) > 0.5;
      const gapAbove = under || !prev || prev.col !== l.col || l.y - prev.y > p.pitch * 1.25 || closed;
      const styled = big || l.bold || (l.italic && short) || (/^[\p{Lu}\d\s.,:&-]+$/u.test(l.text) && l.text.length > 5 && short);
      if (KNOWN.test(unspaced(l.text)) && (styled || gapAbove)) return 1;
      if (num && short && !ends && (styled || (gapAbove && l.w < col.w * 0.75))) return Math.min(3, num[1].split('.').length);
      if (!styled || ends || !gapAbove) return 0;
      if (big) { headSizes.add(Math.round(l.size)); return l.size > body * 1.35 ? 1 : 2; }
      return short && (l.bold || l.italic) && l.x < col.left + body * (p.airy ? 3.3 : 3) && l.text.split(' ').length < 14 ? 3 : 0;
    };

    return { colOf, isProse, isHead };
  };

  // Every line of a caption, and whether it belongs to a picture as wide as both columns. The first line may be short.
  const captionOf = (l, p, isProse) => {
    if (SKETCH.test(l.text) && l.size > body * 0.8) return { cap: [l], wide: !!l.full };
    const cap = [l], g = p.gutter, beside = n => p.lines.some(o => o.col && o.col !== l.col && Math.abs(o.y - n.y) < n.size && isProse(o));
    let wide = !!l.full;
    const bits = [];
    for (const n of p.lines.filter(n => n.y > l.y + 1).sort((a, b) => a.y - b.y || a.x - b.x)) {
      // Raised and lowered letters of a caption stand on heights of their own.
      if (n.size < l.size * 0.8 && n.text.length < 9 && l.text.length > 30 && !n.cap) { bits.push(n); continue; }
      if (n.keep && saysCaption(l) && Math.abs(n.x - l.x) > n.size * 2) continue; // running text beside the caption
      if (n.x2 < l.x && !l.full) continue; // stands in the column before it
      const q = cap[cap.length - 1], bare = cap.length === 1 && l.text.replace(LABEL, '').trim() === '';
      if (n.x > Math.max(...cap.map(c => c.x2)) + n.size * 0.9 && !n.full && n.col === l.col && (n.y - q.y < q.size * 0.95 || p.lines.some(o => o.y > n.y - 0.5 && o.y < q.y + q.size * 1.85 && Math.abs(o.x - l.x) < 2 && Math.abs(o.size - l.size) < 0.4 && o.y > q.y + 1))) continue; // stands beside the caption
      // The legend can go on in smaller print after a little white: "OPG: orthopantomogram".
      const legend = saysCaption(n) && saysCaption(l) && !n.cap && n.cells < 3 && Math.abs(n.x - l.x) < 3 && n.y - q.y < l.size * 2.6 || !bare && n.size <= l.size + 0.2 && (n.size < body * 0.9 || n.size < l.size * 0.8) && Math.abs(n.x - l.x) < 2 && n.y - q.y < l.size * 2.6 && n.cells < 3 && !n.cap && (FIGCAP.test(l.text) || /^\p{Lu}[\p{L}\d-]{1,12}:/u.test(n.text) || cap.at(-1).legend);
      if (n.y - q.y > Math.max(q.size, bare ? n.size : 0) * (p.airy ? 2.7 : 1.85) && !legend) break;
      if (p.airy && cap.length > 1 && n.y - q.y > (cap[1].y - l.y) * 1.12) break;
      // The head of the table: it stands where the pass sees the table begin, under the caption and away from its left edge.
      if (TABCAP.test(l.text) && n.x > l.x + body * 3 && partsOf(p, ['table'], 0.5).some(t => t.y > q.y - 1 && n.y - n.size * 0.35 > t.y && n.y < t.y2 && n.x > t.x - 4 && n.x2 < t.x2 + 6)) break;
      const joins = n.col === l.col || (wide && n.col === 1) || (n.full && l.col === 1 && !beside(l));
      if (!joins) { if (wide) break; continue; }
      const like = bare ? n.size >= l.size * 0.8 && n.size < Math.max(body * 1.05, l.size + 0.5, n.bold ? l.size * 1.35 : 0) : Math.abs(n.size - q.size) <= 0.7;
      if (n.cap || n.cells > (/\bDOI:? ?10\.\d/.test(n.text) ? 4 : 2) || !(like || legend) || (!(FIGCAP.test(l.text) && l.size < body * 0.93) && !legend && q.w < Math.max(...cap.map(c => c.w)) * 0.75 && /\.$/.test(q.text) && cap.length > 1)) break;
      // A line drawn under a title ends it: what follows is the table.
      if ((!legend || TABCAP.test(l.text)) && !bare && (p.art || []).some(a => a.y2 - a.y < 2 && a.x2 - a.x > 40 && a.x < q.x2 && a.x2 > q.x && a.y > q.y + q.size * 0.3 && a.y2 < n.y - n.size * 0.5)) break;
      if (n.full) wide = true; n.legend = legend; cap.push(n);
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
    // A narrow caption with the picture at its right: the labels of the picture are not part of it.
    const own = cap.filter(n => Math.abs(n.x - l.x) < 3), ends = own.map(n => n.x2).sort((a, b) => a - b), usual = ends[ends.length >> 1];
    if (FIGCAP.test(l.text) && own.length > 2 && usual - l.x < p.width * 0.3 && own.length < cap.length) for (let i = cap.length; i-- > 1;) if (cap[i].x > usual - 3 || (cap[i].x > l.x + 3 && cap[i].text.length < 6)) cap.splice(i, 1);
    const tail = cap.at(-1); for (const n of bits) if (n.y < tail.y + tail.size * 0.5 && n.x > Math.min(...cap.map(c => c.x)) && n.x2 < Math.max(...cap.map(c => c.x2)) + 2) { const at = cap.findLastIndex(c => c.y < n.y + n.size) + 1; cap.splice(Math.max(1, Math.min(at, cap.length - 1)), 0, n); }
    return { cap, wide };
  };

  // Which of the marked tables and pictures belongs to which caption? The nearest one that fits, above, below or beside it, with
  // nothing else in between. Journals put table captions on one side all through an article, so clear cases decide the others.
  const sides = { table: { up: 0, down: 0 }, picture: { up: 0, down: 0 } };
  // Where the lines of a caption end. One of a narrow caption can run on into the labels of the picture beside it.
  const reach = cap => { const ends = cap.map(c => c.x2).sort((a, b) => a - b), usual = ends[ends.length >> 1]; return cap.length > 3 && usual - cap[0].x < 170 ? ends.findLast(x => x < usual + body * 1.5) : ends.at(-1); };
  // What the layout pass saw, and the photographs and drawings that the PDF holds as one image.
  const seenOn = p => p.seen ||= [...partsOf(p, ['table', 'picture'], 0.4), ...(p.art || []).filter(a => a.image && a.x2 - a.x > 40 && a.y2 - a.y > 40 && area(a) > p.width * p.height * 0.03 && area(a) < p.width * p.height * 0.75).map(a => ({ kind: 'picture', score: 0.6, drawn: true, x: a.x, x2: a.x2, y: a.y, y2: a.y2 }))];
  // A picture right under a caption and wider than it is no picture beside that caption.
  const hangs = (p, x, x2, y) => (p.art || []).some(a => a.x < x + body * 4 && a.x2 > x2 && a.y > y - 3 && a.y < y + body * 3 && a.y2 - a.y > body * 5);
  const pairsOn = (p, isProse, used) => {
    const caps = p.lines.filter(l => l.cap && !used.has(l)).map(l => { const { cap } = captionOf(l, p, isProse); return { l, cap, kind: TABCAP.test(l.text) ? 'table' : 'picture', x: Math.min(...cap.map(c => c.x)), x2: reach(cap), y: l.y - l.size, y2: cap.at(-1).y + cap.at(-1).size * 0.3 }; }), out = [];
    for (const c of caps) for (const mark of seenOn(p)) {
      if (mark.drawn && c.kind === 'table') continue;
      // The mark can hold the caption too: one in a narrow column at the left, or one inside the frame of the picture.
      const m = mark, inY = c.y > m.y - body && c.y2 < m.y2 + body, slim = c.kind === 'picture' && c.x2 - c.x < p.width * 0.33, inX = c.x > m.x - 12 && c.x2 < m.x2 + 12;
      const lap = Math.min(c.x2, m.x2) - Math.max(c.x, m.x) > Math.min(c.x2 - c.x, m.x2 - m.x) * 0.5, tall0 = c.y2 - c.y + body;
      const q = slim && inY && hangs(p, c.x, c.x2, c.y2) ? { ...m, y: Math.max(m.y, c.y2) } : slim && inY && c.x < m.x + 8 && c.x2 > m.x + 4 && m.x2 - c.x2 > (m.x2 - m.x) * 0.5 ? { ...m, x: c.x2 + 3 } : slim && inY && c.x2 > m.x2 - 8 && c.x < m.x2 - 4 && c.x - m.x > (m.x2 - m.x) * 0.5 ? { ...m, x2: c.x - 3 } : c.kind === 'picture' && inY && inX && m.y2 - c.y2 < (m.y2 - m.y) * 0.2 && c.y - m.y > (m.y2 - m.y) * 0.5 ? { ...m, y2: c.y - 2 }
        : c.kind === 'table' && lap && m.y < c.y2 && c.y2 - m.y < tall0 && m.y2 - c.y2 > body * 4 ? { ...m, y: c.y2 + 1 } : m; // the mark of a table takes in lines of its caption
      const over = SKETCH.test(c.l.text) ? q.x2 - q.x : Math.min(c.x2, q.x2) - Math.max(c.x, q.x), tall = Math.min(c.y2, q.y2) - Math.max(c.y, q.y - body * 1.5), up = c.y - q.y2, down = q.y - c.y2; let side, gap;
      if (over > Math.min(c.x2 - c.x, q.x2 - q.x) * 0.3 && Math.max(up, down) > -body * 1.5) { side = up > down ? 'up' : 'down'; gap = Math.max(0, up, down); }
      else if (over < 5 && tall > Math.min(c.y2 - c.y, body * 2) * 0.8) { side = 'beside'; const far = Math.max(q.x - c.x2, c.x - q.x2); gap = c.kind === 'picture' && c.x2 - c.x < p.width * 0.33 ? Math.min(far, 25) + far * 0.1 + 30 : far + 30; if (far > p.width * 0.2) continue; } else continue;
      const [a, z] = side === 'up' ? [q.y2, c.y] : [c.y2, q.y];
      if (gap > 70 || (side !== 'beside' && p.lines.some(o => !c.cap.includes(o) && o.y > a + 2 && o.y < z && o.x < Math.max(c.x2, q.x2) && o.x2 > Math.min(c.x, q.x) && (o.cap || isProse(o))))) continue;
      out.push({ c, q, mark, side, cost: gap + (c.kind === q.kind ? 0 : 60) + (q.score < 0.5 ? 15 : 0) - (q.drawn && c.kind === 'picture' ? 5 : 0) });
    }
    return out;
  };
  const claimsOn = (p, isProse, used) => {
    const pairs = pairsOn(p, isProse, used), got = new Map(), taken = new Set();
    for (const e of pairs) { const s = sides[e.c.kind]; e.cost += e.side === 'beside' ? 0 : (s.up === s.down ? (e.c.kind === 'table') === (e.side === 'up') : e.side === (s.up > s.down ? 'down' : 'up')) ? 45 : 0; }
    const same = (m, n) => m === n || shared(m, n) > (area(m) + area(n)) * 0.42; // one thing can be marked twice
    // The best way to share them out as a whole. One that is a little nearer to a caption can be the only one for the next.
    const ls = [...new Set(pairs.sort((a, b) => a.cost - b.cost).map(e => e.c.l))].slice(0, 7), of = ls.map(l => pairs.filter(e => e.c.l === l).slice(0, 5)); let best = { cost: Infinity, set: [] };
    const share = (n, cost, set) => {
      if (cost >= best.cost) return; if (n === ls.length) { best = { cost, set }; return; }
      for (const e of of[n]) if (!set.some(o => same(o.mark, e.mark))) share(n + 1, cost + e.cost, [...set, e]);
      share(n + 1, cost + 130, set);
    };
    share(0, 0, []); for (const e of best.set) { got.set(e.c.l, e); taken.add(e.mark); }
    for (const e of pairs) if (!got.has(e.c.l) && ![...taken].some(m => same(m, e.mark))) { got.set(e.c.l, e); taken.add(e.mark); }
    // A mark over two pictures, one of which has its own caption: the other caption takes what is left.
    for (const [l, e] of got) {
      const rest = [...got.values()].filter(o => o !== e).map(o => o.mark), two = m => rest.some(o => area(m) > area(o) * 1.3 && shared(m, o) > area(o) * 0.8);
      if (two(e.mark)) { const o = pairs.find(o => o.c.l === l && !two(o.mark) && !rest.some(m => same(m, o.mark))); if (o) got.set(l, o); }
    }
    // One panel of a picture that has its own caption is not the picture of another caption.
    for (const [l, e] of got) if ([...got.values()].some(o => o !== e && o.cost < e.cost && area(o.mark) > area(e.mark) * 1.3 && shared(o.mark, e.mark) > area(e.mark) * 0.8)) got.delete(l);
    return got;
  };

  // Some journals draw a frame around a table and set its caption right under the frame. A long one can start on the page before.
  const frames = p => (p.art || []).filter(a => !a.image && a.x2 - a.x > p.width * 0.35 && a.y2 - a.y > body * 5 && a.y2 - a.y < p.height * 0.87 && !p.lines.some(n => n.cap && within(a, n)) && p.lines.filter(n => within(a, n)).length > 1);
  // A line can be drawn in pieces, one for each cell.
  const strokes = p => { const out = []; for (const a of (p.art || []).filter(a => !a.image && a.y2 - a.y < 2 && !(p.art || []).some(b => b.image && b.y2 - b.y > 40 && a.y > b.y + 2 && a.y2 < b.y2 - 2 && a.x > b.x - 2 && a.x2 < b.x2 + 2)).sort((a, b) => a.y - b.y || a.x - b.x)) { const q = out.findLast(q => Math.abs(q.y - a.y) < 0.6 && a.x < q.x2 + 2 && a.x2 > q.x - 2); if (q) { q.x2 = Math.max(q.x2, a.x2); q.x = Math.min(q.x, a.x); } else out.push({ ...a }); } return out; };
  const within = (a, n) => n.x >= a.x - 2 && n.x2 <= a.x2 + 2 && n.y > a.y && n.y - n.size < a.y2;
  const framed = (p, l) => frames(p).filter(a => a.x <= l.x && a.x2 > l.x2 - 2 && a.y2 < l.y - l.size * 0.5 && a.y2 > l.y - l.size * 3.5).sort((a, b) => b.y2 - b.y - a.y2 + a.y)[0];
  const carried = p => {
    const next = all[p.no]; if (!next) return null;
    const sign = p.lines.find(l => ONWARD.test(l.text)), held = sign && next.lines.some(l => FROM.test(l.text)) && frames(p).filter(a => within(a, sign)).sort((a, b) => area(b) - area(a))[0]; if (held) return held;
    const goes = [...next.lines.filter(l => l.cap && TABCAP.test(l.text)).map(l => framed(next, l)), carried(next)].find(a => a && a.y < next.height * 0.12);
    return goes && frames(p).filter(a => a.y2 > p.height * 0.88 && Math.abs(a.x - goes.x) < 3 && Math.abs(a.x2 - goes.x2) < 3).sort((a, b) => a.y - b.y)[0] || null;
  };

  // A wide table can go on over whole pages without its head, its caption or any line drawn. Such a page has nothing but rows, and
  // the page before it is a page of the same table.
  const rowsOnly = p => p.wholly ??= (() => { const ls = p.lines.filter(l => !l.ref); return ls.length > 9 && ls.filter(l => l.cells > 2).length > ls.length * 0.4 && ls.filter(l => sentence(l) && l.cells < 2).length < ls.length * 0.05; })();
  const sheet = p => { const last = all[p.no - 2]; return !!last && rowsOnly(p) && !p.lines.some(l => l.cap) && Math.abs(last.width - p.width) < 2 && rowsOnly(last) && (last.lines.some(l => l.cap && TABCAP.test(l.text)) || sheet(last)); };

  // A picture with several panels: the layout pass often sees each panel alone. Take the panels and drawings around it that no
  // other caption has, as long as no running text and no caption comes between.
  const panels = (p, q, claims, cap, isProse, far = p.gutter ? 45 : 80) => {
    const taken = [...claims.values()].map(e => e.mark), page = p.width * p.height, big = a => a.x2 - a.x > 20 && a.y2 - a.y > 20 && area(a) < page * 0.75;
    const pieces = [...partsOf(p, ['picture', 'table'], 0.4).filter(m => !taken.includes(m) && (m.kind === 'picture' || m.score < 0.6)), ...(p.art || []).filter(a => (a.image || a.x2 - a.x < p.width * 0.8) && big(a))], text = p.lines.filter(n => isProse(n) && /\p{Ll}{2,}.*\s\p{Ll}{2,}/u.test(n.text) || n.cap || n.ref || cap.includes(n)), at = (b, n) => { const y = n.y - n.size * 0.35; return y > b.y && y < b.y2 && n.x < b.x2 - 3 && n.x2 > b.x + 3; };
    let box = { x: q.x, x2: q.x2, y: q.y, y2: q.y2 }; const left = new Set(pieces);
    for (let again = true; again;) {
      again = false;
      for (const s of left) {
        if (Math.max(s.x - box.x2, box.x - s.x2, s.y - box.y2, box.y - s.y2) > far) continue;
        const u = { x: Math.min(box.x, s.x), x2: Math.max(box.x2, s.x2), y: Math.min(box.y, s.y), y2: Math.max(box.y2, s.y2) };
        if (text.some(n => at(u, n) && !at(box, n)) || taken.some(m => shared(m, u) > area(m) * 0.1 && shared(m, box) < area(m) * 0.1)) continue;
        left.delete(s); if (area(u) > area(box) * 1.001) { box = u; again = true; }
      }
    }
    return { ...q, ...box };
  };

  // Pictures: find captions first and claim the area they describe. `lost` are figure captions with no picture near them.
  const regionsOf = (p, used) => {
    const { colOf, isProse, isHead } = helpers(p), regions = [], lost = [], claims = claimsOn(p, isProse, used);
    const others = new Set(p.lines.filter(l => l.cap && !used.has(l)).flatMap(l => captionOf(l, p, isProse).cap));
    for (const l of p.ordered) {
      if (used.has(l) || !l.cap) continue;
      if (SKETCH.test(l.text) && !claims.has(l)) continue;
      const { cap, wide } = captionOf(l, p, isProse);
      const same = p.lines.filter(n => wide || n.col === l.col || n.full).sort((a, b) => a.y - b.y).filter(n => !cap.includes(n));
      const col = wide ? { left: Math.min(...p.lines.map(n => n.x)), right: Math.max(...p.lines.map(n => n.x2)) } : { ...colOf(l) };
      const rowNext = n => { const o = same.filter(o => o.y > n.y + 1 && o.y - n.y < n.size * 2.2); return o.length > 0 && o[0].cells > 2; }; // the head of a table column is no heading
      // A wide row of a table can look like a line of text. It stands by itself, or it has cells.
      const tab = TABCAP.test(l.text), cells = (n, d) => same.some(o => o.cells > 1 && (o.y - n.y) * d > 1 && (o.y - n.y) * d < n.size * 5.5) || (d > 0 ? l.y > n.y && l.y - n.y < n.size * 4 : cap.at(-1).y < n.y && n.y - cap.at(-1).y < n.size * 4);
      const rowLike = n => tab && !same.some(o => o !== n && isProse(o) && o.cells < 2 && Math.abs(o.y - n.y) < n.size * 2.2) && cells(n, 1) && cells(n, -1);
      const lastCap = cap[cap.length - 1], stop = n => (others.has(n) && !cap.includes(n)) || (isProse(n) && !rowLike(n)) || (n.full && !wide) || (n.cells === 1 && n.size > body * 0.95 && isHead(n, null) && !rowNext(n)) || used.has(n) || n.cap;
      let above = same.filter(n => n.y < l.y - 1).reverse().find(stop); const below = same.find(n => n.y > lastCap.y + 1 && stop(n));
      // The short last line of a paragraph belongs to the paragraph, not to the picture under it.
      for (let n = above; n && isProse(n);) { above = n; n = same.find(o => o.y > above.y + 1 && o.y < l.y - 1 && o.y - above.y < above.size * 1.6 && Math.abs(o.size - above.size) < 0.3 && o.cells === 1 && Math.abs(o.x - above.x) < body * 2.5); if (n && !isProse(n)) { above = n; break; } }
      const roomUp = [above ? above.y + above.size * 0.4 : Math.min(p.height * 0.07, l.y - l.size), l.y - l.size * 1.1];
      const roomDown = [lastCap.y + lastCap.size * 0.45, below ? below.y - below.size * 1.1 : null];
      if (roomDown[1] === null) { const rest = same.filter(n => n.y > lastCap.y + 1); roomDown[1] = rest.length ? rest[rest.length - 1].y + 6 : roomDown[0]; }
      const isTab = TABCAP.test(l.text), hUp = roomUp[1] - roomUp[0], hDown = roomDown[1] - roomDown[0];
      let pick = isTab ? (hDown > body * 2 ? roomDown : roomUp) : (hUp > body * 3 ? roomUp : roomDown);
      const frame = isTab && framed(p, l);
      // A narrow caption at the left with the table at its right, between rules.
      const right = Math.max(...cap.filter(n => n.x < l.x + 3).map(n => n.x2)), rules = isTab && right - l.x < p.width * 0.4 ? strokes(p).filter(a => a.x > right + 2 && a.x2 - a.x > p.width * 0.2 && a.x < right + body * 4) : [];
      const head = rules.filter(a => Math.abs(a.y - l.y + l.size * 0.6) < l.size * 1.4).sort((a, b) => a.y - b.y)[0];
      if (head && !(claims.get(l)?.side === 'down' && p.gutter > right - 3 && p.gutter < head.x + 3)) { // not the next column, where this caption has its table below it
        const free = p.lines.filter(n => !used.has(n) && n.x > right && n.x >= head.x - 4 && n.y > head.y - 1).sort((a, b) => a.y - b.y), rows = []; for (const n of free) { if (rows.length && n.y - rows.at(-1).y > n.size * 2.6 || isProse(n) && n.x2 > head.x2 + 6) break; rows.push(n); }
        const last = Math.max(...rows.map(n => n.y));
        if (rows.length > 2 && !p.lines.some(n => n.x < right && n.x2 > head.x && n.y > head.y + 2 && n.y < last && !n.cap && !cap.includes(n))) {
          const said = cap.filter(n => n.x < l.x + 3); rows.forEach(n => used.add(n)); said.forEach(n => used.add(n));
          regions.push({ at: l, inside: rows.map(n => n.text).join('\n'), kind: 'table', cap: said, crop: { page: p.no, x: Math.max(0, head.x - 3), x2: Math.min(p.width, Math.max(head.x2, ...rows.map(n => n.x2)) + 3), y: Math.max(0, head.y - 2), y2: Math.min(p.height, Math.max(...rows.map(n => n.low)) + 3) } }); continue;
        }
      }
      if (frame) {
        const rows = p.lines.filter(n => !used.has(n) && !cap.includes(n) && within(frame, n)); rows.forEach(n => used.add(n)); cap.forEach(n => used.add(n));
        regions.push({ at: l, inside: rows.map(n => n.text).join('\n'), kind: 'table', cap, crop: { page: p.no, x: Math.max(0, frame.x - 2), x2: Math.min(p.width, frame.x2 + 2), y: Math.max(0, frame.y - 2), y2: frame.y2 + 2 } }); continue;
      }
      // Lines of the same width over the head, under the head and at the end mark a whole table, also when its cells read like prose.
      const lines3 = isTab ? strokes(p).filter(a => a.x2 - a.x > (col.right - col.left) * 0.85 && a.x < l.x + body * 3 && (a.x > l.x - body * 3 || !p.gutter && a.x2 > col.right - 3) && a.y > lastCap.y - 1) : [], first3 = lines3[0];
      if (first3 && first3.y < lastCap.y + body * 3) {
        const same3 = lines3.filter(a => Math.abs(a.x - first3.x) < 3 && Math.abs(a.x2 - first3.x2) < 3), next3 = p.lines.filter(n => n.cap && n !== l && !cap.includes(n) && n.y > lastCap.y + 1 && n.x < first3.x2 && n.x2 > first3.x).map(n => n.y - n.size), end3 = same3.filter(a => a.y < Math.min(p.height * 0.93, ...next3)).at(-1);
        const rows = p.lines.filter(n => !used.has(n) && !cap.includes(n) && within({ ...first3, x: first3.x - 3, x2: first3.x2 + 3, y2: end3?.y || 0 }, n)), prose3 = rows.filter(n => n.w > (first3.x2 - first3.x) * 0.8 && n.cells < 2 && isProse(n));
        if ((same3.length > 2 || rows.filter(n => n.cells > 1).length > rows.length * 0.5) && end3 && end3 !== first3 && end3.y - first3.y > body * 8 && rows.length > 5 && prose3.length < rows.length * 0.1 && !p.lines.some(n => !rows.includes(n) && !used.has(n) && n.y > first3.y + 2 && n.y < end3.y && n.x < first3.x2 - 4 && n.x2 > first3.x + 4)) {
          rows.forEach(n => used.add(n)); cap.forEach(n => used.add(n));
          regions.push({ at: l, inside: rows.map(n => n.text).join('\n'), kind: 'table', cap, crop: { page: p.no, x: Math.max(0, first3.x - 3), x2: Math.min(p.width, first3.x2 + 3), y: Math.max(0, Math.min(first3.y - 2, Math.max(lastCap.low + 1, Math.min(first3.y, ...rows.map(n => n.high)) - body * 0.6))), y2: end3.y + 3 } }); continue; // the head can stand on a bar, which is drawn as one thick line
        }
      }
      // Is there anything on that side at all? If not, or if this journal always uses the other side, look there.
      const holdsAny = r => same.some(n => !(n.marks[0]?.t === 'sup' && n.marks[0].s === 0 && n.cells < 2 && /\p{L}{3}/u.test(n.text)) && n.y > r[0] && n.y < r[1] + 1) || (p.art || []).some(a => a.y > r[0] - 2 && a.y2 < r[1] + 2 && a.x < col.right && a.x2 > col.left && a.x2 - a.x + a.y2 - a.y > 20), v = sides[isTab ? 'table' : 'picture'], other = pick === roomUp ? roomDown : roomUp;
      const voted = v.up >= 2 && v.up > v.down * 2 ? roomUp : v.down >= 2 && v.down > v.up * 2 ? roomDown : null;
      if (other[1] - other[0] > body * 3 && (voted === other || !holdsAny(pick)) && (holdsAny(other) && (!isTab || same.filter(n => n.y > other[0] && n.y < other[1] + 1 && n.cells > 1).length > 1))) pick = other;
      // A picture is drawn on one side, and a line or a header is all there is on the other.
      const pic = r => (p.art || []).some(a => a.y > r[0] - 4 && a.y2 < r[1] + 4 && a.x < col.right && a.x2 > col.left && a.y2 - a.y > body * 4) || partsOf(p, ['picture'], 0.5).some(q => q.y > r[0] - body && q.y2 < r[1] + body && Math.min(q.x2, col.right) - Math.max(q.x, col.left) > (q.x2 - q.x) * 0.5);
      if (!isTab && !pic(pick) && pick[1] - pick[0] < body * 8 && pic(pick === roomUp ? roomDown : roomUp)) pick = pick === roomUp ? roomDown : roomUp;
      // Nothing but a grey bar on that side of a table: its rows are on the other one.
      const rowsIn = r => same.filter(n => n.y > r[0] && n.y < r[1] + 1 && !n.cap), drawn = r => (p.art || []).some(a => a.image && a.y > r[0] - 4 && a.y2 < r[1] + 4 && a.y2 - a.y > body * 4);
      if (isTab && !rowsIn(pick).length && !drawn(pick) && (rowsIn(pick === roomUp ? roomDown : roomUp).filter(n => n.cells > 1).length > 0 || drawn(pick === roomUp ? roomDown : roomUp))) pick = pick === roomUp ? roomDown : roomUp;
      // A table straight above a figure ends at the white space between them.
      if (isTab && pick === roomDown && below?.cap && FIGCAP.test(below.text)) {
        const ys = [lastCap.y, ...same.filter(n => n.y > pick[0] && n.y < pick[1]).map(n => n.y), pick[1]], k = ys.findIndex((y, i) => i > 1 && y - ys[i - 1] > body * 4);
        if (k > 0) pick[1] = ys[k - 1] + 6;
        const frame = (p.art || []).filter(a => a.y > lastCap.y + body * 3 && a.y2 < below.y && a.y2 > below.y - below.size * 4 && a.x2 - a.x > (col.right - col.left) * 0.4 && a.y2 - a.y > body * 6 && same.filter(n => n.y > pick[0] && n.y < a.y).length > 2).sort((a, b) => a.y - b.y)[0];
        if (frame) pick[1] = Math.min(pick[1], frame.y - 1);
      }
      // The layout pass saw it somewhere else than this side of the caption.
      const claim = claims.get(l), seen = claim?.q, beyond = seen && p.gutter && !wide && l.col && p.lines.filter(n => n.col && n.col !== l.col && isProse(n) && n.x < seen.x2 && n.x2 > seen.x && n.y > seen.y && n.y < seen.y2 && (l.col === 2 ? n.x < seen.x - 5 : n.x2 > seen.x2 + 5)).length > 3;
      const q = beyond ? { ...seen, ...(l.col === 2 ? { x: Math.max(seen.x, p.gutter) } : { x2: Math.min(seen.x2, p.gutter) }) } : seen, mine = { x: col.left, x2: col.right, y: pick[0], y2: pick[1] };
      // It must not reach over the running text.
      const over = q && q.score < 0.7 && isTab && q.kind === 'picture' ? p.lines.filter(n => isProse(n) && n.cells < 2 && !cap.includes(n) && holds(q, n) && (n.y < pick[0] || n.y > pick[1] + 1) && Math.abs(n.size - body) < body * 0.05).length : 0;
      const reaches = q && q.score >= 0.6 && [...claims.values()].some(e => e !== claim && e.q.score >= 0.6 && shared(mine, e.q) > area(e.q) * 0.15); // mine would take a part of another picture
      if (q && over < 5 && (claim.side === 'beside' || reaches || shared(mine, q) < area(q) * 0.75)) {
        const g = isTab || beyond ? q : panels(p, q, claims, cap, isProse);
        const inside = p.lines.filter(n => !used.has(n) && !cap.includes(n) && !n.cap && holds(g, n, body * 2)), rows = p.lines.filter(n => inside.includes(n) || (!used.has(n) && !cap.includes(n) && !n.cap && n.x >= g.x - body && n.x2 <= g.x2 + body && n.y > g.y && n.y - n.size < g.y2));
        rows.forEach(n => used.add(n)); cap.forEach(n => used.add(n));
        // The mark can end a little inside the picture itself. Take the whole of it, up to its caption.
        const whole = isTab ? [] : (p.art || []).filter(a => a.image && area(a) < p.width * p.height * 0.75 && shared(a, g) > area(a) * 0.8 && !cap.some(c => c.y - c.size * 0.5 > a.y && c.y < a.y2));
        regions.push({ at: l, inside: rows.map(n => n.text).join('\n'), kind: isTab ? 'table' : 'figure', cap, crop: { page: p.no, x: Math.max(0, Math.min(g.x, ...whole.map(a => a.x), ...rows.map(n => n.x)) - 3), x2: Math.min(p.width, Math.max(g.x2, ...whole.map(a => a.x2), ...rows.map(n => n.x2)) + 3),
          y: Math.max(0, Math.min(g.y, ...whole.map(a => a.y), ...rows.map(n => n.high)) - 2), y2: Math.min(p.height, Math.max(g.y2, ...whole.map(a => a.y2), ...rows.map(n => n.low)) + 2) } });
        continue;
      }
      // No mark, but a narrow caption with drawings at its right, above the next text.
      const slim = !isTab && !claim && reach(cap) - l.x < p.width * 0.33 && !(p.art || []).some(a => a.x < l.x2 && a.x2 > l.x && a.y2 < l.y && a.y2 > l.y - body * 5 && a.y2 - a.y > body * 2) && !hangs(p, l.x, reach(cap), cap.at(-1).y);
      if (slim) {
        const from = reach(cap) + 2, floor = Math.min(p.height * 0.93, ...p.lines.filter(n => n.y > l.y && !cap.includes(n) && n.x2 > from && (n.cap || isProse(n) || isHead(n, null))).map(n => n.y - n.size * 1.1)), at = a => a.x > from - 6 && a.y > l.y - l.size * 3 && a.y2 < floor + 2;
        const art = (p.art || []).filter(at), rows = p.lines.filter(n => !used.has(n) && !cap.includes(n) && at({ x: n.x, y: n.y - n.size, y2: n.y })), both = [...art, ...rows.map(n => ({ x: n.x, x2: n.x2, y: n.high, y2: n.low }))];
        if (art.some(a => a.y2 - a.y > body) && both.length > 2 && Math.min(...both.map(a => a.y)) < cap.at(-1).y && Math.max(...both.map(a => a.y2)) - Math.min(...both.map(a => a.y)) > body * 3) {
          rows.forEach(n => used.add(n)); cap.forEach(n => used.add(n));
          regions.push({ at: l, inside: rows.map(n => n.text).join('\n'), kind: 'figure', cap, crop: { page: p.no, x: Math.max(0, Math.min(...both.map(a => a.x)) - 3), x2: Math.min(p.width, Math.max(...both.map(a => a.x2)) + 3), y: Math.max(0, Math.min(...both.map(a => a.y)) - 3), y2: Math.max(...both.map(a => a.y2)) + 3 } }); continue;
        }
      }
      // The picture on that side has its own caption. This one belongs to a picture on the page before or after.
      if (!isTab && !claim && [...claims.values()].some(e => e.c.kind === 'picture' && shared(mine, e.q) > area(e.q) * 0.5)) { lost.push({ at: l, cap }); continue; }
      // An equation and its sentence stand between the text and a picture that begins further down. The page model tells them from labels.
      if (judged && !isTab && !wide && pick[1] < l.y && claim?.q.score >= 0.6 && claim.q.y - pick[0] > body * 2) {
        const over = same.filter(n => n.y > pick[0] && n.low <= claim.q.y + 1), mine = over.filter(n => saysMath(n) || n.sure > 0.6), end = Math.max(...mine.map(n => n.low));
        if (mine.length * 2 >= over.filter(n => mine.includes(n) || n.text.replace(/\s/g, '').length > 2).length && mine.some(n => saysMath(n) || n.keep) && !(p.art || []).some(a => a.x < col.right && a.x2 > col.left && a.y > pick[0] - 4 && a.y < end - 1 && (a.image || a.y2 > end + body))) pick = [end + 1, pick[1]];
      }
      if (pick[1] - pick[0] < body * 1.5) { if (!isTab) lost.push({ at: l, cap }); continue; }
      const inside = same.filter(n => n.y > pick[0] && n.y < pick[1] + 1);
      // The caption stands in one column, but what it describes runs through both.
      if (p.gutter && !wide && l.col) {
        const beyond = p.lines.filter(n => !same.includes(n) && !cap.includes(n) && !used.has(n) && n.y - n.size > pick[0] - 2 && n.y < pick[1] + 1), through = (p.art || []).filter(a => a.x < p.gutter - 12 && a.x2 > p.gutter + 12 && a.y > pick[0] - 4 && a.y2 < pick[1] + 4);
        if (through.length && !beyond.some(n => isProse(n) || n.cap || n.ref || n.refHead)) { inside.push(...beyond); col.left = Math.min(col.left, ...through.map(a => a.x), ...beyond.map(n => n.x)); col.right = Math.max(col.right, ...through.map(a => a.x2), ...beyond.map(n => n.x2)); }
      }
      // Whole sentences in the size of the text, and nothing drawn: the label was only named in the text.
      const told = inside.filter(n => sentence(n) && n.cells < 3 && Math.abs(n.size - body) < body * 0.05).length;
      if (!claim && told > 4 && (isTab ? told > inside.length * 0.5 && !strokes(p).some(a => a.x2 - a.x > 60 && a.y > pick[0] - 4 && a.y2 < pick[1] + 4) : !pic(pick))) { l.cap = false; continue; }
      inside.forEach(n => used.add(n)); cap.forEach(n => used.add(n));
      // Pictures may be wider than the text around them. Stay inside the column when there are two.
      const art = (p.art || []).filter(a => { const m = (a.y + a.y2) / 2; return m > pick[0] && m < pick[1] && (!p.gutter || wide || (l.col === 1 ? a.x2 < p.gutter + 6 : a.x > p.gutter - 6)); });
      // A picture that reaches out of this side is taken whole.
      const all1 = isTab || beyond || !inside.length ? null : panels(p, { x: col.left, x2: col.right, y: pick[0], y2: pick[1] }, claims, cap, isProse, -5); if (all1 && all1.y < pick[0]) { pick = [all1.y, pick[1]]; for (const n of p.lines) if (!used.has(n) && !n.cap && holds(all1, n)) { used.add(n); inside.push(n); } }
      const low = pick[1] - pick[0] < body * 6 && !art.some(a => a.y2 - a.y > body * 1.5) && inside.filter(n => n.text.length < 40).length < 3; // a strip between two lines is no picture
      if (!isTab && (low || !inside.length) && (low || !art.length || pick === roomDown && pick[1] - pick[0] < body * 8)) lost.push({ at: l, cap }); // only white space, as far as we can see
      regions.push({ at: l, inside: inside.map(n => n.text).join('\n'), kind: isTab ? 'table' : 'figure', cap,
        crop: { page: p.no, x: Math.max(0, Math.min(col.left, ...inside.map(n => n.x), ...art.map(a => a.x)) - 5), x2: Math.min(p.width, Math.max(col.right, ...inside.map(n => n.x2), ...art.map(a => a.x2)) + 5), y: Math.max(0, above || pick !== roomUp ? pick[0] : Math.min(pick[0], ...art.map(a => a.y - 2))), y2: pick[1] } });
    }
    const cont = carried(p) || (!regions.length && sheet(p) ? { x: Math.min(...p.lines.map(l => l.x)), x2: Math.max(...p.lines.map(l => l.x2)), y: Math.min(...p.lines.map(l => l.high)), y2: Math.max(...p.lines.map(l => l.low)) } : null);
    if (cont) { const rows = p.lines.filter(n => !used.has(n) && within(cont, n)); if (rows.length) { rows.forEach(n => used.add(n)); regions.push({ at: rows[0], goesOn: !carried(p), inside: rows.map(n => n.text).join('\n'), kind: 'table', cap: [], crop: { page: p.no, x: Math.max(0, cont.x - 2), x2: cont.x2 + 2, y: Math.max(0, cont.y - 2), y2: cont.y2 + 2 } }); } }
    support(p, used, regions, { isProse, colOf });
    // The notes in small print under a table are part of it.
    for (const r of regions) if (r.kind === 'table' && r.crop?.page === p.no) {
      const under = p.lines.filter(n => !used.has(n) && !n.cap && !n.ref && !n.refHead && n.size < body * 0.97 && n.y - n.size > r.crop.y2 - body && n.x > r.crop.x - 4 && n.x2 < r.crop.x2 + body * 2).sort((a, b) => a.y - b.y), run = [];
      for (const n of under) { const q = run.at(-1); if (n.y - (q ? q.y : r.crop.y2) > (q ? q.size * 1.8 : body * 2.6) || q && n.size > q.size * 1.3) break; run.push(n); }
      const noted = run.length && (/^(?:\*|†|abbreviations?|notes?\b|source|data (?:are|is)|values? (?:are|is)|n ?\(%\)|n ?=|p ?[<=]|[*†‡§]?p[- ]values?)/i.test(run[0].text) || run[0].marks.some(m => m.t === 'sup' && m.s === 0));
      const foot = Math.max(...run.map(n => n.y)); if (!run.length || run[0].size > body * 0.93 && !noted || run.length > 14 || p.lines.some(n => !run.includes(n) && !used.has(n) && n.y < foot + 1 && n.y - n.size > r.crop.y2 - body && n.x < r.crop.x2 && n.x2 > r.crop.x)) continue;
      run.forEach(n => used.add(n)); r.crop.y2 = Math.max(r.crop.y2, ...run.map(n => n.low)) + 2; r.inside = [r.inside, ...run.map(n => n.text)].join('\n');
    }
    // Sentences between the first and the last line of a table: the printed line that closes it is as wide as the one under the caption.
    if (judged) for (const r of regions) if (r.kind === 'table' && r.cap?.length && r.crop?.page === p.no && !r.crop.turn) {
      const lines = (p.art || []).filter(a => !a.image && a.y2 - a.y < 3 && a.x2 - a.x > p.width * 0.35), last = Math.max(...r.cap.map(n => n.y)), first = lines.find(a => a.y > last - 1 && a.y < last + body * 2); if (!first) continue;
      const end = lines.filter(a => a.y > r.crop.y2 + body && Math.abs(a.x - first.x) < 2 && Math.abs(a.x2 - first.x2) < 2).sort((a, b) => a.y - b.y)[0], rest = end ? p.lines.filter(n => n.y > r.crop.y2 && n.y < end.y && n.x > first.x - 3 && n.x2 < first.x2 + 3) : [];
      if (rest.length < 2 || rest.some(n => used.has(n) || n.cap || n.like !== 'table' && n.sure > 0.9) || rest.filter(n => n.like === 'table').length < rest.length * 0.6 || regions.some(o => o !== r && o.crop?.page === p.no && shared(o.crop, { x: first.x, x2: first.x2, y: r.crop.y2, y2: end.y }) > 0)) continue;
      rest.forEach(n => used.add(n)); r.crop.y2 = end.y2 + 2; r.inside = [r.inside, ...rest.map(n => n.text)].join('\n');
    }
    for (const r of regions) if (r.kind === 'table' && r.crop?.page === p.no && !r.crop.turn) fit(p, r, used, regions, others);
    // A picture without a caption, such as the one beside an abstract, is shown where it stands.
    if (p.no < all.length) for (const q of partsOf(p, ['picture'], 0.4).map(q => q.score >= 0.6 ? q : (p.art || []).find(a => a.image && shared(a, q) > Math.max(area(a), area(q)) * 0.75)).filter(Boolean)) { // less sure, but a picture is stored right there
      const w = a => Math.min(a.x2, q.x2) - Math.max(a.x, q.x), inIt = (p.art || []).filter(a => shared(a, q) > area(a) * 0.8 && w(a) > 0), lines = p.lines.filter(n => holds(q, n));
      if (area(q) < p.width * p.height * 0.04 || p.no === 1 && q.y < p.height * 0.15 || !(inIt.some(a => a.image) || inIt.length > 9) || regions.some(r => r.crop?.page === p.no && shared(r.crop, q) > area(q) * 0.1) || lines.some(n => used.has(n) || n.cap || sentence(n))) continue;
      const mid = (q.x + q.x2) / 2, at = p.ordered.find(n => n.y > q.y2 - n.size && !lines.includes(n) && (!n.col || !p.gutter || n.col === (mid < p.gutter ? 1 : 2))) || p.ordered.at(-1); if (!at || used.has(at)) continue;
      lines.forEach(n => used.add(n));
      regions.push({ at: lines[0], before: lines[0] ? null : at, inside: lines.map(n => n.text).join('\n'), kind: 'figure', cap: [], crop: { page: p.no, x: Math.max(0, Math.min(q.x, ...inIt.map(a => a.x), ...lines.map(n => n.x)) - 3), x2: Math.min(p.width, Math.max(q.x2, ...inIt.map(a => a.x2), ...lines.map(n => n.x2)) + 3), y: Math.max(0, Math.min(q.y, ...inIt.map(a => a.y), ...lines.map(n => n.high)) - 2), y2: Math.min(p.height, Math.max(q.y2, ...inIt.map(a => a.y2), ...lines.map(n => n.low)) + 2) } });
    }
    // An equation that is stored as a picture has no letters. It is shown where it stands.
    for (const q of partsOf(p, ['formula'], 0.5)) {
      const image = (p.art || []).find(a => a.image && shared(a, q) > area(q) * 0.6 && a.y2 - a.y < body * 12), c = image; if (!c || p.lines.some(n => shared({ x: n.x, x2: n.x2, y: n.y - n.size * 0.7, y2: n.y }, c) > 0) || regions.some(r => r.crop?.page === p.no && shared(r.crop, c) > 0)) continue;
      const at = p.ordered.find(n => n.y > c.y2 && (!n.col || !p.gutter || n.col === ((c.x + c.x2) / 2 < p.gutter ? 1 : 2))); if (!at || used.has(at)) continue;
      regions.push({ at: null, before: at, inside: '', kind: 'math', text: '', cap: [], crop: { page: p.no, x: Math.max(0, c.x - 3), x2: Math.min(p.width, c.x2 + 3), y: Math.max(0, c.y - 2), y2: Math.min(p.height, c.y2 + 2) } });
    }
    for (const r of regions) if (r.kind !== 'math' && r.crop?.page === p.no && !r.crop.turn) trim(p, r, used, others);
    return { regions, lost };
  };

  // The rules and the layout pass found the same table, and the pass saw a row more at an edge. Take that row in. Where the pass
  // saw the end of the table and only running text follows, the table ends there.
  const fit = (p, r, used, regions, others) => {
    const c = r.crop, on = (a, b) => shared(a, b) / area(b), q = partsOf(p, ['table'], 0.4).filter(q => on(c, q) > 0.5 && shared(c, q) > area(c) * 0.25 && !regions.some(o => o !== r && o.kind !== 'math' && o.crop?.page === p.no && on(o.crop, q) > 0.1)).sort((a, b) => shared(c, b) - shared(c, a))[0]; if (!q) return;
    const mid = l => l.y - l.size * 0.3, over = l => Math.min(l.x2, q.x2) - Math.max(l.x, q.x) > (l.x2 - l.x) * 0.3, first = r.cap[0];
    const rows = (y, y2) => p.lines.filter(l => over(l) && mid(l) > y && mid(l) < y2), taken = l => used.has(l) && !r.cap.includes(l) && !r.inside.includes(l.text);
    // A caption beside the table can share its first lines with the head of the table.
    const beside = first && first.x < q.x - body * 2 && r.cap.some(l => mid(l) > q.y && l.x < q.x - body * 2), add = ls => { for (const l of ls) if (!used.has(l)) { used.add(l); r.inside += '\n' + l.text; } };
    const up = rows(q.y - 1, c.y), down = rows(c.y2, q.y2 + 1);
    const runs = l => p.lines.some(n => !used.has(n) && n.y > l.y && !down.includes(n) && n.y - l.y < l.size * 1.45 && Math.abs(n.x - l.x) < 2 && Math.abs(n.size - l.size) < 0.3); // a paragraph goes on under it
    if (q.y < c.y - 3 && up.length && up.length < 7 && !up.some(l => taken(l) || others.has(l) && !r.cap.includes(l)) && (beside || !up.some(l => r.cap.includes(l) || l.cap))) { add(up); c.y = Math.max(0, Math.min(q.y, ...up.map(l => l.high)) - 1); }
    if (q.y2 > c.y2 + 3 && down.length && down.length < 7 && !down.some(l => taken(l) || others.has(l) || l.cap || l.ref || l.refHead || runs(l) || sentence(l) && l.cells < 2)) { add(down); c.y2 = Math.min(p.height, Math.max(q.y2, ...down.map(l => l.low)) + 1); }
    const after = p.lines.filter(l => used.has(l) && !r.cap.includes(l) && r.inside.includes(l.text) && l.high > q.y2 - 2 && l.y < c.y2 + 1 && l.x < c.x2 && l.x2 > c.x), same = after.filter(l => Math.abs(l.size - body) < body * 0.05);
    if (q.score >= 0.6 && same.length > 3 && same.length > after.length * 0.8 && same.filter(sentence).length > same.length * 0.5) {
      after.forEach(l => used.delete(l)); c.y2 = Math.min(Math.max(q.y2 + 1, ...p.lines.filter(l => used.has(l) && over(l) && l.high < q.y2 && l.y > c.y && r.inside.includes(l.text)).map(l => l.low + 1)), ...after.map(l => l.high - 1));
      r.inside = r.inside.split('\n').filter(t => !after.some(l => l.text === t)).join('\n');
    }
  };

  const sentence = l => (l.text.match(/(?:^|\s)\p{Ll}{2,}(?=[\s,.;:]|$)/gu) || []).length > 7;
  // No edge of a picture may run through a line of text. A loose label comes in whole. A sentence, a caption or a running title stays out.
  const trim = (p, r, used, others) => {
    const c = r.crop, own = new Set(p.lines.flatMap(l => l.items)), mid = (x, x2) => (x + x2) / 2 > c.x && (x + x2) / 2 < c.x2, mine = l => r.inside.includes(l.text);
    const heads = p.items.filter(i => i.str.trim() && !own.has(i) && (i.y < p.height * 0.12 || i.y > p.height * 0.88) && mid(i.x, i.x + i.w));
    for (const i of heads) if (i.y < p.height * 0.12 && i.y - i.size * 0.7 < c.y && i.y > c.y) c.y = i.y + i.size * 0.35; else if (i.y > p.height * 0.88 && i.y - i.size * 0.7 < c.y2 && i.y > c.y2) c.y2 = i.y - i.size;
    for (const l of p.lines) {
      if (r.cap.includes(l) || !mid(l.x, l.x2)) continue;
      const top = l.high + l.size * 0.15 < c.y && l.y > c.y + 1, foot = l.y - l.size * 0.55 < c.y2 && l.y > c.y2 + 1; if (!top && !foot) continue;
      const out = !mine(l) && (used.has(l) || others.has(l) || l.cap || sentence(l) || helpers(p).isProse(l) || l.x < c.x - 15 || l.x2 > c.x2 + 15);
      if (out) { if (top) c.y = l.y + l.size * 0.3; else c.y2 = l.high - 1; }
      else { if (top) c.y = l.high - 1; else c.y2 = l.low + 1; c.x = Math.min(c.x, Math.max(0, l.x - 2)); c.x2 = Math.max(c.x2, Math.min(p.width, l.x2 + 2)); if (!used.has(l)) { used.add(l); r.inside += '\n' + l.text; } }
    }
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
      } else if (ls.length >= 6 && ruled(q) && !ls.some(l => isRefHead(l.text)) && ls.filter(l => l.cells > 1 || l.w < colOf(l).w * 0.6).length > ls.length * 0.6) {
        regions.push({ at: ls[0], cap: [], kind: q.kind === 'table' || ls.filter(l => l.cells > 1).length > 2 ? 'table' : 'figure', inside: ls.map(l => l.text).join('\n'), crop: { page: p.no, ...cover(q, ls) } }); take(ls);
      }
    }
    // Equations. A fraction or a root falls apart into short pieces above and below each other. Start from what the pass or the
    // rules see as an equation, and add the pieces that touch it, up to the next line of prose or real words.
    const mid = l => l.y - l.size * 0.35, sentences = p.ordered.filter(prose);
    // A fraction in words: "% scavenging = Absorbance of sample / Absorbance of control", with its bar drawn between the two.
    const bars = (p.art || []).filter(a => !a.image && a.y2 - a.y < 2 && a.x2 - a.x > 8 && p.lines.some(o => /[=¼]/.test(o.text) && o.x < a.x + 2 && Math.abs(mid(o) - a.y) < body * 0.6));
    const by = (a, y, size) => a.y > y - 1 && a.y - y < size || y > a.y && y - a.y < size * 1.5;
    // Two fractions beside each other: every piece of the line stands over or under one of the bars.
    const twice = l => { const at = l.items.filter(i => i.str.trim()).map(i => bars.find(a => i.x > a.x - 3 && i.x + i.w < a.x2 + 3 && by(a, l.y, l.size))); return at.every(Boolean) && new Set(at).size > 1; };
    const fraction = l => twice(l) || bars.some(a => a.x2 - a.x > 20 && l.x > a.x - 6 && l.x2 < a.x2 + 6 && Math.abs(l.x + l.x2 - a.x - a.x2) < 24 && by(a, l.y, l.size));
    const piece = l => {
      if (!used.has(l) && !l.cap && fraction(l)) return true;
      if (used.has(l) || l.cap || l.bold || (l.mono && /[\p{L}\d]{2}/u.test(l.text)) || prose(l) || titleLines.includes(l)) return false;
      if (/^[▯\s()[\]{}⎛-⎳]+$/.test(l.text) && partsOf(p, ['formula'], 0.5).some(q => l.x > q.x - 3 && l.x2 < q.x2 + 3 && l.y > q.y - 2 && l.y < q.y2)) return true; // the large brackets of the equation reach up to the line above
      if (saysMath(l)) return true;
      if (/^(where|with|and|for|thus|hence)\b/i.test(l.text) || sentences.some(o => o.col === l.col && l.x < o.x2 && l.x2 > o.x && mid(l) > o.y - o.size && mid(l) < o.y + o.size * 0.45)) return false;
      const words = l.size < body * 0.85 ? 0 : l.text.split(/\s+/).filter(t => /^\p{Lu}?\p{Ll}{3,}[.,:;]?$/u.test(t) && !/(ffi){2}/.test(t)).length; // a long root sign reads as "ffiffiffi"
      // The short last line of a paragraph: "exponent [76]."
      if (words && !/[=¼~∑∫√+−]/.test(l.text) && sentences.some(o => o.col === l.col && Math.abs(o.x - l.x) < 2 && l.y > o.y + 1 && l.y - o.y < body * 1.7 && Math.abs(o.size - l.size) < 0.3 && !/[.:!?]$/.test(o.text))) return false;
      if ((l.math || LOST.test(l.text)) && /[=≈≤≥].*\(\d{1,3}[a-z]?\)\s*$/.test(l.text) && words < 6) return true; // an equation with its number: "Y = Softmax(F) (8)"
      return !words || (words < (/[=¼~∑∫√▯+−]/.test(l.text) ? 3 : 2) && /[=¼~()|∣∑∫√▯+−{}[\]]/.test(l.text));
    };
    // The number of an equation stands far to its right, outside what the pass marks: "… + ε (1)".
    const under = (q, l) => holds(q, l) || q.score >= 0.5 && /[=¼≤≥≈∼<>].*[(ð]\s?\d{1,3}[a-z]?\s?[)Þ]\s*$/.test(l.text) && l.y - l.size * 0.35 > q.y && l.y - l.size * 0.35 < q.y2 && l.x > q.x - 12 && l.x < q.x2 && q.x2 - l.x > l.w * 0.5;
    // "k = RT/n²F²ARC" in the middle of its column, with white on both sides.
    const alone = l => !(p.art || []).some(a => a.image && l.x > a.x && l.x2 < a.x2 && l.y > a.y && l.y < a.y2) && !/\b(?:CI|SD|SE)\b|%/.test(l.text) && /^[^\s=(]{1,14}(?: ?\([^()]{1,8}\))? ?[=≈] ?\S/.test(l.text) && !plainWords({ text: l.text.replace(/^[^=≈]*/, '') }) && l.x > colOf(l).left + body * 1.5 && l.x2 < colOf(l).right - body * 1.5 && Math.abs(l.x + l.x2 - colOf(l).left - colOf(l).right) < colOf(l).w * 0.12;
    // "Y = 0.5 − 0.09A + 0.001B      (6)": readable type, but with the number of an equation at the right.
    const NO = /^\(\d{1,3}[a-z]?\)$/, counted = l => /^\S[^=]{0,40}[=≈].*[−+×÷/∕·⋅∑]/.test(l.text) && !/[.;]\s/.test(l.text) && l.text.split('=')[0].trim().split(/\s+/).length < 5 && !plainWords({ text: l.text.replace(/^[^=≈]*/, '') }) && (p.ordered.some(o => NO.test(o.text.trim()) && Math.abs(o.y - l.y) < 2 && o.x > l.x2 && o.col === l.col) || l.items.some((i, k) => k && NO.test(i.str.trim()) && k === l.items.length - 1 && i.x - Math.max(...l.items.slice(0, k).map(o => o.x + o.w)) > body * 1.2));
    const loose = p.ordered.filter(l => piece(l) && !STATS.test(l.text)), sums = [], sum = (ls, q) => { const r = cover(q || { x: 1e9, x2: 0, y: 1e9, y2: 0 }, ls); return { ls, col: ls[0].col, ...r }; };
    for (const q of partsOf(p, ['formula'], 0.4).sort((a, b) => a.y - b.y)) { const ls = loose.filter(l => !sums.some(s => s.ls.includes(l)) && under(q, l)); if (ls.length && (q.score >= 0.5 || ls.some(l => l.math || alone(l)))) sums.push(sum(ls, q)); }
    // A full line in the middle of a sentence is text, however many signs it has: "FOV=233×233×120 mm, VR=2.875 mm".
    const inText = l => { const k = p.ordered.indexOf(l), a = p.ordered[k - 1], b = p.ordered[k + 1], next = (u, v) => u && v && u.col === v.col && v.y > u.y && v.y - u.y < body * 1.6 && Math.abs(u.size - v.size) < 0.3; return l.w > colOf(l).w * 0.95 && next(a, l) && next(l, b) && isProse(a) && !/[.:;]$/.test(a.text) && /^\p{Ll}/u.test(b.text) && isProse(b) && !/^(?:where|with|and|for|so|then|is|are)\b/.test(b.text); };
    for (const l of loose) if (!inText(l) && (saysMath(l) || LOST.test(l.text) || alone(l) || counted(l) || l.math && (l.x > colOf(l).left + body || !plainWords(l))) && !sums.some(s => s.ls.includes(l))) sums.push(sum([l]));
    // "X = { 1, with probability p / 0, with probability 1 − p": the brace holds the cases, and the words in them belong to it.
    for (const l of p.ordered.filter(l => !used.has(l) && /(?:^|=\s?)[{⎧⎨⎩](?:\s*\(\d{1,3}[a-z]?\))?$/.test(l.text.trim()))) {
      const br = l.items.find(i => /[{⎧⎨⎩]\s*$/.test(i.str)), edge = br ? br.x + br.w : l.x2;
      const rows = p.ordered.filter(o => o !== l && !used.has(o) && !o.cap && o.x > edge - 2 && o.x < edge + body * 2 && Math.abs(o.y - l.y) < body * 3.2), lead = p.ordered.filter(o => o !== l && !used.has(o) && /^\S{1,20}(?: \S{1,8}){0,3}\s?=/.test(o.text) && o.x < l.x && Math.abs(o.y - l.y) < body * 3.2 && !prose(o));
      if (rows.length < 2 || !lead.length && !/=/.test(l.text)) continue;
      const ls = [l, ...lead, ...rows], old = sums.filter(s => s.ls.some(o => ls.includes(o))); sums.push(sum([...new Set([...ls, ...old.flatMap(s => s.ls)])])); for (const s of old) s.ls = [];
    }
    // "SI = (Time with a new rat", "− Time with an old rat)/(Time …": an equation in words, over several lines that begin with a sign.
    for (const l of p.ordered.filter(l => !used.has(l) && /^[^\s=]{1,12} ?= ?[([]/.test(l.text) && !/[.;,]$/.test(l.text))) {
      const ls = [l]; for (const o of p.ordered.slice(p.ordered.indexOf(l) + 1)) { if (used.has(o) || o.col !== l.col || o.y - ls.at(-1).y > body * 2.2 || !/^[−+–×÷/·-] ?[\p{L}\d(]/u.test(o.text)) break; ls.push(o); }
      if (ls.length < 2) continue;
      const old = sums.filter(s => s.ls.some(o => ls.includes(o))); sums.push(sum([...new Set([...ls, ...old.flatMap(s => s.ls)])])); for (const s of old) s.ls = [];
    }
    for (let again = true; again;) {
      again = false;
      for (const s of sums) for (const l of loose) if (s.ls.length && l.col === s.col && !s.ls.includes(l) && l.high < s.y2 + body * 0.3 && l.low > s.y - body * 0.3) {
        const o = sums.find(o => o.ls.includes(l)), more = o ? o.ls : [l]; Object.assign(s, sum([...s.ls, ...more], s)); if (o) o.ls = []; again = true;
      }
    }
    for (const s of sums) if (s.ls.length) {
      // Tall brackets and small signs over a line of text, "{(xi, yi)}", belong to that line.
      const signs = s.ls.map(l => l.text).join('').replace(/\s/g, ''); if (signs.length < 12 && !/\d.*\d|=.*=|\p{L}{3}/u.test(signs) && /[()[\]{}]/.test(signs) && !s.ls.some(l => /^\(\d+[a-z]?\)$/.test(l.text.trim())) && p.ordered.some(o => !s.ls.includes(o) && !used.has(o) && isProse(o) && o.x < s.x && o.x2 > s.x && o.y > s.y && o.y - o.size * 0.6 < s.y2)) continue;
      // A few loose signs beside a line of text are part of that line, not an equation.
      const all = s.ls.map(l => l.text).join(''); if (all.length < 9 && !/[=<>≤≥≈∼]/.test(all) && !partsOf(p, ['formula'], 0.4).some(q => s.ls.some(l => holds(q, l)))) continue;
      // Its number, at the far right. On a page with one column of text it may stand where a second column would be.
      const no = p.ordered.filter(l => !used.has(l) && !s.ls.includes(l) && /^\(\d{1,3}[a-z]?\)$/.test(l.text.trim()) && (l.x > Math.max(...s.ls.map(o => o.x2)) && mid(l) > s.y - 2 && mid(l) < s.y2 + 2 || l.col === s.col && l.x2 > colOf(l).right - body && mid(l) > s.y2 - 2 && mid(l) < s.y2 + body * 1.6) && !p.ordered.some(o => o !== l && !s.ls.includes(o) && o.x2 > s.x2 && o.y > s.y - body && o.y - o.size < s.y2 + body * 0.3 && o.x > (p.gutter || 0) - 4));
      const far = no.length === 1 && p.gutter && s.col === 1 && no[0].x > p.gutter; if (no.length === 1) { s.ls.push(no[0]); s.x2 = Math.max(s.x2, no[0].x2 + 3); }
      const group = p.ordered.filter(l => s.ls.includes(l)), col = colOf(group[0]), wide = far || group.some(l => l.across), near = p.ordered.filter(l => (l.col === s.col || wide && l.x < s.x2) && !group.includes(l));
      // The bar and foot of a fraction reach further than its letters. Leave room, but not into the lines around it.
      const top = Math.max(s.y - body * 0.6, ...near.filter(l => l.y < s.y + body * 0.5).map(l => Math.min(s.y, l.low))), foot = Math.min(s.y2 + body * 0.6, ...near.filter(l => l.y - l.size > s.y2 - body * 0.5).map(l => Math.max(s.y2, l.high)));
      group.push(...loose.filter(l => !s.ls.includes(l) && !used.has(l) && l.col === s.col && !sums.some(o => o !== s && o.ls.includes(l)) && mid(l) > top - 3 && mid(l) < foot + 3 && l.text.replace(/\s/g, '').length < 12));
      regions.push({ at: group[0], cap: [], kind: 'math', text: group.map(l => l.text).join(' '), crop: { page: p.no, x: Math.max(p.gutter && s.col === 2 ? p.gutter : 0, Math.min(col.left - 2, s.x)), x2: Math.min(p.gutter && s.col === 1 && !wide ? p.gutter : p.width, Math.max(col.right + 2, s.x2 + (wide ? 4 : 0))), y: Math.max(0, top), y2: Math.min(p.height, foot) } }); take(group);
    }
  };

  // A picture that fills a page of its own, with its caption on the next page.
  const fullPage = p => {
    const { isProse } = helpers(p), art = p.art || [];
    if (p.lines.some(l => l.cap && FIGCAP.test(l.text))) return null;
    if (p.lines.some(l => l.cap || isProse(l))) {
      // Or one that fills the top of a page with text below it.
      const big = [...art.filter(a => a.image), ...partsOf(p, ['picture'], 0.4), ...partsOf(p, ['table'], 0.4).filter(q => q.score < 0.7 && area(q) > p.width * p.height * 0.5)].filter(a => area(a) > p.width * p.height * 0.2 && area(a) < p.width * p.height * 0.85 && p.lines.filter(l => isProse(l) && l.y > a.y + body && l.y - l.size < a.y2 - body && l.x < a.x2 && l.x2 > a.x).length < 4).sort((a, b) => area(b) - area(a))[0];
      if (!big) return null;
      let lines = p.lines.filter(l => !l.cap && l.x > big.x - body * 2 && l.x2 < big.x2 + body * 2 && l.y > big.y - body && l.y < big.y2 + body * 0.5);
      // The last lines of the text over it stay text.
      const rest = judged ? lines.filter(l => !l.keep) : [], over = rest.length ? lines.filter(l => l.keep && rest.every(o => o.y > l.y)) : []; lines = lines.filter(l => !over.includes(l));
      if (lines.filter(sentence).length > 5) return null;
      return { lines, inside: lines.map(l => l.text).join('\n'), crop: { page: p.no, x: Math.max(0, Math.min(big.x, ...lines.map(l => l.x)) - 3), x2: Math.min(p.width, Math.max(big.x2, ...lines.map(l => l.x2)) + 3), y: Math.max(0, Math.min(big.y, ...lines.map(l => l.high)) - 2, ...over.map(l => l.low + 1)), y2: Math.max(big.y2, ...lines.map(l => l.low)) + 2 } };
    }
    if (!art.length || p.lines.filter(sentence).length > 5) return null;
    const r = { x: Math.min(...art.map(a => a.x)), x2: Math.max(...art.map(a => a.x2)), y: Math.min(...art.map(a => a.y)), y2: Math.max(...art.map(a => a.y2)) };
    if ((r.x2 - r.x) * (r.y2 - r.y) < p.width * p.height * 0.12) return null;
    const label = p.lines.filter(l => !/\b(caption|legend)\b.*\b(next|following|overleaf)\b/i.test(l.text));
    return { inside: p.lines.map(l => l.text).join('\n'), crop: { page: p.no, x: Math.max(0, Math.min(r.x, ...label.map(l => l.x)) - 5), x2: Math.min(p.width, Math.max(r.x2, ...label.map(l => l.x2)) + 5), y: Math.max(0, Math.min(r.y, ...label.map(l => l.y - l.size)) - 2), y2: Math.min(p.height, Math.max(r.y2, ...label.map(l => l.y)) + 5) } };
  };

  for (const p of all) {
    const pairs = pairsOn(p, helpers(p).isProse, new Set(p.ordered.filter(l => l.ref || l.refHead)));
    for (const e of pairs) if (e.side !== 'beside' && e.c.kind === e.q.kind && !pairs.some(o => o !== e && (o.mark === e.mark || o.c === e.c))) sides[e.c.kind][e.side]++;
  }
  // The rows themselves tell too: a table caption with rows right above it and none below.
  for (const p of all) {
    const { isProse } = helpers(p), rows = p.lines.filter(l => !l.ref && !l.cap).sort((a, b) => a.y - b.y);
    for (const l of p.lines.filter(l => l.cap && TABCAP.test(l.text))) {
      const { cap } = captionOf(l, p, isProse), end = cap.at(-1), like = n => n && !isProse(n) && n.cells > 1, over = n => n.x < Math.max(...cap.map(c => c.x2)) && n.x2 > l.x;
      const up = rows.filter(n => n.y < l.y - 1 && over(n) && l.y - n.y < body * 4).at(-1), down = rows.filter(n => !cap.includes(n) && n.y > end.y + 1 && over(n) && n.y - end.y < body * 4)[0];
      if (like(up) && !like(down)) sides.table.up++; else if (like(down) && !like(up)) sides.table.down++;
    }
  }
  // Manuscripts print a list of captions, and each picture on a page of its own near the end. A picture goes to the caption with its
  // number. Without numbers they go in order, but only when there are as many pictures as captions.
  const planned = new Map(), solo = new Map();
  {
    const bare = l => l.text.replace(LABEL, '').replace(/[\s.:()]|cont(?:inued|['’]?d)/gi, '').length < 2, keyOf = t => { const m = t.match(FIGCAP); return m && m[0].toLowerCase().replace(/fig(?:ure|ura)?s?\b\.?|supplementa(?:ry|l)|suppl\.?/g, k => k[0] === 'f' ? 'f' : 's').replace(/[^a-z0-9]/g, ''); };
    const pics = all.map(p => {
      const art = (p.art || []).filter(a => area(a) > 0 || a.x2 - a.x > 20 || a.y2 - a.y > 20), own = p.lines.filter(l => l.cap && FIGCAP.test(l.text)), named = p.lines.filter(l => FIGCAP.test(l.text) && bare(l));
      const drawn = [...art, ...partsOf(p, ['picture'], 0.4)]; if (!(art.some(a => a.image) || drawn.length > art.length || art.length > 12) || p.lines.filter(l => l.cells > 2).length > 5 && partsOf(p, ['table'], 0.5).length || own.some(l => !bare(l)) || p.lines.some(l => l.ref || l.refHead || l.cap && TABCAP.test(l.text)) || p.lines.filter(l => sentence(l) || helpers(p).isProse(l)).length > (named.length && art.length > 50 ? 8 : 2)) return null;
      const rest = p.lines.filter(l => !named.includes(l)), r = { x: Math.min(...drawn.map(a => a.x)), x2: Math.max(...drawn.map(a => a.x2)), y: Math.min(...drawn.map(a => a.y)), y2: Math.max(...drawn.map(a => a.y2)) };
      if (area(r) < p.width * p.height * 0.08 || new Set(named.map(l => keyOf(l.text))).size > 1) return null;
      return { p, rest, key: named[0] && keyOf(named[0].text), inside: rest.map(l => l.text).join('\n'), crop: { page: p.no, x: Math.max(0, Math.min(r.x, ...rest.map(l => l.x)) - 5), x2: Math.min(p.width, Math.max(r.x2, ...rest.map(l => l.x2)) + 5), y: Math.max(0, Math.min(r.y, ...rest.map(l => l.high)) - 2), y2: Math.min(p.height, Math.max(r.y2, ...rest.map(l => l.low)) + 2) } };
    }).filter(Boolean);
    const listed = !pics.length ? [] : all.flatMap(p => {
      const caps = p.lines.filter(l => l.cap && FIGCAP.test(l.text) && !bare(l)); if (!caps.length) return [];
      const { regions, lost } = regionsOf(p, new Set(p.ordered.filter(l => l.ref || l.refHead))), seen = [...(p.art || []), ...partsOf(p, ['picture'], 0.3)];
      // The last caption of a list has white under it, as if a picture stood there.
      const white = regions.filter(r => !lost.some(q => q.at === r.at) && r.kind !== 'math' && (r.inside || '').trim().length < 5 && !seen.some(a => shared(a, r.crop) > 0 || a.x < r.crop.x2 && a.x2 > r.crop.x && a.y > r.crop.y && a.y2 < r.crop.y2)), none = seen.some(a => a.x2 - a.x > 20 && a.y2 - a.y > 20) ? [] : regions.filter(r => r.kind === 'figure' && !lost.includes(r) && !white.includes(r)), mine = [...lost, ...white, ...none].filter((q, i, a) => caps.includes(q.at) && a.findIndex(o => o.at === q.at) === i).sort((a, b) => a.at.y - b.at.y);
      const list = mine.length > 1 || p.lines.some(l => l.text.length < 40 && /\b(?:legends?|captions?)\b/i.test(l.text)); return mine.map(q => ({ ...q, p, list, key: keyOf(q.at.text) }));
    });
    // An article can print its captions twice: in a list, and with the pictures.
    const twice = q => all.some(p => p !== q.p && p.lines.some(l => l.cap && FIGCAP.test(l.text) && !bare(l) && keyOf(l.text) === q.key && !listed.some(o => o.at === l)));
    if (listed.length > 2) for (const q of listed) q.list = true;
    const give = (q, pic) => { planned.set(q.at, { cap: q.cap, inside: pic.inside, crop: pic.crop }); solo.set(pic.p, pic.rest); };
    for (const q of listed) { const pic = pics.find(o => o.key && o.key === q.key && !solo.has(o.p)); if (pic) give(q, pic); }
    const open = listed.filter(q => q.list && !planned.has(q.at) && !twice(q)), free = pics.filter(o => !o.key && open.length && !solo.has(o.p) && o.p.no > open[0].p.no); if (open.length && open.length === free.length && open.every((q, i) => free[i].p.no > q.p.no)) open.forEach((q, i) => give(q, free[i]));
  }
  const MORE = /^\W*fig(?:ure)?s?\.?\s*([\w.]*\d)\W{0,3}\(?cont(?:inued|['’]?d|\.)\W*/i, figures = [], captioned = [];
  let waiting = null, ahead = null, lastRef = null, torn = null;
  for (const p of all) {
    const used = new Set(p.ordered.filter(l => l.ref || l.refHead)), L = p.ordered, { colOf, isProse, isHead } = helpers(p);
    // The caption at the foot of the page before stops in the middle of a sentence. It goes on over the first picture here, and is no part of it.
    const open = judged && captioned.at(-1);
    if (open && open.end.page === p.no - 1 && !/[.!?]['”"’)\]]*$/.test(open.fig.text) && !all.find(o => o.no === open.end.page)?.lines.some(n => n.y > open.end.y + 1 && n.x < open.end.x2 && n.x2 > open.end.x)) {
      for (const l of [...p.lines].sort((a, b) => a.y - b.y)) {
        if (l.like !== 'caption' || LABEL.test(l.text) || Math.abs(l.size - open.end.size) > 0.6 || open.end.page === p.no && l.y - open.end.y > l.size * 2) break;
        const held = cur; cur = open.fig; cur.last = open.end; append(l); delete cur.last; cur = held; open.end = l; open.on = true; used.add(l);
      }
    }
    // What the look back found: these lines belong to a picture or to its caption.
    const mine = areas.filter(a => a.crop.page === p.no).map(a => ({ ...a, ls: p.lines.filter(l => !l.ref && !l.refHead && holds(a.crop, l, 1e4) && !a.cap.some(c => c.page === p.no && c.text === l.text && Math.abs(c.y - l.y) < 0.1)) })), told = areas.filter(a => a.cap.some(c => c.page === p.no)).map(a => ({ a, cap: a.cap.map(c => p.lines.find(l => c.text === l.text && Math.abs(c.y - l.y) < 0.1 && Math.abs(c.x - l.x) < 0.1)).filter(Boolean) })).filter(t => t.cap.length);
    for (const a of mine) a.ls.forEach(l => used.add(l)); for (const t of told) t.cap.forEach(l => used.add(l));
    const before = new Set(used), { regions, lost } = regionsOf(p, used);
    if (areas.length) {
      const cut = c => ({ page: c.page, x: Math.max(0, c.x - 3), x2: Math.min(all[c.page - 1].width, c.x2 + 3), y: Math.max(0, c.y - 2), y2: Math.min(all[c.page - 1].height, c.y2 + 2) });
      for (let i = regions.length; i--;) if (regions[i].crop?.page === p.no && mine.some(a => shared(a.crop, regions[i].crop) > Math.min(area(a.crop), area(regions[i].crop)) * 0.3)) { const [r] = regions.splice(i, 1); const t = r.cap.filter(l => !told.some(t => t.cap.includes(l))); if (t.length) furniture.push({ page: p.no, text: t.map(l => l.text).join(' ') }); }
      for (const { a, cap } of told) { const at = L.find(l => cap.includes(l)); if (at) regions.push({ at, cap, kind: a.kind, crop: cut(a.crop), inside: all[a.crop.page - 1].lines.filter(l => holds(a.crop, l, 1e4)).map(l => l.text).join('\n') }); }
      for (const a of mine) if (!a.cap.length) { const at = L.find(l => a.ls.includes(l)); if (at) regions.push({ at, cap: [], kind: a.kind, crop: cut(a.crop), inside: a.ls.map(l => l.text).join('\n') }); }
    }
    // Text that a picture or a table took in. When it stands at the edge, the picture ends there.
    if (judged) for (const r of regions) if (r.kind !== 'math' && r.crop?.page === p.no) {
      const table = r.kind === 'table' && (p.parts || []).filter(q => q.kind === 'table' && q.score >= 0.4 && Math.min(q.y2, r.crop.y2) - Math.max(q.y, r.crop.y) > 9 && Math.min(q.x2, r.crop.x2) - Math.max(q.x, r.crop.x) > 9), marked = l => table && table.some(q => l.y - l.size * 0.3 > q.y && l.y - l.size * 0.3 < q.y2 && l.x < q.x2 && l.x2 > q.x), inside = p.ordered.filter(l => used.has(l) && !before.has(l) && !l.cap && !r.cap.includes(l) && holds(r.crop, l)), wordy = l => (l.text.match(/\p{L}{3,}/gu) || []).length > 1, text = inside.filter(l => l.keep && !marked(l) && (wordy(l) || inside.some(n => n.keep && wordy(n) && Math.abs(n.y - l.y) < l.size * 1.8 && n.x < l.x2 && n.x2 > l.x))) /* "(e) (f)" and "MSE" are labels, whatever the model says */, rest = inside.filter(l => !text.includes(l)); if (!text.length || text.includes(r.at) && !rest.length || (table && !table.length && text.length > inside.length * 0.4)) continue;
      if (text.includes(r.at)) r.at = rest[0];
      text.forEach(l => used.delete(l)); const top = text.filter(l => !rest.some(o => o.y < l.y + 1)), foot = text.filter(l => !rest.some(o => o.y > l.y - 1));
      const y = Math.max(r.crop.y, ...top.map(l => l.low + 1)), y2 = Math.min(r.crop.y2, ...foot.map(l => l.high - 1)); if (rest.length && y2 - y > body * 3) { r.crop.y = y; r.crop.y2 = y2; }
      r.inside = r.inside.split('\n').filter(t => !text.some(l => l.text === t)).join('\n');
    }
    // An equation of several lines that is one drawing in the PDF, with signs that are only shapes, is shown with all its lines.
    for (const r of regions) if (r.kind === 'math' && r.crop?.page === p.no) {
      const c = r.crop, f = (p.art || []).find(a => !a.image && !a.ink && a.y2 - a.y > body * 2 && a.y2 - a.y < p.height * 0.3 && a.y < c.y2 - body * 0.5 && a.y2 > c.y2 + body * 0.4 && a.x > c.x - body && a.x2 < c.x2 + body && p.art.some(i => i.ink && i.x > a.x - 1 && i.x2 < a.x2 + 1 && i.y > a.y - 1 && i.y2 < a.y2 + 1)); if (!f) continue;
      const more = p.ordered.filter(l => !used.has(l) && l.x > c.x - body && l.x2 < c.x2 + body * 1.5 && l.y - l.size * 0.3 > f.y && l.y - l.size * 0.3 < f.y2 + (/^\(\d{1,3}[a-z]?\)$/.test(l.text) ? body * 0.8 : 0)); if (more.some(l => (l.text.match(/\p{Ll}{4,}/gu) || []).length > 3) || regions.some(o => o !== r && o.crop?.page === p.no && o.crop.y < f.y2 && o.crop.y2 > f.y && o.crop.x < f.x2 && o.crop.x2 > f.x)) continue;
      more.forEach(l => used.add(l)); c.y2 = Math.max(f.y2, ...more.map(l => l.low)) + 2; r.inside = [r.inside, ...more.map(l => l.text)].join('\n');
    }
    // The notes of the table above are no part of a picture that is one image.
    if (judged) for (const r of regions) if (r.kind === 'figure' && r.crop?.page === p.no && !r.crop.turn) {
      const c = r.crop, art = (p.art || []).filter(a => a.image && a.x2 - a.x > p.width * 0.15 && a.y2 - a.y > body * 5 && shared(a, c) > area(a) * 0.9); if (!art.length) continue;
      const A = { x: Math.min(...art.map(a => a.x)), x2: Math.max(...art.map(a => a.x2)), y: Math.min(...art.map(a => a.y)) }, over = p.lines.filter(l => l.y < A.y + 1 && holds(c, l)), low = over.filter(l => l.like === 'table' && l.odds[5] > 0.7);
      if (low.length && low.length === over.length && regions.some(o => o.kind === 'table' && o.crop?.page === p.no && Math.abs(o.crop.y2 - c.y) < body * 3 && o.crop.x < c.x2 && o.crop.x2 > c.x)) { c.y = Math.min(A.y - 1, Math.max(...low.map(l => l.low)) + 1); low.forEach(l => used.delete(l)); }
    }
    // The last rows of a table, just under what was cut out.
    if (judged) for (const r of regions) if (r.kind === 'table' && r.crop?.page === p.no && !r.crop.as) for (let more; ;) {
      const c = r.crop, under = l => l.high > c.y2 - l.size * 0.8 && l.high < c.y2 + l.size * 1.2 && l.x < c.x2 && l.x2 > c.x; more = p.ordered.filter(l => (!used.has(l) || l.low > c.y2 + l.size * 0.5 && l.like === 'table' && !r.cap?.includes(l) && (r.inside || '').includes(l.text)) && under(l));
      if (!more.length || !more.every(l => !l.cap && l.like === 'table' && l.out) || regions.some(o => o !== r && o.crop?.page === p.no && more.some(l => holds(o.crop, l)))) break;
      more.forEach(l => used.add(l)); c.y2 = Math.max(...more.map(l => l.low)) + 2; r.inside += more.filter(l => !r.inside.includes(l.text)).map(l => '\n' + l.text).join('');
    }
    for (let i = regions.length; i--;) { const r = regions[i]; if (r.kind === 'math' && r.crop?.page === p.no && regions.some(o => o.kind === 'table' && o.crop?.page === p.no && !o.crop.turn && shared(o.crop, r.crop) > area(r.crop) * 0.95)) { if (r.at) used.add(r.at); regions.splice(i, 1); } }
    if (judged) for (const r of regions) if (r.kind === 'table' && r.crop?.page === p.no && !r.crop.turn) for (const l of p.ordered) if (!used.has(l) && !l.cap && l.text.length < 25 && l.sure < 0.9 && holds(r.crop, l)) { used.add(l); r.inside += '\n' + l.text; } // "n = 3087" in a table
    if (solo.has(p)) { p.lines.filter(l => !solo.get(p).includes(l)).forEach(l => furniture.push({ page: p.no, text: l.text })); p.lines.forEach(l => used.add(l)); L.forEach(l => used.add(l)); regions.length = lost.length = 0; }
    for (const [at, { cap, ...pic }] of planned) if (L.includes(at) || p.lines.includes(at)) {
      cap.forEach(n => used.add(n)); for (let i = regions.length; i--;) if (regions[i].at === at) { const [r] = regions.splice(i, 1); if (r.crop?.page === p.no) p.ordered.forEach(n => { if (used.has(n) && !before.has(n) && !n.cap && !cap.includes(n) && holds(r.crop, n) && !regions.some(o => o.crop?.page === p.no && holds(o.crop, n))) used.delete(n); }); }
      lost.splice(0, lost.length, ...lost.filter(q => q.at !== at)); regions.push({ at, cap, kind: 'figure', ...pic });
    }
    if (waiting?.lines) { lost.splice(0, lost.length, ...lost.filter(q => q.at.y < p.height * 0.2)); delete waiting.lines; }
    if (waiting && lost.length) { const { at, cap } = lost[0]; cap.forEach(n => used.add(n)); const had = regions.findIndex(r => r.at === at); if (had >= 0) regions.splice(had, 1); regions.push({ at, cap, kind: 'figure', ...waiting }); }
    // A small table with no caption, that the page model sees: rows in cells, with a rule over them and one under them.
    if (judged) {
      const said = p.lines.filter(l => !used.has(l) && !l.cap && l.like === 'table' && l.odds[5] > 0.7).sort((a, b) => a.y - b.y || a.x - b.x), groups = [];
      for (const l of said) { const q = groups.find(g => g.some(o => o.col === l.col && l.y - o.y < o.size * 2)); if (q) q.push(l); else groups.push([l]); }
      for (const rows of groups) {
        const x = Math.min(...rows.map(l => l.x)), x2 = Math.max(...rows.map(l => l.x2)), y = Math.min(...rows.map(l => l.high)), y2 = Math.max(...rows.map(l => l.low)), over = body * 1.2;
        const rules = (p.art || []).filter(a => !a.image && a.y2 - a.y < 3 && a.x2 > x - 4 && a.x < x2 + 4 && a.y > y - over && a.y2 < y2 + over), long = q => q.reduce((w, a) => w + a.x2 - a.x, 0) > (x2 - x) * 0.8;
        if (new Set(rows.map(l => Math.round(l.y))).size < 3 || rows.filter(l => l.cells > 1).length < 2 || !long(rules.filter(a => a.y < rows[0].y - rows[0].size * 0.5)) || !long(rules.filter(a => a.y > rows.at(-1).y))) continue;
        const crop = { page: p.no, x: Math.max(0, Math.min(x, ...rules.map(a => a.x)) - 3), x2: Math.min(p.width, Math.max(x2, ...rules.map(a => a.x2)) + 3), y: Math.min(y, ...rules.map(a => a.y)) - 2, y2: Math.max(y2, ...rules.map(a => a.y2)) + 2 };
        if (p.lines.some(l => !rows.includes(l) && holds(crop, l)) || regions.some(r => r.crop?.page === p.no && shared(r.crop, crop) > 0)) continue;
        rows.forEach(l => used.add(l)); regions.push({ at: L.find(l => rows.includes(l)) || rows[0], cap: [], kind: 'table', inside: rows.map(l => l.text).join('\n'), crop });
      }
    }
    // A table that was cut at the foot of the page before goes on here, with no caption and often with no mark: the rows at the top.
    if (torn && !solo.has(p)) {
      const free = p.lines.filter(l => !used.has(l) && /\S/.test(l.text)).sort((a, b) => a.y - b.y || a.x - b.x), rows = [];
      for (const l of free) { const q = rows.at(-1); if (l.cap || l.ref || l.refHead || isProse(l) || sentence(l) || KNOWN.test(l.text) || q && l.y - q.y > body * 4.5) break; rows.push(l); }
      const lines = (p.art || []).filter(a => a.y2 - a.y < 3 && a.x2 - a.x > (torn.x2 - torn.x) * 0.3); while (rows.length && rows.at(-1).cells < 2 && !lines.some(a => a.y > rows.at(-1).y - 2)) rows.pop();
      const many = rows.filter(l => l.cells > 1 || p.lines.some(o => o !== l && Math.abs(o.y - l.y) < 2)), x = Math.min(...rows.map(l => l.x)), x2 = Math.max(...rows.map(l => l.x2));
      if (many.length > 2 && many.length > rows.length * 0.5 && rows[0].y < p.height * 0.25 && !p.lines.some(l => l.y < rows[0].y - body && used.has(l) && sentence(l)) && Math.min(x2, torn.x2) - Math.max(x, torn.x) > (torn.x2 - torn.x) * 0.5 && !regions.some(r => r.crop && r.crop.y < rows.at(-1).y && r.crop.y2 > rows[0].y)) {
        const foot = rows.at(-1), after = p.lines.filter(l => l.y > foot.y + 1 && !rows.includes(l)).sort((a, b) => a.y - b.y)[0], near = lines.filter(a => a.y > rows[0].high - body && a.y < (after ? after.high : foot.low + body * 1.5));
        rows.forEach(l => used.add(l)); regions.push({ at: L.find(l => rows.includes(l)), cap: [], kind: 'table', inside: rows.map(l => l.text).join('\n'), crop: { page: p.no, x: Math.max(0, Math.min(x, ...near.map(a => a.x)) - 4), x2: Math.min(p.width, Math.max(x2, ...near.map(a => a.x2)) + 4), y: Math.max(0, Math.min(rows[0].high, ...near.map(a => a.y)) - 2), y2: Math.min(p.height, Math.max(foot.low, ...near.map(a => a.y2)) + 2) } });
      }
    }
    const last = regions.filter(r => r.kind === 'table' && r.crop?.page === p.no && !r.crop.turn).sort((a, b) => b.crop.y2 - a.crop.y2)[0];
    torn = last && last.crop.y2 > p.height * 0.75 && !p.lines.some(l => l.y > last.crop.y2 + 2 && l.y - l.size > last.crop.y2 - 3 && l.text.length > 12) ? last.crop : null;
    // The caption at the foot of one page, its picture alone on the next.
    const came = ahead;
    if (ahead) { (ahead.lines || L).forEach(l => used.add(l)); for (let i = regions.length; i--;) if (!regions[i].cap.length && shared(regions[i].crop, ahead.crop) > area(regions[i].crop) * 0.6) regions.splice(i, 1); ahead = null; }
    const next = solo.has(all[p.no]) ? null : all[p.no], alone = next && !came && !solo.has(p) && fullPage(p), low = lost.slice(waiting ? 1 : 0).at(-1);
    waiting = null;
    if (low && low.at.y > p.height * 0.4 && next && !next.lines.some(l => l.cap && FIGCAP.test(l.text)) && (ahead = fullPage(next))) {
      low.cap.forEach(n => used.add(n)); const had = regions.findIndex(r => r.at === low.at); if (had >= 0) regions.splice(had, 1);
      regions.push({ at: low.at, cap: low.cap, kind: 'figure', inside: ahead.inside, crop: ahead.crop });
    }
    if (alone && regionsOf(next, new Set(next.ordered.filter(l => l.ref || l.refHead))).lost.some(q => !alone.lines || q.at.y < next.height * 0.2)) {
      waiting = alone; (alone.lines || p.lines).forEach(l => used.add(l));
      if (alone.lines) for (let i = regions.length; i--;) if (!regions[i].cap.length && shared(regions[i].crop, alone.crop) > area(regions[i].crop) * 0.6) regions.splice(i, 1);
    }

    // White under a caption is no picture. "Figure 2 (continued) …" goes on with the caption of the page before, any other stays as text.
    const seen = [...(p.art || []), ...partsOf(p, ['picture', 'table'], 0.3)];
    const drawn = c => { const at = seen.filter(a => a.x < c.x2 && a.x2 > c.x && a.y < c.y2 - 2 && a.y2 > c.y + 2); return at.length > 2 || at.some(a => a.y2 - a.y > 2); }; // one line across the page is no picture
    if (p.art) for (let i = regions.length; i--;) {
      const r = regions[i]; if (r.kind !== 'figure' || !r.cap.length || r.crop?.page !== p.no || (r.inside || '').trim().length > 2 || drawn(r.crop)) continue;
      if (all.some(q => Math.abs(q.no - p.no) < 2 && q.lines.some(l => /\((?:see|continued)\b.{0,40} (?:previous|next) page/i.test(l.text) && l.text.match(LABEL)?.[0] === r.cap[0].text.match(LABEL)?.[0]))) continue; // its picture is there, and is joined with it below
      const text = r.cap.map(l => l.text).join(' '), more = text.match(MORE), first = more && figures.findLast(o => o.key === more[1]);
      regions.splice(i, 1); if (first) { first.fig.text += ' ' + text.slice(more[0].length); furniture.push({ page: p.no, text: more[0] }); } else r.cap.forEach(n => used.delete(n));
    }

    // A table printed sideways next to the text. Its caption is the row that starts with "Table 1" and the rows under it in the same print.
    if (p.aside) {
      const { lines, turn, as, ...where } = p.aside, k = lines.findIndex(l => LABEL.test(l.text)), one = lines[k]; let z = k + 1;
      if (one) { let last = one; while (z < lines.length && z < k + 5 && lines[z].y - last.y < one.size * 1.5 && Math.abs(lines[z].size - one.size) < 0.4 && !(p.art || []).some(a => { const y = turn === 90 ? [a.x, a.x2] : [p.width - a.x2, p.width - a.x]; return y[1] - y[0] < 2 && a.y2 - a.y > 40 && y[0] > last.y && y[1] < lines[z].y; })) last = lines[z++]; }
      const text = one ? lines.slice(k, z).map(l => l.text).join(' ') : '', open = cur && !/[.!?:]['”"’)\]]*$/.test(cur.text); if (!open) close();
      (open ? cur.after ||= [] : blocks).push({ type: one && FIGCAP.test(text) ? 'figure' : 'table', page: p.no, text, marks: [], boxes: [], inside: lines.filter((l, i) => !one || i < k || i >= z).map(l => l.text).join('\n'), crop: { page: p.no, ...where, turn, as } });
    }

    let prev = null;
    if (top0 && p === p1) {
      // What stands above the title names the journal or the kind of article.
      for (const l of L) if (l.y < top0.y && !used.has(l) && (l.w < p.width * 0.75 || l.text.length < 80)) { used.add(l); start('note', l, { side: true }); notes.push(cur); cur = null; }
      // Between the title and the names stands sometimes the name of the journal.
      top0.who = top0.who.filter(s => { const t = s.map(l => l.text).join(' '); if (!JOURNAL.test(t) || /[,;@\d]/.test(t) || t.split(/\s+/).length > 8 || s.some(l => PLACE.test(l.text))) return true; s.forEach((l, i) => i ? append(l) : start('note', l, { side: true })); notes.push(cur); cur = null; return false; });
      top0.title.forEach((l, i) => i ? append(l) : start('title', l));
      const numbers = top0.who.map(q => { let n = 0; return new Set(q.filter(l => +l.text.match(/^(\d{1,2})\s\p{Lu}/u)?.[1] === n + 1 && ++n)); }), prose = l => { const w = l.text.match(/\p{L}{2,}/gu) || []; return w.length > 5 && w.filter(q => /^\p{Lu}/u.test(q)).length < w.length * 0.3; }, place = l => PLACE.test(l.text) && !prose(l), mark = l => l.marks.some(m => m.t === 'sup' && m.s === 0);
      for (const [k, s] of top0.who.entries()) s.forEach((l, i) => { if (!i || numbers[k].size > 1 && numbers[k].has(l) || (mark(l) && (place(l) || place(cur))) || (place(l) && !place(cur) && l.x < s[i - 1].x2 && !/(?:[,&]|\s(?:et|and|of|de|for|y|und|di|da|the))$/.test(cur.text))) start('para', l, { own: true }); else append(l); });
      close();
      for (const s of top0.foot) { s.forEach((l, i) => { if (!i || mark(l)) { if (cur) notes.push(cur); cur = null; start('note', l, { side: true }); } else append(l); }); notes.push(cur); cur = null; }
    }
    for (let i = 0; i < L.length; i++) {
      const l = L[i], col = colOf(l);
      if (l.refHead || l.refStart) { close(); blocks.push({ type: 'heading', level: 1, text: l.refHead ? unspaced(l.text) : 'References', page: l.page, marks: [], boxes: l.refHead ? [box(l)] : [], ...(l.refHead ? {} : { made: true }), refs: true }); prev = l; if (l.refHead) continue; }
      if (l.ref) { if (l.ref === 'more' && lastRef) { const held = cur; cur = lastRef; append(l); cur = held === lastRef ? lastRef : held; } else { close(); start('ref', l, l.refNo ? { no: l.refNo } : {}); lastRef = cur; } prev = l; continue; }
      for (const r of regions) if (r.before === l) { // drawn between two lines of the text
        const fig = { type: r.kind, page: l.page, text: '', marks: [], boxes: [], crop: r.crop, inside: r.inside };
        if (cur && !/[.!?:]['”"’)\]]*$/.test(cur.text)) (cur.after ||= []).push(fig); else { close(); blocks.push(fig); prev = null; }
      }
      const reg = regions.find(r => r.at === l);
      if (reg) {
        if (reg.kind === 'math') { close(); blocks.push({ type: 'math', page: l.page, text: reg.text, marks: [], boxes: [box(l)], crop: reg.crop }); prev = l; continue; }
        const held = cur; cur = null;               // a picture may sit inside a running paragraph
        if (reg.cap.length) { start('caption', reg.cap[0]); reg.cap.slice(1).forEach(append); }
        const fig = cur || { page: l.page, text: '', marks: [], boxes: [] }; cur = null;
        fig.type = reg.kind; fig.crop = reg.crop; fig.inside = reg.inside; if (reg.goesOn) fig.goesOn = true; delete fig.last; delete fig.first;
        if (reg.cap.length) captioned.push({ fig, first: reg.cap[0], end: reg.cap.at(-1) }); // a caption in two columns goes on level with its first line
        if (reg.kind === 'figure') figures.push({ key: fig.text.match(/^\W*fig(?:ure)?s?\.?\s*([\w.]*\d)/i)?.[1], fig });
        if (held && /[.!?:]['”"’)\]]*$/.test(held.text)) { blocks.push(held, fig); } else if (held) { cur = held; (cur.after ||= []).push(fig); } else blocks.push(fig);
        prev = null; continue;
      }
      if (used.has(l)) continue;

      if (titleLines.includes(l)) { if (cur?.type === 'title') append(l); else start('title', l); prev = l; continue; }

      // Footnotes: small text low in a column that opens with a marker.
      const small = l.size < body * 0.92;
      const isRaised = n => n.marks.some(m => m.t === 'sup' && m.s === 0 && m.e < 4), raised = isRaised(l);
      // Nothing in the size of the text follows in this column.
      const lastly = () => !L.slice(i + 1).some(n => n.col === l.col && n.y > l.y && isProse(n) && n.size > body * 0.96);
      // A footnote that the page before did not finish goes on at the foot of this one, where the small print starts.
      const above = L.slice(0, i).findLast(n => n.col === l.col && n.y < l.y - 1), open = notes.findLast(n => !n.side), resumed = small && !raised && !l.marks.some(m => m.t === 'b' && m.s === 0) && l.y > p.height * 0.5 && p.no > 1 && (/^footnote \d+ \(continued\)/i.test(l.text) ||
        above && above.size > body * 0.96 && l.y - above.y > body * 1.6 && open?.last.page === p.no - 1 && Math.abs(open.last.size - l.size) < 0.3 && !/[.!?]['”"’)\]]*$/.test(open.last.text) && (isProse(l) || (l.text.match(/\s\p{Ll}{2}/gu) || []).length > 5)) && lastly();

      // "Dates: Received …", "How to cite this article: …", "Note: …" in small print at the foot of the first page.
      if (p.no === 1 && l.size < body * 0.85 && l.y > p.height * 0.6 && !l.out) {
        const q = L[i - 1]; if (/^(?:dates?|how to cite(?: this article)?|copyright|note)\s?:/i.test(l.text) || q?.imprint && q.col === l.col && Math.abs(q.size - l.size) < 0.3 && l.y > q.y && l.y - q.y < l.size * 2) { l.imprint = l.out = true; l.like = 'note'; }
      }
      // No running text, says the line model: it goes to the notes, so nothing is lost. The paragraph around it stays open.
      // The words of the "Keywords" are read whole: what follows them directly, in the same print, stays with them.
      const topic = cur || blocks.at(-1), words = topic?.last && (/^key ?words?\b/i.test(unspaced(topic.text)) || /\sKEY ?WORDS\s/.test(topic.text) || cur && /^key ?words?\W*$/i.test(unspaced(blocks.at(-1)?.text || ''))) && topic.text.length < 500 && topic.last.page === l.page && (topic.last.col === l.col || Math.abs(topic.last.x - l.x) < 6) && l.y > topic.last.y - 1 && l.y - topic.last.y < Math.max(l.size, topic.last.size) * (topic.type === 'heading' ? 2.6 : 1.7) && (topic.type === 'heading' || Math.abs(topic.last.size - l.size) < 0.6) && !(l.bold && l.w < colOf(l).w * 0.6);
      if (l.out && !words && !(small && raised && p.no > 1 && !l.keep && !l.mono && /^\d/.test(l.text) && lastly())) { // a footnote is read whole, below
        // A caption that the page or the column cut in the middle goes on here.
        // Or the page of the picture has only the title, and "Figure 1. A, …" on the next page explains it.
        const label = t => t.match(LABEL)?.[0].toLowerCase().replace(/\W/g, ''), again = l.like === 'caption' && captioned.at(-1) && label(l.text) && label(l.text) === label(captioned.at(-1).fig.text);
        const told = l.like === 'caption' && (!LABEL.test(l.text) || again) && captioned.at(-1), level = told?.first && l.page === told.first.page && l.x > told.end.x2 - 2 && Math.abs(l.y - told.first.y) < 1.5, beside = level || told && l.page === told.end.page && l.y > told.end.y && l.y - told.end.y < l.size * 2;
        if (told && l.page - told.end.page < 2 && (again || Math.abs(l.size - told.end.size) < 0.6) && (again || level || told.on && beside || !/[.!?]['”"’)\]]*$/.test(told.fig.text))) { const held = cur; cur = told.fig; cur.last = told.end; append(l); delete cur.last; cur = held; told.end = l; told.on = true; continue; }
        const list = notes.at(-1); // the second line of the keywords, at the top of a page, can look like a running title
        if (list?.last && /^key ?words?\b/i.test(list.text) && !/\.$/.test(list.text) && list.last.page === l.page && Math.abs(list.last.x - l.x) < 3 && Math.abs(list.last.size - l.size) < 0.3 && l.y > list.last.y && l.y - list.last.y < l.size * 1.6) { const held = cur; cur = list; append(l); cur = held; continue; }
        if (l.like === 'furniture') { furniture.push({ page: l.page, text: l.text }); continue; }
        const held = cur, last = notes.at(-1), goesOn = last?.aside === l.like && last.last.page === l.page && last.last.col === l.col && Math.abs(last.last.size - l.size) < 0.6 && l.y > last.last.y - 1 && l.y - last.last.y < l.size * 2 && !(l.like === 'note' && /^\d{1,2}\s?\p{Lu}/u.test(l.text) && +l.text.match(/^\d+/)[0] === +(last.text.match(/^\d+/) || [NaN])[0] + 1); // the next footnote
        cur = goesOn ? last : null; if (goesOn) append(l); else { start('note', l, { side: true, aside: l.like }); notes.push(cur); } cur = held; continue;
      }

      const over = L.slice(Math.max(0, i - 3), i).findLast(n => n.col === l.col && n.y < l.y && !n.ref), midst = over && !raised && l.y - over.y < l.size * 1.7 && Math.abs(over.size - l.size) < 0.3 && !/[.!?:;]['”"’)\]]*[\d,–-]*$/.test(over.text) && !isRaised(over); // "4 °C overnight" at the start of a line
      const isPlace = n => p.no === 1 && n.y > p.height * 0.5 && n.size < body * 0.98 && isRaised(n) && PLACE.test(n.text);
      if (isPlace(l)) {
        const held = cur; cur = null; start('para', l);
        while (L[i + 1] && L[i + 1].col === l.col && Math.abs(L[i + 1].size - l.size) < 0.3) append(L[++i]);
        places.push(cur); cur = held; continue;
      }
      if (resumed || small && !l.keep && !midst && !l.mono && (raised || l.y > p.height * 0.6) && (/^(\d{1,2}|[*†‡§¶])\s*\S/.test(l.text)) && lastly()) {
        const held = cur; cur = null; start('note', l); used.add(l);
        for (let j = i + 1; j < L.length && L[j].col === l.col && L[j].size < body * 0.92; j++) {
          if (used.has(L[j])) continue;
          if (L[j].mono || isPlace(L[j]) || KNOWN.test(L[j].text) || L[j].sure > 0.9) break; // the reference list can follow the authors' addresses
          if (isRaised(L[j]) || /^(\d{1,2}|[*†‡§¶])\s*\p{L}/u.test(L[j].text)) { notes.push(cur); cur = null; start('note', L[j]); } else append(L[j]);
          used.add(L[j]);
        }
        notes.push(cur); cur = held; continue;
      }

      // A sign or a small letter that stands a little above or below the line just read belongs to it.
      if (cur && ['para', 'item'].includes(cur.type) && l.text.length < 8 && !/\p{L}{3}/u.test(l.text) && !/^\d+[.)]/.test(l.text) && (l.size < body * 0.85 || !/[\p{L}\d]/u.test(l.text)) && cur.last.page === l.page && cur.last.col === l.col && Math.abs(l.y - cur.last.y) < body * 0.9 && l.x > cur.last.x - 1 && !/^[•◦∙▪‣●■–-]/.test(l.text)) { const q = cur.last; append(l); cur.last = q; prev = q; continue; }
      if (l.mono) {
        const pad = ' '.repeat(Math.max(0, Math.round((l.x - (cur?.type === 'code' ? cur.first.x : l.x)) / (l.size * 0.6))));
        const m = { ...l, text: pad + l.text, marks: [] };
        if (cur?.type === 'code' && l.y - cur.last.y < p.pitch * 2.2 && l.page === cur.last.page) append(m); else start('code', m);
        prev = l; continue;
      }

      const lv = isHead(l, prev);
      if (lv) {
        if (cur?.type === 'heading' && cur.level === lv && cur.last.page === l.page && (l.y - cur.last.y < l.size * 1.6 || p.airy && l.y > cur.last.y && l.y - cur.last.y < l.size * 2.6 && l.bold === cur.last.bold && cur.last.w > colOf(cur.last).w * 0.6) && !NUMBERED.test(l.text) && Math.abs(cur.last.size - l.size) < 0.5 &&
          !(judged && cur.last.w < colOf(cur.last).w * 0.45 && Math.abs(cur.last.x - l.x) < 2 && /^\p{Lu}/u.test(l.text) && !/(?:[,:–-]|\s(?:of|and|the|in|for|with|to|on))$/.test(cur.last.text))) append(l); // "Outcomes" and, under it, "Primary outcome"
        else start('heading', l, { level: lv, text: unspaced(l.text) });
        cur.marks = []; prev = l; continue;
      }

      // Displayed equation: indented, not prose, mostly symbols -> keep as a picture.
      if (l.math && l.w < col.w * 0.92 && l.x > col.left + body && !isProse(l)) {
        const b = box(l), lastFig = cur?.after?.at(-1) || (!cur && blocks.at(-1));
        if (lastFig?.type === 'math' && lastFig.page === l.page && b.y - lastFig.crop.y2 < body * 1.3) { lastFig.crop.y2 = Math.max(lastFig.crop.y2, b.y2 + 5); lastFig.text += ' ' + l.text; }
        else { close(); blocks.push({ type: 'math', page: l.page, text: l.text, marks: [], boxes: [b], crop: { page: l.page, x: Math.max(0, col.left - 2), x2: col.right + 2, y: b.y - 5, y2: b.y2 + 5 } }); }
        prev = l; continue;
      }

      // "1)" or "(ii)" opening a line in mid-sentence is part of the sentence, not a list.
      const q0 = cur && ['para', 'item'].includes(cur.type) ? cur.last : null, full0 = q0 && q0.x2 > (pages[q0.page - 1].cols[q0.col] || col).right - body * 2;
      const midway = full0 && !/[.!?:;]['”"’)\]]*\d{0,2}$/.test(q0.text) && !/^[•◦∙▪‣]/.test(l.text) && Math.abs(q0.size - l.size) < body * 0.08;
      const bullet = BULLET.test(l.text) && !/^[a-z]\s/.test(l.text) && !midway &&
        !(/^\(\d{1,3}\) \p{Ll}/u.test(l.text) && prev?.link > 0.98 && prev.after === l && /(?:\bet al\.|\p{L})$/u.test(prev.text) && !/\b(?:and|or)$/.test(prev.text)); // "the research by Wong et al." and in the next line "(5) based on"
      let fresh = !cur || !['para', 'item'].includes(cur.type) || cur.last.page !== l.page && /^key ?words?\W*$/i.test(unspaced(blocks.at(-1)?.text || '')); // the list of keywords ends with its page
      if (!fresh) {
        const q = cur.last, done = /[.!?:]['”"’)\]]*\d{0,2}$/.test(q.text) && !/\((?:e\.g|i\.e)\.$/.test(q.text);
        const jumped = q.page !== l.page || q.col !== l.col;
        const qcol = pages[q.page - 1].cols[q.col] || col;
        const short = SHORTS.test(l.text) && Math.abs(q.size - l.size) > 0.2; // the short forms used in a table, in small print under it
        if (jumped) fresh = bullet || short || (cur.type === 'item' && !done && q.x2 < qcol.right - body * 4 && !/[-\u00ad‐]$/.test(q.text)) || (done && (l.x > col.left + body * 0.7 || q.x2 < qcol.right - body * 2 || /^\p{Lu}/u.test(l.text) && q.x2 < qcol.right - body)) || Math.abs(q.size - l.size) > body * 0.08;
        else {
          const dy = l.y - q.y, indent = l.x - q.x, single = cur.first === q;
          fresh = short || BOX.test(l.text) || BOX.test(q.text) && single && q.text.length < 22 || (q.bold && !l.bold && single && q.w < col.w * 0.85) || dy > Math.max(p.pitch, q.size * 1.1) * 1.4 || Math.abs(q.size - l.size) > body * 0.08 || bullet ||
            (cur.type === 'para' && indent > body * 0.7 && !(single && !done)) ||
            (cur.type === 'para' && !single && indent < -body * 0.7) ||
            (cur.type === 'item' && done && q.x2 < col.right - body * 1.5) ||
            (/^\p{Lu}[^.;,]*$/u.test(l.text) && l.text.length < 40 && q.x2 < col.right - body * 4 && l.x < cur.first.x + 2 && !/[-,]$/.test(q.text) && /^[•◦∙▪‣·*]/.test(p.ordered[p.ordered.indexOf(l) + 1]?.text || '')) || // the name of the next list
            (done && q.x2 < col.right - body * 4 && l.x <= col.left + body * 4 && !l.full && q.w < col.w * 0.8);
        }
      }
      // The page model is sure that this line goes on from a line elsewhere: a box of key messages stands between the two.
      const own = !fresh && reads.get(l), q = cur?.last; if (own && own !== q && (own.page !== q.page || own.col !== q.col || Math.abs(own.y - q.y) > body * 3)) fresh = true;
      if (!fresh && q?.link > 0.9 && q.after?.keep && q.after !== l && (l.page !== q.page || l.col !== q.col) && reads.get(q.after) === q) fresh = true;
      if (fresh) start(bullet ? 'item' : 'para', l); else append(l);
      prev = l;
    }
  }
  close();

  // A sentence that stops in the middle goes on further down: at the top of the next column or page, after addresses, a licence,
  // a table or whatever else was printed in between. Join the two halves, and let the rest follow the paragraph.
  const open = b => !b?.own && ['para', 'item'].includes(b?.type) && b.last && (Math.abs(b.last.size - body) < body * 0.08 || pages[b.last.page - 1].runs?.some(k => Math.abs(b.last.size - k) < 0.15) || (b.page === 1 && b.text.length > 150)) && !/[.!?:;]['”"’)\]]*[\d,–-]*$/.test(b.text) && (b.text.length > 60 || b.last !== b.first) && !/^key ?words/i.test(b.text)
    && (b.last.x2 > (Math.abs(b.last.size - body) < body * 0.08 ? pages[b.last.page - 1].cols[b.last.col]?.right ?? 0 : b.boxes.at(-1).x2) - body * 2.5 || /[-\u00ad‐]$/.test(b.text));
  // The line ends early, and still the page model is sure that the sentence goes on in the block over there.
  const linked = b => { if (!judged || b?.own || !['para', 'item'].includes(b?.type) || !(b.last?.link > 0.9) || !b.last.keep || !b.last.after?.keep || /[.!?:;]['”"’)\]]*[\d,–-]*$/.test(b.text)) return false; const i = blocks.indexOf(b), j = blocks.findIndex(c => c.first === b.last.after && c !== b); return j > i && blocks[j].type === 'para' && /^[\p{Ll}(\[]/u.test(blocks[j].text) && !blocks.slice(i + 1, j).some(c => c.type === 'math'); };
  // A narrow column beside the summary holds the middle of the introduction below it: the page model reads from the unfinished sentence up to that column.
  if (judged) for (const b of [...blocks]) {
    const to = b.last?.after, c = b.type === 'para' && !b.own && b.last?.link > 0.6 && to?.keep && !/[.!?:;]['”"’)\]]*[\d,–-]*$/.test(b.text) && blocks.find(o => o !== b && o.first === to), j = blocks.indexOf(c), i = blocks.indexOf(b);
    if (!c || j > i || j < 1 || c.type !== 'para' || c.own || c.page !== b.last.page || !/^\p{Ll}/u.test(c.text) || !/[.!?]['”"’)\]]*$/.test(blocks[j - 1].text) || !blocks.slice(j, i).some(o => o.type === 'heading')) continue;
    blocks.splice(j, 1); blocks.splice(i, 0, c);
  }
  for (let i = blocks.length - 1; i >= 0; i--) { // the nearest one before it
    const b = blocks[i]; if (!open(b) && !linked(b) || /^key ?words:?$/i.test(blocks[i - 1]?.text.trim() || '')) continue;
    for (let j = i + 1; j < Math.min(blocks.length, i + 30); j++) {
      const c = blocks[j]; if (c.refs || c.type === 'ref' || (c.first && c.first.page > b.last.page + 2) || (c.type === 'math' && c.page === b.last.page && (/(?:[,:]|\b(?:as|by|is|follows|following))$/.test(b.text) || /^\p{Ll}{3,}\b.*\s(?:where|with|and|for|so|then)$/u.test(c.text)) && !blocks.slice(i + 1, j).some(o => o.type === 'para'))) break; // what follows an equation stays under it
      if (c.type !== 'para' || c.own || !c.first || Math.abs(c.first.size - b.last.size) > body * 0.05) continue;
      const own = reads.get(c.first), then = b.last.link > 0.9 && b.last.after?.keep && b.last.after !== b.last ? b.last.after : null;
      if (own && own !== b.last && blocks.some(o => o !== b && o !== c && o.last === own) || then && then !== c.first && blocks.some(o => o !== b && o !== c && o.first === then)) continue;
      const lower = then === c.first && /^[\p{Ll}(\[]/u.test(c.text) || /^[\p{Ll}(\d]/u.test(c.text) && !/^\(?[\da-z][.)]\s/.test(c.text), col = pages[c.first.page - 1].cols[c.first.col], top = pages[c.first.page - 1].ordered.find(l => l.col === c.first.col && Math.abs(l.size - body) < body * 0.08) === c.first;
      if (!lower && !(top && (!col || c.first.x < col.left + body * 0.5) && (c.first.col !== b.last.col || c.first.page !== b.last.page) && !blocks.slice(i + 1, j).some(o => o.type === 'heading' && o.level < 3 && o.page > 1))) { if (top || j === i + 1) break; continue; }
      const had = b.boxes.map(x => ({ ...x })); cur = b; append({ ...c.first, text: c.text, marks: c.marks, tail: false, lead: null }); b.ls.pop(); b.ls.push(...c.ls); b.boxes = [...had, ...c.boxes]; b.last = c.last; if (c.after) (b.after ||= []).push(...c.after); cur = null;
      blocks.splice(j, 1); i++; break;
    }
  }

  // Tidy up: put pictures after the paragraph they interrupted, notes before references.
  let flat = [];
  const fronts = new Set(blocks.filter(b => b.own)); // names and addresses
  for (const b of blocks) { const a = b.after; delete b.after; delete b.last; delete b.first; delete b.own; flat.push(b); if (a) flat.push(...a); }
  // A picture that is one image ends before the turned table beside it.
  for (const t of flat) if (t.type === 'table' && t.crop?.turn) for (const f of flat) if (f.type === 'figure' && f.crop && !f.crop.turn && f.crop.page === t.crop.page && shared(f.crop, t.crop) > 0) {
    const art = (pages[f.crop.page - 1]?.art || []).filter(a => a.image && shared(a, f.crop) > area(a) * 0.9 && a.x2 - a.x > 60 && a.y2 - a.y > 40 && !shared(a, t.crop)); if (!art.length) continue;
    const x = Math.min(...art.map(a => a.x)), x2 = Math.max(...art.map(a => a.x2)); if (t.crop.x > x2) f.crop.x2 = Math.min(f.crop.x2, Math.max(x2, t.crop.x - 2)); else if (t.crop.x2 < x) f.crop.x = Math.max(f.crop.x, Math.min(x, t.crop.x2 + 2));
  }
  // The sum sign of an equation can be found as an equation of its own. Two that overlap are one.
  for (let i = flat.length - 1; i > 0; i--) {
    const [a, b] = [flat[i - 1], flat[i]], c = a.crop, d = b.crop; if (a.type !== 'math' || b.type !== 'math' || !c || !d || c.page !== d.page || Math.min(a.text.replace(/\s/g, '').length, b.text.replace(/\s/g, '').length) > 6) continue;
    if (Math.min(c.x2, d.x2) <= Math.max(c.x, d.x) || Math.min(c.y2, d.y2) - Math.max(c.y, d.y) < Math.min(c.y2 - c.y, d.y2 - d.y) * 0.4) continue;
    Object.assign(c, { x: Math.min(c.x, d.x), y: Math.min(c.y, d.y), x2: Math.max(c.x2, d.x2), y2: Math.max(c.y2, d.y2) }); a.text += ' ' + b.text; a.boxes.push(...b.boxes); flat.splice(i, 1);
  }
  // The caption can stand under the last part of a table that runs over several pages. The parts come in their order, and the first one has the caption.
  for (const end of flat.filter(b => b.type === 'table' && b.text && FROM.test((b.inside || '').split('\n').slice(0, 5).find(t => FROM.test(t)) || ''))) {
    const parts = []; for (let n = end.page - 1; n; n--) { const b = flat.find(b => b.type === 'table' && b.page === n && !b.text && (b.inside || '').split('\n').some(t => ONWARD.test(t))); if (!b) break; parts.unshift(b); if (!b.inside.split('\n').slice(0, 5).some(t => FROM.test(t))) break; }
    if (!parts.length) continue;
    const [first] = parts; Object.assign(first, { text: end.text, marks: end.marks, boxes: end.boxes }); Object.assign(end, { text: '', marks: [], boxes: [] }); [...parts.slice(1), end].forEach(b => { b.goesOn = true; });
    flat = flat.filter(b => b !== end && (b === first || !parts.includes(b))); flat.splice(flat.indexOf(first) + 1, 0, ...parts.slice(1), end);
  }
  // "13. …", "14 …", "15. …": a number printed without its stop does not end the reference before it. The gap in the numbers tells.
  for (let i = 0; i < flat.length; i++) {
    const b = flat[i], next = flat.slice(i + 1).find(o => o.type === 'ref'), n = +b.no + 1; if (b.type !== 'ref' || !b.no || next && +next.no !== n + 1) continue;
    const at = b.text.match(new RegExp(`[.;\\d]\\s${n}\\.?\\s(?=\\p{Lu}[\\p{L}'’-]+,? \\p{Lu}{1,3}\\b)`, 'u')); if (!at || at.index < 30) continue;
    const s = at.index + 2; flat.splice(i + 1, 0, { ...b, no: n, text: b.text.slice(s), marks: b.marks.filter(m => m.e > s).map(m => ({ ...m, s: Math.max(0, m.s - s), e: m.e - s })), boxes: b.boxes.map(x => ({ ...x })) });
    b.text = b.text.slice(0, s - 1); b.marks = b.marks.filter(m => m.s < s - 1).map(m => ({ ...m, e: Math.min(m.e, s - 1) }));
  }
  // The list is one piece, also when a publisher's note stands in the middle of it.
  const list = flat.filter(b => b.type === 'ref'), home = flat.indexOf(list[0]);
  if (list.length) { const after = flat.slice(home).filter(b => b.type !== 'ref'); if (list.every(b => b.no)) list.sort((a, b) => a.no - b.no); flat = [...flat.slice(0, home), ...list, ...after]; }
  const named = flat.find(b => b.type === 'title'), label = named?.text.match(/^title\s*:\s*(?=\S)/i)?.[0].length; // "Title: …" in a manuscript
  if (label) { furniture.push({ page: named.page, text: named.text.slice(0, label) }); named.text = named.text.slice(label); named.marks = named.marks.map(m => ({ ...m, s: Math.max(0, m.s - label), e: m.e - label })).filter(m => m.e > m.s); }
  title = named?.text || flat.find(b => b.type === 'heading')?.text || flat[0]?.text.slice(0, 80) || 'Untitled';
  // Affiliations belong with the authors, one per line.
  for (const b of places) {
    delete b.last; delete b.first; const cuts = b.marks.filter(m => m.t === 'sup').map(m => m.s), at = [...new Set([0, ...cuts])];
    const parts = at.map((s, i) => { const e = at[i + 1] ?? b.text.length; return { type: 'item', page: b.page, text: b.text.slice(s, e).trimEnd(), boxes: b.boxes, marks: b.marks.filter(m => m.s >= s && m.s < e).map(m => ({ ...m, s: m.s - s, e: Math.min(m.e, e) - s })) }; });
    const who = flat.findIndex(x => x.type === 'title');
    flat.splice(who < 0 ? flat.length : who + (flat[who + 1]?.type === 'para' && flat[who + 1].marks.some(m => m.t === 'sup') ? 2 : 1), 0, ...parts);
  }
  // The unreadable symbol beside an e-mail address, and beside its author, is an envelope.
  const front = flat.filter(b => b.page === 1); if (front.some(b => /▯\s*e-?mail/i.test(b.text))) front.forEach(b => { if (/▯\s*e-?mail/i.test(b.text) || b.marks.some(m => m.t === 'sup' && b.text.slice(m.s, m.e).includes('▯'))) b.text = b.text.replace(/▯/g, '✉'); });
  // A table without a caption at the top of a page goes on from the table that ends at the foot of the page before.
  for (const b of flat) if (b.type === 'table' && b.crop && !b.text.trim()) {
    const c = b.crop, page = pages[c.page - 1], last = pages[c.page - 2]; if (!last || c.y > page.height * 0.2 || !c.turn && page.lines.some(l => l.y < c.y && l.x < c.x2 && l.x2 > c.x && sentence(l))) continue;
    const from = flat.filter(o => o.type === 'table' && o.crop?.page === last.no && o.crop.y2 > last.height * 0.75).sort((a, z) => z.crop.y2 - a.crop.y2).find(o => {
      const w = c.x2 - c.x, over = Math.min(o.crop.x2, c.x2) - Math.max(o.crop.x, c.x) > w * 0.6, across = o.crop.x > last.width * 0.45 && c.x2 < page.width * 0.55 && Math.abs(o.crop.x2 - o.crop.x - w) < w * 0.15; // from the foot of the right column to the top of the left one
      return over && !(last.gutter && w < page.width * 0.5 && c.x < page.width * 0.3) || across;
    });
    if (from) b.goesOn = from;
  }
  placeFigures(flat);
  // The keywords stay in one piece: the word and its list, and a list in two lines.
  {
    const join = (a, b) => { const n = a.text.length + 1; a.text += ' ' + b.text; a.marks.push(...b.marks.map(m => ({ ...m, s: m.s + n, e: m.e + n }))); a.boxes.push(...b.boxes); };
    const under = (a, b) => { const q = a.boxes.at(-1), r = b.boxes[0]; return q && r && q.page === 1 && r.page === 1 && Math.abs(r.x - q.x) < 3 && r.y > q.y && r.y - q.y2 < body && b.text.length < 400; };
    const front = flat.filter(b => b.type === 'para' && b.page === 1), word = front.find(b => /^key ?words?\W*$/i.test(b.text.trim())), words = word && notes.find(n => under(word, n)); if (words) { notes.splice(notes.indexOf(words), 1); join(word, words); }
    const listed = notes.find(n => /^key ?words?\b.*[;,].*[^.]$/i.test(n.text)), more = listed && front.find(b => under(listed, b) && !/[.!?:]/.test(b.text) && (/[;,]/.test(b.text) || b.text.length < 60)); if (more) { flat.splice(flat.indexOf(more), 1); join(listed, more); }
  }
  if (judged && !model.trees) namesBack(flat, notes)?.forEach(b => fronts.add(b));
  const loose = placeNotes(flat, notes, fronts);
  if (loose.length) {
    const at = flat.findIndex(b => b.refs);
    const pack = [{ type: 'heading', level: 1, text: 'Footnotes', page: loose[0].page, marks: [], boxes: [], made: true }, ...loose];
    flat.splice(at < 0 ? flat.length : at, 0, ...pack);
  }
  // "Fig. 1 (See legend on previous page.)": the picture belongs to the caption that came first, or to the one that follows.
  for (let i = flat.length; i--;) {
    const f = flat[i], m = ['figure', 'table'].includes(f.type) && f.crop && f.text.match(/^(\D{0,3}\w+\.?\s*\w+)\W*\((?:see|continued)[^()]{0,40} (previous|next) page\W*\)?\W*$/i); if (!m) continue;
    if (/next/i.test(m[2])) { const j = flat.findIndex((b, j) => j > i && b.page - f.page < 2 && b.type === f.type && b.text.startsWith(m[1]) && b.crop && (b.inside || '').trim().length < 3); if (j > 0) { furniture.push({ page: f.page, text: f.text }); Object.assign(f, { text: flat[j].text, marks: flat[j].marks }); flat.splice(j, 1); } continue; }
    const first = flat.findLast((b, j) => j < i && b.type === f.type && b.text.startsWith(m[1])); if (!first || first.crop && (first.crop.y2 - first.crop.y > 90)) continue;
    first.crop = f.crop; first.inside = f.inside; flat.splice(i, 1); furniture.push({ page: f.page, text: f.text });
  }
  // The letters "A", "B" of the parts of a figure stand over the drawing. Where the picture was cut through them, it begins above them.
  for (const f of flat.flatMap(b => [b, ...(b.after || [])])) if (f.type === 'figure' && f.crop && !f.crop.turn) {
    const c = f.crop, its = sheets[c.page - 1] || [], word = i => /^\s*\(?[A-Za-z]\)?[.)]?\s*$/.test(i.str), alone = i => !its.some(o => o !== i && !word(o) && o.str.trim() && Math.abs(o.y - i.y) < i.size * 0.4 && o.x < i.x + i.w + i.size * 1.5 && o.x + o.w > i.x - i.size * 1.5);
    const cut = its.filter(i => word(i) && i.x > c.x - 2 && i.x + i.w < c.x2 + 2 && i.y > c.y - i.size * 0.5 && i.y - i.size * 0.72 < c.y - 0.5 && alone(i)); if (!cut.length) continue;
    const y = Math.max(0, Math.min(...cut.map(i => i.y - i.size * 0.85))); if (!its.some(i => i.str.trim() && !cut.includes(i) && i.y > y && i.y < c.y && i.x < c.x2 && i.x + i.w > c.x)) c.y = y;
  }
  // On a page that was read turned, places go back to the page as it is stored. A picture also keeps how to show it (`as`).
  for (const b of flat) {
    const back = r => { const p = pages[r.page - 1]; return p.turn === 90 ? { page: r.page, x: r.y, x2: r.y2, y: p.width - r.x2, y2: p.width - r.x } : p.turn === 270 ? { page: r.page, x: p.height - r.y2, x2: p.height - r.y, y: r.x, y2: r.x2 } : r; };
    b.boxes = b.boxes.map(back);
    if (b.crop && pages[b.crop.page - 1].turn) { const { x, x2, y, y2 } = b.crop; b.crop = { ...back(b.crop), turn: pages[b.crop.page - 1].turn, as: { x, x2, y, y2 } }; }
  }
  const seen = judged && !model.trees ? { blocks: flat.map(({ type, text, crop, ls }) => ({ type, text, crop, ls })), pages, lines: [...pages.flatMap(p => p.lines), ...marginLines.flat()], body } : null; for (const b of flat) delete b.ls;
  flat.forEach((b, i) => { b.id = i; });
  for (const b of flat) if (b.notes) b.notes = b.notes.map(({ note, ...n }) => ({ ...n, id: note.id })).sort((a, z) => a.s - z.s);

  const refs = flat.filter(b => b.type === 'ref').map(b => ({ id: b.id, key: b.no ? String(b.no) : (b.text.match(/^\[(\w{1,6})\]/) || b.text.match(KEYED))?.[1] || null, text: b.text }));
  linkCitations(flat, refs);
  foldAddresses(flat, fronts);
  return { seen, title, blocks: flat, sections: makeSections(flat, title), refs, stats: { pages: pages.length, twoColumn: pages.filter(p => p.gutter).length, removed: furniture, pictures: flat.filter(b => b.crop).length } };
}

// The addresses of the authors are not for reading. They fold behind the names, which keep a list of them in `about`.
function foldAddresses(flat, fronts) {
  const share = b => { const w = b.text.match(/\p{L}{2,}/gu) || []; return w.filter(q => /^\p{Lu}/u.test(q)).length / (w.length || 1); };
  const marked = b => b.marks.some(m => m.t === 'sup' && m.s === 0) || /^(?:\d{1,2}(?!\d)|[*∗†‡§¶#✉])/u.test(b.text), REACH = /@|\be-?mail\b|contributed equally|\bcorrespond(?:ence|ing)\b/i;
  const list = flat.filter(b => fronts.has(b) && b.type === 'para'), home = b => marked(b) ? PLACE.test(b.text) || REACH.test(b.text) || share(b) > 0.5 : PLACE.test(b.text) && share(b) > 0.5;
  let names = null;
  for (const [i, b] of list.entries()) {
    // "Ann Lee, PhD" over the address to write to is a part of that address.
    const again = names && list[i + 1] && home(list[i + 1]) && b.text.length < 60 && b.text.split(',')[0].length > 5 && names.text.includes(b.text.split(',')[0]);
    if (names && (again || home(b))) { b.type = 'note'; b.who = true; (names.about ||= []).push(b.id); }
    else if (!PLACE.test(b.text) && !marked(b) && share(b) > 0.6 && !/\d{4}|\b(?:grants?|[Pp]rogram(?:me)?|[Ff]und(?:s|ed|ing)?)\b/.test(b.text)) names = b;
  }
}

// Move each figure or table to just after the first paragraph that mentions it.
function placeFigures(flat) {
  for (const f of flat.filter(b => b.type === 'figure' || b.type === 'table')) {
    const no = /^\W*(?:graphical|visual) abstract\b/i.test(f.text) ? '' : f.text.match(/^\D+?(\d+)/)?.[1]; if (!no) continue; // "D/H shift" and a year in a graphical abstract are no number of a figure
    const word = f.type === 'table' ? 'tab(?:le|ela)s?' : 'fig(?:ure|ura)?s?';
    // "Supplementary Fig. 2" is another picture than Figure 2.
    const extra = '(?:supplementa(?:ry|l)|supp(?:l)?\\.?|extended data|additional)\\s+(?:data\\s+)?', own = new RegExp(`^\\W*${extra}`, 'i').test(f.text);
    const says = new RegExp(`${own ? extra : `(?<!${extra})`}\\b${word}\\.?\\s*${no}(?![\\d]|\\.\\d)`, 'i');
    const at = flat.findIndex(b => (b.type === 'para' || b.type === 'item') && says.test(b.text)); if (at < 0) continue;
    const mention = flat[at]; flat.splice(flat.indexOf(f), 1);
    let to = flat.indexOf(mention) + 1; if (/[:,]$/.test(mention.text)) while (flat[to]?.type === 'math') to++; // the equation it announces stays under it
    while (flat[to]?.crop && flat[to].type !== 'math') to++;
    flat.splice(to, 0, f);
  }
  // The next part of a table follows the part on the page before.
  for (const b of flat.filter(b => b.goesOn).sort((a, z) => a.page - z.page)) {
    const from = b.goesOn.type ? b.goesOn : flat.findLast(o => o !== b && o.type === 'table' && o.page === b.page - 1); delete b.goesOn; if (!from) continue;
    flat.splice(flat.indexOf(b), 1); flat.splice(flat.indexOf(from) + 1, 0, b);
  }
}
// When a PDF links its raised citations, the raised numbers without a link are the footnotes.
const usesLinks = blocks => blocks.reduce((n, b) => n + b.marks.filter(m => m.t === 'link').length, 0) >= 3;
// Put each footnote straight after the paragraph that points to it. Returns the ones with no clear owner.
// "Equation (3)" and "Eqs. (3) and (4)" name an equation, not a reference.
const EQUATION = /\b(E(?:qs?\.?|qns?\.?|quations?)|eqs?\.?|equations?|formulas?|constraints?)\s*(?:\(\d+[a-z]?\)\s*(?:,|and|or|to|&|[–-])?\s*)*$/;
// The 2 in "χ2", "R2" and "cm2" is a power, not a note.
const POWER = /(?:^|[^\p{L}])(?:\p{L}|[ckmµ]m)$/u;
function placeNotes(flat, notes, front) {
  const mark = n => n.marks.find(m => m.t === 'sup' && m.s === 0) ? n.text.slice(0, n.marks.find(m => m.t === 'sup' && m.s === 0).e).trim() : n.text.match(/^(\d{1,2}|[*†‡§¶])/)?.[1], loose = [];
  const linked = usesLinks(flat);
  const keysOf = b => b.marks.filter(m => m.t === 'sup').flatMap(m => [...b.text.slice(m.s, m.e).matchAll(/\d+/g)].filter(d => !POWER.test(b.text.slice(0, m.s)) && (!linked || !b.marks.some(q => q.t === 'link' && q.s <= m.s + d.index && q.e > m.s + d.index))).map(d => d[0]));
  const points = (b, k) => (b.type === 'para' || b.type === 'item') && (/\d/.test(k) ? keysOf(b).includes(k) : b.text.includes(k));
  const give = (own, n, k) => {
    let to = flat.indexOf(own) + 1; while (flat[to]?.type === 'note') to++;
    flat.splice(to, 0, n); (own.noteKeys ||= []).push(k);
    // Where the paragraph points to it, so the reader can open the footnote from there.
    const sup = own.marks.filter(m => m.t === 'sup').flatMap(m => [...own.text.slice(m.s, m.e).matchAll(/\d+|[*†‡§¶]+/g)].map(d => ({ s: m.s + d.index, e: m.s + d.index + d[0].length, t: d[0] })))
      .find(d => d.t === k && !(/\d/.test(k) && POWER.test(own.text.slice(0, d.s))) && !(linked && own.marks.some(q => q.t === 'link' && q.s <= d.s && q.e > d.s))), i = sup ? sup.s : own.text.indexOf(k);
    (own.notes ||= []).push({ s: i, e: i + k.length, key: k, note: n });
  };
  for (const n of notes) {
    const side = n.side, k = mark(n); for (const key of ['last', 'first', 'aside', 'side']) delete n[key];
    // What stands beside or under the first page belongs to the names, unless the text calls it with a raised number that is no
    // link, in an article that links its references.
    if (side) { const own = linked && /^\d/.test(k || '') && n.marks.some(m => m.t === 'sup' && m.s === 0) && flat.findLast(b => !front.has(b) && b.boxes.some(x => x.page === n.page) && points(b, k) && !b.noteKeys?.includes(k)); if (own) give(own, n, k); else loose.push(n); continue; }
    let own = k && flat.findLast(b => b.boxes.some(x => x.page === n.page) && points(b, k));
    if (!own && k && notes.filter(o => mark(o) === k).length === 1) own = flat.findLast(b => b.page <= n.page && !(front.has(b) && b.page < n.page) && points(b, k));
    if (!own) { loose.push(n); continue; }
    give(own, n, k);
  }
  return loose;
}

// Only fold a citation when it can be matched to the reference list; otherwise leave the text alone.
// The numbers in a raised list that have no link of their own.
const keyed = (b, m, on) => [...b.text.slice(m.s, m.e).matchAll(/\d+/g)].filter(d => !on.some(q => q.s <= m.s + d.index && q.e > m.s + d.index)).map(d => d[0]);
function linkCitations(blocks, refs) {
  if (!refs.length) return;
  const byKey = new Map(refs.filter(r => r.key).map(r => [r.key.replace(/^0+(?=\d)/, ''), r.id]).reverse());
  const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const initials = id => (refs.find(r => r.id === id).text.replace(/^[^\p{L}]+/u, '').match(/\p{Lu}(?=\p{Ll})/gu) || []).slice(0, 8).join('');
  const low = refs.map(r => ({ id: r.id, t: fold(r.text) }));
  // Raised numbers: citations when they match the reference list, unless a footnote owns them or they are powers (10², cm²).
  const linked = usesLinks(blocks);
  const spots = b => b.marks.filter(m => m.t === 'sup' && !(b.type === 'note' && m.s === 0)).flatMap(m => {
    if (!linked) return [m];
    const on = b.marks.filter(q => q.t === 'link' && q.s >= m.s && q.e <= m.e); if (on.length && !(b.noteKeys || []).some(k => keyed(b, m, on).includes(k)) && /^\s*\d{1,3}(\s*[,‒–−-]\s*\d{1,3})*\s*$/.test(b.text.slice(m.s, m.e))) return [{ s: m.s, e: m.e, link: true }]; if (on.length) return [{ s: on[0].s, e: on.at(-1).e, link: true }]; return b.noteKeys?.length && b.text.slice(m.s, m.e).split(/\D+/).some(k => b.noteKeys.includes(k)) ? [] : [m];
  });
  // Small numbers after the authors' names, and before their addresses, are not citations.
  const running = t => { const w = t.match(/\p{L}{2,}/gu) || []; return w.length > 14 && w.filter(q => /^\p{Ll}/u.test(q)).length > w.length * 0.8; };
  const isNames = b => b.page === 1 && spots(b).length > 0 && !running(b.text) && (b.text.split(/\s+/).length < spots(b).length * 8 || (b.text.match(PLACES) || []).length >= spots(b).length * 0.5);
  const raised = b => spots(b).map(m => ({ m, t: b.text.slice(m.s, m.e).trim().replace(/\s*\(pp?\.?\s?\d[\d–-]*\)$/, ''), before: b.text.slice(0, m.s).match(/\S*$/)[0] }))
    .filter(({ m, before }) => !(/^$|[[(\/–-]$/.test(before) && /^\p{Lu}\p{Ll}?(?!\p{Ll}|\s\p{Ll})/u.test(b.text.slice(m.e)))) // "[18F]fluorodeoxyglucose", "68Ga": the mass of an atom
    .filter(({ m, t, before }) => !isNames(b) && (m.link || !/[=×≈∝]\s*$/.test(b.text.slice(0, m.s))) && /^\d{1,3}((\s*[,‒–−-]\s*|\s+)\d{1,3})*\)?$/.test(t) && (m.link || !b.noteKeys?.includes(t)) && (m.link || !/\d$/.test(before) || /\b(?:19|20)\d{2}$/.test(before)) && !(!m.link && /^[23]$/.test(t) && /(^|[^\p{L}])\p{L}{1,2}$/u.test(before)))
    .map(({ m, t }) => ({ s: m.s, e: m.e, ids: t.replace(')', '').replace(/\s*([,‒–−-])\s*/g, '$1').split(/[,\s]/).flatMap(p => { const [a, z] = p.split(/[‒–−-]/).map(Number); return Array.from({ length: Math.min(40, Math.max(0, (z || a) - a) + 1) }, (_, i) => byKey.get(String(a + i))); }) }))
    .map(c => ({ ...c, all: c.ids.length, ids: c.ids.filter(i => i !== undefined) })).filter(c => c.ids.length && c.ids.length >= c.all / 2);
  const text = blocks.filter(b => ['para', 'item', 'note'].includes(b.type));
  let useRaised = text.reduce((n, b) => n + raised(b).length, 0) >= 3;
  // "(12, 13)" is a citation only in an article that numbers its references this way: nearly all of them are named, in order.
  const numbersIn = t => t.split(/[,;]/).flatMap(part => { const [a, z] = part.split(/[‒–−-]/).map(Number); return Array.from({ length: Math.min(40, Math.max(0, (z || a) - a) + 1) }, (_, i) => a + i); });
  const all = (re, skip) => text.flatMap(b => [...b.text.matchAll(re)].filter(m => m[0] !== skip).map(m => numbersIn(m[1])).filter(q => q.length < 9 || q.length < byKey.size * 0.4).flat()); // "channels (1-24)" names no references
  const inOrder = list => { const seen = new Set(); let top = 0, up = 0; for (const n of list) if (byKey.has(String(n)) && !seen.has(n)) { seen.add(n); if (n > top) { top = n; up++; } } return { seen, share: up / (seen.size || 1) }; };
  const BRACKET = /\[(\s*\d{1,3}(?:\s*[,;‒–−-]\s*\d{1,3})*\s*)(?:,?\s*pp?\.?\s?\d{1,4}(?:[–-]\d{1,4})?\s*|,\s*(?:Sect(?:ion|\.)|§|Ch(?:apter|\.)|Theorem|Thm\.|Lemma|Prop(?:osition|\.)|Corollary|Definition|Remark|Appendix|Algorithm|Table|Fig(?:ure|\.)|Eq\.)\s?[\w.()]{1,8}\s*)?\]/g, ROUND = /\((?:[^()]{0,40}\brefs?\.\s*)?(\s*\d{1,3}(?:\s*[,;‒–−-]\s*\d{1,3})*\s*)(?:,\s*pp?\.\s?\d{1,4}(?:[–-]\d{1,4})?\s*)?\)/g;
  // A few raised numbers can be powers in an article that cites in brackets.
  if (useRaised && byKey.size > 9) { const up = new Set(text.flatMap(b => raised(b).flatMap(c => c.ids))).size; if (up < byKey.size * 0.4 && [BRACKET, ROUND].some(re => { const o = inOrder(all(re)); return o.seen.size > Math.max(up, byKey.size * 0.6) && o.share > 0.6; })) useRaised = false; }
  const round = !useRaised || byKey.size > 19 ? inOrder(all(ROUND)) : null, every = round && byKey.size > 14 && round.seen.size > byKey.size * 0.88, square = inOrder(all(BRACKET)).seen.size;
  const lifted = new Set(text.flatMap(b => raised(b).flatMap(c => c.ids))).size;
  if (every && !(square > byKey.size * 0.88) && lifted < byKey.size * 0.5) useRaised = false;
  const useRound = !useRaised && every && !(square > byKey.size * 0.88) || !useRaised && square < 3 && round && round.seen.size >= Math.max(5, byKey.size * 0.4) && round.share > (round.seen.size > byKey.size * 0.6 ? 0.6 : 0.8);
  // "Amyloid [1-40]" is a name. In an article that numbers its references as they come, a wide range cannot be a citation when
  // the numbers inside it still arrive one by one afterwards.
  const isName = (m, b) => {
    const [a, z] = m[1].split(/[‒–−-]/).map(Number); if (!(z - a >= 10) || /[,;]/.test(m[1])) return false;
    if (new RegExp(`\\[${z + 1}\\D`).test(text.slice(text.indexOf(b)).map(x => x.text).join('\n')) && a > 1) return false; // the list goes on where the range ends
    const before = new Set(text.slice(0, text.indexOf(b)).flatMap(x => [...x.text.matchAll(BRACKET)]).filter(x => x[0] !== m[0]).flatMap(x => numbersIn(x[1]))), top = Math.max(0, ...before);
    const rest = all(BRACKET, m[0]).filter(n => n > Math.max(top, a) && n <= z), once = [...new Set(rest)];
    return once.length >= 3 && once.every((n, i) => !i || n > once[i - 1]);
  };
  const names = new Set(text.flatMap(b => [...b.text.matchAll(BRACKET)].filter(m => isName(m, b)).map(m => m[0])));
  // "(1) who came, (2) how long, and (3) why" counts the parts of a sentence.
  // Each part can be a paragraph of its own.
  const chains = new Map(); { let run = [], n = 0; for (const b of blocks) { const at = ['para', 'item'].includes(b.type) ? [...b.text.matchAll(/\((\d)\)/g)] : null; if (at && run.length && at[0]?.index === 0 && +at[0][1] === n + 1) run.push(b); else run = at ? [b] : []; for (const m of at || []) if (+m[1] === 1 || +m[1] === n + 1) n = +m[1]; if (run.length > 1) run.forEach(o => chains.set(o, run)); } }
  const listed = one => {
    const own = chains.get(one) || [one], shift = own.slice(0, own.indexOf(one)).reduce((n, o) => n + o.text.length + 1, 0), b = { text: own.map(o => o.text).join('\n') };
    const at = [...b.text.matchAll(/\((\d)\)/g)], out = new Set();
    at.forEach((m, i) => { if (m[1] !== '1') return; const run = [m]; for (const o of at.slice(i + 1)) if (+o[1] === run.length + 1) run.push(o);
      const opens = run.filter(o => /^\s*(?!and\b|or\b)[\p{L}“"‘]/u.test(b.text.slice(o.index + 3))), led = run.filter(o => /(?:^|\n|[:;,.?!]|\b(?:and|or|are|were|is|of|include[ds]?|including|to|by|that|as|for))\s*$/i.test(b.text.slice(0, o.index)));
      if (run.length > 1 && opens.length >= run.length * 0.75 && led.length >= run.length / 2) run.forEach(o => out.add(o.index - shift)); });
    return out;
  };
  // With a small letter, "the equation (3)" names one only where the article has an equation (3).
  const sums = new Set(blocks.filter(b => b.type === 'math').flatMap(b => b.text.match(/\(\d{1,2}\)/g) || []));
  const equation = (b, m) => { const e = m[0][0] === '(' && b.text.slice(Math.max(0, m.index - 60), m.index).match(EQUATION); return e && (e[1][0] === 'E' || sums.has(m[0])); };
  const lettered = refs.filter(r => r.key && !/^\d+$/.test(r.key)).length > 4;
  for (const b of text) {
    const cites = useRaised ? raised(b) : [], parts = useRound ? listed(b) : null;
    for (const m of (useRound ? [...b.text.matchAll(ROUND)] : [...b.text.matchAll(BRACKET)])) {
      if (names.has(m[0]) || parts?.has(m.index) || equation(b, m) || /(?:^|\D)0(?!\d)/.test(m[1]) && !byKey.has('0')) continue; // "[0, 1]" is a range of numbers
      const ids = [];
      for (const part of m[1].split(/[,;]/)) { const [a, z] = part.split(/[‒–−-]/).map(Number); for (let n = a; n <= (z || a) && n - a < 40; n++) if (byKey.has(String(n))) ids.push(byKey.get(String(n))); }
      if (ids.length) cites.push({ s: m.index, e: m.index + m[0].length, ids });
    }
    // "[KLM89, AFW95]" names entries by their letters, "[GLLS, Theorem 1.3]" also a place in one.
    if (lettered) for (const m of b.text.matchAll(/\[([^[\]]{1,160})\]/g)) {
      const parts = m[1].split(/[,;]/).map(t => t.trim()), ids = parts.map(t => byKey.get(t)).filter(i => i !== undefined);
      if (byKey.has(parts[0]) && !/^\d+$/.test(parts[0]) && !cites.some(c => c.s < m.index + m[0].length && c.e > m.index)) cites.push({ s: m.index, e: m.index + m[0].length, ids });
    }
    // "see ref. 22", in an article that numbers its references.
    for (const m of b.text.matchAll(/\brefs?\.\s?(\d{1,3}(?:\s*[,‒–−-]\s*\d{1,3})*)(?![\d.]*\d)/g)) {
      const ids = numbersIn(m[1]).filter(n => byKey.has(String(n))).map(n => byKey.get(String(n)));
      if (ids.length && !cites.some(c => c.s < m.index + m[0].length && c.e > m.index)) { cites.push({ s: m.index, e: m.index + m[0].length, ids }); cites.sort((x, y) => x.s - y.s); }
    }
    // "[5]–[10]" is one citation, of all the numbers between.
    if (!useRound) for (let i = 1; i < cites.length; i++) {
      const a = cites[i - 1], z = cites[i], from = refs.findIndex(r => r.id === a.ids.at(-1)), to = refs.findIndex(r => r.id === z.ids[0]);
      if (a.e < z.s && /^\s*[‒–−-]\s*$/.test(b.text.slice(a.e, z.s)) && /\]$/.test(b.text.slice(a.s, a.e)) && b.text[z.s] === '[' && to > from && to - from < 40) { a.ids.push(...refs.slice(from + 1, to).map(r => r.id), ...z.ids); a.e = z.e; cites.splice(i--, 1); }
    }
    for (const m of b.text.matchAll(/\(((?:[^()]|\([^()\d]{1,40}\))*?\b(?:19|20)\d{2}[a-z]?(?:[^()]|\([^()\d]{1,40}\))*?)\)/g)) {
      if (/^(?:no|nr|number|approval|protocol|grant|permit|irb)\b(?!,? (?:19|20)\d\d[a-z]?\s*(?:$|[;,])|,? et al| (?:and|&) )/i.test(m[1])) continue; // "(No. 2023-SR-792)" is the number of a permit
      const said = m[1].split(';'), from = Math.max(0, said.findIndex(s => YEAR.test(s))), parts = said.slice(from), ids = []; // "(BIC; Raftery, 1996)" keeps its first words
      for (const s of parts) { const y = s.match(/(?:19|20)\d{2}/)?.[0], who = s.match(/\p{Lu}[\p{L}'’-]+/u)?.[0]; const r = y && who && (/^\p{Lu}{3,}$/u.test(who) && low.find(r => r.t.includes(y) && initials(r.id).startsWith(who)) || low.find(r => r.t.slice(0, 160).includes(fold(who)) && r.t.includes(y)) || (/\p{Lu}[\p{L}'’-]+ (?:et al\.?,?|(?:and|&) \p{Lu}[\p{L}'’-]+,?) (?:19|20)\d{2}[a-z]?\s*$/u.test(s) && low.find(r => r.t.startsWith(fold(who)) && Math.abs((r.t.match(/\b(?:19|20)\d{2}\b/) || [0])[0] - y) < 5))); if (r) ids.push(r.id); }
      const known = ids.length === parts.length || ids.length >= parts.length / 2 && parts.every(s => YEAR.test(s)) || ids.length && parts.every(s => SAID.test(s.trim())); // one of them may be spelt otherwise in the list
      const lead = said.slice(0, from).join(';').length + (from ? 1 : 0), open = m.index + 1 + lead + (from ? parts[0].match(/^\s*/)[0].length : 0);
      if (known && ids.length) cites.push(from ? { s: open, e: m.index + m[0].length - 1, ids } : { s: m.index, e: m.index + m[0].length, ids });
    }
    if (cites.length) b.cites = cites.sort((a, z) => a.s - z.s);
  }
}

// Sections are what the reader opens one at a time. Very long ones are divided.
export function makeSections(blocks, title) {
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
    s.to = b.id; if (!b.crop && !b.img) s.words += b.text.split(/\s+/).length;
  }
  return out;
}
