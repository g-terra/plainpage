import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { itemsOf, printed, place, rectsOf, nearest, stepsOf, within } from '../app/leaf.js'; import { unitsOf } from '../app/units.js';
import { convert } from '../app/convert.js'; import { pagesOf } from '../tools/dump.mjs';
const d = convert(await pagesOf('app/sample.pdf')), doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync('app/sample.pdf')), verbosity: 0 }).promise, items = [];
for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); items[i] = itemsOf(await p.getTextContent(), p.getViewport({ scale: 1 })); }
const placed = b => place(b.text, [...new Set(b.boxes.map(x => x.page))].flatMap(n => printed(items[n], b.boxes.filter(x => x.page === n), n)));
test('nearly every letter of the sample is found on its printed page', () => { let all = 0, got = 0; for (const b of d.blocks) if (!b.made && b.type !== 'math') { all += b.text.replace(/\s/g, '').length; got += placed(b).filter(Boolean).length; } assert.ok(got / all > 0.998, `${got} of ${all}`); });
test('a word split over two lines is found on both', () => { const b = d.blocks.find(b => b.type === 'para' && rectsOf(placed(b), 0, b.text.length, b.page).length > 3), p = placed(b); assert.ok(p.every(c => !c || c.x2 >= c.x)); });
test('a point on a word gives its place in the text', () => { const b = d.blocks.find(b => b.text.startsWith('A printed article')), p = placed(b), i = b.text.indexOf('assumes'), c = p[i + 2], hit = nearest([[b.id, p]], b.page, (c.x + c.x2) / 2, (c.y + c.y2) / 2, 5, 5); assert.equal(hit.on, i + 2); assert.equal(nearest([[b.id, p]], b.page, -500, 0, 5, 5), null); });
test('missing hyphens and extra letters do not throw the rest off', () => { const p = place('backlit display', [...'back-litdisplay'].map((c, i) => ({ c, i }))); assert.equal(p[4].c, 'l'); assert.equal(p.at(-1).i, 14); });
test('steps cover the whole page and overlap', () => { assert.deepEqual(stepsOf(500, 600, 20), [0]); const s = stepsOf(1500, 600, 20); assert.equal(s.at(-1), 900); assert.ok(s.every((t, i) => !i || t - s[i - 1] <= 580)); });
const B = (...t) => t.map((type, id) => ({ type, id })), ids = u => u.map(x => x.map(b => b.id));
test('a title comes with the text under it', () => { assert.deepEqual(ids(unitsOf(B('heading', 'para', 'para'))), [[0, 1], [2]]); assert.deepEqual(ids(unitsOf(B('heading', 'heading', 'para', 'heading', 'figure'))), [[0, 1, 2], [3, 4]]); });
test('a title at the end of a section joins the text before it', () => { assert.deepEqual(ids(unitsOf(B('para', 'heading'))), [[0, 1]]); assert.deepEqual(ids(unitsOf(B('heading'))), [[0]]); });
test('a zoomed page never moves past its edges', () => { assert.equal(within(-20, 10, 110, 40), 10); assert.equal(within(500, 10, 110, 40), 70); assert.equal(within(30, 10, 110, 40), 30); assert.equal(within(30, 10, 40, 60), 10); });
