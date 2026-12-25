// Small helpers for references and footnotes in the text. Pure functions, tested in Node.
const PART_OF_SENTENCE = /(?:^|\s)(?:in|by|from|of|see|with|to|e\.g\.,?|cf\.)\s$/i;
// The stretch of text to leave out when references are hidden, with the space before it when nothing needs that space.
// Null when the sentence needs the words, as in "as shown in [12]".
export function hidden(text, c) {
  if (PART_OF_SENTENCE.test(text.slice(0, c.s))) return null;
  let s = c.s; if (c.e >= text.length || /[\s.,;:!?)]/.test(text[c.e])) while (s > 0 && text[s - 1] === ' ') s--;
  return { s, e: c.e };
}
// Footnotes that some paragraph points to. Only these can be folded or hidden: the others have no place to open from.
export const ownedNotes = blocks => new Set(blocks.flatMap(b => (b.notes || []).map(n => n.id)));
// A footnote opened from its own button needs no number: "1Growth mindset" reads as "Growth mindset". The raised number is
// marked in the text, so "8" and "33% analyzing" are told apart even when they are printed without a space.
export function unnumbered(b) {
  const sup = b.marks?.find(m => m.t === 'sup' && m.s === 0 && m.e < 4); if (sup) return b.text.slice(sup.e).trimStart();
  return b.text.replace(/^\s*(?:\d{1,2}(?![\d%]|[.,]\d)|[*†‡§¶]+)[.)]?\s*(?=\S)/u, '');
}
