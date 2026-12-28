import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync } from 'node:fs';
import { readModel, run, words, weigh, judge, agree, useFast } from '../app/page.js'; import { KINDS, WIDTH, measure } from '../app/lines.js'; import { convert } from '../app/convert.js';
const file = readFileSync('app/layout/page-model.bin'), buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length), model = readModel(buffer);
const long = 'This is a line of plain running text that goes on to the end of the line here', line = (y, extra = {}) => ({ page: 1, x: 72, x2: 450, y, size: 10, text: long, marks: [], cells: 1, ...extra }), sheet = { width: 600, height: 800 };

test('the page model fits the measures and stays small', () => { assert.equal(model.width, WIDTH); assert.ok(file.length < 5e6); assert.ok(model.takeOut > 0.8 && model.bringBack > 0.5); assert.ok(Object.values(model.T).every(t => t.every(Number.isFinite))); });
test('another file is refused', () => { const b = new Uint8Array(buffer.slice(0)); b[0] ^= 1; assert.throws(() => readModel(b.buffer), /not a page model/); });
test('words become the same numbers as in training', () => assert.deepEqual([...words('Fig. 2 shows 1,204 cells', 8192)], JSON.parse(readFileSync('test/fixtures/page-words.json'))));
test('the network gives the same scores as in training', () => {
  const e = JSON.parse(readFileSync('test/fixtures/page-net.json')), o = run(model, Float32Array.from(e.x), Uint16Array.from(e.w), Float32Array.from(e.g), e.n);
  o.kind.forEach((v, i) => assert.ok(Math.abs(v - e.kind[i]) < 0.15, `kind ${i}: ${v} for ${e.kind[i]}`)); for (let i = 0; i < e.n; i++) if (e.next[i] >= 0) /* -1: two lines almost level, so rounding decides */ assert.equal(o.next.slice(i * e.n, (i + 1) * e.n).indexOf(Math.max(...o.next.slice(i * e.n, (i + 1) * e.n))), e.next[i]);
});
test('the fast way of counting gives the same scores as the plain one', () => {
  const e = JSON.parse(readFileSync('test/fixtures/page-net.json')), go = on => { useFast(on); const o = run(model, Float32Array.from(e.x), Uint16Array.from(e.w), Float32Array.from(e.g), e.n); return [...o.kind, ...o.next].filter(Number.isFinite); };
  try { const slow = go(false), fast = go(true); assert.equal(fast.length, slow.length); slow.forEach((v, i) => assert.ok(Math.abs(v - fast[i]) < 0.01, `${i}: ${fast[i]} for ${v}`)); } finally { useFast(true); }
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
const row = (str, x, y, size = 10) => ({ str, x, y, w: str.length * size * 0.5, size }), textOf = c => c.blocks.flatMap(b => [b, ...(b.after || [])]).map(b => b.text || '');
test('letters of a drawing are not read into the caption beside it', () => {
  const caption = ['Fig. 2 Networks based', 'on the work of', 'three groups'].map((s, i) => row(s, 40, 80 + i * 10, 8)), letters = [row('Health', 380, 90, 4), row('Support', 380, 100, 4)];
  const page = { ...sheet, marks: [], parts: [{ kind: 'picture', score: 0.9, x: 200, y: 70, x2: 560, y2: 300 }], art: [{ x: 200, y: 70, x2: 560, y2: 300, image: true }], items: [...caption, ...letters, ...Array.from({ length: 20 }, (_, i) => row(long, 40, 340 + i * 13))] };
  assert.ok(textOf(convert([page])).includes('Fig. 2 Networks based on the work of three groups'));
});
test('a caption that stops at the foot of a page goes on over the picture of the next page', () => {
  const small = (s, y) => ({ ...row(s, 60, y, 7), w: 490 }), text = (y, n) => Array.from({ length: n }, (_, i) => ({ ...row(long + (i === n - 1 ? '.' : ''), 60, y + i * 13), w: 490 })), pic = (y, y2) => ({ parts: [{ kind: 'picture', score: 0.9, x: 60, y, x2: 550, y2 }], art: [{ x: 60, y, x2: 550, y2, image: true }], marks: [[1, 0.9, 60, y, 550, y2]] });
  const one = { ...sheet, ...pic(260, 715), items: [...text(80, 12), small('Figure 1. Flowchart of the study. The first part looks at the links between diet, sleep and weight, and the second part', 728), small('uses models to find the genes that were expressed in patients and in controls and that were significantly correlated with', 737)] };
  const two = { ...sheet, ...pic(100, 370), items: [small('the course of the disease. Abbreviations: BMI, body mass index; CI, confidence interval; SD, standard deviation; OR, odds', 63), small('ratio; AUC, area under the curve; ROC, receiver operating characteristic curve.', 72), small('Figure 2. Flowchart of the three key assumptions of the model that was used in this study.', 385), ...text(420, 24)] };
  const said = textOf(convert([one, two], model)); assert.ok(said.some(t => /^Figure 1\..*correlated with the course of the disease\..*characteristic curve\.$/.test(t)), said.join('\n')); assert.ok(said.includes('Figure 2. Flowchart of the three key assumptions of the model that was used in this study.'));
});
test('a small fraction that opens the last line of a paragraph stays in it', () => {
  const items = [row(long, 72, 100), row(long, 72, 113), row('dV', 73, 120, 7), row('dt', 73, 130, 7), row('by', 88, 126), row('introducing', 101, 126), row(long + '.', 72, 160), row(long, 72, 173), row(long + '.', 72, 186)];
  assert.ok(textOf(convert([{ ...sheet, marks: [], parts: [], items, art: [{ x: 72.5, x2: 82, y: 122.4, y2: 122.9, image: false }] }])).some(t => /line here dV⁄dt by introducing/.test(t)));
});
test('a small number under a raised sign belongs to its letter', () => {
  const items = [row(long, 72, 100), row('in an updated parameter k', 72, 113), row('′', 197, 109, 7), row('3', 197, 117.4, 7), row('. The', 201.5, 113), row(long, 72, 126), row(long + '.', 72, 139)];
  assert.ok(textOf(convert([{ ...sheet, marks: [], parts: [], art: [], items }])).some(t => /parameter k(′3|3′) ?\. The/.test(t)));
});
test('small print in the white beside the text stays out of its lines', () => {
  const side = ['Australia; National Health', 'Research Council of the State', 'The Yulgilbar Foundation; Sir', 'Hospital; Hollywood Private'].map((str, i) => ({ str, x: 40, y: 99 + i * 13, w: 120, size: 7 }));
  const page = { ...sheet, marks: [], parts: [], art: [], items: [...side, ...Array.from({ length: 30 }, (_, i) => ({ str: long, x: 200, y: 100 + i * 13, w: 350, size: 10 }))] };
  assert.ok(!textOf(convert([page])).some(t => /Council.*plain running/.test(t) || /plain running.*Council/.test(t)));
});
test('two lines of one sentence are of one kind', () => {
  const K = KINDS.length, two = (a, b, text) => { const P = new Float32Array(2 * K); [a, b].forEach(([body, head], i) => { P[i * K] = body; P[i * K + 1] = head; }); agree([{ page: 1, text: 'Genes that are more dynamic during' }, { page: 1, text }], P, [1, 1], [1, 0]); return [0, 1].map(i => P[i * K + 1] > P[i * K] ? 'heading' : 'body'); };
  assert.deepEqual(two([0.01, 0.96], [0.67, 0.27], 'brain development'), ['heading', 'heading']); assert.deepEqual(two([0.18, 0.78], [0.97, 0], 'the development of the brain goes on'), ['body', 'body']);
  assert.deepEqual(two([0.01, 0.96], [0.97, 0.01], 'The brain'), ['heading', 'body']);
});
test('a figure does not part a sentence from its equation, and a supplementary figure is another one', () => {
  const text = (s, y) => row(s, 72, y), pad = (y, n) => Array.from({ length: n }, (_, i) => text(long + (i === n - 1 ? '.' : ''), y + i * 13));
  const one = { ...sheet, marks: [], parts: [], art: [], items: [...pad(100, 6), text('It is told in Supplementary Fig. 1 of the paper that the growth is given by the law', 200), ...pad(213, 3), text('As Fig. 1 shows, the rest of the genes stays as it was in all of the regions seen.', 280)] };
  const two = { ...sheet, marks: [], parts: [{ kind: 'picture', score: 0.9, x: 72, y: 80, x2: 500, y2: 300 }], art: [{ x: 72, y: 80, x2: 500, y2: 300, image: true }], items: [text('Fig. 1 Growth of the genes', 315), ...pad(400, 8)] };
  const said = convert([one, two]).blocks.map(b => `${b.type} ${b.text || ''}`), at = said.findIndex(t => t.startsWith('figure')); assert.ok(at > 0 && /As Fig\. 1 shows/.test(said[at - 1]), said.join('\n'));
});
