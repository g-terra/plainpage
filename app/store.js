// Small IndexedDB wrapper: one record per article, PDF bytes kept separately so lists stay light.
const open = new Promise((ok, no) => {
  const r = indexedDB.open('plainpage', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (store, mode, fn) => { const db = await open; return new Promise((ok, no) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
// A removed article waits for a week before it is gone. Until then only `removedDocs` shows it.
export const everyDoc = () => run('docs', 'readonly', s => s.getAll());
export const allDocs = async () => (await everyDoc()).filter(d => !d.removed), removedDocs = async () => (await everyDoc()).filter(d => d.removed).sort((a, b) => b.removed - a.removed);
export const getDoc = id => run('docs', 'readonly', s => s.get(id));
export const putDoc = d => run('docs', 'readwrite', s => s.put(d));
export const getFile = id => run('files', 'readonly', s => s.get(id));
export const putFile = (id, b) => run('files', 'readwrite', s => s.put(b, id));
export const removeDoc = async id => { await run('docs', 'readwrite', s => s.delete(id)); await run('files', 'readwrite', s => s.delete(id)); };
export function idOf(bytes) { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < bytes.length; i++) { a = Math.imul(a ^ bytes[i], 16777619); b = (Math.imul(b, 33) + bytes[i]) | 0; } return [bytes.length, a >>> 0, b >>> 0].map(n => n.toString(36)).join('-'); }
