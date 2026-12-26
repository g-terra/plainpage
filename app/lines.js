// The line pass: a small model trained on open articles says for every printed line how sure it is that the line is running
// text. It sees where the line stands, how it looks, a few signs in its words, what the layout pass saw there, and the lines
// around it. It never changes words. convert.js asks it only where a line would be shown as text or folded away.
// Everything runs on the device. Without the file or the marks of the layout pass the rules work alone, as before.
export const KINDS = ['body', 'heading', 'title', 'front', 'caption', 'table', 'note', 'ref', 'furniture', 'other', 'math'];
const SIGNS = [/^(fig(ure)?s?|scheme|chart|extended data fig)\W*s?\d/i, /^(supplementary )?tab(le)?\W*([sivx\d]+)/i, /\b(19|20)\d\d\b/gi, /@|e-?mail/i, /https?:|doi|www\./i,
  /\b(universi|departm|institut|hospital|school|facult|laborator|college|cent(er|re)\b|academy)/i, /\b(received|accepted|published|revised|editor|reviewed by|citation|cite this)\b/i, /copyright|©|licen[sc]e|creative commons|open access/i, /correspond/i,
  /^\d+(\.\d+)*\.?\s+[A-Z]/, /^(abstract|introduction|background|methods?|materials and methods|results|discussion|conclusions?|references|acknowledge?ments?|funding|keywords?)\b/i, /^[•◦▪·*–-]\s|^\(?[a-z\d]{1,3}[.)]\s/i, /^\[?\d{1,3}[\].]?\s/i, /^[*†‡§¶]|^(note|abbreviations?|source)\b/i,
  /\b(et al|vol|pp|\d+\(\d+\)|\d+:\d+)/gi, /[.!?]["”)\]]*$/i, /[-‐]$/i, /^[A-Z]/, /^[a-z]/, /\b(the|of|and|was|were|that|with|which|in)\b/gi, /\bp\s*[<=>]|±|%|\bCI\b/gi, /^(continued|\(continued)|\bcontinued\b/i, /\b[A-Z][a-z]+,? [A-Z]{1,3}\b[.,]/g];
const COUNTED = new Set([2, 14, 19, 20, 22]), MARKS = 23, OWN = 25 + SIGNS.length + MARKS + 9, GAPS = 6;
const KEEP = [0, 2, 3, 4, 5, 6, 7, 10, 12, 16, 17, 18, 19, ...Array.from({ length: SIGNS.length + MARKS }, (_, i) => 25 + i)], NEAR = [-3, -2, -1, 1, 2, 3], taken = s => Math.abs(s) === 3 ? 13 : KEEP.length;
export const WIDTH = OWN + GAPS + NEAR.reduce((n, s) => n + taken(s), 0);
const count = (t, re) => (t.match(re) || []).length, middle = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const share = (a, q) => { const s = [...a].sort((x, y) => x - y), at = (s.length - 1) * q, i = Math.floor(at); return s[i] + (at - i) * ((s[i + 1] ?? s[i]) - s[i]); };

// Lines in reading order, and one row of numbers for each. `pages` give width, height, gutter, art and marks (rows of the layout pass).
export function measure(lines, pages, body) {
  const key = l => l.text.toLowerCase().replace(/\d+/g, '#').trim(), often = new Map(), once = new Set();
  for (const l of lines) { const at = key(l) + '|' + Math.round(l.y / 20), k = at + '|' + l.page; if (!once.has(k)) { once.add(k); often.set(at, (often.get(at) || 0) + 1); } }
  const order = [], rows = []; let inRefs = 0, sinceIntro = 0, sinceAbstract = 0;
  pages.forEach((p, no) => {
    const own = lines.filter(l => l.page === no + 1).sort((a, b) => a.y - b.y || a.x - b.x), q = []; let a = [], b = [];
    for (const l of own) if (!p.gutter || l.full) { q.push(...a, ...b, l); a = []; b = []; } else (l.col === 2 ? b : a).push(l);
    q.push(...a, ...b);
    const W = p.width, H = p.height, cols = new Map(), sides = new Map(), art = (p.art || []).filter(r => r.x2 - r.x > 20 && r.y2 - r.y > 20).slice(0, 400), colOf = l => l.col ?? -1;
    for (const l of q) if (Math.abs(l.size - body) < body * 0.08) cols.set(colOf(l), [...(cols.get(colOf(l)) || []), l]);
    const side = c => { if (!sides.has(c)) { const m = cols.get(c) || q; sides.set(c, [middle(m.map(o => o.x)), share(m.map(o => o.x2), 0.85)]); } return sides.get(c); };
    for (const l of q) {
      const t = l.text, n = Math.max(1, [...t].length), letters = count(t, /\p{L}/gu), [left, right] = side(colOf(l)), sup = l.marks.filter(m => m.t === 'sup');
      const f = [l.x / W, l.x2 / W, (l.x2 - l.x) / W, l.y / H, l.size / body, l.cells, +!!l.bold, +!!l.italic, +!!l.mono, +!!l.math, +sup.some(m => m.s === 0), sup.length, +l.marks.some(m => m.t === 'b' && m.s === 0), colOf(l), +!!l.full, +!!l.margin,
        n, letters / n, count(t, /\p{Nd}/gu) / n, count(t, /\p{Lu}/gu) / Math.max(1, letters), count(t, /[.,;:()[\]]/g) / n, count(t, /\S+/g), (l.x - left) / body, (right - l.x2) / body, often.get(key(l) + '|' + Math.round(l.y / 20))];
      SIGNS.forEach((re, i) => f.push(COUNTED.has(i) ? count(t, re) : +re.test(t)));
      const seen = new Array(MARKS).fill(0), room = Math.max(1, (l.x2 - l.x) * l.size);
      for (const [k, s, x, y, x2, y2] of p.marks || []) { const over = Math.max(0, Math.min(x2, l.x2) - Math.max(x, l.x)) * Math.max(0, Math.min(y2, l.y + l.size * 0.2) - Math.max(y, l.y - l.size * 0.8)) / room; if (over * s > seen[k]) seen[k] = over * s; }
      let drawn = 0; for (const r of art) if (l.x >= r.x - 3 && l.x2 <= r.x2 + 3 && l.y > r.y && l.y - l.size * 0.5 < r.y2) drawn = Math.max(drawn, (r.x2 - r.x) * (r.y2 - r.y) / (W * H));
      const plain = t.trim().toLowerCase().replace(/^[.: ]+|[.: ]+$/g, '');
      if (/^(\d+\.?\s*)?(references|bibliography|literature cited|works cited)$/.test(plain)) inRefs = 1;
      if (/^(\d+\.?\s*)?introduction\b/.test(plain)) sinceIntro = 1; if (plain.startsWith('abstract')) sinceAbstract = 1;
      inRefs += +(inRefs > 0); sinceIntro += +(sinceIntro > 0); sinceAbstract += +(sinceAbstract > 0);
      f.push(...seen, drawn, Math.min(no + 1, 4), pages.length - no - 1, (no + 1) / pages.length, Math.min(inRefs, 50), Math.min(sinceAbstract, 80), Math.min(sinceIntro, 80), +(W > H - 1), +!!p.gutter);
      order.push(l); rows.push(f);
    }
  });
  const N = order.length, X = new Float32Array(N * WIDTH);
  const gap = (i, j) => { const a = order[i], b = order[j]; return !b || a.page !== b.page ? [99, 0, 9] : [(a.col ?? -1) === (b.col ?? -1) ? (b.y - a.y) / body : 50, a.size / b.size, (b.x - a.x) / body]; };
  for (let i = 0; i < N; i++) {
    let k = i * WIDTH; X.set(rows[i], k); k += OWN; X.set([...gap(i, i - 1), ...gap(i, i + 1)], k); k += GAPS;
    for (const s of NEAR) { const r = rows[i + s]; for (let c = 0; c < taken(s); c++) X[k++] = r ? r[KEEP[c]] : -1; }
  }
  return { order, X };
}

// The file: numbers of trees and kinds, the steps each measure is compared with, then per tree its splits and its leaves.
export function readModel(buffer) {
  const v = new DataView(buffer); let o = 0; const u8 = () => v.getUint8(o++), u16 = () => (o += 2, v.getUint16(o - 2, true)), f32 = () => (o += 4, v.getFloat32(o - 4, true));
  if (u16() !== 0x504c) throw new Error('not a line model'); if (u16() !== WIDTH) throw new Error('the line model does not fit this version');
  const kinds = u8(), count = u16(), scale = f32(), takeOut = f32(), bringBack = f32(), steps = [];
  for (let i = 0; i < WIDTH; i++) { const n = u8(); steps.push(Float32Array.from({ length: n }, f32)); }
  const trees = []; for (let t = 0; t < count; t++) {
    const n = u8(), at = new Uint16Array(n), than = new Float32Array(n), left = new Int16Array(n), right = new Int16Array(n), leaf = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) { at[i] = u16(); than[i] = steps[at[i]][u8()]; left[i] = v.getInt8(o++); right[i] = v.getInt8(o++); }
    for (let i = 0; i <= n; i++) { leaf[i] = v.getInt16(o, true) * scale; o += 2; } trees.push({ n, at, than, left, right, leaf });
  }
  return { kinds, trees, takeOut, bringBack };
}
export function weigh({ kinds, trees }, X, n) {
  const out = new Float32Array(n * kinds);
  for (let i = 0; i < n; i++) {
    const row = i * WIDTH, z = i * kinds;
    for (let t = 0; t < trees.length; t++) { const { n: splits, at, than, left, right, leaf } = trees[t]; let k = splits ? 0 : -1; while (k >= 0) k = X[row + at[k]] <= than[k] ? left[k] : right[k]; out[z + t % kinds] += leaf[~k]; }
    let top = -Infinity, sum = 0; for (let c = 0; c < kinds; c++) top = Math.max(top, out[z + c]);
    for (let c = 0; c < kinds; c++) sum += out[z + c] = Math.exp(out[z + c] - top); for (let c = 0; c < kinds; c++) out[z + c] /= sum;
  }
  return out;
}

// For every line: `sure`, how likely it is running text (its neighbours in the same print count too), and `like`, the most likely kind.
export function judge(model, lines, pages, body) {
  const { order, X } = measure(lines, pages, body), P = weigh(model, X, order.length), K = model.kinds, text = order.map((_, i) => P[i * K] + P[i * K + 1] + P[i * K + 2]);
  const beside = (a, b) => a && b && a.page === b.page && (a.col ?? -1) === (b.col ?? -1) && Math.abs(a.size - b.size) < 0.4 && Math.abs(a.y - b.y) < Math.max(a.size, b.size) * 1.8;
  order.forEach((l, i) => {
    let sum = text[i] * 2, n = 2; for (const j of [i - 1, i + 1]) if (beside(l, order[j])) { sum += text[j]; n++; }
    let best = 0; for (let c = 1; c < K; c++) if (P[i * K + c] > P[i * K + best]) best = c; l.sure = sum / n; l.like = KINDS[best];
  });
}

let loaded = null; // once for each start of the app
export const lineModel = (url = new URL('./layout/lines-1.bin', import.meta.url)) => loaded ||= fetch(url).then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).then(readModel).catch(e => { console.warn('line pass:', e?.message); loaded = null; return null; });
