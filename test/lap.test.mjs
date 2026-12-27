// The lap around the body: 70 heartbeats, whatever the pace.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HeartMotion } from '../src/renderer/scene.js';
import { Lap, BEATS, PLACES, placeAt, lookAt, lapWords, lapsWords } from '../src/renderer/lap.js';

test('each heartbeat takes you one step of the lap, slow, fast or uneven', () => {
  const paces = { slow: () => 60 / 45, rest: () => 60 / 70, fast: () => 60 / 110, uneven: i => .85 + .12 * Math.sin(i / 1.7) + .05 * Math.sin(i * 5) };
  for (const [name, gap] of Object.entries(paces)) {
    const motion = new HeartMotion();
    let t = 40; // the scene has been waiting for a while
    for (let i = 1; i <= 2 * BEATS; i++) {
      motion.beat(t);
      t += gap(i);
      assert.ok(Math.abs(motion.lapAt(t) - i) < .2, `${name}: ${motion.lapAt(t).toFixed(2)} steps after ${i} beats`);
    }
  }
});

test('no heartbeats, no trip: a pause keeps your place and the lap goes on from there', () => {
  const motion = new HeartMotion();
  let t = 1;
  for (let i = 0; i < 30; i++, t += .8) motion.beat(t);
  const before = motion.lapAt(t);
  t += 30;
  assert.ok(motion.lapAt(t) - before < .6, 'drifted away');
  for (let i = 0; i < 10; i++, t += .8) motion.beat(t);
  assert.ok(Math.abs(motion.lapAt(t) - 40) < .3, motion.lapAt(t).toFixed(2));
});

test('the lap ends on heartbeat 70 and tells its time without counting pauses', () => {
  const lap = new Lap();
  let t = 5;
  const ride = (n, gap) => { const ends = []; for (let i = 0; i < n; i++) { if (lap.push(t)) ends.push(lap.pushes); t += gap; } return ends; };
  assert.deepEqual(ride(40, 60 / 70), []);
  t += 20; // the camera lost the pulse
  assert.deepEqual(ride(30, 60 / 70), [70]);
  assert.ok(Math.abs(lap.times[0] - 60) < .01, String(lap.times[0]));
  assert.equal(lap.beat, 70);
  assert.deepEqual(ride(70, 60 / 105), [140]);
  assert.ok(Math.abs(lap.times[1] - 40) < .5, `the first lap leaked into the second: ${lap.times[1]}`);
  assert.equal(lapWords(lap.times[1]), 'Once around the body: 70 heartbeats, 40 seconds.');
  assert.equal(lapsWords(lap.times), 'You went around the body 2 times, the last one in 40 seconds. ');
  assert.equal(lapsWords([]), '');
});

test('the places come in the order blood visits them, and the lap closes without a jump', () => {
  assert.deepEqual(PLACES.map(p => p.name), ['Heart', 'Artery', 'Capillary', 'Vein', 'Heart', 'Lungs', 'Heart']);
  assert.equal(placeAt(0).name, 'Heart');
  assert.equal(placeAt(30).name, 'Capillary');
  assert.equal(placeAt(70 + 10).name, 'Artery');
  assert.ok(lookAt(10).oxygen > .99 && lookAt(44).oxygen < .01 && lookAt(66).oxygen > .99, 'blood is dark only between the body and the lungs');
  assert.ok(lookAt(30).width < .6 * lookAt(10).width, 'a capillary is narrow');
  for (const key of ['width', 'oxygen', 'capillary', 'lungs']) {
    for (let b = 0; b < 70; b += .25) assert.ok(Math.abs(lookAt(b)[key] - lookAt(b + .25)[key]) < .2, `${key} jumps at ${b}`);
  }
});

test('while two hearts beat, nothing in the motion gives your beat away, and the lap keeps its place', () => {
  const motion = new HeartMotion(), gap = 60 / 72;
  let t = 1, n = 0;
  const beat = () => { motion.beat(t); n++; t += gap; };
  for (let i = 0; i < 10; i++) beat();
  motion.glide(true, t, gap);
  const seen = [];
  for (let i = 0; i < 16; i++) { beat(); if (i > 1) for (let u = 0; u < gap; u += .02) { const s = motion.state(t - gap + u); seen.push([motion.v(t - gap + u), s.base, s.k, s.ahead, s.home, Math.max(...s.amps)]); } }
  for (let k = 0; k < 6; k++) { const all = seen.map(s => s[k]); assert.ok(Math.max(...all) - Math.min(...all) < .02 * (k ? 1 : 36), `value ${k} follows the beat`); }
  motion.glide(false, t);
  for (let i = 0; i < 6; i++) beat();
  assert.ok(Math.abs(motion.lapAt(t) - n) < .5, `${motion.lapAt(t).toFixed(2)} steps after ${n} beats`);
});
