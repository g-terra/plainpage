// Reading progress. Pure functions: no page access, so they can be tested in Node.
// Progress counts the blocks a reader has turned past, so jumping ahead through the contents never counts as reading.
const BACK = /^(?:[\dA-Z]{1,2}[.\s]+)?(references|bibliography|works cited|literature cited|referências|acknowledge?ments?|author contributions?|funding|declarations|competing interests|conflicts? of interest|additional information|data availability|footnotes|appendix\b.*)\.?$/i;
const words = b => b.crop || b.img ? 30 : b.text.split(/\s+/).length;

// Everything except references, footnotes and other back matter. If that leaves nothing, the whole text counts.
export function mainBlocks(data) {
  const main = data.sections.filter(s => !BACK.test(s.title.trim())).flatMap(s => data.blocks.slice(s.from, s.to + 1)).filter(b => b.type !== 'ref' && b.type !== 'note');
  return main.length ? main : data.blocks;
}
export function readShare(data, seen) {
  const has = new Set(seen), main = mainBlocks(data), all = main.reduce((n, b) => n + words(b), 0) || 1;
  return main.reduce((n, b) => n + (has.has(b.id) ? words(b) : 0), 0) / all;
}
export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
