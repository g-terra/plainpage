// The first page is built of blocks: a column of notes, the abstract, a box, the start of the text. No two journals place them
// alike, so they are found by the white around them. A white strip with text on both sides, for several lines, parts two blocks
// that stand beside each other. What stands over and under the strip is looked at again in the same way.

const median = a => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1] || 0; };

// Pieces of a line, parted where the white is wider than between words. A table or picture is one piece in all of its rows.
function bitsOf(p, again) {
  const marks = (p.parts || []).filter(q => (q.kind === 'table' || q.kind === 'picture') && q.score >= 0.5), rows = [], out = [];
  const inside = i => marks.find(q => i.x + i.w / 2 > q.x && i.x + i.w / 2 < q.x2 && i.y - i.size / 3 > q.y && i.y - i.size / 3 < q.y2);
  for (const i of p.items.filter(i => i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) { const r = rows.findLast((r, k) => k > rows.length - 5 && Math.abs(r.y - i.y) < 1.5); if (r) r.items.push(i); else rows.push({ y: i.y, items: [i] }); }
  for (const r of rows) {
    let b = null;
    for (const i of r.items.sort((a, b) => a.x - b.x)) {
      const m = inside(i);
      if (b && b.mark === m && !(again && b.items[0].block !== i.block) && (m || i.x - b.x2 < Math.max(4.5, Math.max(b.size, i.size) * 0.55))) { b.x2 = Math.max(b.x2, i.x + i.w); b.items.push(i); b.n += i.str.trim().length; if (i.size > b.size) b.size = i.size; }
      else out.push(b = { x: i.x, x2: i.x + i.w, y: r.y, size: i.size, items: [i], n: i.str.trim().length, mark: m });
      if (m) { b.x = Math.min(b.x, m.x); b.x2 = Math.max(b.x2, m.x2); }
    }
  }
  return out;
}

const rowsOf = bits => { const rows = []; for (const b of bits) { const r = rows.at(-1); if (r && Math.abs(r.y - b.y) < 2) r.bits.push(b); else rows.push({ y: b.y, bits: [b] }); } return rows; };
const width = (rows, side) => Math.max(...rows.map(r => Math.max(...r[side].map(b => b.x2)))) - Math.min(...rows.map(r => Math.min(...r[side].map(b => b.x))));

// The best strip among these pieces: { x, from, to } counts rows.
function strip(rows, page, usual) {
  const starts = new Map(); for (const r of rows) for (const b of r.bits) if (b.n > 3) { const k = Math.round(b.x); starts.set(k, (starts.get(k) || 0) + 1); }
  const all = [];
  for (const [k, n] of starts) {
    if (n + (starts.get(k + 1) || 0) + (starts.get(k - 1) || 0) < 3 && Math.abs(k - usual) > 14) continue;
    const x = k - 1.5, few = Math.abs(k - usual) < 14 ? 2 : 3; let run = []; // where the other pages have their columns, two lines are enough
    const done = to => {
      const both = run.map(r => ({ y: r.y, l: r.bits.filter(b => b.x < x), r: r.bits.filter(b => b.x >= x) })), L = both.filter(r => r.l.some(b => b.n > 3)), R = both.filter(r => r.r.some(b => b.n > 3));
      if (L.length < few || R.length < few) return;
      const y = Math.max(L[0].y, R[0].y) - 3, y2 = Math.min(L.at(-1).y, R.at(-1).y) + 3, l = L.filter(r => r.y > y && r.y < y2), r = R.filter(q => q.y > y && q.y < y2); if (l.length < few || r.length < few) return;
      const wl = width(l, 'l'), wr = width(r, 'r'); if (wl < page.width * 0.12 || wr < page.width * 0.12) return;
      const full = (q, side, w) => median(q.map(o => o[side].reduce((s, b) => s + b.x2 - b.x, 0))) / w, fl = full(l, 'l', wl), fr = full(r, 'r', wr);
      if (Math.max(fl, fr) < 0.7 || Math.min(fl, fr) < 0.3) return;
      all.push({ x, n: Math.min(l.length, r.length), from: to - run.length, to, L, R });
    };
    rows.forEach((r, i) => { if (r.bits.some(b => b.x < x && b.x2 > x - 4.5)) { done(i); run = []; } else run.push(r); }); done(rows.length);
  }
  const most = Math.max(0, ...all.map(a => a.n)), top = all.find(a => a.n === most); if (!top) return null;
  // Numbers that hang in front of a column leave a white strip behind them too. The first strip is the real one.
  const best = all.filter(a => a.n >= most * 0.85 && top.x - a.x < 40 && a.x <= top.x).sort((a, b) => a.x - b.x)[0];
  // The numbers of the addresses stand higher than their lines, with no line of their own to tell where they begin. They go with the lines behind them.
  const marks = rows.slice(best.from, best.to).flatMap(r => r.bits).filter(b => b.x < best.x && best.x - b.x2 < 20 && b.items.every(i => /^[\s\d*†‡§¶,]{1,3}$/.test(i.str))), wall = Math.min(...marks.map(b => b.x));
  if (marks.length > 1 && !rows.slice(best.from, best.to).some(r => r.bits.some(b => b.x < best.x && !marks.includes(b) && b.x2 > wall - 4.5))) best.x = wall - 1.5;
  // A line on one side alone, with white between it and its column, belongs to what follows or to what goes before.
  const alone = i => !(best.L.some(r => r.y === rows[i].y) && best.R.some(r => r.y === rows[i].y)), gap = i => rows[i + 1].y - rows[i].y > Math.max(...rows[i].bits.concat(rows[i + 1].bits).map(b => b.size)) * 1.75;
  const beginL = Math.max(best.L[0].y, best.R[0].y);
  // The next pair of columns can keep the strip white in its first lines. Those begin somewhere else.
  const edge = median(best.R.map(r => r.r[0].x));
  const other = i => { const q = rows[i].bits.filter(b => b.x >= best.x); return q.length && q[0].x > edge + page.width * 0.06 && q.at(-1).x2 - q[0].x > page.width * 0.2; };
  let low = -1; for (let i = best.to - 1; i > best.from; i--) if (other(i)) low = i; else if (rows[i].bits.some(b => b.x >= best.x && b.n > 3)) break;
  if (low > 0) { best.to = low; }
  const last = side => side.findLast(r => r.y < rows[best.to - 1].y + 1)?.y ?? 0, endL = Math.min(last(best.L), last(best.R));
  for (let i = best.to - 1; i > best.from && rows[i].y > endL + 3 && alone(i); i--) if (gap(i - 1)) { best.to = i; }
  for (let i = best.from; i < best.to - 1 && rows[i].y < beginL - 3 && alone(i); i++) if (gap(i)) best.from = i + 1;
  return best;
}

function part(bits, page, depth = 0) {
  if (!bits.length) return [];
  const rows = rowsOf(bits), s = depth < 9 && rows.length > 2 ? strip(rows, page, page.usual) : null; if (!s) return [bits];
  // A list of abbreviations: the short forms at the left, what they mean at the right. It is read row by row, also when
  // it stands in two text columns.
  const inRun = rows.slice(s.from, s.to), from = Math.max(...inRun.flatMap(r => r.bits.filter(b => b.x < s.x)).map(b => b.x).filter((x, i, all) => all.filter(o => Math.abs(o - x) < 2).length > 3));
  if (from > 0) {
    const said = b => b.items.map(i => i.str).join('').trim(), short = inRun.flatMap(r => r.bits.filter(b => b.x > from - 2 && b.x < s.x)), means = inRun.filter(r => r.bits.some(b => b.x >= s.x)).map(r => r.y);
    const listed = short.filter(b => b.n < 16 && /\p{Lu}[^\s]*[\p{Lu}\d]/u.test(said(b)) && !/[.;:]$/.test(said(b))).length > short.length * 0.75 && short.filter(b => means.some(y => Math.abs(y - b.y) < 2)).length > short.length * 0.85;
    const left = inRun.flatMap(r => r.bits.filter(b => b.x < from - 2));
    if (listed && !left.some(b => b.n > 3)) return [bits];
    if (listed && !left.some(b => b.x2 > from)) return [rows.slice(0, s.from).flatMap(r => r.bits), left, inRun.flatMap(r => r.bits.filter(b => b.x >= from - 2)), rows.slice(s.to).flatMap(r => r.bits)].flatMap(q => part(q, page, depth + 1));
  }
  // Two pairs of columns can stand over each other with the same strip: an abstract in two columns, and then the text in other type.
  const pair = rows.slice(s.from, s.to), size = (q, left) => median(q.flatMap(r => r.bits).filter(b => b.x < s.x === left && b.n > 12).slice(...(q.up ? [-5] : [0, 5])).map(b => b.size));
  for (let i = 3; i < pair.length - 2; i++) {
    if (pair[i].y - pair[i - 1].y < Math.max(...pair[i].bits.map(b => b.size)) * 1.5) continue;
    const up = Object.assign(pair.slice(0, i), { up: true }), down = pair.slice(i), of = left => [size(up, left), size(down, left)];
    const low = pair[i - 1].y, next = pair[i].y - Math.max(...pair[i].bits.map(b => b.size)), l = Math.min(...pair.flatMap(r => r.bits.map(b => b.x))), boxed = (page.art || []).some(a => !a.image && a.y2 > low - 2 && a.y2 < next + 3 && a.x < l + 12 && a.x2 > s.x + page.width * 0.2);
    // The text over the white goes from the left column to the right one in mid-sentence, and a heading follows on the left.
    const say = (q, left) => q.flatMap(r => r.bits).filter(b => b.x < s.x === left), txt = b => b ? b.items.map(i => i.str).join('').trim() : '', head = say(down, true)[0];
    const flows = pair[i].y - low > Math.max(...pair[i].bits.map(b => b.size)) * 1.9 && head && head.n < 50 && (head.items.every(i => i.bold) || head.size > size(down, true) * 1.08) && !/[.!?:]$/.test(txt(say(up, true).at(-1))) && /^[\p{Ll}(\d]/u.test(txt(say(up, false)[0]));
    if (boxed || flows || [true, false].every(left => { const [a, b] = of(left); return a && b && Math.abs(a - b) > 0.45; })) return [rows.slice(0, s.from + i), rows.slice(s.from + i)].flatMap(q => part(q.flatMap(r => r.bits), page, depth + 1));
  }
  const run = pair.flatMap(r => r.bits);
  return [rows.slice(0, s.from).flatMap(r => r.bits), run.filter(b => b.x < s.x), run.filter(b => b.x >= s.x), rows.slice(s.to).flatMap(r => r.bits)].flatMap(q => part(q, page, depth + 1));
}

// An abstract at the left, narrow text at its right, and wider columns below. When the narrow text starts in the middle of a
// sentence that the left column below leaves open, the article begins below and goes on at the top right.
function goesOn(found) {
  const say = q => q.map(b => b.items.map(i => i.str).join('')).join(' ').trim(), box = q => ({ x: Math.min(...q.map(b => b.x)), x2: Math.max(...q.map(b => b.x2)), y: Math.min(...q.map(b => b.y)), y2: Math.max(...q.map(b => b.y)) });
  for (let k = 0; k + 3 < found.length; k++) {
    const [A, B, C, D] = found.slice(k, k + 4).map(box); if (!(B.x > A.x2 && C.x < A.x + 20 && C.y > A.y2 && C.y > B.y2 - 30 && D.x > C.x2 - 2 && D.y > B.y2 && D.x < B.x - 20 && Math.abs(D.x2 - B.x2) < 25)) continue;
    // Addresses and a licence in small print can stand under the left column. The sentence is over them.
    const usual = median(found[k + 3].map(b => b.size)), lines = q => rowsOf([...q].sort((a, b) => a.y - b.y)).map(r => ({ size: Math.max(...r.bits.map(b => b.size)), text: say(r.bits.filter(b => Math.abs(b.size - usual) < 0.5).sort((a, b) => a.x - b.x)) }));
    const left = lines(found[k + 2]), foot = left.findIndex(r => r.size < usual - 0.5), over = foot < 0 ? left : left.slice(0, foot);
    const end = rowsOf([...found[k]].sort((a, b) => a.y - b.y)).at(-1), closed = /[.!?][\])\d,–-]*$/.test(say([...end.bits].sort((a, b) => a.x - b.x))); // an open abstract goes on at its right, in the same type
    if ((closed || Math.abs(median(found[k].map(b => b.size)) - usual) > 0.4) && /^[\p{Ll}(\d]/u.test(lines(found[k + 1])[0].text) && over.length > 2 && !/[.!?:][\])\d,–-]*$/.test(over.at(-1).text)) { found.splice(k + 1, 2, found[k + 2], found[k + 1]); return; }
  }
}

// The blocks of a page in the order of reading. Every piece of text is told the number of its block.
// With numbers from an earlier look, each of those blocks is only parted further.
export function blocksOf(p, again) {
  const bits = bitsOf(p, again), found = again ? [...new Set(bits.map(b => b.items[0].block ?? 0))].sort((a, b) => a - b).flatMap(n => part(bits.filter(b => (b.items[0].block ?? 0) === n), p)) : part(bits, p), of = new Map(); goesOn(found); found.forEach((q, n) => { for (const b of q) for (const i of b.items) of.set(i, n); });
  return { of, count: found.length };
}
