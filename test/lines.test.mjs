import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { WIDTH, measure, readModel, weigh, judge } from '../app/lines.js'; import { convert } from '../app/convert.js'; import { marksFrom } from '../app/layout.js';
const file = readFileSync('app/layout/lines-1.bin'), real = readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
// A stand-in with one split: lines smaller than 0.85 of the text (measure 4) are captions, all others text.
const tree = (small, big) => ({ n: 1, at: [4], than: [0.85], left: [-1], right: [-2], leaf: [small, big] }), flat = { n: 0, at: [], than: [], left: [], right: [], leaf: [0] };
const stub = { kinds: 11, takeOut: 0.9, bringBack: 0.9, trees: Array.from({ length: 11 }, (_, k) => k === 0 ? tree(0, 9) : k === 4 ? tree(9, 0) : flat) };
const long = 'This is a line of plain running text that goes on to the end of the line here', sheet = rows => ({ width: 600, height: 800, marks: [], parts: [], items: rows.map(([y, str, size = 10]) => ({ str, x: 72, y, w: str.length * size * 0.5, size })) });
const rows = [[100, long + '.'], [113, long], [126, long], [150, 'One more panel of the same picture, in small print', 8], [174, long], [187, long + '.'], [200, long], [213, long + '.']];

test('the model file fits the measures', () => { assert.equal(real.kinds, 11); assert.equal(real.trees.length % 11, 0); assert.ok(real.trees.every(t => t.at.every(k => k < WIDTH) && t.leaf.length === t.n + 1)); assert.ok(real.takeOut > 0.8 && real.bringBack > 0.5); });
test('a file for other measures is refused', () => { const b = new Uint8Array(file).slice(); b[2] ^= 1; assert.throws(() => readModel(b.buffer), /does not fit/); });
test('the chances of all kinds add up to one', () => { const lines = [{ page: 1, x: 72, x2: 450, y: 100, size: 10, text: long, marks: [], cells: 1 }], { X } = measure(lines, [{ width: 600, height: 800 }], 10); assert.equal(X.length, WIDTH); assert.ok(X.every(Number.isFinite)); assert.ok(Math.abs(weigh(real, X, 1).reduce((a, b) => a + b, 0) - 1) < 1e-4); });
test('a line in the same print beside it counts too, one in other print does not', () => {
  const line = (y, size) => ({ page: 1, x: 72, x2: 450, y, size, text: long, marks: [], cells: 1 }), a = line(100, 8.4), b = line(112, 8.6), c = line(124, 10); judge(stub, [a, b, c], [{ width: 600, height: 800 }], 10);
  assert.equal(a.like, 'caption'); assert.ok(a.sure > 0.3 && b.sure > 0.6 && b.sure < 0.7); assert.ok(c.sure > 0.99);
});
test('a line that is no running text goes to the notes and the paragraph around it stays whole', () => {
  const c = convert([sheet(rows)], stub), note = c.blocks.filter(b => b.type === 'note'); assert.deepEqual(note.map(b => b.text), [rows[3][1]]); assert.ok(!c.blocks.some(b => b.type === 'para' && /panel/.test(b.text)));
  assert.ok(convert([sheet(rows)]).blocks.some(b => b.type === 'para' && /panel/.test(b.text))); // the rules alone show it
});
test('the model does not take entries out of a long numbered list with years', () => {
  const list = Array.from({ length: 12 }, (_, i) => [240 + i * 14, `[${i + 1}] Author A. A title of a study. Journal, 2020.`]), all = [...rows, [225, 'References', 12], ...list], text = { ...stub, trees: stub.trees.map((_, k) => k === 0 ? tree(9, 9) : flat) };
  assert.equal(convert([sheet(all)], text).refs.length, 12);
});
test('no letter is lost when the model takes lines out', () => { const all = c => c.blocks.filter(b => !b.made).map(b => b.text).join('').replace(/[\s-]/g, '').length; assert.equal(all(convert([sheet(rows)], stub)), all(convert([sheet(rows)]))); });
test('without the marks of the layout pass the rules decide alone', () => { const { marks, ...bare } = sheet(rows); assert.deepEqual(convert([bare], stub), convert([bare])); });
test('the rows of the layout pass keep all kinds, from 0.3 on', () => assert.deepEqual(marksFrom([2, 0.914, 1.04, 2, 3, 4, 8, 0.2, 0, 0, 5, 5, 22, 0.3, 0, 0, 9, 9, 1, 1, 1, 1, 1, 1], 3), [[2, 0.91, 1, 2, 3, 4], [22, 0.3, 0, 0, 9, 9]]));
test('a line most like an equation is never taken out', () => {
  const math = { ...stub, trees: stub.trees.map((t, k) => k === 4 ? flat : k === 10 ? tree(9, 0) : t) }, c = convert([sheet(rows)], math); assert.ok(!c.blocks.some(b => b.type === 'note'));
});
const cells = 'The nurse asks how the day at home went before', wide = [[100, long], [113, long], [126, long + '.'], [160, 'Table 1. What each person does during the visit']], after = [[300, long], [313, long], [326, long + '.'], [339, long], [352, long + '.']];
const table = part => { const p = sheet([...wide, ...after]); for (let y = 180; y < 280; y += 12) for (const x of [72, 330]) p.items.push({ str: cells.slice(0, 40), x, y, w: 200, size: 10 }); return { ...p, parts: part ? [{ kind: 'table', score: 0.9, x: 70, y: 170, x2: 535, y2: 282 }] : [] }; };
for (const part of [true, false]) test(`a table with sentences in its cells keeps its rows, ${part ? 'with' : 'without'} a mark of the layout pass`, () => {
  const loose = c => c.blocks.filter(b => ['para', 'item'].includes(b.type)).map(b => b.text).join(' ').split('nurse').length, page = table(part);
  assert.equal(loose(convert([page], stub)), loose(convert([page]))); assert.ok(convert([page], stub).blocks.some(b => b.type === 'table' && b.crop.y2 - b.crop.y > 90));
});
