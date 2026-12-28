import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { addVisit, splitDays, mergeVisits, dropVisits, summary, titlesIn, insight, historyRows, rangeOf, spent, mins, keyDate } from '../app/activity.js';
// The worked example that came with the design.
const X = JSON.parse(readFileSync(new URL('./fixtures/reading-example.json', import.meta.url))), want = X.expected, now = new Date(X.asOfLocal);
const log = {}, visits = []; let n = 0;
for (const e of X.events) { let a = keyDate(e.localDate).getTime() + 9 * 36e5;
  e.visitMinutes.forEach((m, i) => { visits.push({ id: 'v' + n++, day: e.localDate, t: e.titleId, a, z: a + m * 6e4, ms: m * 6e4, from: i ? e.exitPercent : e.entryPercent, to: e.exitPercent, pass: 0, ...(e.explicitFinish ? { fin: true } : {}) }); a += m * 6e4 + 36e5; });
  log[e.localDate] = { ...log[e.localDate], [e.titleId]: { p: 5, w: 500, ms: e.visitMinutes.reduce((x, y) => x + y) * 6e4, tw: 500 } }; }
const id = () => 'n' + n++;
test('this week: minutes, days and the same days of last week', () => {
  const w = summary(log, visits, 'week', now); assert.equal(mins(w.total), want.weekMinutes); assert.equal(w.active, want.weekReadingDays); assert.deepEqual(w.bars.map(b => b.ms === null ? null : mins(b.ms)), want.weekDailyMinutes);
  assert.equal(mins(w.versus.ms), want.previousMondayThroughFridayMinutes); assert.equal(w.versus.more, want.differenceMinutes); assert.equal(w.versus.label, 'last Mon–Fri');
});
test('four weeks', () => { const m = summary(log, visits, 'month', now); assert.deepEqual(m.bars.map(b => mins(b.ms)), want.fourWeeksMinutes); assert.equal(spent(m.total), '3 h 7 min'); assert.equal(m.active, want.fourWeeksReadingDays); assert.equal(m.versus, null); });
test('the insight of each range', () => {
  const w = insight(log, visits, rangeOf('week', now), X.titles); assert.equal(w.text, 'Three short sessions added up to 23 minutes.'); assert.deepEqual(w.short.map(v => mins(v.ms)), want.shortVisitsMinutes); assert.equal(w.long, 2); assert.equal(mins(w.longMs), 30);
  const m = insight(log, visits, rangeOf('month', now), X.titles); assert.equal(m.text, 'You finished one article and returned to two others.'); assert.deepEqual(m.done, want.finishedTitles); assert.deepEqual(m.again.sort(), want.returnedToUnfinishedTitles);
});
test('progress by title', () => {
  const t = titlesIn(log, visits, rangeOf('week', now)); assert.deepEqual(t.map(x => x.t), ['A', 'B']);
  for (const x of t) { assert.equal(mins(x.ms), want.weekTitleMinutes[x.t]); assert.deepEqual(x.place, want.weekTitlePositions[x.t]); }
  // A second pass through the text, or a day from before visits were kept, has no honest from and to.
  assert.equal(titlesIn(log, visits.map((v, i) => i === visits.length - 1 ? { ...v, pass: 1 } : v), rangeOf('week', now))[0].place, null); assert.equal(titlesIn(log, visits.slice(0, -4), rangeOf('week', now))[0].place, null);
});
test('last week counts up to the same time of day', () => { const noon = new Date(2026, 11, 18, 9, 4), w = summary(log, visits, 'week', noon); assert.equal(mins(w.versus.ms), 32 + 4); });
test('no comparison with a week that is not on record', () => {
  assert.equal(summary({ '2026-12-14': log['2026-12-14'] }, visits, 'week', now).versus, null); const w = summary(log, visits, 'week', now, [['2026-12-08', '2026-12-08']]); assert.equal(w.versus, null);
  assert.equal(summary(log, visits, 'week', now, [['2026-12-15', '2026-12-15']]).bars[1].ms, null); assert.equal(summary({}, [], 'week', now).total, 0); assert.equal(insight({}, [], rangeOf('week', now), {}), null);
});
test('picking up again after a week away, moving on, and very little', () => {
  const e = { p: 1, w: 9, ms: 12e4, tw: 9 }, v = (day, from, to) => ({ id: day, day, t: 'A', a: keyDate(day).getTime(), z: keyDate(day).getTime() + 12e4, ms: 12e4, from, to, pass: 0 }), r = rangeOf('week', now), names = { A: 'Short title' };
  assert.equal(insight({ '2026-12-01': { A: e }, '2026-12-17': { A: e } }, [v('2026-12-01', 0, 5), v('2026-12-17', 5, 9)], r, names).text, 'You picked up “Short title” again.');
  assert.equal(insight({ '2026-12-15': { A: e }, '2026-12-17': { A: e } }, [v('2026-12-15', 0, 5), v('2026-12-17', 5, 9)], r, names).text, 'You went from 0% to 9% of “Short title”.'); assert.equal(insight({ '2026-12-17': { A: e } }, [v('2026-12-17', 5, 9)], r, names).kind, 'few');
});
test('a break of five minutes, another title, another pass or midnight starts a new visit', () => {
  const t0 = new Date(2026, 11, 18, 10).getTime(), p = (at, ms) => splitDays(t0 + at, ms); let v = addVisit([], { t: 'A', from: 1, to: 2 }, p(6e4, 6e4), id);
  v = addVisit(v, { t: 'A', from: 2, to: 4 }, p(18e4, 6e4), id); assert.equal(v.length, 1); assert.deepEqual([v[0].ms, v[0].from, v[0].to], [12e4, 1, 4]);
  v = addVisit(v, { t: 'A', from: 4, to: 5 }, p(18e4 + 36e4, 6e4), id); assert.equal(v.length, 2); v = addVisit(v, { t: 'B', from: 0, to: 5 }, p(18e4 + 42e4, 6e4), id); assert.equal(v.length, 3);
  v = addVisit(v, { t: 'B', from: 0, to: 5, pass: 1, fin: true }, p(18e4 + 48e4, 6e4), id); assert.equal(v.length, 4); assert.equal(v[3].fin, true);
  const mid = new Date(2026, 11, 19).getTime() + 6e4, q = splitDays(mid, 18e4); assert.deepEqual(q.map(x => [x.day, x.ms]), [['2026-12-18', 12e4], ['2026-12-19', 6e4]]);
  assert.deepEqual(addVisit([], { t: 'A', from: 7, to: 9 }, q, id).map(x => [x.from, x.to]), [[7, 7], [7, 9]]);
});
test('visits come together once, and can be cleared by date', () => { assert.deepEqual(mergeVisits(visits, visits), visits); assert.equal(dropVisits(visits, '2026-12-14').length, visits.length - 5); assert.equal(dropVisits(visits, '2026-12-18', '2026-12-18').length, visits.length - 2); });
test('history has one row for each title and day, the newest first', () => { const h = historyRows(log, visits); assert.equal(h.length, 13); assert.deepEqual([h[0].day, h[0].t, mins(h[0].ms), h[0].to, h[0].visits.length], ['2026-12-18', 'A', 25, 62, 2]); });
test('time in words', () => assert.deepEqual([0, 2e4, 6e4, 36e5, 1122e4].map(spent), ['0 min', '<1 min', '1 min', '1 h', '3 h 7 min']));
