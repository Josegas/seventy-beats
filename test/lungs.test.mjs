// In the lungs a person moves their own heart. The app must show it when it happens, and never claim more than it saw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Lungs, REVEAL, breatheWords, waitWords, toldWords, breathsWords } from '../src/renderer/lungs.js';
import { AT_REST } from './at-rest.mjs';
import { BREATH, Chest, WIDE, breathingIn, follows, guideAt, paceAt, paceLine, softPace } from '../src/renderer/breath.js';
import { Ride } from '../src/renderer/ride.js';

function random(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const NOW = 1000, LATE = 1.5; // the camera knows each heartbeat about 1.5 s later

// A person: the real rhythm of someone at rest, plus a wave of this size that follows the guide from the first breath of the round
function person({ size = 6, seed = 1, seconds = 160, delay = .8 } = {}) {
  const r = random(seed), normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), people = Object.values(AT_REST);
  const gaps = people[Math.floor(r() * people.length)], usual = gaps.reduce((a, b) => a + b) / gaps.length, base = .7 + .25 * r(), beats = [];
  for (let t = NOW - 40, k = Math.floor(60 * r()); t < NOW + seconds;) {
    const breath = t > NOW + 1.5 ? size * (2 * guideAt(t - delay, NOW + 1.5) - 1) : 0;
    t += 60 / (60 / (base * (1 + .6 * (gaps[k++ % gaps.length] / usual - 1))) + breath);
    beats.push(t + .02 * normal());
  }
  return beats;
}
// Plays one round from the moment you arrive
function play({ clear = () => true, end = now => now - LATE, until = 80, breath, ...who } = {}) {
  const beats = person(who), game = new Lungs(), known = now => beats.filter(b => b <= now - LATE), events = [];
  game.open(NOW, known(NOW), NOW - LATE);
  for (let now = NOW + .1; now < NOW + until && game.on; now += .1) {
    const event = game.tick(now, known(now), end(now), clear(now), breath?.(game));
    if (event) events.push([now - NOW, event]);
  }
  return { game, events, beats, round: game.rounds[0] };
}

test('the guide takes as long in as out, and starts with empty lungs', () => {
  assert.deepEqual([0, BREATH / 2, BREATH].map(t => +guideAt(t, 0).toFixed(6)), [0, 1, 0]);
  assert.deepEqual([1, BREATH / 2 + 1].map(t => breathingIn(t, 0)), [true, false]);
});

test('the pace comes from the beats, and a beat that the camera missed does not bend it', () => {
  const beats = Array.from({ length: 30 }, (_, i) => i * .8), line = paceLine(beats.filter((_, i) => i !== 12));
  assert.ok(line.every(p => Math.abs(p.v - 75) < .01));
  assert.equal(line.length, 29);
  assert.equal(paceLine([...beats.slice(0, 12), ...beats.slice(12).map(b => b + 5)]).length, 28, 'a long hole is not a slow heartbeat');
  assert.ok(Number.isNaN(paceAt([], 5)));
});

test('a beat missed at the top of a deep breath stays a fast one', () => {
  // The first real round went like this: 720, 700, then one long gap of 1180 that was two beats, 610, 770
  const gaps = [.79, .80, .83, .80, .73, .70, 1.18, .61, .77, .78, .87, .89, .87, .84], beats = [0]; for (const g of gaps) beats.push(beats.at(-1) + g);
  const line = paceLine(beats), middle = (beats[6] + beats[7]) / 2;
  assert.ok(paceAt(line, middle) > 90, paceAt(line, middle));
  assert.ok(Math.min(...line.map(p => p.v)) > 65);
});

test('the light never runs away while it waits for the camera', () => {
  const beats = [0]; for (let gap = 1; gap > .55; gap -= .05) beats.push(beats.at(-1) + gap); // a heart that speeds up hard
  const line = paceLine(beats), last = line.at(-1);
  assert.ok(paceAt(line, last.t + 1) > last.v);
  assert.ok(paceAt(line, last.t + 60) <= last.v + 10);
});

test('a heart that follows the breath is recognized, with its size', () => {
  const guide = t => guideAt(t, NOW + 1.5), line = paceLine(person({ size: 7 }));
  const fit = follows(line, guide, NOW + 3, NOW + 40);
  assert.ok(fit.like > .85, fit.like);
  assert.ok(fit.high - fit.low > 10 && fit.high - fit.low < 16, `${fit.low} to ${fit.high}`);
});

