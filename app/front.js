// The top of the first page: title, authors and their addresses. Journals set these in large, narrow or ragged lines, with
// their own notes beside them, so they are read here as pieces that stand together and not as lines of running text.

export const JOURNAL = /\bjournal\b|^(plos|bmc|frontiers in|medicine®?$|nature\b.{0,20}$|scientific reports$)/i;
const SORT = /^(?:(?:open access|original|research|review|brief|short|regular|full(?: length)?|invited|systematic|clinical|case|edge|technical|methods?|data|mini|rapid|meeting|perspectives?|resource|tools?|new|science|special|topical)\s*(?:and|&)?\s*)*(?:articles?|papers?|reports?|communications?|reviews?|studies|stud(?:y|ies) protocol|protocols?|letters?|editorials?|commentar(?:y|ies)|notes?|research|advances?|resources?|perspectives?)$/i;
// "RESEARCH ARTICLE OPEN ACCESS", "Open Access Original Article": the kind of paper beside the badge.
export const isBadge = t => { const s = t.replace(/\bopen access\b/i, ' ').trim(); return s !== t.trim() && (!s || SORT.test(s) || /^(?:original|case|review|research|short)$/i.test(s)); };
const STOP = /^(?:(?:graphical |visual )?abstract|in brief|a\s?b\s?s\s?t\s?r\s?a\s?c\s?t|summary|resumo|introduction|1\.?\s+introduction|background|synopsis|highlights|key ?words?|key points|significance|objectives?|aims?|purpose|article\s*info(?:rmation)?|importance)\b[\s.:—-]*/i;
const DATES = /^(?:received|accepted|published|revised|submitted|doi|https?:|©|copyright|\*?\s*correspond(?:ence|ing)|open access|how to cite|e-?mail)\b/i;
const DATED = /^(?:received|accepted|published|revised|https?:)/i; // the publisher's own column, close to the names
const count = t => t.trim().split(/\s+/).length;
const raisedAt = l => l.marks.some(m => m.t === 'sup' && m.s === 0);

// A manuscript set with double line spacing has more room between the lines of one piece.
let air = 1;
const airOf = lines => {
  const ls = lines.filter(l => l.w > 90).sort((a, b) => a.y - b.y), gaps = ls.slice(1).map((l, i) => (l.y - ls[i].y) / l.size).filter(g => g > 0.8 && g < 2.7), own = ls.map(l => l.size).sort((a, b) => a - b)[ls.length >> 1], far = ls.slice(1).map((l, i) => Math.abs(l.size - own) < 0.5 && Math.abs(ls[i].size - own) < 0.5 ? (l.y - ls[i].y) / l.size : 0).filter(g => g > 0.8 && g < 3.1);
  return gaps.length > 7 && gaps.filter(g => g > 1.85).length > gaps.length * 0.7 || far.length > 4 && far.every(g => g > 1.85) ? 1.4 : 1;
};
// Lines of one kind that go on below each other.
function stack(lines, near = 1.75, like = 0.12) {
  near *= air;
  // Two long columns side by side, as the white between them tells, never share a line.
  const at = l => l.items?.[0]?.block, tall = b => b !== undefined && lines.filter(l => at(l) === b).length > 7, apart = (a, b) => at(a) !== at(b) && tall(at(a)) && tall(at(b));
  const out = [];
  const rows = []; for (const l of [...lines].sort((a, b) => a.y - b.y)) { const r = rows.at(-1); if (r && l.y - r[0].y < 1) r.push(l); else rows.push([l]); }
  for (const l of rows.flatMap(r => r.sort((a, b) => a.x - b.x))) {
    const s = out.findLast(s => s.some(o => Math.abs(o.y - l.y) < 2 && !apart(o, l) && !(o.bold !== l.bold && DATED.test(o.text) !== DATED.test(l.text)) && Math.abs(o.size - l.size) < o.size * like && l.x >= o.x2 - 2 && (l.x - o.x2 < o.size * 3 || l.x - o.x2 < o.size * 12 && lines.some(n => Math.abs(n.size - l.size) < 0.3 && Math.abs(n.y - l.y) > 2 && Math.abs(n.y - l.y) < l.size * 1.9 && n.x < o.x2 - 3 && n.x2 > l.x + 3))) || (q => Math.abs(q.size - l.size) < q.size * like && q.bold === l.bold && l.y - q.y < Math.max(q.size, l.size) * near && s.some(o => l.y - o.y < o.size * near * 1.1 && Math.min(o.x2, l.x2) - Math.max(o.x, l.x) > Math.min(o.w, l.w) * 0.3))(s.at(-1)));
    if (s) s.push(l); else out.push([l]);
  }
  return out;
}
// In a list of names nearly every word has a capital.
const names = t => { const w = t.match(/\p{L}{2,}/gu) || []; return w.length > 3 && w.filter(q => /^\p{Lu}/u.test(q)).length > w.length * 0.75; };
// In a sentence most words have none.
const plain = t => { const w = t.match(/\p{L}{2,}/gu) || []; return w.length > 14 && w.filter(q => /^\p{Ll}/u.test(q)).length > w.length * 0.8; };
const words = s => s.reduce((n, l) => n + count(l.text), 0), textOf = s => s.map(l => l.text).join(' ');

