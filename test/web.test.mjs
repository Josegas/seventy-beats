// The web page: same code as the app, and nothing private inside.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from '../scripts/web.mjs';
import ride from '../web/real-ride.js';
import { Replay } from '../src/renderer/replay.js';
import { Ride } from '../src/renderer/ride.js';
import { Lungs } from '../src/renderer/lungs.js';
import { Chest } from '../src/renderer/breath.js';

const docs = new URL('../docs/', import.meta.url).pathname;
const files = folder => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(folder, path.join(f.parentPath, f.name))).sort();

test('docs/ matches the app. If this fails, run: npm run web', () => {
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'web-'));
  try {
    build(fresh);
    assert.deepEqual(files(docs), files(fresh));
    for (const file of files(fresh)) assert.ok(fs.readFileSync(path.join(fresh, file)).equals(fs.readFileSync(path.join(docs, file))), `${file} is old`);
  } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
});

test('the page allows its own scripts and no connection', () => {
  const page = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), map = page.match(/<script type="importmap">(.*?)<\/script>/)[1];
  assert.ok(page.includes(`'sha256-${crypto.createHash('sha256').update(map).digest('base64')}'`));
  assert.ok(page.includes("connect-src 'none'"));
  assert.ok(!page.includes('node_modules'));
});

test('the shared ride has only numbers, without a date or a name', () => {
  assert.deepEqual(Object.keys(ride).sort(), ['breaths', 'checks', 'fps', 'packets']);
  for (const p of ride.packets) assert.deepEqual(Object.keys(p).sort(), ['chest', 'now', 'rate', 'wave']);
  const numbers = list => list.flat(Infinity).every(n => typeof n === 'number' && Math.abs(n) < 1000);
  assert.ok(numbers(ride.checks) && numbers(ride.fps) && numbers(ride.breaths) && ride.packets.every(p => numbers([p.now, p.rate, p.wave, p.chest])));
});

test('the shared ride pushes on time, and its heart follows its breath in the lungs', () => {
  const start = 1e6, live = new Ride(), chest = new Chest(), lungs = new Lungs(), before = { pushes: 0, onTime: 0 }; let told = null;
  live.clear(start);
  const replay = new Replay(ride, start), [round] = replay.breaths;
  for (let now = start; !replay.done(now); now += 1 / 60) {
    for (const message of replay.due(now)) { live.take(message, now); if (message.chest) chest.add(message.chest); }
    live.tick(now);
    if (!lungs.on && !told && now >= round.since) { Object.assign(before, live.score()); lungs.open(now, live.clock.known, live.clock.knownUntil, round); }
    const own = chest.sees(now) && chest.saw(lungs.from);
    if (lungs.tick(now, live.clock.known, live.clock.knownUntil, live.seeing(now), { own, at: own ? chest.during(lungs.from - 1, now) : null }) === 'told') told = lungs.round;
  }
  assert.ok(before.pushes > 60 && before.onTime / before.pushes > .9, `${before.onTime} of ${before.pushes}`);
  assert.ok(told.clear && told.high - told.low > 15, JSON.stringify(told));
});

test('every script can be read: a mistake in one of them would leave the window empty', async () => {
  const src = new URL('../src/', import.meta.url).pathname, scripts = files(src).filter(f => f.endsWith('.js'));
  assert.ok(scripts.length > 20);
  const wrong = await Promise.all(scripts.map(f => new Promise(done => execFile(process.execPath, ['--check', path.join(src, f)], (error, out, trouble) => done(error ? `${f}: ${trouble}` : '')))));
  assert.deepEqual(wrong.filter(Boolean), []);
});