test('the light climbs while you breathe in and sinks while you breathe out', () => {
  let together = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { game } = play({ seed, size: 4, until: 1.6 + 2 * BREATH }), heights = [], air = [];
    for (let t = game.from + 1.5; t < game.at - LATE; t += .25) { heights.push(game.height(t)); air.push(guideAt(t - 1, game.from)); }
    const top = heights[air.indexOf(Math.max(...air))], bottom = heights[air.indexOf(Math.min(...air.slice(8)), 8)];
    assert.ok(heights.every(h => Math.abs(h) <= 1.7));
    if (top > bottom + .5) together++;
  }
  assert.ok(together >= 36, `${together} of 40`);
});

test('a clear answer takes two breaths, and an unclear one gets a third. Nobody needs a key', () => {
  const strong = Array.from({ length: 30 }, (_, i) => play({ seed: i + 1, size: 7 })), still = Array.from({ length: 30 }, (_, i) => play({ seed: i + 1, size: 0 }));
  for (const { events } of [...strong, ...still]) { assert.deepEqual(events.map(e => e[1]), ['told', 'done']); assert.ok(Math.abs(events[1][0] - events[0][0] - REVEAL) < .3); }
  const took = p => p.events[0][0] - 1.5, two = 2 * BREATH + 2.5;
  assert.ok(strong.filter(p => p.round.clear && took(p) < two).length >= 27, `${strong.filter(p => p.round.clear && took(p) < two).length} of 30 after two breaths`);
  assert.ok(Math.min(...strong.map(took)) >= 2 * BREATH && Math.max(...still.map(took)) < 3 * BREATH + 2.5);
});

test('a heart that ignores the breath is almost never said to follow it', () => {
  let claims = 0; for (let seed = 1; seed <= 100; seed++) if (play({ size: 0, seed }).round.clear) claims++;
  assert.ok(claims <= 10, `${claims} of 100`);
});

test('a person who breathes in before the guide is compared with their own chest, or found with the guide', () => {
  const chest = game => ({ own: true, at: t => guideAt(t + 2.2, game.from) }), { game } = play({ size: 7, delay: -1.8, until: 34, breath: chest });
  const own = game.look(chest(game)), guide = game.look();
  assert.ok(own.like > .8 && own.late >= 0 && own.late <= 1, `${own.like} at ${own.late}`);
  assert.ok(guide.like > .8 && guide.late < -1, `${guide.like} at ${guide.late}`);
  assert.deepEqual([own.own, guide.own, own.clear], [true, false, true]);
});

test('a round of a saved ride lasts as long as it did', () => {
  const beats = person(), game = new Lungs(), known = now => beats.filter(b => b <= now - LATE); let told = null;
  game.open(NOW, known(NOW), NOW - LATE, { from: NOW + 1, until: NOW + 17 });
  for (let now = NOW; now < NOW + 30; now += .1) if (game.tick(now, known(now), now - LATE, true) === 'told') told = now;
  assert.ok(Math.abs(told - NOW - 17) < .2);
});

test('a short slip of the pulse changes nothing. When it is gone, the lungs wait and a new round begins with it', () => {
  assert.equal(play({ clear: now => now < NOW + 10 || now > NOW + 12, until: 20 }).events.length, 0);
  const { events, game } = play({ clear: now => now < NOW + 10 || now > NOW + 36, until: 58 });
  assert.deepEqual(events.map(e => e[1]), ['lost', 'back']);
  assert.ok(events[1][0] > 36 && events[1][0] < 38 && game.breathing);
  assert.ok(Math.abs((game.from - NOW - 1.5) % BREATH) < 1e-6, 'the guide goes on without a jump');
  assert.deepEqual(play({ clear: now => now < NOW + 10, until: 90 }).events.map(e => e[1]), ['lost', 'cancelled']);
});

