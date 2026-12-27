import test from 'node:test'; import assert from 'node:assert/strict';
import { meant, capital, joinAccents } from '../app/letters.js'; import { mendLigatures } from '../app/extract.js';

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
