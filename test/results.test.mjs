// The script behind RESULTS.md, on rides where the right answer is known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, measure, report } from '../scripts/results.mjs';

const pushes = [0];
for (let i = 0; i < 70; i++) pushes.push(pushes.at(-1) + .85 + .09 * Math.sin(i / 2.1)); // a pace that drifts, like breathing does

test('finds the delay of the finger and does not count it as an error', () => {
  for (const delay of [-.1, .18, .35]) {
    const r = compare(pushes.slice(5, 60).map((t, i) => t + delay + .03 * Math.sin(7 * i)), pushes);
    assert.ok(Math.abs(r.delay - delay) < .03, `${r.delay} for ${delay}`);
    assert.equal(r.onTime, 55);
  }
});

test('a steady tapper that ignores the heart does not pass', () => {
  const r = compare(Array.from({ length: 55 }, (_, i) => 4 + .77 * i), pushes);
  assert.ok(r.onTime / 55 < .6, `${r.onTime} of 55`);
});

test('says why a session has no pulse', () => {
  const m = measure({ packets: [], checks: [[2, 0], [2.02, 7], [12, 5], [14, 7], [20, 5]], fps: [[22, 30]], pushes: [], score: { pushes: 0 } });
  assert.match(report(m), /camera says   ChestNotVisible 80%, TooDark 20% [^]*first pulse   never came/);
});

test('says how long the person was in a good place, in a row', () => {
  const m = measure({ packets: [], checks: [[2, 0], [5, 7], [9, 0], [12, 5], [12.1, 0], [16, 7]], fps: [[22, 30]], pushes: [], score: { pushes: 0 } });
  assert.match(report(m), /all good      7\.0 s in a row/);
});

test('reads the neck test, the marks and the stops of a saved session', () => {
  const kept = pushes.filter(t => t < 30 || t > 42), rate = t => [t, t < 30 ? 70 : 90, 95, 1];
  const saved = {
    packets: Array.from({ length: 60 }, (_, i) => ({ now: i + 1.2, rate: [rate(i)], wave: [[i, 0, 95, 1]] })), checks: [[0, 0]], fps: [[1, 29], [2, 31], [3, 30]],
    pushes: kept.map(t => [t, 1]), notes: [[1, 'blind'], ...kept.slice(3, 30).map(t => [t + .1, 'tap']), [28, 'mark']], score: { pushes: 50, onTime: 40, medianMs: 60 },
  };
  const m = measure(saved);
  assert.deepEqual([m.fps, m.firstPulse, Number(m.waveLate.toFixed(2)), m.score.onTime], [30, 1.2, 1.2, 40]);
  assert.deepEqual([m.neck.taps, m.neck.onTime, m.neck.blind], [27, 27, true]);
  assert.deepEqual(m.parts.map(p => p.pulse), [70, 90]);
  assert.equal(m.stops.length, 1);
  assert.ok(m.stops[0].afterMark > 1 && m.stops[0].afterMark < 2.1, `${m.stops[0].afterMark}`);
  assert.match(report(m), /40 of 50 \(80%\) within 150 ms[^]*27 of 27 \(100%\)[^]*s after the mark/);
});