export const areNames = s => names(textOf(s));

// A manuscript prints its title like the text, or in bold: the first lines of the page, right over the names. "Title:" can stand before it.
const TITLE = /^title(?: page)?\s*:?\s*$/i, NAMED = /^title\s*:\s*(?=\S)/i, PEOPLE = /^(?:authors?|author list|affiliations?|running (?:title|head)|short title|key ?words?|abstract|correspond\p{L}*)\b/iu;
const isPeople = l => PEOPLE.test(l.text) || (names(l.text) || /^\p{Lu}[\p{L}.'’-]+(?: \p{Lu}[\p{L}.'’-]*){1,3}\W*$/u.test(l.text)) && (/,|&|\band\b/.test(l.text) || l.marks.some(m => m.t === 'sup'));
function plainTitle(p, lines, body) {
  const people = isPeople, ls = lines.filter(l => l.size > body * 0.9 && l.y < p.height * 0.5 && /\S/.test(l.text)).sort((a, b) => a.y - b.y || a.x - b.x), named = ls.findIndex(l => NAMED.test(l.text)), word = ls.findIndex(l => TITLE.test(l.text));
  let i = named >= 0 ? named : word >= 0 ? word + 1 : ls.findIndex(l => /\p{L}{3}/u.test(l.text) && l.w > p.width * 0.25 && !DATES.test(l.text) && !SORT.test(l.text.trim()) && !JOURNAL.test(l.text)); const first = ls[i]; if (!first || first.y > p.height * 0.4) return null;
  const out = [first]; for (const l of ls.slice(i + 1)) { const q = out.at(-1); if (l.y - q.y < 2) { if (Math.abs(l.size - q.size) < 0.6 && !people(l)) out.push(l); continue; } if (people(l) || Math.abs(l.size - first.size) > first.size * 0.08 || l.y - q.y > first.size * 2.8 || out.length > 1 && l.y - q.y > (out[1].y - first.y) * 1.3 + 1 || STOP.test(l.text) || out.length > 5) break; out.push(l); }
  const next = ls.slice(ls.indexOf(out.at(-1)) + 1, ls.indexOf(out.at(-1)) + 4), n = words(out), t = textOf(out); if (people(first) || n < 4 || n > 45 || /[a-z]{3}\. \p{Lu}\p{Ll}/u.test(t) || STOP.test(first.text)) return null;
  return named >= 0 || word >= 0 || next.some(people) ? out : null;
}

