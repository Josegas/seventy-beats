// The whole path from camera numbers to pushes and words, with a pretend heart. No camera and no window.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Ride, scoreWords, JUMPED, UNSURE, DIM } from '../src/renderer/ride.js';
import { Replay } from '../src/renderer/replay.js';
import { pretendPackets } from './pretend-heart.mjs';
const { Recording } = createRequire(import.meta.url)('../src/sessions.js');

const EPOCH = 1_790_000_000; // the app works with seconds since 1970

// Plays packets into a Ride like the app does.
function play({ seconds = 60, checks = [[2, 0]], light = 100, ...options } = {}) {
  const { beats, packets } = pretendPackets({ seconds, ...options });
  const ride = new Ride(), recording = new Recording(EPOCH), pushes = [], captions = [];
  ride.clear(EPOCH);
  ride.take({ type: 'camera', fps: 30, light }, EPOCH);
  const queue = [...packets], codes = [...checks], shift = list => list.map(m => ({ ...m, t: EPOCH + m.t }));
  for (let t = 0; t < seconds; t += 1 / 72) {
    const now = EPOCH + t;
    while (codes.length && codes[0][0] <= t) { const [, code] = codes.shift(); recording.addCheck(now, code); ride.take({ type: 'validation', code }, now); }
    while (queue.length && queue[0].now <= t) { const p = queue.shift(), rate = shift(p.rate), wave = shift(p.wave); recording.addPulse(now, rate, wave); ride.take({ type: 'pulse', now, rate, wave }, now); }
    if (ride.tick(now)) pushes.push(t);
    const words = ride.caption(now);
    if (words !== captions.at(-1)?.words) captions.push({ t, words });
  }
  return { ride, beats, pushes, captions, saved: JSON.parse(JSON.stringify(recording)), says: t => captions.findLast(c => c.t <= t).words };
}

test('a clear pulse: quiet first beats, then "Every push is your heartbeat."', () => {
  const r = play(), first = r.pushes[0];
  assert.equal(r.says(first - .5), 'Hold still. Finding your heart…');
  assert.equal(r.says(first + 1.5), '');
  assert.equal(r.says(first + 3.5), 'Following your pulse rate.', 'claimed before checking');
  assert.equal(r.says(first + 12), 'Every push is your heartbeat.');
  const { pushes, onTime } = r.ride.score();
  assert.ok(pushes > 40 && onTime / pushes > .9, `${onTime} of ${pushes}`);
});

test('a doubtful pulse never claims to be the heartbeat', () => {
  const r = play({ noise: 1.5, confidence: 58 });
  assert.ok(r.pushes.length > 20);
  assert.ok(r.captions.every(c => c.words !== 'Every push is your heartbeat.'));
  assert.equal(r.says(r.pushes[0] + 5), 'Following your pulse rate.');
  assert.match(scoreWords(r.ride.score()), /^No clear heartbeat to score this time\. \d+ more only followed your pulse rate\.$/);
});

test('almost dark: a reading that SmartSpectra is not sure of pushes nothing, and it asks for a lamp', () => {
  const dark = play({ noise: 1.5, confidence: 30, light: 12 });
  assert.deepEqual(dark.pushes, []);
  assert.equal(dark.says(30), UNSURE);
  assert.ok(play({ noise: 1.5, confidence: 30 }).pushes.length > 20, 'in good light this rule must change nothing');
  const weak = play({ light: 12 });
  assert.equal(weak.says(9), DIM, 'the time to bring a lamp is the wait');
  assert.ok(weak.pushes.length > 40, 'a sure reading rides, also in weak light');
  // Two better readings between bad ones are not enough to start
  const ride = new Ride(), sure = [28, 45, 60, 62, 30, 25];
  ride.clear(EPOCH);
  ride.take({ type: 'camera', fps: 30, light: 12 }, EPOCH);
  sure.forEach((confidence, i) => { ride.take({ type: 'pulse', now: EPOCH + i, rate: [{ t: EPOCH + i, v: 80, confidence }], wave: [] }, EPOCH + i); assert.ok(ride.reading.unsure, `believed after reading ${i + 1}`); });
});

test('a clear pulse is not enough: it claims a push only after 4 of its own have landed', () => {
  const r = play({ trustAfter: 0 }), claimed = r.captions.find(c => c.words === 'Every push is your heartbeat.').t;
  // The wave shows a beat 1.4 s late and the clock waits 1 s more to be sure of it
  assert.ok(r.pushes.filter(t => t < claimed - 2.4).length >= 4, `claimed ${(claimed - r.pushes[0]).toFixed(1)} s after the first push`);
});

