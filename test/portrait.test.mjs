// The picture at the end of a ride: only measured heartbeats, in the right part of the ride.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseStretch, beatsOf, portraitWords } from '../src/renderer/portrait.js';

// A ride with a push each 0.8 s. held: pushes that do not count, while the lap waits
const ride = (n, held = () => false, from = 1000) => { let beat = 0; return Array.from({ length: n }, (_, i) => { const counted = !held(i); if (counted) beat = beat % 70 + 1; return { t: from + .8 * i, beat, counted }; }); };
const seen = steps => steps.map(s => s.t + .25);

test('a whole lap makes a picture with one cell for each measured heartbeat', () => {
  const steps = ride(80), part = chooseStretch(steps, []), beats = beatsOf(seen(steps), steps, part);
  assert.equal(part.from, 1000);
  assert.equal(beats.length, 70);
  assert.ok(beats.every(b => Math.abs(b.rate - 75) < .1 && !b.hole && !b.breath));
  assert.deepEqual([...new Set(beats.map(b => b.place))], ['Heart', 'Artery', 'Capillary', 'Vein', 'Lungs']);
});
test('the last whole lap is the one that counts. Without one, 40 heartbeats are enough', () => {
  assert.ok(Math.abs(chooseStretch(ride(150), []).from - 1056) < .01);
  assert.deepEqual([chooseStretch(ride(69), []).from, chooseStretch(ride(39), [])], [1000, null]);
  assert.equal(beatsOf([], ride(69), null), null);
});
test('a lost pulse leaves a hole. No heartbeat is made up', () => {
  const steps = ride(80), clear = seen(steps).filter(t => t < 1016 || t > 1024), beats = beatsOf(clear, steps, chooseStretch(steps, []));
  assert.equal(beats.length, clear.filter(t => t < 1056).length);
  assert.equal(beats.filter(b => b.hole).length, 1);
  assert.equal(beatsOf(clear.slice(0, 25), steps, chooseStretch(steps, [])), null); // too few to call it a picture of the ride
});
test('with a round in the lungs, the picture is around the best one', () => {
  const steps = ride(110, i => i >= 58 && i < 90), air = { from: steps[57].t + .1, to: steps[89].t + .1, round: { clear: true, low: 72.4, high: 98.1 } };
  const part = chooseStretch(steps, [{ from: 1, to: 2, round: { clear: false } }, air]), beats = beatsOf(seen(steps), steps, part);
  assert.equal(part.air, air);
  assert.equal(beats.length, 102);
  assert.equal(beats.filter(b => b.breath).length, 32);
  assert.match(portraitWords(beats, part.air.round, 'Your', 'SmartSpectra').join('|'), /^My heart, beat by beat\|My breath moved it from about 72 to 98 beats per minute\.\|102 heartbeats, read by SmartSpectra/);
});
test('it says that the breath moved the heart only when it was clear', () => {
  const steps = ride(80), beats = beatsOf(seen(steps), steps, chooseStretch(steps, []));
  assert.match(portraitWords(beats, { clear: false, low: 60, high: 90 }, 'Their', 'the web page')[1], /^About 75 beats per minute\.$/);
});
