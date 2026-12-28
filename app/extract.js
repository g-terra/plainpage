import { meant, capital, joinAccents } from './letters.js';
// Where pictures and drawings sit on the page. Operator numbers are fixed by pdf.js (OPS): save 10, restore 11, transform 12,
// clip 29 30, text 31 to 44, form begin/end 74/75, group begin/end 76/77, images 83 85 86 88, constructPath 91, fill 22 to 27, colour of the fill 59.
const IMAGES = new Set([83, 85, 86, 88]), FILLS = new Set([22, 23, 24, 25, 26, 27]);
const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const overlap = (a, b) => ({ x: Math.max(a.x, b.x), x2: Math.min(a.x2, b.x2), y: Math.max(a.y, b.y), y2: Math.min(a.y2, b.y2) });
// Walk through the drawing commands of a page. `art` is every picture and drawing, cut to the part that shows. `runs` is every
// piece of text with `shown`: false when a window (a form's edge or a clipping path) cuts it away, as in a figure cropped by its author.
export function drawn(ops, vp) {
  const whole = { x: 0, y: 0, x2: vp.width, y2: vp.height }, art = [], runs = [], words = []; let over = null;
  let g = { m: [1, 0, 0, 1, 0, 0], clip: whole, dark: true, lead: 0, font: 0, chars: 0, words: 0, wide: 1 }, path = null, tm = null, line = null; const stack = [];
  const push = () => stack.push({ ...g }), pop = () => { g = stack.pop() || g; };
  const place = (x, y) => vp.convertToViewportPoint(g.m[0] * x + g.m[2] * y + g.m[4], g.m[1] * x + g.m[3] * y + g.m[5]);
  const rect = (x1, y1, x2, y2) => { const pts = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]].map(q => place(...q)), xs = pts.map(q => q[0]), ys = pts.map(q => q[1]); return { x: Math.min(...xs), x2: Math.max(...xs), y: Math.min(...ys), y2: Math.max(...ys) }; };
  const add = (r, image, ink) => {
    const b = { ...overlap(r, g.clip), image, ...(ink && { ink }) };
    if ([b.x, b.x2, b.y, b.y2].every(Number.isFinite) && b.x2 >= b.x && b.y2 >= b.y) { if ((b.x2 - b.x) * (b.y2 - b.y) < vp.width * vp.height * 0.8) art.push(b); else if (image) over = b; }
  };
  const next = (x, y) => { line = times(line || [1, 0, 0, 1, 0, 0], [1, 0, 0, 1, x, y]); tm = line; };
  const show = glyphs => {
    if (!tm || !Array.isArray(glyphs)) return;
    let w = 0; for (const c of glyphs) w += typeof c === 'number' ? -c * g.font / 1000 : (c?.width || 0) * g.font / 1000 + g.chars + (c?.isSpace ? g.words : 0);
    let at = 0, from = 0, str = ''; const put = () => { if (str) { const p = times(tm, [1, 0, 0, 1, from * g.wide, 0]), q = times(tm, [1, 0, 0, 1, at * g.wide, 0]), a = place(p[4], p[5]), b = place(q[4], q[5]); words.push({ x: a[0], x2: b[0], y: a[1], str }); } str = ''; };
    for (const c of glyphs) {
      const move = typeof c === 'number' ? -c * g.font / 1000 : (c?.width || 0) * g.font / 1000 + g.chars + (c?.isSpace ? g.words : 0);
      if (typeof c === 'number' ? move > g.font * 0.1 : c?.isSpace) { put(); at += move; from = at; } else { if (typeof c !== 'number') { if (!str) from = at; str += c?.unicode || ''; } at += move; }
    }
    put();
    const end = times(tm, [1, 0, 0, 1, w * g.wide, 0]), a = place(tm[4], tm[5]), b = place(end[4], end[5]), c = g.clip; tm = end;
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; // the middle decides, so a letter touching the edge still counts
    runs.push({ a, b, shown: x > c.x - 1 && x < c.x2 + 1 && y > c.y - 1 && y < c.y2 + 4 });
  };
  ops.fnArray.forEach((f, i) => {
    const a = ops.argsArray[i];
    if (f === 10) push(); else if (f === 11) pop(); else if (f === 12) g.m = times(g.m, a);
    else if (f === 74) { push(); if (a?.[0]) g.m = times(g.m, a[0]); if (a?.[1]) g.clip = overlap(g.clip, rect(...a[1])); } else if (f === 75) pop();
    else if (f === 76) { push(); if (a?.[0]?.bbox) { const m = g.m; if (a[0].matrix) g.m = times(m, a[0].matrix); g.clip = overlap(g.clip, rect(...a[0].bbox)); g.m = m; } } else if (f === 77) pop();
    else if (IMAGES.has(f)) add(rect(0, 0, 1, 1), true);
    else if (f === 91) { path = a?.[2]?.length === 4 ? rect(...a[2]) : null; if (path) add(path, false, g.dark && FILLS.has(ops.fnArray[i + 1])); }
    else if (f === 59) g.dark = a.length > 2 ? Math.max(a[0], a[1], a[2]) < 70 : [1, 3, 5].every(k => parseInt(String(a[0]).slice(k, k + 2), 16) < 70);
    else if ((f === 29 || f === 30) && path) g.clip = overlap(g.clip, path);
    else if (f === 31) tm = line = [1, 0, 0, 1, 0, 0];
    else if (f === 33) g.chars = a[0]; else if (f === 34) g.words = a[0]; else if (f === 35) g.wide = a[0] / 100; else if (f === 36) g.lead = a[0]; else if (f === 37) g.font = a[1];
    else if (f === 40) next(a[0], a[1]); else if (f === 41) { g.lead = a[1]; next(a[0], a[1]); } else if (f === 42) tm = line = [...(a.length === 1 ? a[0] : a)]; else if (f === 43) next(0, g.lead);
    else if (f === 44) show(a[0]);
  });
  return { art, runs, over, words };
}

