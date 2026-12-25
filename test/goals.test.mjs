import test from 'node:test'; import assert from 'node:assert/strict';
import { mainBlocks, readShare, partsOf, partShare, mayAsk, isDone, addDone, lastWeek, dayKey } from '../app/goals.js';
const w = n => Array(n).fill('word').join(' ');
const blocks = [['title', 'T'], ['para', w(300)], ['heading', 'Methods'], ['para', w(300)], ['para', w(300)], ['note', w(20)], ['heading', 'Results'], ['para', w(400)], ['para', w(300)], ['heading', '7 References'], ['ref', w(500)]].map(([type, text], id) => ({ id, type, text }));
const data = { blocks, sections: [{ title: 'Start', from: 0, to: 1 }, { title: 'Methods', from: 2, to: 5 }, { title: 'Results', from: 6, to: 8 }, { title: '7 References', from: 9, to: 10 }] };
test('references do not count as reading', () => { assert.ok(!mainBlocks(data).some(b => b.type === 'ref')); assert.equal(readShare(data, [0, 1, 2, 3, 4, 5, 6, 7, 8]), 1); assert.equal(readShare(data, [9, 10]), 0); });
test('parts cover the text once, in order', () => { for (const m of [3, 5, 10]) assert.deepEqual(partsOf(data, m).flatMap(p => p.ids), [0, 1, 2, 3, 4, 6, 7, 8]); });
test('footnotes never count, so hiding them does not hold progress back', () => assert.equal(readShare(data, [0, 1, 2, 3, 4, 6, 7, 8]), 1));
test('a part never ends on a heading or starts with a footnote', () => { for (const m of [1, 2, 3, 5]) for (const p of partsOf(data, m)) { assert.notEqual(blocks[p.ids.at(-1)].type, 'heading'); assert.notEqual(blocks[p.ids[0]].type, 'note'); } });
test('a part is done only when all of it was read', () => { const p = partsOf(data, 3)[1]; assert.equal(isDone(p, p.ids.slice(1)), false); assert.equal(isDone(p, p.ids), true); });
test('a star comes once, and raising the goal does not take it away', () => { let r = addDone({}, 'd', 1, 2); assert.equal(r.newStar, false); r = addDone(r.days, 'd', 1, 2); assert.equal(r.newStar, true); r = addDone(r.days, 'd', 1, 9); assert.equal(r.newStar, false); assert.equal(r.days.d.star, true); });
test('the week ends today, also across a new year', () => { const n = new Date(2027, 0, 2), k = lastWeek({ '2026-12-31': { n: 3, star: true } }, n); assert.equal(k.length, 7); assert.equal(dayKey(k[6].date), '2027-01-02'); assert.equal(k[4].n, 3); });
test('the bar of a part is empty at its start and grows with the place in it', () => {
  for (const p of partsOf(data, 3)) { const s = p.ids.map(i => partShare(data, p, i)); assert.equal(s[0], 0); assert.ok(s.every((x, i) => x < 1 && (!i || x > s[i - 1]))); }
});
test('the question to keep reading comes once in a session', () => {
  const h = 3600000, t = 1e12; assert.equal(mayAsk(0, true, t), true); assert.equal(mayAsk(t, false, t + 5 * h), false); // still reading
  assert.equal(mayAsk(t, true, t + h / 2), false); assert.equal(mayAsk(t, true, t + h), true); // came back after a short break, and after an hour
});
