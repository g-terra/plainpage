// A loop drawn around words with the pen. Pure functions, tested in Node. A point is [x, y].
const boxOf = pts => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; };
// Is this stroke a loop? It ends near where it began and has room inside. Going back and forth over one line has no room,
// and a stroke from one line down to another does not come back. `line` is the height of a line of text.
export function isLoop(pts, line) {
  const [x, y, x2, y2] = boxOf(pts), w = x2 - x, h = y2 - y; if (h < line * 0.6 || w < line * 0.6) return false;
  let long = 0, area = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; if (i < pts.length - 1) long += Math.hypot(q[0] - p[0], q[1] - p[1]); area += p[0] * q[1] - q[0] * p[1]; });
  const a = pts[0], z = pts.at(-1); return Math.hypot(z[0] - a[0], z[1] - a[1]) <= long * 0.2 && Math.abs(area) / 2 >= w * h * 0.45;
}
// Counts how often the loop goes around the point, so a loop whose ends overlap has no hole there.
function inside(pts, x, y) {
  let n = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], side = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
    if (ay <= y) { if (by > y && side > 0) n++; } else if (by <= y && side < 0) n--;
  }
  return n !== 0;
}
// The stretches of text inside the loop. `words` are { block, s, e, x, x2, y, y2 } in reading order. A word is in when more than half
// of it is. Between two words that are in, the rest of their lines comes too, so that a round loop marks whole sentences;
// a line that the loop does not reach, as between two columns, stays out.
export function circled(words, pts) {
  const [bx, by, bx2, by2] = boxOf(pts); let line = 0, prev = null;
  const all = words.map(w => {
    if (prev && (w.block !== prev.block || w.x + 2 < prev.x2 || w.y > prev.y2 || w.y2 < prev.y)) line++; prev = w;
    const y = (w.y + w.y2) / 2, near = w.x2 > bx && w.x < bx2 && y > by && y < by2;
    return { ...w, line, on: near && [0.1, 0.3, 0.5, 0.7, 0.9].filter(t => inside(pts, w.x + (w.x2 - w.x) * t, y)).length > 2 };
  });
  const reached = new Set(all.filter(w => w.on).map(w => w.line)), out = []; let last = -1;
  all.forEach((w, i) => {
    if (!w.on) return; const joined = last >= 0 && all.slice(last + 1, i).every(g => reached.has(g.line));
    for (const g of joined ? all.slice(last + 1, i + 1) : [w]) { const r = out.at(-1); if (joined && r.block === g.block) r.e = Math.max(r.e, g.e); else out.push({ block: g.block, s: g.s, e: g.e }); }
    last = i;
  });
  return out;
}