// A formula in a sentence can be stored as pieces that lie in each other's gaps: "( )" and "r" for "(r)". `words` says where each part of
// such a piece really stands, so that the parts can be read from left to right.
export function unfold(items, words) {
  const level = (i, j) => Math.abs(i.y - j.y) < Math.max(i.size, j.size) * 0.45, crossed = i => items.some(j => j !== i && level(i, j) && Math.min(i.x + i.w, j.x + j.w) - Math.max(i.x, j.x) > Math.min(i.size, j.w) * 0.3);
  return items.flatMap(i => {
    if (!/\S\s+\S/.test(i.str) || i.w > i.size * 12 || !crossed(i)) return [i];
    const parts = i.str.trim().split(/\s+/), found = []; let from = i.x - 0.6;
    for (const str of parts) { const w = words.filter(w => w.str === str && Math.abs(w.y - i.y) < 0.6 && w.x >= from && w.x2 < i.x + i.w + 1).sort((a, b) => a.x - b.x)[0]; if (!w) return [i]; found.push({ ...i, str, x: w.x, w: w.x2 - w.x }); from = w.x2 - 0.3; }
    return found;
  });
}

// Some publishers draw the signs of a formula inside a sentence as small shapes, with no letter behind them: "where 𝒩 is the constant".
// Such a shape, as black as the text, fills a gap between two words of a line. It becomes a piece of text of its own, "▯", that knows
// its place on the page (`sign`), so that the app can show the sign itself. Coloured shapes are badges, such as the one of ORCID.
export function drawnSigns(items, art) {
  const small = art.filter(a => a.ink && a.x2 - a.x > 1 && a.x2 - a.x < 90 && a.y2 - a.y < 24); if (!small.length || small.length > 600) return items;
  const words = items.filter(i => i.str.trim()), found = [];
  for (const a of small.sort((a, b) => a.x - b.x)) {
    const mid = (a.y + a.y2) / 2, row = words.filter(i => mid < i.y + i.size * 0.15 && mid > i.y - i.size * 0.9 && a.y > i.y - i.size * 1.4 && a.y2 < i.y + i.size * 0.6); if (!row.some(i => /\p{L}{3}/u.test(i.str))) continue;
    const before = row.filter(i => i.x + i.w <= a.x + 1.5).sort((p, q) => q.x + q.w - p.x - p.w)[0], after = row.filter(i => i.x >= a.x2 - 1.5).sort((p, q) => p.x - q.x)[0];
    if (!before && !after || row.some(i => i.x + i.w > a.x + 1.5 && i.x < a.x2 - 1.5)) continue;
    const at = found.find(f => f.before === before && f.after === after); if (at) { at.x = Math.min(at.x, a.x); at.x2 = Math.max(at.x2, a.x2); at.y = Math.min(at.y, a.y); at.y2 = Math.max(at.y2, a.y2); } else found.push({ before, after, x: a.x, x2: a.x2, y: a.y, y2: a.y2 });
  }
  const signs = new Map(); // by the piece of text beside them
  for (const { before: b, after: c, ...at } of found) {
    const near = b && c ? b.size < c.size ? c : b : b || c, size = near.size, left = b ? b.x + b.w : c.x - size, right = c ? c.x : b.x + b.w + size;
    for (const a of art) if (a.x > left - 1.5 && a.x2 < right + 1.5 && a.y > at.y - size && a.y2 < at.y2 + size * 0.5 && a.y < at.y2 && a.y2 > at.y) { at.x = Math.min(at.x, a.x); at.x2 = Math.max(at.x2, a.x2); at.y = Math.min(at.y, a.y); at.y2 = Math.max(at.y2, a.y2); }
    if (at.y2 - at.y < size * 0.2 || at.x - left > size * 0.8 && c || right - at.x2 > size * 0.8 && b || !b && right - at.x2 > size * 0.2 || !c && at.x - left > size * 0.4) continue; // a shape further off at the start of a line is the dot of a list
    // The PDF gives only a rough outline of a shape: the picture is as high as the line.
    at.y = Math.min(at.y, near.y - size * 0.8); at.y2 = Math.max(at.y2, near.y + size * 0.25); at.x = Math.max(at.x, Math.min(left, at.x2 - 1)); at.x2 = Math.min(at.x2, Math.max(right, at.x + 1));
    signs.set(b || c, { after: !!b, sign: { ...near, str: '▯', x: at.x, w: at.x2 - at.x, link: false, bold: false, italic: false, sign: at } });
  }
  return signs.size ? items.flatMap(i => { const s = signs.get(i); return !s ? [i] : s.after ? [i, s.sign] : [s.sign, i]; }) : items;
}

