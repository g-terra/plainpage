// Add a pen highlight. Going over a plain highlight of the same kind extends it instead of stacking a second one.
export function addMark(marks, ranges, kind, id) {
  if (ranges.length === 1) {
    let { block, s, e } = ranges[0]; const mine = marks.filter(m => m.block === block && m.kind === kind);
    if (mine.some(m => m.s <= s && m.e >= e)) return marks;
    const size = i => marks.filter(m => m.id === i).length;
    const eat = mine.filter(m => m.s < e && m.e > s && !m.note && !m.ink && size(m.id) === 1);
    for (const m of eat) { s = Math.min(s, m.s); e = Math.max(e, m.e); }
    return [...marks.filter(m => !eat.includes(m)), { block, s, e, id, kind, last: true }];
  }
  return [...marks, ...ranges.map((r, i) => ({ ...r, id, kind, last: i === ranges.length - 1 }))];
}
// After an article is rebuilt its paragraphs are renumbered; find each marked passage again by its words.
export function remap(marks, before, after) {
  const home = new Map();
  return marks.map(m => {
    const old = before[m.block], words = old?.text.slice(m.s, m.e) || ''; let at = home.get(m.block);
    if (at === undefined) { at = after.findIndex(b => b.text === old?.text); home.set(m.block, at); }
    if (at >= 0) return { ...m, block: at };
    const near = after.filter(b => words && b.text.includes(words)).sort((a, b) => Math.abs(a.id - m.block) - Math.abs(b.id - m.block))[0];
    if (near) { const s = near.text.indexOf(words); return { ...m, block: near.id, s, e: s + words.length }; }
    const block = Math.min(m.block, after.length - 1); return { ...m, block, s: 0, e: Math.min(m.e - m.s, after[block].text.length), moved: true };
  });
}
export const touching = (marks, ranges) => [...new Set(marks.filter(m => ranges.some(r => r.block === m.block && m.s < r.e && m.e > r.s)).map(m => m.id))];
