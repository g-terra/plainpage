// What the Activity page says about reading. Pure functions: no page access, so they can be tested in Node.
// Two records feed it. The log (log.js) holds minutes for each day and title. The visits hold each stretch of reading in one
// title: { id, day, t: title, a: start, z: end, ms: time read, from, to: percent read, pass, fin: finished }.
import { dayKey } from './goals.js';
const GAP = 5 * 60000, SHORT = 10 * 60000;
export const keyDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mondayOf = d => shift(d, -((d.getDay() + 6) % 7));

// A stretch of time that ends now, cut at midnight. Each piece belongs to its own date.
export function splitDays(end, ms) {
  const out = []; let z = end;
  while (ms > 0) { const d = new Date(z - 1), start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), part = Math.min(ms, z - start); out.unshift({ day: dayKey(d), a: z - part, z, ms: part }); z -= part; ms -= part; }
  return out;
}
// Reading in the same title, on the same day, with less than five minutes away, is one visit.
export function addVisit(visits, { t, from, to, pass = 0, fin = false }, pieces, newId) {
  const out = [...visits];
  pieces.forEach((p, i) => {
    const end = i === pieces.length - 1 ? to : from, old = out.at(-1);
    if (old && old.t === t && old.day === p.day && (old.pass || 0) === pass && p.a - old.z < GAP) out[out.length - 1] = { ...old, z: p.z, ms: old.ms + p.ms, to: end, ...(fin && end === to ? { fin } : {}) };
    else if (p.ms > 0) out.push({ id: newId(), day: p.day, t, a: p.a, z: p.z, ms: p.ms, from, to: end, pass, ...(fin && end === to ? { fin } : {}) });
  });
  return out;
}
export const mergeVisits = (a, b) => { const have = new Set(a.map(v => v.id)); return [...a, ...(b || []).filter(v => !have.has(v.id))].sort((x, y) => x.a - y.a); };
export const dropVisits = (visits, from, to = '9999') => visits.filter(v => v.day < from || v.day > to);