// Such a formula has a frame of its own in the PDF. Then it is shown whole, as it was printed: "τ(r)", with roots, powers and fractions in
// their places. The text under it stays, for the search.
export function wholeFormulas(items, art) {
  const holds = (f, x, y) => x > f.x - 1 && x < f.x2 + 1 && y > f.y - 1 && y < f.y2 + 1, ink = art.filter(a => a.ink && a.x2 - a.x < 90 && a.y2 - a.y < 24); if (!ink.length || ink.length > 600) return items;
  const frames = art.filter(a => !a.ink && !a.image && a.x2 - a.x > 4 && a.x2 - a.x < 260 && a.y2 - a.y > 5 && a.y2 - a.y < 26 && ink.some(i => holds(a, i.x, i.y) && holds(a, i.x2, i.y2))).sort((a, b) => (b.x2 - b.x) * (b.y2 - b.y) - (a.x2 - a.x) * (a.y2 - a.y));
  let out = items;
  for (const f of frames) {
    const within = i => holds(f, i.x + i.w / 2, i.y - i.size * 0.3), inner = out.filter(within); if (!inner.length || inner.some(i => i.whole || /\p{Ll}{4}/u.test(i.str))) continue;
    const size = Math.max(...inner.map(i => i.size)), main = inner.filter(i => i.size > size * 0.9), row = out.filter(i => !inner.includes(i) && Math.abs(i.y - main[0].y) < size * 0.2), next = row.filter(i => i.x + i.w > f.x - size * 1.2 && i.x < f.x2 + size * 1.2);
    if (f.y2 - f.y > size * 2.4 || !next.length || !row.some(i => /\p{L}{3}/u.test(i.str))) continue;
    const at = { x: Math.max(f.x, ...row.filter(i => i.x < f.x).map(i => Math.min(i.x + i.w, f.x + 2))), x2: Math.min(f.x2 + 1, ...row.filter(i => i.x > f.x + 2).map(i => Math.max(i.x, f.x2 - 2))), y: Math.min(f.y, main[0].y - size * 0.8), y2: Math.max(f.y2, main[0].y + size * 0.25) };
    const parts = inner.slice().sort((a, b) => a.x - b.x), one = { ...next[0], str: parts.map(i => i.str.trim()).join(''), x: at.x, w: at.x2 - at.x, y: main[0].y, link: false, bold: false, italic: false, whole: true, sign: at }, first = out.findIndex(within);
    out = out.flatMap((i, k) => k === first ? [one] : inner.includes(i) ? [] : [i]);
  }
  return out;
}

