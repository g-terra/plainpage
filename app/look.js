// The look back. When the article is built, this compares it with the printed pages: is every row of a table inside a picture, does
// every caption have its picture? It names what is missing and where it stands. convert.js then builds the article once more with that
// in hand, and keeps the second version only if fewer things are missing. It never changes a word.

const LABEL = /^[◂◀▸▶►◄]?\s*(?:extended data |suppl(?:ementa(?:ry|l)|\.)? )?(?:fig(?:ure|ura)?|tab(?:le|ela)|scheme|graph|chart|algorithm|box)\.?[\s-]*(?:(?:[A-Z]{1,2}[.-]?)?\d+[a-z]?|[IVX]+|▯)(?:\s*[.:|–—]|\s+(?=\p{Lu})|\s*$)/iu, ONLY = /^(?:figure|table|scheme|graph|chart)[.:]\s+(?=\p{Lu})/iu, ELSEWHERE = /\((?:see|continued)[^()]{0,40} (?:previous|next) page\W*\)?\W*$/i, TABLE = /^\W*(?:extended data |suppl\S* )?tab/i;
const letters = t => (t.match(/[\p{L}\d]/gu) || []).length, mid = l => l.y - l.size * 0.35, area = q => (q.x2 - q.x) * (q.y2 - q.y);
const inside = (q, l, slack = 3) => { const x = (l.x + l.x2) / 2; return x > q.x - slack && x < q.x2 + slack && mid(l) > q.y - 1 && mid(l) < q.y2 + 1; };
const over = (a, b) => Math.min(a.x2, b.x2) - Math.max(a.x, b.x), narrow = (a, b) => Math.min(a.x2 - a.x, b.x2 - b.x), meets = (a, b) => over(a, b) > 0 && a.y < b.y2 && a.y2 > b.y;
const prose = l => l.odds[0] > 0.6 && l.cells < 2 && (l.text.match(/(?:^|\s)\p{Ll}{2,}(?=[\s,.;:]|$)/gu) || []).length > 5;
const round = ls => ({ x: Math.min(...ls.map(l => l.x)), x2: Math.max(...ls.map(l => l.x2)), y: Math.min(...ls.map(l => l.high)), y2: Math.max(...ls.map(l => l.low)) });
const join = (a, b) => ({ x: Math.min(a.x, b.x), x2: Math.max(a.x2, b.x2), y: Math.min(a.y, b.y), y2: Math.max(a.y2, b.y2) });

// Where did each printed line go? `text`, `caption`, `ref`, `note`, `picture` (it stands inside one) or `gone`.
function places({ blocks, pages, lines }) {
  const to = new Map(), pics = pages.map(() => []);
  for (const b of blocks) {
    if (b.crop) pics[b.crop.page - 1]?.push({ ...(b.crop.as && pages[b.crop.page - 1].turn ? b.crop.as : b.crop), aside: b.crop.as && !pages[b.crop.page - 1].turn, block: b, named: !!b.text.trim() && b.type !== 'math' && !(b.text.length < 70 && ELSEWHERE.test(b.text)) });
    for (const l of b.ls || []) to.set(l, ['note', 'ref'].includes(b.type) ? b.type : b.crop ? 'caption' : 'text');
  }
  for (const l of lines) if (!to.has(l)) to.set(l, pics[l.page - 1].some(q => !q.aside && inside(q, l)) ? 'picture' : 'gone');
  return { to, pics };
}

