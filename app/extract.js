// Where pictures and drawings sit on the page. Operator numbers are fixed by pdf.js (OPS): save 10, restore 11, transform 12,
// form begin/end 74/75, images 83 85 86 88, constructPath 91.
const IMAGES = new Set([83, 85, 86, 88]);
const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export function artOf(ops, vp) {
  let m = [1, 0, 0, 1, 0, 0]; const stack = [], out = [];
  const add = (x1, y1, x2, y2, image) => {
    const pts = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]].map(([x, y]) => vp.convertToViewportPoint(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), b = { x: Math.max(0, Math.min(...xs)), x2: Math.min(vp.width, Math.max(...xs)), y: Math.max(0, Math.min(...ys)), y2: Math.min(vp.height, Math.max(...ys)), image };
    if ([b.x, b.x2, b.y, b.y2].every(Number.isFinite) && b.x2 >= b.x && b.y2 >= b.y && (b.x2 - b.x) * (b.y2 - b.y) < vp.width * vp.height * 0.8) out.push(b);
  };
  ops.fnArray.forEach((f, i) => {
    const a = ops.argsArray[i];
    if (f === 10) stack.push(m); else if (f === 11) m = stack.pop() || m; else if (f === 12) m = times(m, a);
    else if (f === 74) { stack.push(m); if (a?.[0]) m = times(m, a[0]); } else if (f === 75) m = stack.pop() || m;
    else if (IMAGES.has(f)) add(0, 0, 1, 1, true);
    else if (f === 91 && a?.[2]?.length === 4) add(a[2][0], a[2][1], a[2][2], a[2][3], false);
  });
  return out;
}

// pdf.js page -> plain {width,height,items}. y is measured from the top of the page to the baseline.
export async function extractPage(page) {
  const vp = page.getViewport({ scale: 1 });
  const [content, drawn, notes] = await Promise.all([page.getTextContent(), page.getOperatorList(), page.getAnnotations().catch(() => [])]);
  // Links that jump inside the document mark real citations.
  const jumps = notes.filter(a => a.subtype === 'Link' && a.dest && a.rect).map(a => a.rect);
  const names = {};
  const fontName = id => {
    if (!(id in names)) { try { names[id] = page.commonObjs.get(id)?.name || ''; } catch { names[id] = ''; } }
    return names[id];
  };
  const items = [];
  // Some PDFs store symbols with no readable code. Show a visible box, never drop them silently.
  const readable = s => s.replace(/[\uE000-\uF8FF\u0000-\u0008\u000B-\u001F\uFFFD]/g, '▯');
  for (const it of content.items) {
    if (!it.str || !it.str.trim()) continue;
    const [a, b, c, d, e, f] = it.transform;
    if (Math.abs(b) > Math.abs(a) * 0.1) continue; // rotated text such as margin stamps
    const [x, y] = vp.convertToViewportPoint(e, f);
    const font = fontName(it.fontName);
    items.push({
      link: jumps.some(r => e + it.width / 2 >= r[0] && e + it.width / 2 <= r[2] && f + 2 >= r[1] - 1 && f + 2 <= r[3] + 1),
      str: readable(it.str), x, y, w: it.width, size: Math.hypot(c, d) || it.height,
      bold: /bold|black|heavy|semib|demi|CMBX/i.test(font), italic: /ital|obli|CMTI/i.test(font),
      mono: /mono|courier|consol|CMTT|menlo/i.test(font) || content.styles[it.fontName]?.fontFamily === 'monospace',
      math: /CMMI|CMSY|CMEX|MSAM|MSBM|math|MTExtra/i.test(font),
    });
  }
  return { width: vp.width, height: vp.height, items, art: artOf(drawn, vp) };
}
