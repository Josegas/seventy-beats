// The round in the lungs: a person's heart follows their breath, and the game must be fair and never claim more than it saw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Lungs, LEVELS, READY, REVEAL, askBreath, waitWords, breathWords, breathsWords } from '../src/renderer/lungs.js';
import { AT_REST, SLOW } from '../src/renderer/strangers.js';
import { BREATH, Chest, breathingIn, follows, guideAt, likeness, paceAt, paceLine } from '../src/renderer/breath.js';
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
// Plays one round. answer(game, now) gives -1, 1 or nothing on every step
function play({ level = 0, answer = () => null, clear = () => true, end = now => now - LATE, until = 80, ...who } = {}) {
  const beats = person(who), game = new Lungs(random(1 + (who.seed ?? 1))), known = now => beats.filter(b => b <= now - LATE), events = [];
  game.level = level;
  game.open(NOW, known(NOW), NOW - LATE);
  for (let now = NOW + .1; now < NOW + until && game.on; now += .1) {
    const event = game.tick(now, known(now), end(now), clear(now));
    if (game.breathed(now)) game.judge();
    if (event) events.push([now - NOW, event]);
    const side = game.choosing && answer(game, now), round = side && game.answer(side, now);
    if (round) events.push([now - NOW, round]);
  }
  return { game, events, beats };
}
const after = seconds => (game, now) => now - game.from > seconds ? game.side : null;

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

test('anyone whose heart moves with the breath can find it: the line that goes with the breath is theirs', () => {
  for (const level of [0, 1, 2]) {
    let right = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { game } = play({ level, seed, size: 4, until: 1.6 + 2 * BREATH }), times = [];
      for (let t = game.from + 1; t < game.at; t += .25) times.push(t);
      // A watcher who sees nothing but the two drawn lines
      const best = i => Math.max(...[0, .5, 1, 1.5, 2, 2.5].map(late => likeness(times.map(t => game.height(i, t)), times.map(t => guideAt(t - late, game.from)))));
      if (best(0) > best(1)) right++;
    }
    assert.ok(right >= 36, `level ${level}: ${right} of 40`);
  }
});

test('a person who breathes in before the guide is compared with their own chest, or found with the guide', () => {
  const { game } = play({ size: 7, delay: -1.8, until: 34 }), chest = t => guideAt(t + 2.2, game.from);
  const own = game.look({ own: true, at: chest }), guide = game.look();
  assert.ok(own.like > .8 && own.late >= 0 && own.late <= 1, `${own.like} at ${own.late}`);
  assert.ok(guide.like > .8 && guide.late < -1, `${guide.like} at ${guide.late}`);
  assert.deepEqual([own.own, guide.own], [true, false]);
  assert.ok(own.strangerLike < own.like);
});

test('nothing else gives the answer away: side, brightness and size are the same for both', () => {
  const left = Array.from({ length: 200 }, (_, seed) => play({ seed, until: .3 }).game.side).filter(s => s < 0).length;
  assert.ok(left > 75 && left < 125, `${left} of 200 on the left`);
  const tops = [[], []];
  for (let seed = 1; seed <= 20; seed++) {
    const { game } = play({ seed, until: 25 }), light = [0, 0], high = [0, 0];
    for (let t = game.at - 6; t < game.at; t += 1 / 72) { game.flashes(t).forEach((f, i) => { light[i] = Math.max(light[i], f); }); [0, 1].forEach(i => { high[i] = Math.max(high[i], Math.abs(game.height(i, t))); }); }
    assert.ok(Math.abs(light[0] - light[1]) < .06);
    high.forEach((h, i) => tops[i].push(h));
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(Math.abs(mean(tops[0]) - mean(tops[1])) < .2, tops.map(mean).join(' and '));
});

test('the stranger is a real rhythm at your average pace, and does not breathe with you by chance', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const { game } = play({ seed, until: .3, level: seed % 3 }), line = paceLine(game.stranger);
    assert.ok(follows(line, t => guideAt(t, game.from), game.from + 1, game.from + 3 * BREATH, 3).like < .6);
    const pace = beats => (beats.at(-1) - beats[0]) / (beats.length - 1);
    assert.ok(Math.abs(pace(game.stranger) / pace(game.hearts[0].beats) - 1) < .25);
  }
});

