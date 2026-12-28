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
  useCustomInput() { this.custom = true; }
  sendFrame(...frame) { (this.frames ??= []).push(frame); return true; }
  start() {}
  async stopAsync() { this.calls.push('stop'); if (FakeSDK.stopFails) throw new Error('stop failed'); }
  async destroy() { this.calls.push('destroy'); if (FakeSDK.destroyFails) throw new Error('destroy failed'); }
}
const fake = (name, exports) => { const id = require.resolve(name); require.cache[id] = { id, filename: id, loaded: true, exports }; };
fake('@smartspectra/node-sdk', { SmartSpectraSDK: FakeSDK, CameraSelection: { byId: id => id }, MetricType: { PULSE_RATE: 'pulse', ARTERIAL_PRESSURE_TRACE: 'wave', CHEST_BREATHING: 'chest', FACE_LANDMARKS: 'face' }, PixelFormat: { kRGBA: 2 }, SmartSpectraErrorCode: {} });
fake('@smartspectra/node-sdk/messages', { decodeMetrics: ({ breathing, face, ...cardio }) => ({ cardio, breathing, face }) });
const { PulseCamera } = require('../src/camera.js');
const { readKey, saveKey } = require('../src/key.js');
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

test('asks only for the pulse and the breath, with telemetry off', async t => {
  const { sdk } = await on(t);
  assert.deepEqual([sdk.options.requestedMetrics, sdk.options.enableTelemetry], [['pulse', 'wave', 'chest'], false]);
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

// A pretend v4l2-ctl that keeps the settings in a file. Two of them are chosen by the camera while automatic.
function settings(t) {
  const tools = fs.mkdtempSync(path.join(folder, 'tools-')), file = path.join(tools, 'settings.json'), PATH = process.env.PATH;
  fs.writeFileSync(path.join(tools, 'v4l2-ctl'), `#!${process.execPath}
    const fs = require('fs'), file = ${JSON.stringify(file)}, s = JSON.parse(fs.readFileSync(file)), [name, value] = process.argv.at(-1).split('=');
    const own = { exposure_time_absolute: s.auto_exposure === 3, white_balance_temperature: s.white_balance_automatic === 1 };
    if (value) { if (!own[name]) s[name] = Number(value); fs.writeFileSync(file, JSON.stringify(s)); }
    else for (const k in s) console.log('  ' + k + ' 0x00980900 (int)    : min=0 max=9 default=0 value=' + s[k] + (own[k] ? ' flags=inactive, 0x00001000' : ''));`, { mode: 0o755 });
  process.env.PATH = tools;
  t.after(() => { process.env.PATH = PATH; });
  return { read: () => JSON.parse(fs.readFileSync(file, 'utf8')), write: values => fs.writeFileSync(file, JSON.stringify(values)) };
}
const BEFORE = { auto_exposure: 3, exposure_time_absolute: 157, white_balance_automatic: 1, white_balance_temperature: 4600, backlight_compensation: 1, exposure_dynamic_framerate: 1, gain: 0 };

test('every webcam setting that the SDK changes is given back, always with automatic exposure', { skip: process.platform !== 'linux' }, async t => {
  const { read, write } = settings(t);
  for (const start of [BEFORE, { ...BEFORE, auto_exposure: 1, gain: 4 }]) {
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
  assert.deepEqual(Object.keys(JSON.parse(saved)), ['format', 'started', 'columns', 'score', 'packets', 'checks', 'fps', 'light', 'views', 'pushes', 'notes', 'rounds', 'breaths', 'glow']);
  assert.ok(saved.length < 2600, 'too big to be only numbers');
});

test('the movement of the chest reaches the window and the session as numbers, also before the first pulse', async t => {
  const { camera, sent, sdk } = await on(t), now = Date.now() / 1000;
  sdk.metrics({ breathing: { upperTrace: [{ timestamp: (now - .5) * 1e6, value: -1.25, stable: true }, { timestamp: (now - .4) * 1e6, value: -1.5, stable: false }] } });
  const message = sent.findLast(m => m.type === 'pulse');
  assert.deepEqual([message.rate, message.wave, message.chest.map(c => c.v)], [[], [], [-1.25, -1.5]]);
  camera.addBreath(now + 10, now + 11.5, 25.5, 1, 0, .91, .75, 62.1, 74.4, 2, 2, .95, -.5, 1, .2);
  const saved = JSON.parse(JSON.stringify(camera.session.recording));
  assert.deepEqual(saved.packets[0].chest.map(c => c.slice(1)), [[-1.25, 0, 1], [-1.5, 0, 0]]);
  assert.equal(saved.breaths[0].length, saved.columns.breaths.length);
  assert.ok(saved.breaths[0].every(Number.isFinite));
});

test('how bright the face is gets saved as one number, twice per second, and only from the place of the face', async t => {
  const { camera, sent, sdk } = await on(t), frame = Buffer.alloc(640 * 3 * 480, 10);
  for (let y = 80; y < 240; y++) frame.fill(120, (y * 640 + 256) * 3, (y * 640 + 384) * 3); // a bright face in a dark room
  sdk.videoOutput(frame, 640, 480, 640 * 3, 1, 0);
  for (let i = 0; i < 5; i++) sdk.frameSentThrough(true);
  await new Promise(done => setTimeout(done, 560));
  assert.equal(Math.round(sent.findLast(m => m.type === 'camera').light), 120);
  assert.deepEqual(camera.session.recording.light.map(l => l.slice(1)), [[120]]);
  assert.equal(sent.filter(m => m.type === 'picture').length, 0);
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

test('the key can be pasted on the screen: it goes to .env, and the other lines stay', () => {
  const file = path.join(folder, 'pasted.env');
  for (const wrong of ['', 'short', 'two words here', 'a-key-with\nANOTHER=line']) assert.equal(saveKey(wrong, file), false, JSON.stringify(wrong));
  assert.ok(!fs.existsSync(file));
  assert.equal(saveKey('  first-key-123  ', file), true);
  assert.equal(readKey(file), 'first-key-123');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  fs.writeFileSync(file, '# mine\nOTHER=1\nSMARTSPECTRA_API_KEY=old-key-123\n');
  saveKey('second-key-123', file);
  assert.equal(fs.readFileSync(file, 'utf8'), '# mine\nOTHER=1\nSMARTSPECTRA_API_KEY=second-key-123\n');
});

// ---------- the app's own camera window
const WIDE = 640, TALL = 480, picture = Buffer.alloc(WIDE * TALL * 4, 90);
class FakeEye {
  constructor(answer = { ok: true }) { this.answer = answer; this.closed = 0; }
  async open(onFrame, onEnd) { this.frame = onFrame; this.end = onEnd; return this.answer; }
  close() { this.closed++; }
}
async function eyeOn(t, answer) {
  const sent = [], eye = new FakeEye(answer), camera = new PulseCamera(m => sent.push(m), folder, eye), result = await camera.start('a key');
  t.after(() => camera.stop());
  return { sent, eye, camera, result, sdk: made.at(-1) };
}

test('every frame is placed with the face in its place, and its time is the computer’s time', async t => {
  const { eye, camera, sent, sdk } = await eyeOn(t);
  assert.ok(sdk.custom);
  assert.ok(sdk.options.requestedMetrics.includes('face'));
  camera.looking = true;
  // The camera counts seconds from another moment, and its frames arrive 20 to 50 ms late
  const face = { x: 420, y: 350, size: 150 }, gap = Date.now() / 1000 - 5000;
  for (let i = 0; i < 90; i++) {
    const stamp = 5000 + i / 30;
    mock.timers.enable({ apis: ['Date'], now: (stamp + gap + .02 + .03 * (i * 7 % 10) / 10) * 1000 });
    eye.frame(stamp, WIDE, TALL, picture);
    const last = sdk.frames?.at(-1);
    if (last) {
      const [, w, h, , , time] = last, view = camera.session.framing.sent.at(-1).view, y = (view.scale * face.y + view.y) / h;
      const ok = Math.abs((face.x + view.x) / w - .5) < .15 && y > .2 && y < .47;
      sdk.validationStatus(ok ? 0 : y >= .47 ? 16 : 3);
      if (ok) sdk.metrics({ face: { landmarks: [{ timestamp: time, value: [{ x: face.x + view.x - 60, y: face.y + view.y - 75 }, { x: face.x + view.x + 60, y: face.y + view.y + 75 }] }] } });
    }
    mock.timers.reset();
  }
  assert.equal(sdk.frames.length, 80, 'the first frames only set the clock');
  const times = sdk.frames.map(f => f[5] / 1e6), [frame, w, h, stride, format] = sdk.frames.at(-1), view = camera.session.framing.view;
  assert.ok(times.every((x, i) => !i || x > times[i - 1]), 'time went back');
  assert.ok(Math.abs(times.at(-1) - (5000 + 89 / 30 + gap + .02)) < .004, 'not the time of the computer');
  assert.deepEqual([stride, format, frame.length], [w * 4, 2, w * h * 4]);
  assert.equal(new Set(sdk.frames.map(f => `${f[1]} by ${f[2]}`)).size, 1, 'a frame of another size closes the real SmartSpectra');
  assert.ok(Math.abs((face.x + view.x) / w - .5) < .03 && Math.abs((face.y + view.y) / h - .36) < .05, 'the face is not in its place');
  assert.equal(frame[((view.y + 300) * w + view.x + 300) * 4], 90, 'the picture is not there');
  const ring = sent.findLast(m => m.type === 'face');
  assert.ok(Math.abs(ring.x - 420 / 640) < .01 && Math.abs(ring.y - 350 / 480) < .01);
  assert.ok(camera.session.recording.toJSON().views.length >= 2);
});

test('in dim light the camera keeps its speed, although opening it in a window lets it slow down', { skip: process.platform !== 'linux' }, async t => {
  const { read, write } = settings(t), eye = new FakeEye(), camera = new PulseCamera(() => {}, folder, eye);
  t.after(() => camera.stop());
  write({ ...BEFORE, exposure_dynamic_framerate: 0 });
  const open = eye.open;
  eye.open = function (...listeners) { write({ ...read(), exposure_dynamic_framerate: 1 }); return open.apply(this, listeners); };
  assert.deepEqual(await camera.start('a key'), { ok: true });
  assert.equal(read().exposure_dynamic_framerate, 0);
});

test('around the picture there is gray, because SmartSpectra takes black for a dark room, and its colors never change', async t => {
  const { eye, camera, sdk } = await eyeOn(t);
  for (let i = 0; i < 40; i++) eye.frame(5000 + i / 30, WIDE, TALL, Buffer.alloc(WIDE * TALL * 4, 20));
  const [frame] = sdk.frames.at(-1), at = (x, y) => [...frame.subarray((y * 640 + x) * 4, (y * 640 + x) * 4 + 4)];
  assert.deepEqual(at(320, 300), [20, 20, 20, 20], 'the picture was changed');
  assert.deepEqual(at(5, 715), [110, 110, 110, 255], 'the empty part');
  await new Promise(done => setTimeout(done, 560));
  assert.deepEqual(camera.session.recording.light.at(-1).slice(1), [20]);
});

test('when the camera window cannot open, the reason is told and everything is closed', async t => {
  const { result, eye, sdk } = await eyeOn(t, { ok: false, reason: 'not-allowed' });
  assert.deepEqual(result, { ok: false, reason: 'not-allowed' });
  assert.equal(eye.closed, 1);
  assert.deepEqual(sdk.calls, ['stop', 'destroy']);
});

test('turning the camera off closes its window first, and a late frame goes nowhere', async t => {
  const { eye, camera, sdk } = await eyeOn(t);
  for (let i = 0; i < 12; i++) eye.frame(100 + i / 30, WIDE, TALL, picture);
  await camera.stop();
  assert.equal(eye.closed, 1);
  const sentBefore = sdk.frames.length;
  eye.frame(200, WIDE, TALL, picture);
  assert.equal(sdk.frames.length, sentBefore);
});
