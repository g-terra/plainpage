import test from 'node:test'; import assert from 'node:assert/strict'; import { swipeOf, createFingers } from '../app/swipe.js';
test('a sideways swipe turns the page, also a short, slow or slanted one', () => {
  assert.equal(swipeOf(-240, 5, 200), 'next'); assert.equal(swipeOf(240, 5, 200), 'prev');
  assert.equal(swipeOf(-45, 4, 120), 'next'); assert.equal(swipeOf(-200, 10, 1100), 'next'); assert.equal(swipeOf(-180, 126, 250), 'next');
});
test('a tap, a small slip, a long hold and an unclear direction do nothing', () => { for (const s of [[0, 0, 50], [-20, 2, 90], [-240, 0, 2000], [-100, 100, 200], [-60, 90, 200]]) assert.equal(swipeOf(...s), null); });
test('up and down call the page bar and do not turn the page', () => { assert.equal(swipeOf(-60, -240, 300), 'up'); assert.equal(swipeOf(20, 240, 900), 'down'); assert.equal(swipeOf(0, -50, 200), null); });
test('a resting thumb does not stop a swipe', () => {
  const f = createFingers(); f.down(9, 380, 500, 0); f.down(1, 300, 300, 500); f.move(1, 150, 300); f.move(9, 383, 502); assert.equal(f.up(1, 80, 300, 700), 'next');
  f.down(2, 300, 300, 900); assert.equal(f.up(2, 80, 300, 1100), 'next'); // the thumb is still there
});
test('a pinch turns no page, whichever finger lifts first', () => { const f = createFingers(); f.down(1, 100, 300, 0); f.down(2, 300, 300, 0); f.move(1, 20, 300); f.move(2, 380, 300); assert.equal(f.up(1, 20, 300, 300), null); assert.equal(f.up(2, 380, 300, 320), null); });
test('a finger that was taken away is forgotten', () => { const f = createFingers(); f.down(1, 300, 300, 0); f.clear(); assert.equal(f.up(1, 80, 300, 200), null); f.down(3, 0, 0, 0); f.keep([4]); assert.equal(f.up(3, 200, 0, 100), null); });
