// Plain text files. The only structure is the blank line, so nothing else is made up: no chapters, no headings.
import { finish, plainName } from './shape.js';

// The letters of the file. A mark at the start decides, then UTF-8, which hardly ever fits by accident. Otherwise the reader has to say.
export const ENCODINGS = [['windows-1252', 'Western Europe'], ['windows-1250', 'Central Europe'], ['windows-1251', 'Cyrillic'], ['windows-1253', 'Greek'], ['windows-1254', 'Turkish'], ['shift_jis', 'Japanese'], ['gb18030', 'Chinese'], ['euc-kr', 'Korean']];
export function decodeText(b, said) {
  if (said) return new TextDecoder(said).decode(b);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const some = b.subarray(0, 4000), zeros = [0, 0]; some.forEach((x, i) => { if (!x) zeros[i % 2]++; });
  if (zeros[1] > some.length * 0.3 && !zeros[0]) return new TextDecoder('utf-16le').decode(b); if (zeros[0] > some.length * 0.3 && !zeros[1]) return new TextDecoder('utf-16be').decode(b);
  if (zeros[0] + zeros[1]) throw Object.assign(new Error('not text'), { name: 'BinaryError' });
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { throw Object.assign(new Error('unknown letters'), { name: 'EncodingError' }); }
}
export function readText(src, name) {
  const lines = src.replace(/\r\n?|\u2028|\u0085/g, '\n').replace(/[\f\v]/g, '\n\n').split('\n').map(l => l.replace(/\s+$/, '')), blocks = [];
  // Without a blank line anywhere, or with lines far longer than a screen, every line is a paragraph.
  const full = lines.filter(Boolean), long = full.filter(l => l.length > 120).length, each = long > full.length * 0.3 || !lines.some((l, i) => !l && i && lines.slice(i).some(Boolean)) && full.some(l => l.length > 90);
  let cur = [], gap = 0; const wide = [...full].map(l => l.length).sort((a, b) => a - b)[Math.floor(full.length * 0.9)] || 0;
  const close = () => {
    if (!cur.length) return; const more = gap > 1 && blocks.length ? { gap: true } : {}, indent = cur.every(l => /^(?: {4}|\t)/.test(l));
    // Lines cut at the same width belong together. Short lines, such as an address or a poem, stay lines.
    const wrapped = cur.length > 1 && wide > 40 && wide < 121 && cur.slice(0, -1).every((l, i) => l.length + 1 + cur[i + 1].trimStart().split(' ')[0].length > wide - 8);
    const text = indent && cur.length > 1 && !wrapped ? cur.join('\n') : cur.map(l => l.trim()).join(wrapped ? ' ' : '\n'); blocks.push({ type: 'para', text, marks: [], ...(text.includes('\n') ? { lines: true } : {}), ...more }); cur = []; gap = 0;
  };
  for (const l of lines) { if (!l) { close(); gap++; } else { if (each) close(); cur.push(l); } } close();
  const title = plainName(name);
  // Long texts are cut into parts for speed. Their names only say where they start.
  return finish(blocks, { title, named: S => S.forEach((s, i) => { s.title = i ? `From paragraph ${s.from + 1}` : S.length > 1 ? 'From the start' : title; }) });
}
