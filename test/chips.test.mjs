import test from 'node:test'; import assert from 'node:assert/strict';
import { hidden, ownedNotes } from '../app/chips.js'; import { newer } from '../app/update.js';
const cut = (t, ref) => { const s = t.indexOf(ref), h = hidden(t, { s, e: s + ref.length }); return h && t.slice(0, h.s) + t.slice(h.e); };
test('a hidden reference leaves no stray space', () => { assert.equal(cut('It works (Lee, 2020). Yes', '(Lee, 2020)'), 'It works. Yes'); assert.equal(cut('It works [1] well', '[1]'), 'It works well'); assert.equal(cut('It works.12 Yes', '12'), 'It works. Yes'); });
test('a reference the sentence needs is kept', () => { assert.equal(cut('as shown in [12].', '[12]'), null); assert.equal(cut('The plugin [12].', '[12]'), 'The plugin.'); });
test('only footnotes with a paragraph can be folded', () => assert.deepEqual([...ownedNotes([{ id: 0, notes: [{ id: 1 }] }, { id: 1 }, { id: 2 }])], [1]));
test('newer versions', () => { assert.ok(newer('v0.2.0', '0.1.1')); assert.ok(newer('v0.10.0', '0.9.9')); assert.ok(newer('v0.1.1', '0.0.0-dev')); assert.ok(!newer('v0.1.1', '0.1.1')); assert.ok(!newer('v0.1.0', '0.1.1')); assert.ok(!newer('', '0.1.1')); assert.ok(!newer('nightly', '0.1.1')); });
