// Search without accents or capitals. Folding keeps every character position, so hits map back to the text.
export const fold = s => s.replace(/[\u00C0-\u024F\u1E00-\u1EFF]/g, c => c.normalize('NFD')[0]).replace(/[A-Z]/g, c => c.toLowerCase()).replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

export function searchDoc(doc, query, limit = 50) {
  const q = fold(query.trim().replace(/\s+/g, ' ')), hits = []; let total = 0;
  if (q.length < 2) return { title: false, hits, total };
  for (const b of doc.data.blocks) {
    const t = fold(b.text);
    for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) { total++; if (hits.length < limit) hits.push({ block: b.id, s: i, e: i + q.length, kind: 'text' }); }
  }
  for (const m of doc.marks) if (m.note && fold(m.note).includes(q)) { total++; hits.unshift({ block: m.block, s: m.s, e: m.e, kind: 'note', note: m.note }); }
  return { title: fold(doc.title).includes(q), hits, total };
}
// Words around a hit, cut at spaces.
export function around(text, s, e, room = 60) {
  let a = Math.max(0, s - room), z = Math.min(text.length, e + room);
  if (a > 0) { const k = text.indexOf(' ', a); if (k >= 0 && k < s) a = k + 1; }
  if (z < text.length) { const k = text.lastIndexOf(' ', z); if (k > e) z = k; }
  return [(a > 0 ? '… ' : '') + text.slice(a, s), text.slice(s, e), text.slice(e, z) + (z < text.length ? ' …' : '')];
}
export const status = d => { const p = d.pos.pct || 0; return p >= 0.97 ? 'done' : p > 0.01 || d.marks.length ? 'reading' : 'new'; };
