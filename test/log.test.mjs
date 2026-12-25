import test from 'node:test'; import assert from 'node:assert/strict';
import { addPage, sumOf, paceOf, calendar, dropDays, dropArticle, mergeLog, back } from '../app/log.js';
const D = '2026-12-25', now = new Date(2026, 11, 25, 12);
test('pages add up, and give the time for each word', () => {
  let l = addPage({}, D, 'a', 200, 120000); l = addPage(l, D, 'a', 100, 60000); l = addPage(l, D, 'b', 100, 30000);
  assert.deepEqual(l[D].a, { p: 2, w: 300, ms: 180000, tw: 300 }); assert.deepEqual(sumOf(l), { p: 3, w: 400, ms: 210000, tw: 400, days: 1 });
  assert.deepEqual(paceOf(sumOf(l, (d, id) => id === 'a')), { sec: 0.6, wpm: 100 }); assert.equal(paceOf(sumOf({})), null);
});
test('a skipped page does not count, and a pause does not change the speed', () => {
  assert.deepEqual(addPage({}, D, 'a', 200, 2000), {}); assert.deepEqual(addPage({}, D, 'a', 0, 2000), {}); assert.deepEqual(addPage({}, D, 'a', 200, 0), {});
  assert.deepEqual(addPage({}, D, 'a', 200, 3600000)[D].a, { p: 1, w: 200, ms: 0, tw: 0 });
});
test('the calendar ends this week and starts weeks on Monday', () => {
  const l = { [D]: { a: { p: 1, w: 100, ms: 1, tw: 100 } }, '2026-12-21': { a: { p: 1, w: 20, ms: 1, tw: 20 } } }, c = calendar(l, { '2026-12-22': { n: 2 } }, now, 26), w = c.at(-1);
  assert.equal(c.length, 26); assert.deepEqual(w.map(d => d.key.slice(-2)), ['21', '22', '23', '24', '25', '26', '27']); assert.deepEqual(w.map(d => d.level), [1, 1, 0, 0, 4, 0, 0]);
  assert.deepEqual(w.map(d => d.future), [false, false, false, false, false, true, true]); assert.equal(calendar(l, {}, now, 26, 26).at(-1)[6].key, '2026-06-28'); assert.ok(c.flat().every((d, i) => d.date.getDay() === (i + 1) % 7));
});
test('a day, a stretch of days or an article can be deleted', () => {
  const e = { p: 1, w: 9, ms: 9, tw: 9 }, l = { '2026-12-01': { a: e }, '2026-12-20': { a: e, b: e }, [D]: { b: e } };
  assert.deepEqual(Object.keys(dropDays(l, '2026-12-20', '2026-12-20')), ['2026-12-01', D]); assert.deepEqual(Object.keys(dropDays(l, back(now, 6))), ['2026-12-01']); assert.deepEqual(dropArticle(l, 'a'), { '2026-12-20': { b: e }, [D]: { b: e } });
});
test('bringing in the same history twice adds nothing', () => {
  const e = w => ({ p: 1, w, ms: 9, tw: 9 }), a = { [D]: { a: e(5) } }, b = { [D]: { a: e(9), b: e(1) }, x: { a: e(2) } }, m = mergeLog(a, b); assert.deepEqual(m, { [D]: { a: e(9), b: e(1) }, x: { a: e(2) } }); assert.deepEqual(mergeLog(m, b), m); assert.deepEqual(mergeLog(a, undefined), a);
});