export function readFront(p, lines, body, ABOUT) {
  air = airOf(lines);
  const high = lines.filter(l => l.y < p.height * 0.62 && l.size > body * 0.98 && /\p{L}/u.test(l.text)), all = stack(high.filter(l => !SORT.test(l.text.trim()) || l.size < body * 1.02));
  // The name of the journal in large type stands again in the small line with the volume and the year.
  // Or shortened: "Phys. Med. Biol. 70 (2025)".
  const own = t => t.split(/\s+/).filter(w => /\p{L}/u.test(w) && !/^(?:in|of|and|the|for|on|&)$/i.test(w)), shortly = s => { const w = own(textOf(s)); return w.length > 1 && w.length < 9 && lines.some(l => { if (s.includes(l) || l.size >= s[0].size * 0.8 || !/\b(?:19|20)\d\d\b/.test(l.text)) return false; const q = own(l.text).slice(0, w.length); return q.some(o => /\.$/.test(o)) && q.length === w.length && q.every((o, i) => o.length > 2 && w[i].toLowerCase().startsWith(o.replace(/\.$/, '').toLowerCase())); }); };
  const flat = t => t.toLowerCase().replace(/[^\p{L}]/gu, ''), ofJournal = s => { const t = flat(textOf(s)); return shortly(s) || t.length > 10 && lines.some(l => !s.includes(l) && l.size < s[0].size * 0.8 && flat(l.text).startsWith(t) && flat(l.text).length < t.length + 12 && /\b(?:19|20)\d\d\b/.test(l.text)); };
  const fit = s => !ofJournal(s) && words(s) >= 3 && textOf(s).length > 14 && !(JOURNAL.test(textOf(s)) && words(s) < 13) && !STOP.test(s[0].text) && !/^\s*(doi|https?|vol(ume)?)\b/i.test(textOf(s)) && s.length < (s[0].size > body * 1.6 && words(s) < 60 ? 14 : 9); // a long title in a narrow column
  const large = all.filter(s => s[0].size > body * 1.12 && fit(s)).sort((a, b) => b[0].size - a[0].size);
  // The largest type wins; a longer text in nearly the same size beats a short one.
  let title = large[0] && (large.find(s => s[0].size > large[0][0].size * 0.72 && words(s) >= 5 && words(large[0]) < 5) || large[0]);
  if (!title) { title = all.find(s => fit(s) && words(s) >= 5 && s.every(l => l.bold) && s[0].y < p.height * 0.35 && s[0].size >= body); }
  if (!title || title.some(l => NAMED.test(l.text) || TITLE.test(l.text)) || title[0].size < body * 1.12) { const own = plainTitle(p, lines, body); if (own && (!title || title.some(l => own.includes(l) || NAMED.test(l.text) || TITLE.test(l.text)))) title = own; }
  if (!title) return null;
  for (const l of high) { const q = title.at(-1); if (!title.includes(l) && Math.abs(l.size - q.size) < q.size * 0.05 && l.bold === q.bold && l.y > q.y && (l.y - q.y < q.size * 1.6 * air || l.y - q.y < q.size * 2.2 && Math.abs(l.x - q.x) < 2 || l.y - q.y < q.size * 2.7 && !isPeople(l) && !STOP.test(l.text) && !SORT.test(l.text.trim())) && l.x < q.x2 && l.x2 > q.x) title.push(l); } // "…: a / case report"
  // One word far to the right, over the first line, names the section of the journal.
  while (title.length > 1 && count(title[0].text) < 3 && title[0].x > p.width * 0.55 && title[1].x < p.width * 0.4) title = title.slice(1);
  // A second line in smaller type under the title belongs to it, when it is no list of names.
  const foot = title.at(-1), under = all.find(s => s !== title && s[0].y > foot.y && s[0].y - foot.y < foot.size * 1.9 && s[0].size >= foot.size * 0.6 && s[0].size > body * 1.25 && s[0].bold === foot.bold && Math.min(s[0].x2, foot.x2) > Math.max(s[0].x, foot.x) && (words(s) > 3 || /^an? .*\b(?:study|report|review|trial|analysis|protocol)$/i.test(textOf(s))) && !s.some(l => l.marks.some(m => m.t === 'sup')) && textOf(s).split(/\s+/).filter(w => /^\p{Ll}{3,}/u.test(w)).length >= 2);
  if (under) title = [...title, ...under];
  const y = title[0].y - title[0].size, y2 = title.at(-1).y, x = Math.min(...title.map(l => l.x)), x2 = Math.max(...title.map(l => l.x2)), rest = lines.filter(l => !title.includes(l));
  // Whatever small print stands beside the title is the publisher's.
  const beside = rest.filter(l => l.y > y && l.y - l.size < y2 && l.size < title[0].size * 0.72 && (l.x > x2 || l.x2 < x + 2) && l.w < p.width * 0.35);
  for (const s of stack(rest.filter(l => l.w < p.width * 0.3 && l.size < title[0].size * 0.72))) if (s.some(l => beside.includes(l)) && s.every(l => l.x > x2 - 2 || l.x2 < x + 2)) beside.push(...s.filter(l => !beside.includes(l)));
  // Names and addresses go on until the abstract, or until the text begins.
  const below = rest.filter(l => l.y > y2 && !beside.includes(l)), long = below.filter(l => l.w > p.width * 0.36 && l.text.length > 45);
  const stop = Math.min(p.height * 0.75, ...below.filter(l => STOP.test(l.text)).map(l => l.y - l.size), ...stack(long).filter(s => (s.length >= 5 || s.length > 1 && s[0].size > body * 0.97 && plain(textOf(s))) && !names(textOf(s)) && !/\b(universit|department|institut|hospital|faculty|school of|college)/i.test(textOf(s.slice(0, 3)))).map(s => s[0].y - s[0].size));
  const zone = below.filter(l => l.y < stop - 1), level = below.filter(l => l.y >= stop - 1 && l.y - l.size < stop + 1), who = [], side = [...beside];
  // Some journals print the names over the title.
  for (const s of stack(rest.filter(l => l.y < y && y - l.y < title[0].size * 2.5 && l.size > body * 0.9 && !beside.includes(l)))) if (names(textOf(s)) && words(s) > 3 && !isBadge(textOf(s))) who.push(s);
  for (const s of stack(zone, 1.9)) {
    if (/^\p{Ll}{3,} \p{Ll}/u.test(s[0].text) && words(s) > 6) continue; // the end of the abstract, at the top of the next column
    const at = s.findIndex((l, i) => i && DATES.test(l.text)); if (at > 0) side.push(...s.splice(at));
    // The last piece may go on beside the word "Abstract".
    for (const l of below) { const q = s.at(-1); if (level.length && !zone.includes(l) && l.y > q.y && l.y - q.y < q.size * 1.9 && l.w < p.width * 0.3 && Math.abs(l.x - q.x) < q.size && Math.abs(l.size - q.size) < 0.3 && l.bold === q.bold && level.every(o => o === l || o.x > l.x2 + 4 || o.x2 < l.x - 4)) s.push(l); }
    // The publisher's narrow column, all of it left of the title.
    if (s.every(l => l.x2 < x - 4 && l.size < title[0].size * 0.72) && (DATED.test(s[0].text) || /^\d{1,2} \p{L}+ \d{4}$/u.test(s[0].text) || /^\W*(?:open access|original content)\b/i.test(s[0].text) || side.some(o => Math.abs(o.x - s[0].x) < 2) || zone.some(l => Math.abs(l.x - s[0].x) < 2 && DATED.test(l.text)))) { side.push(...s); continue; }
    const t = textOf(s);
    // Whom to write to, and "Radiol Oncol 2024; 58(2): 153-169.", are the publisher's notes. "Corresponding Author:" can stand over its address.
    const talk = /^\W*(?:corresponding authors?|correspondence)\b/i, over = side.at(-1);
    if (talk.test(t) || /^[\p{L}. &]{4,60} (?:19|20)\d\d;\s?\d+(?:\(\d+\))?:\s?[\d–-]+\.?$/u.test(t) || over && /^corresponding authors?\W*$/i.test(over.text) && s[0].y - over.y < over.size * 3.5 && Math.abs(s[0].x - over.x) < 3 && /@/.test(t)) { side.push(...s); continue; }
    if (/^(?:read online|access|metrics & more|article recommendations|\W*s[ıi]\W*supporting information|cite this:.*|check for updates|open access|view article online|view journal.*)$/i.test(t.trim())) { side.push(...s); continue; }
    if (ABOUT.test(t) && !raisedAt(s[0]) && !/\b(universit|department|institut|hospital|faculty|school of|college)/i.test(t)) side.push(...s); else who.push(s);
  }
  return { title, who, side, y, stop };
}

