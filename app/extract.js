// Where pictures and drawings sit on the page. Operator numbers are fixed by pdf.js (OPS): save 10, restore 11, transform 12,
// clip 29 30, text 31 to 44, form begin/end 74/75, images 83 85 86 88, constructPath 91.
const IMAGES = new Set([83, 85, 86, 88]);
const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const overlap = (a, b) => ({ x: Math.max(a.x, b.x), x2: Math.min(a.x2, b.x2), y: Math.max(a.y, b.y), y2: Math.min(a.y2, b.y2) });
// Walk through the drawing commands of a page. `art` is every picture and drawing, cut to the part that shows. `runs` is every
// piece of text with `shown`: false when a window (a form's edge or a clipping path) cuts it away, as in a figure cropped by its author.
export function drawn(ops, vp) {
  const whole = { x: 0, y: 0, x2: vp.width, y2: vp.height }, art = [], runs = [];
  let g = { m: [1, 0, 0, 1, 0, 0], clip: whole, lead: 0, font: 0, chars: 0, words: 0, wide: 1 }, path = null, tm = null, line = null; const stack = [];
  const push = () => stack.push({ ...g }), pop = () => { g = stack.pop() || g; };
  const place = (x, y) => vp.convertToViewportPoint(g.m[0] * x + g.m[2] * y + g.m[4], g.m[1] * x + g.m[3] * y + g.m[5]);
  const rect = (x1, y1, x2, y2) => { const pts = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]].map(q => place(...q)), xs = pts.map(q => q[0]), ys = pts.map(q => q[1]); return { x: Math.min(...xs), x2: Math.max(...xs), y: Math.min(...ys), y2: Math.max(...ys) }; };
  const add = (r, image) => {
    const b = { ...overlap(r, g.clip), image };
    if ([b.x, b.x2, b.y, b.y2].every(Number.isFinite) && b.x2 >= b.x && b.y2 >= b.y && (b.x2 - b.x) * (b.y2 - b.y) < vp.width * vp.height * 0.8) art.push(b);
  };
  const next = (x, y) => { line = times(line || [1, 0, 0, 1, 0, 0], [1, 0, 0, 1, x, y]); tm = line; };
  const show = glyphs => {
    if (!tm || !Array.isArray(glyphs)) return;
    let w = 0; for (const c of glyphs) w += typeof c === 'number' ? -c * g.font / 1000 : (c?.width || 0) * g.font / 1000 + g.chars + (c?.isSpace ? g.words : 0);
    const end = times(tm, [1, 0, 0, 1, w * g.wide, 0]), a = place(tm[4], tm[5]), b = place(end[4], end[5]), c = g.clip; tm = end;
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; // the middle decides, so a letter touching the edge still counts
    runs.push({ a, b, shown: x > c.x - 1 && x < c.x2 + 1 && y > c.y - 1 && y < c.y2 + 4 });
  };
  ops.fnArray.forEach((f, i) => {
    const a = ops.argsArray[i];
    if (f === 10) push(); else if (f === 11) pop(); else if (f === 12) g.m = times(g.m, a);
    else if (f === 74) { push(); if (a?.[0]) g.m = times(g.m, a[0]); if (a?.[1]) g.clip = overlap(g.clip, rect(...a[1])); } else if (f === 75) pop();
    else if (IMAGES.has(f)) add(rect(0, 0, 1, 1), true);
    else if (f === 91) { path = a?.[2]?.length === 4 ? rect(...a[2]) : null; if (path) add(path, false); }
    else if ((f === 29 || f === 30) && path) g.clip = overlap(g.clip, path);
    else if (f === 31) tm = line = [1, 0, 0, 1, 0, 0];
    else if (f === 33) g.chars = a[0]; else if (f === 34) g.words = a[0]; else if (f === 35) g.wide = a[0] / 100; else if (f === 36) g.lead = a[0]; else if (f === 37) g.font = a[1];
    else if (f === 40) next(a[0], a[1]); else if (f === 41) { g.lead = a[1]; next(a[0], a[1]); } else if (f === 42) tm = line = [...(a.length === 1 ? a[0] : a)]; else if (f === 43) next(0, g.lead);
    else if (f === 44) show(a[0]);
  });
  return { art, runs };
}

// pdf.js page -> plain {width,height,items}. y is measured from the top of the page to the baseline.
// Text that runs up or down the page is a margin stamp, unless most of the page does: then a wide table was printed sideways,
// and the page is read turned. `turn` says by how much.
export async function extractPage(page) {
  let vp = page.getViewport({ scale: 1 }), turn = 0;
  const [content, ops, notes] = await Promise.all([page.getTextContent(), page.getOperatorList(), page.getAnnotations().catch(() => [])]);
  const way = it => { const [x, y] = times([...vp.transform.slice(0, 4), 0, 0], it.transform); return Math.abs(y) <= Math.abs(x) * 0.1 ? 'level' : Math.abs(x) <= Math.abs(y) * 0.1 ? (y < 0 ? 'up' : 'down') : 'slant'; };
  const n = { level: 0, up: 0, down: 0, slant: 0 }; for (const it of content.items) if (it.str?.trim() && it.transform) n[way(it)] += it.str.length;
  if (Math.max(n.up, n.down) > Math.max(150, n.level * 1.5)) { turn = n.up > n.down ? 90 : 270; vp = page.getViewport({ scale: 1, rotation: (vp.rotation + turn) % 360 }); }
  const { art, runs } = drawn(ops, vp), cut = runs.filter(r => !r.shown), seen = runs.filter(r => r.shown);
  const covers = (r, x, y) => Math.abs(r.a[1] - y) < 0.6 && x >= Math.min(r.a[0], r.b[0]) - 0.6 && x < Math.max(r.a[0], r.b[0]) - 0.1;
  // Links that jump inside the document mark real citations.
  const jumps = notes.filter(a => a.subtype === 'Link' && a.dest && a.rect).map(a => { const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]), [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]); return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]; });
  const names = {};
  const fontName = id => {
    if (!(id in names)) { try { names[id] = page.commonObjs.get(id)?.name || ''; } catch { names[id] = ''; } }
    return names[id];
  };
  const items = [];
  // Some PDFs store symbols with no readable code. Show a visible box, never drop them silently.
  const readable = s => s.replace(/[\uE000-\uF8FF\u0000-\u0008\u000B-\u001F\uFFFD]/g, '▯');
  for (const it of content.items) {
    if (!it.str || !it.str.trim() || way(it) !== 'level') continue;
    const [, , c, d, e, f] = it.transform;
    const [x, y] = vp.convertToViewportPoint(e, f);
    if (cut.some(r => covers(r, x, y)) && !seen.some(r => covers(r, x, y))) continue; // cut away by its author: not on the page
    const font = fontName(it.fontName), mid = x + it.width / 2;
    items.push({
      link: jumps.some(r => mid >= r[0] && mid <= r[2] && y - 2 >= r[1] - 1 && y - 2 <= r[3] + 1),
      str: readable(it.str), x, y, w: it.width, size: Math.hypot(c, d) || it.height,
      bold: /bold|black|heavy|semib|demi|CMBX/i.test(font), italic: /ital|obli|CMTI/i.test(font),
      mono: /mono|courier|consol|CMTT|menlo/i.test(font) || content.styles[it.fontName]?.fontFamily === 'monospace',
      math: /CMMI|CMSY|CMEX|MSAM|MSBM|math|MTExtra/i.test(font),
    });
  }
  return { width: vp.width, height: vp.height, items, art, ...(turn && { turn }) };
}
