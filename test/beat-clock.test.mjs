// The beat clock against a pretend heart whose true beats are known. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { ride } from './pretend-heart.mjs';

const SEEDS = [1, 2, 3, 4, 5];
const ridesWith = options => SEEDS.map(seed => ride({ ...options, seed }));

for (const bpm of [55, 70, 105]) {
  test(`pushes land on the beat at ${bpm} per minute, with the wave 1.4 s late`, () => {
    for (const r of ridesWith({ rate: () => bpm })) {
      assert.ok(r.locked > 35, `only ${r.locked} locked pushes`);
      assert.ok(r.onTime >= .9, `${(100 * r.onTime).toFixed(0)}% on time`);
    }
  });
}

test('follows a heart that speeds up and calms down', () => {
  const rate = t => t < 20 ? 72 : 72 + 36 * Math.exp(-(t - 20) / 35) * Math.min(1, (t - 20) / 4);
  for (const r of ridesWith({ seconds: 90, rate })) assert.ok(r.onTime >= .85, `${(100 * r.onTime).toFixed(0)}% on time`);
});

test('never says "your heartbeat" when the signal is noise with low confidence', () => {
  for (const r of ridesWith({ noise: 1.5, confidence: 58 })) assert.equal(r.locked, 0);
});

test('does not push before the first pulse reading', () => {
  for (const r of ridesWith({})) assert.ok(r.pushes[0].t >= 8);
});

test('stops within 5 s when the person leaves, and comes back on its own', () => {
  for (const r of ridesWith({ gone: t => t > 25 && t < 40 })) {
    assert.deepEqual(r.pushes.filter(p => p.t > 30 && p.t < 41), []);
    assert.ok(r.pushes.some(p => p.t > 41 && p.t < 50), 'never came back');
  }
});

test('its own score is close to the true one', () => {
  for (const r of ridesWith({})) {
    const own = r.clock.score();
    assert.ok(own.pushes > 40);
    assert.ok(Math.abs(own.onTime / own.pushes - r.onTime) < .1);
  }
});