// The lines of a caption, from its first one down to the next white, the next caption or the picture.
function captionFrom(l, page, body) {
  const cap = [l], bare = !letters(l.text.replace(LABEL, '')); if (/^\W*algorithm/i.test(l.text)) return cap;
  for (const n of page.lines.filter(n => n !== l && n.y > l.y - 1 && over(n, l) > -l.size * 2).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const q = cap.at(-1), gap = n.y - q.y, first = cap.length === 1;
    if (Math.abs(n.y - l.y) < 1.5 && n.x > l.x2 - 1 && n.x - l.x2 < l.size * 2.5) { cap.push(n); continue; }
    if (gap < 1.5) { if (n.x > q.x2 - 1 && n.x - q.x2 < n.size * 3) cap.push(n); continue; }
    const usual = cap.length > 2 ? q.y - cap.at(-2).y : 0;
    if (LABEL.test(n.text) || n.cells > 2 || n.odds[5] > 0.5 || gap > Math.max(q.size, n.size) * (first && bare ? 2.4 : 1.9) || usual > 2 && gap > usual * 1.35) break;
    if (!(first && bare) && Math.abs(n.size - q.size) > 0.7) break;
    if (!(first && bare) && Math.abs(n.x - (cap[1] || l).x) > body * 3) break; // a label can stand alone in the middle
    cap.push(n);
  }
  return cap;
}

