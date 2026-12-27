// What the camera part promises, with a fake SDK: no camera, no key check and no network.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url), made = [];
class FakeSDK {
  static availableCameras() { return [{ id: '/dev/no-such-camera' }]; }
  constructor(options) { this.options = options; this.on = (name, listener) => { this[name] = listener; }; this.calls = []; made.push(this); }
  useCamera() {}
  start() {}
  async stopAsync() { this.calls.push('stop'); if (FakeSDK.stopFails) throw new Error('stop failed'); }
  async destroy() { this.calls.push('destroy'); if (FakeSDK.destroyFails) throw new Error('destroy failed'); }
}
const fake = (name, exports) => { const id = require.resolve(name); require.cache[id] = { id, filename: id, loaded: true, exports }; };
fake('@smartspectra/node-sdk', { SmartSpectraSDK: FakeSDK, CameraSelection: { byId: id => id }, MetricType: { PULSE_RATE: 'pulse', ARTERIAL_PRESSURE_TRACE: 'wave' }, SmartSpectraErrorCode: {} });
fake('@smartspectra/node-sdk/messages', { decodeMetrics: cardio => ({ cardio }) });
const { PulseCamera } = require('../src/camera.js');
const { readKey } = require('../src/key.js');
mock.method(console, 'log', () => {});
mock.method(console, 'error', () => {});

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'seventy-beats-'));
test.after(() => fs.rmSync(folder, { recursive: true }));
async function on(t) {
  const sent = [], camera = new PulseCamera(m => sent.push(m), folder);
  t.after(() => camera.stop()); // also when the test fails, or its timer would keep the run open
  assert.deepEqual(await camera.start('a key'), { ok: true });
  return { camera, sent, sdk: made.at(-1) };
}

test('asks only for the pulse, with telemetry off', async t => {
  const { sdk } = await on(t);
  assert.deepEqual([sdk.options.requestedMetrics, sdk.options.enableTelemetry], [['pulse', 'wave'], false]);
});

test('without a key the camera is never opened', async () => {
  const before = made.length;
  assert.deepEqual(await new PulseCamera(() => {}, folder).start(''), { ok: false, reason: 'no-key' });
  assert.equal(made.length, before);
});

test('a failed stop still closes the camera, and it only says "off" when that worked', async t => {
  for (const [stopFails, destroyFails, off] of [[false, false, true], [true, false, true], [true, true, false]]) {
    Object.assign(FakeSDK, { stopFails, destroyFails });
    const { camera, sdk } = await on(t);
    assert.deepEqual(await camera.stop(), { off });
    assert.deepEqual(sdk.calls, ['stop', 'destroy']);
  }
  Object.assign(FakeSDK, { stopFails: false, destroyFails: false });
});

test('every webcam setting that the SDK changes is given back, always with automatic exposure', { skip: process.platform !== 'linux' }, async t => {
  // A pretend v4l2-ctl that keeps the settings in a file. Two of them are chosen by the camera while automatic.
  const tools = path.join(folder, 'tools'), file = path.join(tools, 'settings.json'), PATH = process.env.PATH;
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8')), write = settings => fs.writeFileSync(file, JSON.stringify(settings));
  fs.mkdirSync(tools);
  fs.writeFileSync(path.join(tools, 'v4l2-ctl'), `#!${process.execPath}
    const fs = require('fs'), file = ${JSON.stringify(file)}, s = JSON.parse(fs.readFileSync(file)), [name, value] = process.argv.at(-1).split('=');
    const own = { exposure_time_absolute: s.auto_exposure === 3, white_balance_temperature: s.white_balance_automatic === 1 };
    if (value) { if (!own[name]) s[name] = Number(value); fs.writeFileSync(file, JSON.stringify(s)); }
    else for (const k in s) console.log('  ' + k + ' 0x00980900 (int)    : min=0 max=9 default=0 value=' + s[k] + (own[k] ? ' flags=inactive, 0x00001000' : ''));`, { mode: 0o755 });
  process.env.PATH = tools;
  t.after(() => { process.env.PATH = PATH; });
  const before = { auto_exposure: 3, exposure_time_absolute: 157, white_balance_automatic: 1, white_balance_temperature: 4600, backlight_compensation: 1, exposure_dynamic_framerate: 1, gain: 0 };
  for (const start of [before, { ...before, auto_exposure: 1, gain: 4 }]) {
    write(start);
    const { camera } = await on(t);
    assert.deepEqual([read().auto_exposure, read().exposure_dynamic_framerate], [3, 0], 'not ready for a steady 30 frames per second');
    write({ ...read(), auto_exposure: 1, exposure_time_absolute: 80, white_balance_automatic: 0, white_balance_temperature: 5000, backlight_compensation: 0, gain: 9 }); // what the SDK does
    await camera.stop();
    const { exposure_time_absolute, white_balance_temperature, ...after } = read();
    const { exposure_time_absolute: _e, white_balance_temperature: _w, ...wanted } = { ...start, auto_exposure: 3 };
    assert.deepEqual(after, wanted);
  }
});

