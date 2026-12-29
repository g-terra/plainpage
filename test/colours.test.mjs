import test from 'node:test'; import assert from 'node:assert/strict';
import { COLOURS, colourOf, useColour, shownColours } from '../app/welcome.js';
test('one choice sets the colours of the app and of the page', () => {
  for (const [v] of COLOURS) assert.equal(colourOf({ colour: 'pink', paper: 'white', ...useColour(v) }), v);
  assert.deepEqual(useColour('cream'), { colour: 'yellow', paper: 'cream' }); assert.deepEqual(useColour('dark'), { colour: 'dark', paper: 'white' });
});
test('a page colour chosen with an older version is kept, whatever the colour of the app was', () => {
  assert.equal(colourOf({ colour: 'pink', paper: 'cream' }), 'cream'); assert.deepEqual(shownColours({ colour: 'pink', paper: 'blue' }, false), { colour: 'pink', paper: 'blue' });
});
test('dark follows the device only when asked, and never changes the choice for the day', () => {
  const day = { colour: 'green', paper: 'cream' }; assert.deepEqual(shownColours(day, true), day);
  assert.deepEqual(shownColours({ ...day, followDark: true }, true), { colour: 'dark', paper: 'white' }); assert.deepEqual(shownColours({ ...day, followDark: true }, false), day);
});
