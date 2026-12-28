// The web page's own pulse reader, with a pretend face whose true heartbeats are known. No camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Reader, COLUMNS, ROWS, fromFace } from '../src/renderer/reader.js';
import { Ride } from '../src/renderer/ride.js';

// A repeatable random number with a normal spread
function dice(seed) {
  const next = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(next() + 1e-12)) * Math.cos(2 * Math.PI * next());
}
// A face in the middle, and a wall. pulse: how much of the green light each beat takes away
const PLACE = { x: .5, y: .43, size: .37 };
export function pretendFace({ seconds = 40, rate = 72, pulse = .006, lost = 0, sway = 0, flicker = 0, tone = [190, 130, 105], wall = [120, 122, 125], seed = 7, fps = 30 } = {}) {
  const random = dice(seed), beats = [], frames = [];
  for (let t = .4, i = 0; t < seconds; i++) { beats.push(t); t += 60 / (rate + 4 * Math.sin(i / 2)); }
  const wave = t => { const b = beats.findLast(x => x <= t); if (b === undefined) return 0; const d = t - b; return Math.exp(-(((d - .24) / .13) ** 2)) + .3 * Math.exp(-(((d - .52) / .15) ** 2)); };
  for (let i = 0; i < seconds * fps; i++) { // a slow camera keeps each picture open for longer
    const t = i / fps, cells = new Float32Array(COLUMNS * ROWS * 3), light = 1 + flicker * Math.sin(2 * Math.PI * .37 * t) + sway * .02 * random(), v = Array.from({ length: 6 }, (_, k) => wave(t - (k + .5) / 6 / fps)).reduce((a, b) => a + b) / 6, move = sway * Math.sin(2 * Math.PI * .21 * t);
    if (Math.abs(random()) < 1.2533 * lost) continue; // the browser lost this picture
    for (let c = 0; c < COLUMNS * ROWS; c++) {
      const x = c % COLUMNS - 20 - move, y = Math.floor(c / COLUMNS) - 13, face = Math.hypot(x / 5, y / 6.5) < 1, shade = 1 - .03 * Math.abs(x);
      const color = face ? [tone[0] * shade * (1 - .3 * pulse * v), tone[1] * shade * (1 - pulse * v), tone[2] * shade * (1 - .6 * pulse * v)] : wall;
      for (let k = 0; k < 3; k++) cells[3 * c + k] = color[k] * light + .45 * random();
    }
    frames.push({ t, cells });
  }
  return { beats, frames };
}
export function play(face, place = PLACE) {
  const reader = new Reader(), ride = new Ride(), T = 1e6, pushes = []; let first = null, confidence = [];
  ride.clear(T); ride.take({ type: 'validation', code: 0 }, T);
  let clock = 0;
  for (const { t, cells } of face.frames) {
    for (; clock < t; clock += 1 / 60) if (ride.tick(T + clock)) pushes.push(clock); // the window draws 60 times per second, however slow the camera is
    const read = reader.add(T + t, cells, place);
    if (read) { first ??= t; confidence.push(read.rate[0].confidence); ride.take({ type: 'pulse', ...read }, T + t); }
  }
  return { first, confidence: confidence.toSorted((a, b) => a - b)[confidence.length >> 1] ?? 0, pushes, score: ride.score(), rate: ride.reading.rate?.v };
}

test('it finds the pulse of a pretend face, on time', () => {
  // The second number is the least part of the pushes that must land on time. A face with half the light has more noise, and
  // with 7.5 pictures per second a beat has only 6 of them
  for (const [options, least] of [[{}, .85], [{ rate: 58 }, .85], [{ rate: 105 }, .85], [{ tone: [92, 58, 44] }, .75], [{ tone: [150, 150, 158] }, .85], [{ fps: 15 }, .85], [{ fps: 7.5 }, .75], [{ wall: [168, 140, 98] }, .85]]) {
    const face = pretendFace(options), { first, score, rate } = play(face), named = JSON.stringify({ options, first, score, rate });
    assert.ok(first < 13, named);
    assert.ok(Math.abs(rate - (options.rate ?? 72)) < 6, named);
    assert.ok(score.pushes > 15 && score.onTime / score.pushes > least, named);
  }
});

test('lost pictures, a lamp that changes and small movements do not break it', () => {
  for (const options of [{ lost: .4 }, { flicker: .03 }, { sway: .3 }]) {
    const { first, rate, confidence } = play(pretendFace(options)), named = JSON.stringify({ options, first, rate, confidence });
    assert.ok(first < 20 && Math.abs(rate - 72) < 7 && confidence > 55, named);
  }
});

