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
test('an equation that is stored as a picture is shown where it stands', () => {
  const items = [[100, long + '.'], [113, long], [126, 'The size was found with this formula:'], [200, 'where n is the number of people in the study and e the allowed error of the result.'], [213, long + '.']].map(([y, str]) => ({ str, x: 72, y, w: str.length * 5, size: 10 }));
  const page = { ...sheet, items, marks: [], parts: [{ kind: 'formula', score: 0.8, x: 100, y: 150, x2: 260, y2: 175 }], art: [{ x: 90, y: 148, x2: 300, y2: 178, image: true }] };
  const blocks = convert([page]).blocks.flatMap(b => [b, ...(b.after || [])]), at = blocks.findIndex(b => b.type === 'math'); assert.ok(at > 0 && blocks[at].crop.y < 150 && /formula:$/.test(blocks[at - 1].text) && /^where/.test(blocks[at + 1].text));
});
test('a caption in a wide side margin is not glued to the lines of text beside it', () => {
  const caption = ['Figure 1. Answers', 'of the four groups', 'in the first year.'].map((str, i) => ({ str, x: 28, y: 210 + i * 13, w: str.length * 4, size: 8 }));
  const page = () => ({ ...sheet, marks: [], parts: [{ kind: 'picture', score: 0.9, x: 166, y: 60, x2: 546, y2: 190 }], art: [{ x: 166, y: 60, x2: 546, y2: 190, image: true }], items: Array.from({ length: 30 }, (_, i) => ({ str: long, x: 166, y: 210 + i * 13, w: 380, size: 10 })).concat(caption) });
  const blocks = convert([page(), page(), page()]).blocks; assert.equal(blocks.filter(b => b.type === 'figure' && b.text === 'Figure 1. Answers of the four groups in the first year.').length, 3); assert.ok(!blocks.some(b => b.type === 'para' && /groups|year/.test(b.text)));
});
