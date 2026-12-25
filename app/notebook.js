// Handwriting pages beside the text. Strokes are kept in plain page units (CSS pixels at 100%), so turning
// the tablet never distorts them; a page too big for the space is shown smaller, never cut off.
import { pressureOf, segment, finish, drawStroke, lift } from './ink.js';
const LINE = 2.6;
export function fitScale(strokes, w, h) {
  let mx = 0, my = 0; for (const s of strokes) for (const [x, y] of s) { if (x > mx) mx = x; if (y > my) my = y; }
  return Math.min(1, mx ? w / (mx + 6) : 1, my ? h / (my + 6) : 1);
}
export function eraseAt(strokes, x, y, r = 14) {
  const near = ([ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(ax + k * dx - x, ay + k * dy - y) < r; };
  return strokes.filter(s => !s.some((p, i) => near(p, s[i + 1] || p)));
}
export function createNotebook(root, { changed, close, move, section }) {
  const $ = s => root.querySelector(s), cv = $('canvas'), g = cv.getContext('2d');
  let book = [], n = 0, scale = 1, tool = 'pen', cur = null, box = null, penSeen = false, undo = [];
  const page = () => book[n] ||= { ink: [], from: section() };
  const label = () => { $('#nbcount').textContent = `Page ${n + 1} of ${Math.max(book.length, n + 1)}`; $('#nbprev').disabled = n === 0; $('#nbundo').disabled = !undo.length; for (const t of ['pen', 'eraser']) $(`[data-tool=${t}]`).setAttribute('aria-pressed', tool === t); };
  const pen = () => { const d = devicePixelRatio; g.setTransform(d * scale, 0, 0, d * scale, 0, 0); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#000'; };
  function draw() {
    const r = cv.parentElement.getBoundingClientRect(), d = devicePixelRatio; if (!r.width) return;
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    scale = fitScale(page().ink, r.width, r.height); pen();
    for (const s of page().ink) drawStroke(g, s, LINE);
    label();
  }
  const at = e => { const r = box; return [+((e.clientX - r.left) / scale).toFixed(1), +((e.clientY - r.top) / scale).toFixed(1), pressureOf(e)]; };
  const keep = () => { undo.push(page().ink.slice()); if (undo.length > 40) undo.shift(); };
  const rub = e => { const [x, y] = at(e), left = eraseAt(page().ink, x, y, 14 / scale); if (left.length !== page().ink.length) { page().ink = left; draw(); } };
  cv.onpointerdown = e => {
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch' && penSeen) return;     // a resting hand must not draw once a pen is in use
    if (cur) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); box = cv.getBoundingClientRect(); keep();
    const rubbing = tool === 'eraser' || (e.buttons & 32) > 0;
    cur = { id: e.pointerId, rubbing, line: rubbing ? null : [at(e)] };
    if (rubbing) rub(e); else page().ink.push(cur.line);
  };
  cv.onpointermove = e => {
    if (!cur || cur.id !== e.pointerId) return; if (cur.rubbing) return rub(e);
    const more = e.getCoalescedEvents?.() || [];
    for (const q of more.length ? more : [e]) { const p = at(q), l = cur.line.at(-1); if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.6) { l[2] = Math.max(l[2], p[2]); continue; } cur.line.push(p); segment(g, cur.line, cur.line.length - 1, LINE); }
  };
  cv.onpointerup = cv.onpointercancel = e => { if (!cur || cur.id !== e.pointerId) return; if (cur.line) { if (e.type === 'pointerup' && lift(cur.line, at(e), 0.6)) segment(g, cur.line, cur.line.length - 1, LINE); finish(g, cur.line, LINE); } cur = null; label(); changed(book); };
  cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  const go = k => { n = k; undo = []; draw(); };
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) { tool = b.dataset.tool; label(); }
    else if (b.id === 'nbundo') { if (undo.length) { page().ink = undo.pop(); draw(); changed(book); } }
    else if (b.id === 'nbprev') go(n - 1);
    else if (b.id === 'nbnext') { if (n < book.length - 1 || page().ink.length) go(n + 1); }  // no stack of empty pages
    else if (b.id === 'nbmove') move(); else if (b.id === 'nbclose') close();
  });
  return { draw, open(b, k) { book = b; go(k ?? Math.max(0, b.length - 1)); } };
}