test('losing the signal in the middle of a round never stops the app', () => {
  // It once did: the camera said "too dark" while the result was on the screen, and the window froze
  for (const lostAt of [5, 16, 22, 26, 38]) {
    const { events, game } = play({ end: now => now < NOW + lostAt ? now - LATE : -Infinity, clear: now => now < NOW + lostAt, until: 110 });
    assert.ok(events.length && !game.on);
    for (const t of [NOW + lostAt, NOW + 80]) assert.ok(Number.isFinite(game.height(t)));
  }
  // The same with the real clock of the app: a clear pulse for 40 seconds, and then nothing at all
  const ride = new Ride(), game = new Lungs(), events = []; ride.clear(NOW);
  for (let now = NOW; now < NOW + 75; now += 1 / 30) {
    const wave = []; for (let k = 0; k < 2 && now < NOW + 40; k++) wave.push({ t: now - 1.1 + k / 60, v: Math.max(0, Math.cos(2 * Math.PI * (now + k / 60) / .8)) ** 6, confidence: 99 });
    if (wave.length) ride.take({ type: 'pulse', now, rate: Math.round(now * 30) % 30 ? [] : [{ t: now - 1.5, v: 75, confidence: 99, stable: true }], wave }, now);
    ride.tick(now);
    const c = ride.clock;
    if (!game.on && !events.length && now > NOW + 20) game.enter(now, c.known, c.knownUntil, ride.seeing(now));
    const event = game.tick(now, c.known, c.knownUntil, ride.seeing(now)); if (event) events.push(event);
  }
  assert.deepEqual(events, ['lost']);
  assert.ok(game.waiting && Number.isFinite(ride.clock.knownUntil) && ride.clock.known.length > 40);
});

test('without a clear pulse you arrive and breathe, and the light begins when the pulse is there', () => {
  const beats = person({ size: 6 }), game = new Lungs(), known = now => beats.filter(b => b <= now - LATE), events = [];
  game.enter(NOW, [], -Infinity, false);
  assert.ok(game.on && game.waiting && !game.breathing && game.lights(NOW + 3).lines === 0 && Number.isNaN(game.pace()));
  for (let now = NOW; now < NOW + 30; now += .1) { const event = game.tick(now, now < NOW + 20 ? [] : known(now), now < NOW + 20 ? -Infinity : now - LATE, now > NOW + 20); if (event) events.push(event); }
  assert.deepEqual(events, ['back']);
});

test('the number next to the light is a pace that was measured', () => {
  const { game, beats } = play({ until: 20 }), gaps = beats.filter(b => b <= game.at - LATE).slice(-5).map((b, i, a) => i ? 60 / (b - a[i - 1]) : null).slice(1);
  assert.ok(game.pace() >= Math.min(...gaps) - .5 && game.pace() <= Math.max(...gaps) + .5, `${game.pace()} among ${gaps.map(Math.round)}`);
});

test('the words say what is happening, and only a chest that is seen right now is called live', () => {
  assert.deepEqual(breatheWords(1, 'Your', 'live'), ['Breathing in speeds your heart up. Watch the light climb.', 'The walls open with your real breath, seen by the camera.']);
  assert.deepEqual(breatheWords(7, 'Their', 'saved'), ['Breathing out slows their heart down. Watch the light sink.', 'The walls open with their real breath.']);
  assert.match(breatheWords(1)[1], /show how to breathe/);
  assert.match(breatheWords(BREATH + 1, 'The').join(' '), /the simulated heart up\. .* answers a moment later/);
  assert.match(waitWords(true, '', 'Your', 'live').join(' '), /lost your pulse, but I still see your breath\. .*25 seconds/);
  assert.equal(waitWords(true, 'Too dark. Face a lamp or a window.')[1], 'Too dark. Face a lamp or a window.');
  assert.doesNotMatch(waitWords(false, '')[0], /lost/);
  assert.deepEqual(toldWords({ clear: true, low: 74.6, high: 97.6 }), ['You just moved your own heart with your breath.', 'Breathing in took it from about 75 to 98 beats per minute.']);
  assert.deepEqual(toldWords({ clear: false, low: 80, high: 82, slowest: 71.8, fastest: 101.2 }), ['Your heart went between 72 and 101 beats per minute.', 'This time it did not clearly follow your breath. That is common. Slower breaths help.']);
  assert.equal(toldWords({ clear: false, slowest: Infinity, fastest: -Infinity })[0], 'Your heart kept its pace.');
  assert.equal(breathsWords([{ clear: false, low: 60, high: 90 }]), '');
  assert.equal(breathsWords([{ clear: true, low: 61.6, high: 74.4 }, { clear: true, low: 70, high: 75 }]), 'Breathing in took your heart from about 62 to 74 beats per minute. ');
});