export function look(built) {
  const { pages, body } = built, { to, pics } = places(built), areas = [], shown = l => ['text', 'note', 'gone', 'ref'].includes(to.get(l));
  let missing = 0, text = 0, gone = 0; for (const l of built.lines) { if (to.get(l) === 'text' && l.odds[0] > 0.9) text += letters(l.text); if (to.get(l) === 'gone' && l.odds[8] < 0.5) gone += letters(l.text); }
  const heads = pages.map(p => p.lines.filter(l => (LABEL.test(l.text) || ONLY.test(l.text) && l.odds[4] > 0.8) && !ELSEWHERE.test(l.text) && ['text', 'note', 'gone'].includes(to.get(l)) && !l.margin && !(l.odds[0] > 0.8 && /^\p{Ll}/u.test(l.text.replace(LABEL, '').trim()))));
  const named = new Set(); // captions that have found their picture

  // 1. Rows of a table that stand in the text, in the notes or nowhere.
  pages.forEach((p, n) => {
    const seeds = p.lines.filter(l => shown(l) && l.odds[5] > 0.5 && !l.cap && !l.ref && !prose(l) && !LABEL.test(l.text) && letters(l.text)).sort((a, b) => a.y - b.y), groups = [];
    for (const l of seeds) {
      const g = groups.find(g => { const q = g.box, gap = l.high - q.y2; return gap < l.size * 3 && over(q, l) > -l.size * 4 && !p.lines.some(o => prose(o) && to.get(o) === 'text' && over(o, l) > 0 && o.y > q.y2 && o.y < l.y); });
      if (g) { g.ls.push(l); g.box = join(g.box, round([l])); } else groups.push({ ls: [l], box: round([l]) });
    }
    const found = [];
    for (const g of groups) {
      if (new Set(g.ls.map(l => Math.round(l.y / 3))).size < 2 || g.ls.reduce((s, l) => s + letters(l.text), 0) < 40) continue;
      if (g.ls.every(l => to.get(l) === 'note' && l.cells < 2) && /^\W*\d{0,2}\W*\p{L}{4}/u.test(g.ls[0].text) && g.ls[0].y > p.height * 0.7) continue; // a footnote
      let q = g.box, kind = 'table'; const cap = [];
      for (let again = 0; again < 6; again++) {
        const was = JSON.stringify(q), near = body * 1.6;
        for (const l of p.lines) if (!inside(q, l) && !l.cap && !prose(l) && shown(l) && to.get(l) !== 'ref' && over(q, l) > 0 && l.low > q.y - near && l.high < q.y2 + near && (l.odds[5] > 0.3 || l.cells > 1) && !LABEL.test(l.text)) q = join(q, round([l]));
        for (const a of p.art || []) if (!a.image && a.y2 - a.y < 3 && a.x2 - a.x > (q.x2 - q.x) * 0.3 && over(q, a) > (a.x2 - a.x) * 0.5 && a.y > q.y - near * 1.4 && a.y2 < q.y2 + near * 1.4 && !p.lines.some(l => prose(l) && over(l, q) > 0 && (mid(l) > a.y && mid(l) < q.y || mid(l) < a.y && mid(l) > q.y2))) q = join(q, a);
        // A part of the same table that is a picture already.
        for (const c of pics[n]) if (!c.aside && c.block.type === 'table' && over(q, c) > narrow(q, c) * 0.6 && c.y < q.y2 + body * 2.5 && c.y2 > q.y - body * 2.5 && !p.lines.some(l => over(l, q) > 0 && (prose(l) || LABEL.test(l.text)) && (mid(l) > c.y2 && mid(l) < q.y || mid(l) < c.y && mid(l) > q.y2))) { q = join(q, c); if (c.named && !cap.length) cap.push(...(c.block.ls || [])); }
        // The upper part of a figure, whose lower part is a picture with its caption.
        for (const c of pics[n]) if (!c.aside && c.block.type === 'figure' && c.named && over(q, c) > narrow(q, c) * 0.6 && q.y2 < c.y + body && c.y - q.y2 < body * 4 && c.block.ls?.[0]?.y > c.y2 - body && !p.lines.some(l => over(l, q) > 0 && (prose(l) || LABEL.test(l.text)) && mid(l) > q.y2 && mid(l) < c.y)) { q = join(q, c); kind = 'figure'; cap.splice(0, cap.length, ...c.block.ls); }
        if (JSON.stringify(q) === was) break;
      }
      const text = p.lines.filter(l => prose(l) && l.odds[0] > 0.8 && to.get(l) === 'text' && inside(q, l)); if (text.length > 1) continue;
      if (found.some(o => meets(o.crop, q))) { const o = found.find(o => meets(o.crop, q)); o.crop = { ...o.crop, ...join(o.crop, q) }; continue; }
      if (!cap.length) {
        const h = heads[n].filter(l => (TABLE.test(l.text) || /^algo|^box/i.test(l.text)) && !named.has(l) && over(l, q) > -body * 2).map(l => ({ l, cap: captionFrom(l, p, body).filter(o => !inside(q, o, -1) || o === l) })).filter(({ l, cap }) => l.y < q.y + body * 1.5 && q.y - cap.at(-1).low < body * 3 || l.high > q.y2 - 2 && l.high - q.y2 < body * 3).sort((a, b) => Math.abs(a.l.y - q.y) - Math.abs(b.l.y - q.y))[0];
        if (h) { cap.push(...h.cap); named.add(h.l); const end = h.cap.at(-1); if (end.y > q.y && end.y < q.y2 - body * 2) q = { ...q, y: end.low + 1 }; }
      }
      missing += g.ls.length; found.push({ kind, crop: { page: n + 1, ...q }, cap });
    }
    areas.push(...found);
  });

  // The parts of a chart right above the caption of a figure are that figure.
  heads.forEach((hs, n) => { for (const l of hs) {
    if (TABLE.test(l.text) || named.has(l)) continue; const p = pages[n], cap = captionFrom(l, p, body), box = round(cap), mine = []; let top = box.y;
    for (const a of areas.filter(a => a.crop.page === n + 1 && !a.cap.length && a.crop.y2 < box.y + body).sort((a, b) => b.crop.y2 - a.crop.y2)) if (over(a.crop, box) > narrow(a.crop, box) * 0.4 && top - a.crop.y2 < body * 6 && !p.lines.some(o => prose(o) && to.get(o) === 'text' && over(o, box) > 0 && o.y > a.crop.y2 && o.y < top)) { mine.push(a); top = a.crop.y; }
    if (!mine.length) continue; let q = mine.map(a => a.crop).reduce(join);
    for (let i = 0; i < 3; i++) for (const a of p.art || []) if (meets(q, a) && a.y2 < box.y + 2 && area(a) < p.width * p.height * 0.5) q = join(q, a);
    for (const o of p.lines) if (!cap.includes(o) && !prose(o) && o.text.length < 40 && shown(o) && over(o, q) > 0 && o.low > q.y - body * 2.5 && o.high < q.y) q = join(q, round([o]));
    areas.splice(0, areas.length, ...areas.filter(a => !mine.includes(a)), { kind: 'figure', crop: { page: n + 1, x: q.x, x2: q.x2, y: q.y, y2: q.y2 }, cap }); named.add(l); missing += 3;
  } });
  // 2. Captions with no picture, and pictures with no caption.
  const free = pics.map((ps, n) => ps.filter(q => !q.named && !q.aside && ['figure', 'table'].includes(q.block.type) && !areas.some(a => a.crop.page === n + 1 && meets(a.crop, q))));
  heads.forEach((hs, n) => { for (const l of hs) {
    if (named.has(l)) continue; const p = pages[n], cap = captionFrom(l, p, body), box = round(cap);
    const here = free[n].filter(q => !q.taken && over(box, q) > narrow(box, q) * 0.3).map(q => ({ q, gap: Math.max(box.y - q.y2, q.y - box.y2, 0) })).filter(({ q, gap }) => gap < body * 6 && !p.lines.some(o => !cap.includes(o) && prose(o) && to.get(o) === 'text' && over(o, box) > 0 && (o.y > q.y2 && o.y < box.y || o.y > box.y2 && o.y < q.y))).sort((a, b) => a.gap - b.gap)[0]?.q;
    // Its picture can fill the page before or after.
    const far = here || hs.length > 1 ? null : [n + 1, n - 1].flatMap(k => (free[k] || []).filter(q => !q.taken && area(q) > pages[k].width * pages[k].height * 0.15 && !heads[k].length).map(q => ({ ...q, q, k })))[0], q = here || far?.q;
    missing += 3; if (!q) {
      // Two pictures side by side were cut out as one, and only one of their captions came along. It keeps both.
      const c = pics[n].find(c => c.named && !c.aside && box.y > c.y2 - body && box.y - c.y2 < body * 3 && over(box, c) > (box.x2 - box.x) * 0.8 && c.block.ls?.length && c.block.ls.every(o => o.page === n + 1) && Math.abs(c.block.ls[0].y - l.y) < body * 3 && over(round(c.block.ls), box) < 1 && !areas.some(a => a.crop.page === n + 1 && meets(a.crop, c)));
      if (c) { named.add(l); areas.push({ kind: c.block.type, crop: { page: n + 1, x: c.x, x2: c.x2, y: c.y, y2: c.y2 }, cap: [...c.block.ls, ...cap].sort((a, b) => Math.abs(a.x - b.x) > body * 3 ? a.x - b.x : a.y - b.y) }); }
      continue;
    }
    q.taken = true; named.add(l); areas.push({ kind: q.block.type === 'table' && !TABLE.test(l.text) ? 'figure' : q.block.type, crop: { page: (here ? n : far.k) + 1, x: q.x, x2: q.x2, y: q.y, y2: q.y2 }, cap });
  } });
  // 3. Captions that lost a part of themselves: the label alone, or a line that went to the notes.
  pics.forEach((ps, n) => { for (const q of ps) {
    const ls = q.block.ls || [], l = ls.find(l => l.page === n + 1 && LABEL.test(l.text)); if (!q.named || q.aside || !l || areas.some(a => a.crop.page === n + 1 && meets(a.crop, q))) continue;
    const bare = !letters(q.block.text.replace(LABEL, '')), low = Math.max(...ls.filter(o => o.page === n + 1).map(o => o.y)), more = captionFrom(l, pages[n], body).filter(o => !ls.includes(o) && ['text', 'note'].includes(to.get(o)) && !inside(q, o, -1));
    const lost = bare ? more : more.filter(o => o.y < low - 1 || o.odds[4] > 0.5); if (!lost.length || !bare && lost.some(o => o.odds[0] > 0.6)) continue;
    missing += lost.length; areas.push({ kind: q.block.type, crop: { page: n + 1, x: q.x, x2: q.x2, y: q.y, y2: q.y2 }, cap: [...ls, ...lost].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x) });
  } });
  return { missing, text, gone, areas: areas.map(a => ({ ...a, cap: a.cap.map(({ page, x, y, text }) => ({ page, x, y, text })) })) };
}

