// The game of the two hearts: fair, and impossible to answer from anything but the beat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TwoHearts, LEVELS, REVEAL, askWords, answerWords, heartsWords } from '../src/renderer/two-hearts.js';
import { pretendPackets } from './pretend-heart.mjs';

function random(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Plays a heart into the game. choose(game, now) returns -1, 1 or nothing on every frame.
function play({ seconds = 120, rate = 70, seed = 1, clear = () => true, choose = () => null } = {}) {
  const { beats } = pretendPackets({ seconds, rate: () => rate, seed }), game = new TwoHearts(random(seed)), events = [], frames = [];
  let i = 0;
  for (let now = 0; now < seconds; now += 1 / 72) {
    for (; beats[i] <= now; i++) { const e = game.push(now, 60 / rate, clear(now)); if (e) events.push([now, e]); }
    const e = game.tick(now, clear(now));
    if (e) events.push([now, e]);
    const pick = game.choosing && choose(game, now);
    if (pick && game.answer(pick, now)) events.push([now, 'answer']);
    frames.push({ now, lights: game.lights(now), side: game.side });
  }
  return { game, events, frames };
}
const after = beats => (game, now) => game.mine.length > beats ? game.side : null;

test('a round opens after a few beats, and only with a clear pulse', () => {
  assert.ok(play({ seconds: 20 }).events[0][0] > 4);
  assert.deepEqual(play({ seconds: 60, clear: () => false }).events, []);
});

test('both lights get the same beat of light, and your side is chosen at random', () => {
  const sides = [], tops = { mine: 0, other: 0 };
  for (let seed = 1; seed <= 200; seed++) {
    const { game, frames } = play({ seconds: 17, seed });
    sides.push(game.side);
    if (seed < 20) for (const { lights } of frames) if (lights) { tops.mine = Math.max(tops.mine, lights.mine); tops.other = Math.max(tops.other, lights.other); }
  }
  const left = sides.filter(s => s === -1).length;
  assert.ok(left > 75 && left < 125, `${left} of 200 on the left`);
  assert.ok(Math.abs(tops.mine - tops.other) < .02);
});

test('the stranger beats as far from your pace as the level says, faster and slower', () => {
  const found = [];
  for (let seed = 1; seed <= 60; seed++) for (const r of play({ seconds: 40, seed, choose: after(20) }).game.rounds.slice(0, 1)) found.push(r.difference);
  assert.ok(found.some(d => d > 0) && found.some(d => d < 0));
  const size = found.reduce((s, d) => s + Math.abs(d), 0) / found.length;
  assert.ok(Math.abs(size - LEVELS[0]) < .05, size.toFixed(3));
});

test('right answers bring the stranger closer, wrong ones take it away', () => {
  const good = play({ seconds: 200, choose: after(10) }).game, bad = play({ seconds: 200, choose: (g, now) => after(10)(g, now) && -g.side }).game;
  assert.ok(good.rounds.length >= 5 && good.score().right === good.rounds.length);
  assert.equal(good.level, Math.min(LEVELS.length - 1, good.rounds.length));
  assert.equal(bad.score().right, 0);
  assert.equal(bad.level, 0);
});

test('an answer before three beats does not count, and a round without one closes by itself', () => {
  const { events, game } = play({ seconds: 60, choose: (g) => g.mine.length <= 3 ? 1 : null });
  assert.equal(game.rounds.length, 0);
  assert.equal(events[1][1], 'late');
});

test('losing the clear pulse cancels the round and nothing is counted', () => {
  const { events, game } = play({ seconds: 30, clear: now => now < 13, choose: after(20) });
  assert.deepEqual(events.map(e => e[1]), ['open', 'cancelled']);
  assert.equal(game.rounds.length, 0);
});

test('after the answer your light comes back to the middle and the stranger goes out', () => {
  const { events, frames } = play({ seconds: 40, choose: after(6) }), at = events.find(e => e[1] === 'answer')[0];
  const end = frames.findLast(f => f.lights && f.now < at + REVEAL);
  assert.ok(end.lights.apart < .01 && end.lights.other < .01);
  assert.equal(events.find(e => e[1] === 'done')[0] > at + REVEAL - .1, true);
});

// Someone who only feels their pulse (with a shaky finger) and looks at the lights must do much better than luck.
test('a person who feels their pulse can find it, and a coin cannot', () => {
  let right = 0, coin = 0, n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = random(seed + 900), shake = () => .05 * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    const { game } = play({ seconds: 27, seed });
    if (game.mine?.length < 12) continue;
    const felt = game.mine.map(t => t - .1 + shake()); // a fixed delay between the neck and the light
    const steady = lights => { let x = 0, y = 0, k = 0; for (const t of lights) { const i = felt.findIndex(f => f > t); if (i < 1) continue; const a = 2 * Math.PI * (t - felt[i - 1]) / (felt[i] - felt[i - 1]); x += Math.cos(a); y += Math.sin(a); k++; } return Math.hypot(x, y) / k; };
    n++; if (steady(game.mine) > steady(game.other)) right++;
    if (r() < .5) coin++;
  }
  assert.ok(n > 40 && right / n > .9, `${right} of ${n}`);
  assert.ok(coin / n < .7);
});

test('the words say what happened, luck included', () => {
  assert.deepEqual(answerWords({ right: false, difference: -.094 }), ['No, that was a stranger. This one is you.', 'The stranger beats 9% slower.']);
  assert.equal(heartsWords({ right: 3, of: 4, closest: .131 }), 'You found your own heart 3 of 4 times. Luck alone gives 2. The closest stranger you told apart was 13% away. ');
  assert.equal(heartsWords({ right: 0, of: 1, closest: null }), 'You found your own heart 0 of 1 time. Luck alone gives 0.5. ');
  assert.equal(heartsWords({ right: 0, of: 0, closest: null }), '');
  assert.match(heartsWords({ right: 2, of: 2, closest: .1 }, false, true), /^You found your own heart 2 of 2 times, only by feeling it\. /);
  assert.match(askWords(false, true)[1], /^The sound is your heart/);
  assert.match(askWords(false, false)[1], /^Feel your pulse/);
  assert.match(askWords(true)[0], /the heart you hear/);
});
