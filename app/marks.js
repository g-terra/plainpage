// Add a highlight. There is one kind; marks saved by older versions still carry the name of another, which is not looked at.
// Going over a highlight without a note extends it instead of stacking a second one. One with a note is never swallowed.
export function addMark(marks, ranges, id) {
  if (ranges.every(r => marks.some(m => m.block === r.block && m.s <= r.s && m.e >= r.e))) return marks;
  const group = i => marks.filter(m => m.id === i), eaten = new Set(), out = ranges.map(r => ({ ...r }));
  for (const i of new Set(marks.map(m => m.id))) {
    const g = group(i); if (g.some(m => m.note || m.ink)) continue;
    // One passage joins what it touches. Several that belong together only go when all of them are covered.
    const r = g.length === 1 && out.find(r => r.block === g[0].block && g[0].s < r.e && g[0].e > r.s);
    if (r) { r.s = Math.min(r.s, g[0].s); r.e = Math.max(r.e, g[0].e); eaten.add(i); }
    else if (g.length > 1 && g.every(m => ranges.some(r => r.block === m.block && r.s <= m.s && r.e >= m.e))) eaten.add(i);
  }
  return [...marks.filter(m => !eaten.has(m.id)), ...out.map((r, i) => ({ ...r, id, kind: 'key', last: i === out.length - 1 }))];
}
// After an article is rebuilt its paragraphs are renumbered; find each marked passage again by its words.
export function remap(marks, before, after) {
  const home = new Map();
  return marks.map(m => {
    const old = before[m.block], words = old?.text.slice(m.s, m.e) || ''; let at = home.get(m.block);
    if (at === undefined) { at = -1; after.forEach((b, i) => { if (b.text === old?.text && (at < 0 || Math.abs(i - m.block) < Math.abs(at - m.block))) at = i; }); home.set(m.block, at); }
    if (at >= 0) return { ...m, block: at };
    const near = after.filter(b => words && b.text.includes(words)).sort((a, b) => Math.abs(a.id - m.block) - Math.abs(b.id - m.block))[0];
    if (near) { const s = near.text.indexOf(words); return { ...m, block: near.id, s, e: s + words.length }; }
    const block = Math.min(m.block, after.length - 1); return { ...m, block, s: 0, e: Math.min(m.e - m.s, after[block].text.length), moved: true };
  });
}
export const touching = (marks, ranges) => [...new Set(marks.filter(m => ranges.some(r => r.block === m.block && m.s < r.e && m.e > r.s)).map(m => m.id))];
