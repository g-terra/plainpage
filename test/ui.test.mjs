import test from 'node:test'; import assert from 'node:assert/strict';
import { fold, searchDoc, around } from '../app/search.js'; import { fitScale, eraseAt } from '../app/notebook.js';
const doc = { title: 'Leitura e Dislexia', pos: {}, marks: [{ block: 0, s: 0, e: 4, note: 'Verificar a IDADE' }], data: { blocks: [{ id: 0, text: 'A atenção muda. Atencao outra vez.' }] } };
test('search ignores accents and capitals and keeps positions', () => { const r = searchDoc(doc, 'ATENÇÃO'); assert.equal(r.total, 2); assert.equal(doc.data.blocks[0].text.slice(r.hits[0].s, r.hits[0].e), 'atenção'); });
test('folding never changes length', () => { const s = 'Ação ﬁ “x” İ ß É 𝑤'; assert.equal(fold(s).length, s.length); });
test('search finds titles and notes', () => { assert.ok(searchDoc(doc, 'dislexia').title); assert.equal(searchDoc(doc, 'idade').hits[0].kind, 'note'); assert.equal(searchDoc(doc, 'a').total, 0); });
test('snippet keeps the match', () => assert.equal(around('one two three four', 4, 7, 4)[1], 'two'));
test('ink shrinks to fit but never grows', () => { assert.equal(fitScale([[[100, 100]]], 500, 500), 1); assert.ok(fitScale([[[994, 100]]], 500, 500) === 0.5); });
test('eraser removes only the touched stroke, also between points', () => { const a = [[0, 0], [100, 0]], b = [[0, 80], [100, 80]]; assert.deepEqual(eraseAt([a, b], 50, 5), [b]); });