test('one note sounds for every heartbeat', () => {
  const beats = person(), game = new Lungs(), known = now => beats.filter(b => b <= now - LATE); let heard = 0;
  game.open(NOW, known(NOW), NOW - LATE);
  for (let now = NOW; now < NOW + 20; now += 1 / 60) { game.tick(now, known(now), now - LATE, true); heard += game.sounds(now).length; }
  assert.ok(Math.abs(heard - beats.filter(t => t > NOW - game.late && t <= NOW + 20 - game.late).length) <= 1);
});

const trace = (f, end = NOW + 30) => { const c = new Chest(), s = []; for (let t = NOW - 12; t < end; t += .033) s.push({ t, v: f(t) }); c.add(s); return c; };
test('the chest is measured against its own last breaths, and a deeper one makes the scale grow at once', () => {
  // Quiet breaths of 4 seconds, and then slow ones that are 20 times bigger, as in the first real round
  const c = trace(t => t < NOW ? .5 * Math.sin(2 * Math.PI * t / 4) : 10 * (2 * guideAt(t, NOW) - 1));
  const at = (from, to) => { const v = []; for (let now = from; now < to; now += 1 / 60) { c.follow(now); v.push(c.level(now)); } return v; };
  assert.ok(Math.max(...at(NOW - 4, NOW - .5)) > .9, 'a quiet breath opens the walls too');
  const deep = at(NOW + 11, NOW + 22);
  assert.ok(Math.max(...deep) > .95 && Math.min(...deep) < .05);
  assert.ok(Math.abs(deep.indexOf(Math.max(...deep)) / 60 - BREATH / 2) < 1, 'the walls are widest when the lungs are full');
  const during = c.during(NOW, NOW + 22); assert.ok(during(NOW + BREATH / 2) > .97 && during(NOW + BREATH) < .03);
});

test('a hole in the trace starts it again: the camera saw something else in between', () => {
  const c = trace(t => Math.sin(t), NOW);
  assert.ok(c.sees(NOW) && c.saw(NOW - 10) && !c.sees(NOW + 2));
  c.add([{ t: NOW + 3, v: 500 }]);
  assert.ok(!c.sees(NOW + 3) && !c.saw(NOW) && c.s.length === 1);
});

test('which way the chest goes: up with a breath in, unless it clearly fits the guide upside down', () => {
  const early = trace(t => 3 * guideAt(t + 2.4, NOW)).match(NOW, NOW + 30); // this person breathes in before the guide
  assert.ok(early.like > .97 && early.up === 1 && Math.abs(early.late + 2.4) < .3, JSON.stringify(early));
  const down = trace(t => 40 - 3 * guideAt(t - .7, NOW)), match = down.match(NOW, NOW + 30);
  assert.ok(match.like > .97 && match.up === -1 && Math.abs(match.late - .7) < .3);
  down.up = match.up; assert.ok(down.during(NOW + 5, NOW + 30)(NOW + BREATH / 2 + .7 + BREATH) > .9);
  const drift = Array.from({ length: 60 }, (_, seed) => { const r = random(seed); let v = 0; return trace(() => v = .98 * v + r() - .5).match(NOW, NOW + 30).up; });
  assert.ok(drift.filter(up => up < 0).length <= 3, 'a trace that only drifts is almost never turned around');
  assert.equal(new Chest().match(NOW, NOW + 30).like, 0);
  assert.ok(Number.isNaN(new Chest().level(NOW)));
  assert.equal(trace(t => t, NOW + 5).match(NOW, NOW + 30).like, 0); // it stopped long ago
});

test('the reader of the web page places its beats less exactly, so there the pace is softened more', () => {
  let seed = 7; const luck = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - .5; };
  const range = (line, from = 10, to = 90) => { const v = []; for (let t = from; t < to; t += .25) v.push(softPace(line, t)); return [Math.min(...v), Math.max(...v)]; };
  const steady = Array.from({ length: 130 }, (_, i) => i * .8 + .12 * luck()), size = ([low, high]) => high - low;
  assert.ok(size(range(paceLine(steady, WIDE))) < .65 * size(range(paceLine(steady))), 'a steady heart looks steadier');
  const breathing = []; for (let t = 0, phase = 0, n = 0; t < 100; t += .002) { phase += (80 + 12 * Math.sin(2 * Math.PI * t / BREATH)) / 60 * .002; if (Math.floor(phase) > n) { n = Math.floor(phase); breathing.push(t); } }
  const [low, high] = range(paceLine(breathing, WIDE));
  assert.ok(low < 72 && high > 88, `a true wave from 68 to 92 stays: ${low.toFixed(0)} to ${high.toFixed(0)}`);
});
