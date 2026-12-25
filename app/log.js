// What was read on which day: { day: { article: { p: pages, w: words, ms: time, tw: words read in that time } } }.
// Pure functions: no page access, so they can be tested in Node. The log never leaves the device.
import { dayKey } from './goals.js';
const FAST = 800, SLOW = 15; // words a minute
// A page turned faster than anyone reads was skipped, so it does not count. After a very long stay the reader was probably
// away: the page counts, but its time does not, so a pause never makes the reading speed look slower.
export function addPage(log, day, id, words, ms) {
  words = Math.round(words); const pace = words / (ms / 60000); if (!(words > 0) || !(pace <= FAST)) return log;
  const e = log[day]?.[id] || { p: 0, w: 0, ms: 0, tw: 0 }, timed = pace >= SLOW;
  return { ...log, [day]: { ...log[day], [id]: { p: e.p + 1, w: e.w + words, ms: e.ms + (timed ? Math.round(ms) : 0), tw: e.tw + (timed ? words : 0) } } };
}
export function sumOf(log, keep = () => true) {
  const out = { p: 0, w: 0, ms: 0, tw: 0, days: 0 };
  for (const [day, arts] of Object.entries(log)) { let any = false; for (const [id, e] of Object.entries(arts)) if (keep(day, id)) { any = true; for (const k of ['p', 'w', 'ms', 'tw']) out[k] += e[k]; } if (any) out.days++; }
  return out;
}
// Reading time for each word, or null while too little was read to tell.
export const paceOf = s => s.tw < 100 ? null : { sec: s.ms / 1000 / s.tw, wpm: Math.round(s.tw / (s.ms / 60000)) };
export const back = (now, n) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
// Weeks as columns, Monday first. The level, 0 to 4, compares a day with the best day on record. Days from before the log
// existed only have a number of finished parts; they show as the lowest level.
export function calendar(log, days, now, weeks, skip = 0) {
  const best = Math.max(1, ...Object.keys(log).map(d => sumOf(log, x => x === d).w)), monday = now.getDate() - (now.getDay() + 6) % 7 - (weeks - 1 + skip) * 7, today = dayKey(now);
  return Array.from({ length: weeks }, (_, i) => Array.from({ length: 7 }, (_, j) => {
    const date = new Date(now.getFullYear(), now.getMonth(), monday + i * 7 + j), key = dayKey(date), s = sumOf(log, x => x === key);
    return { key, date, today: key === today, future: key > today, ...s, level: s.w ? Math.ceil(4 * s.w / best) : days[key]?.n ? 1 : 0 };
  }));
}
export const dropDays = (log, from, to = '9999') => Object.fromEntries(Object.entries(log).filter(([d]) => d < from || d > to));
export const dropArticle = (log, id) => Object.fromEntries(Object.entries(log).map(([d, a]) => [d, Object.fromEntries(Object.entries(a).filter(([k]) => k !== id))]).filter(([, a]) => Object.keys(a).length));
// Two devices: the fuller record of the same article on the same day is kept, so bringing a file in twice adds nothing.
export function mergeLog(a, b) {
  const out = { ...a }; for (const [d, arts] of Object.entries(b || {})) { out[d] = { ...out[d] }; for (const [id, e] of Object.entries(arts)) if (!(out[d][id]?.w >= e.w)) out[d][id] = e; } return out;
}
