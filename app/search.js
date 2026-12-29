// Search without accents or capitals. Folding keeps every character position, so hits map back to the text.
export const fold = s => s.replace(/[\u00C0-\u024F\u1E00-\u1EFF]/g, c => c.normalize('NFD')[0]).replace(/[A-Z]/g, c => c.toLowerCase()).replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

export function searchDoc(doc, query, limit = 50) {
  const q = fold(query.trim().replace(/\s+/g, ' ')), hits = []; let total = 0;
  if (q.length < 2) return { title: false, hits, total };
  for (const b of doc.data.blocks) {
    const t = fold(b.text);
    for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) { total++; if (hits.length < limit) hits.push({ block: b.id, s: i, e: i + q.length, kind: 'text' }); }
  }
  // Words that are only inside the picture of a table or a figure. `text` tells that the place is not in the text of the block.
  for (const b of doc.data.blocks) if (b.inside) { const i = fold(b.inside).indexOf(q); if (i >= 0) { total++; if (hits.length < limit) hits.push({ block: b.id, s: i, e: i + q.length, kind: 'inside', text: b.inside }); } }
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
// How many letters differ, where two letters that changed places count as one. Stops counting above `most`.
export function apart(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1; let two = [], one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; for (let j = 1; j <= b.length; j++) { row[j] = Math.min(row[j - 1] + 1, one[j] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1); }
    if (Math.min(...row) > most) return most + 1; two = one; one = row;
  }
  return one[b.length];
}
// Nothing was found: the same search with its unknown words replaced by the nearest words that these articles use. Null when there is none.
export function suggest(docs, query) {
  const want = fold(query.trim()).split(/\s+/).filter(Boolean); if (!want.some(w => w.length > 3)) return null;
  const known = new Map(); for (const d of docs) for (const t of [d.title, ...d.data.blocks.flatMap(b => [b.text, b.inside || ''])]) for (const w of fold(t).match(/[\p{L}'-]{3,}/gu) || []) known.set(w, (known.get(w) || 0) + 1);
  let changed = false;
  const out = want.map(w => {
    if (w.length < 4 || known.has(w)) return w; const most = w.length < 6 ? 1 : 2; let best = null;
    for (const [k, n] of known) { const far = apart(w, k, most); if (far <= most && (!best || far < best[1] || far === best[1] && n > best[2])) best = [k, far, n]; }
    if (best) changed = true; return best ? best[0] : w;
  });
  return changed && docs.some(d => { const r = searchDoc(d, out.join(' '), 1); return r.total || r.title; }) ? out.join(' ') : null;
}
