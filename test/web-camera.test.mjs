// The page's care for the light: a pretend webcam whose picture depends on its exposure. No real camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Exposure } from '../web/exposure.js';
import { Sight, RING } from '../web/sight.js';

// lamp: how bright the face is with one unit of exposure. automatic: the exposure that the camera chooses by itself
function webcam({ lamp, automatic, control = true, fails = false }) {
  const face = Array.from({ length: 100 }, (_, i) => .5 + i / 100); // one side gets three times the light of the other
  const camera = {
    time: automatic, manual: false, asked: [], lamp(value) { lamp = value; },
    getCapabilities: () => control ? { exposureMode: ['manual', 'continuous'], exposureTime: { min: 2, max: 5000, step: 1 } } : {},
    async applyConstraints({ advanced: [{ exposureMode, exposureTime }] }) {
      camera.asked.push(exposureMode);
      if (fails) throw new Error('not supported');
      camera.manual = exposureMode === 'manual'; camera.time = camera.manual ? exposureTime : automatic;
    },
    see() {
      const values = face.map(f => Math.min(255, f * lamp * camera.time));
      return { light: values.reduce((a, b) => a + b) / 100, burned: values.filter(v => v >= 250).length / 100, fps: Math.min(30, 10000 / camera.time) };
    },
  };
  return camera;
}
async function watch(camera, seconds = 15) {
  const exposure = new Exposure(camera); let adjusting = 0;
  for (let t = 0; t < seconds; t += .25) { if (exposure.tend(t, camera.see())) adjusting += .25; await null; }
  return { exposure, adjusting, ...camera.see() };
}

test('a face burned by a lamp gets its color back, and the camera goes back to automatic at the end', async () => {
  for (const lamp of [1.5, 3, 8, 30]) {
    const camera = webcam({ lamp, automatic: 330 }), before = camera.see(), { burned, light, adjusting, exposure } = await watch(camera);
    assert.ok(before.burned > .4 && burned < .1 && light > 70 && light < 190, JSON.stringify({ lamp, before, burned, light }));
    assert.ok(adjusting < 9, `${adjusting} s`);
    await exposure.give();
    assert.equal(camera.manual, false);
  }
});

test('good light is left alone', async () => {
  const camera = webcam({ lamp: .8, automatic: 150 });
  await watch(camera);
  assert.deepEqual(camera.asked, []);
});

test('in weak light the camera is slow but bright, and it stays on automatic', async () => {
  const camera = webcam({ lamp: .09, automatic: 1330 }); // 7.5 pictures per second, like a real webcam at night
  await watch(camera);
  assert.deepEqual(camera.asked, []);
});

test('when the lamp goes off after a change, the camera goes back to automatic', async () => {
  const camera = webcam({ lamp: 3, automatic: 330 }), exposure = new Exposure(camera);
  for (let t = 0; t < 10; t += .25) { exposure.tend(t, camera.see()); await null; }
  assert.equal(camera.manual, true);
  camera.lamp(.05);
  for (let t = 10; t < 25; t += .25) { exposure.tend(t, camera.see()); await null; }
  assert.equal(camera.manual, false);
});

test('a camera without this control, or that refuses, is not asked again and again', async () => {
  const without = webcam({ lamp: 3, automatic: 330, control: false }), refuses = webcam({ lamp: 3, automatic: 330, fails: true });
  assert.equal((await watch(without)).adjusting, 0);
  assert.deepEqual(without.asked, []);
  await watch(refuses);
  assert.equal(refuses.asked.length, 1);
});

// A drawing of a face: enough for the finder, and nobody's
function drawing({ x = 160, y = 110, size = 100, light = 1 } = {}) {
  const pixels = new Uint8ClampedArray(320 * 240 * 4).fill(255), spot = (u, v, cx, cy, rx, ry) => Math.min(1, 2 * Math.max(0, 1 - Math.hypot((u - cx) / rx, (v - cy) / ry)));
  for (let py = 0; py < 240; py++) for (let px = 0; px < 320; px++) {
    const u = (px - x) / size, v = (py - y) / size, r = Math.hypot(u / .42, (v - .03) / .6);
    let gray = 46;
    if (r < 1) gray = v < -.47 ? 39 : 190 * (1 - .36 * r * r) - 104 * (spot(u, v, -.18, -.11, .17, .08) + spot(u, v, .18, -.11, .17, .08)) - 42 * spot(u, v, 0, .19, .11, .05) - 73 * spot(u, v, 0, .3, .2, .06);
    pixels.set([gray * light, gray * light * .9, gray * light * .8], 4 * (py * 320 + px));
  }
  return pixels;
}
test('it finds a face, follows it, and says when it is gone', () => {
  const sight = new Sight();
  for (const [t, x] of [[0, 120], [.25, 124], [.5, 128]]) {
    const face = sight.look(t, drawing({ x }), 320, 240);
    assert.ok(face && Math.abs(face.x - x / 320) < .05 && Math.abs(face.y - 110 / 240) < .08, `${t}: ${JSON.stringify(face)}`);
  }
  assert.ok(sight.light > 60 && sight.light < 200 && sight.burned < .02, `${sight.light} ${sight.burned}`);
  const wall = new Uint8ClampedArray(320 * 240 * 4).fill(120);
  assert.ok(sight.look(1, wall, 320, 240)); // a moment without it is not enough
  assert.equal(sight.look(3, wall, 320, 240), null);
});

test('it measures a burned face, and before the first face it looks where one usually is', () => {
  const sight = new Sight();
  sight.look(0, new Uint8ClampedArray(320 * 240 * 4).fill(255), 320, 240);
  assert.equal(sight.burned, 1);
  assert.ok(RING.size > .3);
  sight.look(1, drawing({ light: 4 }), 320, 240);
  assert.ok(sight.burned > .5, `${sight.burned}`);
});