test('an answer needs one whole breath, and lines that tell both hearts apart', () => {
  const opens = who => { const { events } = play({ answer: game => game.side, until: 50, ...who }); return events[0][0] - 1.5; };
  const moved = Array.from({ length: 30 }, (_, i) => opens({ seed: i + 1, size: 7 })), still = Array.from({ length: 30 }, (_, i) => opens({ seed: i + 1, size: 0 }));
  assert.ok(Math.min(...moved, ...still) >= READY);
  assert.ok(moved.filter(t => t < READY + 6).length >= 18, `soon for ${moved.filter(t => t < READY + 6).length} of 30`);
  assert.ok(still.filter(t => t > READY + 6).length >= 15, `later for ${still.filter(t => t > READY + 6).length} of 30`);
  assert.ok(Math.max(...still) < 3 * BREATH + .5, 'it must open at some time');
});

test('two right answers in a row bring a closer stranger, and a wrong one an easier one', () => {
  const { game, events } = play({ answer: after(24) }), [, round] = events[0];
  assert.deepEqual([round.right, round.level, game.level, game.rounds.length], [true, 0, 0, 1]);
  game.open(NOW + 90, person().filter(b => b < NOW + 88), NOW + 88.5);
  assert.equal(game.fair, false, 'a new round starts from zero');
  game.fair = true;
  game.answer(game.side, NOW + 90 + READY + 2);
  assert.equal(game.level, 1);
  assert.equal(play({ level: 1, answer: (g, now) => after(24)(g, now) && -g.side }).game.level, 0);
  assert.equal(events[1][1], 'done');
  assert.ok(Math.abs(events[1][0] - events[0][0] - REVEAL) < .3);
});

test('without an answer the round tells it by itself, so nobody needs the keys', () => {
  const { events, game } = play({ until: 90 });
  assert.deepEqual(events.map(e => e[1]), ['late', 'done']);
  assert.equal(game.rounds.length, 0);
});

test('a short slip of the pulse changes nothing. When it is gone, the lungs wait and a new round begins with it', () => {
  assert.equal(play({ clear: now => now < NOW + 10 || now > NOW + 12, until: 30 }).events.length, 0);
  const { events, game } = play({ clear: now => now < NOW + 10 || now > NOW + 36, until: 60 });
  assert.deepEqual(events.map(e => e[1]), ['lost', 'back']);
  assert.ok(events[1][0] > 36 && events[1][0] < 38 && game.choosing);
  assert.ok(Math.abs((game.from - NOW - 1.5) % BREATH) < 1e-6, 'the guide goes on without a jump');
  assert.ok(!game.ready(game.since + READY - 1), 'the new round needs its own whole breath');
  assert.deepEqual(play({ clear: now => now < NOW + 10, until: 90 }).events.map(e => e[1]), ['lost', 'cancelled']);
});

