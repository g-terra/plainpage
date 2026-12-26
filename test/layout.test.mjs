import test from 'node:test'; import assert from 'node:assert/strict'; import { statSync, readFileSync } from 'node:fs';
import { partsFrom, layoutPass } from '../app/layout.js';
test('rows of the model become marks: unsure, unknown and empty ones are left out, and none leaves the page', () => {
  const rows = [8, 0.91, -4, 10.04, 700, 200, 8, 0.2, 0, 0, 50, 50, 2, 0.99, 0, 0, 50, 50, 7, 0.5, 30, 30, 30, 40, 1, 0.75, 1, 2, 3, 4];
  assert.deepEqual(partsFrom(rows, 4, 600, 800), [{ kind: 'table', score: 0.91, x: 0, y: 10, x2: 600, y2: 200 }]); // the fifth row is past the count
});
test('where the pass cannot run it says so once and gives no marks, so the rules work alone', async () => {
  const pass = layoutPass(); assert.equal(await pass.see({ getViewport: () => ({}) }), null); assert.ok(pass.failed); assert.equal(await pass.see({}), null);
});
test('the parts of the pass are in the app', () => { for (const f of ['pp-doclayout-s.onnx', 'ort-wasm-simd-threaded.wasm']) assert.ok(statSync('app/layout/' + f).size > 4e6); assert.match(readFileSync('app/layout/NOTICE.txt', 'utf8'), /Apache/); });