// A narrow column of the publisher's own beside the abstract or the text.
export function readSide(p, lines, ABOUT, taken = []) {
  const long = stack(lines.filter(l => l.w > p.width * 0.3 && l.text.length > 40), 2.2).filter(s => s.length > 3).map(s => ({ size: s[0].size, x: Math.min(...s.map(l => l.x)), x2: Math.max(...s.map(l => l.x2)), y: s[0].y - s[0].size, y2: s.at(-1).y + s[0].size }));
  const out = [], seen = (l, q) => (p.parts || []).some(r => r.kind === 'picture' && l.x > r.x - 3 && l.x2 < r.x2 + 3 && l.y > r.y && l.y < r.y2 + 3);
  for (const s of stack(lines.filter(l => l.w < p.width * 0.3 && !seen(l)), 1.9)) {
    const goes = taken.some(o => Math.abs(o.x - s[0].x) < 2 && Math.abs(o.size - s[0].size) < 0.3 && s[0].y > o.y && s[0].y - o.y < o.size * 1.9); // the end of a piece already taken
    if (!(goes || ABOUT.test(textOf(s))) || /^(?:fig|tab)/i.test(s[0].text)) continue;
    if (long.some(b => s[0].size < b.size * 0.97 && s.filter(l => l.y > b.y - 2 && l.y < b.y2 + 2).length > s.length / 2 && s.every(l => l.x2 < b.x - 2 || l.x > b.x2 + 2))) out.push(...s);
  }
  return out;
}

