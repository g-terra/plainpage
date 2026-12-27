import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync } from 'node:fs';
import { readModel, run, words, weigh, judge } from '../app/page.js'; import { KINDS, WIDTH, measure } from '../app/lines.js'; import { convert } from '../app/convert.js';
const file = readFileSync('app/layout/page-model.bin'), buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length), model = readModel(buffer);
const long = 'This is a line of plain running text that goes on to the end of the line here', line = (y, extra = {}) => ({ page: 1, x: 72, x2: 450, y, size: 10, text: long, marks: [], cells: 1, ...extra }), sheet = { width: 600, height: 800 };

test('the page model fits the measures and stays small', () => { assert.equal(model.width, WIDTH); assert.ok(file.length < 5e6); assert.ok(model.takeOut > 0.8 && model.bringBack > 0.5); assert.ok(Object.values(model.T).every(t => t.every(Number.isFinite))); });
test('another file is refused', () => { const b = new Uint8Array(buffer.slice(0)); b[0] ^= 1; assert.throws(() => readModel(b.buffer), /not a page model/); });
test('words become the same numbers as in training', () => assert.deepEqual([...words('Fig. 2 shows 1,204 cells', 8192)], JSON.parse(readFileSync('test/fixtures/page-words.json'))));
test('the network gives the same scores as in training', () => {
  const e = JSON.parse(readFileSync('test/fixtures/page-net.json')), o = run(model, Float32Array.from(e.x), Uint16Array.from(e.w), Float32Array.from(e.g), e.n);
  o.kind.forEach((v, i) => assert.ok(Math.abs(v - e.kind[i]) < 0.15, `kind ${i}: ${v} for ${e.kind[i]}`)); for (let i = 0; i < e.n; i++) assert.equal(o.next.slice(i * e.n, (i + 1) * e.n).indexOf(Math.max(...o.next.slice(i * e.n, (i + 1) * e.n))), e.next[i]);
});
test('every line gets a kind, chances that add up to one, and a next line that is another line', () => {
  const lines = Array.from({ length: 260 }, (_, i) => line(40 + (i % 130) * 5, { page: 1 + (i / 130 | 0) })), { order, X } = measure(lines, [sheet, sheet], 10), { P, next } = weigh(model, order, X, [sheet, sheet]);
  for (let i = 0; i < 260; i++) { let s = 0; for (let k = 0; k < KINDS.length; k++) s += P[i * KINDS.length + k]; assert.ok(Math.abs(s - 1) < 1e-4); assert.ok(next[i] >= 0 && next[i] < 260 && next[i] !== i); }
  judge(model, lines, [sheet, sheet], 10); assert.ok(lines.every(l => KINDS.includes(l.like) && l.sure >= 0 && l.sure <= 1.0001 && l.after && l.after !== l));
});
test('a page with one line, and an article without lines, do not stop it', () => { judge(model, [line(100)], [sheet], 10); judge(model, [], [sheet], 10); assert.ok(existsSync('app/page.js')); });
test('no letter is lost with the page model', () => {
  const rows = [[100, long + '.'], [113, long], [126, long], [150, 'One more panel of the same picture, in small print', 8], [174, long], [187, long + '.'], [200, long], [213, long + '.']];
  const page = { ...sheet, marks: [], parts: [], items: rows.map(([y, str, size = 10]) => ({ str, x: 72, y, w: str.length * size * 0.5, size })) }, all = c => c.blocks.filter(b => !b.made).map(b => b.text).join('').replace(/[\s-]/g, '').length;
  assert.equal(all(convert([page], model)), all(convert([page])));
});
