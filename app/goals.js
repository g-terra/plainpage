// Reading progress and optional goals. Pure functions: no page access, so they can be tested in Node.
// Progress counts the blocks a reader has turned past, so jumping ahead through the contents never counts as reading.
const BACK = /^(?:[\dA-Z]{1,2}[.\s]+)?(references|bibliography|works cited|literature cited|referências|acknowledge?ments?|author contributions?|funding|declarations|competing interests|conflicts? of interest|additional information|data availability|footnotes|appendix\b.*)\.?$/i;
const PACE = 140; // words a minute, only used to size the parts; the reader never sees a time
const words = b => b.crop ? 30 : b.text.split(/\s+/).length;

// Everything except references, footnotes and other back matter. If that leaves nothing, the whole text counts.
export function mainBlocks(data) {
  const main = data.sections.filter(s => !BACK.test(s.title.trim())).flatMap(s => data.blocks.slice(s.from, s.to + 1)).filter(b => b.type !== 'ref' && b.type !== 'note');
  return main.length ? main : data.blocks;
}
export function readShare(data, seen) {
  const has = new Set(seen), main = mainBlocks(data), all = main.reduce((n, b) => n + words(b), 0) || 1;
  return main.reduce((n, b) => n + (has.has(b.id) ? words(b) : 0), 0) / all;
}
// Split into short, medium or long parts (`minutes` is 3, 5 or 10), only between paragraphs, and at a heading when one is near.
export function partsOf(data, minutes) {
  const want = minutes * PACE, parts = []; let cur = null, name = '';
  for (const b of mainBlocks(data)) {
    const last = cur?.blocks.at(-1), head = b.type === 'heading';
    const canCut = cur && last.type !== 'heading' && last.type !== 'title' && !b.crop;
    if (canCut && (cur.words >= want || (head && cur.words >= want * 0.6))) cur = null;
    if (head) name = b.text;
    if (!cur) parts.push(cur = { title: name || 'First page', blocks: [], words: 0 });
    cur.blocks.push(b); cur.words += words(b);
  }
  const z = parts.at(-1);
  if (parts.length > 1 && z.words < want * 0.4) { parts.pop(); parts.at(-1).blocks.push(...z.blocks); parts.at(-1).words += z.words; }
  return parts.map(p => ({ title: p.title, from: p.blocks[0].id, ids: p.blocks.map(b => b.id), words: p.words }));
}
export const isDone = (part, seen) => { const has = new Set(seen); return part.ids.every(i => has.has(i)); };
// How much of a part lies before this place: block `id`, character `at`. It follows the page on screen, not what was read before.
export function partShare(data, part, id, at = 0) {
  const before = part.ids.reduce((n, i) => n + (i < id ? words(data.blocks[i]) : 0), 0), b = data.blocks[id];
  return (before + (part.ids.includes(id) && b.text ? words(b) * Math.min(1, at / b.text.length) : 0)) / part.words;
}
export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// "Keep reading or stop here?" is asked once in a session. A new session starts when the reader left the app and came back,
// and at least an hour has passed since the question was last asked.
export const mayAsk = (last, cameBack, now) => cameBack && !(now - last < 3600000);
// Count finished parts for today. A star, once earned, stays even if the goal is raised later.
export function addDone(days, key, n, goal) {
  const old = days[key] || { n: 0, star: false }, total = old.n + n;
  return { days: { ...days, [key]: { n: total, star: old.star || total >= goal } }, newStar: !old.star && total >= goal };
}
// Days in a row on which the goal was reached. Today counts once it is reached; until then the streak is still open, not lost.
export function streakOf(days, now) {
  const on = back => days[dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back))]?.star; let n = 0, best = 0, run = 0, prev = null;
  for (let i = on(0) ? 0 : 1; on(i); i++) n++;
  for (const k of Object.keys(days).filter(k => days[k].star).sort()) { const [y, m, d] = k.split('-').map(Number); run = prev === dayKey(new Date(y, m - 1, d - 1)) ? run + 1 : 1; prev = k; best = Math.max(best, run); }
  return { now: n, best, today: !!on(0) };
}
export function lastWeek(days, now) {
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i); return { date: d, today: i === 6, n: 0, star: false, ...days[dayKey(d)] }; });
}
