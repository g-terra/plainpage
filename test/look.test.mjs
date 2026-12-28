import test from 'node:test'; import assert from 'node:assert/strict';
import { look, namesIn, namesBack } from '../app/look.js'; import { hyphenStays } from '../app/words.js';
const odds = k => Array.from({ length: 11 }, (_, i) => i === k ? 0.95 : 0.005), prose = 'the people in this study were asked how they read long articles on a small screen';
const line = (y, text, kind = 0, extra = {}) => ({ page: 1, x: 72, x2: 450, y, size: 10, high: y - 8, low: y + 2, text, marks: [], cells: 1, odds: odds(kind), ...extra });
const sheet = lines => ({ width: 600, height: 800, lines, art: [] }), para = ls => ({ type: 'para', text: ls.map(l => l.text).join(' '), ls });
const rows = y => [0, 12, 24, 36].map(d => line(y + d, 'Reading speed 12.4 13.8 0.04', 5, { cells: 4 }));

test('rows of a table that stand in the text are found, with the caption above them', () => {
  const text = [100, 112, 124].map(y => line(y, prose)), cap = line(160, 'Table 1. Reading speed on two screens', 4), t = rows(180), after = [260, 272].map(y => line(y, prose)), lines = [...text, cap, ...t, ...after];
  const { missing, areas } = look({ blocks: [para(text), para([cap, ...t]), para(after)], pages: [sheet(lines)], lines, body: 10 });
  assert.ok(missing > 0); assert.equal(areas.length, 1); assert.equal(areas[0].kind, 'table'); assert.deepEqual(areas[0].cap.map(c => c.text), [cap.text]);
  assert.ok(areas[0].crop.y > 160 && areas[0].crop.y < 180 && areas[0].crop.y2 >= 216 && areas[0].crop.y2 < 255);
});
test('a finished page with nothing missing asks for nothing', () => {
  const text = [100, 112, 124].map(y => line(y, prose)), cap = line(160, 'Table 1. Reading speed on two screens', 4), t = rows(180), lines = [...text, cap, ...t];
  const { missing, areas } = look({ blocks: [para(text), { type: 'table', text: cap.text, ls: [cap], crop: { page: 1, x: 70, x2: 452, y: 168, y2: 222 } }], pages: [sheet(lines)], lines, body: 10 });
  assert.equal(missing, 0); assert.equal(areas.length, 0);
});
test('a caption without its picture finds the picture without a caption', () => {
  const cap = line(320, 'Figure 2. The two screens', 4), text = [400, 412].map(y => line(y, prose)), lines = [cap, ...text];
  const { areas } = look({ blocks: [{ type: 'figure', text: '', ls: [], crop: { page: 1, x: 80, x2: 440, y: 100, y2: 300 } }, para([cap]), para(text)], pages: [sheet(lines)], lines, body: 10 });
  assert.equal(areas.length, 1); assert.equal(areas[0].kind, 'figure'); assert.equal(areas[0].crop.y, 100); assert.equal(areas[0].cap[0].text, cap.text);
});
test('a list of names is told from an address, a citation and a sentence', () => {
  const b = text => ({ text, marks: [] });
  assert.deepEqual(namesIn(b('Ana Lima, MD, PhD, João da Silva and Mia van den Berg')), ['Ana Lima', 'João da Silva', 'Mia van den Berg']);
  for (const t of ['University of Porto, Porto, Portugal', 'Cite as: Lima A, Silva J. Reading on paper', 'Received 1 May 2024, Accepted 3 June 2024', 'We asked Ana Lima, who reads a lot, to help']) assert.deepEqual(namesIn(b(t)), []);
});
test('authors in the notes go back under the title, and only when they are not there yet', () => {
  const box = y => [{ page: 1, x: 72, x2: 400, y, y2: y + 10 }], note = () => ({ type: 'note', page: 1, text: 'Ana Lima, João da Silva', marks: [], boxes: box(120), side: true }), title = { type: 'title', page: 1, text: 'Reading on small screens', marks: [], boxes: box(90) };
  const blocks = [title, { type: 'para', page: 1, text: prose, marks: [], boxes: box(200) }], notes = [note()];
  namesBack(blocks, notes); assert.equal(notes.length, 0); assert.equal(blocks[1].text, 'Ana Lima, João da Silva'); assert.equal(blocks[1].type, 'para');
  const again = [note()]; namesBack(blocks, again); assert.equal(again.length, 1); assert.equal(blocks.length, 3);
});
test('a hyphen at the end of a line stays when it belongs to the word', () => {
  const on = (a, b, o = {}) => hyphenStays(a, b, { joined: false, hyphened: false, likely: false, ...o });
  assert.ok(on('cost', 'effective')); assert.ok(on('placebo', 'controlled')); assert.ok(on('p', 'value')); assert.ok(on('loss-of', 'function')); assert.ok(on('xyz', 'abc', { hyphened: true }));
  assert.ok(!on('treat', 'ment')); assert.ok(!on('further', 'more', { likely: true })); assert.ok(!on('maintain', 'ing', { likely: true })); assert.ok(!on('lncR', 'NAs', { likely: true })); assert.ok(!on('Graph', 'Pad', { joined: true, likely: true }));
});
test('names written as in a citation are not the list of authors', () => assert.deepEqual(namesIn({ text: 'Chomicz D, Konczak J, Wrobel S, Satlawa T', marks: [] }), []));
