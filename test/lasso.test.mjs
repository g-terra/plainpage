import test from 'node:test'; import assert from 'node:assert/strict'; import { isLoop, circled } from '../app/lasso.js';
const ring = (x, y, rx, ry, turn = 1) => Array.from({ length: 41 }, (_, i) => [x - rx * Math.cos(i / 40 * turn * 2 * Math.PI), y - ry * Math.sin(i / 40 * turn * 2 * Math.PI)]);
// Lines of five words, 50 wide and 20 high, 40 from line to line
const lines = (block, n, x = 0, y = 0) => Array.from({ length: n * 5 }, (_, i) => ({ block, s: i * 6, e: i * 6 + 5, x: x + i % 5 * 60, x2: x + i % 5 * 60 + 50, y: y + (i / 5 | 0) * 40, y2: y + (i / 5 | 0) * 40 + 20 }));
test('a round stroke is a loop, also when it stays a little open or goes past its start', () => { for (const t of [0.9, 1, 1.15, 2]) assert.ok(isLoop(ring(100, 100, 90, 50, t), 40), t); assert.ok(isLoop(ring(100, 100, 40, 16), 40), 'around one word'); });
test('strokes that highlight along the words are no loops', () => {
  assert.equal(isLoop([[0, 0], [100, 4], [300, 2]], 40), false); assert.equal(isLoop([[0, 0], [300, 6], [2, 12], [300, 16], [5, 18]], 40), false, 'back and forth');
  assert.equal(isLoop([[200, 0], [150, 50], [80, 120]], 40), false, 'down to another line'); assert.equal(isLoop(ring(100, 100, 90, 50, 0.6), 40), false, 'half a loop'); assert.equal(isLoop([[5, 5]], 40), false);
});
test('one circled word', () => assert.deepEqual(circled(lines(1, 3), ring(85, 50, 35, 18)), [{ block: 1, s: 36, e: 41 }]));
test('between the first and the last word everything is taken, as in a sentence', () => assert.deepEqual(circled(lines(1, 4), ring(145, 70, 100, 50)), [{ block: 1, s: 36, e: 83 }]));
test('two paragraphs give a stretch in each', () => assert.deepEqual(circled([...lines(1, 2), ...lines(2, 2, 0, 100)], ring(145, 70, 260, 95)), [{ block: 1, s: 0, e: 59 }, { block: 2, s: 0, e: 59 }]));
test('in two columns only the lines that the loop reaches are taken', () => assert.deepEqual(circled([...lines(1, 6), ...lines(1, 6, 400).map(w => ({ ...w, s: w.s + 180, e: w.e + 180 }))], [[-20, 70], [720, 70], [720, 150], [-20, 150]]), [{ block: 1, s: 60, e: 119 }, { block: 1, s: 240, e: 299 }]));
test('a loop around nothing marks nothing', () => assert.deepEqual(circled(lines(1, 2), ring(145, 400, 60, 40)), []));
