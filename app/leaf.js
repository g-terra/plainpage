// The original page: where each character of the rebuilt text is printed. Marks are kept as places in the text, so the
// same highlight can be drawn in both views. Pure functions, tested in Node.
const wide = c => /[iljtfrI.,;:'’|!()[\]]/.test(c) ? 0.5 : /[mwMW@%—]/.test(c) ? 1.5 : /\p{Lu}/u.test(c) ? 1.25 : 1;

// pdf.js text content -> pieces with a baseline, in page units from the top left.
export function itemsOf(content, vp) {
  // Level as shown: a page may be stored on its side and turned by the PDF itself.
  const t = vp.transform || [1, 0, 0, -1], level = ([a, b]) => Math.abs(t[1] * a + t[3] * b) <= Math.abs(t[0] * a + t[2] * b) * 0.1;
  return content.items.filter(i => i.str?.trim() && level(i.transform)).map(i => {
    const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5]); return { str: i.str, x, y, w: i.width, size: Math.hypot(i.transform[2], i.transform[3]) || i.height };
  });
}
// The printed characters inside the boxes of one block on one page, in reading order. Letters share the width of their
// piece by how wide they usually are, which is close enough to point at a word.
export function printed(items, boxes, page) {
  const out = [], used = new Set(); let line = 0;
  for (const b of boxes) {
    const mine = items.filter(i => !used.has(i) && i.y > b.y && i.y < b.y2 + 1 && i.x + i.w / 2 > b.x - 2 && i.x + i.w / 2 < b.x2 + 2).sort((p, q) => p.y - q.y), rows = [];
    for (const i of mine) { used.add(i); const r = rows.at(-1); if (r && i.y - r.y < Math.max(i.size, r.size) * 0.5) { r.list.push(i); r.y = i.y; r.size = Math.max(r.size, i.size); } else rows.push({ list: [i], y: i.y, size: i.size }); }
    for (const r of rows) {
      const main = r.list.reduce((a, i) => i.size * i.w > a.size * a.w ? i : a), id = `${page}:${line++}`, y = main.y - main.size * 0.85, y2 = main.y + main.size * 0.27;
      for (const i of r.list.sort((p, q) => p.x - q.x)) {
        const all = [...i.str], sum = all.reduce((n, c) => n + (c === ' ' ? 0.6 : wide(c)), 0) || 1; let x = i.x;
        for (const c of all) { const x2 = x + (c === ' ' ? 0.6 : wide(c)) / sum * i.w; if (c.trim()) for (const k of c.normalize('NFKC').replace(/\s/g, '')) out.push({ c: k, x, x2, y, y2, page, line: id }); x = x2; }
      }
    }
  }
  return out;
}
// Match the text with the printed characters. They differ only a little: hyphens at line ends, rejoined words.
export function place(text, chars) {
  const out = Array(text.length), at = [...text.matchAll(/\S/g)].map(m => m.index), key = c => c.normalize('NFKC')[0];
  const same = (i, j) => i < at.length && j < chars.length && key(text[at[i]]) === chars[j].c;
  const run = (i, j) => { for (let k = 0; k < 4; k++) { if (i + k >= at.length || j + k >= chars.length) return k > 0; if (!same(i + k, j + k)) return false; } return true; };
  // Several short blocks may share one box, as with addresses under the authors: start where this one begins.
  let i = 0, j = 0; if (!run(0, 0)) for (let k = 1; k < chars.length; k++) { let n = 0; while (n < 12 && same(n, k + n)) n++; if (n && (n === 12 || n === at.length)) { j = k; break; } }
  while (i < at.length && j < chars.length) {
    if (same(i, j)) { out[at[i++]] = chars[j++]; continue; }
    let hit = null; for (let n = 1; n <= 80 && !hit; n++) for (let di = 0; di <= n; di++) if (run(i + di, j + n - di)) { hit = [di, n - di]; break; }
    if (hit) { i += hit[0]; j += hit[1]; } else { i++; j++; }
  }
  return out;
}
// One rectangle for each printed line that a stretch of text touches on this page.
export function rectsOf(places, s, e, page) {
  const rows = new Map();
  for (let i = s; i < e; i++) { const c = places[i]; if (!c || c.page !== page) continue; const r = rows.get(c.line); if (r) { r.x = Math.min(r.x, c.x); r.x2 = Math.max(r.x2, c.x2); } else rows.set(c.line, { x: c.x, x2: c.x2, y: c.y, y2: c.y2 }); }
  return [...rows.values()];
}
// The place in the text nearest to a point on the page, or null when nothing is printed near it.
export function nearest(list, page, x, y, dx, dy) {
  let best = null, least = Infinity;
  for (const [block, places] of list) for (let i = 0; i < places.length; i++) {
    const c = places[i]; if (!c || c.page !== page) continue;
    const ax = Math.max(c.x - x, 0, x - c.x2), ay = Math.max(c.y - y, 0, y - c.y2); if (ax > dx || ay > dy) continue;
    const d = ax + ay * 3; if (d < least) { least = d; best = { block, on: i, at: x > (c.x + c.x2) / 2 ? i + 1 : i }; if (!d) return best; }
  }
  return best;
}
// Keep a window of size `room` inside the stretch from a to z; a smaller stretch starts at its beginning.
export const within = (v, a, z, room) => Math.max(a, Math.min(v, z - room));
// Steps down a page that is shown at full width: each step repeats a line or so of the one before.
export function stepsOf(height, room, repeat) {
  if (height <= room + 1) return [0];
  const n = Math.ceil((height - repeat) / (room - repeat)); return Array.from({ length: n }, (_, i) => Math.round(i * (height - room) / (n - 1)));
}
