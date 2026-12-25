// Pen strokes with pressure. A point is [x, y, pressure 0..1]; strokes saved before pressure existed have none.
export const pressureOf = e => e.pointerType === 'pen' && e.pressure > 0 ? Math.round(e.pressure * 100) / 100 : 0.5;
export const widthAt = (p = 0.5) => 0.25 + 1.5 * p; // 0.5 is the normal line; light is under half, firm nearly double
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// Draw the piece that point i completes, as a curve between midpoints so fast writing has no corners.
export function segment(g, s, i, base) {
  const b = s[i - 1], c = s[i], a = s[i - 2], from = a ? mid(a, b) : b, to = mid(b, c);
  g.lineWidth = base * widthAt(((b[2] ?? 0.5) + (c[2] ?? 0.5)) / 2);
  g.beginPath(); g.moveTo(from[0], from[1]); g.quadraticCurveTo(b[0], b[1], to[0], to[1]); g.stroke();
}
export function finish(g, s, base) {
  const z = s[s.length - 1], w = base * widthAt(z[2]);
  if (s.length === 1) { g.beginPath(); g.arc(z[0], z[1], w * 0.6, 0, 7); g.fill(); return; }
  const m = mid(s[s.length - 2], z); g.lineWidth = w; g.beginPath(); g.moveTo(m[0], m[1]); g.lineTo(z[0], z[1]); g.stroke();
}
// The pen may lift well past the last reported movement. Add that point, keeping the last real pressure (a lifted pen reports none).
export function lift(line, p, least) {
  const z = line[line.length - 1]; if (Math.hypot(p[0] - z[0], p[1] - z[1]) < least) return false;
  line.push([p[0], p[1], z[2]]); return true;
}
export function drawStroke(g, s, base) { if (!s.length) return; for (let i = 1; i < s.length; i++) segment(g, s, i, base); finish(g, s, base); }