// pdf.js page -> plain {width,height,items}. y is measured from the top of the page to the baseline.
// Text that runs up or down the page is a margin stamp, unless most of the page does: then a wide table was printed sideways,
// and the page is read turned. `turn` says by how much.
export async function extractPage(page) {
  let vp = page.getViewport({ scale: 1 }), turn = 0;
  const [content, ops, notes] = await Promise.all([page.getTextContent(), page.getOperatorList(), page.getAnnotations().catch(() => [])]);
  const { glyphs, swap } = glyphsOf(ops, page); mendLigatures(content.items, glyphs);
  for (const it of content.items) { const to = it.str && swap[it.fontName]; if (to) it.str = it.str.replace(/[^]/gu, c => to[c] ?? c); }
  const way = it => { const [x, y] = times([...vp.transform.slice(0, 4), 0, 0], it.transform); return Math.abs(y) <= Math.abs(x) * 0.1 ? 'level' : Math.abs(x) <= Math.abs(y) * 0.1 ? (y < 0 ? 'up' : 'down') : 'slant'; };
  const n = { level: 0, up: 0, down: 0, slant: 0 }; for (const it of content.items) if (it.str?.trim() && it.transform) n[way(it)] += it.str.length;
  if (Math.max(n.up, n.down) > Math.max(150, n.level * 1.5)) { turn = n.up > n.down ? 90 : 270; vp = page.getViewport({ scale: 1, rotation: (vp.rotation + turn) % 360 }); }
  const { art, runs, over, words } = drawn(ops, vp), cut = runs.filter(r => !r.shown), seen = runs.filter(r => r.shown);
  // How far off the nearest of these pieces of text is, up or down. A hidden line can lie almost on a line that shows.
  const off = (rs, x, y) => Math.min(Infinity, ...rs.filter(r => Math.abs(r.a[1] - y) < 0.6 && x >= Math.min(r.a[0], r.b[0]) - 0.6 && x < Math.max(r.a[0], r.b[0]) - 0.1).map(r => Math.abs(r.a[1] - y)));
  // Links that jump inside the document mark real citations.
  const jumps = notes.filter(a => a.subtype === 'Link' && a.dest && a.rect).map(a => { const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]), [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]); return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]; });
  const names = {};
  const fontName = id => {
    if (!(id in names)) { try { names[id] = page.commonObjs.get(id)?.name || ''; } catch { names[id] = ''; } }
    return names[id];
  };
  let items = [];
  // Some PDFs store symbols with no readable code. Show a visible box, never drop them silently.
  // Adobe's older fonts keep some digits in a private range, always in the same places.
  const digits = s => s.replace(/[\uF638-\uF641\uF643-\uF64C\uF730-\uF739]/g, c => { const n = c.charCodeAt(0); return n >= 0xF730 ? n - 0xF730 : n >= 0xF643 ? n - 0xF643 : n - 0xF638; }).replace(/\uF6DC/g, '1');
  const readable = s => digits(s).replace(/[\uE000-\uF8FF\u0000-\u0008\u000B-\u001F\u007F-\u009F\uFFFD]/g, '▯');
  let blank = false; // a space of its own before this piece of text, however narrow
  for (const it of content.items) {
    if (it.str && !it.str.trim()) blank = true;
    if (!it.str || !it.str.trim() || way(it) !== 'level') continue;
    const spaced = blank; blank = false;
    const [, , c, d, e, f] = it.transform;
    const [x, y] = vp.convertToViewportPoint(e, f);
    if (cut.length && off(cut, x, y) < off(seen, x, y) - 0.01) continue; // cut away by its author: not on the page
    const font = fontName(it.fontName), mid = x + it.width / 2;
    items.push({
      link: jumps.some(r => mid >= r[0] && mid <= r[2] && y - 2 >= r[1] - 1 && y - 2 <= r[3] + 1),
      ...(spaced && { spaced }), str: readable(it.str), x, y, w: it.width, size: Math.hypot(c, d) || it.height,
      bold: /bold|black|heavy|semib|demi|CMBX/i.test(font), italic: /ital|obli|CMTI/i.test(font),
      mono: /mono|courier|consol|CMTT|menlo/i.test(font) || content.styles[it.fontName]?.fontFamily === 'monospace',
      math: /MTMI|CMMI|CMSY|CMEX|MSAM|MSBM|math|MTExtra/i.test(font),
    });
  }
  items = wholeFormulas(drawnSigns(unfold(joinAccents(items), words), art), art);
  // A picture over the whole page is its background, or a scan. On a page with hardly a word it is what the page shows.
  if (over && items.reduce((n, i) => n + i.str.trim().length, 0) < 80) art.push(over);
  const aside = turn ? null : sideways(page, vp, content.items, n, way, readable);
  return { width: vp.width, height: vp.height, items, art, ...(turn && { turn }), ...(aside && { aside }) };
}

