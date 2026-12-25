// One paragraph at a time: a title is never shown alone. It comes with the text under it, or with the text before it at the end of a section.
const isHead = b => b.type === 'title' || b.type === 'heading';
export function unitsOf(blocks) {
  const out = []; let open = false;
  for (const b of blocks) { if (open) out.at(-1).push(b); else out.push([b]); open = isHead(b); }
  if (out.length > 1 && out.at(-1).every(isHead)) out.at(-2).push(...out.pop());
  return out;
}
