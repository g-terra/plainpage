import test from 'node:test'; import assert from 'node:assert/strict';
import { hidden, ownedNotes, unnumbered, addressesIn, numbersIn } from '../app/chips.js'; import { newer } from '../app/update.js';
const cut = (t, ref) => { const s = t.indexOf(ref), h = hidden(t, { s, e: s + ref.length }); return h && t.slice(0, h.s) + t.slice(h.e); };
test('a hidden reference leaves no stray space', () => { assert.equal(cut('It works (Lee, 2020). Yes', '(Lee, 2020)'), 'It works. Yes'); assert.equal(cut('It works [1] well', '[1]'), 'It works well'); assert.equal(cut('It works.12 Yes', '12'), 'It works. Yes'); });
test('a reference the sentence needs is kept', () => { assert.equal(cut('as shown in [12].', '[12]'), null); assert.equal(cut('The plugin [12].', '[12]'), 'The plugin.'); });
test('only footnotes with a paragraph can be folded', () => assert.deepEqual([...ownedNotes([{ id: 0, notes: [{ id: 1 }] }, { id: 1 }, { id: 2 }])], [1]));
test('newer versions', () => { assert.ok(newer('v0.2.0', '0.1.1')); assert.ok(newer('v0.10.0', '0.9.9')); assert.ok(newer('v0.1.1', '0.0.0-dev')); assert.ok(!newer('v0.1.1', '0.1.1')); assert.ok(!newer('v0.1.0', '0.1.1')); assert.ok(!newer('', '0.1.1')); assert.ok(!newer('nightly', '0.1.1')); });
test('a footnote opens without its number', () => {
  const u = (text, e) => unnumbered({ text, marks: e ? [{ t: 'sup', s: 0, e }] : [] });
  assert.equal(u('1Growth mindset', 1), 'Growth mindset'); assert.equal(u('833% analyzing', 1), '33% analyzing'); assert.equal(u('10Equivalent', 2), 'Equivalent');
  assert.equal(u('12 “ChatGPT” 2023'), '“ChatGPT” 2023'); assert.equal(u('* See above'), 'See above'); assert.equal(u('2023 was early'), '2023 was early'); assert.equal(u('3.5 points'), '3.5 points'); assert.equal(u('33% of all'), '33% of all');
});
test('addresses that share a paragraph stand one to a line', () => {
  const text = '1Department of Physics, Rome, Italy. 2School of Arts, Paris. ✉email: a@b.org', sup = k => ({ t: 'sup', s: text.indexOf(k), e: text.indexOf(k) + 1 });
  assert.deepEqual(addressesIn({ text, marks: [sup('1D'), sup('2S'), sup('✉')] }), [{ key: '1', text: 'Department of Physics, Rome, Italy.' }, { key: '2', text: 'School of Arts, Paris.' }, { key: '✉', text: 'email: a@b.org' }]);
});
test('the raised numbers after the names are found, raised letters of a word are not', () => {
  const text = 'Ann Lee1,3✉, Bob Ray2 the 4th', b = { text, marks: [{ t: 'sup', s: 27, e: 29 }, { t: 'b', s: 0, e: 7 }, { t: 'sup', s: 20, e: 21 }, { t: 'sup', s: 7, e: 11 }] };
  assert.deepEqual(numbersIn(b).map(m => text.slice(m.s, m.e)), ['1,3✉', '2']);
});
