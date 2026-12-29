import test from 'node:test'; import assert from 'node:assert/strict';
import { citeLabel } from '../app/cites.js';
test('a short marker is shown as printed', () => { assert.equal(citeLabel('[3]', 1), '[3]'); assert.equal(citeLabel('[3, 5–7]', 4), '[3, 5–7]'); assert.equal(citeLabel(' 12 ', 1), '12'); });
test('a long list of names shows the first one and how many follow', () => assert.equal(citeLabel('(Smith & Jones, 2020; Lee, 2019; Ito, 2018)', 3), 'Smith & Jones, 2020 +2'));
test('one long name is cut, never replaced by a word that says nothing', () => { assert.equal(citeLabel('(Smith & Jones, 2020)', 1), 'Smith & Jones, 2020'); assert.match(citeLabel('(The International Reading Association, 2020)', 1), /^The International.*…$/); });
