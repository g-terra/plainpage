// The layout pass: a small model looks at a picture of each page and says where the tables, pictures and equations stand.
// It never reads or writes words. Its marks go to convert.js as `parts`, to support the rules, and are saved with the article.
// Everything runs on the device. Without it (an old browser, too little memory, too slow) the rules work alone, as before.
export const MODEL = 'pp-doclayout-s-2', SIDE = 480;
// What the 23 numbers of the model mean, as far as the rules use them.
const KINDS = { 1: 'picture', 6: 'caption', 7: 'formula', 8: 'table', 9: 'caption', 12: 'note', 17: 'caption', 18: 'picture', 22: 'side' };
const LEAST = 0.4, FIRST = 60000, EACH = 15000; // how sure it must be, and how many milliseconds a page may take

// Rows of [kind, score, x, y, x2, y2] -> marks in points of the page, rounded so they take little room.
export function partsFrom(rows, count, width, height) {
  const out = [], at = (v, max) => Math.round(Math.min(max, Math.max(0, v)) * 10) / 10;
  for (let i = 0; i < count; i++) {
    const [k, score, x, y, x2, y2] = rows.slice(i * 6, i * 6 + 6), kind = KINDS[Math.round(k)];
    if (kind && score >= LEAST && x2 > x && y2 > y) out.push({ kind, score: Math.round(score * 100) / 100, x: at(x, width), y: at(y, height), x2: at(x2, width), y2: at(y2, height) });
  }
  return out;
}

// All 23 kinds, also the ones the rules do not use and the less sure ones: the line model (lines.js) learned from these rows.
export function marksFrom(rows, count) {
  const to = (v, n) => Math.round(v * n) / n;
  return Array.from({ length: count }, (_, i) => rows.slice(i * 6, i * 6 + 6)).filter(r => r[1] >= 0.3).map(([k, score, ...at]) => [Math.round(k), to(score, 100), ...at.map(v => to(v, 10))]);
}

// One worker for one PDF or a whole folder. `see` gives what it saw on a page, as `parts` for the rules and `marks` for the line model, or null once the pass has failed.
export function layoutPass(url = new URL('./layout-worker.js', import.meta.url)) {
  let worker = null, waiting = null, failed = '', first = true;
  const stop = why => { failed ||= why; worker?.terminate(); worker = null; waiting?.(null); waiting = null; };
  const ask = (msg, move) => new Promise(ok => {
    const t = setTimeout(() => stop('too slow'), first ? FIRST : EACH);
    waiting = r => { clearTimeout(t); waiting = null; first = false; ok(r); }; worker.postMessage(msg, move);
  });
  return {
    get failed() { return failed; },
    async see(page, turn = 0) {
      if (failed) return null;
      try {
        if (!worker) {
          worker = new Worker(url, { type: 'module' });
          worker.onmessage = e => e.data.error ? stop(e.data.error) : waiting?.(e.data);
          worker.onerror = e => { e.preventDefault?.(); stop(e.message || 'the worker did not start'); };
        }
        const vp = page.getViewport({ scale: 1, rotation: (page.rotate + turn) % 360 }), big = document.createElement('canvas'), small = document.createElement('canvas');
        const scale = Math.min(2, 1200 / Math.max(vp.width, vp.height)), shown = page.getViewport({ scale, rotation: vp.rotation });
        big.width = Math.round(shown.width); big.height = Math.round(shown.height); small.width = small.height = SIDE;
        await page.render({ canvasContext: big.getContext('2d'), viewport: shown }).promise;
        const g = small.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, SIDE, SIDE);
        const { buffer } = g.getImageData(0, 0, SIDE, SIDE).data; big.width = small.width = 0;
        const r = await ask({ pixels: buffer, width: vp.width, height: vp.height }, [buffer]);
        return r && { parts: partsFrom(r.rows, r.count, vp.width, vp.height), marks: marksFrom(r.rows, r.count) };
      } catch (e) { stop(`${e?.name}: ${e?.message}`); return null; }
    },
    close() { stop('closed'); },
  };
}
