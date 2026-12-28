import test from 'node:test'; import assert from 'node:assert/strict';
import { mainBlocks, readShare } from '../app/goals.js';
const w = n => Array(n).fill('word').join(' ');
const blocks = [['title', 'T'], ['para', w(300)], ['heading', 'Methods'], ['para', w(300)], ['para', w(300)], ['note', w(20)], ['heading', 'Results'], ['para', w(400)], ['para', w(300)], ['heading', '7 References'], ['ref', w(500)]].map(([type, text], id) => ({ id, type, text }));
const data = { blocks, sections: [{ title: 'Start', from: 0, to: 1 }, { title: 'Methods', from: 2, to: 5 }, { title: 'Results', from: 6, to: 8 }, { title: '7 References', from: 9, to: 10 }] };
test('references do not count as reading', () => { assert.ok(!mainBlocks(data).some(b => b.type === 'ref')); assert.equal(readShare(data, [0, 1, 2, 3, 4, 5, 6, 7, 8]), 1); assert.equal(readShare(data, [9, 10]), 0); });
test('footnotes never count, so hiding them does not hold progress back', () => assert.equal(readShare(data, [0, 1, 2, 3, 4, 6, 7, 8]), 1));
