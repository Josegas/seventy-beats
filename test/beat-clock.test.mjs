// The beat clock against a pretend heart whose true beats are known. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ride, FIRST_PULSE } from './pretend-heart.mjs';

const SEEDS = [1, 2, 3, 4, 5];
const ridesWith = options => SEEDS.map(seed => ride({ ...options, seed }));
// Rhythms measured in five healthy adults. The source and license are in the file.
const { hearts } = JSON.parse(fs.readFileSync(new URL('./real-hearts.json', import.meta.url)));
const realRides = options => Object.values(hearts).map((gaps, i) => ride({ gaps: gaps.map(ms => ms / 1000), seconds: 78, seed: i + 1, ...options }));
const percent = x => `${(100 * x).toFixed(0)}% on time`;
const average = a => a.reduce((x, y) => x + y, 0) / a.length;

for (const bpm of [55, 70, 105]) {
  test(`pushes land on the beat at ${bpm} per minute, with the wave 1.4 s late`, () => {
    for (const r of ridesWith({ rate: () => bpm })) {
      assert.ok(r.locked > 35, `only ${r.locked} locked pushes`);
      assert.ok(r.onTime >= .9, percent(r.onTime));
      assert.ok(r.proven);
    }
  });
}

test('pushes land on the beats of real people', () => {
  const rides = realRides();
  for (const r of rides) assert.ok(r.onTime >= .75, percent(r.onTime));
  assert.ok(average(rides.map(r => r.onTime)) >= .87, percent(average(rides.map(r => r.onTime))));
});

test('30 seconds of pushes match a count of real heartbeats, give or take 2', () => {
  for (const r of realRides()) for (let from = 20; from + 30 < 76; from += 5) {
    const count = list => list.filter(t => t >= from && t < from + 30).length, off = count(r.pushes.map(p => p.t)) - count(r.beats);
    assert.ok(Math.abs(off) <= 2, `${off} pushes from ${from} s`);
  }
});

test('with a bad signal two pushes never come together and the heart never goes silent', () => {
  for (const seed of SEEDS) for (const r of realRides({ noise: .4, seed })) {
    const gaps = r.pushes.slice(1).map((p, i) => p.t - r.pushes[i].t), usual = gaps.toSorted((a, b) => a - b)[gaps.length >> 1];
    assert.ok(Math.min(...gaps) > .6 * usual, `${Math.min(...gaps).toFixed(2)} s apart, usually ${usual.toFixed(2)}`);
    assert.ok(Math.max(...gaps) < 1.8 * usual, `silent for ${Math.max(...gaps).toFixed(2)} s, usually ${usual.toFixed(2)}`);
  }
});

test('follows a heart that speeds up and calms down', () => {
  const rate = t => t < 20 ? 72 : 72 + 36 * Math.exp(-(t - 20) / 35) * Math.min(1, (t - 20) / 4);
  for (const r of ridesWith({ seconds: 90, rate })) assert.ok(r.onTime >= .85, percent(r.onTime));
});

test('never says "your heartbeat" when the signal is noise with low confidence', () => {
  for (const r of ridesWith({ noise: 1.5, confidence: 58 })) { assert.equal(r.locked, 0); assert.ok(!r.proven); }
});

test('stops calling the pulse clear when SmartSpectra stops sending the rate', () => {
  for (const r of ridesWith({ noRate: t => t > 35 })) assert.deepEqual(r.pushes.filter(p => p.locked && p.t > 40), []);
});

test('does not push before the first pulse reading', () => {
  for (const r of ridesWith({})) assert.ok(r.pushes[0].t >= FIRST_PULSE);
});

test('stops within 5 s when the person leaves, and comes back on its own', () => {
  for (const r of ridesWith({ gone: t => t > 25 && t < 40 })) {
    assert.deepEqual(r.pushes.filter(p => p.t > 30 && p.t < 41), []);
    assert.ok(r.pushes.some(p => p.t > 41 && p.t < 50), 'never came back');
  }
});

test('a push made while the signal was gone is not scored: nobody can say if it landed', () => {
  for (const r of ridesWith({ gone: t => t > 25 && t < 40 })) {
    const { fired } = r.clock, blind = fired.filter(f => f.t > 25 && f.t < 40);
    assert.ok(blind.length > 2, `only ${blind.length}`);
    assert.deepEqual(blind.filter(f => f.off !== undefined), []);
    assert.ok(Math.max(...fired.map(f => f.off ?? 0)) < .5, 'compared with a beat of another moment');
    assert.ok(r.clock.score().unchecked >= blind.filter(f => f.locked).length);
  }
});

test('its own score is close to the true one, also when it pushes early for a slow speaker', () => {
  for (const lead of [0, .15]) for (const r of realRides({ lead })) {
    const own = r.clock.score();
    assert.ok(own.pushes > 40);
    assert.ok(Math.abs(own.onTime / own.pushes - r.onTime) < .1, `says ${percent(own.onTime / own.pushes)}, was ${percent(r.onTime)}`);
  }
});