test('losing the signal in the middle of a round never stops the app', () => {
  // It once did: the camera said "too dark" while the answer was on the screen, and the window froze
  for (const answer of [() => null, after(14)]) for (const lostAt of [5, 16, 22]) {
    const { events, game } = play({ answer, end: now => now < NOW + lostAt ? now - LATE : -Infinity, clear: now => now < NOW + lostAt, until: 90 });
    assert.ok(events.length && !game.on);
    for (const t of [NOW + lostAt, NOW + 80]) for (const i of [0, 1]) assert.ok(Number.isFinite(game.height(i, t)));
  }
  // The same with the real clock of the app: a clear pulse for 40 seconds, and then nothing at all
  const ride = new Ride(), game = new Lungs(random(5)), events = []; ride.clear(NOW);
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

test('without a clear pulse you arrive and breathe, and the round begins when the pulse is there', () => {
  const beats = person({ size: 6 }), game = new Lungs(random(2)), known = now => beats.filter(b => b <= now - LATE), events = [];
  game.enter(NOW, [], -Infinity, false);
  assert.ok(game.on && game.waiting && !game.choosing && game.lights(NOW + 3).lines === 0);
  for (let now = NOW; now < NOW + 30; now += .1) { const event = game.tick(now, now < NOW + 20 ? [] : known(now), now < NOW + 20 ? -Infinity : now - LATE, now > NOW + 20); if (event) events.push(event); }
  assert.deepEqual(events, ['back']);
  assert.equal(game.answer(1, NOW + 25), null);
});

test('every breath is counted, and only a clear wave is called one', () => {
  const strong = play({ size: 7, answer: after(37) }).events[0][1], none = play({ size: 0, seed: 4, answer: after(37) }).events[0][1];
  assert.deepEqual([strong.breaths, strong.count], [3, 3]);
  assert.match(breathWords(strong)[1], /^With each breath in it sped up, from about \d+ to \d+ beats per minute\.$/);
  assert.match(breathWords({ ...none, like: .2 })[1], /did not clearly follow your breath this time\. That is common/);
  assert.match(breathWords({ ...strong, breaths: 1, count: 1 })[1], /^With your breath in it sped up/);
  assert.match(breathWords({ ...strong, count: 1, breaths: 3 })[1], /^In 1 of 3 breaths/);
  let claims = 0; // a heart that ignores the breath can still look like it by chance. It must be rare over three breaths
  for (let seed = 1; seed <= 100; seed++) if (/sped up/.test(breathWords(play({ size: 0, seed, answer: after(37), until: 41 }).events[0][1])[1])) claims++;
  assert.ok(claims <= 14, `${claims} of 100`);
});

test('the words fit whose heart it is, and only a chest that is seen right now is called live', () => {
  assert.equal(askBreath(1, 'Your', 'live')[1], 'The blue line is your breath, live. The walls move with it.');
  assert.match(askBreath(1, 'Their', 'saved').join(' '), /Which gold line follows their breath\? The blue line is their breath\./);
  assert.match(askBreath(1)[1], /shows how to breathe/);
  assert.match(askBreath(1, 'The')[1], /simulated breath/);
  assert.match(askBreath(7)[1], /^Breathing in speeds your heart up/);
  assert.match(askBreath(READY + 1, 'The')[1], /One more breath/);
  assert.match(askBreath(READY + 1, 'The', 'guide', true)[1], /rises and falls with the blue one: ← or →/);
  assert.match(waitWords(true, '', 'Your', 'live').join(' '), /lost your pulse, but I still see your breath\. .*25 seconds/);
  assert.equal(waitWords(true, 'Too dark. Face a lamp or a window.')[1], 'Too dark. Face a lamp or a window.');
  assert.doesNotMatch(waitWords(false, '')[0], /lost/);
  assert.equal(breathWords({ right: true, breaths: 0 }, 'Their')[0], 'Yes. That is their heart.');
  assert.equal(breathWords({ breaths: 0 })[0], 'This one is your heart.');
  assert.equal(breathsWords([]), '');
  assert.match(breathsWords([{ right: true, own: true, measured: 25, breaths: 2, count: 2, like: .9, low: 61.6, high: 74.4 }, { right: false, own: true, measured: 25, breaths: 2, count: 0, like: .1, low: 66, high: 67 }]), /^Breathing in took your heart from about 62 to 74 beats per minute\. $/);
});

test('both notes of the lungs sound once per heartbeat, each on its side', () => {
  const beats = person(), game = new Lungs(random(3)), known = now => beats.filter(b => b <= now - LATE), heard = { [-1]: 0, 1: 0 };
  game.open(NOW, known(NOW), NOW - LATE);
  for (let now = NOW; now < NOW + 20; now += 1 / 60) { game.tick(now, known(now), now - LATE, true); for (const s of game.sounds(now)) heard[s.side]++; }
  const between = (list, a, b) => list.filter(t => t > a && t <= b).length;
  assert.ok(Math.abs(heard[game.side] - between(beats, NOW - game.late, NOW + 20 - game.late)) <= 1);
  assert.ok(Math.abs(heard[-game.side] - between(game.stranger, NOW - game.late, NOW + 20 - game.late)) <= 1);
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

test('strangers are whole numbers of milliseconds that a heart can beat', () => {
  assert.deepEqual(LEVELS.map(people => Object.keys(people).length), [5, 4, 3]);
  for (const gaps of [AT_REST, SLOW.far, SLOW.near].flatMap(Object.values)) assert.ok(gaps.length === 170 && gaps.every(g => Number.isInteger(g) && g > 400 && g < 1400));
});
