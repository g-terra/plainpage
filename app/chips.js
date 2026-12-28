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
export const ownedNotes = blocks => new Set(blocks.flatMap(b => [...(b.notes || []).map(n => n.id), ...(b.about || [])]));
// The raised numbers and signs after the names of the authors, which point to their addresses. "Lee Jr" in raised letters is no number.
export const numbersIn = b => b.marks.filter(m => m.t === 'sup' && !/\p{L}{2}/u.test(b.text.slice(m.s, m.e))).sort((a, z) => a.s - z.s);
// The addresses of the authors, one to a line: a paragraph can hold several, each behind its raised number.
export function addressesIn(b) {
  const cuts = b.marks.filter(m => m.t === 'sup' && m.s > 0 && /[\s.,;|]$/.test(b.text.slice(0, m.s)) && /^\s*[\p{L}\d]/u.test(b.text.slice(m.e))).map(m => m.s), at = [0, ...cuts, b.text.length];
  return at.slice(1).map((e, i) => b.text.slice(at[i], e).replace(/[\s,;|]+$/, '').trim()).filter(Boolean).map(t => { const k = t.match(/^(?:\d{1,2}(?!\d)|[*∗†‡§¶#✉])\.?\s*(?=\S)/u)?.[0] || ''; return { key: k.trim(), text: t.slice(k.length) }; });
}
// What the sheet about the authors says for one address paragraph: its addresses, then the footnotes that hang on it. The paragraph
// is not on the page, so its footnotes can be read nowhere else.
export const detailsIn = (blocks, id) => [...addressesIn(blocks[id]), ...(blocks[id].notes || []).map(n => ({ key: n.key, text: unnumbered(blocks[n.id]) }))];
// A footnote opened from its own button needs no number: "1Growth mindset" reads as "Growth mindset". The raised number is
// marked in the text, so "8" and "33% analyzing" are told apart even when they are printed without a space.
export function unnumbered(b) {
  const sup = b.marks?.find(m => m.t === 'sup' && m.s === 0 && m.e < 4); if (sup) return b.text.slice(sup.e).trimStart();
  return b.text.replace(/^\s*(?:\d{1,2}(?![\d%]|[.,]\d)|[*†‡§¶]+)[.)]?\s*(?=\S)/u, '');
}