// A table printed sideways next to upright text: where it is, how to turn it, and its words line by line.
function sideways(page, vp, all, n, way, readable) {
  const dir = n.up > n.down ? 'up' : 'down'; if (n[dir] < 250) return null;
  const turn = dir === 'up' ? 90 : 270, turned = page.getViewport({ scale: 1, rotation: (vp.rotation + turn) % 360 });
  const put = (v, it) => v.convertToViewportPoint(it.transform[4], it.transform[5]), size = it => Math.hypot(it.transform[2], it.transform[3]);
  let its = all.filter(it => it.str?.trim() && it.transform && way(it) === dir).map(it => { const [x, y] = put(turned, it); return { str: readable(it.str), x, y, w: it.width, size: size(it) }; }).sort((a, b) => a.y - b.y || a.x - b.x);
  // A stamp in the margin stands apart from the rows of the table.
  const groups = []; for (const i of its) { const g = groups.at(-1); if (g && i.y - g.at(-1).y < Math.max(i.size, 8) * 4) g.push(i); else groups.push([i]); }
  const chars = g => g.reduce((s, i) => s + i.str.length, 0); its = groups.sort((a, b) => chars(b) - chars(a))[0];
  const as = { x: Math.min(...its.map(i => i.x)) - 4, x2: Math.max(...its.map(i => i.x + i.w)) + 4, y: Math.min(...its.map(i => i.y - i.size)) - 3, y2: Math.max(...its.map(i => i.y + i.size * 0.3)) + 4 };
  if (chars(its) < 250 || as.y2 - as.y < 50) return null;
  const c = turn === 90 ? { x: as.y, x2: as.y2, y: vp.height - as.x2, y2: vp.height - as.x } : { x: vp.width - as.y2, x2: vp.width - as.y, y: as.x, y2: as.x2 };
  // Upright words inside it: then it is a drawing with some turned labels.
  if (all.filter(it => { if (!it.str?.trim() || way(it) !== 'level') return false; const [x, y] = put(vp, it); return x > c.x && x + it.width / 2 < c.x2 && y > c.y && y < c.y2; }).reduce((s, it) => s + it.str.length, 0) > chars(its) * 0.05) return null;
  const rows = []; for (const i of its) { const r = rows.at(-1); if (r && Math.abs(r.y - i.y) < 2) r.items.push(i); else rows.push({ y: i.y, items: [i] }); }
  return { ...c, turn, as, lines: rows.map(r => ({ y: r.y, size: r.items[0].size, text: r.items.sort((a, b) => a.x - b.x).reduce((t, i, k) => t + (k && i.x - r.items[k - 1].x - r.items[k - 1].w > i.size * 0.15 ? ' ' : '') + i.str, '').replace(/\s+/g, ' ').trim() })) };
}