test('a camera warning that repeats on every frame is sent and saved once', async t => {
  const { camera, sent, sdk } = await on(t);
  for (const code of [5, 5, 5, 0, 0]) sdk.validationStatus(code);
  assert.deepEqual(sent.filter(m => m.type === 'validation').map(m => m.code), [5, 0]);
  assert.deepEqual(camera.session.recording.checks.map(c => c[1]), [5, 0]);
});

test('the picture leaves the camera part only while the window shows it, and is never saved', async t => {
  const { camera, sent, sdk } = await on(t), pictures = () => sent.filter(m => m.type === 'picture');
  const row = 640 * 3 + 8, frame = Buffer.alloc(row * 480); // rows can end with spare bytes
  frame.set([10, 20, 30], 100 * row + 200 * 3); // blue, green, red at column 200, line 100
  const show = () => sdk.videoOutput(frame, 640, 480, row, 1, 0);
  show();
  assert.equal(pictures().length, 0, 'sent while nobody was looking');
  camera.looking = true;
  show(); show();
  assert.equal(pictures().length, 1, 'more than 15 per second');
  const { width, height, pixels } = pictures()[0], at = 4 * (50 * width + 100);
  assert.deepEqual([width, height, ...pixels.slice(at, at + 4)], [320, 240, 30, 20, 10, 255]);
  sdk.validationStatus(0);
  await camera.stop();
  await new Promise(done => setTimeout(done, 70));
  show();
  assert.equal(pictures().length, 1, 'sent after the camera was turned off');
  const saved = fs.readFileSync(path.join(folder, fs.readdirSync(folder).filter(f => f.endsWith('.json')).sort().at(-1)), 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(saved)), ['format', 'started', 'columns', 'score', 'packets', 'checks', 'fps', 'pushes', 'notes', 'rounds', 'glow']);
  assert.ok(saved.length < 2000, 'too big to be only numbers');
});

test('every picture format of the SDK gives a picture', async t => {
  const { camera, sent, sdk } = await on(t);
  camera.looking = true;
  for (const [format, bytes] of [[0, 3], [1, 3], [2, 4], [3, 4], [4, 1], [5, 1], [6, 2]]) {
    sdk.videoOutput(Buffer.alloc(640 * bytes * 480 * 1.5, 200), 640, 480, 640 * bytes, format, 0);
    const picture = sent.at(-1);
    assert.deepEqual([picture.type, picture.pixels.length, ...picture.pixels.slice(-4)], ['picture', 320 * 240 * 4, 200, 200, 200, 255], `format ${format}`);
    await new Promise(done => setTimeout(done, 65));
  }
});

test('a key corrected in .env works without a restart', () => {
  const file = path.join(folder, 'env');
  fs.writeFileSync(file, 'SMARTSPECTRA_API_KEY=typed-wrong\n');
  assert.equal(readKey(file), 'typed-wrong');
  fs.writeFileSync(file, 'SMARTSPECTRA_API_KEY=" corrected "\n');
  assert.equal(readKey(file), 'corrected');
});