test('no pulse, no push', () => {
  const r = play({ gone: () => true });
  assert.deepEqual(r.pushes, []);
  assert.equal(r.says(20), 'Hold still. Finding your heart…');
  assert.equal(r.says(59), 'No pulse yet. Your light is fine: rest your head and keep still.');
});

test('it asks for more light only when the face is not bright already', () => {
  // On the web page this line sent a person to put a lamp next to a face that was bright enough, and the picture burned
  for (const [light, more] of [[40, true], [130, false]]) {
    const ride = new Ride();
    ride.clear(EPOCH);
    ride.take({ type: 'validation', code: 0 }, EPOCH);
    ride.take({ type: 'camera', fps: 30, light }, EPOCH);
    for (let t = 0; t < 30; t += .5) ride.caption(EPOCH + t);
    assert.equal(/more light/.test(ride.caption(EPOCH + 30)), more, `${light}: ${ride.caption(EPOCH + 30)}`);
  }
});

test('when the face goes away the pushes stop at once and the reason shows', () => {
  const r = play({ checks: [[2, 0], [30, 1], [40, 0]], gone: t => t > 30 && t < 40 });
  assert.deepEqual(r.pushes.filter(t => t > 30.6 && t < 41), []);
  assert.equal(r.says(35), 'I can’t see your face. Sit in front of the camera.');
  assert.ok(r.pushes.some(t => t > 41 && t < 50), 'never came back');
});

test('when SmartSpectra stops giving a pulse rate the pushes stop, even if the wave goes on', () => {
  const r = play({ noRate: t => t > 35 });
  assert.ok(r.pushes.some(t => t > 34 && t < 36));
  assert.deepEqual(r.pushes.filter(t => t > 41), []);
  assert.equal(r.says(50), 'Hold still. Finding your heart…');
});

test('when the reading jumps for no reason the pushes stop, and they come back with the usual pace', () => {
  // As in two real rides: 71 per minute, then 92 with full confidence, while an oximeter stayed at 72
  const r = play({ seconds: 100, rate: t => t > 40 && t < 65 ? 92 : 71 });
  assert.ok(r.pushes.some(t => t > 39 && t < 41));
  assert.deepEqual(r.pushes.filter(t => t > 48 && t < 66), []);
  assert.equal(r.says(55), JUMPED);
  assert.ok(r.pushes.filter(t => t > 78).length > 20, 'never came back');
  assert.ok(r.says(99) !== JUMPED);
});

test('a new pace that lasts a minute is believed', () => {
  const r = play({ seconds: 130, rate: t => t > 40 ? 92 : 71 });
  assert.deepEqual(r.pushes.filter(t => t > 48 && t < 100), []);
  assert.ok(r.pushes.filter(t => t > 112).length > 20, 'still stopped');
});

test('after squats the camera finds a faster heart and rides with it at once', () => {
  const r = play({ seconds: 80, rate: t => t > 35 ? 98 : 72, checks: [[2, 0], [30, 12], [45, 0]], gone: t => t > 30 && t < 45 });
  assert.ok(r.captions.every(c => c.words !== JUMPED));
  assert.ok(r.pushes.filter(t => t > 55).length > 30);
});

test('a heart that calms down or drifts is not a jump', () => {
  // All seen in real rides: from 81 to 92 in 17 seconds, and the way down after squats, slow or fast
  for (const rate of [t => 81 + 11 * Math.min(1, Math.max(0, (t - 30) / 17)), t => 72 + 36 * Math.exp(-t / 45), t => t < 35 ? 98 : 74 + 24 * Math.exp((35 - t) / 6)]) {
    const r = play({ seconds: 90, rate });
    assert.ok(r.captions.every(c => c.words !== JUMPED));
  }
});

test('someone who sits too close hears one thing: move back', () => {
  // As in a real try: no shoulders, then face too high, over and over. One needs the camera down and the other up.
  const checks = [], back = 'Move back. Your head and shoulders must both fit.';
  for (let t = 2, i = 0; t < 50; t += [1.3, 5, 2, .2, 2.6, .1][i++ % 6]) checks.push([t, i % 2 ? 15 : 7]);
  const { captions } = play({ gone: () => true, checks: [...checks, [50, 0]] });
  assert.deepEqual(captions.map(c => c.words), ['Hold still. Finding your heart…', back, 'Hold still. Finding your heart…']);
  assert.ok(captions[1].t < 4 && captions[2].t < 53, JSON.stringify(captions));
});