// Letters drawn as one, such as "Th", "fi" and "ffi". Some fonts name such a glyph rightly and tell the reader's software only
// its first letter, so "This finding" comes out as "Tis fnding". The name is part of the PDF: it gives the letters back.
const JOINED = /^[A-Za-z](?:_[A-Za-z])+$/;
function glyphsOf(ops, page) {
  const out = [], fonts = {}, signs = {}; let font = null, any = false;
  ops.fnArray.forEach((f, i) => {
    const a = ops.argsArray[i];
    if (f === 37) { const id = a[0]; if (!(id in fonts)) { let o = null; try { o = page.commonObjs.get(id); } catch { /* not loaded */ } fonts[id] = o && { id, name: o.name || '', names: o.differences || [], type: o.composite ? '' : o.type || '', places: o.defaultEncoding || [], widths: o.widths, known: {} }; } font = fonts[id]; }
    else if (f === 44 && Array.isArray(a[0])) for (const c of a[0]) if (c?.unicode) {
      const name = font?.names[c.originalCharCode] || '', key = c.originalCharCode + c.unicode;
      let want = JOINED.test(name) ? name.replace(/_/g, '') : null;
      if (want === null && font) {
        if (!(key in font.known)) font.known[key] = meant(font.name, name, c.unicode, c.originalCharCode, font.widths) ?? capital(font.type, font.name, name || font.places[c.originalCharCode], c.unicode);
        want = font.known[key] ?? null; const s = (signs[font.id] ||= {}), o = s[c.unicode] ||= new Set(); o.add(want);
      }
      out.push({ u: c.unicode.normalize('NFKC').replace(/\s/g, ''), raw: c.unicode, want, font: font?.id });
    }
  });
  // One code, one sign: the text is changed font by font. Where one code stands for several signs, the place in the text decides.
  const swap = {}; for (const [id, s] of Object.entries(signs)) for (const [u, set] of Object.entries(s)) if (set.size === 1 && !set.has(null)) (swap[id] ||= {})[u] = [...set][0];
  for (const g of out) { if (g.want !== null && swap[g.font]?.[g.raw] !== undefined) g.want = null; any ||= g.want !== null; }
  return { glyphs: any ? out.filter(g => g.u || g.want) : [], swap };
}
// Walk along the glyphs and the text they became, and put the letters back where a joined glyph lost some.
export function mendLigatures(items, glyphs) {
  if (!glyphs.length) return;
  const at = []; items.forEach((it, n) => { for (let k = 0; k < (it.str || '').length; k++) if (it.str[k].trim()) at.push([n, k]); });
  const text = at.map(([n, k]) => items[n].str[k]).join(''), edits = [];
  const ahead = (g, n = 5) => { let t = ''; for (let j = g; j < glyphs.length && t.length < n && (glyphs[j].want ?? null) === null; j++) t += glyphs[j].u; return t.slice(0, n); };
  let p = 0;
  for (let g = 0; g < glyphs.length && p < text.length; g++) {
    const { u, want } = glyphs[g];
    if (want !== null && want !== undefined) {
      if (want && text.startsWith(want, p)) { p += want.length; continue; }
      const next = ahead(g + 1, 3), k = [u.length, 1, 2, 3, 0].find(k => next ? text.startsWith(next, p + k) : k === u.length && text.startsWith(u, p));
      if (k !== undefined && at[p] && (k === 0 || at[p + k - 1]?.[0] === at[p][0])) edits.push({ n: at[p][0], s: at[p][1], e: k ? at[p + k - 1][1] + 1 : at[p][1], want });
      p += k ?? u.length; continue;
    }
    if (text.startsWith(u, p)) { p += u.length; continue; }
    // Out of step: find the next place where both say the same.
    let found = null;
    for (let sum = 1; sum < 40 && !found; sum++) for (let i = 0; i <= Math.min(sum, 20) && !found; i++) { const t = ahead(g + i, 6); if (t.length > 3 && text.startsWith(t, p + sum - i)) found = [i, sum - i]; }
    if (!found) break; g += found[0] - 1; p += found[1];
  }
  for (const { n, s, e, want } of edits.reverse()) items[n].str = items[n].str.slice(0, s) + want + items[n].str.slice(e);
}