// Addresses and notes in small print at the foot of the first page, or down one side of it. Each is taken as a piece, before
// the lines of the text next to it are read, and `where` says whether it is an address or a note.
export function readFoot(p, lines, body, ABOUT, PLACE) {
  const out = [];
  const LEGAL = /^\W*(?:©|copyright|open access|\p{L}{1,3}is (?:is an )?open|this (?:article|work) is|publisher)/iu;
  // A licence in the foot of the page can be as large as the text.
  const DAYS = /^(?:(?:received|revised|accepted|published):?\s*|\p{Lu}\p{L}+ \d{1,2}, \d{4}\s*)+$/iu;
  const large = stack(lines.filter(l => l.size >= body * 0.945 && l.size < body * 1.06 && l.y > p.height * 0.86), 1.7, 0.08).filter(s => DAYS.test(textOf(s)) || /^\W*(?:©|copyright|\p{L}{1,3}is (?:article|work|is an open))/iu.test(textOf(s)) && /licen[sc]e|open[- ]access|rights reserved/i.test(textOf(s)));
  // "*Correspondence: …" and right under it "1 Department of …": two pieces.
  // Under the addresses: "* Correspondence to …", "# … contributed equally", and the licence.
  const TALK = /^[\s*∗†‡§¶#✉]*(?:correspond(?:ence\b|ing\b)|e-?mails?(?: address(?:es)?)?\s*:|(?:these|both) authors|(?:doi|https?)\b|©|(?:\p{Lu}[\p{L}.'’-]*[\s,]+(?:and\s+)?){2,20}contributed equally|equal(?:ly)? contribut)/iu;
  const parted = s => { const t = s.findIndex((l, i) => i && TALK.test(l.text)); if (t > 0 && !TALK.test(s[0].text) && !ABOUT.test(textOf(s.slice(0, t))) && PLACE.test(textOf(s.slice(0, t)))) return [s.slice(0, t), s.slice(t)]; const i = ABOUT.test(s[0].text) ? s.findIndex((l, i) => i && raisedAt(l) && /^\s*1\s?\p{Lu}/u.test(l.text)) : -1; return i > 0 ? [s.slice(0, i), s.slice(i)] : [s]; };
  for (const s of [...stack(lines.filter(l => l.size < body * 0.945 && l.y > p.height * 0.25), 1.7, 0.08).flatMap(parted), ...large]) {
    const t = textOf(s), legal = LEGAL.test(t), start = s[0].text.replace(/^[\s*†‡§¶#✉▯\d,a-e]{0,4}(?=\s|\p{Lu}|$)/u, ''), n = words(s), top = s[0].y;
    if (n < 3 && !/^corresponding authors?:?$/i.test(t) || /^(?:fig|tab|scheme|chart|abstract|keywords?|references?)/i.test(t) || /^\s*\[?\(?1[\].)]/.test(t) && n > 60 || STOP.test(t)) continue;
    const place = (t.match(new RegExp(PLACE, 'gi')) || []).length, marked = raisedAt(s[0]) || /^[*†‡§¶#✉]/.test(s[0].text), about = ABOUT.test(t) || DAYS.test(t);
    if (!(place && (n / place < 30 || marked) || about && (n < 90 || legal || DATES.test(start)) || marked && top > p.height * 0.6 && n < 60)) continue;
    if (n > (legal ? 400 : 220) || s.filter(l => l.cells > 2).length > s.length * 0.4) continue;
    out.push({ lines: s, place: place > 0 && !legal && n / place < 25 && !/^\W*CONTACT\b/.test(t) && !/\bcorrespond|\bcontributed equally|\bto cite\b|\bcite this\b|\bet al\b/i.test(t.slice(0, 90)) && !DATES.test(start) });
  }
  // "Corresponding Author:" in bold, and the name and address under it.
  for (const o of out) if (o.place && out.some(q => q !== o && /^corresponding authors?\W*$/i.test(textOf(q.lines).trim()) && o.lines[0].y > q.lines[0].y && o.lines[0].y - q.lines.at(-1).y < o.lines[0].size * 2 && Math.abs(o.lines[0].x - q.lines[0].x) < 3)) o.place = false;
  // One address may name no university, like the others beside it.
  for (const o of out) if (!o.place && raisedAt(o.lines[0]) && /^\s*\d/.test(o.lines[0].text) && !ABOUT.test(textOf(o.lines)) && out.some(q => q.place && raisedAt(q.lines[0]) && Math.abs(q.lines[0].size - o.lines[0].size) < 0.3 && Math.abs(q.lines[0].x - o.lines[0].x) < 3)) o.place = true;
  return out;
}

// Some journals print the names, and then the addresses, in the narrow column beside the abstract. `lines` is what that column holds.
export function readNames(p, lines, ABOUT, PLACE) {
  const all = stack(lines.filter(l => l.y < p.height * 0.7), 1.9), about = s => ABOUT.test(textOf(s)), place = s => (textOf(s).match(new RegExp(PLACE, 'gi')) || []).length;
  const who = all.find(s => names(textOf(s).replace(/^authors?:?\s/i, '')) && s[0].y < p.height * 0.5 && !about(s) && !place(s) && !STOP.test(s[0].text) && !/^\d/.test(s[0].text) && words(s) < 90 && !all.some(o => o[0].y < s[0].y && place(o)));
  const from = who || [{ y: 0 }], far = who ? who.at(-1).y + p.height * 0.25 : p.height * 0.6;
  const homes = all.filter(s => s !== who && s[0].y > from[0].y && s[0].y < far && !about(s) && !DATES.test(s[0].text) && place(s) && words(s) / place(s) < 25);
  for (const s of all) if (!homes.includes(s) && s !== who && raisedAt(s[0]) && !about(s) && s.length < 5 && homes.some(h => h[0].y < s[0].y && s[0].x < h[0].x2) && homes.some(h => h[0].y > s[0].y && Math.abs(h[0].size - s[0].size) < 0.3)) homes.push(s); // "4 Music Lab, Lausanne", between two others
  // "5 World Health Organization, Geneva", after the fourth: the numbers go on.
  const nth = s => +s[0].text.match(/^\d{1,2}/)?.[0] || 0;
  for (const s of [...all].sort((a, b) => a[0].y - b[0].y)) if (!homes.includes(s) && s !== who && raisedAt(s[0]) && !about(s) && s.length < 7 && nth(s) > 1 && homes.some(h => nth(h) === nth(s) - 1 && h[0].y < s[0].y && Math.abs(h[0].size - s[0].size) < 0.3 && Math.abs(h[0].x - s[0].x) < 4)) homes.push(s);
  return { who, homes: homes.sort((a, b) => a[0].y - b[0].y) };
}