test('a camera that keeps changing its mind does not make the words flicker', () => {
  const checks = [];
  for (let t = 2, i = 0; t < 59; t += .07 + .9 * Math.abs(Math.sin(7 * i))) checks.push([t, [5, 0, 7, 15, 0, 3][i++ % 6]]);
  const { captions } = play({ gone: () => true, checks });
  assert.ok(captions.length > 3, 'nothing to read');
  captions.slice(1, -1).forEach((c, i) => assert.ok(captions[i + 2].t - c.t > 1.95, `"${c.words}" for ${(captions[i + 2].t - c.t).toFixed(2)} s`));
});

test('a bad place is told only when the app could not solve it in about two seconds', () => {
  const short = play({ gone: () => true, checks: [[2, 7], [2.9, 16], [3.4, 0]] }), long = play({ gone: () => true, checks: [[2, 7], [9, 0]] });
  assert.ok(!short.captions.some(c => /Move back|Too low/.test(c.words)), 'told something that was already solved');
  assert.equal(long.says(5), 'Move back. Your head and shoulders must both fit.');
});

test('a slip of 0.04 s during the ride is told, because the pulse starts over', () => {
  const r = play({ checks: [[2, 0], [30, 12], [30.04, 0]], gone: t => t > 30 && t < 42 });
  assert.equal(r.says(31), 'Hold still for a moment.');
  for (const t of [35, 38, 41]) assert.equal(r.says(t), 'Hold still. Finding your heart…', `at ${t} s`);
  assert.ok(r.pushes.some(t => t > 42 && t < 50), 'never came back');
});

test('the bar counts good seconds in a row, and starts over after any slip', () => {
  const at = (checks, t) => { const { ride } = play({ seconds: t, gone: () => true, checks }); return Math.round(ride.reading.steady(EPOCH + t)); };
  assert.equal(at([], 10), 0);
  assert.equal(at([[2, 7]], 10), 0);
  assert.equal(at([[2, 0]], 10), 8);
  assert.equal(at([[2, 0], [6, 7], [6.04, 0]], 10), 4);
  assert.equal(at([[2, 0]], 59), 57);
});

test('does not guess when the camera and the computer do not share a clock', () => {
  const ride = new Ride(), { packets } = pretendPackets();
  ride.clear(EPOCH);
  for (const p of packets) { ride.take({ type: 'pulse', ...p }, EPOCH + p.now); assert.equal(ride.tick(EPOCH + p.now), false); }
});

test('a wave sample that arrives twice is kept once', () => {
  const ride = new Ride(), wave = [0, .032, .064].map(t => ({ t: EPOCH + t, v: t, confidence: 95, stable: true }));
  ride.clear(EPOCH);
  for (let i = 0; i < 2; i++) ride.take({ type: 'pulse', now: EPOCH + 1, rate: [], wave }, EPOCH + 1);
  assert.equal(ride.reading.wave.length, 3);
});

test('a frozen window does not play the missed beats in a burst', () => {
  const { ride } = play(), thaw = EPOCH + 60 + 2.6; // frozen for 2.6 s, about three beats
  let pushes = 0;
  for (let i = 0; i < 14; i++) if (ride.tick(thaw + i / 72)) pushes++;
  assert.ok(pushes <= 1, `${pushes} pushes in a fifth of a second`);
});

test('a replay gives the same ride as the saved one', () => {
  const live = play(), start = EPOCH + 5000, ride = new Ride(), replay = new Replay(live.saved, start), pushes = [];
  ride.clear(start);
  for (let now = start; !replay.done(now); now += 1 / 72) {
    for (const message of replay.due(now)) ride.take(message, now);
    if (ride.tick(now)) pushes.push(now - replay.base);
  }
  assert.ok(Math.abs(pushes.length - live.pushes.length) <= 2, `${pushes.length} against ${live.pushes.length}`);
  const far = pushes.filter(t => t < 59 && Math.min(...live.pushes.map(p => Math.abs(p - t))) > .05);
  assert.deepEqual(far, []);
});

test('"I can’t see your face" waits for the first seconds of the camera, and then it is said', () => {
  const early = play({ seconds: 20, checks: [[2.3, 1], [2.4, 0]] }), empty = play({ seconds: 20, checks: [[2.3, 1]] });
  assert.ok(!early.captions.some(c => c.words.startsWith('I can’t see')));
  assert.equal(empty.says(6), 'I can’t see your face. Sit in front of the camera.');
});
