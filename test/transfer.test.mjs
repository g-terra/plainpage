import test from 'node:test'; import assert from 'node:assert/strict';
import { pack, unpack, mergeDoc, mergeDays } from '../app/transfer.js';
const doc = (o = {}) => ({ id: 'a', title: 'Título', v: 1, opened: 1, pos: { sec: 0, block: 0, pct: 0 }, marks: [], data: { blocks: [{ id: 0, text: 'one' }, { id: 1, text: 'two' }], sections: [] }, ...o });
test('a library survives the round trip byte for byte', async () => {
  const bytes = [new Uint8Array([0, 255, 10, 13]), new Uint8Array(5000).fill(7)];
  const r = await unpack(pack([{ doc: doc(), bytes: bytes[0] }, { doc: doc({ id: 'b' }), bytes: bytes[1] }], { days: { x: 1 } }));
  assert.deepEqual(r.days, { x: 1 }); assert.equal(r.docs[0].doc.title, 'Título'); for (const i of [0, 1]) assert.deepEqual(await r.docs[i].bytes(), bytes[i]);
});
test('other files and cut-off files are refused', async () => {
  await assert.rejects(unpack(new Blob(['%PDF-1.7 something else entirely'])), /not a Plainpage/); await assert.rejects(unpack(new Blob([''])), /not a Plainpage/);
  const b = pack([{ doc: doc(), bytes: new Uint8Array(100) }]); await assert.rejects(unpack(b.slice(0, b.size - 1)), /incomplete/);
});
test('merging keeps marks and notebook pages from both sides', () => {
  const m = (id, block) => ({ id, block, s: 0, e: 3, kind: 'key', last: true }), p = n => ({ ink: [[[n, n]]], from: 0 });
  const a = doc({ opened: 5, marks: [m('x', 0)], notebook: [p(1)], seen: [0] }), b = doc({ opened: 2, marks: [m('x', 0), m('y', 1)], notebook: [p(1), p(2)], seen: [1] });
  for (const r of [mergeDoc(a, b), mergeDoc(b, a)]) { assert.deepEqual(r.marks.map(q => q.id), ['x', 'y']); assert.equal(r.notebook.length, 2); assert.deepEqual(r.seen, [0, 1]); assert.equal(r.opened, 5); }
});
test('marks from another conversion follow their words', () => {
  const a = doc({ opened: 5, v: 2, data: { blocks: [{ id: 0, text: 'new' }, { id: 1, text: 'one' }, { id: 2, text: 'two' }], sections: [] } }), b = doc({ marks: [{ id: 'y', block: 1, s: 0, e: 3 }] });
  assert.equal(mergeDoc(a, b).marks[0].block, 2);
});
test('stars are never lost', () => assert.deepEqual(mergeDays({ d: { n: 1, star: true } }, { d: { n: 3, star: false }, e: { n: 1, star: false } }), { d: { n: 3, star: true }, e: { n: 1, star: false } }));
