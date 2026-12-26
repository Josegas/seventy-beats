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

test('a camera warning that repeats on every frame is sent and saved once', async t => {
  const { camera, sent, sdk } = await on(t);
  for (const code of [5, 5, 5, 0, 0]) sdk.validationStatus(code);
  assert.deepEqual(sent.filter(m => m.type === 'validation').map(m => m.code), [5, 0]);
  assert.deepEqual(camera.session.recording.checks.map(c => c[1]), [5, 0]);
});

test('a key corrected in .env works without a restart', () => {
  const file = path.join(folder, 'env');
  fs.writeFileSync(file, 'SMARTSPECTRA_API_KEY=typed-wrong\n');
  assert.equal(readKey(file), 'typed-wrong');
  fs.writeFileSync(file, 'SMARTSPECTRA_API_KEY=" corrected "\n');
  assert.equal(readKey(file), 'corrected');
});
