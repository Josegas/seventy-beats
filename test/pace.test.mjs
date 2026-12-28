// The picture gets lighter on a slow card, and only then.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../src/renderer/pace.js';

// costs: milliseconds that one picture takes at each level
function run(costs, seconds, { hidden = false, startSlow = 0 } = {}) {
  const pace = new Pace(costs.length), seen = [0];
  for (let now = 1; now < seconds * 1000; now += Math.max(1000 / 60, now < startSlow * 1000 ? 60 : costs[pace.level])) if (pace.frame(now, hidden)) seen.push(pace.level);
  return seen;
}

test('a good card keeps the finest picture', () => assert.deepEqual(run([9, 6, 4, 3], 60), [0]));
test('a slow card goes down until it moves well, tries once more and stays', () => {
  assert.deepEqual(run([40, 35, 16, 9], 60), [0, 1, 2, 1, 2]);
  assert.deepEqual(run([60, 35, 16, 9], 60), [0, 2, 0, 2]); // more than twice too slow: two steps at once
});
test('the Intel card of a laptop, as measured, finds its picture in one step', () => assert.deepEqual(run([72.5, 28, 21.6, 16.8, 13.5], 60), [0, 2]));
test('a very slow card ends with the lightest picture, even if it stops for seconds', () => {
  assert.deepEqual(run([200, 150, 90, 50], 60), [0, 2, 3]);
  assert.deepEqual(run([3000, 2500, 90, 20], 60), [0, 2, 3]);
});
test('a slow start does not spoil the rest', () => assert.equal(run([14, 9, 6, 4], 60, { startSlow: 4 }).at(-1), 0));
test('a hidden window says nothing about the card', () => assert.deepEqual(run([1000, 1000, 1000, 1000], 60, { hidden: true }), [0]));
