// The neck test runs by itself. Here a pretend clock moves it, and the pulse comes and goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NeckTest, ROUNDS, ROUND, READY } from '../src/renderer/neck-test.js';
import { measure, report } from '../scripts/results.mjs';
import { createRequire } from 'node:module';
const { NOTES } = createRequire(import.meta.url)('../src/sessions.js');

// pulse(t): true while heartbeats push. Returns every note with its time, and what the screen showed.
function run(pulse, seconds = 200) {
  const neck = new NeckTest(), notes = [], shown = [];
  for (let t = 0; t < seconds; t += 1 / 72) {
    for (const kind of neck.tick(t, pulse(t))) notes.push([t, kind]);
    shown.push({ t, dark: neck.dark, phase: neck.phase, left: neck.left(t), words: neck.words() });
  }
  return { neck, notes, kinds: notes.map(n => n[1]).join(' '), at: t => shown.findLast(s => s.t <= t) };
}

test('waits for the pulse, runs three rounds of 30 s in the dark, and gives the picture back', () => {
  const r = run(t => t > 20), start = 20 + READY;
  assert.equal(r.kinds, 'blind round end round end round end see');
  assert.ok(r.notes.every(n => NOTES.includes(n[1])), 'a note that the session would not save');
  assert.deepEqual([r.at(19).dark, r.at(21).dark, r.at(20 + ROUNDS * (READY + ROUND) - 1).dark, r.at(20 + ROUNDS * (READY + ROUND) + 1).dark], [false, true, true, false]);
  const starts = r.notes.filter(n => n[1] === 'round'), ends = r.notes.filter(n => n[1] === 'end');
  starts.forEach(([t], i) => assert.ok(Math.abs(ends[i][0] - t - ROUND) < .03, `round ${i + 1} lasted ${(ends[i][0] - t).toFixed(2)} s`));
  assert.ok(Math.abs(starts[0][0] - start) < .03);
  assert.deepEqual([r.at(21).words[0], r.at(start + 1).words.join(', '), r.at(start + ROUND + 1).words.join(' ')], ['Get ready', 'Count the beats, Round 1 of 3', 'Stop. Remember your number. Round 2 of 3 is next.']);
  assert.equal(r.neck.phase, 'done');
});

test('the bar only shows while counting, and shrinks without steps', () => {
  const r = run(t => t > 20), start = 20 + READY;
  assert.equal(r.at(start - 1).left, 0);
  for (let t = start + .1; t < start + ROUND - .2; t += .1) {
    const step = r.at(t).left - r.at(t + .1).left;
    assert.ok(step > 0 && step < .01, `${step} at ${t}`);
  }
});

test('a round that loses the pulse shows the picture again and starts over, the others stay', () => {
  const lost = 20 + READY + ROUND + READY + 12, r = run(t => t > 20 && !(t > lost && t < lost + 15), 250);
  assert.equal(r.kinds, 'blind round end round see blind round end round end see');
  assert.deepEqual([r.at(lost - 1).dark, r.at(lost + 1).dark, r.at(lost + 16).dark], [true, false, true]);
  // The number of the lost round is not one to remember
  assert.equal(r.at(lost + 16).words.join(' '), 'Get ready Round 2 of 3 starts over.');
  assert.equal(r.at(lost + 15 + READY + ROUND + 1).words.join(' '), 'Stop. Remember your number. Round 3 of 3 is next.');
});

test('without a pulse it never starts', () => {
  const r = run(() => false);
  assert.deepEqual([r.kinds, r.neck.phase], ['', 'waiting']);
});

test('the results count the pushes of every complete round, and leave out the one that lost the pulse', () => {
  const lost = 20 + READY + ROUND + READY + 12, on = t => t > 20 && !(t > lost && t < lost + 15), { notes } = run(on, 250);
  const pushes = [], packets = [];
  for (let t = 20.5; t < 250; t += .8) if (on(t)) pushes.push([t, 1]); // 75 per minute: 37 or 38 in 30 s
  const wave = t => { const x = ((t - 20.5 + 400.4) % .8 - .4) / .09; return Math.exp(-(x ** 2)); }; // a bump on every push
  for (let t = 20; t < 250; t += .032) if (on(t)) packets.push({ now: t + 1, rate: [[t, 75, 95, 1]], wave: [[t, wave(t), 95, 1]] });
  const saved = { packets, checks: [[0, 0]], fps: [[1, 30]], pushes, score: { pushes: 200, onTime: 190, medianMs: 20 } };
  const quiet = measure({ ...saved, notes });
  assert.equal(quiet.rounds.length, ROUNDS);
  for (const r of quiet.rounds) { assert.ok(Math.abs(r.pushes - 37.5) < 1 && Math.abs(r.hearts - 37.5) < 1.6, JSON.stringify(r)); assert.equal(r.taps, 0); }
  assert.equal(quiet.neck, null);
  assert.match(report(quiet), /round 3 {5}3[78] pushes in 30 s\. The camera saw 3[678] heartbeats\n?/);
  assert.doesNotMatch(report(quiet), /you noted/i);
  // The same person, now also clicking a little late on every beat
  const clicks = pushes.map(([t]) => [t + .12, 'tap']), all = [...notes, ...clicks].sort((a, b) => a[0] - b[0]), busy = measure({ ...saved, notes: all });
  assert.deepEqual(busy.rounds.map(r => Math.abs(r.taps - r.pushes) <= 1), [true, true, true]);
  assert.ok(busy.neck.onTime / busy.neck.taps > .97 && busy.neck.hearts / busy.neck.taps > .9, JSON.stringify(busy.neck));
});
