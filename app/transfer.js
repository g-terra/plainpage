// The whole library in one file: a short mark, the length of a JSON header, the header, then the PDFs one after another.
import { remap } from './marks.js';
const MARK = 'PLAINPAGE-LIBRARY-1\n';
export function pack(items, extra = {}) {
  const head = new TextEncoder().encode(JSON.stringify({ ...extra, docs: items.map(({ doc, bytes }) => ({ doc, size: bytes.length })) }));
  const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length);
  return new Blob([MARK, len, head, ...items.map(i => i.bytes)], { type: 'application/octet-stream' });
}
export async function unpack(blob) {
  const n = MARK.length, start = new Uint8Array(await blob.slice(0, n + 4).arrayBuffer());
  if (start.length < n + 4 || new TextDecoder().decode(start.subarray(0, n)) !== MARK) throw new Error('This is not a Plainpage library file.');
  const size = new DataView(start.buffer).getUint32(n); let at = n + 4 + size;
  const head = JSON.parse(await blob.slice(n + 4, at).text());
  const ok = d => d && typeof d.id === 'string' && typeof d.title === 'string' && Array.isArray(d.data?.blocks) && Array.isArray(d.data?.sections) && Array.isArray(d.marks) && d.pos;
  const list = head.docs.map(({ doc, size }) => { const item = { doc, file: blob.slice(at, at + size), size }; at += size; return item; });
  if (at !== blob.size || !list.every(i => ok(i.doc))) throw new Error('This library file is incomplete. Save it again and retry.');
  return { ...head, docs: list.map(({ doc, file }) => ({ doc, bytes: async () => new Uint8Array(await file.arrayBuffer()) })) };
}
// The same article on both sides: keep everything the reader made, and the place where they read last.
export function mergeDoc(a, b) {
  const [now, old] = a.opened >= b.opened ? [a, b] : [b, a];
  const same = now.v === old.v, ids = new Set(now.marks.map(m => m.id));
  const extra = old.marks.filter(m => !ids.has(m.id)), marks = same ? extra : remap(extra, old.data.blocks, now.data.blocks);
  const seenText = new Set((old.seen || []).map(i => old.data.blocks[i]?.text));
  const seen = [...new Set([...(now.seen || []), ...now.data.blocks.filter(x => seenText.has(x.text)).map(x => x.id)])];
  const have = new Set((now.notebook || []).map(p => JSON.stringify(p.ink)));
  const notebook = [...(now.notebook || []).filter(p => p.ink.length), ...(old.notebook || []).filter(p => p.ink.length && !have.has(JSON.stringify(p.ink)))];
  return { ...now, marks: [...now.marks, ...marks], notebook, ...(now.seen || old.seen ? { seen } : {}) };
}
export function mergeDays(a, b) {
  const out = { ...a }; for (const [k, d] of Object.entries(b || {})) out[k] = { n: Math.max(d.n, out[k]?.n || 0), star: d.star || out[k]?.star || false }; return out;
}
