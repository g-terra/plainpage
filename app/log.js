// What was read on which day: { day: { article: { p: pages, w: words, ms: time, tw: words read in that time } } }.
// Pure functions: no page access, so they can be tested in Node. The log never leaves the device.
import { dayKey } from './goals.js';
const FAST = 800, SLOW = 15; // words a minute
// A page turned faster than anyone reads was skipped, so it does not count. After a very long stay the reader was probably
// away: the page counts, but its time does not, so a pause never makes the reading speed look slower.
// Null when the page was skipped, otherwise how much of the time counts.
export function timeFor(words, ms) { const pace = Math.round(words) / (ms / 60000); return !(Math.round(words) > 0) || !(pace <= FAST) ? null : pace >= SLOW ? Math.round(ms) : 0; }
export function addPage(log, day, id, words, ms, pages = 1) {
  const time = timeFor(words, ms); if (time === null) return log; words = Math.round(words);
  const e = log[day]?.[id] || { p: 0, w: 0, ms: 0, tw: 0 };
  return { ...log, [day]: { ...log[day], [id]: { p: e.p + pages, w: e.w + words, ms: e.ms + time, tw: e.tw + (time ? words : 0) } } };
}
export function sumOf(log, keep = () => true) {
  const out = { p: 0, w: 0, ms: 0, tw: 0, days: 0 };
  for (const [day, arts] of Object.entries(log)) { let any = false; for (const [id, e] of Object.entries(arts)) if (keep(day, id)) { any = true; for (const k of ['p', 'w', 'ms', 'tw']) out[k] += e[k]; } if (any) out.days++; }
  return out;
}
// Reading time for each word, or null while too little was read to tell.
export const paceOf = s => s.tw < 100 ? null : { sec: s.ms / 1000 / s.tw, wpm: Math.round(s.tw / (s.ms / 60000)) };
export const back = (now, n) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
export const dropDays = (log, from, to = '9999') => Object.fromEntries(Object.entries(log).filter(([d]) => d < from || d > to));
// Two devices: the fuller record of the same article on the same day is kept, so bringing a file in twice adds nothing.
export function mergeLog(a, b) {
  const out = { ...a }; for (const [d, arts] of Object.entries(b || {})) { out[d] = { ...out[d] }; for (const [id, e] of Object.entries(arts)) if (!(out[d][id]?.w >= e.w)) out[d][id] = e; } return out;
}