// The names of the authors, when they went to the notes: they go back under the title. `blocks` and `notes` are changed in place.
const WORDY = /\b(?:universi|institut|depart|hospital|college|school|centre|center|laborator|faculty|road|street|journal|licen[cs]e|copyright|cite|citation|correspond|abbreviat|key ?words?|editor|reviewe[dr]|received|accepted|published|author|access|article)/i, NAME = /^(?:(?:de|da|dos|del|van|von|der|den|di|la|le|el|al|bin|ibn|ten|ter)\s+)*\p{Lu}[\p{L}.'’‐–-]*(?:\s+(?:(?:de|da|dos|del|van|von|der|den|di|la|le|el|al|bin|ibn|ten|ter|y|e)\s+)*\p{Lu}[\p{L}.'’‐–-]*){1,4}$/u;
const plain = b => { let t = '', at = 0; for (const m of [...b.marks].filter(m => m.t === 'sup').sort((a, b) => a.s - b.s)) { if (m.s < at) continue; t += b.text.slice(at, m.s) + ' '; at = m.e; } return t + b.text.slice(at); };
export function namesIn(b) {
  if (b.text.length > 1500) return [];
  const all = plain(b).replace(/[\d*†‡§¶#▯]+/g, ' ').split(/[,;|&·•]|\band\b/).map(t => t.replace(/\s+/g, ' ').trim()).filter(t => letters(t) > 2 && !/^(?:M\.?D\.?|Ph\.?D\.?|M\.?Sc\.?|B\.?Sc\.?|MPH|MBBS|RN|Dr\.?|Prof\.?|Jr\.?)(?:\s+\p{Ll})?$/u.test(t));
  const end = all.findIndex(t => WORDY.test(t)), parts = end < 0 ? all : all.slice(0, end); if (end >= 0 && end < 3) return []; // the addresses can follow the names
  const names = parts.map(t => t.replace(/(?:\s+\p{Ll})+$/u, '')).filter(t => NAME.test(t) && /\p{Ll}{2}/u.test(t)); if (names.filter(t => / \p{Lu}{1,3}$/u.test(t) || / (?:\p{Lu}\.){1,3}$/u.test(t)).length > names.length * 0.4) return []; // "Lima A, Silva J" is how a citation writes them
  return names.length >= parts.length * 0.75 ? names : [];
}
export function namesBack(blocks, notes) {
  const at = blocks.findIndex(b => b.type === 'title'); if (at < 0) return;
  const lists = notes.filter(b => b.page === blocks[at].page && b.boxes.length && !b.crop).map(b => ({ b, names: namesIn(b) })).filter(o => o.names.length), first = lists.filter(o => o.names.length > 1).sort((a, b) => b.names.length - a.names.length)[0]; if (!first) return;
  const flat = t => t.toLowerCase().replace(/[^\p{L}]/gu, ''), said = flat(blocks.filter(b => b.page < blocks[at].page + 2 && !['ref', 'note'].includes(b.type)).slice(0, 30).map(b => b.text).join(' ')), known = n => said.includes(flat(n));
  if (first.names.filter(known).length > first.names.length * 0.4) return;
  // The other pieces of the same list, close above or below it.
  const near = [first.b], q = b => ({ x: Math.min(...b.boxes.map(r => r.x)), x2: Math.max(...b.boxes.map(r => r.x2)), y: Math.min(...b.boxes.map(r => r.y)), y2: Math.max(...b.boxes.map(r => r.y2)) });
  for (let more = true; more;) { more = false; for (const { b, names } of lists) if (!near.includes(b) && !names.every(known) && near.some(n => { const a = q(n), c = q(b); return Math.abs(a.x - c.x) < 12 && c.y - a.y2 < 14 && a.y - c.y2 < 14; })) { near.push(b); more = true; } }
  near.sort((a, b) => q(a).y - q(b).y); for (const b of near) { notes.splice(notes.indexOf(b), 1); b.type = 'para'; for (const k of ['side', 'aside', 'last', 'first', 'after']) delete b[k]; }
  blocks.splice(at + 1, 0, ...near); return near;
}
