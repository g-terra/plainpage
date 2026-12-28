import test from 'node:test'; import assert from 'node:assert/strict';
import { convert } from '../app/convert.js'; import { meant, capital, joinAccents } from '../app/letters.js'; import { drawnSigns, unfold, wholeFormulas, mendLigatures } from '../app/extract.js';

const it = (str, x, w, y = 100, size = 10) => ({ str, x, w, y, size }), said = items => joinAccents(items).map(i => i.str).join('|');

test('fonts of journals say one letter and show another', () => {
  assert.equal(meant('ABCDEF+AdvP4C4E74', 'C6', '\u0006', 6), '±');
  assert.equal(meant('ABCDEF+AdvPSMP10', '', 'k', 107), 'λ');
  assert.equal(meant('ABCDEF+TimesNewRoman', '', 'l', 108), undefined);
});
test('a sign with a place of its own is the one the PDF says', () => {
  assert.equal(meant('ABCDEF+TeX_CM_Maths_Symbols', '', '=', 0x88), undefined);
  assert.equal(meant('ABCDEF+TeX_CM_Maths_Symbols', '', '\u0000', 0), '−');
});
test('the Symbol font in the private range, and by number', () => {
  assert.equal(meant('ABCDEF+SymbolMT', '', '\uF061', 0x61), 'α');
  assert.equal(meant('ABCDEF+SymbolMT', 'g68', '\uFFFD', 68), 'α');
});
test('the badge of ORCID is no letter', () => assert.equal(meant('ABCDEF+FontAwesome', '', '\uF8E8', 1), ''));
test('an accent drawn as its own glyph goes back onto its letter', () => {
  assert.equal(said([it('Jos', 10, 15), it('´', 25, 4), it('e', 25, 5)]), 'Jos|é');
  assert.equal(said([it('Gda´nsk', 10, 35)]), 'Gdańsk');
});
test('an accent used as an apostrophe stays, and so does a backtick of code', () => {
  assert.equal(said([it('Parkinson´s disease', 10, 90)]), 'Parkinson´s disease');
  assert.equal(said([it('`nextflow run`', 10, 90)]), '`nextflow run`');
});
test('the hat of a formula goes back onto its letter', () => {
  assert.equal(said([it('C', 50, 7), it('x', 80, 5), it('ˆ', 51, 4, 98)]), 'Ĉ|x');
});
test('a capital that the font calls a small letter is a capital', () => {
  assert.equal(capital('Type1', 'ABCDEF+MyriadPro-Regular', 'S', 's'), 'S');
  assert.equal(capital('Type1', 'ABCDEF+MyriadPro-Regular', 's', 's'), undefined);
  assert.equal(capital('Type1', 'ABCDEF+Lato-Regular-SC700', 'S', 's'), undefined); // small capitals
  assert.equal(capital('TrueType', 'AAAAAE+ArialMT', 'D', 'd'), undefined); // any code can stand for any letter
  const items = [{ str: 'for sDM' }], g = (u, want = null) => ({ u, want });
  mendLigatures(items, [g('f'), g('o'), g('r'), g('s', 'S'), g('D'), g('M')]); assert.equal(items[0].str, 'for SDM');
});
test('signs of formulas and badges, by the font and the name of the glyph', () => {
  assert.equal(meant('AAAAAA+STIXNonUnicode-Regular', 'uniE0D5', '\uFFFD', 1), '—');
  assert.equal(meant('AAAAAA+CM_Maths_Symbols', '', '\u0000', 0), '−');
  assert.equal(meant('AAAAAA+TeX_CM_Maths_Italic', '', ':', 59), '.'); assert.equal(meant('AAAAAA+HelveticaNeue-Roman', '', ':', 58), undefined);
  assert.deepEqual([0xF8F1, 0xF8F2, 0xF8F3, 0xF8F4].map(c => meant('AAAAAA+CMEX10', '', String.fromCharCode(c), 60)), ['', '{', '', '']);
  assert.equal(meant('AAAAAA+SourceSansRoman-Regular', 'gid00030', '\u0001', 1), ''); assert.equal(meant('AAAAAA+Dingbats', 'a19', '\u0003', 3), '✓');
});
test('a black shape in a gap between two words is a sign, a coloured one or a rule is not', () => {
  const items = [{ str: 'where', x: 100, y: 100, w: 25, size: 10 }, { str: 'is the constant', x: 140, y: 100, w: 70, size: 10 }], shape = { x: 128, x2: 137, y: 92, y2: 100 };
  const out = drawnSigns(items, [{ ...shape, ink: true }]); assert.deepEqual(out.map(i => i.str), ['where', '▯', 'is the constant']); assert.deepEqual(out[1].sign, { ...shape, y2: 102.5 }); // as high as the line
  assert.equal(drawnSigns(items, [shape]).length, 2); assert.equal(drawnSigns(items, [{ ...shape, y: 98.5, ink: true }]).length, 2); assert.equal(drawnSigns(items, [{ ...shape, x: 110, ink: true }]).length, 2);
  const page = { width: 600, height: 800, items: [...out, ...Array.from({ length: 12 }, (_, i) => ({ str: 'of the energy that was measured in all of the samples and shown below', x: 100, y: 113 + i * 13, w: 300, size: 10 }))], art: [] }, b = convert([page]).blocks.find(b => /where/.test(b.text)), m = b.marks.find(m => m.t === 'sign');
  assert.equal(b.text.slice(m.s, m.e), '▯'); assert.deepEqual(m.crop, { page: 1, ...shape, y2: 102.5 }); assert.equal(m.low, 2.5);
});
test('a formula whose pieces lie in each other\'s gaps is read from left to right, and shown whole when it has a frame', () => {
  const at = (str, x, w, y = 100, size = 10) => ({ str, x, y, w, size }), words = [['(', 88, 92], ['r', 92, 96], [')', 96, 100]].map(([str, x, x2]) => ({ str, x, x2, y: 100 }));
  const items = unfold([at('where', 50, 25), at('( )', 88, 12), at('r', 92, 4), at('is the density', 103, 60)], words); assert.deepEqual(items.sort((a, b) => a.x - b.x).map(i => i.str), ['where', '(', 'r', ')', 'is the density']);
  assert.equal(unfold([at('a b', 50, 25), at('is the density', 103, 60)], words).length, 2);
  const shape = { x: 80, x2: 86, y: 95, y2: 100, ink: true }, frame = { x: 79, x2: 101, y: 90, y2: 103 }, art = [shape, frame], out = wholeFormulas(drawnSigns(items, art), art);
  assert.deepEqual(out.map(i => i.str), ['where', '▯(r)', 'is the density']); assert.ok(out[1].sign.x >= 79 && out[1].sign.x2 <= 103);
  assert.equal(wholeFormulas(items, [frame]).length, 5); // no sign in it that is only a shape: the letters are enough
});
test('the joined letters of Roboto are told apart by their width, not by their number', () => {
  const one = { 171: 554.2, 172: 567.87, 173: 853.52, 195: 562 }, two = { 172: 553.71, 173: 567.87, 174: 853.52, 196: 562 }, is = (c, w) => meant('ABCDEF+Roboto-Regular', '', '\u0000', c, w);
  assert.deepEqual([is(171, one), is(172, one), is(173, one), is(195, one)], ['fi', 'fl', 'ffi', '6']); assert.deepEqual([is(172, two), is(173, two), is(174, two), is(196, two)], ['fi', 'fl', 'ffi', '6']); assert.equal(is(196, {}), undefined);
});
test('the wide hat of a formula font is a hat, not the letter b', () => {
  assert.equal(meant('ABCDEF+CMEX10', '', 'b', 98), 'ˆ'); assert.equal(meant('ABCDEF+CMR10', '', 'b', 98), undefined);
  assert.equal(said([it('Let', 187, 14.4, 489.8), it('ˆ', 204.8, 5.5, 487.6), it('S', 204.8, 5.5, 489.8), it('is', 214, 7, 489.8)]), 'Let|Ŝ|is');
});
