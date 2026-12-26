// Find the reference list and where each entry in it begins, before anything else is read.
// It marks lines, in reading order: `refHead` on the heading, `ref` = 'open' or 'more' on the lines of the list, `refNo` on numbered entries.

const HEAD = /^(?:\d{1,2}\.?|[ivx]+\.)?(?:references?(?:andnotes?|cited|list)?|notesandreferences|bibliography|workscited|literature(?:cited)?|refer[êe]ncias(?:bibliogr[áa]ficas)?)[.:]?$/i;
export const isRefHead = t => HEAD.test(t.replace(/\s/g, '')); // also "R E F E R E N C E S", printed with wide letters
const YEAR = /(?:19|20)\d{2}/, NAMED = /^\p{Lu}[\p{L}'’-]+,?\s.*\b(?:19|20)\d{2}/u;
// Links that some journals print under each entry.
const SOURCE = /^(?:(?:publisher |free )?full text|pubmed(?: abstract)?|reference source|google scholar|cross ?ref)\b/i;
const STYLES = [/^\[(\d{1,3})\]\s*\S/, /^\((\d{1,3})\)\s*\S/, /^(\d{1,3}) ?\.(?!\d)\s*\S/, /^(\d{1,3})\.0{1,2}\s+\S/, /^(\d{1,3})\)\s*\S/, /^(\d{1,3})\s+[\p{L}“"‘'(]/u, /^(\d{1,3})(?=\p{L})/u];

// The longest run of lines numbered from `from` on. A number may be missing here and there, when a line was misread.
function countUp(lines, re, from) {
  const at = []; let n = from - 1, far = 0;
  for (const l of lines) {
    const k = +l.text.match(re)?.[1];
    if (k > n && k <= n + (at.length ? 3 : 1) && !(k > n + 1 && at.length < 3)) { at.push([l, k]); n = k; far = 0; } else if (++far > 60 && at.length) break;
    if (!at.length && far > 12) break;
  }
  return at;
}
// Lists made by hand are not even: "1 .", "2" and "3." in one list, a number gone here and there, or the first one missing.
const LOOSE = /^[[(]?(\d{1,3})(?:\s?[.)\]]\s*|\s+)(?=[\p{L}“"‘'])/u;
function countLoose(lines) {
  let best = [];
  for (let s = 0; s < Math.min(lines.length, 40); s++) {
    const first = +lines[s].text.match(LOOSE)?.[1]; if (!(first >= 1 && first <= 4)) continue;
    const at = [[lines[s], first]]; let n = first, far = 0;
    for (const l of lines.slice(s + 1)) { const k = +l.text.match(LOOSE)?.[1]; if (k > n && k <= n + 3) { at.push([l, k]); n = k; far = 0; } else if (++far > 40) break; }
    if (at.length > best.length) best = at;
  }
  return best.length >= 8 && best.length > best.at(-1)[1] * 0.75 ? best : [];
}

// "[AFW95] Noga Alon, …": entries named by letters of their authors, as in mathematics.
export const KEYED = /^[^\p{L}\d[]{0,3}\[((?!pubmed|google|cross ?ref|doi\b|links?\b)\p{Lu}[\p{L}+&∗*’'´-]{0,11}\d{0,4}[a-z]?)\s?\]\s?(?=\S)/iu;

export function markRefs(pages, body) {
  const lines = pages.flatMap(p => p.ordered), heads = lines.filter(l => isRefHead(l.text)).filter((l, _, hs) => !((/^\s*\p{Ll}/u.test(l.text) || /^\s*literature\W*$/i.test(l.text)) && hs.some(o => /^[\s\dIVX.]*\p{Lu}/u.test(o.text) && !/literature\W*$/i.test(o.text)))), zones = [];
  const best = (from, k) => STYLES.map(re => countUp(from, re, k)).sort((a, b) => b.length - a.length)[0];
  const dated = run => { const a = lines.indexOf(run[0][0]), z = lines.indexOf(run.at(-1)[0]); return lines.slice(a, z + 6).filter(l => YEAR.test(l.text)).length >= run.length * 0.5; };
  let last = 0;
  for (const h of heads) {
    const from = lines.slice(lines.indexOf(h) + 1); let run = [best(from, 1), ...(last ? [best(from, last + 1)] : [])].sort((a, b) => b.length - a.length)[0];
    if (run.length < 8) { const more = countLoose(from); if (more.length > run.length * 2) run = more; }
    if (run.length >= 3 || (run.length && from.length < 12)) { zones.push({ h, run }); last = run.at(-1)[1]; } else zones.push({ h, run: null });
  }
  if (!zones.some(z => z.run) && !heads.length) for (let i = lines.length - 1; i > lines.length * 0.3; i--) if (/^(?:\[1\]|\(1\)|1\.)\s/.test(lines[i].text) || /^1\s?\p{Lu}/u.test(lines[i].text) && lines[i].marks.some(m => m.t === 'sup' && m.s === 0)) { // physics journals print a small raised number and no heading
    const run = best(lines.slice(i), 1); if (run.length >= 8 && dated(run)) { zones.push({ h: null, run }); break; }
  }
  for (const { h, run } of zones) {
    if (run) markNumbered(lines, run, pages, body); else markPlain(lines, h, pages, body, lines.slice(lines.indexOf(h) + 1, lines.indexOf(h) + 80).filter(l => KEYED.test(l.text)).length > 4);
    if (h && lines[lines.indexOf(h) + 1]?.ref) h.refHead = true; else if (!h) run[0][0].refStart = true;
  }
}

const apart = (a, b) => a.page !== b.page || a.col !== b.col;
const ends = l => /[.\d\])/]$/.test(l.text);
function markNumbered(lines, run, pages, body) {
  const sizes = run.map(([l]) => l.size).sort((a, b) => a - b), size = sizes[sizes.length >> 1], at = new Map(run), a = lines.indexOf(run[0][0]), z = lines.indexOf(run.at(-1)[0]);
  const like = l => Math.abs(l.size - size) < size * 0.08, pitch = pages[run[0][0].page - 1].pitch;
  let q = null;
  for (let i = a; i < lines.length; i++) {
    const l = lines[i];
    if (at.has(l)) { l.ref = 'open'; l.refNo = at.get(l); q = l; continue; }
    if (i > z) { // after the last number: only what finishes that entry
      if (!like(l) || l.bold || apart(q, l) && ends(q) || !apart(q, l) && (l.y - q.y > Math.max(pitch, size * 1.2) * 1.5 || l.x < run.at(-1)[0].x - 2)) break;
    } else if (!like(l) && !(q && !apart(q, l) && Math.abs(l.y - q.y) < size * 1.6 && l.size < size)) continue; // something else printed in between
    else if (l.cap && l.bold) continue;
    l.ref = 'more'; q = l;
  }
}

// "A Technical details" and pages of text can follow the list. A heading ends it when what comes next does not read like entries:
// nearly every entry has a year, and hardly any starts like a sentence.
const NEXT = /^(?:append(?:ix|ices)\b|supplement|(?:[A-Z]|[IVX]{1,4}|\d{1,2})(?:\.\d{1,2})*[.:)]?\s+\p{Lu}[\p{L}-]+)/iu;
function endsList(lines, i, first) {
  const l = lines[i], t = l.text.trim(); if (l.cap || t.length > 110 || !/\p{L}{3}/u.test(t) || YEAR.test(t) || SOURCE.test(t) || /[,;]$/.test(t)) return false;
  const loud = l.size > first.size * 1.06 || l.bold && !first.bold, named = /^append(?:ix|ices)\b/i.test(t) || loud && NEXT.test(t); if (!loud && !named) return false;
  const rest = lines.slice(i + 1, i + 31).filter(n => n.text.length > 12); if (rest.length < 5) return named;
  const dated = rest.filter(n => YEAR.test(n.text)).length, some = rest.filter(n => NAMED.test(n.text)).length;
  return dated < rest.length * (named ? 0.2 : 0.1) && some < 4;
}

// Lists without numbers come in three shapes: the first line sticks out, the first line is set in, or neither.
function markPlain(lines, h, pages, body, keyed = false) {
  let i = lines.indexOf(h) + 1; if (lines[i + 1] && !/\p{L}{2}/u.test(lines[i].text)) i++; /* a raised mark that stands alone */ const first = lines[i]; if (!first) return;
  const zone = [], size = keyed ? lines.slice(i, i + 15).map(l => l.size).sort((a, b) => a - b)[7] || first.size : first.size; // names in small capitals make a line look small
  const like = l => Math.abs(l.size - size) < size * 0.08 || keyed && KEYED.test(l.text);
  for (let odd = 0; i < lines.length && odd < 40; i++) {
    const l = lines[i], q = zone.at(-1);
    if (zone.length > 2 && endsList(lines, i, { size, bold: first.bold })) break;
    if (!like(l)) { odd++; continue; }
    const col = pages[l.page - 1].cols[l.col], head = (l.bold || /^[\p{Lu}\s]{6,}$/u.test(l.text)) && l.text.length < 90 && !YEAR.test(l.text) && !SOURCE.test(l.text) && (!q || apart(q, l) || l.y - q.y > l.size * 1.5);
    if (head && zone.length) { const rest = lines.slice(i + 1, i + 30).filter(like); if (rest.filter(n => NAMED.test(n.text)).length < 5) break; continue; }
    if (odd > 3 && zone.length && !NAMED.test(l.text) && !lines.slice(i, i + 8).some(n => like(n) && NAMED.test(n.text))) break;
    zone.push(l); odd = 0;
  }
  if (!zone.some(l => YEAR.test(l.text))) return;
  // Where do lines begin in each column? An edge counts only when lines share it: a page number stands alone.
  const edge = new Map(), key = l => l.page + '/' + l.col; for (const l of zone) (edge.get(key(l)) || edge.set(key(l), []).get(key(l))).push(l.x);
  for (const [k, xs] of edge) edge.set(k, Math.min(...xs.filter((x, i) => xs.length < 3 || xs.some((y, j) => i !== j && Math.abs(x - y) < 1.2))));
  const inn = l => l.x > edge.get(key(l)) + 3 && l.x < edge.get(key(l)) + body * 4.5, share = zone.filter(inn).length / zone.length, named = zone.filter(l => NAMED.test(l.text));
  const right = l => Math.max(...zone.filter(n => key(n) === key(l)).map(n => n.x2)), gaps = zone.slice(1).map((l, i) => apart(zone[i], l) ? 0 : l.y - zone[i].y).filter(g => g > 0).sort((a, b) => a - b), pitch = gaps[gaps.length >> 2] || body * 1.2;
  // A line after a finished short line, or after extra white, begins an entry. Where those stand tells the shape.
  const after = zone.filter((l, i) => i && !apart(zone[i - 1], l) && ends(zone[i - 1]) && (l.y - zone[i - 1].y > pitch * 1.25 || zone[i - 1].x2 < right(zone[i - 1]) - body * 4)), sure = after.length >= 5 ? after : named;
  const setIn = sure.length > 2 && sure.filter(inn).length > sure.length * 0.67 && share < 0.7, hang = !setIn && share > 0.12;
  let q = null;
  for (const l of zone) {
    let open = !q || (keyed ? KEYED.test(l.text) : setIn ? inn(l) : hang ? !inn(l) : false);
    if (q && !open && !keyed && !setIn && !hang) open = ends(q) && (/^\p{Lu}[\p{L}'’-]+/u.test(l.text) && ((!apart(q, l) && l.y - q.y > pitch * 1.25) || q.x2 < right(q) - body * 2 || NAMED.test(l.text) && /^\p{Lu}[\p{L}'’-]+,?\s+\p{Lu}/u.test(l.text) && !/\p{Lu}\.?,?$/u.test(q.text)));
    // The last lines of an entry can stand at the edge of the next column when nothing is set in there.
    if (open && q && hang && apart(q, l) && !/[.\d)\]]$/.test(q.text) && !NAMED.test(l.text)) open = false;
    if (q && SOURCE.test(l.text)) open = false;
    l.ref = open ? 'open' : 'more'; q = l;
  }
}

// A numbered list can stand in two, three or four columns, whatever the rest of the page does. The numbers show it:
// they count on down the page, and then further at the top of the next column.
export function numberColumns(page) {
  const its = page.items.filter(i => i.str.trim()), found = [];
  for (const i of its) {
    const m = i.str.match(/^\s*[[(]?(\d{1,3})(?:[\])]|\.(?!\d)|$|(?=\s+\p{Lu}))/u); if (!m || !+m[1]) continue;
    if (its.some(o => o !== i && Math.abs(o.y - i.y) < 2 && o.x < i.x && o.x + o.w > i.x - i.size * 0.9)) continue;
    if (/^\D*\d+\D?$/.test(i.str.trim()) && !its.some(o => o !== i && Math.abs(o.y - i.y) < 2 && o.x > i.x && o.x - i.x - i.w < i.size * 3 && /\p{L}/u.test(o.str))) continue;
    found.push({ n: +m[1], x: i.x, y: i.y, size: i.size });
  }
  let best = [];
  for (const s of found) {
    const run = [s]; let q = s;
    for (;;) {
      const next = found.filter(o => o.n > q.n && o.n <= q.n + 2 && Math.abs(o.size - q.size) < 0.6 && (Math.abs(o.x - q.x) < 11 && o.y > q.y + 4 || o.x > q.x + page.width * 0.17)).sort((a, b) => a.n - b.n || a.x - b.x || a.y - b.y)[0];
      if (!next) break; run.push(q = next);
    }
    if (run.length > best.length) best = run;
  }
  const cols = []; for (const r of best) { const c = cols.at(-1); if (c && r.x - c.x < page.width * 0.1) c.x = Math.min(c.x, r.x), c.n++; else cols.push({ x: r.x, n: 1, y: r.y }); }
  const headed = best.length && its.some(i => isRefHead(i.str) && i.y < best[0].y && best[0].y - i.y < i.size * 5);
  if (best.length < (headed ? 3 : 5) || cols.length < 2 || cols.length > 5) return null;
  const xs = cols.slice(1).map(c => c.x - 3), size = best[0].size, over = i => xs.some(x => i.x < x - 2 && i.x + i.w > x + 4);
  // The list reaches up and down as far as nothing crosses the white between the columns.
  let y = Math.min(...best.map(r => r.y)), y2 = Math.max(...best.map(r => r.y));
  const same = i => Math.abs(i.size - size) < size * 0.1, rows = [...its].sort((a, b) => a.y - b.y);
  if (rows.filter(i => i.y >= y - 2 && i.y <= y2 + 2 && over(i)).reduce((s, i) => s + i.w, 0) > rows.filter(i => i.y >= y - 2 && i.y <= y2 + 2).reduce((s, i) => s + i.w, 0) * 0.02) return null;
  for (const i of rows.filter(i => i.y < y - 2).reverse()) { if (over(i) || y - i.y > size * 2.2) break; if (same(i)) y = i.y; }
  for (const i of rows.filter(i => i.y > y2 + 2)) { if (over(i) || i.y - y2 > size * 2.2) break; if (same(i)) y2 = i.y; }
  return { xs, y: y - 2, y2: y2 + 2, size };
}