// Rounded only for showing.
export const mins = ms => Math.round(ms / 60000);
export function spent(ms) { const m = mins(ms); return !ms ? '0 min' : ms < 60000 ? '<1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; }
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const inWords = n => WORDS[n] || String(n), capital = s => s[0].toUpperCase() + s.slice(1);

const timeOn = (log, day, id) => Object.entries(log[day] || {}).reduce((n, [k, e]) => n + (!id || k === id ? e.ms : 0), 0);
const isCleared = (cleared, day) => cleared.some(([a, z]) => day >= a && day <= z);
const daysFrom = (start, n) => Array.from({ length: n }, (_, i) => dayKey(shift(start, i)));
export const firstDay = log => Object.keys(log).filter(d => timeOn(log, d)).sort()[0];

// The bars and sums of one range: 'week' is this week from Monday, 'month' is three full weeks and this one up to today.
export function rangeOf(kind, now) {
  const monday = mondayOf(now), start = kind === 'week' ? monday : shift(monday, -21), n = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - start) / 864e5) + 1;
  return { kind, from: dayKey(start), to: dayKey(now), days: daysFrom(start, n) };
}
export function summary(log, visits, kind, now, cleared = []) {
  const r = rangeOf(kind, now), at = d => timeOn(log, d), total = r.days.reduce((n, d) => n + at(d), 0), today = dayKey(now);
  // A day whose record was cleared is unknown, which is not the same as nothing read.
  const known = d => at(d) || !isCleared(cleared, d);
  const bars = kind === 'week' ? daysFrom(mondayOf(now), 7).map(d => ({ day: d, ms: d > today ? null : known(d) ? at(d) : null, future: d > today, now: d === today }))
    : [0, 1, 2, 3].map(i => { const w = daysFrom(shift(keyDate(r.from), i * 7), 7).filter(d => d <= today), ms = w.reduce((n, d) => n + at(d), 0); return { day: w[0], ms: ms || w.some(known) ? ms : null, future: false, now: i === 3 }; });
  return { ...r, total, active: r.days.filter(at).length, bars, versus: kind === 'week' ? versus(log, visits, total, now, cleared) : null };
}
// The same days of last week, up to the same time of day. Null when that week is not fully on record.
function versus(log, visits, total, now, cleared) {
  const monday = mondayOf(now), n = (now.getDay() + 6) % 7 + 1, days = daysFrom(shift(monday, -7), n), last = days.at(-1), first = firstDay(log);
  if (!first || first > days[0] || days.some(d => isCleared(cleared, d))) return null;
  const until = shift(now, -7); until.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
  const later = visits.filter(v => v.day === last && v.z > until).reduce((s, v) => s + Math.min(v.ms, v.z - Math.max(v.a, until)), 0);
  const ms = Math.max(0, days.reduce((s, d) => s + timeOn(log, d), 0) - later);
  const name = d => keyDate(d).toLocaleDateString('en-GB', { weekday: 'short' });
  return { ms, from: days[0], to: last, more: mins(total) - mins(ms), label: n === 1 ? 'last Mon' : `last Mon–${name(last)}` };
}
// Titles read in a range, the latest first. Positions only when every visit belongs to one pass through the text.
export function titlesIn(log, visits, range) {
  const ids = new Map(); for (const d of range.days) for (const [t, e] of Object.entries(log[d] || {})) if (e.ms) { const o = ids.get(t) || { t, ms: 0, last: d, dates: 0 }; o.ms += e.ms; o.last = d; o.dates++; ids.set(t, o); }
  const inside = visits.filter(v => v.day >= range.from && v.day <= range.to);
  return [...ids.values()].map(o => {
    const mine = inside.filter(v => v.t === o.t), known = new Set(mine.map(v => v.day)).size === o.dates, one = new Set(mine.map(v => v.pass || 0)).size === 1;
    return { ...o, z: mine.at(-1)?.z || keyDate(o.last).getTime(), fin: mine.some(v => v.fin), place: known && one ? [mine[0].from, mine.at(-1).to] : null };
  }).sort((a, b) => b.z - a.z);
}
// One fact about the range, the first in this order that is true.
export function insight(log, visits, range, names) {
  const inside = visits.filter(v => v.day >= range.from && v.day <= range.to && v.ms > 0), titles = titlesIn(log, visits, range).filter(t => names[t.t]);
  if (range.kind === 'week') {
    const short = inside.filter(v => v.ms <= SHORT), ms = short.reduce((n, v) => n + v.ms, 0), long = inside.filter(v => v.ms > SHORT);
    if (short.length > 1 && ms >= GAP) return { kind: 'short', head: 'Short sessions', text: `${capital(inWords(short.length))} short sessions added up to ${mins(ms)} minutes.`, short, ms, long: long.length, longMs: long.reduce((n, v) => n + v.ms, 0) };
  } else {
    const done = titles.filter(t => t.fin), again = titles.filter(t => !t.fin && t.dates > 1);
    if (done.length) return { kind: 'done', head: 'A reading milestone', done: done.map(t => t.t), again: again.map(t => t.t),
      text: `You finished ${inWords(done.length)} article${done.length > 1 ? 's' : ''}${again.length ? ` and returned to ${inWords(again.length)} other${again.length > 1 ? 's' : ''}` : ''}.` };
  }
  const title = t => names[t].length > 60 ? names[t].slice(0, names[t].lastIndexOf(' ', 57)) + '…' : names[t];
  // Seven days away or more, across all titles, and then reading again.
  const days = Object.keys(log).filter(d => timeOn(log, d)).sort(), back = days.findLast((d, i) => i && d >= range.from && keyDate(d) - keyDate(days[i - 1]) >= 7.5 * 864e5);
  const opened = back && titles.find(t => log[back][t.t]?.ms); if (opened) return { kind: 'back', head: 'Back to reading', t: opened.t, text: `You picked up “${title(opened.t)}” again.` };
  const moved = titles.find(t => t.place && t.dates > 1 && t.place[1] > t.place[0]); if (moved) return { kind: 'moved', head: 'Further on', t: moved.t, text: `You went from ${moved.place[0]}% to ${moved.place[1]}% of “${title(moved.t)}”.` };
  return titles[0] ? { kind: 'few', head: 'Where you are', t: titles[0].t, text: `Pick up “${title(titles[0].t)}” where you left it.` } : null;
}
// One row for each title on each day, the newest first.
export function historyRows(log, visits) {
  const out = [];
  for (const day of Object.keys(log).sort().reverse()) {
    const rows = Object.entries(log[day]).filter(([, e]) => e.ms || e.p).map(([t, e]) => { const mine = visits.filter(v => v.day === day && v.t === t); return { day, t, ms: e.ms, z: mine.at(-1)?.z || 0, to: mine.at(-1)?.to ?? null, visits: mine }; });
    out.push(...rows.sort((a, b) => b.z - a.z));
  }
  return out;
}
