import test from 'node:test'; import assert from 'node:assert/strict';
import { NEW, credit, save, pause, turnOff, daysThisWeek, metThisWeek, forget, erase, mergeGoal, earned, nextDesign, stampsOf } from '../app/weekly.js';
let n = 0; const id = () => 's' + n++, M = 6e4, fri = new Date(2026, 11, 18, 12), on = save(NEW, { min: 5, days: 3 }, fri, id), read = (g, day, m) => credit(g, day, m * M, id);
test('two and three minutes make one day, and more reading adds no stamp', () => { let g = read(on, '2026-12-18', 2); assert.equal(stampsOf(g), 0); g = read(g, '2026-12-18', 3); assert.equal(stampsOf(g), 1); g = read(g, '2026-12-18', 20); assert.equal(stampsOf(g), 1); assert.equal(daysThisWeek(g, fri), 1); });
test('off or paused, nothing counts, and nothing counts afterwards', () => {
  assert.equal(read(NEW, '2026-12-18', 9), NEW); let g = read(on, '2026-12-18', 3); const p = pause(g); assert.equal(read(p, '2026-12-18', 9), p);
  g = save(read(p, '2026-12-18', 9), { min: 5, days: 3 }, fri, id); assert.equal(stampsOf(g), 0); assert.equal(stampsOf(read(g, '2026-12-18', 2)), 1); assert.equal(stampsOf(turnOff(read(g, '2026-12-18', 2))), 1);
});
test('stamps carry over a missed week and unlock designs', () => {
  let g = on; for (const d of ['2026-12-01', '2026-12-02', '2026-12-16']) g = read(g, d, 5); assert.equal(daysThisWeek(g, fri), 1); assert.deepEqual(earned(g).map(d => d[0]), ['alpine']); assert.deepEqual(nextDesign(g), { name: 'Coast', left: 3 });
});
test('a lower number of minutes counts what was read today', () => { const g = save(read(on, '2026-12-18', 4), { min: 3, days: 2 }, fri, id); assert.equal(stampsOf(g), 1); assert.equal(g.days, 2); });
test('clearing keeps the stamps, forgets the dates and does not pay twice', () => {
  let g = read(on, '2026-12-18', 6); const old = g; g = forget(g, '2026-12-18', '2026-12-18', fri); assert.equal(stampsOf(g), 1); assert.equal(g.stamps[0].day, undefined); assert.equal(daysThisWeek(g, fri), 0);
  g = read(g, '2026-12-18', 9); assert.equal(stampsOf(g), 1); assert.equal(stampsOf(mergeGoal(g, old)), 1); assert.equal(stampsOf(read(g, '2026-12-19', 9)), 2);
});
test('a backup adds each date once, and erasing starts from nothing', () => {
  const a = read(on, '2026-12-17', 5), b = read(read(on, '2026-12-17', 5), '2026-12-16', 5), m = mergeGoal(a, b); assert.equal(stampsOf(m), 2); assert.deepEqual(mergeGoal(m, b), m); assert.equal(mergeGoal(a, undefined), a);
  const e = erase(m, fri); assert.equal(stampsOf(e), 0); assert.equal(e.on, true); assert.equal(stampsOf(read(e, '2026-12-18', 5)), 1);
});
test('a new goal counts the days of this week that already reached the minutes, and pays no stamps for them', () => {
  const day = m => ({ a: { p: 1, w: 1, ms: m * M, tw: 1 } }), log = { '2026-12-13': day(9), '2026-12-14': day(6), '2026-12-16': { ...day(3), b: day(2).a }, '2026-12-17': day(4) };
  assert.equal(metThisWeek(on, log, fri), 2); assert.equal(stampsOf(on), 0);
  assert.equal(metThisWeek(read(on, '2026-12-14', 5), log, fri), 2); assert.equal(metThisWeek(read(on, '2026-12-18', 5), log, fri), 3); // a day counts once
});
