// EPUB books and Word files are zip archives. This reads them without a library: the list at the end of the file says what is inside,
// and the browser itself unpacks each part. Nothing is written anywhere, and there are limits, because a small archive can hold a huge file.
const PARTS = 20000, PART = 120e6, ALL = 500e6;
const broken = why => Object.assign(new Error(why), { name: 'ArchiveError' });

export function openZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), names = new TextDecoder(); let end = bytes.length - 22, used = 0;
  while (end >= 0 && end > bytes.length - 65558 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw broken('the archive has no end');
  const n = v.getUint16(end + 10, true), files = new Map(); let at = v.getUint32(end + 16, true);
  if (n > PARTS) throw broken('too many parts');
  for (let i = 0; i < n; i++) {
    if (at + 46 > bytes.length || v.getUint32(at, true) !== 0x02014b50) throw broken('the list of parts is damaged');
    const len = v.getUint16(at + 28, true), name = names.decode(bytes.subarray(at + 46, at + 46 + len));
    files.set(name, { locked: !!(v.getUint16(at + 8, true) & 1), how: v.getUint16(at + 10, true), packed: v.getUint32(at + 20, true), size: v.getUint32(at + 24, true), from: v.getUint32(at + 42, true) });
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  // Some programs write names in other capitals than the ones they use to point at them.
  const lower = new Map([...files.keys()].map(k => [k.toLowerCase(), k])), find = name => files.get(name) || files.get(lower.get(name.toLowerCase()));
  async function read(name) {
    const f = find(name); if (!f) return null;
    if (f.locked) throw Object.assign(new Error(name), { name: 'PasswordException' });
    if (f.from + 30 > bytes.length || v.getUint32(f.from, true) !== 0x04034b50) throw broken(`${name} is damaged`);
    const s = f.from + 30 + v.getUint16(f.from + 26, true) + v.getUint16(f.from + 28, true), raw = bytes.subarray(s, s + f.packed);
    if (raw.length < f.packed) throw broken(`${name} is cut off`);
    if (f.how === 0) return raw; if (f.how !== 8) throw broken(`${name} is packed in an unknown way`);
    const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), got = []; let size = 0;
    try {
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; used += value.length; if (size > PART || used > ALL) { reader.cancel().catch(() => {}); throw broken('too large'); } got.push(value); }
    } catch (e) { throw e.name === 'ArchiveError' ? e : broken(`${name} is damaged`); }
    const out = new Uint8Array(size); let o = 0; for (const p of got) { out.set(p, o); o += p.length; } return out;
  }
  return { names: [...files.keys()], has: name => !!find(name), read, text: async name => { const b = await read(name); return b && decodeXml(b); } };
}
// XML says itself which letters it uses. Without a word about it, it is UTF-8.
export function decodeXml(b) {
  const two = b[0] === 0xff && b[1] === 0xfe || b[0] === 0x3c && !b[1] ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff || !b[0] && b[1] === 0x3c ? 'utf-16be' : null;
  const said = two || new TextDecoder('latin1').decode(b.subarray(0, 120)).match(/^[^<]*<\?xml[^>]*encoding=["']([\w-]+)/)?.[1] || 'utf-8';
  try { return new TextDecoder(said).decode(b); } catch { return new TextDecoder().decode(b); }
}
// Addresses inside an archive: "../images/a%20b.png" seen from "OEBPS/text/ch1.xhtml" is "OEBPS/images/a b.png".
export function pathFrom(base, href) {
  let p = href.split('#')[0]; try { p = decodeURIComponent(p); } catch { /* a stray percent sign belongs to the name */ }
  if (!p) return base; const out = p.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const x of p.split('/')) if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); return out.join('/');
}
