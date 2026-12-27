// Calm pulse against the pulse now.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pulse } from '../src/renderer/pulse.js';

const feed = (pulse, t, list, confidence = 95) => { for (const v of list) pulse.add(t++, v === null ? null : { v, confidence }); return t; };
const wobble = (n, v) => Array.from({ length: n }, (_, i) => v + 3 * Math.sin(i));

test('after exercise it tells both numbers, and keeps the highest one', () => {
  const pulse = new Pulse();
  let t = feed(pulse, 0, wobble(30, 80));
  t = feed(pulse, t, Array(50).fill(null)); // up from the chair, squats, back to the chair
  t = feed(pulse, t, [118, 117, 109, 104]);
  assert.match(pulse.words(t), /^Your pulse went up: (79|80|81) → 118\. So did the ride\.$/);
  assert.match(pulse.words(t, 'The'), /^The pulse/);
  t = feed(pulse, t, [98, 90, 85, 84]);
  assert.equal(pulse.up, false);
  assert.match(pulse.words(t), /^Calming down: 118 → 85\.$/);
  assert.match(pulse.summary(), /^Your pulse: (79|80|81) when calm, 118 at its highest\. $/);
  assert.equal(pulse.trail.filter(p => p.v === null).length, 50, 'the line must show the hole');
});

test('a false reading of 3 seconds says nothing, and neither does an unclear one', () => {
  const pulse = new Pulse();
  let t = feed(pulse, 0, wobble(30, 64));
  t = feed(pulse, t, [87, 87, 79]);
  assert.equal(pulse.words(t), '');
  t = feed(pulse, t, [66, 67, 65]);
  t = feed(pulse, t, [87, 87, 86, 85, 86, 87], 60);
  assert.equal(pulse.words(t), '');
  assert.equal(pulse.summary(), '');
});

test('a heart that only drifts is not called fast, and without a pulse nothing is shown', () => {
  const pulse = new Pulse();
  let t = 0;
  for (let i = 0; i < 240; i++) { t = feed(pulse, t, [70 + 14 * i / 240 + 2 * Math.sin(i)]); assert.equal(pulse.up, false, `at ${i} s`); }
  feed(pulse, t, [null]);
  assert.equal(pulse.now, null);
  for (let i = 0; i < 300; i++) pulse.ease(1 / 60);
  assert.ok(pulse.lift < .01, 'the scene must calm down without a pulse');
});

test('the scene reacts within about a second, and only to a fast pulse', () => {
  const pulse = new Pulse();
  let t = feed(pulse, 0, wobble(20, 70));
  for (let i = 0; i < 60; i++) pulse.ease(1 / 60);
  assert.ok(pulse.lift < .05);
  feed(pulse, t, [105]);
  for (let i = 0; i < 90; i++) pulse.ease(1 / 60);
  assert.ok(pulse.lift > .8, String(pulse.lift));
});
