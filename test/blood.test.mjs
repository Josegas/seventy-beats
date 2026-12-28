// The glow of the blood: it must find skin that follows the pulse, and must not invent it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Blood, COLUMNS, ROWS } from '../src/renderer/blood.js';

const START = 1_790_000_000;
function random(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pulse = t => Math.sin(2 * Math.PI * 1.15 * t) + .3 * Math.sin(4 * Math.PI * 1.15 * t); // 69 per minute
const FACE = { x: 40, y: 22, rx: 8, ry: 11 };

// A picture with noise, light that flickers, and a face whose color follows the pulse by `change`
function watch({ change = .003, noise = .004, seconds = 12, late = .07, face = FACE, seed = 1, extra = () => 0 } = {}) {
  const r = random(seed), blood = new Blood();
  for (let t = 0; t < seconds; t += 1 / 30) {
    const cells = new Float32Array(COLUMNS * ROWS), light = .002 * Math.sin(t * 9);
    for (let i = 0; i < cells.length; i++) {
      const x = i % COLUMNS, y = Math.floor(i / COLUMNS), skin = ((x - face.x) / face.rx) ** 2 + ((y - face.y) / face.ry) ** 2 < 1;
      cells[i] = -.2 + light + noise * (r() + r() + r() - 1.5) * 2 - (skin ? change / 2 * pulse(t - late) : 0) + extra(x, y, t);
    }
    blood.frame(START + t, cells);
  }
  blood.wave(Array.from({ length: Math.floor((seconds - 1) * 30) }, (_, i) => ({ t: START + i / 30, v: pulse(i / 30) })));
  return blood;
}

test('a face lights up where it is, with about the change it really has', () => {
  const map = watch().learn();
  assert.ok(map, 'nothing found');
  assert.ok(Math.abs(map.x * COLUMNS - FACE.x) < 3 && Math.abs(map.y * ROWS - FACE.y) < 3, `${map.x} ${map.y}`);
  assert.ok(map.percent > .15 && map.percent < .6, map.percent.toFixed(2));
  assert.ok(Math.abs(map.late - .07) < .07);
  const glow = (x, y) => map.glow[y * COLUMNS + x];
  assert.ok(glow(FACE.x, FACE.y) > .5 && glow(5, 5) < .1 && glow(75, 50) < .1);
});

test('without blood in the picture nothing glows', () => {
  for (let seed = 1; seed <= 6; seed++) assert.equal(watch({ change: 0, seed }).learn(), null);
});

test('a change that is too big for blood does not glow', () => {
  const blood = watch({ change: .06 });
  assert.equal(blood.learn(), null);
  assert.ok(blood.tried.percent > 3);
});

test('something that beats the other way, or outside of the middle, is not a face', () => {
  assert.equal(watch({ change: -.003 }).learn(), null);
  assert.equal(watch({ change: 0, extra: (x, y, t) => x > 68 && y < 20 ? -.02 * pulse(t) : 0 }).learn(), null);
});

test('it needs some seconds of picture and wave, and forgets the pictures once it knows', () => {
  assert.equal(watch({ seconds: 7 }).learn(), null);
  const blood = watch();
  blood.learn();
  assert.equal(blood.frames.length, 0);
});

test('the level goes from 0 between beats to 1 on a beat, and is 0 when nothing is known', () => {
  const blood = watch(), levels = Array.from({ length: 90 }, (_, i) => blood.level(START + 4 + i / 60));
  assert.ok(Math.max(...levels) > .98 && Math.min(...levels) < .02);
  assert.equal(blood.level(START + 60), 0);
});

test('when the page knows where the face is, the light stays on it', () => {
  // A wooden wall beside the face that seems to follow the pulse: the noise of a compressed picture can do that
  const wood = (x, y, t) => y > 24 && y < 32 && (x < 28 || x > 52) ? -.002 * pulse(t - .07) : 0, face = { x: .5, y: .38, size: .5 };
  const free = watch({ extra: wood }).learn(), kept = watch({ extra: wood }).learn(face), side = map => map.glow[28 * COLUMNS + 57];
  assert.ok(side(free) > .2, `the wall did not light up: ${side(free)}`);
  assert.equal(side(kept), 0);
  assert.ok(kept.glow[22 * COLUMNS + 40] > .5);
});
