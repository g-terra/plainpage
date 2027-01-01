// What a finger meant when it lifts: 'next', 'prev', 'up', 'down' or null. Pure functions, tested in Node.
// Turning pages is what a reader does most, so a short, slow or slanted sideways swipe counts too. Up and down only call
// the page bar, and ask for a longer and straighter one.
const SIDE = 36, TALL = 60, LONGEST = 1500;
export function swipeOf(dx, dy, ms) {
  const x = Math.abs(dx), y = Math.abs(dy); if (ms >= LONGEST) return null;
  if (x >= SIDE && x > y * 1.2) return dx < 0 ? 'next' : 'prev';
  return y > TALL && y > x * 2 ? dy < 0 ? 'up' : 'down' : null;
}
// Every finger is followed by itself, so a thumb that rests on the screen does not stop the swipe of another finger.
// Two fingers that both move are a pinch, not a swipe.
const STILL = 12;
export function createFingers() {
  const on = new Map(), far = f => Math.hypot(f.x - f.x0, f.y - f.y0) > STILL;
  return {
    down(id, x, y, t) { on.set(id, { x0: x, y0: y, x, y, t }); },
    move(id, x, y) { const f = on.get(id); if (f) { f.x = x; f.y = y; if (far(f)) f.moved = true; } },
    up(id, x, y, t) { const f = on.get(id); this.move(id, x, y); on.delete(id); if (!f) return null; if (f.moved && [...on.values()].some(o => o.moved)) { on.clear(); return null; } return swipeOf(x - f.x0, y - f.y0, t - f.t); },
    clear() { on.clear(); }, keep(ids) { for (const id of on.keys()) if (!ids.includes(id)) on.delete(id); },
  };
}