test('only the face counts, and without one there is nothing to read', () => {
  const beside = play(pretendFace({ seconds: 20 }), { x: .12, y: .5, size: .3 }); // the finder pointed at the wall
  assert.equal(beside.pushes.length, 0);
  assert.equal(play(pretendFace({ seconds: 20 }), null).first, null);
});

test('moving is not a pulse', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { pushes } = play(pretendFace({ pulse: 0, seconds: 30, seed, sway: 1.5, flicker: .04, fps: seed % 2 ? 30 : 7.5 }));
    assert.equal(pushes.length, 0, `seed ${seed}: ${pushes.length} pushes`);
  }
});

test('a face without a pulse never gets one', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const { score, pushes } = play(pretendFace({ pulse: 0, seconds: 40, seed, flicker: seed % 3 ? .02 : 0, sway: seed % 2 ? .3 : 0 }));
    assert.equal(pushes.length, 0, `seed ${seed}: ${pushes.length} pushes, ${score.pushes} on a clear pulse`);
  }
});

test('a stopped picture starts it over', () => {
  const reader = new Reader(), { frames } = pretendFace({ seconds: 24 });
  let after = null;
  for (const { t, cells } of frames) { const read = reader.add(t < 12 ? t : t + 3, cells, PLACE); if (read && t >= 12) after ??= t; }
  assert.ok(after > 21, `${after}`);
});

// The whole circle: each push flashes the red screen, the flash lights the face, and the reader sees it.
// share: how much of the flash reaches the face, against what was measured on a real one before the picture dimmed its own light
function circle({ stop = Infinity, share = 1, tint = [1, .2, .3], seconds = 75, fps = 8, seed = 4 }) {
  const random = dice(seed), reader = new Reader(), ride = new Ride(), pushes = [], face = { x: .52, y: .42, size: .62 }, blood = [.03, .13, .07];
  const inFace = Array.from({ length: COLUMNS * ROWS }, (_, c) => fromFace(face, (c % COLUMNS + .5) / COLUMNS, (Math.floor(c / COLUMNS) + .5) / ROWS) < 1.1);
  const flash = u => u < .15 || u > .95 ? 0 : 1.6 * (.5 - .5 * Math.cos(Math.PI * (u < .45 ? (u - .15) / .3 : 1 + (u - .45) / .5)));
  let phase = 0, light = [0, 0, 0], many = 0, since = 0;
  ride.clear(0); ride.take({ type: 'validation', code: 0 }, 0);
  for (let i = 0; i < seconds * 60; i++) {
    const t = i / 60, beat = t < stop ? -.87 * Math.cos(2 * Math.PI * (phase += 78 / 3600)) - .35 * Math.cos(4 * Math.PI * phase - .8) : 0, f = share * pushes.reduce((s, p) => s + flash(t - p), 0);
    for (let k = 0; k < 3; k++) light[k] += tint[k] * f - blood[k] * beat;
    many++;
    if (t - since >= 1 / fps - 1e-6) {
      const cells = new Float32Array(COLUMNS * ROWS * 3);
      for (let c = 0; c < inFace.length; c++) for (let k = 0; k < 3; k++) cells[3 * c + k] = (inFace[c] ? [159, 153, 152] : [119, 129, 125])[k] * (1 + (inFace[c] ? 1 : .1) * light[k] / many / 100) + .35 * random();
      const m = reader.add(t - .5 / fps, cells, face); if (m) ride.take({ type: 'pulse', ...m }, t);
      light = [0, 0, 0]; many = 0; since = t;
    }
    if (ride.tick(t)) pushes.push(t);
  }
  return pushes;
}
test('the light of the screen on the face never keeps a ride going without a pulse', () => {
  const alive = circle({ share: .15 }), late = alive.filter(t => t > 30);
  assert.ok(late.length > 50, `with a pulse it goes on: ${late.length} pushes in 45 seconds at 78 per minute`);
  for (const [share, tint, seed] of [[.15, [1, .2, .3], 4], [.15, [.91, .35, .28], 5], [1, [1, .2, .3], 6]]) {
    const pushes = circle({ stop: 40, share, tint, seed }).filter(t => t > 40), last = pushes.at(-1) ?? 40;
    assert.ok(pushes.length <= 14 && last < 55, `the pulse stopped at 40 s: ${pushes.length} more pushes, the last one at ${last.toFixed(1)} s`);
  }
});
