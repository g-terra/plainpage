// The weekly goal: so many minutes on so many days, chosen by the reader, off at first. A day that reaches the minutes earns one
// stamp, and stamps unlock designs for the marker of the article read last. Nothing is ever taken away for a missed day. Pure functions, tested in Node.
import { dayKey } from './goals.js';
import { mondayOf } from './activity.js';
export const DESIGNS = [['alpine', 'Alpine', 3], ['coast', 'Coast', 6], ['dusk', 'Dusk', 12], ['orbit', 'Orbit', 24]];
export const NEW = { on: false, paused: false, min: 5, days: 3, today: { day: '', ms: 0 }, stamps: [], design: '', guard: '' };
export const stampsOf = g => g.stamps.length, earned = g => DESIGNS.filter(d => stampsOf(g) >= d[2]);
export const nextDesign = g => { const d = DESIGNS.find(d => stampsOf(g) < d[2]); return d && { name: d[1], left: d[2] - stampsOf(g) }; };
// Time read counts from the moment the goal is on. One stamp for each date, however much is read.
export function credit(g, day, ms, newId) {
  if (!g.on || g.paused || !(ms > 0)) return g;
  return award({ ...g, today: { day, ms: ms + (g.today.day === day ? g.today.ms : 0) } }, newId);
}
function award(g, newId) {
  const { day, ms } = g.today; if (!day || ms < g.min * 60000 || g.guard === day || g.stamps.some(s => s.day === day)) return g;
  return { ...g, stamps: [...g.stamps, { id: newId(), day }] };
}
// New numbers count at once. What was read today since the goal was on is measured again, but only if today is still open.
export function save(g, { min, days }, now, newId) {
  const day = dayKey(now), fresh = { ...g, min, days, today: g.on && g.today.day === day ? g.today : { day, ms: 0 }, on: true, paused: false };
  return g.on && !g.paused ? award(fresh, newId) : fresh;
}
export const pause = g => ({ ...g, paused: true }), turnOff = g => ({ ...g, on: false, paused: false });
export const daysThisWeek = (g, now) => { const from = dayKey(mondayOf(now)), to = dayKey(now); return g.stamps.filter(s => s.day && s.day >= from && s.day <= to).length; };
// The days of this week that reached the minutes, also those read before the goal was set. They fill the card; only stamps unlock designs.
export function metThisWeek(g, log, now) {
  const from = dayKey(mondayOf(now)), to = dayKey(now), met = new Set(g.stamps.map(s => s.day).filter(Boolean));
  for (const [day, arts] of Object.entries(log)) if (Object.values(arts).reduce((n, e) => n + e.ms, 0) >= g.min * 60000) met.add(day);
  return [...met].filter(d => d >= from && d <= to).length;
}
// Clearing history forgets the dates and keeps the stamps. Today cannot be earned twice.
export function forget(g, from, to, now) {
  const today = dayKey(now), hit = d => d && d >= from && d <= to;
  return { ...g, today: hit(g.today.day) ? { day: '', ms: 0 } : g.today, guard: g.stamps.some(s => s.day === today && hit(s.day)) ? today : g.guard, stamps: g.stamps.map(s => hit(s.day) ? { id: s.id } : s) };
}
export const erase = (g, now) => ({ ...g, today: { day: dayKey(now), ms: 0 }, stamps: [], design: '', guard: '' });
// Two devices: one stamp for each date, and each stamp once. This device keeps its own choices.
export function mergeGoal(a, b) {
  if (!b) return a; const ids = new Set(a.stamps.map(s => s.id)), days = new Set(a.stamps.map(s => s.day).filter(Boolean));
  if (a.guard) days.add(a.guard);
  return { ...a, stamps: [...a.stamps, ...(b.stamps || []).filter(s => !ids.has(s.id) && !(s.day && days.has(s.day)))] };
}
